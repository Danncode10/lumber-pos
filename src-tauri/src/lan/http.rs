//! The tablet page and its API (8.2). Every call: only from the shop network, the device's token, the staff's
//! level checked like on the PC (`domain::access`), then the same `db` functions the PC uses.

use super::{Lan, net};
use crate::commands::auth::note_by;
use crate::commands::catalog::{product_save_as, stock_change_as};
use crate::commands::item_terms::{item_terms_remove_as, item_terms_save_as};
use crate::commands::parties::{party_add_as, party_new_as};
use crate::commands::prices::product_set_price_as;
use crate::commands::purchases::purchase_save_as;
use crate::commands::sale_edit::{delete_line_as, edit_line_as};
use crate::commands::sales::checkout_as;
use crate::db::products::StockReason;
use crate::db::sale_edit::{self, EditInvoice};
use crate::db::sales::{self, CartLine, CheckoutInput};
use crate::db::users::{self, User};
use crate::db::{Db, customers, parties, products, purchases, settings, stock};
use crate::domain::access;
use crate::domain::parties::Party;
use crate::domain::products::{ProductInput, ProductQuery, UNITS};
use crate::domain::purchase::PurchaseInput;
use crate::domain::sale::Discount;
use crate::error::{AppError, AppResult};
use axum::extract::{ConnectInfo, Path, Query, Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use std::net::SocketAddr;
use tauri::{AppHandle, Manager, Runtime};

const COOKIE: &str = "lumber_tablet";
const PAGE_ROWS: i64 = 50;

/// Run the server until `stopped` fires (the admin turned tablets off, or the port changed).
pub(super) fn serve<R: Runtime>(
    app: AppHandle<R>,
    listener: std::net::TcpListener,
    stopped: tokio::sync::oneshot::Receiver<()>,
) {
    tauri::async_runtime::spawn(async move {
        let listener = match tokio::net::TcpListener::from_std(listener) {
            Ok(l) => l,
            Err(e) => {
                log::warn!("tablet server could not start: {e}");
                return;
            }
        };
        let router = routes(app);
        let served = axum::serve(
            listener,
            router.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .with_graceful_shutdown(async {
            let _ = stopped.await;
        })
        .await;
        if let Err(e) = served {
            log::warn!("tablet server stopped: {e}");
        }
    });
}

pub(super) fn routes<R: Runtime>(app: AppHandle<R>) -> Router {
    Router::new()
        .route("/", get(page::<R>))
        .route("/assets/{*path}", get(asset::<R>))
        .route("/api/me", get(me::<R>))
        .route("/api/logon", post(log_on::<R>))
        .route("/api/logoff", post(log_off::<R>))
        .route("/api/products", get(find_products::<R>))
        .route("/api/customers", get(find_customers::<R>))
        .route("/api/customers/past", get(past_customers::<R>))
        .route("/api/customers/new", post(add_customer::<R>))
        .route("/api/quote", post(quote::<R>))
        .route("/api/checkout", post(checkout::<R>))
        .route("/api/stock", post(count_stock::<R>))
        .route("/api/low", get(low_stock::<R>))
        .route("/api/tocount", get(to_count::<R>))
        .route("/api/item", post(save_item::<R>))
        .route("/api/item/lists", get(item_lists::<R>))
        .route("/api/item/code", get(item_code::<R>))
        .route("/api/invoices", get(recent_invoices::<R>))
        .route("/api/invoice", get(open_invoice::<R>))
        .route("/api/invoice/line", post(edit_invoice_line::<R>))
        .route("/api/invoice/line/delete", post(delete_invoice_line::<R>))
        .route("/api/moves", get(item_moves::<R>))
        .route(
            "/api/suppliers",
            get(find_suppliers::<R>).post(add_supplier::<R>),
        )
        .route("/api/purchase", post(save_purchase::<R>))
        .route("/api/cmd/{name}", post(run_command::<R>))
        .layer(middleware::from_fn(shop_only))
        .with_state(app)
}

/// Only devices on the shop network; every answer gets strict browser rules (no frames, own scripts only).
async fn shop_only(
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    req: Request,
    next: Next,
) -> Response {
    let host = req
        .headers()
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !net::is_local(addr.ip()) || !net::host_is_address(host) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let mut res = next.run(req).await;
    let h = res.headers_mut();
    h.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
        ),
    );
    h.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    h.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    h.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("no-referrer"),
    );
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    res
}

