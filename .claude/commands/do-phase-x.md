---
description: Finish one phase of PLAN.md (every box in its checklist) and list what the staff guide must explain in docs/guide/TODO.md
argument-hint: <phase number, e.g. 1>
---

# /do-phase-x $ARGUMENTS

Finish **Phase $ARGUMENTS** of `PLAN.md` completely. The staff guide is **not** written here (pictures cost
a lot of time): each change staff will see goes on the list in `docs/guide/TODO.md`, and `/update-guide`
writes them all up later, when the user asks. No argument: take the first phase in **Overall checklist** that
is not ticked, and say which one in one line.

## 1. Before starting

- Read `CLAUDE.md`, `docs/RULES.md`, and the phase in `PLAN.md` ("How to work on this plan" first).
- On the phase branch `feat/phase-$ARGUMENTS` (make it from an up-to-date `main` if missing). Never push `main`.
- For every screen: look at the old one first: `old-system/inspirations/` (README → INDEX →
  `screens/<menu>/<screen>/screen.md` + frames) and `old-system/extracted/text/<screen>.scx.txt`; use the
  `rebuild-bridge` skill (REA + the Craft Anything app) where it applies, and its parity check before
  calling a screen done. Ours looks like theirs; owner features add to it without moving what is there.

## 2. Do the phase

Work the phase's **Checklist** top to bottom, one item at a time:
1. Build it the usual way (domain → db → commands → `lib.rs` → `api.ts` → `src/features/<x>/` + tests).
2. Docs in the same commit: `docs/FEATURES.md`, `CHANGELOG.md` (Unreleased, written for the client),
   `docs/NAVIGATION.md` when a menu or screen changed, the **Parity** row in `PLAN.md`, and a line under
   **Pending** in `docs/guide/TODO.md` for anything staff will see or do differently (new section, or which
   existing guide section is now out of date, and `log:` the WORKLOG entry), and the item's entry in
   `docs/WORKLOG.md` when the item is finished (format at the top of that file: what staff see, how it
   works with an example in pesos, rules and messages, why, code, tests, commits, guide, open).
3. Tick its boxes in `PLAN.md`, run `pnpm verify`, commit (Conventional Commit, Danncode10 noreply email).
4. Before handing over new UI, walk every flow for confusing behavior (loading / empty / error / busy,
   Esc, Enter, what happens to unsaved work).

Stop and ask only when a decision is really the owner's (it goes in **Questions for the owner**); otherwise
pick the sensible default, note it, and keep going.

## 3. Finish

- `docs/guide/TODO.md` lists every change of this phase that staff will notice.
- Tick the phase in **Overall checklist** in `PLAN.md`, `pnpm verify`, commit.
- Finish the branch: `git rebase main`, `pnpm verify`, `git switch main && git merge --ff-only feat/phase-$ARGUMENTS`,
  `git branch -d feat/phase-$ARGUMENTS`. Then **ask** before `pnpm release` (it ships to every store).
- Reply in a few short lines: what was built, how many guide lines are waiting (`/update-guide` writes them), anything the user must do or decide.
