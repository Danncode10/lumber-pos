import { useEffect, useState } from "react";
import { setupListsApi, type Party } from "../../lib/api";
import { AddSelect } from "../../components/AddSelect";

type Props = {
  id: string;
  party: Party;
  value: string;
  /** Cash: the box is off and says it is for checks. */
  disabled: boolean;
  /** Shown in the box while it is off. */
  offText?: string;
  /** A customer's bank: every staff. The store's own: encoders and the admin (Rust checks again). */
  mayAdd: boolean;
  onPick: (name: string) => void;
};

/**
 * The Bank of a check: customers' banks when they pay us, the store's own when we pay a supplier (Setup → Bank Name).
 * "+ Add new bank…" adds one here, so nobody has to leave the payment for Setup.
 */
export function BankSelect({ party, ...box }: Props) {
  const own = party === "supplier";
  const [banks, setBanks] = useState<string[]>([]);

  useEffect(() => {
    setupListsApi
      .list(own ? "bank_supplier" : "bank_customer", "", 0, 200)
      .then((p) => setBanks(p.items.map((b) => b.name)))
      .catch(() => setBanks([]));
  }, [own]);

  const add = async (name: string, number: string) => {
    const saved = own ? await setupListsApi.save("bank_supplier", null, name, number) : await setupListsApi.addCustomerBank(name);
    setBanks((all) => [...all, saved.name].sort((a, b) => a.localeCompare(b)));
    return saved.name;
  };

  return (
    <AddSelect
      {...box}
      options={banks}
      what="bank"
      title={own ? "Add one of our banks" : "Add a customer's bank"}
      label="Bank Name"
      hint={own ? "The bank our check is from." : "The bank printed on the customer's check."}
      {...(own ? { second: { label: "Next check number", hint: "The number on the next check in the checkbook. It goes up by itself after each payment." } } : {})}
      onAdd={add}
    />
  );
}
