import { useState } from "react";
import { useIsAdmin } from "../auth/AuthGate";
import type { StoreSettings } from "../../lib/api";
import type { DateRange } from "../../lib/period";
import { ViewSalesEntryScreen } from "./ViewSalesEntryScreen";
import { ViewScreen } from "../views/ViewScreen";
import { VIEWS } from "../views/configs";

type Tab = "all" | "item" | "insights" | "customer";

/**
 * Unified Monitoring → Customer Sales: brings All Sales (with instant Sales Agent & Encoder filters),
 * By Item, Shop Insights, and By Customer History into one screen with a single clean tab switch.
 */
export function CustomerSalesMonitor({ store, onExit }: { store: StoreSettings | null; onExit: () => void }) {
  const [tab, setTab] = useState<Tab>("all");
  /** One period for every tab: Yearly 2025 on All Sales stays Yearly 2025 on By Item (the user, 2026-12-18). */
  const [range, setRange] = useState<DateRange | undefined>(undefined);
  const keep = { range, onRangeChange: setRange };
  // Insights is about profit: the admin only (owner, 2026-12-18).
  const isAdmin = useIsAdmin();

  const tabs = (
    <div className="segmented" role="tablist" aria-label="Customer Sales">
      {(
        [
          ["all", "All Sales"],
          ["item", "By Item"],
          ["insights", "Insights"],
          ["customer", "By Customer"],
        ] as const
      )
        .filter(([id]) => isAdmin || id !== "insights")
        .map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} className={`segmented__item${tab === id ? " is-on" : ""}`} onClick={() => setTab(id)}>
          {label}
        </button>
      ))}
    </div>
  );

  if (tab === "all") {
    return <ViewSalesEntryScreen store={store} onExit={onExit} showPeople topTabs={tabs} {...keep} />;
  }
  if (tab === "item" || tab === "insights") {
    return (
      <ViewScreen
        key="spi"
        config={VIEWS.salesPerItem}
        store={store}
        onExit={onExit}
        mode={tab === "insights" ? "insights" : "table"}
        onModeChange={(next) => setTab(next === "insights" ? "insights" : "item")}
        hideModeSwitch
        topTabs={tabs}
        {...keep}
      />
    );
  }
  return <ViewScreen key="hist-cust" config={VIEWS.historyCustomer} store={store} onExit={onExit} topTabs={tabs} {...keep} />;
}
