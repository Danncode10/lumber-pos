import { useCallback, useEffect, useState } from "react";
import { appApi, lanApi, LEVELS, storeApi, type AppInfo, type LanStatus, type StoreSettings } from "./lib/api";
import { useUpdater } from "./features/updater/useUpdater";
import { UpdateDialog } from "./features/updater/UpdateDialog";
import { AboutDialog } from "./features/about/AboutDialog";
import { SellScreen } from "./features/sell/SellScreen";
import { BillingScreen } from "./features/billing/BillingScreen";
import { CustomerSalesMonitor } from "./features/salesview/CustomerSalesMonitor";
import { ViewSalesEntryScreen } from "./features/salesview/ViewSalesEntryScreen";
import { StockMovementScreen } from "./features/stock/StockMovementScreen";
import { EditSalesScreen } from "./features/billing/EditSalesScreen";
import { PurchaseScreen } from "./features/purchases/PurchaseScreen";
import { EditPurchaseScreen } from "./features/purchases/EditPurchaseScreen";
import { ChargesScreen } from "./features/payments/ChargesScreen";
import { PaymentScreen } from "./features/payments/PaymentScreen";
import { EditPaymentScreen } from "./features/payments/EditPaymentScreen";
import { AdjustmentScreen } from "./features/payments/AdjustmentScreen";
import { TransferScreen } from "./features/transfers/TransferScreen";
import { ReturnScreen } from "./features/returns/ReturnScreen";
import { VoucherScreen } from "./features/vouchers/VoucherScreen";
import { ArLedgerScreen } from "./features/ledger/ArLedgerScreen";
import { ViewScreen } from "./features/views/ViewScreen";
import { InventoryListScreen } from "./features/invprint/InventoryListScreen";
import { StatementScreen } from "./features/statement/StatementScreen";
import { PostBalanceScreen } from "./features/balances/PostBalanceScreen";
import { PostInventoryScreen } from "./features/invprint/PostInventoryScreen";
import { PriceListScreen } from "./features/invprint/PriceListScreen";
import { ExitDialog } from "./features/shell/ExitDialog";
import { UsernameEntryScreen } from "./features/users/UsernameEntryScreen";
import { ConnectedDevicesScreen } from "./features/devices/ConnectedDevicesScreen";
import type { Session } from "./features/auth/AuthGate";
import { ActivityLogScreen } from "./features/activity/ActivityLogScreen";
import { VIEWS } from "./features/views/configs";
import { EditReturnScreen } from "./features/returns/EditReturnScreen";
import { purchaseAdapter, salesAdapter } from "./features/returns/adapters";
import { EditTransferScreen } from "./features/transfers/EditTransferScreen";
import { EditAdjustmentScreen } from "./features/payments/EditAdjustmentScreen";
import { InvoiceControlScreen } from "./features/setup/InvoiceControlScreen";
import { SetupListScreen } from "./features/setup/SetupListScreen";
import { PartyEntryScreen } from "./features/parties/PartyEntryScreen";
import { ProductsScreen } from "./features/products/ProductsScreen";
import { ReportsScreen } from "./features/reports/ReportsScreen";
import { TransactionsScreen } from "./features/transactions/TransactionsScreen";
import { SettingsScreen } from "./features/settings/SettingsScreen";
import { GuideScreen } from "./features/guide/GuideScreen";
import { LogoMark } from "./components/Logo";
import { Modal } from "./components/Modal";
import { HomeScreen } from "./features/home/HomeScreen";
import { InfoIcon, MenuBar } from "./features/shell/MenuBar";
import { MENU_HELP } from "./features/shell/menuHelp";
import { allowed, menuOf, type Go, type MenuItem } from "./features/shell/menus";

/** What is showing: the menu item that opened it (null = Home) and how. `nonce` reopens a screen fresh. */
type View = { itemId: string | null; go: Exclude<Go, { screen: "about" }>; nonce: number };
const HOME: View = { itemId: null, go: { screen: "home" }, nonce: 0 };