/// An error as the PC shows it: `{ kind, message }`, with the matching status.
struct ApiError(AppError);

impl From<AppError> for ApiError {
    fn from(e: AppError) -> Self {
        Self(e)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status = match self.0.kind() {
            "logged_off" => StatusCode::UNAUTHORIZED,
            "denied" => StatusCode::FORBIDDEN,
            "invalid" => StatusCode::BAD_REQUEST,
            "not_found" => StatusCode::NOT_FOUND,
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        };
        (status, Json(self.0)).into_response()
    }
}

type ApiResult<T> = Result<Json<T>, ApiError>;

fn token(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .find_map(|c| {
            c.trim()
                .strip_prefix(&format!("{COOKIE}="))
                .map(str::to_string)
        })
}

/// The device's staff, if its level may run `command`.
fn staff<R: Runtime>(
    app: &AppHandle<R>,
    headers: &HeaderMap,
    command: &str,
) -> Result<User, ApiError> {
    let token = token(headers).ok_or(AppError::LoggedOff)?;
    let user = app.state::<Lan>().who(&app.state::<Db>(), &token)?;
    access::check(command, Some(user.level))?;
    Ok(user)
}

fn asset_response<R: Runtime>(app: &AppHandle<R>, path: &str) -> Response {
    match app.asset_resolver().get(path.to_string()) {
        Some(a) => ([(header::CONTENT_TYPE, a.mime_type)], a.bytes).into_response(),
        None => (StatusCode::NOT_FOUND, "Not found").into_response(),
    }
}

async fn page<R: Runtime>(State(app): State<AppHandle<R>>) -> Response {
    asset_response(&app, "tablet.html")
}

async fn asset<R: Runtime>(
    State(app): State<AppHandle<R>>,
    axum::extract::Path(path): axum::extract::Path<String>,
) -> Response {
    if path.contains("..") {
        return StatusCode::NOT_FOUND.into_response();
    }
    asset_response(&app, &format!("assets/{path}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Me {
    user: User,
    store_name: String,
}

async fn me<R: Runtime>(State(app): State<AppHandle<R>>, headers: HeaderMap) -> ApiResult<Me> {
    let user = staff(&app, &headers, "store_get")?;
    let store_name = settings::get(&app.state::<Db>())?.store_name;
    Ok(Json(Me { user, store_name }))
}

#[derive(Deserialize)]
struct LogOn {
    username: String,
    password: String,
}

async fn log_on<R: Runtime>(
    State(app): State<AppHandle<R>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(body): Json<LogOn>,
) -> Result<Response, ApiError> {
    let lan = app.state::<Lan>();
    let db = app.state::<Db>();
    lan.check_fails(addr.ip())?;
    let user = match users::log_on(&db, &body.username, &body.password) {
        Ok(u) => u,
        Err(e) => {
            lan.failed(addr.ip());
            let typed: String = body.username.trim().chars().take(40).collect();
            users::record(
                &db.conn(),
                None,
                "Tablet log on refused",
                &format!("{typed} · {}", addr.ip()),
            )?;
            tokio::time::sleep(std::time::Duration::from_millis(600)).await;
            return Err(e.into());
        }
    };
    let name = net::device_name(
        headers
            .get(header::USER_AGENT)
            .and_then(|v| v.to_str().ok())
            .unwrap_or(""),
    );
    let token = lan.connect(name.clone(), addr.ip(), user.clone())?;
    users::record(
        &db.conn(),
        Some(&user),
        users::TABLET_LOG_ON,
        &format!("{name} · {}", addr.ip()),
    )?;
    let cookie = format!("{COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200");
    let store_name = settings::get(&db)?.store_name;
    let mut res = Json(Me { user, store_name }).into_response();
    if let Ok(v) = HeaderValue::from_str(&cookie) {
        res.headers_mut().insert(header::SET_COOKIE, v);
    }
    Ok(res)
}

async fn log_off<R: Runtime>(State(app): State<AppHandle<R>>, headers: HeaderMap) -> Response {
    if let Some(t) = token(&headers) {
        let left = app.state::<Lan>().log_off(&t);
        if let Some((user, device)) = left {
            note_by(
                &app.state::<Db>(),
                Some(&user),
                &AppResult::Ok(()),
                "Tablet log off",
                |()| device,
            );
        }
    }
    let mut res = StatusCode::NO_CONTENT.into_response();
    res.headers_mut().insert(
        header::SET_COOKIE,
        HeaderValue::from_static("lumber_tablet=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"),
    );
    res
}

#[derive(Deserialize)]
struct Find {
    #[serde(default)]
    q: String,
    #[serde(default)]
    offset: i64,
}

async fn find_products<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Query(f): Query<Find>,
) -> ApiResult<products::ProductPage> {
    staff(&app, &headers, "products_list")?;
    let q = ProductQuery {
        query: f.q,
        offset: f.offset,
        limit: PAGE_ROWS,
        ..ProductQuery::default()
    };
    Ok(Json(products::page(&app.state::<Db>(), &q)?))
}

async fn find_customers<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Query(f): Query<Find>,
) -> ApiResult<Vec<customers::Customer>> {
    staff(&app, &headers, "customers_search")?;
    Ok(Json(customers::search(&app.state::<Db>(), &f.q, 20)?))
}

