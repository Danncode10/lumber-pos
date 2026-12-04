---
description: Finish one phase of PLAN.md (every box in its checklist), then write the staff guide for it with annotated screenshots
argument-hint: <phase number, e.g. 1>
---

# /do-phase-x-and-guide $ARGUMENTS

Finish **Phase $ARGUMENTS** of `PLAN.md` completely, then write its **staff guide** so the owner knows what
to explain and employees know what to do. No argument: take the first phase in **Overall checklist** that
is not ticked, and say which one in one line.

## 1. Before starting

- Read `CLAUDE.md`, `docs/RULES.md`, and the phase in `PLAN.md` ("How to work on this plan" first).
- On the phase branch `feat/phase-$ARGUMENTS` (make it from an up-to-date `main` if missing). Never push `main`.
- For every screen: look at the old one first: `old-system/inspirations/` (README → INDEX →
  `screens/<menu>/<screen>/screen.md` + frames) and `old-system/extracted/text/<screen>.scx.txt`; use REA
  where it applies. Ours looks like theirs; owner features add to it without moving what is there.

## 2. Do the phase

Work the phase's **Checklist** top to bottom, one item at a time:
1. Build it the usual way (domain → db → commands → `lib.rs` → `api.ts` → `src/features/<x>/` + tests).
2. Docs in the same commit: `docs/FEATURES.md`, `CHANGELOG.md` (Unreleased, written for the client),
   `docs/NAVIGATION.md` when a menu or screen changed, the **Parity** row in `PLAN.md`.
3. Tick its boxes in `PLAN.md`, run `pnpm verify`, commit (Conventional Commit, Danncode10 noreply email).
4. Before handing over new UI, walk every flow for confusing behavior (loading / empty / error / busy,
   Esc, Enter, what happens to unsaved work).

Stop and ask only when a decision is really the owner's (it goes in **Questions for the owner**); otherwise
pick the sensible default, note it, and keep going.

## 3. Write the staff guide: `docs/guide/phase-$ARGUMENTS.md`

For people who have never used a computer program like this. Rules:
- **Plain words, short sentences, one action per step.** "Click **Display Ledger**." not "Invoke the ledger
  view". Use the old program's words staff already know (Stock on Hand, INV REF NO, Stante…).
- One section per thing staff will do ("See where an item's stock went", "Fix a wrong price"), each with:
  - **What it is for**: one or two sentences, why they would use it.
  - **Where**: the menu path in bold (**Monitoring → Stock Movement**).
  - **Steps**: numbered, matching the numbers drawn on the screenshot.
  - **The screenshot**, annotated: red numbered notes with arrows to what to click or read.
  - **What you see**: what each important column or box means, in one line each.
  - **If something goes wrong**: the messages they may see and what to do.
  - **What is different from the old program**: one or two lines, only if it matters to them.
- Start the file with a 3-line summary: what is new in this phase, who uses it (cashier, encoder, owner).
- End with **For the owner: how to explain it**: 3 to 6 bullet points to say when showing staff.
- Add the phase to the list in `docs/guide/README.md`.

### Screenshots (from our app, never from the store's computers)

The repo is public: **sample data only.** No real customers, items, prices, address or TIN in any picture.
1. Open the **dev app** only: `pnpm tauri dev --config '{"identifier":"com.dann.lumberpos.dev"}'` (in the
   background). Never the installed app, never the store's data.
2. Back up the dev database (copy `app.db` in the dev data folder to `app.db.bak-before-guide`), then
   Settings → Developer tools → **Clear all data** → **Load sample data**. Set up what the step needs
   (e.g. an invoice, a stock purchase) with made-up names.
3. For each screen state: get it on screen, then `scripts/guide/shot.sh <phase>-<name>` → raw picture in
   `docs/guide/img/raw/` (git-ignored).
4. Look at the raw picture (Read it), write `docs/guide/shots/<phase>-<name>.json` with the marks (numbered
   boxes / arrows and short notes, pixel positions of the raw picture; `hide` anything private, like the
   store address or TIN on a slip), and run `python3 -I scripts/guide/annotate.py docs/guide/shots/<phase>-<name>.json`
   → `docs/guide/img/<phase>-<name>.png`. Read the result and fix overlaps until it is clear.
5. Restore the dev database from the backup and say so.

## 4. Finish

- `pnpm verify` passes; commit the guide: `docs: staff guide for phase $ARGUMENTS`.
- Tick the phase in **Overall checklist** in `PLAN.md` (same commit).
- Finish the branch: `git rebase main`, `pnpm verify`, `git switch main && git merge --ff-only feat/phase-$ARGUMENTS`,
  `git branch -d feat/phase-$ARGUMENTS`. Then **ask** before `pnpm release` (it ships to every store).
- Reply in a few short lines: what was built, where the guide is, anything the user must do or decide.
