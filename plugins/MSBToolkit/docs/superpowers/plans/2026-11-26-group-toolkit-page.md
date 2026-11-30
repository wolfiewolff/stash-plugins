# Group Toolkit Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Fix group modal with a Group Toolkit page (tabs Scenes, Metadata, Performers, Studio) that reads group, episode and cast data from TheArmorer and applies fills through Stash.

**Architecture:** `GroupFixer.js` registers a Stash page route `/grouptoolkit` (`PluginApi.register.route`, a React component that hosts the existing hand-drawn tab UI, as Scene Toolkit does); the group-page button navigates to `/grouptoolkit?group=<id>&tab=<tab>`. MSB's Python gets a read-only `armorer` proxy mode (the browser cannot call TheArmorer: CORS). Writes go through Stash GraphQL from the page after the user ticks them.

**Tech Stack:** Plain browser JS, Python 3 (`urllib`), Stash GraphQL, TheArmorer REST (`/api/moviedb/*`), `node --test` and `python -I test/test_msb.py`.

**Spec:** `docs/2026-11-26-group-fixer-design.md` (Revision 2 at the end; it supersedes the earlier Button and Panel parts).

## Global Constraints

- Episodes are scene addresses: the episode's TMDB address `https://www.themoviedb.org/tv/<id>/season/<n>/episode/<n>` is added to a scene's URLs. No episode or season group is ever created, edited or deleted.
- Fill only what is missing (date only when the scene has no full date; details only when empty); a different value is replaced only when ticked.
- Nothing is written until the user presses Apply; TheArmorer is only read.
- The proxy reaches only the configured TheArmorer address (default `http://127.0.0.1:9876`, a loopback or private-network host) and only the allow-listed paths `moviedb/tmdb/titles` and `moviedb/work/title`; the host and path never come from a page request.
- CSS and ids keep the `msb-` prefix. A page that cannot reach Stash or TheArmorer shows a message, never an uncaught error.
- Mutations are tested only against a throwaway Stash (port 9997) or a fake, never the real Stash.

## Review Focus

- TheArmorer not running or the address wrong: Metadata and Performers say so; Scenes and Studio still work.
- A group with no TMDB address: Metadata offers a title search by the group's name and the user picks; nothing is guessed silently.
- Two titles or two groups with one name: the match is shown as "several", never applied.
- A scene that already carries the episode address, or already has details/date: Apply writes nothing for those fields.
- Opening `/grouptoolkit` with no or a bad `group=` id: a clear "open a group first" message with a link to Groups.

---

### Task 1: The page shell (replaces the modal)

**Files:**
- Modify: `GroupFixer.js`, `test/groupfixer.test.js`, `README.md`

**Interfaces:**
- Produces: `PAGE_PATH = "/grouptoolkit"`; pure `pageUrl(groupId, tab): string` (`/grouptoolkit?group=12&tab=scenes`); pure `pageState(search): { group: string, tab: string }` (tab one of `scenes|metadata|performers|studio`, default `scenes`; group digits or ""); `mountPage(el)` drawing the page (title, group name, the four tabs, the tab body) and keeping `?tab=` in the address on a tab click.
- The existing Scenes and Studio bodies (`scenesHtml`, `studioHtml`, `search`, `applyStudio`) move out of the modal unchanged into the page; the modal and `openPanel` go away. The button's click calls `go(pageUrl(id, "scenes"))` (Stash's own navigation, as `go` in `MSBToolkit.js`).