/// The CUSTOMER picker: who bought most recently first, 30 at a time, or the ones matching `q`.
async fn past_customers<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Query(f): Query<Find>,
) -> ApiResult<Vec<customers::PastCustomer>> {
    staff(&app, &headers, "customers_search")?;
    Ok(Json(customers::past(
        &app.state::<Db>(),
        &f.q,
        30,
        f.offset,
    )?))
}

#[derive(Deserialize)]
struct QuoteBody {
    lines: Vec<CartLine>,
}

async fn quote<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Json(b): Json<QuoteBody>,
) -> ApiResult<sales::Quote> {
    staff(&app, &headers, "cart_quote")?;
    Ok(Json(sales::quote_at(
        &app.state::<Db>(),
        &b.lines,
        Discount::default(),
        false,
        true,
        None,
    )?))
}

async fn checkout<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Json(input): Json<CheckoutInput>,
) -> ApiResult<sales::Sale> {
    let user = staff(&app, &headers, "sale_checkout")?;
    Ok(Json(checkout_as(&app.state::<Db>(), &user, input)?))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Count {
    id: i64,
    qty: f64,
    #[serde(default)]
    note: String,
}

/// Stock tab: type what is on the shelf (a count, like Product Entry → Edit → Stock on Hand).
async fn count_stock<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Json(c): Json<Count>,
) -> ApiResult<products::Product> {
    let user = staff(&app, &headers, "stock_change")?;
    let note = if c.note.trim().is_empty() {
        "Counted on a tablet".to_string()
    } else {
        c.note.trim().to_string()
    };
    Ok(Json(stock_change_as(
        &app.state::<Db>(),
        &user,
        c.id,
        StockReason::Count,
        c.qty,
        &note,
    )?))
}

/// To do → Count these: items shown for sale whose Stock on Hand is NaN (not counted yet), 50 at a time.
async fn to_count<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Query(f): Query<Find>,
) -> ApiResult<products::ProductPage> {
    staff(&app, &headers, "products_list")?;
    let q = ProductQuery {
        query: f.q,
        offset: f.offset,
        limit: PAGE_ROWS,
        only_not_counted: true,
        ..ProductQuery::default()
    };
    Ok(Json(products::page(&app.state::<Db>(), &q)?))
}

/// Days back the tablet lists and fixes invoices; older ones are fixed on the PC (Edit/Delete Cust. Sales Entry).
const INVOICE_DAYS: i64 = 60;
const DAY_MS: i64 = 24 * 60 * 60 * 1000;

/// An invoice older than [`INVOICE_DAYS`] is fixed on the PC only.
fn recent_enough(inv: &EditInvoice) -> AppResult<()> {
    if inv.sold_at < crate::db::now_ms() - INVOICE_DAYS * DAY_MS {
        return Err(AppError::invalid(format!(
            "INV REF NO {} is older than {INVOICE_DAYS} days. Fix it on the PC: Transaction → Edit/Delete Cust. Sales Entry.",
            inv.inv_ref
        )));
    }
    Ok(())
}

/// The saved invoice an item line belongs to.
fn invoice_of_line(db: &Db, line_id: i64) -> AppResult<EditInvoice> {
    let inv_ref: Option<String> = db
        .conn()
        .query_row(
            "SELECT s.inv_ref FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE si.id = ?1",
            [line_id],
            |r| r.get(0),
        )
        .ok();
    let inv_ref =
        inv_ref.ok_or_else(|| AppError::not_found("That item is no longer on the invoice."))?;
    sale_edit::find(db, &inv_ref)
}

