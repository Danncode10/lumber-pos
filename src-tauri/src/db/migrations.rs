//! Numbered schema migrations.
//!
//! Rules (installed apps update themselves, so old databases are out there):
//! - Only ever APPEND to `MIGRATIONS`. Never edit or reorder a migration that shipped.
//! - Add columns/tables; don't drop or rename what an older release still reads.
//! - Each migration runs in one transaction with its `user_version` bump.

use crate::error::AppResult;
use rusqlite::Connection;

const MIGRATIONS: &[&str] = &[
    // v1: template sample (tasks). Shipped in the first release, so it stays.
    "CREATE TABLE tasks (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        title       TEXT    NOT NULL,
        done        INTEGER NOT NULL DEFAULT 0,
        created_at  INTEGER NOT NULL
    );
    CREATE INDEX tasks_created_at ON tasks(created_at DESC);",
    // v2: point of sale. (v1 shipped in the first release; it stays, unused.)
    "CREATE TABLE settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );
    CREATE TABLE products (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        sku                 TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        name                TEXT    NOT NULL,
        category            TEXT    NOT NULL,
        unit                TEXT    NOT NULL,
        price_cents         INTEGER NOT NULL CHECK (price_cents >= 0),
        cost_cents          INTEGER NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
        stock               REAL    NOT NULL DEFAULT 0,
        reorder_level       REAL    NOT NULL DEFAULT 0,
        lumber_thickness_in REAL,
        lumber_width_in     REAL,
        lumber_length_ft    REAL,
        lumber_rate_cents   INTEGER,
        active              INTEGER NOT NULL DEFAULT 1,
        created_at          INTEGER NOT NULL,
        updated_at          INTEGER NOT NULL
    );
    CREATE INDEX products_name ON products(name COLLATE NOCASE);
    CREATE TABLE sales (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        receipt_no      TEXT    NOT NULL UNIQUE,
        created_at      INTEGER NOT NULL,
        customer        TEXT    NOT NULL DEFAULT '',
        subtotal_cents  INTEGER NOT NULL,
        discount_cents  INTEGER NOT NULL,
        total_cents     INTEGER NOT NULL,
        vatable_cents   INTEGER NOT NULL,
        vat_cents       INTEGER NOT NULL,
        payment_method  TEXT    NOT NULL,
        tendered_cents  INTEGER NOT NULL,
        change_cents    INTEGER NOT NULL,
        reference       TEXT    NOT NULL DEFAULT ''
    );
    CREATE INDEX sales_created_at ON sales(created_at DESC);
    CREATE TABLE sale_items (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id           INTEGER NOT NULL REFERENCES sales(id),
        product_id        INTEGER NOT NULL REFERENCES products(id),
        sku               TEXT    NOT NULL,
        name              TEXT    NOT NULL,
        unit              TEXT    NOT NULL,
        qty               REAL    NOT NULL,
        price_cents       INTEGER NOT NULL,
        line_total_cents  INTEGER NOT NULL
    );
    CREATE INDEX sale_items_sale ON sale_items(sale_id);
    -- Every stock change (sale, delivery, correction), so counts can always be explained.
    CREATE TABLE stock_moves (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id  INTEGER NOT NULL REFERENCES products(id),
        delta       REAL    NOT NULL,
        reason      TEXT    NOT NULL,
        note        TEXT    NOT NULL DEFAULT '',
        created_at  INTEGER NOT NULL
    );
    CREATE INDEX stock_moves_product ON stock_moves(product_id, created_at DESC);",
    // v3: categories the owner can add to. Starts with the default list plus any category
    // already used by a product. Keep this list in step with `domain::catalog::DEFAULT_CATEGORIES`.
    "CREATE TABLE categories (
        name        TEXT    PRIMARY KEY COLLATE NOCASE,
        created_at  INTEGER NOT NULL
    );
    INSERT INTO categories (name, created_at) VALUES
        ('Lumber', 0), ('Plywood & Boards', 0), ('Cement & Aggregates', 0), ('Steel & Rebar', 0),
        ('Nails & Fasteners', 0), ('Plumbing', 0), ('Electrical', 0), ('Paint', 0), ('Roofing', 0),
        ('Tools', 0), ('Others', 0);
    INSERT OR IGNORE INTO categories (name, created_at) SELECT DISTINCT category, 0 FROM products;",
    // v4: a sale can be rung up without VAT. Every older sale had VAT.
    "ALTER TABLE sales ADD COLUMN with_vat INTEGER NOT NULL DEFAULT 1;",
    // v5: whether the owner typed the selling price with VAT. Prices are still stored with VAT;
    // this only lets the edit window show the price the way it was typed. Older products: with VAT.
    "ALTER TABLE products ADD COLUMN price_has_vat INTEGER NOT NULL DEFAULT 1;",
    // v6: expenses (bills, rent, stock bought…). A stock purchase lists the products bought;
    // their quantities were added to stock (logged in stock_moves with the expense number).
    "CREATE TABLE expenses (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        spent_at      INTEGER NOT NULL,
        category      TEXT    NOT NULL,
        note          TEXT    NOT NULL DEFAULT '',
        amount_cents  INTEGER NOT NULL,
        created_at    INTEGER NOT NULL
    );
    CREATE INDEX expenses_spent ON expenses(spent_at DESC);
    CREATE TABLE expense_items (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        expense_id        INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
        product_id        INTEGER NOT NULL REFERENCES products(id),
        qty               REAL    NOT NULL,
        unit_cost_cents   INTEGER NOT NULL,
        line_total_cents  INTEGER NOT NULL
    );
    CREATE INDEX expense_items_expense ON expense_items(expense_id);",
    // v7: the old system's Stock Maintenance fields: Stante Location (shelf / rack) and the other
    // selling prices Credit, Price A, Price B (with VAT like price_cents; 0 = not set).
    "ALTER TABLE products ADD COLUMN location TEXT NOT NULL DEFAULT '';
    ALTER TABLE products ADD COLUMN credit_cents INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE products ADD COLUMN price_a_cents INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE products ADD COLUMN price_b_cents INTEGER NOT NULL DEFAULT 0;",
    // v8: the old billing window's invoice details (empty for sales rung up on the counter screen)
    // and which price each line used (retail, terms30, terms60, wholesale).
    "ALTER TABLE sales ADD COLUMN inv_ref TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales ADD COLUMN inv_type TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales ADD COLUMN terms TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales ADD COLUMN po_number TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales ADD COLUMN address TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales ADD COLUMN encoded_by TEXT NOT NULL DEFAULT '';
    CREATE UNIQUE INDEX sales_inv_ref ON sales(inv_ref COLLATE NOCASE) WHERE inv_ref <> '';
    ALTER TABLE sale_items ADD COLUMN price_level TEXT NOT NULL DEFAULT 'retail';",
    // v9: the item's Unit Cost when it was sold (View Customer Sales Entry: Unit Cost, Cm, Net,
    // Total Cost, Total Profit). Older lines take the item's cost as it is now.
    "ALTER TABLE sale_items ADD COLUMN cost_cents INTEGER NOT NULL DEFAULT 0;
    UPDATE sale_items SET cost_cents =
        COALESCE((SELECT p.cost_cents FROM products p WHERE p.id = sale_items.product_id), 0);",
    // v10: customers list, filled automatically when a sale names a customer other than Walk-in.
    "CREATE TABLE customers (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT    NOT NULL,
        address     TEXT    NOT NULL DEFAULT '',
        created_at  INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX customers_name ON customers(name COLLATE NOCASE);",
    // v11: price history (owner's request): every change of an item's Cash Price, Unit Price (cost),
    // Credit, Price A or Price B. old_cents NULL = the item's first price. Items already in the store
    // start with their prices as they are now.
    "CREATE TABLE price_changes (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id  INTEGER NOT NULL REFERENCES products(id),
        field       TEXT    NOT NULL CHECK (field IN ('cash', 'cost', 'credit', 'price_a', 'price_b')),
        old_cents   INTEGER,
        new_cents   INTEGER NOT NULL,
        changed_at  INTEGER NOT NULL,
        changed_by  TEXT    NOT NULL DEFAULT '',
        note        TEXT    NOT NULL DEFAULT ''
    );
    CREATE INDEX price_changes_product ON price_changes(product_id, changed_at);
    INSERT INTO price_changes (product_id, field, old_cents, new_cents, changed_at, note)
        SELECT id, 'cash', NULL, price_cents, created_at, 'Price when history started' FROM products;
    INSERT INTO price_changes (product_id, field, old_cents, new_cents, changed_at, note)
        SELECT id, 'cost', NULL, cost_cents, created_at, 'Price when history started' FROM products;
    INSERT INTO price_changes (product_id, field, old_cents, new_cents, changed_at, note)
        SELECT id, 'credit', NULL, credit_cents, created_at, 'Price when history started' FROM products WHERE credit_cents <> 0;
    INSERT INTO price_changes (product_id, field, old_cents, new_cents, changed_at, note)
        SELECT id, 'price_a', NULL, price_a_cents, created_at, 'Price when history started' FROM products WHERE price_a_cents <> 0;
    INSERT INTO price_changes (product_id, field, old_cents, new_cents, changed_at, note)
        SELECT id, 'price_b', NULL, price_b_cents, created_at, 'Price when history started' FROM products WHERE price_b_cents <> 0;",
    // v12: override and discount in Customer Query Details (owner's request). list_price_cents = the price
    // from the database, price_cents = the unit price charged, discount_cents = centavos off the line,
    // override_reason = why the price was changed. Older lines were charged their list price.
    "ALTER TABLE sale_items ADD COLUMN list_price_cents INTEGER NOT NULL DEFAULT 0;
    UPDATE sale_items SET list_price_cents = price_cents;
    ALTER TABLE sale_items ADD COLUMN discount_cents INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE sale_items ADD COLUMN override_reason TEXT NOT NULL DEFAULT '';",
    // v13: each line's share of the discount on the whole sale (`sales.discount_cents`), so a line's
    // Cash / Credit / profit and the sales-by-item reports take it off. New sales store the exact
    // split (`domain::sale::spread_discount`); older ones get it in proportion here, with the
    // centavos left over on their biggest line, so the shares add up to the sale's discount.
    "ALTER TABLE sale_items ADD COLUMN sale_discount_cents INTEGER NOT NULL DEFAULT 0;
    UPDATE sale_items SET sale_discount_cents =
        (SELECT s.discount_cents * sale_items.line_total_cents / s.subtotal_cents FROM sales s WHERE s.id = sale_items.sale_id)
     WHERE sale_id IN (SELECT id FROM sales WHERE discount_cents > 0 AND subtotal_cents > 0);
    UPDATE sale_items SET sale_discount_cents = sale_discount_cents
        + (SELECT s.discount_cents FROM sales s WHERE s.id = sale_items.sale_id)
        - (SELECT SUM(j.sale_discount_cents) FROM sale_items j WHERE j.sale_id = sale_items.sale_id)
     WHERE id IN (SELECT (SELECT j.id FROM sale_items j WHERE j.sale_id = s.id
                          ORDER BY j.line_total_cents DESC, j.id LIMIT 1)
                  FROM sales s WHERE s.discount_cents > 0 AND s.subtotal_cents > 0);",
    // v14: a stock change that isn't a sale or an expense in this app (an old delivery, stock transfer or return
    // loaded from the old system) keeps its Customer / Supplier and price for Stock Movement.
    "ALTER TABLE stock_moves ADD COLUMN party TEXT NOT NULL DEFAULT '';
    ALTER TABLE stock_moves ADD COLUMN price_cents INTEGER NOT NULL DEFAULT 0;",
    // v15: Price history finds an item's sales by item (years of sales: no full scan).
    "CREATE INDEX IF NOT EXISTS sale_items_product ON sale_items(product_id);",
    // v16: NaN stock (owner's request): an item whose Stock on Hand nobody knows yet (blank, below zero or not
    // adding up in the old data). Shown as NaN until a count is entered; every older item counts as counted.
    "ALTER TABLE products ADD COLUMN stock_counted INTEGER NOT NULL DEFAULT 1;
    CREATE INDEX products_not_counted ON products(stock_counted) WHERE stock_counted = 0;",
    // v17: suppliers (Setup → Supplier, the old `s1`) and the old Customer's Entry fields (`c1`): Cust. no, Contact
    // no, Credit Limit, active. Each sale points at its customer (AR Ledger, Payment), filled for older sales by name.
    "CREATE TABLE suppliers (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        code        TEXT    NOT NULL DEFAULT '',
        name        TEXT    NOT NULL,
        address     TEXT    NOT NULL DEFAULT '',
        contact     TEXT    NOT NULL DEFAULT '',
        active      INTEGER NOT NULL DEFAULT 1,
        created_at  INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX suppliers_name ON suppliers(name COLLATE NOCASE);
    ALTER TABLE customers ADD COLUMN code TEXT NOT NULL DEFAULT '';
    ALTER TABLE customers ADD COLUMN contact TEXT NOT NULL DEFAULT '';
    ALTER TABLE customers ADD COLUMN credit_limit_cents INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE customers ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE sales ADD COLUMN customer_id INTEGER REFERENCES customers(id);
    UPDATE sales SET customer_id = (SELECT c.id FROM customers c WHERE c.name = sales.customer COLLATE NOCASE)
     WHERE customer <> '';
    CREATE INDEX sales_customer ON sales(customer_id, created_at) WHERE customer_id IS NOT NULL;",
    // v18: opening balances (the old Post Customer / Supplier Beg. Balance, `bcbal` / `bsbal`): one per customer or
    // supplier, what was owed on a date. The AR Ledger starts there; posting again replaces it, like theirs.
    "CREATE TABLE opening_balances (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        party         TEXT    NOT NULL CHECK (party IN ('customer', 'supplier')),
        party_id      INTEGER NOT NULL,
        as_of         INTEGER NOT NULL,
        amount_cents  INTEGER NOT NULL,
        posted_at     INTEGER NOT NULL,
        UNIQUE (party, party_id)
    );",
    // v19: Stock on Hand check (Settings): finds the closing lines the old-data load wrote where their stored stock
    // differed from the history, without reading every stock move.
    "CREATE INDEX stock_moves_old_closing ON stock_moves(product_id)
       WHERE reason = 'import' AND note = 'Stock on Hand in the old system';",
    // v20: the small Setup lists: Bank Name - Supplier / - Customer (with the starting account / check no.),
    // Stante Location and Expense Description (their bank, bank1, prodloc, dxpns). Delete / Remove hides.
    // Stante locations already typed on products start the list.
    "CREATE TABLE setup_lists (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        list        TEXT    NOT NULL CHECK (list IN ('bank_supplier', 'bank_customer', 'location', 'expense')),
        name        TEXT    NOT NULL,
        number      TEXT    NOT NULL DEFAULT '',
        active      INTEGER NOT NULL DEFAULT 1,
        created_at  INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX setup_lists_name ON setup_lists(list, name COLLATE NOCASE);
    INSERT OR IGNORE INTO setup_lists (list, name, created_at)
      SELECT DISTINCT 'location', trim(location), 0 FROM products WHERE trim(location) <> '';",
    // v21: Invoice Control (their ICTRNO): booklets of paper invoices, each a Control No. and its first and last
    // INV REF NO. Customer Sales Entry shows the booklet of the typed number.
    "CREATE TABLE invoice_booklets (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        control_no  INTEGER NOT NULL UNIQUE,
        start_no    INTEGER NOT NULL,
        end_no      INTEGER NOT NULL CHECK (end_no >= start_no),
        created_at  INTEGER NOT NULL
    );
    CREATE INDEX invoice_booklets_range ON invoice_booklets(start_no, end_no);",
    // v22: Purchase Entry (their Product Delivery Entry): a supplier's delivery, CASH (paid) or CHARGE (a payable
    // due after TERMS days). Each line adds stock (stock_moves reason 'delivery', note = INV REF NO) and may set the
    // item's Cost Price and Retail Price (price_changes). Freight is per unit, kept apart from TOTAL DUE (TOTAL FR).
    "CREATE TABLE purchases (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        inv_ref       TEXT    NOT NULL,
        inv_type      TEXT    NOT NULL CHECK (inv_type IN ('CASH', 'CHARGE')),
        po_number     TEXT    NOT NULL DEFAULT '',
        supplier_id   INTEGER NOT NULL REFERENCES suppliers(id),
        supplier      TEXT    NOT NULL,
        address       TEXT    NOT NULL DEFAULT '',
        purchased_at  INTEGER NOT NULL,
        terms_days    INTEGER NOT NULL DEFAULT 0,
        due_at        INTEGER NOT NULL,
        total_cents   INTEGER NOT NULL,
        freight_cents INTEGER NOT NULL DEFAULT 0,
        encoded_by    TEXT    NOT NULL DEFAULT '',
        created_at    INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX purchases_ref ON purchases(inv_ref COLLATE NOCASE);
    CREATE INDEX purchases_at ON purchases(purchased_at DESC);
    CREATE INDEX purchases_supplier ON purchases(supplier_id, purchased_at);
    CREATE TABLE purchase_items (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        purchase_id       INTEGER NOT NULL REFERENCES purchases(id),
        product_id        INTEGER NOT NULL REFERENCES products(id),
        sku               TEXT    NOT NULL,
        name              TEXT    NOT NULL,
        unit              TEXT    NOT NULL,
        qty               REAL    NOT NULL,
        unit_cost_cents   INTEGER NOT NULL,
        retail_cents      INTEGER NOT NULL,
        freight_cents     INTEGER NOT NULL DEFAULT 0,
        amount_cents      INTEGER NOT NULL
    );
    CREATE INDEX purchase_items_purchase ON purchase_items(purchase_id);
    CREATE INDEX purchase_items_product ON purchase_items(product_id);",
    // v23: Payment ▸ Customer / Supplier (their chpymnt / supplier payments): one payment (Cash or Check, with bank,
    // check number and date, OR Number) paid on one or more CHARGE invoices or deliveries (payment_lines). An
    // invoice's balance is its total less its payment lines. A check dated after the payment day is a PDC.
    "CREATE TABLE payments (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        party         TEXT    NOT NULL CHECK (party IN ('customer', 'supplier')),
        party_id      INTEGER NOT NULL,
        party_name    TEXT    NOT NULL,
        paid_at       INTEGER NOT NULL,
        mode          TEXT    NOT NULL CHECK (mode IN ('Cash', 'Check')),
        bank          TEXT    NOT NULL DEFAULT '',
        check_no      TEXT    NOT NULL DEFAULT '',
        check_date    INTEGER,
        or_no         TEXT    NOT NULL DEFAULT '',
        amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
        created_at    INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX payments_or ON payments(party, or_no COLLATE NOCASE) WHERE or_no <> '';
    CREATE INDEX payments_party ON payments(party, party_id, paid_at);
    CREATE INDEX payments_check ON payments(party, check_date) WHERE check_date IS NOT NULL;
    CREATE TABLE payment_lines (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        payment_id    INTEGER NOT NULL REFERENCES payments(id),
        sale_id       INTEGER REFERENCES sales(id),
        purchase_id   INTEGER REFERENCES purchases(id),
        amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
        CHECK ((sale_id IS NULL) <> (purchase_id IS NULL))
    );
    CREATE INDEX payment_lines_payment ON payment_lines(payment_id);
    CREATE INDEX payment_lines_sale ON payment_lines(sale_id) WHERE sale_id IS NOT NULL;
    CREATE INDEX payment_lines_purchase ON payment_lines(purchase_id) WHERE purchase_id IS NOT NULL;
    CREATE INDEX sales_charge ON sales(customer_id, created_at) WHERE inv_type = 'CHARGE';",
    // v24: Payment Adjustment ▸ Customer / Supplier (their AdjPy+ / AdjPy- rows): Plus adds to what is owed
    // (their Interest Amount), Less takes off. Inv No. once per customer / supplier, like theirs.
    "CREATE TABLE adjustments (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        party         TEXT    NOT NULL CHECK (party IN ('customer', 'supplier')),
        party_id      INTEGER NOT NULL,
        party_name    TEXT    NOT NULL,
        kind          TEXT    NOT NULL CHECK (kind IN ('plus', 'minus')),
        at            INTEGER NOT NULL,
        ref_no        TEXT    NOT NULL,
        description   TEXT    NOT NULL DEFAULT '',
        amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
        created_at    INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX adjustments_ref ON adjustments(party, party_id, ref_no COLLATE NOCASE);
    CREATE INDEX adjustments_at ON adjustments(party, at);",
    // v25: Stock Transfer - Delivery Item In (DELIVER) / Item Out (STK TRA), their stktrns: no prices, stock only.
    "CREATE TABLE stock_transfers (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        direction     TEXT    NOT NULL CHECK (direction IN ('in', 'out')),
        inv_ref       TEXT    NOT NULL DEFAULT '',
        reason        TEXT    NOT NULL DEFAULT '',
        supplier      TEXT    NOT NULL DEFAULT '',
        at            INTEGER NOT NULL,
        created_at    INTEGER NOT NULL
    );
    CREATE INDEX stock_transfers_at ON stock_transfers(at);
    CREATE TABLE stock_transfer_items (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        transfer_id   INTEGER NOT NULL REFERENCES stock_transfers(id),
        product_id    INTEGER NOT NULL REFERENCES products(id),
        sku           TEXT    NOT NULL,
        name          TEXT    NOT NULL,
        unit          TEXT    NOT NULL,
        qty           REAL    NOT NULL CHECK (qty > 0)
    );
    CREATE INDEX stock_transfer_items_transfer ON stock_transfer_items(transfer_id);",
    // v26: Sales Return (their sreturn, rm SRTRN): items of one invoice come back; stock goes up and the amount
    // comes off the invoice's balance.
    "CREATE TABLE sales_returns (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id       INTEGER NOT NULL REFERENCES sales(id),
        reason        TEXT    NOT NULL DEFAULT '',
        at            INTEGER NOT NULL,
        total_cents   INTEGER NOT NULL,
        created_at    INTEGER NOT NULL
    );
    CREATE INDEX sales_returns_sale ON sales_returns(sale_id);
    CREATE INDEX sales_returns_at ON sales_returns(at);
    CREATE TABLE sales_return_items (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        return_id     INTEGER NOT NULL REFERENCES sales_returns(id),
        sale_item_id  INTEGER NOT NULL REFERENCES sale_items(id),
        product_id    INTEGER NOT NULL REFERENCES products(id),
        sku           TEXT    NOT NULL,
        name          TEXT    NOT NULL,
        unit          TEXT    NOT NULL,
        qty           REAL    NOT NULL CHECK (qty > 0),
        price_cents   INTEGER NOT NULL CHECK (price_cents >= 0),
        amount_cents  INTEGER NOT NULL
    );
    CREATE INDEX sales_return_items_return ON sales_return_items(return_id);
    CREATE INDEX sales_return_items_line ON sales_return_items(sale_item_id);",
    // v27: Purchase Return (their prreturn, rm PRTRN): items of one delivery go back to the supplier; stock goes
    // down and the amount comes off what the store owes on it.
    "CREATE TABLE purchase_returns (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        purchase_id   INTEGER NOT NULL REFERENCES purchases(id),
        reason        TEXT    NOT NULL DEFAULT '',
        at            INTEGER NOT NULL,
        total_cents   INTEGER NOT NULL,
        created_at    INTEGER NOT NULL
    );
    CREATE INDEX purchase_returns_purchase ON purchase_returns(purchase_id);
    CREATE INDEX purchase_returns_at ON purchase_returns(at);
    CREATE TABLE purchase_return_items (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        return_id         INTEGER NOT NULL REFERENCES purchase_returns(id),
        purchase_item_id  INTEGER NOT NULL REFERENCES purchase_items(id),
        product_id        INTEGER NOT NULL REFERENCES products(id),
        sku               TEXT    NOT NULL,
        name              TEXT    NOT NULL,
        unit              TEXT    NOT NULL,
        qty               REAL    NOT NULL CHECK (qty > 0),
        price_cents       INTEGER NOT NULL CHECK (price_cents >= 0),
        amount_cents      INTEGER NOT NULL
    );
    CREATE INDEX purchase_return_items_return ON purchase_return_items(return_id);
    CREATE INDEX purchase_return_items_line ON purchase_return_items(purchase_item_id);",
    // v28: Expense Entry (their Voucher, hsxpns): the voucher's Ref. no, Received by, M O P and check on an expense.
    // Old rows keep '' (their Ref. no is checked unique by the screen, not by an index: old data may repeat it).
    "ALTER TABLE expenses ADD COLUMN ref_no TEXT NOT NULL DEFAULT '';
    ALTER TABLE expenses ADD COLUMN received_by TEXT NOT NULL DEFAULT '';
    ALTER TABLE expenses ADD COLUMN mode TEXT NOT NULL DEFAULT 'Cash';
    ALTER TABLE expenses ADD COLUMN check_no TEXT NOT NULL DEFAULT '';
    ALTER TABLE expenses ADD COLUMN check_date INTEGER;
    ALTER TABLE expenses ADD COLUMN bank TEXT NOT NULL DEFAULT '';
    CREATE INDEX expenses_ref ON expenses(ref_no COLLATE NOCASE);
    CREATE INDEX expenses_received_by ON expenses(received_by COLLATE NOCASE);",
    // v29: Print Daily Expense (their Expense Header, hsxpns dr / bl): Cash Return, what the employee brought back of
    // the Cash Out. The Actual Exp is amount_cents - cash_return_cents, and every expense total uses it.
    "ALTER TABLE expenses ADD COLUMN cash_return_cents INTEGER NOT NULL DEFAULT 0 CHECK (cash_return_cents >= 0);",
    // v30: log on (8.1). Staff who may use the program, their level (admin / encoder / cashier) and an Argon2 hash
    // of the password (never the password). Removed users stay (old activity names them). The activity log says
    // who did what and when; it is only added to, never edited.
    "CREATE TABLE users (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        username    TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        staff_name  TEXT    NOT NULL,
        level       TEXT    NOT NULL CHECK (level IN ('admin', 'encoder', 'cashier')),
        pass_hash   TEXT    NOT NULL,
        active      INTEGER NOT NULL DEFAULT 1,
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
    );
    CREATE TABLE activity (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        at          INTEGER NOT NULL,
        user_id     INTEGER REFERENCES users(id),
        username    TEXT    NOT NULL,
        action      TEXT    NOT NULL,
        detail      TEXT    NOT NULL DEFAULT ''
    );
    CREATE INDEX activity_at ON activity(at);",
    // v31: sales agents (8.4, their sale01.anm): who brought the sale, set in Edit Delete Sales Entry; View Customer
    // Sales-Agent lists a period's lines by agent or by encoder.
    "ALTER TABLE sales ADD COLUMN agent TEXT NOT NULL DEFAULT '';
    CREATE INDEX sales_agent ON sales(agent, created_at);
    CREATE INDEX sales_encoded_by ON sales(encoded_by, created_at);",
    // v32: who saved a stock change (a count, Add stock, a delivery), for Stock Movement's Encoder and graph.
    // Older lines keep '': nobody's name was kept then.
    "ALTER TABLE stock_moves ADD COLUMN encoder TEXT NOT NULL DEFAULT '';",
    // v33: an item's own terms prices (Other terms in the Qty box: any number of days), offered on its next sale.
    "CREATE TABLE item_terms (
        product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        days        INTEGER NOT NULL CHECK (days BETWEEN 1 AND 365),
        price_cents INTEGER NOT NULL CHECK (price_cents > 0),
        updated_at  INTEGER NOT NULL,
        PRIMARY KEY (product_id, days)
    ) WITHOUT ROWID;",
    // v34: what clicking a line of the Activity Log shows: every box before and after, and the items (JSON, '' = none).
    "ALTER TABLE activity ADD COLUMN sheet TEXT NOT NULL DEFAULT '';",
    // v35: "Warn when stock is at or below" can be NaN (not set yet), like Stock on Hand: 0 = staff still have to type it.
    "ALTER TABLE products ADD COLUMN reorder_set INTEGER NOT NULL DEFAULT 1;",
    // v36: Edit/Delete Stock Transfer changes everything on an item, like theirs: a Note, and Qty In or Qty Out
    // ('' = the way the transfer itself goes).
    "ALTER TABLE stock_transfer_items ADD COLUMN note TEXT NOT NULL DEFAULT '';
    ALTER TABLE stock_transfer_items ADD COLUMN direction TEXT NOT NULL DEFAULT '' CHECK (direction IN ('', 'in', 'out'));",
];

