import { useEffect, useState } from "react";
import type { AppError } from "../lib/errors";
import { ErrorBanner } from "../components/ErrorBanner";
import { Icon, type IconName } from "../components/Icon";
import { LogoBadge } from "../components/Logo";
import { UserContext } from "../features/auth/AuthGate";
import { TABLET_LOGGED_OFF, tabletApi, type Me } from "./api";
import { InvoicesTab } from "./InvoicesTab";
import { ReceiveTab } from "./ReceiveTab";
import { TabletGuide } from "./TabletGuide";
import { SellTab } from "./SellTab";
import { StockTab } from "./StockTab";

/** How often the tablet tells the PC it is still there (Connected Devices shows it online). */
const HEARTBEAT_MS = 15_000;

/**
 * The tablet (8.2): opened in a tablet's or phone's browser by scanning the QR code on the store PC's Home. Log on,
 * then Sell (the cashier's main page), Stock (Stock on Hand, count, movement) and Receive (a delivery from a supplier).
 * The PC saves everything with the same rules as its own screens; the level of who logged on decides what is allowed.
 */
export function TabletApp() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  useEffect(() => {
    tabletApi
      .me()
      .then(setMe)
      .catch(() => setMe(null));
    const out = () => setMe(null);
    window.addEventListener(TABLET_LOGGED_OFF, out);
    return () => window.removeEventListener(TABLET_LOGGED_OFF, out);
  }, []);

  // Heartbeat: keeps the device "online" on the PC and notices a Disconnect.
  useEffect(() => {
    if (!me) return;
    const t = setInterval(() => void tabletApi.me().catch(() => {}), HEARTBEAT_MS);
    return () => clearInterval(t);
  }, [me]);

  if (me === undefined) return <main className="tlogon tmuted">Connecting to the store PC…</main>;
  if (me === null) return <TabletLogOn onDone={setMe} />;
  return (
    <TabletShell
      me={me}
      onLogOff={() => {
        // The next log on shows the "More on the PC" window again.
        try {
          sessionStorage.removeItem(`tablet-more-on-pc-${me.user.username}`);
        } catch {
          /* private mode */
        }
        void tabletApi.logOff().finally(() => setMe(null));
      }}
    />
  );
}

function TabletLogOn({ onDone }: { onDone: (m: Me) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  return (
    <main className="tlogon">
      <form
        className="tpanel tlogon__card"
        aria-labelledby="tab-logon"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          tabletApi
            .logOn(username, password)
            .then(onDone)
            .catch((err: AppError) => {
              setError(err);
              setPassword("");
              setBusy(false);
            });
        }}
      >
        <div className="tlogon__brand">
          <LogoBadge size={72} />
          <div>
            <strong className="tlogon__big">BIG A</strong>
            <span>Lumber &amp; Hardware</span>
          </div>
        </div>
        <h1 id="tab-logon">User Validation</h1>
        <label className="tfield">
          <span>Username</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" disabled={busy} />
        </label>
        <label className="tfield">
          <span>Password</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" disabled={busy} />
        </label>
        {error && <ErrorBanner error={error} />}
        <button type="submit" className="tbtn tbtn--primary tbtn--wide" disabled={busy || !username.trim() || !password}>
          {busy ? "Checking…" : "OK"}
        </button>
      </form>
    </main>
  );
}

type Tab = "sell" | "invoices" | "todo" | "stock" | "receive";

const TABS: { id: Tab; label: string; icon: IconName; hint: string }[] = [
  { id: "sell", label: "Sell", icon: "cart", hint: "Customer Sales Entry" },
  { id: "invoices", label: "Invoices", icon: "receipt", hint: "Fix a saved invoice" },
  { id: "todo", label: "To do", icon: "listcheck", hint: "What to count, what is low on stock" },
  { id: "stock", label: "Stock", icon: "box", hint: "Stock on Hand, count, movement" },
  { id: "receive", label: "Receive", icon: "truck", hint: "Delivery from a supplier" },
];

/** Encoders and the admin: the tablet has the daily work; the rest of their level is on the PC (the user, 2026-12-18). */
const MORE_ON_PC: Record<string, string> = {
  encoder:
    "You are an encoder: here you can also add and edit items (Stock → New item). The rest of your work is on the PC: Product Entry in full, Edit/Delete papers and returns, payments, invoices older than 60 days, and the reports.",
  admin:
    "You are the admin: the tablet has the daily work. Profit and sales totals, staff and levels, Settings, prices in bulk and everything else are on the PC.",
};

