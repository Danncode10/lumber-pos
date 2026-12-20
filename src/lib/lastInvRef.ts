/**
 * The INV REF NO saved last on this computer or tablet, until the app is closed (the store, 2026-12-20). Customer
 * Sales Entry starts blank when the app opens; once an invoice is saved, the next one gets the next number with the
 * same mark (1234567dr// → 1234568dr//), so staff don't type each one.
 */
let last = "";

export const lastInvRef = {
  get: () => last,
  set: (invRef: string) => {
    last = invRef.trim();
  },
};
