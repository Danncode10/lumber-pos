# Pending tests

Skipped while the user explores; run in one batch before documenting a section or pushing `main`.

- [ ] 2026-12-17 · feat/modern-payment · modern look for Payment ▸ Customer / Supplier + menu hints · `pnpm verify` · fast checks (`tsc`, PaymentScreen + MenuBar tests) passed; full suite deferred while exploring
- [ ] 2026-12-17 · feat/modern-unexplored · modern look for 12 unexplored screens (EditPayment, EditAdjustment, Return, EditReturn, Transfer, EditTransfer, ArLedger, Statement, InventoryList, PostBalance, PostInventory, PriceList) + menu hints · `pnpm verify` (plus update any old-UI test selectors in those screens' `.test.tsx` files) · `tsc --noEmit` passed; tests skipped per user while exploring
- [ ] 2026-12-17 · feat/auto-compute-payments · auto-compute payment split live (removed Compute button from PaymentScreen & StatementScreen) · `pnpm verify` (update PaymentScreen.test.tsx & StatementScreen.test.tsx) · `tsc --noEmit` passed; tests skipped per user while exploring
- [ ] 2026-12-17 · feat/plain-english-info-tooltips · plain-English info tooltips on every menu item and screen breadcrumb · `pnpm verify` · `tsc --noEmit` passed; tests skipped per user while exploring
- [ ] 2026-12-17 · feat/unified-payment-adjustment · unified Customer & Supplier Payment Adjustment screen (Add/Subtract/Edit/Delete on one page, simplified menu from 6 to 2 items) · `pnpm verify` (update AdjustmentScreen.test.tsx & MenuBar.test.tsx if needed) · `tsc --noEmit` passed; tests skipped per user while exploring

