---
description: Write everything waiting in docs/guide/TODO.md into the staff guide (shown in the app under Guide), with annotated screenshots, then clear those lines
argument-hint: "[optional: only the lines matching this word, e.g. Stock Movement]"
---

# /update-guide $ARGUMENTS

The staff guide lives in `docs/guide/*.md` with pictures in `docs/guide/img/`. The app shows it under
**Guide** (top bar), built in, so it must be right for the version it ships with. Changes that are not
written up yet are listed under **Pending** in `docs/guide/TODO.md`. This command writes them up and
removes them from that list. With an argument: only the pending lines that match it.

## 1. Before starting

- Read `CLAUDE.md`, `docs/guide/TODO.md`, the `docs/WORKLOG.md` entry each pending line names (`log:`),
  and the guide chapters the pending lines touch. The work log explains how the feature works, its
  messages and its examples: use it to write the steps and **If something goes wrong**.
- Nothing pending (or nothing matching): say so in one line and stop.
- Work on a branch (`docs/guide-<date>`, or the current feature branch if the lines belong to it). Never push `main`.
- Check each pending line against the app as it is now (the code, then the dev app): a later change may
  have changed or removed it. Write what the app does today, not what the line says.

## 2. Write it up

Put each change in the chapter where staff would look for it (a new `## section`, or fix the section
the line names). No chapter fits: make `docs/guide/<NN>-<topic>.md` (`NN` sets the order in the app).
Update the chapter's **In short** and its **Contents** list when sections change.

For people who have never used a program like this:
- **Plain words, short sentences, one action per step.** "Click **Display Ledger**." not "Invoke the ledger
  view". Use the old program's words staff already know (Stock on Hand, INV REF NO, Stante…).
- Each section ("See where an item's stock went", "Fix a wrong price") has:
  - **What it is for**: one or two sentences, why they would use it.
  - **Where**: the menu path in bold (**Monitoring → Stock Movement**).
  - **Steps**: numbered, matching the numbers drawn on the screenshot. A picture that belongs to one
    step goes indented under it (3 spaces), with a blank line before and after.
  - **The screenshot**, annotated: red numbered notes with arrows to what to click or read.
  - **What you see**: what each important column or box means, one line each.
  - **If something goes wrong**: the exact messages they may see (copy them from the code) and what to do.
  - **What is different from the old program**: one or two lines, only if it matters to them.
- A chapter starts with `# title`, then **In short:** (3 bullets), and ends with
  **For the owner: how to explain it** (3 to 6 bullets).
- Anchors are GitHub's (`#1-see-where-an-items-stock-went`), so links work on GitHub and in the app.
- Keep `docs/guide/README.md`'s table of chapters up to date.

### Screenshots (from our app, never from the store's computers)

The repo is public: **sample data only.** No real customers, items, prices, address or TIN, and no
computer user names (blur file paths with `hide`).
1. Open the **dev app** only: `pnpm tauri dev --config '{"identifier":"com.dann.lumberpos.dev"}'` (in the
   background). Never the installed app, never the store's data.
2. Back up the dev database (copy `app.db` in the dev data folder to `app.db.bak-before-guide`), then
   Settings → Developer tools → **Clear all data** → **Load sample data**. Set up what the step needs with
   made-up names. Put the window at 40,40, 1280×820 (`shot.sh` expects it).
3. For each screen state: get it on screen, then `scripts/guide/shot.sh <chapter>-<name>` → raw picture in
   `docs/guide/img/raw/` (git-ignored).
4. Read the raw picture, write `docs/guide/shots/<chapter>-<name>.json` (numbered boxes / arrows, short
   notes, raw pixel positions; keep notes off what they point at and arrows short), run
   `python3 -I scripts/guide/annotate.py docs/guide/shots/<chapter>-<name>.json`, then Read the result and
   fix overlaps until it is clear. Redo old pictures whose screen changed; delete pictures no chapter uses.
5. Restore the dev database from the backup (stop the dev app first, remove `app.db-wal` / `app.db-shm`)
   and say so.

## 3. Finish

- Delete the written-up lines from **Pending** in `docs/guide/TODO.md` (when empty, put back
  `*(nothing: the guide is up to date)*`).
- `pnpm verify` (its guide test fails if a chapter points at a missing picture). Open the dev app's
  **Guide** and look at every changed section once.
- Commit: `docs: update the staff guide (<what>)`. Don't push `main` (the guide ships with the next release).
- Reply in a few short lines: which sections were written or changed, and what is still pending.
