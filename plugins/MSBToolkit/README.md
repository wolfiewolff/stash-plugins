# MSB Toolkit

Our own additions to **Performers Toolkit**, kept in a plugin of their own so Performers Toolkit can be replaced by a new
version without losing them. Nothing in Performers Toolkit is edited: this plugin uses its public extension point,
`window.PerformersToolkitCatalogSections` (each entry `{ tab, label, mount(el, pid, ctl) }` becomes a sub-tab beside
Scenes in a performer's Catalog tab).

| Sub-tab | For | Shows |
|---|---|---|
| **Leehee** | a performer with a Portfolio "Index" gallery in a `LeeheeExpress` folder | each set code: **collected** (the performer has an organized gallery of the studio "Leehee Express" titled with the code) or **not** (only its Index picture) |
| **Credits** | a performer with no stash-box link and a TMDB, Filmycast and/or IMDb id | movies and TV from TMDB, Filmycast and IMDb, merged by title and year; **in your library** when a group carries the TMDB, Filmycast or IMDb address |

IMDb's list is not read from IMDb: it is the titles sent to TheArmorer that have the person in their cast (press
*Credits To Armorer* on their IMDb page, or *To Armorer* on a title, to add to it).

The ids are the custom fields `tmdb_id` (the leading digits), `filmycast_id` (the slug) and `imdb_id` (`nm1234567`), else the performer's
`themoviedb.org/person/<id>` or `filmycast.com/<slug>` address. The TMDB key is the one in the TMDB-API scraper's
`TMDB-API.ini`; it stays on the server. Filmycast's profile page is read with plain HTTP. A sub-tab that a performer does
not need is left out once the page has read the performer (a quick read of their galleries).

## Groups Toolkit

A page in the manner of Scenes Toolkit, at `/grouptoolkit`. Two ways in: **Groups Toolkit** on the Groups list's toolbar, and
**Fix group** on a group's page (opens that group). Nothing is written until you press Save or a Set button.

### The list

Reads every group once from Stash. A **Sources** line says whether TheArmorer answers. Then:

- **What your groups need**: one pile per kind of gap, each with **Review N** (goes through those groups one at a time) and
  **Show them** (filters the list below): without a studio (**Set N…** gives every group whose scenes agree on one studio
  that studio, after a second press), without a link, missing a date, synopsis or cover, with a placeholder performer, with
  scenes that have no performers, with scenes that have no episode, with no scenes.
- **All groups**: chips with counts, **Find a group**, and each group with the sites it is linked to and what it lacks. Tick
  groups to **Set studio on N** or **Scan N** (scenes in no group that carry the group's name, and for a show on TMDB or a series sent from IMDb the
  episodes with no scene; it only reads, the results stay in this browser). **Review these** reviews what the list shows;
  **Fix** starts the review at that group.

A group is **linked** when it carries a TMDB, IMDb, Kinorium or Filmycast address: any one of them counts. A **placeholder
performer** is one whose name ends in `-Actress` or `-Actor` (`WebSeries-Actress`, `Indian-Actress`); change the suffixes in
the plugin setting **Placeholder performer suffixes**.

**Flags on a group card** (in the list and on the review): always the same five, in the same order: **Cover, Link, Date,
Studio, Synopsis**. A grey flag with a green ✓ is a detail the group has; a red flag with ✕ is one it lacks. The tags
under the flags say only what a flag cannot: which sites it is linked to, the studio its scenes agree on, and what its
scenes lack.

**Scenes are shown with their picture** (the Scenes tab and the review's *Its scenes*; a click opens the scene in Stash)
and with their studio as a tag. The tag is amber and reads `Studio ≠ group` when the group has another studio: two shows
can share a name.

**A group linked to both TMDB and IMDb.** The two sites can list a show differently (TMDB may have two "parts" where IMDb
has seven episodes). The Scenes tab reads the episode list the group's scenes already carry addresses of (a line says so
when that is not the Review's match), and the list's "episodes without a scene" count uses the same one. A scene that
carries an episode of the other site only is tagged `episode set on TMDB` (or IMDb) and gets no episode beforehand; pick
one in its list only if you want the second address too.

**Search IMDb.** On the review, *Search IMDb* beside the group's name opens IMDb's own title search for that name in a
new tab; the one beside the match's search box uses the text in the box (the group's name when it is empty). It is only
a link your browser opens: the toolkit asks IMDb nothing. The same *Search IMDb* button sits beside *Fix group* on a
group's own page in Stash. A group that already has an IMDb link shows none of the three: there is nothing left
to search for.