/**
 * Encoders and the admin: right after they log on, a window says their level has more on the PC (the user,
 * 2026-12-18). Once per log on (not again when the page reloads); the same words stay under **Guide**.
 */
function MoreOnPc({ level, username }: { level: string; username: string }) {
  const key = `tablet-more-on-pc-${username}`;
  const [shown, setShown] = useState(() => {
    try {
      return sessionStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  const text = MORE_ON_PC[level];
  if (!text || shown) return <div />;
  const ok = () => {
    setShown(true);
    try {
      sessionStorage.setItem(key, "1");
    } catch {
      /* private mode: shown again after a reload */
    }
  };
  return (
    <div className="tbackdrop" role="dialog" aria-modal="true" aria-label="More on the PC">
      <div className="tpanel tdialog tmore">
        <h2>
          <Icon name="info" /> More for {level === "admin" ? "the admin" : "encoders"} on the PC
        </h2>
        <p>{text}</p>
        <div className="tactions">
          <button type="button" className="tbtn tbtn--primary tbtn--wide" autoFocus onClick={ok}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The screen keyboard (Android) must never hide what is typed in: while a box that opens it has focus, the bottom
 * tabs and the invoice bar step aside and the box scrolls to the middle of what is left of the screen.
 */
function useKeyboardRoom() {
  useEffect(() => {
    const types = (el: EventTarget | null): el is HTMLElement =>
      (el instanceof HTMLInputElement && el.inputMode !== "none" && !el.readOnly && !["checkbox", "radio", "button", "submit"].includes(el.type)) ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement;
    let timer = 0;
    const onIn = (e: FocusEvent) => {
      if (!types(e.target)) return;
      const box = e.target;
      document.body.classList.add("kb-open");
      window.clearTimeout(timer);
      // After the keyboard has opened and the page has shrunk.
      timer = window.setTimeout(() => box.scrollIntoView?.({ block: "center", behavior: "smooth" }), 350);
    };
    const onOut = () => {
      window.clearTimeout(timer);
      // Moving from one box to the next keeps the keyboard open.
      timer = window.setTimeout(() => {
        if (!types(document.activeElement)) document.body.classList.remove("kb-open");
      }, 100);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      window.clearTimeout(timer);
      document.body.classList.remove("kb-open");
    };
  }, []);
}

const LEVEL_WORDS: Record<string, string> = { cashier: "Cashier", encoder: "Encoder", admin: "Admin" };

/** After log on: Sell first (the cashier's main page), then Stock and Receive, switched at the bottom. */
function TabletShell({ me, onLogOff }: { me: Me; onLogOff: () => void }) {
  const [tab, setTab] = useState<Tab>("sell");
  const [guide, setGuide] = useState(false);
  useKeyboardRoom();
  return (
    // The PC's windows used here (Qty box, Price history) read the logged-on staff the same way as on the PC.
    <UserContext.Provider value={me.user}>
    <main className="tapp">
      <header className="ttop">
        <LogoBadge size={40} />
        <div className="ttop__store">
          <strong>{me.storeName || "Big A Lumber and Hardware"}</strong>
          <span>
            {me.user.staffName} · {LEVEL_WORDS[me.user.level] ?? me.user.level}
          </span>
        </div>
        <button type="button" className="tbtn tbtn--ghost tbtn--icon" aria-label="Guide" title="How to use the tablet" onClick={() => setGuide(true)}>
          <Icon name="help" /> <span className="ttop__label">Guide</span>
        </button>
        <button type="button" className="tbtn tbtn--ghost tbtn--icon" onClick={onLogOff}>
          <Icon name="logout" /> Log off
        </button>
      </header>
      <MoreOnPc level={me.user.level} username={me.user.username} />
      <div className="tapp__body">
        {tab === "sell" && <SellTab encoder={me.user.username} level={me.user.level} />}
        {tab === "invoices" && <InvoicesTab />}
        {tab === "todo" && <StockTab key="todo" todo />}
        {tab === "stock" && <StockTab key="stock" canEditItems={me.user.level !== "cashier"} />}
        {tab === "receive" && <ReceiveTab />}
      </div>
      <nav className="tnav" aria-label="Tabs">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={tab === t.id ? "is-on" : ""} aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)} title={t.hint}>
            <span className="tnav__icon">
              <Icon name={t.icon} size={24} />
            </span>
            {t.label}
          </button>
        ))}
      </nav>
      {guide && <TabletGuide level={me.user.level} onClose={() => setGuide(false)} />}
    </main>
    </UserContext.Provider>
  );
}