#[allow(clippy::cast_possible_wrap, clippy::cast_possible_truncation)]
pub const LATEST_VERSION: i64 = MIGRATIONS.len() as i64;

pub fn current_version(conn: &Connection) -> AppResult<i64> {
    Ok(conn.pragma_query_value(None, "user_version", |r| r.get(0))?)
}

pub fn migrate(conn: &Connection) -> AppResult<()> {
    let current = current_version(conn)?;
    for (version, sql) in (1_i64..).zip(MIGRATIONS) {
        if version <= current {
            continue;
        }
        conn.execute_batch(&format!(
            "BEGIN;\n{sql}\nPRAGMA user_version = {version};\nCOMMIT;"
        ))
        .inspect_err(|_| {
            let _ = conn.execute_batch("ROLLBACK;");
        })?;
        log::info!("database migrated to v{version}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrate_is_idempotent() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        migrate(&conn).unwrap();
        assert_eq!(current_version(&conn).unwrap(), LATEST_VERSION);
    }

    #[test]
    fn categories_already_used_by_products_survive_the_v3_update() {
        let conn = Connection::open_in_memory().unwrap();
        for sql in &MIGRATIONS[..2] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 2).unwrap();
        conn.execute(
            "INSERT INTO products (sku, name, category, unit, price_cents, created_at, updated_at)
             VALUES ('G-1', 'Glass', 'Glass & Aluminum', 'pc', 100, 0, 0),
                    ('L-1', '2x4', 'lumber', 'pc', 100, 0, 0)",
            [],
        )
        .unwrap();
        migrate(&conn).unwrap();
        let names: Vec<String> = conn
            .prepare("SELECT name FROM categories")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert!(names.contains(&"Glass & Aluminum".to_string()));
        assert_eq!(
            names
                .iter()
                .filter(|n| n.eq_ignore_ascii_case("lumber"))
                .count(),
            1
        );
    }

    #[test]
    fn v13_shares_an_old_sale_discount_across_its_lines() {
        let conn = Connection::open_in_memory().unwrap();
        for sql in &MIGRATIONS[..12] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 12).unwrap();
        // ₱100 off a ₱900 counter sale (₱300 + ₱600), and a sale with no discount.
        conn.execute_batch(
            "INSERT INTO products (id, sku, name, category, unit, price_cents, created_at, updated_at)
               VALUES (1, 'A', 'A', 'lumber', 'pc', 100, 0, 0);
             INSERT INTO sales (id, receipt_no, created_at, subtotal_cents, discount_cents, total_cents,
               vatable_cents, vat_cents, payment_method, tendered_cents, change_cents)
               VALUES (1, '00000001', 0, 90000, 10000, 80000, 0, 0, 'Cash', 80000, 0),
                      (2, '00000002', 0, 5000, 0, 5000, 0, 0, 'Cash', 5000, 0);
             INSERT INTO sale_items (sale_id, product_id, sku, name, unit, qty, price_cents, line_total_cents)
               VALUES (1, 1, 'A', 'A', 'pc', 1, 30000, 30000), (1, 1, 'A', 'A', 'pc', 1, 60000, 60000),
                      (2, 1, 'A', 'A', 'pc', 1, 5000, 5000);",
        )
        .unwrap();
        migrate(&conn).unwrap();
        let shares: Vec<i64> = conn
            .prepare("SELECT sale_discount_cents FROM sale_items ORDER BY id")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        // 3,333 and 6,666, the leftover centavo on the biggest line.
        assert_eq!(shares, vec![3_333, 6_667, 0]);
    }

    #[test]
    fn v17_points_older_sales_at_their_customer_by_name() {
        let conn = Connection::open_in_memory().unwrap();
        for sql in &MIGRATIONS[..16] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 16).unwrap();
        conn.execute_batch(
            "INSERT INTO customers (id, name, address, created_at) VALUES (7, 'Sample Builders', '', 0);
             INSERT INTO sales (id, receipt_no, created_at, subtotal_cents, discount_cents, total_cents,
               vatable_cents, vat_cents, payment_method, tendered_cents, change_cents, customer)
               VALUES (1, '00000001', 0, 100, 0, 100, 0, 0, 'Charge', 0, 0, 'SAMPLE  BUILDERS'),
                      (2, '00000002', 0, 100, 0, 100, 0, 0, 'Cash', 100, 0, 'sample builders'),
                      (3, '00000003', 0, 100, 0, 100, 0, 0, 'Cash', 100, 0, '');",
        )
        .unwrap();
        migrate(&conn).unwrap();
        let ids: Vec<Option<i64>> = conn
            .prepare("SELECT customer_id FROM sales ORDER BY id")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        // Names are stored squeezed, so a double space in an old sale doesn't match: left for the cleanup.
        assert_eq!(ids, vec![None, Some(7), None]);
    }

    #[test]
    fn newer_database_than_app_is_left_alone() {
        // A user may downgrade by reinstalling an older build: don't touch a newer schema.
        let conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "user_version", LATEST_VERSION + 5)
            .unwrap();
        migrate(&conn).unwrap();
        assert_eq!(current_version(&conn).unwrap(), LATEST_VERSION + 5);
    }
}