/// Invoices tab: the saved invoices of the last 60 days, newest first, 30 at a time.
async fn recent_invoices<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Query(f): Query<Find>,
) -> ApiResult<sales::SalePage> {
    staff(&app, &headers, "sale_edit_find")?;
    let now = crate::db::now_ms();
    Ok(Json(sales::page(
        &app.state::<Db>(),
        now - INVOICE_DAYS * DAY_MS,
        now + DAY_MS,
        f.offset,
        30,
    )?))
}

#[derive(Deserialize)]
struct InvRef {
    inv: String,
}

/// Open one invoice by its INV REF NO (its items, Qty, Unit, S-Price, Amount) to fix it.
async fn open_invoice<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Query(i): Query<InvRef>,
) -> ApiResult<EditInvoice> {
    staff(&app, &headers, "sale_edit_find")?;
    let inv = sale_edit::find(&app.state::<Db>(), &i.inv)?;
    recent_enough(&inv)?;
    Ok(Json(inv))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LineEdit {
    line_id: i64,
    qty: f64,
    price_cents: i64,
}

/// Fix the Qty of an item on a saved invoice (stock follows, like Edit/Delete Cust. Sales Entry).
async fn edit_invoice_line<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Json(l): Json<LineEdit>,
) -> ApiResult<EditInvoice> {
    let user = staff(&app, &headers, "sale_edit_line")?;
    recent_enough(&invoice_of_line(&app.state::<Db>(), l.line_id)?)?;
    Ok(Json(edit_line_as(
        &app.state::<Db>(),
        Some(&user),
        l.line_id,
        l.qty,
        l.price_cents,
    )?))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LineId {
    line_id: i64,
}

/// Take an item off a saved invoice (its Qty goes back to stock).
async fn delete_invoice_line<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Json(l): Json<LineId>,
) -> ApiResult<EditInvoice> {
    let user = staff(&app, &headers, "sale_edit_delete_line")?;
    recent_enough(&invoice_of_line(&app.state::<Db>(), l.line_id)?)?;
    Ok(Json(delete_line_as(
        &app.state::<Db>(),
        Some(&user),
        l.line_id,
    )?))
}

/// One of the PC's own commands, run for the tablet's staff, so the tablet can use the PC's windows as they are
/// (Customer Sales Entry's Qty box with Select Price, Override and Discount, the invoice Discount, Price history).
/// Same level check as on the PC (`domain::access`), and every change writes its Activity Log line under the
/// tablet's staff. Only the commands listed here run; the arguments are the PC's (`src/lib/api.ts`, camelCase).
async fn run_command<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Path(name): Path<String>,
    Json(args): Json<serde_json::Value>,
) -> ApiResult<serde_json::Value> {
    let user = staff(&app, &headers, &name)?;
    let db = app.state::<Db>();
    let db = &*db;
    fn arg<T: serde::de::DeserializeOwned>(args: &serde_json::Value, key: &str) -> AppResult<T> {
        serde_json::from_value(args.get(key).cloned().unwrap_or(serde_json::Value::Null))
            .map_err(|e| AppError::invalid(format!("{key}: {e}")))
    }
    fn json<T: Serialize>(v: AppResult<T>) -> AppResult<serde_json::Value> {
        serde_json::to_value(v?).map_err(|e| AppError::invalid(e.to_string()))
    }
    let a = &args;
    let out = match name.as_str() {
        "products_list" => json(products::page(db, &arg::<ProductQuery>(a, "filter")?)),
        "cart_quote" => json(sales::quote_at(
            db,
            &arg::<Vec<CartLine>>(a, "lines")?,
            arg(a, "discount")?,
            arg::<Option<bool>>(a, "discountBelowCostOk")?.unwrap_or(false),
            arg::<Option<bool>>(a, "withVat")?.unwrap_or(true),
            arg(a, "pricesAt")?,
        )),
        "sale_vat_default" => json(sales::last_with_vat(db)),
        "customers_search" => json(customers::search(
            db,
            &arg::<String>(a, "query")?,
            arg::<Option<i64>>(a, "limit")?.unwrap_or(20),
        )),
        "inv_ref_next" => json(crate::db::inv_ref::next(db, &arg::<String>(a, "last")?)),
        "inv_ref_help" => json(crate::db::inv_ref::help(db, &arg::<String>(a, "typed")?)),
        "booklet_of" => json(crate::db::invoice_control::booklet_of(
            db,
            &arg::<String>(a, "invRef")?,
        )),
        "products_prices_at" => json(crate::db::prices::dated(
            db,
            &arg::<Vec<i64>>(a, "productIds")?,
            arg(a, "atMs")?,
        )),
        "price_history" => json(crate::db::prices::history(db, arg(a, "productId")?)),
        "item_terms_list" => json(crate::db::item_terms::list(db, arg(a, "productId")?)),
        "item_terms_save" => json(item_terms_save_as(
            db,
            &user,
            arg(a, "productId")?,
            arg(a, "from")?,
            arg(a, "days")?,
            arg(a, "cents")?,
        )),
        "item_terms_remove" => json(item_terms_remove_as(
            db,
            &user,
            arg(a, "productId")?,
            arg(a, "days")?,
        )),
        "product_set_price" => json(product_set_price_as(
            db,
            &user,
            arg(a, "productId")?,
            arg(a, "field")?,
            arg(a, "cents")?,
        )),
        "stock_ledger" => json(stock::item_ledger(
            db,
            arg(a, "productId")?,
            arg(a, "fromMs")?,
            arg(a, "toMs")?,
        )),
        _ => Err(AppError::not_found(
            "This is not on the tablet. Use the PC for it.",
        )),
    };
    Ok(Json(out?))
}