- [ ] **Step 1: Write failing tests**: `pageUrl("12","studio") === "/grouptoolkit?group=12&tab=studio"`; `pageState("?group=12&tab=metadata")` gives `{group:"12",tab:"metadata"}`; `pageState("?group=x&tab=nope")` gives `{group:"",tab:"scenes"}`; `pageState("")` gives `{group:"",tab:"scenes"}`.
- [ ] **Step 2: Run** `node --test`; Expected: FAIL (functions missing).
- [ ] **Step 3: Implement** the pure functions, the route registration (`window.PluginApi.register.route(PAGE_PATH, Component)` where the component mounts into a ref like Scene Toolkit's `SceneToolkitPage`), `mountPage`, and the button change. Without `group=` the page shows "Open a group and press Fix group" with a link to `/groups`.
- [ ] **Step 4: Run** `node --test`; Expected: all pass. Then in Stash: reload plugins, open a group, press Fix group: the page opens with the group's name, tabs switch and update the address, a reload keeps the tab, Studio and Scenes work as before.

### Task 2: TheArmorer proxy mode and setting

**Files:**
- Modify: `MSBToolkit.py`, `MSBToolkit.yml`, `test/test_msb.py`

**Interfaces:**
- Produces: `armorer_url(base: str, path: str, params: dict) -> str` (pure; raises `RuntimeError` for a path not in the allow-list or a base whose host is not loopback or private); `armorer_get(st, path, params)` using the plugin setting `armorerUrl` (default `http://127.0.0.1:9876`) read with the same `configuration { plugins(include: ["MSBToolkit"]) }` call style as `Stash.q`; modes `armorer` (`args.path`, `args.params` as a map, returns the JSON) and `armorer_ping` (returns `{ok, url}` or an error text "TheArmorer is not answering at <url>").
- yml: setting `armorerUrl` (STRING, "TheArmorer's address").

- [ ] **Step 1: Write failing tests**: `armorer_url("http://127.0.0.1:9876","moviedb/tmdb/titles",{"q":"Besharam"})` is `http://127.0.0.1:9876/api/moviedb/tmdb/titles?q=Besharam`; the same with path `moviedb/work/title` and `{"kind":"tv","tmdb_id":"123"}` works; path `stashbox/graphql` raises; path `moviedb/../x` raises; base `http://example.com` raises; base `http://192.168.1.5:9876` and `http://localhost:9876` are accepted.
- [ ] **Step 2: Run** `python -I test/test_msb.py`; Expected: FAIL.
- [ ] **Step 3: Implement** the pure function (`ipaddress` for private/loopback, `localhost` allowed), `armorer_get` (timeout 60, one retry through the existing `web()`; HTTP and network errors turned into messages with `why("TheArmorer", e)`), the two modes, the yml setting.
- [ ] **Step 4: Run** the Python tests; Expected: pass. In Stash: call `armorer_ping` from the Metadata tab (Task 4) or via GraphQL `runPluginOperation`.

### Task 3: Scenes tab Apply

**Files:**
- Modify: `GroupFixer.js`, `test/groupfixer.test.js`

**Interfaces:**
- Consumes: `rowsFor` rows (Task 1 state), `episodes(group)` list (existing).
- Produces: pure `scenePlan(scene, group, episode): { fields: { urls?, date?, details? }, join: boolean }` where `episode` is `{ season, episode, title, date, overview, url } | null`; async `applyScenes(group, picks): Promise<{ done: number, failed: [{id, error}] }>` using `sceneUpdate(input: { id, urls?, date?, details?, group_ids? })` (the join keeps the scene's other groups; the builder checks the user's Stash version for `group_ids` versus `groups`); and an undo record (previous urls/date/details/groups per scene) kept in `localStorage` key `msb-groupfix-undo`, with an **Undo last apply** button.

- [ ] **Step 1: Write failing tests** for `scenePlan`: a scene with no episode address gets the address appended (existing URLs kept); a scene already carrying it gets no `urls`; a scene with no date and an episode with a full date gets the date; a scene with a full date keeps it; empty details become `Show:S01:E03:Title\n\nOverview`; non-empty details stay; `join` is true when the scene is not in the group; `episode: null` gives only `join`. Use the show name from `group.name`.
- [ ] **Step 2: Run**; Expected: FAIL. Implement `scenePlan`, then run; Expected: PASS.
- [ ] **Step 3: Implement** `applyScenes`, the Apply button (enabled with ticked rows, shows "Apply N"), per-scene results and the undo record; the preview shows each field now and after before pressing Apply.
- [ ] **Step 4: Verify on a throwaway Stash**: two scenes added with episodes; re-running Apply changes nothing; Undo restores them.

### Task 4: Metadata tab

**Files:**
- Modify: `GroupFixer.js`, `test/groupfixer.test.js`

**Interfaces:**
- Consumes: `op("armorer", { path, params })` (Task 2).
- Produces: pure `groupDiff(group, title): [{ field, now, there, state }]` with `state` one of `"fill"` (group value empty, title has one), `"differs"`, `"same"`, over `date`, `synopsis`, `aliases`, `urls` (the title's TMDB address when no group URL has that TMDB id), `studio` (never created here); `episodeCounts(episodes, scenes): [{ season, episode, title, scenes: number }]` (a scene counts when its URLs contain that episode's TMDB address by id and season/episode); async `loadTitle(group)` returning `{ title, episodes, match, cast_in_stash }` from `moviedb/work/title` for the group's TMDB `tv` or `movie` id, else `null`; `searchTitles(q)` from `moviedb/tmdb/titles`; `applyGroup(groupId, picks)` using `groupUpdate` (fill ticked fields only).

- [ ] **Step 1: Write failing tests**: `groupDiff` with an empty group date and a title date gives `fill`; equal synopses give `same`; different synopses give `differs`; aliases the group lacks give `fill`; a group URL with the same TMDB id (slug aside) gives `same` for `urls`. `episodeCounts` counts scenes per episode by address.
- [ ] **Step 2: Run**; Expected: FAIL. Implement; run; Expected: PASS.
- [ ] **Step 3: Implement** the tab: a status line from `armorer_ping` ("TheArmorer is not running" with the address setting named); the title (from the group's TMDB address, else a search box prefilled with the group's name and a result list to pick); the field table with a tick per `fill` and an un-ticked box per `differs`; the episodes table with scene counts; **Apply** writes the ticked group fields.
- [ ] **Step 4: Verify on a throwaway Stash with TheArmorer running** (Armorer's own tests use a fake TMDB): fields filled, nothing replaced unticked; with TheArmorer stopped the tab shows the not-running message and the other tabs still work (Review Focus).

### Task 5: Performers tab

**Files:**
- Modify: `GroupFixer.js`, `test/groupfixer.test.js`

**Interfaces:**
- Consumes: `loadTitle` result `cast_in_stash` (TheArmorer's list of cast who are Stash performers; the builder reads its shape in `TheArmorer/server/armorer/moviedb/service.py` `cast_in_stash`) and the group's scenes.
- Produces: pure `performerPlan(scene, performerIds): { performer_ids: string[] | null }` (the scene's current performers plus the new ones, `null` when nothing is new); async `applyPerformers(picks: [{ sceneId, performerIds }])` using `sceneUpdate(input: { id, performer_ids })`.

- [ ] **Step 1: Write failing tests**: `performerPlan` with scene performers `["1"]` and new `["1","2"]` gives `["1","2"]`; with nothing new gives `null`; no performer is ever removed.
- [ ] **Step 2: Run**; Expected: FAIL. Implement; run; Expected: PASS.
- [ ] **Step 3: Implement** the tab: the cast list (name, character, "in your Stash" link, a tick each, all ticked by default) and the scenes list (the group's scenes, all ticked); a line "N performers to add to M scenes"; **Apply** adds only. Performers not in Stash are listed as "not in your Stash" with no action (creating performers stays in TheArmorer / Scene Toolkit).
- [ ] **Step 4: Verify on a throwaway Stash**: cast added to the ticked scenes; a second Apply adds nothing.

### Task 6: Documentation

**Files:**
- Modify: `README.md`

- [ ] **Step 1:** Rewrite the Group fixer section: the page and its address, the four tabs and what each reads or writes, the TheArmorer dependency and its setting `armorerUrl`, the episode-address rule, and the Filmycast limit; update the Files line and the Python modes list (`armorer`, `armorer_ping`).
- [ ] **Step 2:** Run `node --test` and `python -I test/test_msb.py`; Expected: all pass.
