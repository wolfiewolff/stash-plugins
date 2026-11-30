# Group Fixer UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Fix group" button on Stash group pages that opens a panel with a Scenes tab (UI only, lookups plug in later) and a working Studio tab.

**Architecture:** A new browser file `GroupFixer.js` (own IIFE, loaded beside `MSBToolkit.js`) watches the URL for `/groups/:id`, injects the button, and draws a modal. Pure logic sits in functions exported for Node tests. The Scenes tab calls a lookup seam, `window.MSBGroupLookups`, which is empty for now and is filled in by the next phase (TMDB episodes and the scene search).

**Tech Stack:** Plain browser JS (no build), Stash GraphQL, `node --test` for the pure parts. Matches `MSBToolkit.js` style (`msb-` CSS prefix, `esc`, `gql`).

**Spec:** `docs/2026-11-26-group-fixer-design.md`. This plan covers the button, the panel, the Studio tab, and the Scenes tab's screen. It does not cover the TMDB episode mode, the scene search, or the Scenes Apply (the next plan).

## Global Constraints

- Plugin file list lives in `MSBToolkit.yml` under `ui: javascript:`; add the new file there.
- CSS and ids use the prefix `msb-`; nothing may clash with Stash's own classes.
- Fill only what is missing; a group's studio is replaced only when the user ticks "Replace".
- Nothing is written until the user presses Apply.
- Mutations are never tested against the real Stash (throwaway Stash or a fake only).
- A page that cannot reach Stash shows a message in the panel, never an uncaught error.

## Review Focus

- A group with no scenes: the Studio tab says so and offers nothing to apply.
- Scenes with no studio: counted apart, never chosen as "the studio".
- Two studios tied for most common: no preselection; the user picks.
- A group that already has a studio: shown, and replaced only with "Replace" ticked.
- Navigating between groups (Stash is a single-page app): one button only, and the panel shows the new group, not the old one.

---

### Task 1: File scaffold and pure studio helpers

**Files:**
- Create: `GroupFixer.js`
- Create: `test/groupfixer.test.js`
- Modify: `MSBToolkit.yml` (add `GroupFixer.js` to `ui: javascript:`)

**Interfaces:**
- Produces: `studioCounts(scenes): { studios: [{ id, name, count }], none: number }` (sorted by count desc, then name); `pickStudio(counts): { id, name } | null` (null when empty or tied for first); `studioPlan(group, chosenId, replace): { set: boolean, reason: string }`.
- `GroupFixer.js` ends with `if (typeof module !== "undefined") module.exports = { studioCounts, pickStudio, studioPlan }` and skips all DOM work when `window` is undefined.