/// Stock → **+ New item** / **Edit item** (encoders and the admin): saved like Product Entry on the PC.
async fn save_item<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Json(input): Json<ProductInput>,
) -> ApiResult<products::Product> {
    let user = staff(&app, &headers, "product_save")?;
    Ok(Json(product_save_as(&app.state::<Db>(), &user, input)?))
}

#[derive(Serialize)]
struct ItemLists {
    categories: Vec<String>,
    /// Unit and whether it allows fractions (kg, m…).
    units: Vec<(&'static str, bool)>,
}

/// The item form's Category and Unit choices.
async fn item_lists<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
) -> ApiResult<ItemLists> {
    staff(&app, &headers, "categories_list")?;
    Ok(Json(ItemLists {
        categories: crate::db::categories::list(&app.state::<Db>())?,
        units: UNITS.to_vec(),
    }))
}

#[derive(Deserialize)]
struct CategoryOf {
    #[serde(default)]
    category: String,
}

/// The next free Item Code for a category (like Product Entry suggests it).
async fn item_code<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Query(c): Query<CategoryOf>,
) -> ApiResult<String> {
    staff(&app, &headers, "product_suggest_sku")?;
    Ok(Json(products::suggest_sku(
        &app.state::<Db>(),
        &c.category,
    )?))
}

/// Stock tab → Low on stock: the items at or below their warn level.
async fn low_stock<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
) -> ApiResult<products::LowStock> {
    staff(&app, &headers, "products_low_stock")?;
    Ok(Json(products::low_stock(&app.state::<Db>())?))
}

#[derive(Deserialize)]
struct Item {
    id: i64,
}

/// How many days of Stock Movement a tablet shows for one item.
const MOVE_DAYS: i64 = 90;

/// Stock tab: the item's Stock Movement of the last 90 days.
async fn item_moves<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Query(i): Query<Item>,
) -> ApiResult<stock::StockLedger> {
    staff(&app, &headers, "stock_ledger")?;
    const DAY_MS: i64 = 24 * 60 * 60 * 1000;
    let now = crate::db::now_ms();
    let (from, to) = (now - MOVE_DAYS * DAY_MS, now + DAY_MS);
    Ok(Json(stock::item_ledger(
        &app.state::<Db>(),
        i.id,
        from,
        to,
    )?))
}

/// Receive tab: suppliers by name, 30 at a time (`offset` for more).
async fn find_suppliers<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Query(f): Query<Find>,
) -> ApiResult<parties::PartyPage> {
    staff(&app, &headers, "parties_list")?;
    Ok(Json(parties::list(
        &app.state::<Db>(),
        Party::Supplier,
        &f.q,
        f.offset.max(0),
        30,
    )?))
}

#[derive(Deserialize)]
struct NewSupplier {
    name: String,
}

