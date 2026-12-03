import { useEffect, useState } from "react";
import { appApi, storeApi, type AppInfo, type StoreSettings } from "./lib/api";
import { useUpdater } from "./features/updater/useUpdater";
import { UpdateDialog } from "./features/updater/UpdateDialog";
import { AboutDialog } from "./features/about/AboutDialog";
import { SellScreen } from "./features/sell/SellScreen";
import { ProductsScreen } from "./features/products/ProductsScreen";
import { ReportsScreen } from "./features/reports/ReportsScreen";
import { TransactionsScreen } from "./features/transactions/TransactionsScreen";
import { SettingsScreen } from "./features/settings/SettingsScreen";
import { LogoMark } from "./components/Logo";

const TABS = [
  { id: "sell", label: "Sell" },
  { id: "products", label: "Products" },
  { id: "transactions", label: "Transactions" },
  { id: "reports", label: "Reports" },
  { id: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [tab, setTab] = useState<Tab>("sell");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const { status, checkNow, install } = useUpdater();

  useEffect(() => {
    appApi.info().then(setInfo).catch(() => {});
    storeApi.get().then(setStore).catch(() => {});
  }, []);

  const update = status.kind === "available" || status.kind === "installing" ? status.update : null;
  const progress = status.kind === "installing" ? (status.percent ?? "unknown") : null;
  const showUpdate = update !== null && (progress !== null || dismissed !== update.version);
  const appName = info?.name ?? document.title;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar__brand">
          <LogoMark />
          <span className="topbar__name">
            <strong>{store?.storeName || appName}</strong>
            <small>{appName}</small>
          </span>
        </div>
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`tabs__item${tab === t.id ? " is-on" : ""}`}
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="topbar__actions">
          {update && !showUpdate && (
            <button className="pill" onClick={() => setDismissed(null)}>
              Update available
            </button>
          )}
          <button className="btn btn--ghost" onClick={() => setAboutOpen(true)}>
            About
          </button>
        </div>
      </header>

      <main className={`content${tab === "sell" ? " content--full" : ""}`}>
        {tab === "sell" && <SellScreen store={store} onGoToProducts={() => setTab("products")} />}
        {tab === "products" && <ProductsScreen />}
        {tab === "transactions" && <TransactionsScreen store={store} />}
        {tab === "reports" && <ReportsScreen store={store} />}
        {tab === "settings" && <SettingsScreen store={store} onSaved={setStore} />}
      </main>

      <footer className="statusbar">
        <span className="statusbar__dot" aria-hidden="true" />
        <span>
          {appName} v{info?.version ?? "…"} · works offline, data stays on this computer
        </span>
      </footer>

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
    </div>
  );
}