export default function App({ session }: { session: Session }) {
  const level = session.user.level;
  const [logOffOpen, setLogOffOpen] = useState(false);
  // Tablets on the shop Wi-Fi (8.2): the top bar shows how many are online while they are on.
  const [tablets, setTablets] = useState<LanStatus | null>(null);
  useEffect(() => {
    const look = () => void lanApi.status().then(setTablets).catch(() => setTablets(null));
    look();
    const t = setInterval(look, 20_000);
    return () => clearInterval(t);
  }, []);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [view, setView] = useState<View>(HOME);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const { status, checkNow, install } = useUpdater();
  // Customer Sales Entry with items not saved yet: leaving through a menu, Home or Settings asks first.
  const [unsaved, setUnsaved] = useState(false);
  const [leaving, setLeaving] = useState<View | null>(null);
  const onDirty = useCallback((dirty: boolean) => setUnsaved(dirty), []);
  const show = (next: (v: View) => View) => {
    if (unsaved) setLeaving(next(view));
    else setView(next);
  };

  // F12 = Utility → Exit, as in the old program.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "F12" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      setExitOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    appApi.info().then(setInfo).catch(() => {});
    storeApi.get().then(setStore).catch(() => {});
  }, []);

  const update = status.kind === "available" || status.kind === "installing" ? status.update : null;
  const progress = status.kind === "installing" ? (status.percent ?? "unknown") : null;
  const showUpdate = update !== null && (progress !== null || dismissed !== update.version);
  const appName = info?.name ?? document.title;

  const pick = (item: MenuItem) => {
    if (!item.go || item.soon || !allowed(item, level)) return;
    if (item.go.screen === "about") {
      setAboutOpen(true);
      return;
    }
    if (item.go.screen === "exit") {
      setExitOpen(true);
      return;
    }
    const go = item.go;
    show((v) => ({ itemId: item.id, go, nonce: v.nonce + 1 }));
  };
  const goTo = (itemId: string) => {
    const found = menuOf(itemId);
    if (found) pick(found.item);
  };
  const crumb = view.itemId ? menuOf(view.itemId) : null;
  const crumbHelp = crumb ? MENU_HELP[crumb.item.id] : null;
  const go = view.go;

  return (
    <div className="shell">
      <header className="topbar">
        <button type="button" className="topbar__brand" onClick={() => show((v) => ({ ...HOME, nonce: v.nonce + 1 }))} title="Home">
          <LogoMark />
          <span className="topbar__name">
            <strong>{store?.storeName || appName}</strong>
            <small>{appName}</small>
          </span>
        </button>
        <MenuBar current={view.itemId} onPick={pick} level={level} />
        <div className="topbar__actions">
          {update && !showUpdate && (
            <button className="pill" onClick={() => setDismissed(null)}>
              Update available
            </button>
          )}
          <button
            className={`btn btn--ghost${go.screen === "guide" ? " is-on" : ""}`}
            aria-current={go.screen === "guide" ? "page" : undefined}
            onClick={() => show((v) => ({ itemId: null, go: { screen: "guide" }, nonce: v.nonce + 1 }))}
          >
            Guide
          </button>
          <button
            className={`btn btn--ghost${go.screen === "settings" && !crumb ? " is-on" : ""}`}
            aria-current={go.screen === "settings" && !crumb ? "page" : undefined}
            onClick={() => show((v) => ({ itemId: null, go: { screen: "settings" }, nonce: v.nonce + 1 }))}
          >
            Settings
          </button>
          <button className="btn btn--ghost" onClick={() => setAboutOpen(true)}>
            About
          </button>
          {tablets?.enabled && (
            <button
              type="button"
              className="btn btn--ghost topbar__tablets"
              title={level === "admin" ? "Utility → Connected Devices" : "Tablets on the shop Wi-Fi"}
              onClick={() => level === "admin" && goTo("connected-devices")}
            >
              Tablets: {tablets.devices.filter((d) => d.online).length}
            </button>
          )}
          <span className="topbar__user" title={`${session.user.staffName} · ${LEVELS.find((l) => l.value === level)?.label ?? level}`}>
            {session.user.username}
            <button type="button" className="btn btn--ghost" onClick={() => (unsaved ? setLogOffOpen(true) : session.logOff())}>
              Log off
            </button>
          </span>
        </div>
      </header>

      <nav className="crumbs" aria-label="You are here">
        {crumb ? (
          <>
            <button type="button" className="crumbs__home" onClick={() => show((v) => ({ ...HOME, nonce: v.nonce + 1 }))}>
              Home
            </button>
            <span aria-hidden="true">›</span>
            <span>{crumb.menu.label}</span>
            <span aria-hidden="true">›</span>
            <strong aria-current="page">{crumb.path}</strong>
            {crumbHelp && (
              <span className="crumb__info" tabIndex={0} aria-label={`What ${crumb.path} means`}>
                <InfoIcon />
                <span className="crumb__info-label">What is this?</span>
                <span className="crumb__pop" role="tooltip">
                  <strong className="info-tip__title">{crumbHelp.title}</strong>
                  <span className="info-tip__text">{crumbHelp.text}</span>
                  {crumbHelp.example && <span className="info-tip__example">{crumbHelp.example}</span>}
                </span>
              </span>
            )}
          </>
        ) : go.screen === "settings" || go.screen === "guide" ? (
          <>
            <button type="button" className="crumbs__home" onClick={() => show((v) => ({ ...HOME, nonce: v.nonce + 1 }))}>
              Home
            </button>
            <span aria-hidden="true">›</span>
            <strong aria-current="page">{go.screen === "guide" ? "Guide" : "Settings"}</strong>
          </>
        ) : (
          <strong aria-current="page">Home</strong>
        )}
      </nav>

      <main className={`content${go.screen === "sell" || go.screen === "billing" || go.screen === "purchase" || go.screen === "editPurchase" || go.screen === "editSales" || go.screen === "transfer" || go.screen === "editTransfer" || go.screen === "salesReturn" || go.screen === "editSalesReturn" || go.screen === "purchaseReturn" || go.screen === "editPurchaseReturn" || go.screen === "payment" || go.screen === "arLedger" || go.screen === "view" || go.screen === "invPrint" || go.screen === "statement" || go.screen === "postBalance" || go.screen === "begInventory" || go.screen === "priceList" || go.screen === "editPayment" || go.screen === "adjust" || go.screen === "editAdjust" || go.screen === "salesView" || go.screen === "salesAgent" || go.screen === "stockMovement" ? " content--full" : ""}`} key={view.nonce}>
        {go.screen === "home" && <HomeScreen store={store} onPick={pick} />}
        {go.screen === "sell" && <SellScreen store={store} onGoToProducts={() => goTo("product-entry")} />}
        {go.screen === "billing" && <BillingScreen store={store} onDirty={onDirty} onClose={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "salesView" && <CustomerSalesMonitor store={store} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "salesAgent" && <ViewSalesEntryScreen byAgent store={store} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "stockMovement" && <StockMovementScreen key={"deleted" in go ? "deleted" : "all"} deleted={"deleted" in go} store={store} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "products" && (
          <ProductsScreen startNew={go.startNew ?? false} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "purchase" && <PurchaseScreen onDirty={onDirty} onClose={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "charges" && (
          <ChargesScreen onFixPayment={level === "cashier" ? undefined : () => goTo("edit-payment-customer")} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "activity" && <ActivityLogScreen store={store} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "payment" && (
          <PaymentScreen key={go.party} party={go.party} mayAddBank={go.party === "customer" || level !== "cashier"} onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "editPayment" && (
          <EditPaymentScreen key={go.party} party={go.party} onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "adjust" && (
          <AdjustmentScreen key={go.party} party={go.party} kind={go.kind} mayEdit={level !== "cashier"} onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "editAdjust" && (
          <EditAdjustmentScreen key={go.party} party={go.party} onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "transfer" && (
          <TransferScreen key={go.direction} direction={go.direction} mayEdit={level !== "cashier"} onDirty={onDirty} onClose={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "editTransfer" && <EditTransferScreen onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "salesReturn" && (
          <ReturnScreen adapter={salesAdapter} mayEdit={level !== "cashier"} onDirty={onDirty} onClose={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "priceList" && <PriceListScreen onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "begInventory" && <PostInventoryScreen onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "postBalance" && <PostBalanceScreen key={go.party} party={go.party} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "statement" && <StatementScreen store={store} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "invPrint" && <InventoryListScreen key={String(go.masterList)} masterList={go.masterList} store={store} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "view" && <ViewScreen key={go.view} config={VIEWS[go.view]} store={store} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "arLedger" && <ArLedgerScreen key={go.party} party={go.party} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "voucher" && <VoucherScreen onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "purchaseReturn" && (
          <ReturnScreen adapter={purchaseAdapter} mayEdit={level !== "cashier"} onDirty={onDirty} onClose={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "editPurchaseReturn" && <EditReturnScreen adapter={purchaseAdapter} onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "editSalesReturn" && <EditReturnScreen adapter={salesAdapter} onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "editPurchase" && <EditPurchaseScreen onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "editSales" && <EditSalesScreen onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "invoiceControl" && <InvoiceControlScreen onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "setupList" && (
          <SetupListScreen key={go.which} which={go.which} onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "party" && (
          <PartyEntryScreen key={go.party} party={go.party} onDirty={onDirty} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />
        )}
        {go.screen === "transactions" && <TransactionsScreen store={store} {...(go.start ? { start: go.start } : {})} />}
        {go.screen === "reports" && <ReportsScreen store={store} />}
        {go.screen === "guide" && <GuideScreen />}
        {go.screen === "settings" && <SettingsScreen store={store} onSaved={setStore} focusImport={view.itemId === "import"} admin={level === "admin"} />}
        {go.screen === "devices" && <ConnectedDevicesScreen onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
        {go.screen === "users" && <UsernameEntryScreen me={session.user} onMe={session.setUser} onExit={() => setView((v) => ({ ...HOME, nonce: v.nonce + 1 }))} />}
      </main>

      <footer className="statusbar">
        <span className="statusbar__dot" aria-hidden="true" />
        <span>
          {appName} v{info?.version ?? "…"} · works offline, data stays on this computer
        </span>
        {import.meta.env.DEV && (
          <span className="statusbar__dev" title="pnpm dev keeps its own file, developmental_database.db. Edit it freely: it never goes to the store.">
            Developmental database: practice data, not the store's
          </span>
        )}
      </footer>

      {leaving && (
        <Modal title="Leave without saving?" onClose={() => setLeaving(null)}>
          <p>The items in Customer Query Details will be lost. SAVE them first to keep them.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setLeaving(null)} autoFocus>
              Keep working
            </button>
            <button
              className="btn btn--danger"
              onClick={() => {
                setUnsaved(false);
                setView(leaving);
                setLeaving(null);
              }}
            >
              Leave
            </button>
          </div>
        </Modal>
      )}
      {showUpdate && update && (
        <UpdateDialog
          appName={appName}
          update={update}
          progress={progress}
          onInstall={() => void install(update)}
          onLater={() => setDismissed(update.version)}
        />
      )}

      {aboutOpen && !showUpdate && (
        <AboutDialog
          info={info}
          status={status}
          onCheck={() => {
            setDismissed(null);
            void checkNow();
          }}
          onClose={() => setAboutOpen(false)}
        />
      )}
      {exitOpen && <ExitDialog unsaved={unsaved} onClose={() => setExitOpen(false)} />}
      {logOffOpen && (
        <Modal title="Log off?" onClose={() => setLogOffOpen(false)}>
          <p>Customer Sales Entry has items that are not saved: they will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" autoFocus onClick={() => setLogOffOpen(false)}>
              Stay
            </button>
            <button className="btn btn--danger" onClick={session.logOff}>
              Log off
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
