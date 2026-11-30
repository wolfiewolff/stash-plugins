# MSB Toolkit: Group fixer (design)

Size: a small project (one panel, two actions, one new server mode). Scenes and studio first; performers later.

## Why
The user downloads a few episodes of a show and maps them to the show's group. Episodes downloaded later are not in the group. They want to open a group in Stash and fix it from there, as Scene Toolkit's panels do, without going to TMDB first.

## Goals
1. A button on a group page (`/groups/:id`) opens a panel for that group.
2. **Scenes tab**: find scenes that are in no group, by the show's name, and add the ticked ones to the group, stamped as episodes.
3. **Studio tab**: set the group's studio from the studios of its scenes.

## Non-goals
- Performers (replacing the generic placeholder with the real cast): a later piece, once the user shows how the armorer source returns data.
- Creating, deleting, renaming or re-parenting groups. No season or episode groups (the user's model has none).
- Reading Kinorium or Filmycast (bot check / no episodes).
- Anti-goal: a wrong scene silently joining a group. Nothing is written until the user ticks it and presses Apply.

## The user's data model (from the FCKITMDB Interface project: README.md, DESIGN.md)
- Every scene of a show sits directly in the show's group.
- A scene says which episode it is by carrying the episode's TMDB address in its URLs. Its details start with `Show:S01:E03:Title`; its date is the episode's air date.
- Search text is the show name plus aliases, never the episode title.
- Fill only what is missing; never overwrite.

## Approach (chosen by the user)
A panel inside MSB Toolkit. The episode list comes from TMDB through the plugin's Python side (the TMDB key stays on the server, as in the Credits sub-tab). A group with no TMDB address falls back to name search only: scenes can be added to the group, but no episode stamping.
Rejected: name-only matching for everything (no numbering, no dates, more wrong matches); copying the userscript wholesale (150 KB of duplicate code).

## Design

### Button
MSBToolkit.js already polls the URL once a second (`watch()`). Add the same for `/groups/:id`: put a "Fix group" button in the group page header (fall back to a small fixed button if Stash's markup changes). Remove it when leaving the page.

### Panel
A modal in the plugin's own `msb-` styles with two tabs, Scenes and Studio. It reads the group once on open: `id name aliases urls date studio { id name } synopsis` and its scenes (`findScenes` with a groups filter): `id title date details urls studio { id name } groups { scene_index group { id } }`.

### Scenes tab
1. **Episode source.** If a group URL matches `themoviedb.org/tv/<id>`, call a new Python mode `tmdb_episodes` (`person`-style argument `tv`: digits only). It reads `/tv/<id>` for the seasons, then `/tv/<id>/season/<n>` for each, and returns `{ show, episodes: [{ season, episode, title, date, overview, url }] }`. `url` is the episode address in the form the userscript stores (the builder reads its `episodeAddressKey` and uses that form). A show with 30+ seasons is read in sequence with a short pause.
2. **Candidates.** `findScenes` with `q` = the group name and each alias (paged, 100 per page), keeping scenes that are in **no group at all**. A switch, "Include scenes that are in another group" (off), widens it.
3. **Episode guess.** From the file name and title: `S05E04`, `S05 E04`, `5x04`, `Ep 4`, `E07`. With only an episode number and one season on TMDB, the season is that season; with several, the row is left for the user to choose. Each row has a dropdown of the show's episodes (the guess preselected, or "no episode: just add to the group").
4. **What Apply writes per scene** (sceneUpdate, only what is missing, same rules as the userscript's `planSceneEpisode`): add the group (with the scene number the userscript uses when it joins a scene); add the episode address to URLs; date only when the scene has no full date (or the episode's own date, as the userscript does); details only when empty (`Show:S01:E03:Title`, then the synopsis). The panel shows each field as now and after, with a tick per scene.
5. **Undo.** The previous values of each changed scene are kept (browser storage, the last run) so "Undo last apply" puts them back.

### Studio tab
Lists the studios of the group's scenes with counts. If the group has no studio, the most common one is preselected; Apply sets it (`groupUpdate`). A group that already has a different studio is changed only when the user ticks "Replace". Scenes with no studio, or with a studio other than the group's, are listed for information. One studio ties: the user picks.

### Errors and limits
No TMDB key or no TMDB address: the Scenes tab says so and works in name-only mode. A search that finds nothing says what it searched. Stash errors are shown and nothing is half-applied silently (each scene reports its own result).

## Calls made by me (check these)
- Candidates default to scenes in no group, not scenes outside this group.
- Season is inferred only when TMDB lists one season; otherwise the user picks.
- Undo is the last run only, kept in the browser.
- Applying edits scenes one at a time (not a background task): groups are small.
- Pure parts (episode guess, plan, studio pick) live in functions that Node tests can load, as the userscript's do. Mutations are tested only against a throwaway Stash or a fake, never the real one.

## Left to the builder
Exact header placement, markup and CSS, how the groups filter is spelled in the user's Stash version, the paging and pause for TMDB, naming.

---

# Revision 2 (same day): a Group Toolkit page, fed by TheArmorer

Supersedes "Button" and "Panel" above and widens the goals. Everything about the data model, the Studio tab and the Scenes tab's matching stays.

## What changed and why
The user wants what Scene Toolkit does: a button on the group page opens a **full page with tabs** (not a modal), with ways to find unmapped scenes, get group, episode and cast metadata from TheArmorer / TMDB / Filmycast, and fill the details. They chose: **go through TheArmorer**, and **episodes stay as scene addresses** (no episode groups).

## What TheArmorer is (read from `C:\Satheesh\Projects\TheArmorer`)
A FastAPI app on `127.0.0.1:9876` (`/api/...`). Its `/api/stashbox/graphql` is the stash-box Stash talks to (scenes, performers, studios: no groups). Group and episode data come from its **MovieDB** REST API, `/api/moviedb/*`, no key needed: `GET /tmdb/titles?q=` (search), `GET /work/title?kind=&tmdb_id=` (title, TMDB episodes, cast who are performers in Stash, the matching group), `POST /group/preview`, `POST /group/apply`. Its CORS allows only its own dev origin, so **the browser cannot call it; MSB Toolkit's Python calls it** (a new proxy mode). Its Filmycast scraper reads performer profiles only: show-level Filmycast data is not there yet.

## Goals (added)
1. **Group Toolkit page** at `/grouptoolkit?group=<id>` (tab in the address, as Scene Toolkit does), opened by the Fix group button; the button no longer opens a modal.
2. Tabs: **Scenes** (unmapped scenes, as built), **Metadata** (the group's details and the show's episodes against TMDB through TheArmorer), **Performers** (the cast from that title, matched to Stash performers, to add to chosen scenes), **Studio** (as built).
3. **Episodes are scene addresses**: applying a scene to an episode adds the episode's TMDB address to its URLs, the episode date and details when empty, and puts it in the show group. No episode or season group is created, and none is touched.
4. A setting for TheArmorer's address (default `http://127.0.0.1:9876`) and a clear "TheArmorer is not running" state.

## Non-goals (added)
- Filmycast show metadata (needs a TheArmorer addition first), Kinorium. The Metadata tab says "TMDB" as its source for now.
- Creating groups from TMDB (TheArmorer's workbench does that; this page fixes existing groups).

## Approaches (for the TheArmorer link)
1. **Through TheArmorer's MovieDB REST, proxied by MSB's Python** (chosen by the user): little new code, one set of matching rules; needs TheArmorer running.
2. Self-contained TMDB and Filmycast reads in MSB (rejected: duplicates TheArmorer's matching and cast rules).

## Design notes
- Python mode `armorer` with `path` (allow-listed: `moviedb/tmdb/titles`, `moviedb/work/title`) and `params`; the host is the setting, loopback or LAN only, never a request value. The earlier direct TMDB mode `tmdb_episodes` stays for the Scenes tab (works without TheArmorer) and is the fallback.
- Metadata tab: the group's TMDB address picks the title (else search by group name, user picks); shows the group's fields against the title's (fill-only, tick to replace as in the userscript's `compareGroup`), and the episodes with how many scenes each has (scenes carrying that episode address).
- Performers tab: TheArmorer's `cast_in_stash` list with a tick per performer, applied to the ticked scenes (adds performers, never removes).
- Writes go through Stash's own GraphQL from the page (`sceneUpdate`, `groupUpdate`), each previewed and ticked first; TheArmorer is only read.

## Build order (proposed)
1. The page shell and button (replace the modal; keep Studio and Scenes as tabs).
2. Python `armorer` proxy mode + setting + status.
3. Scenes tab Apply (episode address, date, details, join group).
4. Metadata tab.
5. Performers tab.

---

# Revision 3 (2026-11-27): Groups Toolkit, library-wide, in Scenes Toolkit's manner

After trying Revision 2 the user asked for what Scenes Toolkit does for scenes: a page that shows **group** details first,
recommends what is missing, and finds the scenes that are not linked or lack performers. Supersedes Revision 2's page layout;
its data rules (episodes as scene addresses, fill-only, TheArmorer read-only through the Python proxy) stay.

- **Ways in**: "Groups Toolkit" on the Groups list toolbar (as Scenes Toolkit's button on Scenes); "Fix group" on one group.
- **The list** (`/grouptoolkit`): every group, read once from Stash, with what it lacks and chips with counts; tick groups to
  set their studio from their scenes or to Scan (unlinked scenes by name, episodes without a scene; read-only, kept in the browser).
- **One group** opens on **Overview** (details, recommendations with a button each, its scenes with what each lacks), then
  Scenes, Metadata, Performers, Studio as in Revision 2. Scenes also lists the group's own scenes with no episode.
- **Placeholder performers**: the user tags scenes with generic performers named with a suffix (`WebSeries-Actress`,
  `Indian-Actress`, `Korean-Actress`) to narrow them down later. A name ending in a suffix from the setting `genericSuffixes`
  (default `-Actress, -Actor`) is a placeholder: counted on the list, shown per scene, and taken off a scene that gets a real
  performer only when the user turns that switch on.
- **Look**: Scenes Toolkit's layout and styling re-written with fixed colours (its theme code is scoped to its own page).

Calls made by me: the cover is offered from TMDB when the group has Stash's default picture (saved without it if Stash cannot
fetch it); the list shows 100 groups at a time; no History tab (only the Scenes tab's "Undo the last apply"); cast who are not
in Stash are not created here.

---

# Revision 4 (2026-11-27): piles and a one-at-a-time review; any site is a link; titles; organized

After trying Revision 3 the user sent Scenes Toolkit's Find and review screens and four corrections.

1. **Links**: groups are made from TMDB, Kinorium or Filmycast (each has partial data), so a group is linked when it carries
   any of the three; "No TMDB link" became "No link" (none of them). Rows show which sites a group has.
2. **Titles**: "fix the title, it should be consistent". Read as: a group's scenes get one title from a pattern
   (`{group} S{s}E{e}`, editable, a switch, off until turned on); and the group's own name is offered when the match's differs.
3. **Organized**: "Mark scenes organized when saving", as in Scenes Toolkit's review bar (remembered; key O).
4. **Flow**: the list opens on piles with one action each (Review N); a group is reviewed on one screen (Your group / Match /
   What changes, Save Enter, Skip S, Back) and Save moves on. Metadata and Studio are folded into What changes; tabs are
   Review, Scenes, Cast.

Calls made by me: the match is taken by itself only from the group's TMDB link or from exactly one TMDB title of the same
name (marked "same name"); a different value is never ticked by itself; a scene title is replaced only with the switch on and
only for scenes whose episode is known (from the list, else from the file name); Kinorium and Filmycast pages are not read
(not possible through TheArmorer today), so a title TMDB lacks gets no date, synopsis, cover or cast here.

---

# Revision 5 (2026-11-27): Filmycast show pages, through TheArmorer

The user pointed at the userscript `Stash-FCKITMDB Interface` as the reader of all three sites and said TheArmorer should
serve TMDB and Filmycast (a Kinorium API is being arranged). TheArmorer's stash-box used Filmycast for performer profiles only,
so a show reader was added there (`GET /api/moviedb/filmycast/title?url=`, ported from the userscript, tested on its saved
pages, checked live read-only). Groups Toolkit reads a group's match from its TMDB link, else its Filmycast link, else by name on
TMDB; a group linked to both can switch source. The link row compares addresses per site (`linkKey`). Kinorium stays a
counted link with no reader: `matchSources` is where it would be added.