## The IMDb tab on a studio's page (`StudioCatalog.js`)

A studio's page gets an **IMDb** tab, beside Stash's own tabs, when TheArmorer holds IMDb titles for that studio. It lists
those shows and movies against your groups:

- **In your library**: a group carries the title's IMDb address.
- **Same name**: a group has exactly the title's name but no IMDb address; *Link it* opens that group in Groups Toolkit.
- **Not in library**: neither. *IMDb* opens the title, *Copy* copies its name and year.

**Recommended** (the first chip, shown first when it has anything) lists the titles whose name is in the title or the
file name, as whole words, of scenes of yours that are **in no group and still have a placeholder performer** (a name
ending in one of the plugin's *Placeholder performer suffixes*, like `Webseries-Actress`): this studio's scenes, and
scenes with no studio. A scene goes to the title with the longest name it carries. Each card lists those scenes (open
the list to check them: a short name such as *Panty* can be another show's words).

- A title with no group has **Create group**: it makes a group with the title's name, its IMDb address and this studio,
  and opens it in Groups Toolkit, whose Review fills the details and whose Scenes and Cast tabs add the scenes and the
  real cast, each on its own Save. This is the tab's only write, and only on that button; a group that carries the
  title's IMDb address by then is opened instead of making a second.
- A title that has a group has **Add scenes**: the group's Scenes tab in Groups Toolkit (it finds scenes by the group's
  own name and aliases).

The titles are the ones sent to TheArmorer from IMDb (the *List To Armorer* button on a company's title list, or a title
sent on its own) whose studio is the Stash studio's name or one of its aliases; an ending like *App*, *Network*,
*Digital* or *Original* does not count (`Atrangii Network` is `Atrangii`). A title IMDb files under another company name
appears once that name is an alias of the studio. Nothing reads IMDb: TheArmorer is asked through the plugin's server
side. Opening a studio's page costs one such read and one read of your groups; a studio with nothing gets no tab.
Studios Toolkit's own **Catalog** tab (a stash-box's scenes) is a different thing and is left as it is.

## The Sets tab on the Leehee Express studio's page (`StudioCatalog.js`)

The studio named **Leehee Express** gets a **Sets** tab: the collection the performer Catalog's *Leehee* sub-tab shows,
for the whole studio. It lists every set code in the performers' Portfolio "Index" galleries (in a `LeeheeExpress`
folder) and every organized gallery of the studio; a set is **collected** when an organized gallery of the studio is
titled with its code. A collected set opens its gallery, one not collected opens its Index picture. The list can be
narrowed to one performer (each with how many of theirs are missing). It reads Stash's own galleries only (three reads
when the page opens), writes nothing, and does not need TheArmorer or a stash-box.

### The review (one group at a time)

`/grouptoolkit?group=<id>&tab=review|scenes|performers`. The top shows the pile, "3 of 367" and a progress bar.

| Tab | Shows | Saves (only what is ticked) |
|---|---|---|
| **Review** | **Your group** (cover, details, its scenes with what each lacks) beside its **Match**: the title its TMDB link names, else its IMDb link, else its Filmycast link, else the one title that TMDB and the titles you sent from IMDb have under exactly its name ("same name": check it; when both have it, nothing is picked), else a list to pick from and a search box that asks both. A group linked to several sites has **Use Filmycast instead** / **Use TMDB instead** / **Use IMDb instead**: each site has part of the details. **What changes** lists each field as it is and after | studio (from its scenes; a choice when they tie), name, date, synopsis, aliases, the site's link, cover. An empty field is ticked; a value the group has is replaced only if you tick it |
| **Scenes** | the group's scenes and scenes in no group whose own title or file name has its name or an alias as whole words (or, with the switch, in another group); one found by an alias is listed unticked and tagged, each with its episode guessed from the file name (S05E04, 2x07, E07, Ep 12) | fill-only: joins the group, gets the episode's TMDB or IMDb address, the episode date if it has no full date, details if empty. **Give the scenes one title** renames them by the pattern (default `{group} S{s}E{e} - {part}`; also `{title}`), see below. **Undo the last save** puts it back |
| **Cast** | the match's cast that are performers in your Stash (TheArmorer matches by TMDB id, IMDb id or Filmycast id, else a name only one performer has); for an IMDb or Filmycast match also the cast who are not in your Stash, each a link to their profile | adds the ticked performers to the ticked scenes; with the switch on, takes the placeholder off scenes that get a real performer |

