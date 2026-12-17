---
description: Write everything waiting in docs/guide/TODO.md into the staff guide (shown in the app under Guide), with annotated screenshots, then clear those lines
argument-hint: "[optional: section <explore-guide section>, e.g. section Selling; or a word to match pending lines]"
---

# /update-guide $ARGUMENTS

The staff guide lives in `docs/guide/*.md` with pictures in `docs/guide/img/`. The app shows it under
**Guide** (top bar), built in, so it must be right for the version it ships with. Changes that are not
written up yet are listed under **Pending** in `docs/guide/TODO.md`. This command writes them up and
removes them from that list. With an argument: only the pending lines that match it.

## Section mode: `/update-guide section <name>`

The user explored one section of the explore guide (link and slug at the top of `PLAN.md`) and wants that part of the
guide written **the way they explain it**. The steps below still apply, with these differences:

1. Read the section's marks (`db_list items`, all pages). The section's last card is `doc-<key>`: its `note` is how the user
   explains the section, its `say` is what confused them and what made it click. On the other items `say` is their own
   sentence for the owner and `note` what happened. Read the Claude memory note `how-the-user-gets-concepts` too, and use
   what they said in this conversation.
2. If both the card and the conversation hold no explanation from them, ask the card's question first (one question), then write.
3. Their words lead: keep their examples, comparisons, order and language (English, Tagalog or Taglish). Fix only what is
   wrong about the app, and tell them what you corrected. Where they were confused, the guide answers that first.
4. Write one chapter for the section, for the screens they explored. Unfixed Problems: say so and don't document that
   step as working. Remove only the `TODO.md` lines this chapter covers.
5. Afterwards: set `reply` on the `doc-<key>` item ("Written: docs/guide/…"), keeping every other field as read, `say`
   included. Show them the text, ask what isn't how they'd say it, fix it, and save what you learned in the memory note.

6. Check the section's actions in the **Activity Log**, and that clicking each line shows before and after (CLAUDE.md → Activity Log) and add its row to the table in
   `docs/guide/TODO.md` → **Activity Log, lesson by lesson**. The Utility lesson is written from that table.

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
- A chapter starts with `# title`, then **In short:** (3 bullets).
- Anchors are GitHub's (`#1-see-where-an-items-stock-went`), so links work on GitHub and in the app.
- Keep `docs/guide/README.md`'s table of chapters up to date.

### Lessons: the format to write in

`docs/guide/lesson-01-getting-around.md` is the model (the user asked for this format, 2026-12-15). New help goes in
`docs/guide/lesson-<NN>-<topic>.md`, in the explore guide's section order; a `lesson-` file gets **Mark as done** and a
progress bar in the app. It replaces the longer section layout above:
- `# Lesson N: <topic>`, one or two sentences on what they can do afterwards, then the cards.
- A card: `## 1. <what they do>`, one plain sentence, numbered steps (one action each), one picture whose red numbers
  match the steps, `**You should see:** …`, then at most one short note (a message they may meet, copied from the code).
- A store or accounting word (Check Issue, PDC, AR Ledger, Charge) is explained the first time it appears: what it means
  in everyday words, then a small peso example. The user is a programmer, not a bookkeeper (2026-12-15).
- **Every card says where it happens**, even in the middle of a lesson: `**Where:** **Transaction → Customer Sales Entry**` right under the
  title, unless its first steps already open the menu. People open one card without reading the ones before (the user, 2026-12-17).
- Every step must work for the lowest level that uses the screen (`LEVEL_OF` in `menus.ts`).
- **Never put "for the owner" / "how to explain it" notes in the guide:** the store reads it (the user, 2026-12-15; a test
  checks). Sentences the user can say to the owner go in the `reply` of the private explore guide's `doc-…` card.

### Pictures for lessons: `page-shot.mjs` (no app needed)

`node scripts/guide/page-shot.mjs docs/guide/shots/lesson-<NN>.json` draws the real screens in headless Chrome with the
made-up answers in `scripts/guide/mock.js`: no database, no password, and the user's dev app can stay open. It stops
with the name of any command that has no sample answer yet: add one there (made-up data only). Read every picture after.
The steps below (a separate copy of the app) are only for what this can't show.

### Screenshots (from our app, never from the store's computers)

The repo is public: **sample data only.** No real customers, items, prices, address or TIN, and no
computer user names (blur file paths with `hide`).
1. Use a **separate copy of the dev app with its own data**, so the user's exploring data is never touched. Ask them to
   close their dev app, then: `pnpm tauri dev --config '{"identifier":"com.dann.lumberpos.guide"}'` (in the background).
   Never the installed app, and never clear or restore the data of `com.dann.lumberpos.dev`.
2. The first start asks for an administrator: make a made-up one. Settings → Developer tools → **Load sample data**. Set up
   what the step needs with made-up names. Put the window at 40,40, 1280×820 (`shot.sh` expects it).
3. For each screen state: get it on screen, then `scripts/guide/shot.sh <chapter>-<name>` → raw picture in
   `docs/guide/img/raw/` (git-ignored).
4. Read the raw picture, write `docs/guide/shots/<chapter>-<name>.json` (numbered boxes / arrows, short
   notes, raw pixel positions; keep notes off what they point at and arrows short), run
   `python3 -I scripts/guide/annotate.py docs/guide/shots/<chapter>-<name>.json`, then Read the result and
   fix overlaps until it is clear. Redo old pictures whose screen changed; delete pictures no chapter uses.
5. Close the guide copy and tell the user they can open their dev app again.

## 3. Finish

- Delete the written-up lines from **Pending** in `docs/guide/TODO.md` (when empty, put back
  `*(nothing: the guide is up to date)*`).
- `pnpm verify` (its guide test fails if a chapter points at a missing picture). Open the dev app's
  **Guide** and look at every changed section once.
- Commit: `docs: update the staff guide (<what>)`. Don't push `main` (the guide ships with the next release).
- Reply in a few short lines: which sections were written or changed, and what is still pending.
