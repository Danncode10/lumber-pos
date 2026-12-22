// Runs in the page before the program (page-shot.mjs): made-up answers in place of Rust, then the clicks and the
// numbered red marks of one picture. Sample data only, never anything of a real store.
(() => {
  const shot = window.__SHOT__;
  const DAY = 86_400_000;
  const now = Date.now();
  const USERS = {
    cashier: { id: 2, username: "ana", staffName: "Sample Ana", level: "cashier" },
    encoder: { id: 3, username: "ben", staffName: "Sample Ben", level: "encoder" },
    admin: { id: 1, username: "boss", staffName: "Sample Boss", level: "admin" },
  };
  const item = (id, sku, name, unit, stock, reorderLevel) => ({
    id, sku, name, category: "Hardware", unit, priceCents: 26500, priceHasVat: true, typedPriceCents: 26500, costCents: 24000, stock, reorderLevel,
    lumber: null, active: true, lowStock: stock <= reorderLevel, levels: { creditCents: 0, priceACents: 0, priceBCents: 0 },
    typedLevels: { creditCents: 0, priceACents: 0, priceBCents: 0 }, location: "RACK1", stockCounted: true,
  });
  const PRODUCTS = [
    { ...item(1, "CEM-0001", "SAMPLE CEMENT 40KG", "bag", 66, 20), category: "Cement", levels: { creditCents: 27500, priceACents: 28500, priceBCents: 0 }, location: "FRONT001" },
    { ...item(2, "HAR-0001", "SAMPLE ADJUSTABLE WRENCH 10\" HEAVY DUTY CHROME", "pc", 0, 0), stockCounted: false },
    item(3, "HAR-0002", "SAMPLE COMMON NAILS 2\"", "kg", 3, 10),
    ...Array.from({ length: 60 }, (_, i) => item(i + 4, `HAR-${String(i + 3).padStart(4, "0")}`, `SAMPLE ITEM ${i + 1}`, "pc", (i * 7) % 40, 0)),
  ];
  // "delivered" in a picture: after the sample delivery of 20 bags at ₱250 was saved.
  if (shot.delivered) Object.assign(PRODUCTS[0], { stock: 86, costCents: 25000 });
  const party = (id, name, address, contact, creditLimitCents = 0, balanceCents = 0, pdcCents = 0) => ({ id, code: String(100 + id), name, address, contact, creditLimitCents, balanceCents, pdcCents });
  const CUSTOMERS = [
    party(1, "SAMPLE BUILDERS", "Sample St., Sample Town", "0900-000-0001", 5000000, 1234500, 500000),
    party(2, "SAMPLE CONTRACTOR AND GENERAL CONSTRUCTION SERVICES", "Lot 5 Block 12, Long Sample Road, Sample Village, Sample Town", "0900-000-0002", 10000000, 8765025),
    party(3, "SAMPLE FURNITURE", "Sample Ave.", "0900-000-0003"),
    party(4, "SAMPLE HOMEOWNER", "", ""),
  ];
  const SUPPLIERS = [
    party(1, "SAMPLE HARDWARE TRADING", "Sample Port Area", "8000-0001"),
    party(2, "SAMPLE STEEL AND CEMENT SUPPLY", "Sample Highway, Sample Town", "8000-0002"),
    party(3, "SAMPLE SUPPLY", "Sample St.", "8000-0003"),
    ...Array.from({ length: 57 }, (_, i) => party(i + 4, `SAMPLE TRADING ${String(i + 4).padStart(2, "0")}`, i % 3 ? "Sample Town" : "", i % 2 ? "8000-0004" : "")),
  ];
  const names = (...list) => list.map((name, i) => ({ id: i + 1, name, number: "" }));
  const SETUP_LISTS = {
    bank_supplier: [{ id: 1, name: "SAMPLE BANK", number: "000120" }, { id: 2, name: "SAMPLE SAVINGS BANK", number: "004501" }],
    bank_customer: [{ id: 1, name: "SAMPLE CUSTOMER BANK", number: "1" }, { id: 2, name: "SAMPLE RURAL BANK", number: "1" }],
    location: names("FRONT001", "FRONT002", ...Array.from({ length: 60 }, (_, i) => `RACK${i + 1}`), "YARD"),
    expense: names("ELECTRICITY", "GASOLINE", "MEALS", "SUPPLIES"),
  };
  // Utang (Charge): who owes. "paid" in the list after Mark as paid isn't needed: one picture, one state.
  const CHARGES = [
    [603, "SAMPLE BUILDERS", 0, 30, 110000, 0], [598, "SAMPLE CONTRACTOR AND GENERAL CONSTRUCTION SERVICES", -5, 7, 345000, 0],
    [590, "SAMPLE FURNITURE", -18, 15, 92500, 50000], [571, "SAMPLE HOMEOWNER", -45, 30, 26500, 0],
  ].map(([no, customer, sold, days, totalCents, paidCents], i) => ({ id: i + 1, invRef: `T0${no}`, customerId: i + 1, customer, at: now + sold * DAY, dueAt: now + (sold + days) * DAY, totalCents, paidCents, balanceCents: totalCents - paidCents, paidAt: null }));
  const off = (d, cents) => (!d || d.kind === "none" ? 0 : d.kind === "percent" ? Math.round((cents * d.value) / 100) : d.value);
  const quote = ({ lines, discount }) => {
    const out = lines.map((l) => {
      const p = PRODUCTS.find((x) => x.id === l.productId);
      const listPriceCents = { retail: p.priceCents, terms30: p.levels.creditCents, terms60: p.levels.priceACents }[l.level];
      const priceCents = l.adjust?.overrideCents ?? listPriceCents;
      const discountCents = off(l.adjust?.discount, priceCents * l.qty);
      return { productId: p.id, sku: p.sku, name: p.name, unit: p.unit, qty: l.qty, priceCents, listPriceCents, discountCents, lineTotalCents: priceCents * l.qty - discountCents, stock: p.stock, level: l.level, overrideReason: l.adjust?.reason ?? "" };
    });
    const subtotalCents = out.reduce((n, l) => n + l.lineTotalCents, 0);
    const discountCents = off(discount, subtotalCents);
    const totalCents = subtotalCents - discountCents;
    const vatableCents = Math.round(totalCents / 1.12);
    return { lines: out, totals: { subtotalCents, discountCents, totalCents, vatableCents, vatCents: totalCents - vatableCents, withVat: true } };
  };
  const ANSWERS = {
    cart_quote: quote,
    sale_checkout: ({ input }) => {
      const q = quote(input);
      return {
        id: 1, receiptNo: "00000602", createdAt: now, customer: input.customer, totals: q.totals, paymentMethod: input.payment.method, tenderedCents: q.totals.totalCents, changeCents: 0, reference: input.payment.reference, itemCount: q.lines.length,
        items: q.lines.map((l) => ({ ...l, priceLevel: l.level, saleDiscountCents: 0 })), ...input.invoice, encodedBy: "ana",
      };
    },
    booklet_of: () => ({ controlNo: 12, outside: false }),
    products_prices_at: ({ productIds }) => productIds.map((productId) => ({ productId, cashCents: 26000, costCents: 23500, creditCents: 27000, priceACents: 28000, priceBCents: 0 })),
    item_terms_list: () => (shot.savedTerms ? [{ days: 12, priceCents: 27000 }] : []),
    activity_page: ({ query, offset, limit }) => {
      const said = [
        ["boss", "Price changed", "N-001 SAMPLE NAILS 2\" · Cash Price ₱75.00 → ₱80.00", "items", 4],
        ["ana", "Sale saved", "INV REF NO T0012 · SAMPLE BUILDERS · ₱1,250.00", "selling", 18],
        ["ana", "Log on", "", "staff", 25],
        ["boss", "Password changed", "ana", "staff", 40],
        ["boss", "Level changed", "ana · cashier → encoder", "staff", 41],
        ["ana", "Invoice item deleted", "INV REF NO T0009 · SAMPLE PLYWOOD 1/4 · Qty 2 · Price ₱420.00 · Amount ₱840.00", "selling", 1500],
        ["boss", "Customer added", "SAMPLE BUILDERS · Company SAMPLE BUILDERS · Code 12 · Address Sample Street", "people", 1530],
        ["boss", "Delivery saved", "INV REF NO D-0001 · SAMPLE SUPPLY · 3 items · ₱12,500.50", "deliveries", 1560],
        ["", "Log on refused", "ann", "staff", 1600],
      ];
      const all = Array.from({ length: 126 }, (_, i) => {
        const [username, action, detail, work, min] = said[i % said.length];
        return { id: 1000 - i, at: now - (min + Math.floor(i / said.length) * 1700) * 60000, username, staffName: username === "boss" ? "Sample Boss" : username ? "Ana Sample" : "", action, detail, work };
      }).filter((r) => (!query.work || r.work === query.work) && `${r.action} ${r.detail}`.toLowerCase().includes(query.find.toLowerCase()));
      return { items: all.slice(offset, offset + limit), total: all.length, staff: [{ id: 1, username: "ana", active: true }, { id: 2, username: "boss", active: true }] };
    },
    activity_one: ({ id }) =>
      (1000 - id) % 9 === 5
        ? { around: [], sheet: { title: "INV REF NO T0009 · SAMPLE PLYWOOD 1/4", lines: [], fields: [["Qty", "2"], ["Price", "₱420.00"], ["Amount", "₱840.00"], ["Customer", "SAMPLE BUILDERS"], ["Invoice Total", "₱1,635.00"]].map(([label, old]) => ({ label, old, new: null })) } }
        : (1000 - id) % 9 === 1
          ? { around: [], sheet: { title: "INV REF NO T0012", lines: ["SAMPLE CEMENT 40KG · 4 bag × ₱265.00 = ₱1,060.00", "SAMPLE NAILS 2\" · 2 kg × ₱95.00 = ₱190.00"], fields: [["Customer", "SAMPLE BUILDERS"], ["Date", "2026-12-17"], ["INV TYPE", "CHARGE"], ["Terms", "30 Days"], ["Sales Agent", "ana"], ["Total", "₱1,250.00"]].map(([label, v]) => ({ label, old: null, new: v })) } }
          : { around: [], sheet: { title: "N-001 SAMPLE NAILS 2\"", lines: [], fields: [["Cash Price", "₱75.00", "₱80.00"], ["Unit Price", "₱60.00", "₱62.00"], ["Category", "NAILS", "NAILS"], ["Um", "kg", "kg"], ["Stock on Hand", "40", "40"], ["Stante Location", "A1", "A1"]].map(([label, old, v]) => ({ label, old, new: v })) } },
    charges_page: ({ filter, query }) => {
      const today = new Date().setHours(0, 0, 0, 0);
      const items = CHARGES.filter((c) => c.customer.toLowerCase().includes(query.toLowerCase()) && (filter === "late" ? c.dueAt < today : filter === "collect" ? c.dueAt < today + 8 * DAY : filter === "unpaid"));
      if (filter === "collect") items.sort((x, y) => x.dueAt - y.dueAt);
      return { items, total: items.length, balanceCents: items.reduce((n, c) => n + c.balanceCents, 0) };
    },
    auth_status: () => ({ needsSetup: false, user: shot.user ? USERS[shot.user] : null }),
    auth_log_on: () => Promise.reject({ kind: "invalid", message: "Wrong Username or Password." }),
    app_info: () => ({ name: "Lumber POS", version: "1.0.0", logDir: "", dataDir: "" }),
    store_get: () => ({ storeName: "Sample Lumber and Hardware", address: "Sample Street", tin: "", phone: "", receiptFooter: "Thank you!", developerEmail: "" }),
    lan_status: () => ({ enabled: false, running: false, port: 8787, address: null, problem: null, devices: [] }),
    lan_history: () => [],
    users_list: () => Object.values(USERS),
    payment_next_id: () => 12,
    payments_unpaid: ({ party }) =>
      party === "supplier"
        ? [{ id: 21, invRef: "DR-1001", at: now - 5 * DAY, dueAt: now + 25 * DAY, totalCents: 450000, paidCents: 0, balanceCents: 450000 }]
        : [
            { id: 10, invRef: "T0602", at: now - 10 * DAY, dueAt: now + 20 * DAY, totalCents: 79500, paidCents: 0, balanceCents: 79500 },
            { id: 11, invRef: "T0603", at: now - 5 * DAY, dueAt: now + 25 * DAY, totalCents: 34000, paidCents: 0, balanceCents: 34000 },
          ],
    paid_list: () => ({
      items: [
        { lineId: 1, paymentId: 12, partyId: 1, partyName: "SAMPLE BUILDERS", invRef: "T0602", paidAt: now, amountCents: 79500, maxCents: 79500, mode: "Cash", bank: "", checkNo: "", checkDate: null, orNo: "OR-0101", remarks: "" },
        { lineId: 2, paymentId: 12, partyId: 1, partyName: "SAMPLE BUILDERS", invRef: "T0603", paidAt: now, amountCents: 20500, maxCents: 34000, mode: "Cash", bank: "", checkNo: "", checkDate: null, orNo: "OR-0101", remarks: "" },
        { lineId: 3, paymentId: 11, partyId: 3, partyName: "SAMPLE FURNITURE", invRef: "T0590", paidAt: now - 2 * DAY, amountCents: 50000, maxCents: 92500, mode: "Check", bank: "SAMPLE CUSTOMER BANK", checkNo: "555001", checkDate: now + 28 * DAY, orNo: "OR-0098", remarks: "PDC" },
      ],
      total: 3,
    }),
    payment_next_check: () => "000120",
    customer_bank_add: ({ name }) => ({ id: 99, name, number: "" }),
    expense_description_add: ({ name }) => ({ id: 99, name: name.toUpperCase(), number: "", items: 0 }),
    voucher_received_names: () => ["Sample Ana", "Sample Ben"],
    booklets_plan: ({ controlNo, startNo, endNo }) => Array.from({ length: Math.ceil((endNo - startNo + 1) / 50) }, (_, i) => i).map((i) => ({ controlNo: controlNo + i, startNo: startNo + i * 50, endNo: startNo + i * 50 + 49 })),
    booklets_list: () => ({ items: [0, 1, 2].map((i) => ({ controlNo: 12 - i, startNo: 551 - i * 50, endNo: 600 - i * 50 })), total: 3 }),
    adjustments_list: () => ({
      items: [
        { id: 1, party: "customer", partyId: 1, partyName: "SAMPLE BUILDERS", kind: "plus", at: now - DAY, refNo: "INT-1", description: "Late interest", amountCents: 15000 },
        { id: 2, party: "customer", partyId: 1, partyName: "SAMPLE BUILDERS", kind: "minus", at: now - 2 * DAY, refNo: "LESS-1", description: "Goodwill rebate", amountCents: 5000 },
      ],
      total: 2,
    }),
    balances_page: () => ({ items: [{ id: 2, code: "12", name: "SAMPLE BUILDERS", openingCents: 0, asOfMs: null }], total: 1 }),
    purchase_ref_used: () => false,
    transfer_next_ref: () => "0001",
    parties_save: ({ input }) => ({ ...input, id: 99, code: "161", balanceCents: 0, pdcCents: 0 }),
    sale_edit_find: () =>
      shot.twoItems
        ? {
            saleId: 7, invRef: "T0602", soldAt: now - DAY, customer: "SAMPLE BUILDERS", invType: "CHARGE", terms: "30 Days", totalCents: 96500, agent: "ana", encodedBy: "ana",
            lines: [
              { id: 1, productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", qty: 3, priceCents: 26500, discountCents: 0, amountCents: 79500 },
              { id: 2, productId: 3, sku: "HAR-0002", name: "SAMPLE COMMON NAILS 2\"", unit: "kg", qty: 2, priceCents: 8500, discountCents: 0, amountCents: 17000 },
            ],
          }
        : {
            saleId: 7, invRef: "T0602", soldAt: now - DAY, customer: "SAMPLE BUILDERS", invType: "CHARGE", terms: "30 Days", totalCents: shot.fourBags ? 106000 : 79500, agent: "ana", encodedBy: "ana",
            lines: [{ id: 1, productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", qty: shot.fourBags ? 4 : 3, priceCents: 26500, discountCents: 0, amountCents: shot.fourBags ? 106000 : 79500 }],
          },
    customers_search: () => [{ name: "SAMPLE BUILDERS", address: "Sample Street" }],
    sale_vat_default: () => true,
    sales_people: () => ({ staff: ["ana", "ben"], agents: ["ana", "ben"], encoders: ["ana", "ben"] }),
    setup_list: ({ kind, query, offset, limit }) => {
      const items = SETUP_LISTS[kind].filter((r) => r.name.toLowerCase().includes(query.toLowerCase()));
      return { items: items.slice(offset, offset + limit), total: items.length };
    },
    products_list: ({ filter }) => {
      const q = (filter.query ?? "").toLowerCase();
      // Show hidden: one hidden item on top (made up, added by mistake).
      const all = filter.includeInactive ? [{ ...PRODUCTS[0], id: 999, sku: "NF-0001", name: "SAMPLE CEMENT (TWICE)", stock: 0, active: false }, ...PRODUCTS] : PRODUCTS;
      const items = all.filter((p) => (p.name + p.sku + p.location).toLowerCase().includes(q) && (!filter.category || p.category === filter.category));
      return { items: items.slice(filter.offset ?? 0, (filter.offset ?? 0) + (filter.limit ?? 50)), total: items.length };
    },
    product_suggest_sku: ({ category }) => `${category.slice(0, 3).toUpperCase()}-0002`,
    products_similar: () => [],
    lumber_quote: ({ spec }) => {
      const boardFeet = Math.round((spec.thicknessIn * spec.widthIn * spec.lengthFt * 100) / 12) / 100;
      return { boardFeet, piecePriceCents: Math.round(boardFeet * spec.rateCents) };
    },
    product_locations: () => ["FRONT001", "RACK1", "YARD"],
    price_history: () => {
      const change = (n, field, oldCents, newCents, note) => ({ atMs: now - n * DAY, field, oldCents, newCents, changedBy: "ben", note });
      const sold = (n, invNo, customer, qty, priceCents, level) => ({ atMs: now - n * DAY, invNo, customer, qty, priceCents, costCents: 24000, level });
      return {
        changes: [change(90, "cash", null, 25500, "Product Entry"), change(90, "cost", null, 23000, "Product Entry"), change(40, "cost", 23000, 24000, "Product Delivery Entry, INV REF NO DR-0990"), change(30, "cash", 25500, 26500, "Product Entry")],
        sold: [sold(3, "T0597", "SAMPLE BUILDERS", 4, 27500, "terms30"), sold(12, "T0580", "", 2, 26500, "retail"), sold(60, "T0512", "", 10, 25500, "retail")], soldTotal: 3,
      };
    },
    stock_ledger: ({ productId }) => {
      const p = PRODUCTS.find((x) => x.id === productId);
      const day = (n) => new Date(2026, 11, n).getTime();
      const line = (o) => ({ atMs: day(1), reference: "", party: "", priceCents: 0, qtyIn: 0, qtyOut: 0, balance: 0, agent: "", secNo: "", encoder: "", kind: "", opening: false, ...o });
      const rows = [
        line({ atMs: 0, reference: "Beg. Bal", opening: true }),
        line({ reference: "Product Entry", party: "Stock counted by Sample Ben", qtyIn: 70, balance: 70, encoder: "ben", kind: "Count" }),
        line({ atMs: day(9), reference: "000551", party: "SAMPLE BUILDERS", priceCents: 26500, qtyOut: 4, balance: 66, secNo: "00000012", encoder: "ana", kind: "SALES" }),
        line({ atMs: day(16), reference: "DR-1001", party: "SAMPLE STEEL AND CEMENT SUPPLY", priceCents: 25000, qtyIn: 20, balance: 86, encoder: "ana", kind: "Dlvry" }),
      ];
      return { item: p, rows, totalRows: 3, closing: 86, difference: null };
    },
    purchase_edit_find: () => ({
      id: 1, invRef: "DR-1001", invType: "CHARGE", poNumber: "", supplierId: 2, supplier: "SAMPLE STEEL AND CEMENT SUPPLY", address: "Sample Highway, Sample Town", purchasedAt: now, termsDays: 30, dueAt: now + 30 * DAY, totalCents: 500000, freightCents: 10000, encodedBy: "ana",
      items: [{ id: 1, productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", qty: 20, unitCostCents: 25000, retailCents: 26500, freightCents: 500, amountCents: 500000 }],
    }),
    price_preview: ({ cents }) => ({ shelfCents: cents, vatableCents: Math.round(cents / 1.12), vatCents: cents - Math.round(cents / 1.12) }),
    categories_in_use: () => [{ name: "Cement", count: 4 }, { name: "Hardware", count: 120 }, { name: "Lumber", count: 36 }],
    setup_list_save: ({ id, name, number }) => ({ id: id ?? 99, name: name.toUpperCase(), number, items: id ? 12 : 0 }),
    category_rename: ({ name }) => ({ name, items: 12 }),
    category_remove: ({ name }) => Promise.reject({ kind: "invalid", message: `4 items are in ${name} (hidden ones count too). Change their Category in Product Entry first.` }),
    categories_list: () => ["Cement", "Electrical", "Good Lumber", "Hardware", "Lumber", "Paint", "Plumbing", "Plywood", "Roofing", "Steel", "Tiles", "Tools"],
    units_list: () => [["bag", false], ["bd.ft", true], ["gal", true], ["kg", true], ["pc", false], ["roll", false]],
    parties_next_code: () => "161",
    parties_list: ({ party, query, offset, limit }) => {
      const q = query.toLowerCase();
      const items = (party === "customer" ? CUSTOMERS : SUPPLIERS).filter((r) => r.name.toLowerCase().includes(q) || r.code.includes(q));
      return { items: items.slice(offset, offset + limit), total: items.length };
    },
    cash_flow: () => ({ salesCount: 12, salesCents: 1845000, expenseCount: 2, expenseCents: 170000, netCents: 1675000 }),
    sales_entries: () => ({
      totalRows: 3,
      totals: { cashCents: 89500, creditCents: 79500, costCents: 147500, profitCents: 21500 },
      rows: [
        { saleId: 1, soldAt: now, invNo: "T0604", customer: "Cash / Walk-in", description: "SAMPLE CEMENT 40KG", qty: 3, unitCostCents: 24000, priceCents: 26500, cashCents: 79500, creditCents: 0, netCents: 7500, freightCents: 0, cmCents: 2500, tcmCents: 7500, costCents: 72000, paymentMethod: "Cash", reference: "" },
        { saleId: 2, soldAt: now - 3600000, invNo: "T0603", customer: "SAMPLE BUILDERS", description: "SAMPLE CEMENT 40KG", qty: 3, unitCostCents: 24000, priceCents: 26500, cashCents: 0, creditCents: 79500, netCents: 7500, freightCents: 0, cmCents: 2500, tcmCents: 7500, costCents: 72000, paymentMethod: "Cash", reference: "" },
        { saleId: 3, soldAt: now - 7200000, invNo: "T0602", customer: "SAMPLE HOMEOWNER", description: 'SAMPLE COMMON NAILS 2"', qty: 1, unitCostCents: 7500, priceCents: 10000, cashCents: 10000, creditCents: 0, netCents: 2500, freightCents: 0, cmCents: 2500, tcmCents: 2500, costCents: 7500, paymentMethod: "GCash", reference: "GC-88412" },
      ],
    }),
    products_low_stock: () => ({ items: [item(1, "HW-0001", "SAMPLE NAIL 3", "kg", 4, 10), item(2, "CEM-0001", "SAMPLE CEMENT 40KG", "bag", 8, 20)], total: 2, notCounted: 0 }),
    papers_page: ({ kind, query, offset, limit }) => {
      const sale = kind === "sale";
      const firstTotal = shot.twoItems ? 96500 : shot.fourBags ? 106000 : 79500;
      const all = Array.from({ length: 124 }, (_, i) => ({
        at: now - i * 2 * DAY, invRef: sale ? `T${String(2 - i + 600).padStart(4, "0")}` : `DR-${1001 - i}`, party: sale ? (i % 3 ? "SAMPLE WALK-IN" : "SAMPLE BUILDERS") : i % 3 ? "SAMPLE HARDWARE TRADING" : "SAMPLE STEEL AND CEMENT SUPPLY",
        invType: i % 4 ? "CASH" : "CHARGE", totalCents: sale && i === 0 ? firstTotal : (sale ? 79500 : 500000) + i * 12500, item: i % 5 ? `SAMPLE ITEM ${i}` : "SAMPLE CEMENT 40KG", unit: i % 5 ? "pc" : "bag", qty: sale ? (i === 0 && shot.fourBags ? 4 : 3) : 20, lines: i === 0 && shot.twoItems ? 2 : i % 5 ? 2 : 1,
      }));
      const q = query.toLowerCase();
      const items = all.filter((x) => (x.invRef + x.party + x.item).toLowerCase().includes(q));
      return { items: items.slice(offset, offset + limit), total: items.length };
    },
    papers_set_dates: () => null,
    papers_delete: () => null,
    paper_balance: ({ kind }) => (kind === "sale" ? (shot.twoItems ? 96500 : shot.fourBags ? 106000 : 79500) : 500000),
    paper_last_ref: () => "DR-1000",
    sales_return_next_ref: () => "SRT2",
    sales_return_invoice: () => ({
      saleId: 1, invRef: "T0602", customer: "SAMPLE BUILDERS", invType: "CHARGE", soldAt: now - 2 * DAY,
      lines: [
        { saleItemId: 1, productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", soldQty: 4, returnedQty: 0, priceCents: 26500 },
        { saleItemId: 2, productId: 3, sku: "HW-0002", name: 'SAMPLE COMMON NAILS 2"', unit: "kg", soldQty: 2, returnedQty: 0, priceCents: 8500 },
      ],
    }),
    sales_return_list: () => ({
      items: [
        { id: 1, refNo: "SRT1", invRef: "T0602", customer: "SAMPLE BUILDERS", reason: "Extra bag returned", at: now - DAY, totalCents: 26500, itemCount: 1 },
      ],
      total: 1,
    }),
    sales_return_find: () => ({
      id: 1, refNo: "SRT1", saleId: 1, invRef: "T0602", customer: "SAMPLE BUILDERS", reason: "Extra bag returned", at: now - DAY, totalCents: 26500,
      lines: [{ id: 1, saleItemId: 1, productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", qty: 1, priceCents: 26500, amountCents: 26500 }],
    }),
    purchase_return_next_ref: () => "PRT2",
    purchase_return_invoice: () => ({
      purchaseId: 1, invRef: "DR-1001", supplier: "SAMPLE STEEL AND CEMENT SUPPLY", invType: "CHARGE", boughtAt: now - 3 * DAY,
      lines: [
        { purchaseItemId: 1, productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", boughtQty: 20, returnedQty: 0, priceCents: 25000 },
      ],
    }),
    purchase_return_list: () => ({
      items: [
        { id: 1, refNo: "PRT1", invRef: "DR-1001", supplier: "SAMPLE STEEL AND CEMENT SUPPLY", reason: "Damaged bags", at: now - DAY, totalCents: 50000, itemCount: 1 },
      ],
      total: 1,
    }),
    purchase_return_find: () => ({
      id: 1, refNo: "PRT1", purchaseId: 1, invRef: "DR-1001", supplier: "SAMPLE STEEL AND CEMENT SUPPLY", reason: "Damaged bags", at: now - DAY, totalCents: 50000,
      lines: [{ id: 1, purchaseItemId: 1, productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", qty: 2, priceCents: 25000, amountCents: 50000 }],
    }),
    transfer_next_ref: ({ direction }) => (direction === "in" ? "DLR2" : "STK2"),
    transfer_list: ({ direction }) => ({
      items: direction === "in"
        ? [{ id: 1, direction: "in", invType: "DELIVER", refNo: "DLR1", invRef: "", reason: "Repacked from bulk box", supplier: "", at: now - DAY, itemCount: 1 }]
        : [{ id: 1, direction: "out", invType: "STK TRA", refNo: "STK1", invRef: "", reason: "Damaged / wet bag", supplier: "", at: now - DAY, itemCount: 1 }],
      total: 1,
    }),
    transfer_find: () => ({
      id: 1, direction: "out", invType: "STK TRA", refNo: "STK1", invRef: "", reason: "Damaged / wet bag", supplier: "", at: now - DAY,
      lines: [{ id: 1, productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", direction: "out", qty: 1, note: "" }],
    }),
    view_purchase_insights: () => ({
      summary: { spendCents: 6150000, cashCents: 1650000, creditCents: 4500000, freightCents: 185000, freightPct: 3.0, deliveriesCount: 14, qtyReceived: 420, uniqueItems: 12, suppliersCount: 3 },
      topSuppliers: [
        { supplierId: 2, supplier: "SAMPLE STEEL AND CEMENT SUPPLY", deliveries: 7, cashCents: 500000, creditCents: 3600000, spendCents: 4100000, freightCents: 125000, sharePct: 66.7 },
        { supplierId: 1, supplier: "SAMPLE HARDWARE TRADING", deliveries: 5, cashCents: 850000, creditCents: 900000, spendCents: 1750000, freightCents: 60000, sharePct: 28.5 },
        { supplierId: 3, supplier: "SAMPLE SUPPLY", deliveries: 2, cashCents: 300000, creditCents: 0, spendCents: 300000, freightCents: 0, sharePct: 4.9 },
      ],
      topSpendItems: [
        { productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", deliveries: 6, qtyReceived: 180, spendCents: 4050000, stock: 16, reorderLevel: 20 },
        { productId: 3, sku: "HW-0002", name: 'SAMPLE COMMON NAILS 2"', unit: "kg", deliveries: 4, qtyReceived: 140, spendCents: 980000, stock: 3, reorderLevel: 10 },
      ],
      mostRestocked: [
        { productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", deliveries: 6, qtyReceived: 180, spendCents: 4050000, stock: 16, reorderLevel: 20 },
        { productId: 3, sku: "HW-0002", name: 'SAMPLE COMMON NAILS 2"', unit: "kg", deliveries: 4, qtyReceived: 140, spendCents: 980000, stock: 3, reorderLevel: 10 },
      ],
      topFreight: [
        { supplierId: 2, supplier: "SAMPLE STEEL AND CEMENT SUPPLY", deliveries: 7, cashCents: 500000, creditCents: 3600000, spendCents: 4100000, freightCents: 125000, sharePct: 66.7 },
        { supplierId: 1, supplier: "SAMPLE HARDWARE TRADING", deliveries: 5, cashCents: 850000, creditCents: 900000, spendCents: 1750000, freightCents: 60000, sharePct: 28.5 },
      ],
      costHikes: [
        { productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", firstCostCents: 23000, lastCostCents: 25000, changePct: 8.7, deliveries: 6 },
      ],
    }),
    view_item_insights: () => ({
      summary: { revenueCents: 4850000, costCents: 3890000, profitCents: 960000, marginPct: 19.8, qtySold: 248, invoicesCount: 64, uniqueItemsSold: 18, restockDeliveries: 11 },
      mostProfitable: [
        { productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", qty: 140, invoices: 38, revenueCents: 3710000, costCents: 3150000, profitCents: 560000, marginPct: 15.1, stock: 16, reorderLevel: 20 },
        { productId: 3, sku: "HW-0002", name: 'SAMPLE COMMON NAILS 2"', unit: "kg", qty: 85, invoices: 29, revenueCents: 765000, costCents: 510000, profitCents: 255000, marginPct: 33.3, stock: 3, reorderLevel: 10 },
        { productId: 2, sku: "HAR-0001", name: 'SAMPLE ADJUSTABLE WRENCH 10"', unit: "pc", qty: 23, invoices: 14, revenueCents: 375000, costCents: 230000, profitCents: 145000, marginPct: 38.7, stock: null, reorderLevel: 0 },
      ],
      fastestMoving: [
        { productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", qty: 140, invoices: 38, revenueCents: 3710000, costCents: 3150000, profitCents: 560000, marginPct: 15.1, stock: 16, reorderLevel: 20 },
        { productId: 3, sku: "HW-0002", name: 'SAMPLE COMMON NAILS 2"', unit: "kg", qty: 85, invoices: 29, revenueCents: 765000, costCents: 510000, profitCents: 255000, marginPct: 33.3, stock: 3, reorderLevel: 10 },
        { productId: 2, sku: "HAR-0001", name: 'SAMPLE ADJUSTABLE WRENCH 10"', unit: "pc", qty: 23, invoices: 14, revenueCents: 375000, costCents: 230000, profitCents: 145000, marginPct: 38.7, stock: null, reorderLevel: 0 },
      ],
      mostRestocked: [
        { productId: 1, sku: "CEM-0001", name: "SAMPLE CEMENT 40KG", unit: "bag", deliveries: 6, qtyReceived: 180, spendCents: 4050000, stock: 16, reorderLevel: 20 },
        { productId: 3, sku: "HW-0002", name: 'SAMPLE COMMON NAILS 2"', unit: "kg", deliveries: 3, qtyReceived: 100, spendCents: 600000, stock: 3, reorderLevel: 10 },
        { productId: 2, sku: "HAR-0001", name: 'SAMPLE ADJUSTABLE WRENCH 10"', unit: "pc", deliveries: 2, qtyReceived: 30, spendCents: 300000, stock: null, reorderLevel: 0 },
      ],
      topCustomers: [
        { customer: "SAMPLE BUILDERS", invoices: 18, qty: 112, revenueCents: 2450000, profitCents: 465000 },
        { customer: "Cash / Walk-in", invoices: 34, qty: 96, revenueCents: 1620000, profitCents: 355000 },
        { customer: "SAMPLE FURNITURE", invoices: 12, qty: 40, revenueCents: 780000, profitCents: 140000 },
      ],
      lowMargin: [
        { productId: 9, sku: "STL-0004", name: "SAMPLE DEFORMED BAR 10MM", unit: "pc", qty: 50, invoices: 6, revenueCents: 925000, costCents: 890000, profitCents: 35000, marginPct: 3.8, stock: 12, reorderLevel: 10 },
      ],
    }),
    ledger_page: ({ party }) =>
      party === "supplier"
        ? {
            name: "SAMPLE STEEL AND CEMENT SUPPLY",
            address: "Sample Highway",
            creditLimitCents: 0,
            pdcCents: 150000,
            balanceCents: 250000,
            total: 3,
            items: [
              { at: now - DAY, invNo: "PRT1", description: "Purchase Return", debitCents: 0, creditCents: 50000, balanceCents: 250000, mode: "", bank: "", checkNo: "", checkDate: null, orNo: "" },
              { at: now - 2 * DAY, invNo: "DR-1001", description: "Payment", debitCents: 0, creditCents: 150000, balanceCents: 300000, mode: "Check", bank: "SAMPLE BANK", checkNo: "000120", checkDate: now + 15 * DAY, orNo: "OR-0201" },
              { at: now - 5 * DAY, invNo: "DR-1001", description: "CHARGE", debitCents: 450000, creditCents: 0, balanceCents: 450000, mode: "", bank: "", checkNo: "", checkDate: null, orNo: "" },
            ],
          }
        : {
            name: "SAMPLE BUILDERS",
            address: "Sample Street",
            creditLimitCents: 5000000,
            pdcCents: 50000,
            balanceCents: 1234500,
            total: 4,
            items: [
              { at: now - DAY, invNo: "SRT1", description: "Sales Return", debitCents: 0, creditCents: 26500, balanceCents: 1234500, mode: "", bank: "", checkNo: "", checkDate: null, orNo: "" },
              { at: now - 2 * DAY, invNo: "T0602", description: "Payment", debitCents: 0, creditCents: 100000, balanceCents: 1261000, mode: "Cash", bank: "", checkNo: "", checkDate: null, orNo: "OR-0101" },
              { at: now - 4 * DAY, invNo: "T0603", description: "CHARGE", debitCents: 34000, creditCents: 0, balanceCents: 1361000, mode: "", bank: "", checkNo: "", checkDate: null, orNo: "" },
              { at: now - 8 * DAY, invNo: "T0602", description: "CHARGE", debitCents: 1327000, creditCents: 0, balanceCents: 1327000, mode: "", bank: "", checkNo: "", checkDate: null, orNo: "" },
            ],
          },
    view_page: ({ query }) =>
      query?.kind === "salesPerItem"
        ? {
            columns: [
              { label: "Trandate", kind: "date" },
              { label: "Inv. no", kind: "text" },
              { label: "Customer", kind: "text" },
              { label: "Description", kind: "text" },
              { label: "Qty", kind: "qty" },
              { label: "Unit Cost", kind: "cents" },
              { label: "S-Price", kind: "cents" },
              { label: "Cash", kind: "cents" },
              { label: "Credit", kind: "cents" },
              { label: "Profit", kind: "cents" },
            ],
            totalRows: 2,
            dated: true,
            totals: [
              { label: "Total Cash ===>", kind: "cents", value: 96000 },
              { label: "Total Credit ===>", kind: "cents", value: 85500 },
              { label: "Total Profit===>", kind: "cents", value: 30750 },
              { label: "Total Qty ===>", kind: "qty", value: 5 },
            ],
            rows: [
              { link: 1, cells: [now, "T0604", "SAMPLE BUILDERS", "SAMPLE CEMENT 40KG", 3, 24000, 28500, 0, 85500, 13500] },
              { link: 2, cells: [now - DAY, "T0603", "Cash / Walk-in", 'SAMPLE ADJUSTABLE WRENCH 10"', 2, 34125, 48000, 96000, 0, 27750] },
            ],
          }
        : query?.kind === "unpaidCustomer"
        ? {
            columns: [
              { label: "Trandate", kind: "date" },
              { label: "Invref", kind: "text" },
              { label: "Company", kind: "text" },
              { label: "Cramnt", kind: "cents" },
              { label: "Paid", kind: "cents" },
              { label: "Balance", kind: "cents" },
              { label: "Datedue", kind: "date" },
              { label: "Terms", kind: "text" },
            ],
            totalRows: 3,
            dated: true,
            totals: [
              { label: "Total Cramnt ===>", kind: "cents", value: 458500 },
              { label: "Total Balance ===>", kind: "cents", value: 358500 },
            ],
            rows: [
              { link: 1, cells: [now - 5 * DAY, "T0603", "SAMPLE BUILDERS", 79500, 20500, 59000, now + 25 * DAY, "30 Days"] },
              { link: 2, cells: [now - 10 * DAY, "T0598", "SAMPLE CONTRACTOR AND GENERAL CONSTRUCTION SERVICES", 345000, 79500, 265500, now + 2 * DAY, "30 Days"] },
              { link: 3, cells: [now - 14 * DAY, "T0590", "SAMPLE FURNITURE", 34000, 0, 34000, now - 3 * DAY, "30 Days"] },
            ],
          }
        : query?.kind === "salesReturns"
        ? {
            columns: [
              { label: "Trandate", kind: "date" },
              { label: "REF. NO", kind: "text" },
              { label: "Inv. Ref. No.", kind: "text" },
              { label: "Description", kind: "text" },
              { label: "Um", kind: "text" },
              { label: "Qty", kind: "qty" },
              { label: "Price", kind: "cents" },
              { label: "Amount", kind: "cents" },
              { label: "Customer", kind: "text" },
              { label: "Reason", kind: "text" },
            ],
            totalRows: 2,
            dated: true,
            totals: [{ label: "Total ===>", kind: "cents", value: 35000 }],
            rows: [
              { link: 1, cells: [now, "SRT2", "T0602", "SAMPLE CEMENT 40KG", "bag", 1, 26500, 26500, "SAMPLE BUILDERS", "Extra bag returned"] },
              { link: 2, cells: [now - 2 * DAY, "SRT1", "T0598", 'SAMPLE COMMON NAILS 2"', "kg", 1, 8500, 8500, "SAMPLE FURNITURE", "Wrong size bought"] },
            ],
          }
        : query?.kind === "dailyExpense"
        ? {
            columns: [
              { label: "Date", kind: "date" },
              { label: "Ref. no.", kind: "text" },
              { label: "Description Expense", kind: "text" },
              { label: "Cash Out", kind: "cents" },
              { label: "Cash Return", kind: "cents" },
              { label: "Actual Exp", kind: "cents" },
              { label: "Name of Employee", kind: "text" },
              { label: "Particulars", kind: "text" },
            ],
            totalRows: 2,
            dated: true,
            totals: [{ label: "Total Expense", kind: "cents", value: 470000 }],
            rows: [
              { link: 1, cells: [now, "V-0101", "GASOLINE", 150000, 0, 150000, "SAMPLE DRIVER", "Delivery truck fuel"] },
              { link: 2, cells: [now, "V-0102", "ELECTRICITY", 320000, 0, 320000, "Sample Ana", "Monthly shop bill"] },
            ],
          }
        : {
            columns: [], totalRows: 1, dated: true, totals: [{ label: "Check Amt", kind: "cents", value: 1250050 }],
            rows: [{ link: null, cells: [now + 2 * DAY, now - DAY, "SAMPLE SUPPLY", "D-0001", 1250050, "000120", "SAMPLE BANK", ""] }],
          },
  };
  const unknown = new Set();
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
    transformCallback: () => 0,
    invoke: async (cmd, args) => {
      if (cmd.startsWith("plugin:")) return null;
      if (ANSWERS[cmd]) return ANSWERS[cmd](args);
      unknown.add(cmd);
      throw { kind: "internal", message: `No sample answer for ${cmd}` };
    },
  };
  try {
    localStorage.clear();
    localStorage.setItem("lumber-pos.theme", shot.theme ?? "light");
  } catch { /* no storage: the default look */ }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const find = (target) => {
    if (!target.startsWith("text=")) return document.querySelector(target);
    const text = target.slice(5);
    const clean = (s) => s.replace(/[▸▾]/g, "").replace(/\s+/g, " ").trim();
    // A span last: a menu item with a hint under its name.
    for (const tags of ["button, a, h1, h2, h3, label, strong", "span"]) {
      const hit = [...document.querySelectorAll(tags)].find((e) => clean(e.textContent) === text);
      if (hit) return hit;
    }
    return null;
  };
  const need = async (target) => {
    for (let i = 0; i < 40; i++) {
      const el = find(target);
      if (el) return el;
      await wait(50);
    }
    throw new Error(`nothing on the screen matches ${target}`);
  };
  const type = (el, value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  // Outside the box, so the number never covers the words it points at.
  const mark = (el, { n, side = "left" }) => {
    const r = el.getBoundingClientRect();
    const pad = 4;
    const size = 30;
    const box = document.createElement("div");
    box.style.cssText = `position:fixed;z-index:9998;pointer-events:none;border:3px solid #dc2626;border-radius:8px;box-shadow:0 0 0 2px #fff;left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + 2 * pad}px;height:${r.height + 2 * pad}px;box-sizing:border-box`;
    const x = side === "left" ? r.left - pad - size + 5 : side === "right" ? r.right + pad - 5 : r.left + r.width / 2 - size / 2;
    const y = side === "top" ? r.top - pad - size + 5 : side === "bottom" ? r.bottom + pad - 5 : r.top + r.height / 2 - size / 2;
    const dot = document.createElement("div");
    dot.textContent = n;
    dot.style.cssText = `position:fixed;z-index:9999;pointer-events:none;width:${size}px;height:${size}px;border-radius:50%;background:#dc2626;color:#fff;border:2px solid #fff;box-sizing:border-box;display:grid;place-items:center;font:700 16px/1 system-ui,sans-serif;left:${Math.max(2, x)}px;top:${Math.max(2, y)}px`;
    box.className = dot.className = "shot-mark";
    document.body.append(box, dot);
  };

  window.addEventListener("load", async () => {
    const style = document.createElement("style");
    // The practice-data note of the dev app isn't in the store's program.
    style.textContent = ".statusbar__dev{display:none!important}*{animation:none!important;transition:none!important;caret-color:transparent!important}";
    document.head.append(style);
    try {
      await need(shot.user ? ".topbar" : ".logon__card");
      await wait(400);
      for (const [what, target, value] of shot.do ?? []) {
        const el = await need(target);
        if (what === "click") el.click();
        else if (what === "type") type(el, value);
        else if (what === "pick") {
          // A dropdown: pick the choice with this text.
          const choice = [...el.options].find((o) => o.textContent.trim() === value);
          if (!choice) throw new Error(`no choice ${value} in ${target}`);
          el.value = choice.value;
          el.dispatchEvent(new Event("change", { bubbles: true }));
        } else if (what === "scroll") el.scrollIntoView({ block: "start" });
        else throw new Error(`unknown step ${what}`);
        await wait(250);
      }
      const marks = [];
      for (const m of shot.marks ?? []) marks.push([await need(m.at), m]);
      const draw = () => {
        document.querySelectorAll(".shot-mark").forEach((e) => e.remove());
        marks.forEach(([el, m]) => mark(el, m));
      };
      draw();
      // Headless Chrome changes the window's height just before the picture: put the marks back in place.
      window.addEventListener("resize", draw);
      if (unknown.size) throw new Error(`mock.js has no sample answer for: ${[...unknown].join(", ")}`);
    } catch (e) {
      document.documentElement.setAttribute("data-shot-problem", e.message.replace(/"/g, "'"));
    }
  });
})();
