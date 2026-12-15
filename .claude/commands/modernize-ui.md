---
description: Give one screen (or a whole menu) the modern look, simple to find your way in, keeping everything the old program could do and its words
argument-hint: "<screen or menu, e.g. Customer, or Setup> (nothing = the next one in PLAN.md → Modern look)"
---

# /modernize-ui $ARGUMENTS

**What it means (the user, 2026-12-15): make the screen simple to find your way in.** Not new paint on the old layout: a screen
that looks clean but makes people hunt is not done. Everything the old program could do stays, and its words stay, so old
users feel at home; where things sit and how many there are on screen may change.

**Ask first, for every screen:** what do people come here to do, most often? That must be obvious in three seconds.
- **The button sits next to the thing it acts on.** Pick an item → its details and its buttons appear together.
- **No button that does nothing here.** Not gray: gone, or it says what to do first. One main (blue) button per place.
- **Something you can't type in never looks like a box.** Show it as text.
- **Most used first and big, rarely used smaller or after the click.** A column that is empty on most rows goes in the details.
- **No trips to Setup.** Every dropdown or name box fed by a list gets "+ Add new …" (`AddSelect`, `AddPartyDialog`, `AddItem`).
  Look for it in every screen you touch, and search the rest of the app for the same problem: fix them together.
- **Finding comes first** on a long list: the Find box at the top with the cursor in it, a filter when the data has one.
- **Empty says so:** "Not set", "Click an item in the list…", never a blank space.

Three models: **a form with a short list** → Setup → Employee (`src/features/users/UsernameEntryScreen.tsx`); **a long list you
look things up in** → Setup → Product Entry (`src/features/products/ProductsScreen.tsx`: find left, the picked one right).
**Short lists of names** → Setup → Setup Location (`src/features/setup/SetupListPanel.tsx`: Add New at the top, a pencil on the
row pointed at; both open a small window, never a form that pushes the list down). Open the one that fits, and its test, first.

No argument: take the first unticked line of `PLAN.md` → **Modern look** and say which one. A menu name: do its screens
one by one, a commit each. A screenshot from the user: that screen, and fix what they point at first.

## Never changes
- What the screen does, its rules, its messages from Rust, what is saved. No change in `src-tauri/`.
- Everything people could see or do: each box, column, total, action and shortcut is still on the screen or in the picked
  one's details, with **the same words**. CAPITAL labels may become normal letters. It may move, and it may be one click away
  when it is rarely used; say so in the report. Boxes to fill in keep their order (Tab follows habit).
- The way of working: Tab order, Enter, Esc, F-keys, "are you sure" questions, click a row to pick it.
- Nothing people use daily moves behind a new menu or tab, and nothing that fits one screen now may need scrolling.
- Print layouts (`PrintList`, `Receipt`, statements): paper stays as it is.

## What changes
| Old look | Modern look (classes in `app.css` → "Modern screens") |
|---|---|
| Loose boxes and grids on the background | One card: `work` → `work__body` → `work__pane` |
| One long column | Boxes left, search and list right (below each other under 900px). Wide lists (6+ columns): full width under the boxes |
| Label beside the box | `Field` (`src/components/Field.tsx`): label on top, hint or red message under the box |
| Thin frame with a title in the line | `work__head` with an `h2`, and `work__state` ("New staff", "Changing ana") |
| Blue header, green bold text, lines between all cells | `table table--click` in `work__list`; picked row = `is-pick` |
| A dropdown with 2 to 4 choices | `segmented` with radio inputs; more choices stay a dropdown |
| A row of heavy buttons | `work__foot` (always visible) → `work__bar`: one `btn--primary` (what they most likely want now), Remove / Delete is `btn--danger-quiet`, Close / Exit is `btn--ghost work__close` |
| Boxes locked until New / Edit, grey buttons | Boxes open right away; a button that can't do anything yet says what to do first. Nothing typed is lost without asking. After Save of a new one, the boxes empty |
| A message far from its cause | Under its box, and the cursor goes there; anything else in `work__say` above the buttons |

- **Selling and grids with many numbers** (Customer Sales Entry, Purchase Entry, Edit Sales, Stock Movement, the Monitoring
  views) stay dense: rows about as tall as now, as many lines on screen as now, numbers right-aligned. Header colors that mean
  something (Retail, Credit, Stock) stay as a small color mark, not a filled block.
- Only tokens (`tokens.css`), light and dark. No new font, library, gradient, glass or animation. Missing a piece: add a
  shared class or component, never one for a single screen.
- Plain words for hints, one short line. No hint that repeats the label.

## Steps
1. `git status`, then a branch `feat/modern-<screen>` from `main`. Read the screen, its test, its Parity row in `PLAN.md`,
   and the old screen in `old-system/inspirations/` (where things sit). List its boxes, columns, buttons and keys: the
   same list must still be reachable at the end. Write down the screen's main job and what makes it hard to use now.
2. **Before** picture: a JSON in the scratchpad for `scripts/guide/page-shot.mjs` (made-up data from `scripts/guide/mock.js`;
   add missing answers there). Dark and light, 1280×800. Move the pictures out of `docs/guide/img/` afterwards.
3. Change the screen. Screens that share a component (Customer + Supplier, the Setup lists, returns) go together.
4. Tests: keep every behavior test; change only how it finds things. Add one for boxes that are open right away and for a
   button that says what to do first.
5. **After** pictures: new, picked, a mistake, empty list, long names, 1280×800 and 1024×700, dark and light. Compare with
   the list from step 1 and with the model. Then look at the picture as someone who never saw it: where do I look, what do
   I press? If that isn't clear at once, change the layout, not the colors. Fix what looks off before showing it.
6. Docs in the same commit: `CHANGELOG.md`, `docs/WORKLOG.md`, the Parity row, the tick in `PLAN.md` → Modern look,
   `docs/NAVIGATION.md` if steps changed, a line in `docs/guide/TODO.md` (and new pictures if a lesson shows the screen:
   `grep -l` the `docs/guide/shots/`).
7. `pnpm verify`, commit `feat: modern look for <screen>`, merge to local `main` (`--ff-only`). Never push `main` unasked.
8. Tell the user in a few lines: which screen, what looks different, what stayed. One question at most.