Keys on Review: **Enter** save what is ticked and move on, **S** or **→** skip, **←** back, **O** mark scenes organized
when saving, **Esc** back to the list. **Mark scenes organized when saving** (remembered in this browser) marks the group's
scenes organized on a Review save, and the saved scenes on the Scenes tab.

**Titles and clips.** `{part}` is what tells a clip from the whole thing. It is read from the scene's **title** first (what
you wrote), then from its file name:

- With an episode number: what follows the number in the title, else what follows it in the file name. `S01 E01 (2022)` has
  none (`Show S01E01`), a bare number is a clip (`E01-2` gives `Show S01E01 - Clip 2`), words are kept (`E02-scene2` gives
  `Show S01E02 - Scene 2`). A title of `E01-3` over a file `E01-3 sometext` gives `Clip 3`.
- With no episode number (a movie's scenes): what the title says besides the group's name (`My Movie (2020)-2` gives
  `My Movie - Clip 2`, `My Movie` alone stays `My Movie`). When the title says nothing more, the file name is read the same
  way, but only if it carries the group's name (or the scene has no title at all).

Years, resolutions, codecs, languages and anything in brackets are dropped, and an episode's own title is not a part. Each row
shows the file's length and a **part** tag, and warns when two scenes would get the same title.

**Episodes are scene addresses**: a scene is an episode when its URLs carry the episode's TMDB address
(`themoviedb.org/tv/<id>/season/<n>/episode/<n>`) or, for a series sent from IMDb, the episode's own IMDb address
(`imdb.com/title/tt…`, not the series'). A group linked to a TMDB show counts TMDB episode addresses only. No episode or season group is ever made or touched.

### Limits

- **TheArmorer** (`C:\Satheesh\Projects\TheArmorer`, default `http://127.0.0.1:9876`, plugin setting **TheArmorer's address**)
  must be running for the match and the cast, and **restarted once after an update that adds an endpoint** (the IMDb
  ones came with this version). The browser cannot call it (its CORS), so this plugin's Python does, read-only, for five
  allow-listed calls (`moviedb/tmdb/titles`, `moviedb/work/title`, `moviedb/filmycast/title`, `moviedb/imdb/title`,
  `moviedb/imdb/titles`), only on this machine or a
  private network, never following a redirect. The list, the studio row and the Scenes tab work without it.
- **IMDb**: TheArmorer cannot read or search IMDb (it answers scripts with a bot check). A show or movie gets there with
  one click: open its page on IMDb in your browser and press **To Armorer** (userscript
  `C:\Satheesh\Projects\stash\UserScripts\IMDb To Armorer.js`); a series is sent with its episodes. After that the group
  finds it by its IMDb link or by its name, like a TMDB title: cover, date, synopsis, episodes (a scene gets its episode's
  IMDb address) and cast. A group linked to an IMDb title that was never sent says so, with the link to open. "Scenes
  without an episode" is counted for an IMDb-linked group only once its series was sent (the address alone does not say
  it is a series).
- **Sites**: TMDB (titles, episodes, cast) and Filmycast (title and cast; it has no episodes, so scenes keep the episode
  their file name says) are read through TheArmorer. **Kinorium** addresses count as links but its pages are not read yet
  (it answers scripts with a browser check; an API is being arranged). A group with only a Kinorium link is matched by its
  name, on TMDB and among the titles sent from IMDb.
- Cast who are not performers in your Stash are never created here (an IMDb or Filmycast match lists them with a link; a TMDB match does not list them).
- Only the Scenes tab has an Undo. A Review save (group fields, organized) and a Cast save have none.
- The look copies Scenes Toolkit's with fixed colours; it does not follow the Stash theme.

Files: `GroupFixer.js` (the page, the two buttons, pure helpers), `test/groupfixer.test.js` (`node --test`), `test/test_msb.py`
(`python -I test/test_msb.py`). Design: `docs/2026-11-26-group-fixer-design.md`; plans: `docs/superpowers/plans/`.

Files: `MSBToolkit.yml` (the plugin), `MSBToolkit.js` (the sub-tabs), `MSBToolkit.py` (the
TMDB and Filmycast reads; modes `ping`, `tmdb`, `tmdb_episodes`, `armorer`, `armorer_ping`, `filmycast`).

`_pre-split/` holds Performers Toolkit 0.32.1's `.js` and `.py` as they were with our code inside them, before it moved
here. Delete it once you trust this plugin.

Adding another site (Kinorium): one more mode in the `.py` and one more entry in the source list of `mountCredits`.
