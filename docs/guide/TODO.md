# Guide: not written up yet

Changes staff will see or do that the guide (in the app: **Guide**, top bar) doesn't explain yet.
Every feature, change or bug fix that changes a screen, a step or a message adds a line here in the
same commit. `/update-guide` writes them into the guide (with pictures) and then deletes them here.

How to add one (newest at the bottom):

```
- [ ] <date> · <screen, menu path> · <what changed, in plain words> · guide: <new section | update "<chapter> → <section>"> · <commit or branch>
```

Changes that staff never see (refactors, tests, build) don't go here.

## Pending

- [ ] 2026-12-05 · Guide (top bar) · new Guide button opens this help with pictures; click a picture to see it bigger · guide: new section "Getting help" (where the Guide is, how to use it) · a9ae5fc
- [ ] 2026-12-05 · Reports · "Discounts given" now includes line discounts from Customer Sales Entry (the number may be higher than before) · guide: update "Reports" tiles, if it lists them · feat/phase-1
- [ ] 2026-12-05 · Monitoring → View Customer Sales Entry · a discount on the whole invoice is taken off each line's Cash / Credit and profit (in proportion), so Total Cash = what was paid · guide: update "View Customer Sales Entry" (reading the columns) · feat/phase-1
- [ ] 2026-12-05 · Reports · Sales by category and Best sellers are now after discounts (hint under the list says so) and add up to Total sales · guide: update "Reports" if it explains these lists · feat/phase-1
- [ ] 2026-12-05 · Transaction → Customer Sales Entry · new Disc under TOTAL DUE: discount on the whole invoice (pesos or %), Subtotal shown beside it, tick to confirm when it sells below cost; the Billing confirm shows it · guide: update "Customer Sales Entry" (new step: discount on the invoice, with a picture) · feat/phase-1