- [ ] **Step 1: Write failing tests** in `test/groupfixer.test.js`: `studioCounts` on scenes `[{studio:{id:"1",name:"A"}},{studio:{id:"1",name:"A"}},{studio:{id:"2",name:"B"}},{studio:null}]` gives A:2, B:1, none:1; `pickStudio` returns A for that input, null for an A:1/B:1 tie, null for no studios; `studioPlan({studio:null}, "1", false)` sets; `studioPlan({studio:{id:"2"}}, "1", false)` does not set (reason mentions Replace); with `replace=true` it sets; `studioPlan` with the same id does not set.
- [ ] **Step 2: Run** `node --test test/groupfixer.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the three functions in `GroupFixer.js` and the export guard; add the file to the yml.
- [ ] **Step 4: Run the tests.** Expected: PASS.

### Task 2: Button on group pages

**Files:**
- Modify: `GroupFixer.js`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces: `groupIdNow(): string` (digits from `/groups/<id>`, "" elsewhere, also for `/groups/<id>/scenes`); `openPanel(groupId)` (stub here, real in Task 3).

- [ ] **Step 1: Test** `groupIdNow`'s pure core `groupIdFrom(pathname)`: `/groups/12` and `/groups/12/scenes` give "12"; `/groups` and `/performers/12` give "".
- [ ] **Step 2: Run**, expect FAIL; implement `groupIdFrom`; run, expect PASS.
- [ ] **Step 3: Implement** a once-a-second watcher like `watch()` in `MSBToolkit.js`: on a group page, put a `msb-fixbtn` "Fix group" button in the page header (the group detail's title row; if not found, a fixed button at the top right), one only; remove it when the page is not a group. Clicking calls `openPanel(groupIdNow())`.
- [ ] **Step 4: Verify in Stash:** reload plugins, open a group, see the button; go to another group and back; still one button.

### Task 3: Panel shell and group read

**Files:**
- Modify: `GroupFixer.js`

**Interfaces:**
- Consumes: `openPanel(groupId)` from Task 2.
- Produces: `readGroup(id): Promise<{ group, scenes }>` with group `{ id name aliases urls date studio{id name} }` and scenes `{ id title date details urls studio{id name} groups{scene_index group{id}} files{basename} }`; `panelTab(name)` switches between `"scenes"` and `"studio"`; panel root is `div.msb-fixpanel`, closed by Esc, the close button, or a click outside.

- [ ] **Step 1: Implement** `readGroup` (one `findGroup` and one paged `findScenes` with `scene_filter: { groups: { value: [id], modifier: INCLUDES } }`, `per_page: -1`), the modal with a title (group name), two tabs, a close button, and a spinner while reading. Errors show inside the panel.
- [ ] **Step 2: Verify in Stash:** the panel opens with the group's name, tabs switch, Esc closes, reopening on another group shows that group (Review Focus: navigation).

### Task 4: Studio tab

**Files:**
- Modify: `GroupFixer.js`

**Interfaces:**
- Consumes: `studioCounts`, `pickStudio`, `studioPlan` (Task 1); `readGroup` (Task 3).
- Produces: `applyStudio(groupId, studioId): Promise<void>` using `groupUpdate(input: { id, studio_id })`.

- [ ] **Step 1: Implement** the tab: the group's current studio; a radio list of the scenes' studios with counts, the picked one preselected (none when tied); "N scenes have no studio"; a "Replace" tick shown only when the group already has a different studio; **Apply** enabled only when `studioPlan(...).set` is true; on success show "Studio set to X" and update the current-studio line.
- [ ] **Step 2: Verify** against a throwaway group in Stash: empty group studio gets set; a group with a different studio is not changed until Replace is ticked; a group with no scenes says so and has no Apply (Review Focus: empty, tie, replace).

### Task 5: Scenes tab screen with the lookup seam

**Files:**
- Modify: `GroupFixer.js`, `test/groupfixer.test.js`

**Interfaces:**
- Consumes: `readGroup`, `panelTab`.
- Produces: `window.MSBGroupLookups = { episodes(group): Promise<Episode[]>, candidates(group, opts): Promise<Candidate[]> }` (both default to rejecting with `"not connected yet"`); `Episode = { season, episode, title, date, overview, url }`; `Candidate = { scene, guess: { season, episode } | null }`; pure `rowsFor(candidates, episodes): Row[]` with `Row = { id, title, file, studio, guess: string, options: [{value,label}], checked: boolean }`.

- [ ] **Step 1: Test** `rowsFor`: a candidate guessed S1E3 with that episode listed is preselected (`guess === "1:3"`, `checked` true); a candidate with no guess has guess `""` (the "no episode: just add to the group" option) and `checked` false; a guess that is not in the episode list falls back to `""`; options are sorted by season then episode and start with the "no episode" option.
- [ ] **Step 2: Run**, expect FAIL; implement `rowsFor`; run, expect PASS.
- [ ] **Step 3: Implement** the tab: a header with **Search** and a switch "Include scenes that are in another group" (off); the result list (tick, title and file, studio, an episode dropdown from `options`); **Select all**, and **Apply N** (disabled, with the note "Adding scenes comes with the lookup step"). When `window.MSBGroupLookups` rejects, show "Lookups are not connected yet" in the list area and keep the rest of the screen visible.
- [ ] **Step 4: Verify in Stash:** the Scenes tab draws, Search shows the not-connected message, nothing is written.

### Task 6: Documentation

**Files:**
- Modify: `README.md`

- [ ] **Step 1:** Add a "Group fixer" section: the button, the two tabs, what works now (Studio) and what is coming (Scenes lookups), and the files (`GroupFixer.js`). Update the Files line.
- [ ] **Step 2:** Run `node --test test/` once more; expected: all pass.
