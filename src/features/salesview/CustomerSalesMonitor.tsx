import { useState } from "react";
import type { StoreSettings } from "../../lib/api";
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

  const tabs = (
    <div className="segmented" role="tablist" aria-label="Customer Sales">
      {(
        [
          ["all", "All Sales"],
          ["item", "By Item"],
          ["insights", "Insights"],
          ["customer", "By Customer"],
        ] as const
      ).map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} className={`segmented__item${tab === id ? " is-on" : ""}`} onClick={() => setTab(id)}>
          {label}
        </button>
      ))}
    </div>
  );

  if (tab === "all") {
    return <ViewSalesEntryScreen store={store} onExit={onExit} showPeople topTabs={tabs} />;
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
      />
    );
  }
  return <ViewScreen key="hist-cust" config={VIEWS.historyCustomer} store={store} onExit={onExit} topTabs={tabs} />;
}