/// Receive tab: "+ Add supplier" when the one delivering isn't in the list yet.
async fn add_supplier<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Json(n): Json<NewSupplier>,
) -> ApiResult<parties::PartyRow> {
    let user = staff(&app, &headers, "parties_save")?;
    Ok(Json(party_add_as(
        &app.state::<Db>(),
        &user,
        Party::Supplier,
        &n.name,
    )?))
}

#[derive(Deserialize)]
struct NewCustomer {
    name: String,
    #[serde(default)]
    address: String,
    #[serde(default)]
    contact: String,
}

/// Sell → CUSTOMER → **+ New customer** → **Add a customer**: Company, Address, Contact no. (like the PC's Add a
/// customer window); the Code is given by itself, Credit Limit is set on the PC.
async fn add_customer<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Json(n): Json<NewCustomer>,
) -> ApiResult<parties::PartyRow> {
    let user = staff(&app, &headers, "parties_save")?;
    Ok(Json(party_new_as(
        &app.state::<Db>(),
        &user,
        Party::Customer,
        &n.name,
        &n.address,
        &n.contact,
    )?))
}

/// Receive tab: a delivery from a supplier, saved like Purchase Entry (stock goes up at once).
async fn save_purchase<R: Runtime>(
    State(app): State<AppHandle<R>>,
    headers: HeaderMap,
    Json(input): Json<PurchaseInput>,
) -> ApiResult<purchases::Purchase> {
    let user = staff(&app, &headers, "purchase_save")?;
    Ok(Json(purchase_save_as(&app.state::<Db>(), &user, input)?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::users::tests::input;
    use crate::domain::users::Level;
    use std::io::{Read, Write};

    struct Answer {
        status: u16,
        head: String,
        body: String,
    }

    /// One plain HTTP/1.1 call, like a tablet's browser.
    fn call(
        port: u16,
        method: &str,
        path: &str,
        cookie: Option<&str>,
        body: Option<&str>,
    ) -> Answer {
        let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        let body = body.unwrap_or("");
        let mut req = format!(
            "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\nUser-Agent: Mozilla/5.0 (Linux; Android 13) Chrome/120\r\n"
        );
        if let Some(c) = cookie {
            req.push_str(&format!("Cookie: {c}\r\n"));
        }
        if !body.is_empty() {
            req.push_str(&format!(
                "Content-Type: application/json\r\nContent-Length: {}\r\n",
                body.len()
            ));
        }
        req.push_str("\r\n");
        req.push_str(body);
        s.write_all(req.as_bytes()).unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        let (head, body) = out.split_once("\r\n\r\n").unwrap();
        let status = head.split(' ').nth(1).unwrap().parse().unwrap();
        Answer {
            status,
            head: head.to_string(),
            body: body.to_string(),
        }
    }

    fn cookie_of(a: &Answer) -> String {
        let line = a
            .head
            .lines()
            .find(|l| l.to_lowercase().starts_with("set-cookie:"))
            .unwrap();
        line.split_once(':')
            .unwrap()
            .1
            .trim()
            .split(';')
            .next()
            .unwrap()
            .to_string()
    }

    const SALE: &str = r#"{"lines":[{"productId":1,"qty":2}],"discount":{"kind":"none","value":0},
        "payment":{"method":"Cash","tenderedCents":0,"reference":""},"customer":"Cash / Walk-in","withVat":true,
        "invoice":{"invRef":"T-9","invType":"CASH","terms":"CASH","poNumber":"","address":"","encodedBy":"someone",
        "soldAt":null}}"#;

    #[test]
    fn a_tablet_logs_on_sells_and_is_disconnected() {
        let db = Db::in_memory().unwrap();
        crate::db::users::tests::admin(&db);
        crate::db::users::create(&db, &input("ana", Level::Cashier)).unwrap();
        let cement = products::save(&db, &products::tests::cement()).unwrap();
        let app = tauri::test::mock_builder()
            .manage(db)
            .manage(Lan::default())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let (_stop, stopped) = tokio::sync::oneshot::channel();
        serve(app.handle().clone(), listener, stopped);
        std::thread::sleep(std::time::Duration::from_millis(200));

        // A web page that points its own name at the PC (DNS rebinding) is refused.
        let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        s.write_all(
            b"GET /api/me HTTP/1.1\r\nHost: evil.example:8787\r\nConnection: close\r\n\r\n",
        )
        .unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        assert!(out.starts_with("HTTP/1.1 403"), "{out}");

        let me = call(port, "GET", "/api/me", None, None);
        assert_eq!(me.status, 401);
        assert!(
            me.head
                .to_lowercase()
                .contains("content-security-policy: default-src 'self'")
        );
        assert_eq!(
            call(port, "GET", "/api/products?q=cement", None, None).status,
            401,
            "nothing before log on"
        );

        let wrong = call(
            port,
            "POST",
            "/api/logon",
            None,
            Some(r#"{"username":"ana","password":"nope"}"#),
        );
        assert_eq!(wrong.status, 400);
        assert!(wrong.body.contains("Wrong Username or Password."));
        let ok = call(
            port,
            "POST",
            "/api/logon",
            None,
            Some(r#"{"username":"ana","password":"1234"}"#),
        );
        assert_eq!(ok.status, 200, "{}", ok.body);
        let cookie = cookie_of(&ok);
        assert!(ok.head.contains("HttpOnly") && ok.head.contains("SameSite=Strict"));

        let found = call(port, "GET", "/api/products?q=cement", Some(&cookie), None);
        assert_eq!(found.status, 200);
        assert!(found.body.contains(&cement.name));

        // A JSON body is required for a POST (a plain form from another page can't sell).
        let form = call(port, "POST", "/api/checkout", Some(&cookie), None);
        assert_ne!(form.status, 200);

        let sold = call(port, "POST", "/api/checkout", Some(&cookie), Some(SALE));
        assert_eq!(sold.status, 200, "{}", sold.body);
        let db = app.state::<Db>();
        assert_eq!(
            products::get(&db, cement.id).unwrap().stock,
            48.0,
            "stock went down at once"
        );
        let by: String = db
            .conn()
            .query_row(
                "SELECT encoded_by || '/' || agent FROM sales WHERE inv_ref = 'T-9'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(
            by, "ana/ana",
            "Encode by and Sales Agent are the tablet's staff, not what it sent"
        );

        // A cashier fixes a saved invoice on the tablet: the Qty of an item, stock follows (owner, 2026-12-18).
        let list = call(port, "GET", "/api/invoices", Some(&cookie), None);
        assert_eq!(list.status, 200, "{}", list.body);
        assert!(list.body.contains(r#""invRef":"T-9""#), "{}", list.body);
        let inv = call(port, "GET", "/api/invoice?inv=T-9", Some(&cookie), None);
        assert_eq!(inv.status, 200, "{}", inv.body);
        let line_id: i64 = db
            .conn()
            .query_row(
                "SELECT si.id FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE s.inv_ref = 'T-9'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let fixed = call(
            port,
            "POST",
            "/api/invoice/line",
            Some(&cookie),
            Some(&format!(
                r#"{{"lineId":{line_id},"qty":1,"priceCents":{}}}"#,
                cement.price_cents
            )),
        );
        assert_eq!(fixed.status, 200, "{}", fixed.body);
        assert_eq!(
            products::get(&db, cement.id).unwrap().stock,
            49.0,
            "1 back to stock"
        );
        let fixed_by: String = db
            .conn()
            .query_row(
                "SELECT username FROM activity WHERE action = 'Invoice item changed' ORDER BY id DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(fixed_by, "ana");
        assert_eq!(
            call(port, "GET", "/api/tocount", Some(&cookie), None).status,
            200
        );
        // Older than 60 days: fixed on the PC only.
        db.conn()
            .execute(
                "UPDATE sales SET created_at = created_at - 61 * 86400000 WHERE inv_ref = 'T-9'",
                [],
            )
            .unwrap();
        let old_inv = call(port, "GET", "/api/invoice?inv=T-9", Some(&cookie), None);
        assert_eq!(old_inv.status, 400, "{}", old_inv.body);
        assert!(
            old_inv.body.contains("older than 60 days"),
            "{}",
            old_inv.body
        );
        let old_fix = call(
            port,
            "POST",
            "/api/invoice/line",
            Some(&cookie),
            Some(&format!(r#"{{"lineId":{line_id},"qty":1,"priceCents":1}}"#)),
        );
        assert_eq!(old_fix.status, 400, "{}", old_fix.body);
        // A new customer with its Address and Contact no., logged as added by ana.
        let nc = call(
            port,
            "POST",
            "/api/customers/new",
            Some(&cookie),
            Some(r#"{"name":"SAMPLE NEW BUYER","address":"Sample Road","contact":"0900"}"#),
        );
        assert_eq!(nc.status, 200, "{}", nc.body);
        assert!(nc.body.contains("Sample Road"), "{}", nc.body);
        let added: String = db
            .conn()
            .query_row(
                "SELECT username FROM activity WHERE action = 'Customer added' ORDER BY id DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(added, "ana");

        // The PC's own commands, for the tablet's windows: same level rule, and changes are logged under ana.
        let q = call(
            port,
            "POST",
            "/api/cmd/cart_quote",
            Some(&cookie),
            Some(
                r#"{"lines":[{"productId":1,"qty":2}],"discount":{"kind":"none","value":0},"withVat":true}"#,
            ),
        );
        assert_eq!(q.status, 200, "{}", q.body);
        assert_eq!(
            call(
                port,
                "POST",
                "/api/cmd/price_history",
                Some(&cookie),
                Some(r#"{"productId":1}"#)
            )
            .status,
            200
        );
        // A cashier can't change a saved price (encoders and the admin can), nor run what the tablet doesn't offer.
        assert_eq!(
            call(
                port,
                "POST",
                "/api/cmd/item_terms_save",
                Some(&cookie),
                Some(r#"{"productId":1,"from":null,"days":45,"cents":3000}"#)
            )
            .status,
            403
        );
        assert_eq!(
            call(
                port,
                "POST",
                "/api/cmd/users_list",
                Some(&cookie),
                Some("{}")
            )
            .status,
            403
        );
        // A cashier can't add an item (encoders and the admin can).
        assert_eq!(
            call(
                port,
                "POST",
                "/api/item",
                Some(&cookie),
                Some(r#"{"id":null,"sku":"NEW-1","name":"NEW ITEM","category":"","unit":"pc","priceCents":100}"#),
            )
            .status,
            403
        );
        assert_eq!(
            call(port, "GET", "/api/item/lists", Some(&cookie), None).status,
            200
        );

        // A cashier saves a discounted invoice directly (no supervisor popup; recorded under their name).
        let disc = SALE
            .replace(
                r#""kind":"none","value":0"#,
                r#""kind":"percent","value":5"#,
            )
            .replace("T-9", "T-10");
        assert_eq!(
            call(port, "POST", "/api/checkout", Some(&cookie), Some(&disc)).status,
            200
        );

        // A cashier counts stock and logs a delivery from a supplier on the tablet (owner, 2026-12-18).
        let counted = call(
            port,
            "POST",
            "/api/stock",
            Some(&cookie),
            Some(r#"{"id":1,"qty":40,"note":""}"#),
        );
        assert_eq!(counted.status, 200, "{}", counted.body);
        assert_eq!(products::get(&db, cement.id).unwrap().stock, 40.0);
        assert_eq!(
            call(port, "GET", "/api/low", Some(&cookie), None).status,
            200
        );
        let moves = call(port, "GET", "/api/moves?id=1", Some(&cookie), None);
        assert_eq!(moves.status, 200, "{}", moves.body);
        assert!(moves.body.contains(r#""balance":40.0"#), "{}", moves.body);
        assert_eq!(
            call(port, "GET", "/api/suppliers?q=", Some(&cookie), None).status,
            200
        );
        let added = call(
            port,
            "POST",
            "/api/suppliers",
            Some(&cookie),
            Some(r#"{"name":"Gen Supply"}"#),
        );
        assert_eq!(added.status, 200, "{}", added.body);
        let got = call(
            port,
            "POST",
            "/api/purchase",
            Some(&cookie),
            Some(
                r#"{"lines":[{"productId":1,"qty":10,"costCents":20000,"retailCents":26000}],"invRef":"DR-1",
                "invType":"CASH","supplier":"Gen Supply","encodedBy":"someone"}"#,
            ),
        );
        assert_eq!(got.status, 200, "{}", got.body);
        assert_eq!(
            products::get(&db, cement.id).unwrap().stock,
            50.0,
            "the delivery adds to stock"
        );
        let by: String = db
            .conn()
            .query_row(
                "SELECT encoded_by FROM purchases WHERE inv_ref = 'DR-1'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(by, "ana");

        let status = app.state::<Lan>().status(&db).unwrap();
        assert_eq!(status.devices.len(), 1);
        assert_eq!(status.devices[0].name, "Android tablet · Chrome");
        app.state::<Lan>().disconnect(status.devices[0].id);
        assert_eq!(
            call(port, "GET", "/api/me", Some(&cookie), None).status,
            401
        );
    }
}
