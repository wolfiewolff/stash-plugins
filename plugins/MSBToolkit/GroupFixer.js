/* MSB Toolkit: Groups Toolkit, a page in the manner of Scenes Toolkit (/grouptoolkit).
 *   The list (no group in the address): piles of what your groups lack, each with one action (Review N), then every group with
 *   chips to filter. A group is "linked" when it carries a TMDB, IMDb, Kinorium or Filmycast address.
 *   One group (?group=<id>&tab=review|scenes|performers), reviewed one at a time (Save Enter, Skip S, Back <-):
 *     Review   YOUR GROUP beside its MATCH (a TMDB, IMDb or Filmycast title, read through TheArmorer: by its link, else by its
 *              name; an IMDb title is one sent to TheArmorer from its IMDb page, TheArmorer does not read IMDb) and WHAT
 *              CHANGES (studio from its scenes; name, date, synopsis, aliases, link, cover from the match), a tick each.
 *     Scenes   its scenes and the ones in no group found by its name: episode (the episode's TMDB or IMDb address in the scene's URLs;
 *              no episode groups), one consistent title from a pattern, organized.
 *     Cast     the match's cast that are Stash performers, added to its scenes; placeholders ("WebSeries-Actress") taken off on request.
 * Ways in: "Groups Toolkit" on the Groups list, "Fix group" on a group's page. The pure parts are exported for Node tests.
 */
(function () {
  "use strict";

  // ── Pure parts ───────────────────────────────────────────────────────────
  // The studios of a list of scenes: [{ id, name, count }] by count then name, and how many scenes have none.
  function studioCounts(scenes) {
    const by = new Map();
    let none = 0;
    for (const s of scenes || []) {
      const st = s && s.studio;
      if (!st || !st.id) { none++; continue; }
      const e = by.get(String(st.id)) || { id: String(st.id), name: st.name || "", count: 0 };
      e.count++;
      by.set(e.id, e);
    }
    const studios = [...by.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return { studios, none };
  }
  // The most common studio; null when there is none or the first place is tied.
  function pickStudio(counts) {
    const s = (counts && counts.studios) || [];
    if (!s.length || (s.length > 1 && s[0].count === s[1].count)) return null;
    return { id: s[0].id, name: s[0].name };
  }
  // Whether choosing `chosenId` writes to the group: an empty studio is filled; a different one only with replace.
  function studioPlan(group, chosenId, replace) {
    const have = group && group.studio && group.studio.id != null ? String(group.studio.id) : "";
    const id = chosenId == null ? "" : String(chosenId);
    if (!id) return { set: false, reason: "No studio chosen." };
    if (have === id) return { set: false, reason: "The group already has this studio." };
    if (!have) return { set: true, reason: "The group has no studio." };
    return replace ? { set: true, reason: "Replaces the group's studio." } : { set: false, reason: "The group has another studio: tick Replace to change it." };
  }
  // The group id of a Stash address (/groups/12, /groups/12/scenes); "" elsewhere.
  function groupIdFrom(pathname) {
    const m = String(pathname || "").match(/\/groups\/(\d+)(?:\/|$)/);
    return m ? m[1] : "";
  }
  // The TMDB show id in a group's addresses ("" when none).
  function tmdbTvId(urls) {
    for (const u of urls || []) { const m = String(u).match(/themoviedb\.org\/tv\/(\d+)/i); if (m) return m[1]; }
    return "";
  }
  // The episode a file or scene name says: S05E04, S05 E04, 2x07, E07, Ep 12 (season null when it gives none). Resolutions,
  // years and codecs (1080p, 1920x1080, x264, 2024) are not episodes. null when nothing is found.
  function episodeGuess(text) {
    const t = String(text || "");
    let m = t.match(/(?:^|[^a-z0-9])s(\d{1,2})[ ._-]?e(\d{1,3})(?![0-9])/i) || t.match(/(?:^|[^a-z0-9])(\d{1,2})x(\d{2,3})(?![0-9a-z])/i);
    if (m) return { season: Number(m[1]), episode: Number(m[2]) };
    m = t.match(/(?:^|[^a-z0-9])e(?:p(?:isode)?)?[ ._-]?(\d{1,3})(?![0-9a-z])/i);
    return m ? { season: null, episode: Number(m[1]) } : null;
  }
  // What to search Stash scenes with: the group's name and each alias, punctuation out, once each.
  function searchTexts(group) {
    const clean = (x) => String(x || "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
    const raw = [(group && group.name) || "", ...String((group && group.aliases) || "").split(/[,;|]/)];
    const seen = new Set(), out = [];
    for (const r of raw) {
      const c = clean(r), k = c.toLowerCase();
      if (!c || c === "0" || seen.has(k)) continue;
      seen.add(k);
      out.push(c);
    }
    return out;
  }
  // Whether a scene's own title or file name carries the group's name, or one of its aliases, as whole words (case, punctuation
  // and spacing aside; an episode mark may follow at once: "BabujiS01-Ep01"). Stash's text search is looser than that: it finds
  // a word inside a longer one (the alias "Sasura" in "Sajan Chale Sasural") and text in a scene's details or folder, and those
  // are other shows' scenes. -> { by: "name" | "alias", text } (the name wins) or null.
  function nameMatch(scene, group) {
    const flat = (x) => String(x || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const hay = [scene && scene.title, ...((scene && scene.files) || []).map((f) => f && f.basename)].map(flat).filter(Boolean);
    const own = flat(group && group.name);
    for (const text of searchTexts(group)) {
      const n = flat(text);
      if (!n) continue;
      const re = new RegExp(`(?:^| )${n}(?= |$|s\\d|ep?\\d)`, "u");   // n is letters, digits and spaces only
      if (hay.some((h) => re.test(h))) return { by: n === own ? "name" : "alias", text };
    }
    return null;
  }
  // A TMDB episode address as a comparable key ("tv/123/s1e3"), slug and host spelling aside; "" for anything else.
  function tmdbEpKey(url) {
    const m = String(url || "").match(/themoviedb\.org\/tv\/(\d+)(?:-[^/]*)?\/season\/(\d+)\/episode\/(\d+)/i);
    return m ? `tv/${m[1]}/s${Number(m[2])}e${Number(m[3])}` : "";
  }
  // The id of an IMDb title address ("tt1234567"; any language prefix, www. or m.); "" for anything else. A show, a movie and an
  // episode all have such an address: nothing in it says which, or which season and episode.
  function imdbTitleId(url) {
    const m = String(url || "").match(/^https?:\/\/(?:www\.|m\.)?imdb\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(tt\d{7,10})(?:[/?#]|$)/i);
    return m ? m[1] : "";
  }
  // An episode's address as a comparable key: a TMDB episode ("tv/123/s1e3") or an IMDb title ("imdb:tt1234567"); "" otherwise.
  function epKey(url) {
    const t = tmdbEpKey(url);
    if (t) return t;
    const i = imdbTitleId(url);
    return i ? `imdb:${i}` : "";
  }
  // Whether a scene's addresses say which episode it is. A TMDB show counts TMDB episode addresses only, as it always did. A
  // series sent from IMDb (the group's own IMDb address; or showImdbId, when the group has no link yet and the match being
  // read is an IMDb series) counts an IMDb title address that is not the series' own: an episode's.
  function hasEpisode(sceneUrls, groupUrls, showImdbId) {
    const tmdb = !!tmdbTvId(groupUrls), own = imdbTitleId((groupUrls || []).find((u) => imdbTitleId(u))) || String(showImdbId || "");
    return (sceneUrls || []).some((u) => (tmdb && !!tmdbEpKey(u)) || (!!own && !!imdbTitleId(u) && imdbTitleId(u) !== own));
  }
  // The season and episode an episode address stands for: a TMDB address says it itself; an IMDb one is looked up in the
  // episode list ([{ season, episode, url }]). null when it is not an episode's address (or not one of the list's).
  function episodeOf(url, episodes) {
    const k = epKey(url), m = k.match(/^tv\/\d+\/s(\d+)e(\d+)$/);
    if (m) return { season: Number(m[1]), episode: Number(m[2]) };
    if (!k) return null;
    const e = (episodes || []).find((x) => epKey(x.url) === k);
    return e ? { season: e.season, episode: e.episode } : null;
  }
  // The episode of the list in use whose address a scene carries: { season, episode } or null. (A TMDB episode address is not
  // one of an IMDb list's, whatever its number, and the other way round: the two sites can number a show differently.)
  function listedEpisode(sceneUrls, episodes) {
    const keys = new Set((sceneUrls || []).map(epKey).filter(Boolean));
    const e = (episodes || []).find((x) => keys.has(epKey(x.url)));
    return e ? { season: e.season, episode: e.episode } : null;
  }
  // The site whose episode addresses more of a group's scenes carry: "tmdb" (an episode of the group's own TMDB show), "imdb"
  // (an IMDb title address that is not the group's own), or "" when neither has more.
  function episodeSite(groupUrls, scenes) {
    const tv = tmdbTvId(groupUrls), own = imdbTitleId((groupUrls || []).find((u) => imdbTitleId(u)));
    let t = 0, i = 0;
    for (const sc of scenes || []) {
      const urls = (sc && sc.urls) || [];
      if (tv && urls.some((u) => tmdbEpKey(u).startsWith(`tv/${tv}/`))) t++;
      if (own && urls.some((u) => imdbTitleId(u) && imdbTitleId(u) !== own)) i++;
    }
    return t > i ? "tmdb" : i > t ? "imdb" : "";
  }
  // IMDb's own title search for a name, as an address the browser opens ("" for no name). Nothing here asks IMDb anything.
  function imdbSearchUrl(text) {
    const q = String(text || "").trim();
    return q ? `https://www.imdb.com/find/?q=${encodeURIComponent(q)}&s=tt` : "";
  }
  // The one search result that has exactly this name (a row's own `exact`, or its name spelling aside); null when none or
  // several do: a match is never guessed between two titles. results: [{ site, kind, id, name, exact? }].
  function autoMatch(results, name) {
    const key = (x) => String(x || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    const exact = (results || []).filter((r) => r && (r.exact === true || (key(name) && key(r.name) === key(name))));
    return exact.length === 1 ? exact[0] : null;
  }
  // A search row as the value of its "Use this" button ("tmdb:tv:5", "imdb:tv:tt1234567"), and that value back to the source
  // it names. A value of two parts is an older TMDB one ("tv:5"). null for anything that is not a title.
  const pickValue = (r) => `${r.site || "tmdb"}:${r.kind}:${r.id}`;
  function pickSource(v) {
    const p = String(v || "").split(":");
    const [site, kind, id] = p.length === 2 ? ["tmdb", p[0], p[1]] : [p[0], p[1], p.slice(2).join(":")];
    if (site === "imdb") return /^tt\d{7,10}$/.test(id) ? { site: "imdb", id, url: `https://www.imdb.com/title/${id}/` } : null;
    return site === "tmdb" && /^(tv|movie)$/.test(kind) && /^\d+$/.test(id) ? { site: "tmdb", kind, id } : null;
  }
  // TheArmorer's own sentence when it answered "not found" (an IMDb title that was never sent to it); "" for any other failure.
  function notSent(message) {
    const m = String(message || "").match(/TheArmorer answered 404: (.+)$/);
    return m ? m[1].trim() : "";
  }
  const fullDate = (d) => /^\d{4}-\d\d-\d\d$/.test(String(d || ""));
  const pad2 = (n) => String(n).padStart(2, "0");
  // What putting a scene into a group as an episode changes, fill-only: the episode's address added to its URLs, its date when the
  // scene has no full date, its details when empty ("Show:S01:E03:Title", then the synopsis). join: the scene is not in the group yet.
  function scenePlan(scene, group, episode) {
    const fields = {};
    if (episode) {
      const urls = scene.urls || [], key = epKey(episode.url);
      if (!urls.some((u) => epKey(u) === key)) fields.urls = [...urls, episode.url];
      if (fullDate(episode.date) && !fullDate(scene.date)) fields.date = episode.date;
      if (!String(scene.details || "").trim()) {
        const head = `${group.name}:S${pad2(episode.season)}:E${pad2(episode.episode)}${episode.title ? `:${episode.title}` : ""}`;
        fields.details = [head, episode.overview].filter(Boolean).join("\n\n");
      }
    }
    const join = !(scene.groups || []).some((g) => String(g.group.id) === String(group.id));
    return { fields, join };
  }
  // The TMDB title a group's addresses name: { kind: "tv"|"movie", id } or null.
  function tmdbTitleOf(urls) {
    for (const u of urls || []) { const m = String(u).match(/themoviedb\.org\/(tv|movie)\/(\d+)/i); if (m) return { kind: m[1].toLowerCase(), id: m[2] }; }
    return null;
  }
  // One comparable key per title address: "tmdb:tv/123" (slug aside), "imdb:tt1234567", "fc:tv-show/some-title-2025", "ki:555"; "" for anything else.
  function linkKey(url) {
    const u = String(url || "");
    let m = u.match(/themoviedb\.org\/(tv|movie)\/(\d+)/i);
    if (m) return `tmdb:${m[1].toLowerCase()}/${m[2]}`;
    if (imdbTitleId(u)) return `imdb:${imdbTitleId(u)}`;
    m = u.match(/filmycast\.com\/shows\/([a-z0-9-]+)\/([a-z0-9][a-z0-9._-]*)/i);
    if (m) return `fc:${m[1].toLowerCase()}/${m[2].toLowerCase()}`;
    m = u.match(/kinorium\.com\/(\d+)/i);
    return m ? `ki:${m[1]}` : "";
  }
  // The sites a group's addresses can be read from, in the order they are tried: TMDB, then IMDb (a title sent to TheArmorer
  // from its IMDb page), then Filmycast. (Kinorium's pages are not read.)
  function matchSources(urls) {
    const out = [], t = tmdbTitleOf(urls), f = (urls || []).find((u) => linkKey(u).startsWith("fc:")), i = (urls || []).find((u) => imdbTitleId(u));
    if (t) out.push({ site: "tmdb", kind: t.kind, id: t.id });
    if (i) out.push({ site: "imdb", id: imdbTitleId(i), url: String(i) });
    if (f) out.push({ site: "filmycast", url: String(f) });
    return out;
  }
  // The group's fields against a TMDB title ({ name, aliases, date, synopsis, url }, as TheArmorer reads it). Only fields TMDB has:
  // state "fill" (the group's is empty), "differs" (both have, not equal), "same". urls: the title's address, "same" when a group
  // address has that TMDB id (slug aside).
  // An address for comparing, whatever site it is of: a site with ids by its id (linkKey), any other by host and path.
  function anyLinkKey(url) {
    const k = linkKey(url);
    if (k) return k;
    const m = String(url || "").trim().match(/^https?:\/\/(?:www\.)?([^/?#]+)([^?#]*)/i);
    return m ? `${m[1].toLowerCase()}${m[2].replace(/\/+$/, "").toLowerCase()}` : "";
  }
  // The matched title with what the other sites add (TheArmorer's combined title): its empty fields filled (never its name; a
  // whole day replaces a bare year), `from` = the site a filled field came from, `urls` = the title's address at every site.
  // `sources` (TheArmorer's list, each with `sure`): a site joined by its name alone, with no year to confirm it, is a guess.
  // What it adds is marked (`maybe` = those fields, `urlMaybe` = those addresses) and offered unticked.
  function withCombined(title, combo, sources) {
    if (!title || !combo) return title;
    const guess = new Set((sources || []).filter((x) => x.sure === false).map((x) => x.site));
    const out = { ...title, from: {}, urls: [], maybe: {}, urlMaybe: {} };
    for (const x of sources || []) if (x.sure === false && anyLinkKey(x.url)) out.urlMaybe[anyLinkKey(x.url)] = true;
    for (const f of ["date", "synopsis", "aliases", "image", "studio"]) {
      const mine = String(title[f] || "").trim(), theirs = String(combo[f] || "").trim();
      if (theirs && (!mine || (f === "date" && !fullDate(mine) && fullDate(theirs)))) {
        out[f] = theirs; out.from[f] = (combo.from || {})[f] || "";
        if (guess.has(out.from[f])) out.maybe[f] = true;
      }
    }
    const seen = new Set();
    for (const u of [title.url, ...(combo.urls || [])]) { const k = anyLinkKey(u); if (k && !seen.has(k)) { seen.add(k); out.urls.push(u); } }
    return out;
  }
  // What the other sites are asked (TheArmorer's combined lookup): by the matched title's own name, year and kind (the group's
  // may be older or wrong: its link said which title it is), with the links the group carries, the title's and the user's picks.
  function combinedAsk(group, title, extra) {
    return { name: String(title.name || group.name || ""), year: String(title.date || group.date || "").slice(0, 4), kind: String(title.kind || ""),
      urls: [...(group.urls || []), title.url, ...(extra || [])].filter((u, i, all) => u && all.findIndex((x) => (anyLinkKey(x) || x) === (anyLinkKey(u) || u)) === i).join("|") };
  }
  // The group's addresses after a save: its own, then every ticked one (a link row is "urls" or "url:<key>"); null with none ticked.
  function urlsAfter(urls, rows) {
    const add = (rows || []).filter((r) => r.field === "urls" || String(r.field).startsWith("url:")).map((r) => r.there);
    return add.length ? [...(urls || []), ...add.filter((u) => !(urls || []).includes(u))] : null;
  }
  function groupDiff(group, title) {
    const out = [], from = title.from || {}, maybe = title.maybe || {}, urlMaybe = title.urlMaybe || {};
    const nn = String(group.name || "").trim(), tn = String(title.name || "").trim();
    if (nn && tn && nn !== tn) out.push({ field: "name", now: nn, there: tn, state: "differs" });
    for (const field of ["date", "synopsis", "aliases"]) {
      const there = String(title[field] || "").trim(), now = String(group[field] || "").trim();
      if (!there || (field === "date" && !fullDate(there))) continue;
      out.push({ field, now, there, state: !now ? (maybe[field] ? "maybe" : "fill") : now === there ? "same" : "differs", src: from[field] || "" });
    }
    const k = linkKey(title.url);
    if (k) out.push({ field: "urls", now: (group.urls || []).join(", "), there: title.url, state: (group.urls || []).some((u) => linkKey(u) === k) ? "same" : "fill" });
    // the title's address at every other site that has it: each its own row, so each can be left out
    for (const u of (title.urls || []).slice(0, 12)) {
      const key = anyLinkKey(u);
      if (!key || key === anyLinkKey(title.url) || (group.urls || []).some((x) => anyLinkKey(x) === key)) continue;
      out.push({ field: `url:${key}`, now: "", there: u, state: urlMaybe[key] ? "maybe" : "fill" });
    }
    if (title.image && "front_image_path" in group && isDefaultCover(group.front_image_path)) out.push({ field: "front_image", now: "", there: title.image, state: maybe.image ? "maybe" : "fill", src: from.image || "" });
    return out;
  }
  // TheArmorer's episodes ({ season, episode, name, date, synopsis, url }) in the shape the Scenes tab uses.
  // (IMDb shows "Episode #1.2" for an episode without a title: that stand-in is no title)
  const normEpisodes = (list) => (list || []).map((e) => ({ season: e.season, episode: e.episode, title: /^\s*Episode #\d+\.\d+\s*$/i.test(e.name || e.title || "") ? "" : e.name || e.title || "", date: e.date || "", overview: e.synopsis || e.overview || "", url: e.url }));
  // Each episode with how many of the scenes carry its address.
  function episodeCounts(episodes, scenes) {
    const have = new Map();
    for (const sc of scenes || []) for (const k of new Set((sc.urls || []).map(epKey).filter(Boolean))) have.set(k, (have.get(k) || 0) + 1);
    return (episodes || []).map((e) => ({ season: e.season, episode: e.episode, title: e.title, scenes: have.get(epKey(e.url)) || 0 }));
  }
  // The performer list a scene would have after adding `ids`: its own performers first, then the new ones. `drop` (placeholder ids)
  // leave a scene only when it has or gets one of `ids` (a real performer). null when nothing changes.
  function performerPlan(scene, ids, drop) {
    const have = (scene.performers || []).map((p) => String(p.id)), want = (ids || []).map(String);
    let out = [...have];
    for (const k of want) if (!out.includes(k)) out.push(k);
    if (drop && drop.length && out.some((k) => want.includes(k))) { const d = drop.map(String); out = out.filter((k) => !d.includes(k) || want.includes(k)); }
    return out.length === have.length && out.every((k, i) => k === have[i]) ? null : { performer_ids: out };
  }
  // What undoing one scene of a run changes, from the scene as it is now: the episode address the run added is taken out (later
  // URLs stay); a date or details go back only while they are still what the run wrote.
  function undoPlan(live, w) {
    const out = {};
    if (w.addedUrl && (live.urls || []).includes(w.addedUrl)) out.urls = live.urls.filter((u) => u !== w.addedUrl);
    const was = w.was || {};
    if (w.wroteDate && live.date === w.wroteDate) out.date = was.date || null;
    if (w.wroteDetails && live.details === w.wroteDetails) out.details = was.details || null;
    if (w.wroteTitle && live.title === w.wroteTitle) out.title = was.title || "";
    if (w.wroteOrganized && live.organized === true) out.organized = false;
    return out;
  }
  // A placeholder performer: a name ending in one of the suffixes ("WebSeries-Actress", "Indian-Actress"), case aside.
  function isGenericName(name, suffixes) {
    const n = String(name || "").trim().toLowerCase();
    return (suffixes || []).some((x) => { const k = String(x || "").trim().toLowerCase(); return !!k && n.length > k.length && n.endsWith(k); });
  }
  // Stash's stand-in picture for a group with no cover (its address says default=true); no address counts too.
  const isDefaultCover = (path) => !path || /[?&]default=true(&|$)/.test(String(path));
  // Which of the sites a group's addresses name. A group is linked when it has any of them.
  function siteLinks(urls) {
    const has = (re) => (urls || []).some((u) => re.test(String(u)));
    return { tmdb: has(/themoviedb\.org\/(tv|movie)\/\d+/i), imdb: (urls || []).some((u) => !!imdbTitleId(u)), kinorium: has(/kinorium\.com\/\d+/i), filmycast: has(/filmycast\.com\/shows\//i) };
  }
  const NEED_KEYS = ["studio", "date", "synopsis", "link", "cover", "noperf", "generic", "noep", "noscenes"];
  // What a group lacks, from Stash alone. group: { studio, date, synopsis, urls, front_image_path, scenes: [{ studio, performers, urls }] }.
  // keys (in NEED_KEYS order); studioPick: the scenes' most common studio (null on a tie or none); counts of scenes with no
  // performers, with a placeholder performer, and (for a show) with no episode address. A show is a group with a TMDB show
  // address, or one whose IMDb id is in imdbSeries (a Set of the series sent to TheArmorer: an IMDb address alone does not say
  // whether it is a series). Which addresses say a scene's episode: see hasEpisode.
  function groupNeeds(g, suffixes, imdbSeries) {
    const scenes = g.scenes || [], c = studioCounts(scenes), pick = pickStudio(c);
    const noperf = scenes.filter((sc) => !(sc.performers || []).length).length;
    const generic = scenes.filter((sc) => (sc.performers || []).some((p) => isGenericName(p.name, suffixes))).length;
    const own = imdbTitleId((g.urls || []).find((u) => imdbTitleId(u)));
    const isShow = !!tmdbTvId(g.urls) || (!!own && !!imdbSeries && imdbSeries.has(own));
    const noep = isShow ? scenes.filter((sc) => !hasEpisode(sc.urls, g.urls)).length : 0;
    const is = { studio: !g.studio, date: !String(g.date || "").trim(), synopsis: !String(g.synopsis || "").trim(), link: !Object.values(siteLinks(g.urls)).some(Boolean), cover: isDefaultCover(g.front_image_path),
      noperf: noperf > 0, generic: generic > 0, noep: noep > 0, noscenes: !scenes.length };
    return { keys: NEED_KEYS.filter((k) => is[k]), studioPick: pick ? { id: pick.id, name: pick.name, count: c.studios[0].count, total: scenes.length } : null, noperf, generic, noep };
  }
  // How many groups have each need ({ all, needs (any), studio, date, ... }).
  function needCounts(rows) {
    const c = { all: (rows || []).length, needs: 0 };
    for (const k of NEED_KEYS) c[k] = 0;
    for (const r of rows || []) { if (r.needs.keys.length) c.needs++; for (const k of r.needs.keys) c[k]++; }
    return c;
  }
  // A group's five details as flags, always the same five in the same order (so a card is read by position, not by its words):
  // [{ key, label, ok }]; ok is false for one that groupNeeds found missing.
  const DETAIL_FLAGS = [["cover", "Cover"], ["link", "Link"], ["date", "Date"], ["studio", "Studio"], ["synopsis", "Synopsis"]];
  function detailFlags(needs) {
    const keys = (needs && needs.keys) || [];
    return DETAIL_FLAGS.map(([key, label]) => ({ key, label, ok: !keys.includes(key) }));
  }
  // What to do about a group's needs: [{ act: "studio:<id>" | "tab:<tab>", text, button }], one line per place to go.
  function recommend(n) {
    const out = [], has = (k) => n.keys.includes(k), pl = (x, w) => `${x} ${w}${x === 1 ? "" : "s"}`;
    if (has("studio")) out.push(n.studioPick
      ? { act: `studio:${n.studioPick.id}`, text: `No studio. ${n.studioPick.count} of its ${pl(n.studioPick.total, "scene")} ${n.studioPick.count === 1 ? "is" : "are"} from ${n.studioPick.name}.`, button: `Set studio to ${n.studioPick.name}` }
      : { act: "tab:review", text: "No studio, and its scenes do not agree on one.", button: "Choose a studio" });
    const md = [has("date") ? "date" : "", has("synopsis") ? "synopsis" : "", has("link") ? "a TMDB, IMDb, Kinorium or Filmycast link" : "", has("cover") ? "cover" : ""].filter(Boolean);
    if (md.length) out.push({ act: "tab:review", text: `Missing: ${md.join(", ")}.`, button: "Review" });
    if (has("noscenes")) out.push({ act: "tab:scenes", text: "No scene is in this group.", button: "Find scenes" });
    if (has("noep")) out.push({ act: "tab:scenes", text: `${pl(n.noep, "scene")} of the show ${n.noep === 1 ? "has" : "have"} no episode.`, button: "Assign episodes" });
    const pf = [n.noperf ? `${pl(n.noperf, "scene")} ${n.noperf === 1 ? "has" : "have"} no performers` : "", n.generic ? `${pl(n.generic, "scene")} ${n.generic === 1 ? "has" : "have"} a placeholder performer` : ""].filter(Boolean);
    if (pf.length) out.push({ act: "tab:performers", text: `${pf.join("; ")}.`, button: "Add the cast" });
    return out;
  }
  const EP_MARKS = [/(?:^|[^a-z0-9])s(\d{1,2})[ ._-]?e(\d{1,3})(?![0-9])/i, /(?:^|[^a-z0-9])(\d{1,2})x(\d{2,3})(?![0-9a-z])/i, /(?:^|[^a-z0-9])e(?:p(?:isode)?)?[ ._-]?(\d{1,3})(?![0-9a-z])/i];
  const NAME_JUNK = /[\[(][^\])]*[\])]|\b(?:2160|1080|720|480|360)p\b|\b(?:4k|web-?dl|webrip|hdrip|hdtv|bluray|brrip|dvdrip|x26[45]|h\.?26[45]|hevc|aac|10bit|uncut|unrated|esubs?|hindi|english|tamil|telugu|malayalam|kannada|bengali|dubbed|dual|audio|hd|fhd|uhd|hq|proper|repack)\b|\b(?:19|20)\d\d\b/gi;
  const markEnd = (t) => { for (const re of EP_MARKS) { const m = re.exec(t); if (m) return m.index + m[0].length; } return -1; };
  const noExt = (name) => String(name || "").replace(/\.[a-z0-9]{2,4}$/i, "");
  // What is left of a name once the episode number (or the group's name) is taken off, tidied: "" for nothing, "Clip 2" for a
  // bare number, the words otherwise. Years, resolutions, codecs, languages and anything in brackets are not a part.
  function tidyPart(rest) {
    const r = String(rest || "").replace(NAME_JUNK, " ").replace(/[._-]+/g, " ").replace(/([a-z])(\d)/gi, "$1 $2").replace(/\s+/g, " ").trim().replace(/^[\s:,–—]+|[\s:,–—]+$/g, "");
    if (!r) return "";
    if (/^\d{1,3}$/.test(r)) return `Clip ${Number(r)}`;
    return r.replace(/(^|\s)(\p{L})/gu, (m0, x, y) => x + y.toUpperCase()).slice(0, 60);
  }
  // What a file name says after its episode number: "" for a whole episode ("S01 E01 (2022)"), "Clip 2" for a bare number
  // ("E01-2"), the words for a description ("E02-scene2" -> "Scene 2"). "" when the name has no episode number.
  function episodePart(text) {
    const t = noExt(text), end = markEnd(t);
    return end < 0 ? "" : tidyPart(t.slice(end));
  }
  // A name without the group's name (or an alias) in it: { found, part }.
  function namePart(text, names) {
    let t = String(text || ""), found = false;
    for (const n of [...(names || [])].sort((x, y) => String(y).length - String(x).length)) {
      const words = String(n || "").match(/[\p{L}\p{N}]+/gu) || [];
      if (!words.length) continue;
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^\\p{L}\\p{N}]*")}(?![\\p{L}\\p{N}])`, "iu");
      if (re.test(t)) { t = t.replace(re, " "); found = true; break; }
    }
    return { found, part: tidyPart(t) };
  }
  // The part of a scene (what tells a clip from the whole thing), for its title. The scene's own title is read first: it is what
  // the user wrote. With an episode number in the title or the file name: what follows it in the title, else what follows it in
  // the file name. With none (a movie's scenes): what the title says besides the group's name; when the title says nothing more,
  // the same from the file name, but only if the file name carries the group's name (or there is no title at all).
  function scenePart(title, file, names) {
    const t = String(title || "").trim(), f = noExt(file);
    const te = markEnd(t), fe = markEnd(f);
    if (te >= 0 || fe >= 0) return (te >= 0 ? tidyPart(t.slice(te)) : "") || (fe >= 0 ? tidyPart(f.slice(fe)) : "");
    if (t) {
      const a = namePart(t, names);
      if (a.part) return a.part;
      const b = namePart(f, names);
      return b.found ? b.part : "";
    }
    return f ? namePart(f, names).part : "";
  }
  // A scene title from a pattern: {group}, {s} and {e} (two digits), {title} (the episode's), {part} (what the file name says
  // after the episode number: a clip). se: { season, episode, title?, part? } or null (no title). A season or an episode that
  // is not known drops "S{s}" / "E{e}" (a movie's scene is "{group} - {part}"); a missing {title} or {part} is dropped with the
  // separator before it.
  function titleFor(pattern, groupName, se) {
    let p = String(pattern || "").trim();
    if (!p || !se) return "";
    if (se.season == null) p = p.replace(/S?\{s\}/g, "");
    if (se.episode == null) p = p.replace(/E?\{e\}/g, "");
    if (!se.title) p = p.replace(/\s*[-:–|]?\s*\{title\}/g, "");
    if (!se.part) p = p.replace(/\s*[-:–|]?\s*\{part\}/g, "");
    return p.replace(/\{group\}/g, String(groupName || "")).replace(/\{s\}/g, pad2(se.season)).replace(/\{e\}/g, pad2(se.episode)).replace(/\{title\}/g, String(se.title || ""))
      .replace(/\{part\}/g, String(se.part || "")).replace(/\s+/g, " ").trim();
  }
  // Everything saving a scene changes: scenePlan's fill-only episode fields, plus (asked for in opts) one consistent title from
  // opts.pattern (the episode's numbers, else opts.se from the file name; opts.part marks a clip; replaced only when different)
  // and organized. A part that is only the episode's own title is no part.
  function sceneChanges(scene, group, episode, opts) {
    const o = opts || {}, plan = scenePlan(scene, group, episode);
    if (o.pattern) {
      const flat = (x) => String(x || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
      const part = episode && flat(o.part) === flat(episode.title) ? "" : o.part || "";
      const t = titleFor(o.pattern, group.name, episode ? { season: episode.season, episode: episode.episode, title: episode.title, part } : o.se ? { ...o.se, part } : null);
      if (t && t !== String(scene.title || "")) plan.fields.title = t;
    }
    if (o.organized && !scene.organized) plan.fields.organized = true;
    return plan;
  }
  // What a group's scenes say about its studio, as a row of WHAT CHANGES: state "fill" (no studio; the scenes' most common one is
  // the pick), "choose" (no studio; they tie), "differs" (it has another one). null when there is nothing to offer.
  function studioRow(group, scenes) {
    const c = studioCounts(scenes), pick = pickStudio(c), have = group && group.studio ? group.studio : null;
    if (!c.studios.length) return null;
    const row = (state) => ({ field: "studio", now: have ? have.name || "" : "", state, pick: pick ? pick.id : "", there: pick ? pick.name : "",
      note: pick ? `${c.studios[0].count} of ${(scenes || []).length} scenes` : "", options: c.studios });
    if (!have) return row(pick ? "fill" : "choose");
    return pick && String(have.id) !== pick.id ? row("differs") : null;
  }
  const PAGE_PATH = "/grouptoolkit", TAB_KEYS = ["review", "scenes", "performers"];
  // The page's address: the list of groups (no group), or one group and its tab.
  const pageUrl = (groupId, tab) => (groupId ? `${PAGE_PATH}?group=${encodeURIComponent(groupId)}&tab=${TAB_KEYS.includes(tab) ? tab : "review"}` : PAGE_PATH);
  // The group and tab named in the page's address: no (or a bad) group is the list, tab "groups"; a bad tab is review.
  function pageState(search) {
    const q = new URLSearchParams(String(search || ""));
    const g = q.get("group") || "", t = q.get("tab") || "";
    return /^\d+$/.test(g) ? { group: g, tab: TAB_KEYS.includes(t) ? t : "review" } : { group: "", tab: "groups" };
  }
  // The rows of the Scenes tab: candidates ({ scene, guess: {season, episode} | null, by?, text? }) against the episodes list.
  // A scene found by an alias (by: "alias") is never ticked beforehand: an alias is a looser sign than the group's name.
  function rowsFor(candidates, episodes) {
    const eps = [...(episodes || [])].sort((a, b) => a.season - b.season || a.episode - b.episode);
    const options = [{ value: "", label: "No episode: just add to the group" },
      ...eps.map((e) => ({ value: `${e.season}:${e.episode}`, label: `S${String(e.season).padStart(2, "0")}E${String(e.episode).padStart(2, "0")}${e.title ? ` ${e.title}` : ""}` }))];
    return (candidates || []).map((c) => {
      let sn = c.guess ? c.guess.season : null;
      if (c.guess && sn == null) { const seasons = new Set(eps.map((e) => e.season)); if (seasons.size === 1) sn = [...seasons][0]; }
      const g = c.guess && sn != null ? `${sn}:${c.guess.episode}` : "";
      const known = !!g && options.some((o) => o.value === g);
      const s = c.scene || {};
      return { id: String(s.id), title: s.title || "", file: ((s.files || [])[0] || {}).basename || "", studio: (s.studio && s.studio.name) || "",
        guess: known ? g : "", options, checked: known && c.by !== "alias", by: c.by || "", text: c.text || "" };
    });
  }

  if (typeof window === "undefined") {
    if (typeof module !== "undefined") module.exports = { withCombined, combinedAsk, anyLinkKey, urlsAfter, groupDiff, studioCounts, pickStudio, studioPlan, groupIdFrom, rowsFor, tmdbTvId, episodeGuess, searchTexts, pageUrl, pageState, scenePlan, tmdbEpKey, imdbTitleId, epKey, hasEpisode, episodeOf, listedEpisode, episodeSite, imdbSearchUrl, autoMatch, pickValue, pickSource, notSent, nameMatch, groupDiff, episodeCounts, tmdbTitleOf, normEpisodes, performerPlan, undoPlan, isGenericName, isDefaultCover, groupNeeds, detailFlags, needCounts, recommend, siteLinks, titleFor, sceneChanges, studioRow, linkKey, matchSources, episodePart, scenePart };
    return;
  }
  if (window.__MSBGroupFixer) return;
  window.__MSBGroupFixer = true;

  // ── Stash ────────────────────────────────────────────────────────────────
  const base = () => (document.querySelector("base") && document.querySelector("base").getAttribute("href")) || "/";
  const root = () => base().replace(/\/$/, "");
  async function gql(query, variables) {
    const r = await fetch(`${base()}graphql`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables: variables || {} }) });
    const d = await r.json();
    if (d.errors && d.errors.length) throw new Error(d.errors[0].message || "Stash error");
    return d.data;
  }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
  // a link inside Stash without a page load
  function go(href) {
    try { history.pushState({}, "", root() + href); window.dispatchEvent(new PopStateEvent("popstate")); } catch (_) { location.href = root() + href; }
  }
  function ago(at) {
    const m = Math.round((Date.now() - at) / 60000);
    return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  }
  const readStore = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (_) { return null; } };
  const saveStore = (k, v) => { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (_) {} };

  const GROUP_F = `id name aliases urls date synopsis front_image_path studio { id name }`;
  const SCENE_F = `id title date details urls organized paths { screenshot } studio { id name } groups { scene_index group { id } } files { basename duration } performers { id name }`;
  const GROUP_Q = `query ($id: ID!) { findGroup(id: $id) { ${GROUP_F} } }`;
  const SCENES_Q = `query ($f: SceneFilterType) { findScenes(scene_filter: $f, filter: { per_page: -1 }) { scenes { ${SCENE_F} } } }`;
  const LIST_Q = `{ findGroups(filter: { per_page: -1, sort: "name" }) { groups { ${GROUP_F} scenes { id urls organized studio { id name } performers { id name } } } } }`;
  const GROUP_UPD_M = `mutation ($i: GroupUpdateInput!) { groupUpdate(input: $i) { ${GROUP_F} } }`;
  const SCENE_UPD_M = `mutation ($i: SceneUpdateInput!) { sceneUpdate(input: $i) { id } }`;
  const SCENE_BULK_M = `mutation ($i: BulkSceneUpdateInput!) { bulkSceneUpdate(input: $i) { id } }`;
  const SCENE_ONE_Q = `query ($id: ID!) { findScene(id: $id) { id title urls date details organized groups { group { id } } } }`;
  async function readGroup(id) {
    const g = await gql(GROUP_Q, { id });
    if (!g || !g.findGroup) throw new Error("this group is not in your Stash");
    const s = await gql(SCENES_Q, { f: { groups: { value: [String(id)], modifier: "INCLUDES" } } });
    return { group: g.findGroup, scenes: (s && s.findScenes && s.findScenes.scenes) || [] };
  }
  async function applyGroup(input) {
    const d = await gql(GROUP_UPD_M, { i: input });
    if (!d || !d.groupUpdate) throw new Error("Stash did not update the group");
    return d.groupUpdate;
  }
  const applyStudio = (groupId, studioId) => applyGroup({ id: String(groupId), studio_id: String(studioId) });
  // Adds (and, when asked, takes off) performers on scenes ([{ id, performer_ids }]); each scene alone, failures listed.
  async function applyPerformers(picks) {
    let done = 0; const failed = [];
    for (const x of picks) {
      try { await gql(SCENE_UPD_M, { i: { id: String(x.id), performer_ids: x.performer_ids } }); done++; }
      catch (e) { failed.push({ id: String(x.id), error: e.message || String(e) }); }
    }
    return { done, failed };
  }
  const joinGroup = (sceneId, groupId, mode) => gql(SCENE_BULK_M, { i: { ids: [String(sceneId)], group_ids: { ids: [String(groupId)], mode } } });
  const UNDO_KEY = "msb-groupfix-undo";
  const readUndo = () => readStore(UNDO_KEY), saveUndo = (u) => saveStore(UNDO_KEY, u);
  // Applies the picks ([{ scene, episode|null, opts }]) one scene at a time. Each scene is read again just before, so a field
  // changed in Stash since the search is kept; what each scene gets is recorded before it is written so the run (and a half-done
  // scene) can be undone. Records of earlier runs on the same group are kept.
  async function applyScenes(group, picks) {
    const prev = readUndo(), kept = prev && String(prev.group) === String(group.id) ? prev.scenes : [];
    const recs = [], failed = [];
    let done = 0;
    for (const { scene, episode, opts } of picks) {
      try {
        const d = await gql(SCENE_ONE_Q, { id: String(scene.id) });
        const live = (d && d.findScene) || scene;
        const plan = sceneChanges(live, group, episode, opts);
        if (!plan.join && !Object.keys(plan.fields).length) continue;
        const f = plan.fields;
        const rec = { id: String(scene.id), addedUrl: f.urls ? episode.url : "", wroteDate: f.date || "", wroteDetails: f.details || "", wroteTitle: f.title || "", wroteOrganized: !!f.organized,
          was: { date: live.date || "", details: live.details || "", title: live.title || "" }, joined: plan.join };
        recs.push(rec);
        saveUndo({ group: String(group.id), at: Date.now(), scenes: [...kept, ...recs] });
        if (Object.keys(f).length) await gql(SCENE_UPD_M, { i: { id: String(scene.id), ...f } });
        if (plan.join) await joinGroup(scene.id, group.id, "ADD");
        done++;
      } catch (e) { failed.push({ id: String(scene.id), error: e.message || String(e) }); }
    }
    return { done, failed };
  }
  // Puts the last run back, from each scene as it is now: its episode address is taken out; a date, details, title or organized
  // the run wrote go back only while unchanged; a scene the run joined leaves the group.
  async function undoScenes() {
    const u = readUndo();
    if (!u) return { done: 0, failed: [] };
    const failed = []; let done = 0;
    for (const w of u.scenes) {
      try {
        const d = await gql(SCENE_ONE_Q, { id: w.id });
        const live = d && d.findScene;
        if (live) {
          const back = undoPlan(live, w);
          if (Object.keys(back).length) await gql(SCENE_UPD_M, { i: { id: w.id, ...back } });
          if (w.joined && (live.groups || []).some((g) => String(g.group.id) === String(u.group))) await joinGroup(w.id, u.group, "REMOVE");
        }
        done++;
      } catch (e) { failed.push({ id: w.id, error: e.message || String(e) }); }
    }
    saveUndo(failed.length ? { ...u, scenes: u.scenes.filter((w) => failed.some((f) => f.id === w.id)) } : null);
    return { done, failed };
  }

  // ── Lookups (replaceable through window.MSBGroupLookups) ─────────────────
  async function op(mode, args) {
    const d = await gql(`mutation ($a: Map) { runPluginOperation(plugin_id: "MSBToolkit", args: $a) }`, { a: { mode, ...(args || {}) } });
    const o = d && d.runPluginOperation;
    if (o && o.error) throw new Error(o.error);
    return o && o.output !== undefined ? o.output : o;
  }
  const armorer = (path, params) => op("armorer", { path, params });
  const armorerHint = (m) => `${m}. Is TheArmorer running? Its address is the plugin setting "TheArmorer's address".`;
  // a failed read of a title: TheArmorer's own sentence when the title was never sent to it, else the "is it running?" hint
  const armorerSays = (m) => notSent(m) || armorerHint(m);
  const SITE_NAME = { tmdb: "TMDB", imdb: "IMDb", filmycast: "Filmycast" };
  // A title from the site that has it: { title, episodes, cast (the ones who are Stash performers), all (the whole cast, IMDb and
  // Filmycast only) }. An IMDb title is one sent to TheArmorer from its IMDb page (the userscript): TheArmorer does not read IMDb.
  // Every site's part of the title (TheArmorer's combined lookup: each field from the first site that has it, and the title's
  // address at every site). null when TheArmorer is older or cannot answer: the review then works from the matched title alone.
  async function loadCombined(group, title, extra) {
    try {
      const r = await armorer("moviedb/combined/title", combinedAsk(group, title, extra));
      return r && r.title ? r : null;
    } catch (e) { return null; }
  }
  async function loadTitle(src) {
    const r = src.site === "filmycast" ? await armorer("moviedb/filmycast/title", { url: src.url })
      : src.site === "imdb" ? await armorer("moviedb/imdb/title", { url: src.url || src.id })
      : await armorer("moviedb/work/title", { kind: src.kind, tmdb_id: src.id });
    return { title: { ...r.title, site: src.site }, episodes: normEpisodes(r.episodes), cast: r.cast_in_stash || [], all: r.cast || null };
  }
  // The titles for a search text: the ones sent from IMDb that hold its words, then TMDB's. IMDb finding nothing, or an older
  // TheArmorer that does not know the question, is no IMDb rows: never a failed search.
  async function searchTitles(q) {
    const [t, i] = await Promise.all([armorer("moviedb/tmdb/titles", { q }), armorer("moviedb/imdb/titles", { q }).catch(() => [])]);
    return [...(Array.isArray(i) ? i : []).map((r) => ({ ...r, site: "imdb" })), ...(t || []).map((r) => ({ ...r, site: "tmdb" }))];
  }
  // The ids of the series sent from IMDb (an IMDb address alone does not say whether it is a series); empty when TheArmorer is
  // off or does not know the question.
  async function savedSeries() {
    const rows = await armorer("moviedb/imdb/titles", { q: "" }).catch(() => []);
    return new Set((Array.isArray(rows) ? rows : []).filter((r) => r.kind === "tv").map((r) => String(r.id)));
  }
  const imdbOf = (urls) => matchSources(urls || []).find((x) => x.site === "imdb") || null;
  const CAND_Q = `query ($f: FindFilterType) { findScenes(filter: $f) { count scenes { ${SCENE_F} } } }`;
  // The show's episodes: from TMDB when the group carries its address, else those of the title sent from IMDb when it carries
  // that address; [] otherwise (also for an IMDb title that was never sent). prefer "imdb": IMDb's list first, for a group
  // linked to both whose scenes carry IMDb episodes (TMDB's when IMDb has none).
  async function episodes(group, prefer) {
    const tv = tmdbTvId(group && group.urls), imdb = imdbOf(group && group.urls);
    const sent = async () => { try { return normEpisodes((await armorer("moviedb/imdb/title", { url: imdb.url })).episodes); } catch (e) { if (notSent(e.message || String(e))) return []; throw e; } };
    if (prefer === "imdb" && imdb) { const eps = await sent(); if (eps.length || !tv) return eps; }
    if (tv) {
      const r = await op("tmdb_episodes", { tv });
      return (r && r.episodes) || [];
    }
    return imdb ? sent() : [];
  }
  // the episode a scene's own title says, else its file name
  const guessOf = (sc) => episodeGuess(sc.title) || episodeGuess(((sc.files || [])[0] || {}).basename);
  // Scenes whose own title or file name carries the group's name or an alias (see nameMatch; Stash's search only narrows the
  // field) and that are in no group (or, with opts.other, not in this group), each with the episode its file or title says and
  // what it was found by.
  async function candidates(group, opts) {
    const by = new Map();
    for (const q of searchTexts(group).slice(0, 6)) {
      for (let page = 1; page <= 20; page++) {
        const d = await gql(CAND_Q, { f: { q, page, per_page: 100, sort: "title" } });
        const r = d && d.findScenes;
        if (!r) break;
        for (const sc of r.scenes) by.set(String(sc.id), sc);
        if (page * 100 >= r.count || !r.scenes.length) break;
      }
    }
    const gid = String(group.id);
    return [...by.values()]
      .filter((sc) => (opts && opts.other ? !(sc.groups || []).some((g) => String(g.group.id) === gid) : !(sc.groups || []).length))
      .map((sc) => ({ scene: sc, guess: guessOf(sc), ...(nameMatch(sc, group) || { by: "" }) }))
      .filter((c) => c.by);
  }
  window.MSBGroupLookups = window.MSBGroupLookups || { episodes, candidates };

  // ── Style (the look of Scenes Toolkit: a dark rounded panel, pill tabs, cards, piles, a review screen) ──
  const IC = {
    groups: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
    review: '<path d="M8 5l11 7-11 7z"/>',
    scenes: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
    performers: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    studio: '<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',
    ext: '<path d="M14 5h5v5M19 5l-8 8M11 7H6v11h11v-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  };
  const ic = (k) => `<svg class="gt-ic" viewBox="0 0 24 24" aria-hidden="true">${IC[k] || ""}</svg>`;
  const kbd = (k) => `<kbd class="gt-kbd">${k}</kbd>`;
  function addCss() {
    if (document.getElementById("msb-gt-css")) return;
    const st = document.createElement("style");
    st.id = "msb-gt-css";
    st.textContent = `
.gt, .gt-entry { --bg:#100F0F; --bg2:#1C1B1A; --ui:#282726; --ui2:#343331; --ui3:#403E3C; --tx3:#575653; --tx2:#878580; --tx:#CECDC3; --hi:#FFFCF0;
  --re:#D14D41; --or:#DA702C; --ye:#D0A215; --gr:#879A39; --cy:#3AA99F; --bl:#4385BE; --pu:#8B7EC8; --ma:#CE5D97; --acc:var(--bl); }
.gt { max-width:1440px; margin:24px auto 48px; padding:18px 20px; color:var(--tx); font-size:14px; text-align:left; background:var(--bg); border-radius:16px;
  border:1px solid #000; border-top-color:var(--ui2); box-shadow:0 20px 50px -20px rgba(0,0,0,.7); }
.gt * { box-sizing:border-box; } .gt button, .gt select, .gt input { font:inherit; }
.gt a { color:#5E9FD6; text-decoration:none; } .gt a:hover { text-decoration:underline; }
.gt-ic { width:16px; height:16px; fill:none; stroke:currentColor; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:round; flex:none; }
.gt-head { display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:12px; }
.gt-title { font-size:22px; font-weight:700; color:var(--hi); display:flex; align-items:center; gap:8px; } .gt-title .gt-ic { width:20px; height:20px; color:var(--acc); }
.gt-read { color:var(--tx2); font-size:12px; display:inline-flex; align-items:center; gap:8px; }
.gt-tabs { display:flex; gap:4px; flex-wrap:wrap; margin-left:auto; padding:4px; border-radius:11px; background:var(--bg2); border:1px solid #000; border-bottom-color:var(--ui2); box-shadow:inset 0 2px 4px rgba(0,0,0,.5); }
.gt-tab { display:inline-flex; align-items:center; gap:7px; background:none; border:1px solid transparent; color:var(--tx); border-radius:8px; padding:6px 13px; cursor:pointer; }
.gt-tab .gt-ic { color:var(--tc); opacity:.75; } .gt-tab:hover { color:var(--hi); }
.gt-tab.on { color:var(--hi); background:color-mix(in srgb, var(--tc) 24%, var(--ui)); border-color:color-mix(in srgb, var(--tc) 55%, transparent); box-shadow:inset 0 1px 0 rgba(255,255,255,.08), 0 2px 6px rgba(0,0,0,.4); }
.gt-tab.on .gt-ic { opacity:1; }
.gt-src { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:0 0 12px; color:var(--tx); }
.gt-s { font-size:12.5px; padding:2px 9px; border-radius:7px; background:var(--bg2); border:1px solid color-mix(in srgb, var(--gr) 45%, transparent); color:#A0AF54; }
.gt-s.off { border-color:var(--ui3); color:var(--tx3); text-decoration:line-through; } .gt-s.wait { border-color:var(--ui3); color:var(--tx2); }
.gt-card { background:linear-gradient(180deg, var(--ui2) 0, var(--ui) 64px); border:1px solid #000; border-top-color:var(--ui3); border-radius:12px; padding:14px 16px; margin-bottom:10px;
  box-shadow:0 12px 24px -10px rgba(0,0,0,.65); }
.gt-flow { border-top-color:color-mix(in srgb, var(--bl) 55%, var(--ui3)); }
.gt-card h4 { margin:0 0 6px; font-size:18px; font-weight:700; color:var(--hi); display:flex; align-items:baseline; gap:10px; flex-wrap:wrap; } .gt-card h4 small { font-size:12px; font-weight:400; color:var(--tx2); }
.gt-intro { color:var(--tx); margin:0 0 10px; } .gt-note { color:var(--tx2); font-size:12.5px; margin:6px 0; }
.gt-err { color:#E8705F; } .gt-ok { color:#A0AF54; }
.gt-sect { font-size:12px; letter-spacing:.06em; text-transform:uppercase; color:var(--tx2); margin:14px 0 6px; } .gt-sect:first-child { margin-top:0; }
.gt-btn { display:inline-flex; align-items:center; gap:7px; padding:7px 14px; border-radius:9px; border:1px solid #000; border-top-color:var(--ui3); background:var(--ui2); color:var(--hi); cursor:pointer;
  box-shadow:0 2px 5px rgba(0,0,0,.4); white-space:nowrap; }
.gt-btn:hover:not(:disabled) { background:var(--ui3); } .gt-btn:disabled { opacity:.45; cursor:default; }
.gt-btn.gt-pri { background:linear-gradient(180deg, #4E93CE, #3A76AB); border-color:#2A5A85; border-top-color:#79B2E0; font-weight:600; }
.gt-btn.gt-pri:hover:not(:disabled) { background:linear-gradient(180deg, #5CA0DA, #4385BE); }
.gt-btn.gt-armed { background:linear-gradient(180deg, #D98A3D, #BC6A22); border-color:#8A4B14; }
.gt-btn.gt-sm { padding:4px 10px; font-size:12.5px; } .gt-btn.gt-lg { padding:10px 18px; font-size:16px; }
.gt-linkb { background:none; border:0; color:#5E9FD6; cursor:pointer; padding:4px 6px; font-size:15px; } .gt-linkb:hover { text-decoration:underline; }
.gt-kbd { font:11px/1 ui-monospace,Consolas,monospace; padding:3px 6px; border-radius:5px; background:rgba(0,0,0,.35); border:1px solid rgba(255,255,255,.14); color:var(--tx); }
.gt-bar { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin:8px 0; } .gt-grow { flex:1; }
.gt-piles { display:flex; flex-direction:column; gap:6px; margin:6px 0; }
.gt-pile { display:flex; align-items:center; gap:14px; padding:12px 14px; border-radius:10px; background:var(--bg2); border:1px solid #000; border-bottom-color:var(--ui2); }
.gt-pile .gt-main b { font-size:16px; color:#E0BE4A; display:block; } .gt-pile .gt-main b.gt-c-gr { color:#A0AF54; } .gt-pile .gt-main b.gt-c-pl { color:var(--hi); font-size:14px; }
.gt-pile .gt-main span { color:var(--tx2); font-size:13px; }
.gt-bgline { display:flex; gap:8px; align-items:flex-start; color:var(--tx2); font-size:12.5px; margin-top:10px; padding-top:8px; border-top:1px solid var(--ui2); } .gt-bgline .gt-ic { width:13px; height:13px; margin-top:2px; }
.gt-chips { display:flex; gap:6px; flex-wrap:wrap; margin:6px 0 4px; }
.gt-chip { display:inline-flex; align-items:center; gap:8px; padding:6px 12px; border-radius:9px; background:var(--bg2); border:1px solid #000; border-bottom-color:var(--ui2); color:var(--tx); cursor:pointer; }
.gt-chip b { color:var(--hi); } .gt-chip:hover { color:var(--hi); }
.gt-chip.on { background:color-mix(in srgb, var(--bl) 26%, var(--ui)); border-color:color-mix(in srgb, var(--bl) 55%, transparent); color:var(--hi); }
.gt-chip.gt-zero { opacity:.5; }
.gt-input { background:var(--bg2); border:1px solid #000; border-bottom-color:var(--ui2); border-radius:9px; color:var(--hi); padding:7px 12px; min-width:260px; box-shadow:inset 0 2px 4px rgba(0,0,0,.5); }
.gt-input::placeholder { color:var(--tx3); } .gt select { background:var(--bg2); border:1px solid #000; border-radius:8px; color:var(--tx); padding:5px 8px; max-width:340px; }
.gt-list { background:var(--bg2); border:1px solid #000; border-radius:10px; overflow:hidden; } .gt-list.gt-scroll { max-height:420px; overflow:auto; }
.gt-row { display:flex; align-items:center; gap:12px; padding:9px 12px; border-bottom:1px solid var(--ui); }
.gt-row:last-child { border-bottom:0; } .gt-row:hover { background:rgba(255,255,255,.02); }
.gt-row input[type=checkbox], .gt-wc input[type=checkbox] { width:18px; height:18px; accent-color:var(--bl); flex:none; }
.gt-main { flex:1; min-width:0; } .gt-name { color:var(--or); font-size:15px; cursor:pointer; } .gt a.gt-name { color:var(--or); } .gt-name.gt-plain { color:var(--hi); cursor:default; }
.gt-sub { color:var(--tx2); font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.gt-tags { display:flex; gap:5px; flex-wrap:wrap; margin-top:4px; }
.gt-tag { font-size:12px; padding:1px 8px; border-radius:7px; background:var(--ui); border:1px solid var(--ui3); color:var(--tx); white-space:nowrap; }
.gt-tag.gt-warn { border-color:color-mix(in srgb, var(--ye) 55%, transparent); color:#E0BE4A; } .gt-tag.gt-good { border-color:color-mix(in srgb, var(--gr) 60%, transparent); color:#A0AF54; }
.gt-tag.gt-info { border-color:color-mix(in srgb, var(--cy) 55%, transparent); color:#5ABDAC; } .gt-tag.gt-bad { border-color:color-mix(in srgb, var(--re) 55%, transparent); color:#E8705F; }
.gt-tag.gt-site { border-color:color-mix(in srgb, var(--bl) 55%, transparent); color:#7DB4E0; } .gt-tag.gt-wrap { white-space:normal; }
.gt-cov { width:38px; height:54px; object-fit:cover; border-radius:5px; background:var(--ui); flex:none; }
.gt-shot { display:block; width:144px; height:81px; object-fit:cover; border-radius:6px; background:var(--ui); flex:none; } .gt-shot.gt-mini { width:96px; height:54px; }
.gt-flags { display:flex; gap:4px; flex-wrap:wrap; margin-top:5px; }
.gt-flag { display:inline-flex; align-items:center; gap:4px; font-size:12px; padding:1px 7px 1px 5px; border-radius:7px; border:1px solid var(--ui3); background:var(--ui); white-space:nowrap; }
.gt-flag b { font-weight:700; font-size:13px; line-height:1; }
.gt-flag.gt-y { color:var(--tx2); } .gt-flag.gt-y b { color:#A0AF54; }
.gt-flag.gt-n { color:#F0A89C; border-color:color-mix(in srgb, var(--re) 60%, transparent); background:color-mix(in srgb, var(--re) 14%, var(--ui)); } .gt-flag.gt-n b { color:#E8705F; }
.gt-sw { display:inline-flex; align-items:center; gap:10px; padding:7px 12px; border-radius:9px; background:var(--bg2); border:1px solid #000; border-bottom-color:var(--ui2); cursor:pointer; color:var(--hi); }
.gt-sw input { appearance:none; width:32px; height:18px; border-radius:9px; background:var(--ui3); position:relative; cursor:pointer; margin:0; flex:none; }
.gt-sw input::after { content:""; position:absolute; top:2px; left:2px; width:14px; height:14px; border-radius:50%; background:var(--tx2); transition:left .12s; }
.gt-sw input:checked { background:var(--bl); } .gt-sw input:checked::after { left:16px; background:#fff; }
/* the review screen */
.gt-rvtop { display:flex; align-items:center; gap:16px; flex-wrap:wrap; padding-bottom:14px; margin-bottom:14px; border-bottom:1px solid var(--ui2); }
.gt-rvt b { display:block; font-size:18px; color:var(--hi); } .gt-rvt span { color:var(--or); font-size:13px; }
.gt-prog { flex:1; min-width:80px; height:5px; border-radius:3px; background:var(--bg2); overflow:hidden; } .gt-prog i { display:block; height:100%; background:var(--bl); }
.gt-rv { display:grid; grid-template-columns:minmax(0,5fr) minmax(0,7fr); gap:24px; align-items:start; }
.gt-gcard { display:flex; gap:16px; } .gt-gcard .gt-cov { width:150px; height:220px; border-radius:10px; }
.gt-gname { font-size:20px; font-weight:700; color:var(--hi); display:flex; gap:10px; align-items:baseline; flex-wrap:wrap; } .gt-gname a { font-size:13px; font-weight:400; display:inline-flex; gap:4px; align-items:center; }
.gt-kv { display:grid; grid-template-columns:80px 1fr; gap:4px 12px; margin:8px 0 0; } .gt-kv dt { color:var(--tx2); font-weight:400; margin:0; } .gt-kv dd { margin:0; color:var(--hi); min-width:0; overflow-wrap:anywhere; }
.gt-kv dd.gt-miss { color:#E0BE4A; }
.gt-match { display:flex; gap:16px; } .gt-match .gt-cov { width:110px; height:160px; border-radius:8px; }
.gt-nocov { width:110px; height:160px; border-radius:8px; background:var(--bg2); display:flex; align-items:center; justify-content:center; color:var(--tx3); font-size:12px; flex:none; }
.gt-pct { font-weight:700; padding:1px 8px; border-radius:7px; background:#D0A215; color:#100F0F; font-size:12px; } .gt-pct.gt-g { background:#879A39; }
.gt-wc { display:grid; grid-template-columns:34px 110px minmax(0,1fr) minmax(0,1.3fr); gap:10px; align-items:start; padding:10px 12px; border-bottom:1px solid var(--ui); }
.gt-wc:last-child { border-bottom:0; } .gt-wc .gt-f { color:var(--hi); } .gt-wc .gt-now { color:var(--tx2); overflow-wrap:anywhere; } .gt-wc .gt-aft { color:var(--hi); overflow-wrap:anywhere; }
.gt-wc.gt-off .gt-aft { color:var(--tx2); } .gt-clip { display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
.gt-rvbar { position:sticky; bottom:10px; z-index:5; display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-top:16px; padding:12px 14px; border-radius:12px;
  background:linear-gradient(180deg, var(--ui2), var(--ui)); border:1px solid #000; border-top-color:var(--ui3); box-shadow:0 -6px 24px rgba(0,0,0,.6); }
.gt-entry { display:inline-flex; align-items:center; gap:6px; margin-left:.5rem; } .gt-entry.gt-fixed { position:fixed; top:4rem; right:1rem; z-index:1040; }
@media (max-width:900px) { .gt { margin:8px; padding:12px; } .gt-rv { grid-template-columns:1fr; } .gt-tabs { margin-left:0; } .gt-row { flex-wrap:wrap; } .gt-gcard, .gt-match { flex-direction:column; }
  .gt-wc { grid-template-columns:34px 1fr; } .gt-wc .gt-now, .gt-wc .gt-aft { grid-column:2; } }`;
    document.head.appendChild(st);
  }

  // ── State ────────────────────────────────────────────────────────────────
  let pageEl = null;
  // the list of every group
  const G = { rows: null, readAt: 0, err: "", busy: "", msg: "", flash: "", filter: "needs", q: "", ticks: {}, shown: 100, scan: null, armed: false, queue: null, src: null, suffixes: ["-Actress", "-Actor"], cfg: false, imdbSeries: new Set() };
  // a show: a TMDB show address, or the address of a series sent from IMDb
  const isShow = (urls) => !!tmdbTvId(urls) || (!!imdbOf(urls) && G.imdbSeries.has(imdbOf(urls).id));
  // what is remembered between visits (this browser)
  const PATTERN = "{group} S{s}E{e} - {part}";
  const prefs = Object.assign({ organized: false, titleOn: false, pattern: PATTERN }, readStore("msb-gt-prefs") || {});
  if (prefs.pattern === "{group} S{s}E{e}") prefs.pattern = PATTERN;      // the first default, before clips kept their part
  const savePrefs = () => saveStore("msb-gt-prefs", prefs);
  // the group being shown (null on the list)
  let P = null;
  const fresh = (id, tab) => ({ id, tab, data: null, err: "", msg: "", busy: false,
    rv: { busy: false, err: "", title: null, by: "", eps: [], cast: [], all: null, q: "", results: null, ticks: {}, studio: "", loaded: false },
    sc: { rows: null, err: "", note: "", other: false, busy: false, eps: [], by: new Map(), msg: "", undo: null },
    pf: { ps: {}, ss: {}, drop: false, msg: "", busy: false } });
  const GROUP_TABS = [["review", "Review", "review", "bl"], ["scenes", "Scenes", "scenes", "cy"], ["performers", "Cast", "performers", "ma"]];
  const NEED_CHIPS = [["needs", "Needs work"], ["studio", "No studio"], ["link", "No link"], ["date", "No date"], ["synopsis", "No synopsis"], ["cover", "No cover"],
    ["noperf", "Scenes without performers"], ["generic", "Placeholder performer"], ["noep", "Scenes without an episode"], ["noscenes", "No scenes"]];
  const PILE_LABEL = { needs: "Needs work", studio: "No studio", link: "No link", details: "Missing details", date: "No date", synopsis: "No synopsis", cover: "No cover", noperf: "Scenes without performers",
    generic: "Placeholder performer", noep: "Scenes without an episode", noscenes: "No scenes", unlinked: "Unlinked scenes found", epmissing: "Episodes without a scene", all: "All groups" };
  const SCAN_KEY = "msb-gt-scan";
  const scans = () => readStore(SCAN_KEY) || {};

  async function readCfg() {
    if (G.cfg) return;
    try {
      const d = await gql(`{ configuration { plugins(include: ["MSBToolkit"]) } }`);
      const mine = (((d || {}).configuration || {}).plugins || {}).MSBToolkit || {};
      const s = String(mine.genericSuffixes || "").split(",").map((x) => x.trim()).filter(Boolean);
      if (s.length) G.suffixes = s;
    } catch (_) {}
    G.cfg = true;
  }
  function pingArmorer() {
    if (G.src) return;
    G.src = { state: "wait", text: "" };
    op("armorer_ping").then((r) => { G.src = { state: "ok", text: (r && r.url) || "" }; }, (e) => { G.src = { state: "off", text: e.message || String(e) }; }).then(() => { if (!P) draw(); });
  }
  async function loadList() {
    G.busy = "Reading your groups…"; G.err = ""; draw();
    try {
      await readCfg();
      const d = await gql(LIST_Q);
      const groups = (d && d.findGroups && d.findGroups.groups) || [];
      if (groups.some((g) => siteLinks(g.urls).imdb)) G.imdbSeries = await savedSeries();
      G.rows = groups.map((g) => ({ g, needs: groupNeeds(g, G.suffixes, G.imdbSeries) }));
      G.readAt = Date.now();
    } catch (e) { G.err = e.message || String(e); }
    G.busy = "";
    draw();
  }
  // the list's row for a group follows what was just saved, without reading every group again
  function syncRow(group, scenes) {
    const r = (G.rows || []).find((x) => String(x.g.id) === String(group.id));
    if (!r) return;
    r.g = { ...r.g, ...group, scenes: scenes || r.g.scenes };
    r.needs = groupNeeds(r.g, G.suffixes, G.imdbSeries);
  }
  async function loadGroup() {
    const mine = P;
    try { await readCfg(); mine.data = await readGroup(mine.id); mine.err = ""; } catch (e) { mine.err = e.message || String(e); }
    if (P === mine) { openTab(); draw(); }
  }
  async function reloadGroup(mine) {
    try { mine.data = await readGroup(mine.id); syncRow(mine.data.group, mine.data.scenes); } catch (_) {}
  }
  // what a tab reads the first time it is shown (reads only)
  function openTab() {
    if (!P || !P.data) return;
    if (P.tab === "scenes" && !P.sc.rows && !P.sc.busy && !P.sc.err) search();
    if ((P.tab === "review" || P.tab === "performers") && !P.rv.loaded && !P.rv.busy) loadMatch();
  }

  // ── The list of groups ───────────────────────────────────────────────────
  const hasKey = (r, key, s) => {
    if (key === "all") return true;
    if (key === "needs") return r.needs.keys.length > 0 || !!(s && (s.unlinked || s.epMissing));
    if (key === "details") return ["date", "synopsis", "cover"].some((k) => r.needs.keys.includes(k));
    if (key === "unlinked") return !!(s && s.unlinked);
    if (key === "epmissing") return !!(s && s.epMissing);
    return r.needs.keys.includes(key);
  };
  function listRows(key) {
    const sc = scans(), q = key ? [] : G.q.trim().toLowerCase().split(/\s+/).filter(Boolean), f = key || G.filter;
    return (G.rows || []).filter((r) => {
      if (q.length && !q.every((w) => `${r.g.name} ${r.g.aliases || ""} ${(r.g.studio || {}).name || ""}`.toLowerCase().includes(w))) return false;
      return hasKey(r, f, sc[r.g.id]);
    });
  }
  const siteTags = (urls) => { const s = siteLinks(urls); return [s.tmdb ? "TMDB" : "", s.imdb ? "IMDb" : "", s.kinorium ? "Kinorium" : "", s.filmycast ? "Filmycast" : ""].filter(Boolean).map((x) => `<span class="gt-tag gt-site">${x}</span>`).join(""); };
  function needTags(n, s) {
    const t = [];
    const w = (x, c) => t.push(`<span class="gt-tag ${c || "gt-warn"}">${x}</span>`);
    // the five details are the flags (flagsHtml); only what a flag cannot say is a tag
    if (n.keys.includes("studio") && n.studioPick) w(`studio → ${esc(n.studioPick.name)} (${n.studioPick.count} of ${n.studioPick.total} scenes)`);
    if (n.noperf) w(`${plural(n.noperf, "scene")} without performers`);
    if (n.generic) w(`${plural(n.generic, "scene")} with a placeholder performer`, "gt-info");
    if (n.noep) w(`${plural(n.noep, "scene")} without an episode`);
    if (n.keys.includes("noscenes")) w("no scenes", "gt-bad");
    if (s && s.unlinked) w(`${plural(s.unlinked, "unlinked scene")} found by name`, "gt-info");
    if (s && s.epMissing) w(`${s.epMissing} of ${plural(s.epTotal, "episode")} have no scene`, "gt-info");
    if (!n.keys.length && !(s && (s.unlinked || s.epMissing))) t.push(`<span class="gt-tag gt-good">complete</span>`);
    return t.join("");
  }
  // The flags of a group card: a tick for a detail it has, a cross for one it lacks.
  const flagsHtml = (n) => `<div class="gt-flags">${detailFlags(n).map((f) => `<span class="gt-flag ${f.ok ? "gt-y" : "gt-n"}" title="${f.ok ? `Has ${f.label.toLowerCase()}` : `No ${f.label.toLowerCase()}`}"><b aria-hidden="true">${f.ok ? "✓" : "✕"}</b>${f.label}</span>`).join("")}</div>`;
  // A scene's picture, opening the scene in Stash in a new tab; small in a narrow list.
  const shotHtml = (sc, small) => `<a href="${esc(root())}/scenes/${esc(sc.id)}" target="_blank" rel="noopener" tabindex="-1"><img class="gt-shot${small ? " gt-mini" : ""}" loading="lazy" alt="" src="${esc((sc.paths && sc.paths.screenshot) || "")}"></a>`;
  // A scene's studio as a tag: amber when the group has another studio (two shows can share a name).
  function studioTag(sc, group) {
    if (!sc || !sc.studio) return `<span class="gt-tag" title="This scene has no studio">no studio</span>`;
    const other = group && group.studio && String(group.studio.id) !== String(sc.studio.id);
    return `<span class="gt-tag ${other ? "gt-warn" : "gt-site"}" title="${other ? `The group's studio is ${esc(group.studio.name)}` : "The scene's studio"}">${esc(sc.studio.name)}${other ? " ≠ group" : ""}</span>`;
  }
  function sourcesHtml() {
    const a = G.src || { state: "wait", text: "" };
    return `<div class="gt-src">Sources: <span class="gt-s">Stash</span><span class="gt-s ${a.state === "ok" ? "" : a.state}" title="${esc(a.text)}">TheArmorer</span><span class="gt-s ${a.state === "ok" ? "" : a.state}" title="Read through TheArmorer">TMDB</span><span class="gt-s ${a.state === "ok" ? "" : a.state}" title="Titles you sent from the IMDb page with the To Armorer userscript">IMDb</span><span class="gt-s ${a.state === "ok" ? "" : a.state}" title="Show pages read through TheArmorer; no episodes">Filmycast</span><span class="gt-s off" title="Counts as a link; its pages are not read yet">Kinorium</span>
<span class="gt-note" style="margin:0">${a.state === "off" ? esc(armorerHint(a.text)) : "A group's match is read from its TMDB link, else its IMDb link, else its Filmycast link, else by its name."}</span></div>`;
  }
  function pilesHtml(c) {
    const agree = G.rows.filter((r) => !r.g.studio && r.needs.studioPick).length;
    const details = G.rows.filter((r) => hasKey(r, "details")).length;
    const rv = (k, n) => `<button class="gt-btn" data-gt-act="review" data-v="${k}">${ic("review")}Review ${n}</button>`;
    const show = (k) => `<button class="gt-linkb" data-gt-act="filter" data-v="${k}">Show them</button>`;
    const pile = (k, n, title, text, extra, cls) => (n ? `<div class="gt-pile"><div class="gt-main"><b class="${cls || ""}">${n} ${title}</b><span>${text}</span></div>${extra || ""}${show(k)}${k === "noscenes" ? "" : rv(k, n)}</div>` : "");
    const set = agree ? `<button class="gt-btn ${G.armed ? "gt-armed" : "gt-pri"} gt-lg" data-gt-act="setall"${G.busy ? " disabled" : ""}>${ic("check")}${G.armed ? `Yes, set ${agree}` : `Set ${agree}…`}</button>` : "";
    const rows = [
      pile("studio", c.studio, "without a studio", agree ? `For ${agree} of them the scenes agree on one studio: set those in one go, review the rest.` : "Their scenes have no studio either, or do not agree.", set, agree ? "gt-c-gr" : ""),
      pile("link", c.link, "without a link", "No TMDB, IMDb, Kinorium or Filmycast address. The review looks the name up on TMDB and among the titles you sent from IMDb, and offers the link."),
      pile("details", details, "missing a date, synopsis or cover", "The review fills them from the group's match (TMDB, IMDb or Filmycast), a tick each."),
      pile("generic", c.generic, "with a placeholder performer", `Scenes still carry a performer like ${esc(G.suffixes.map((x) => `WebSeries${x}`)[0])}. The review's Cast tab adds the real cast.`),
      pile("noperf", c.noperf, "with scenes that have no performers", "The review's Cast tab adds the cast of the group's match."),
      pile("noep", c.noep, "with scenes that have no episode", "Shows on TMDB or IMDb whose scenes do not say which episode they are. The review's Scenes tab assigns them."),
      pile("noscenes", c.noscenes, "with no scenes", "Empty groups. Open one to look for its scenes by name.", "", "gt-c-pl"),
    ].join("");
    return `<div class="gt-card gt-flow"><h4>What your groups need <small>${G.rows.length} groups · ${c.needs} need something</small></h4>
<div class="gt-piles">${rows || `<div class="gt-ok">Nothing is missing on any group.</div>`}</div>
${G.msg ? `<div class="${/failed/.test(G.msg) ? "gt-err" : "gt-ok"}">${esc(G.msg)}</div>` : ""}
<div class="gt-bgline">${ic("clock")}<span>The review goes one group at a time, with a key for everything: ${kbd("Enter")} saves what is ticked and moves on, ${kbd("S")} skips, ${kbd("←")} goes back. Only empty fields are ticked; a value a group already has is replaced only when you tick it.</span></div></div>`;
  }
  function listHtml() {
    if (G.err) return `<div class="gt-card gt-err">Groups Toolkit could not read your groups: ${esc(G.err)} <button class="gt-btn gt-sm" data-gt-act="refresh">Try again</button></div>`;
    if (!G.rows) return `<div class="gt-card">${esc(G.busy || "Reading your groups…")}</div>`;
    const sc = scans(), c = needCounts(G.rows);
    c.unlinked = G.rows.filter((r) => (sc[r.g.id] || {}).unlinked).length;
    c.epmissing = G.rows.filter((r) => (sc[r.g.id] || {}).epMissing).length;
    c.needs = G.rows.filter((r) => hasKey(r, "needs", sc[r.g.id])).length;
    const chips = [...NEED_CHIPS, ["unlinked", "Unlinked scenes found"], ["epmissing", "Episodes without a scene"], ["all", "All"]]
      .map(([k, l]) => `<button class="gt-chip${G.filter === k ? " on" : ""}${c[k] ? "" : " gt-zero"}" data-gt-act="filter" data-v="${k}">${l} <b>${c[k] || 0}</b></button>`).join("");
    const ticked = G.rows.filter((r) => G.ticks[r.g.id]);
    const canStudio = ticked.filter((r) => !r.g.studio && r.needs.studioPick).length;
    const scan = G.scan ? `<div class="gt-bar"><span>Scanning ${G.scan.done} of ${G.scan.total}… ${esc(G.scan.name || "")}</span><button class="gt-btn gt-sm" data-gt-act="scanstop">Stop</button></div>` : "";
    return `${sourcesHtml()}${pilesHtml(c)}
<div class="gt-sect" data-a="all">All groups</div>
<div class="gt-chips">${chips}</div>
<div class="gt-bar"><input class="gt-input" type="search" placeholder="Find a group" data-gt-in="q" value="${esc(G.q)}">
<button class="gt-btn gt-sm" data-gt-act="tickall">Tick all shown</button><button class="gt-btn gt-sm" data-gt-act="tickoff"${ticked.length ? "" : " disabled"}>Untick</button><span class="gt-grow"></span>
<button class="gt-btn" data-gt-act="bulkstudio"${canStudio && !G.busy ? "" : " disabled"} title="Gives each ticked group with no studio the studio its scenes agree on">${ic("studio")}Set studio on ${canStudio}</button>
<button class="gt-btn" data-gt-act="scan"${ticked.length && !G.scan ? "" : " disabled"} title="For the ticked groups: scenes in no group that carry the group's name, and episodes with no scene. It only reads.">${ic("search")}Scan ${ticked.length}</button>
<button class="gt-btn gt-pri" data-gt-act="review" data-v=""${listRows().length ? "" : " disabled"}>${ic("review")}Review these</button></div>${scan}
<div data-a="list">${listBodyHtml()}</div>`;
  }
  function listBodyHtml() {
    const rows = listRows(), sc = scans();
    if (!rows.length) return `<div class="gt-card gt-note">No group matches.</div>`;
    const more = rows.length > G.shown ? `<div class="gt-bar"><button class="gt-btn gt-sm" data-gt-act="more">Show more (${rows.length - G.shown} left)</button></div>` : "";
    return `<div class="gt-list">${rows.slice(0, G.shown).map((r) => {
      const g = r.g, n = (g.scenes || []).length;
      return `<div class="gt-row"><input type="checkbox" data-gt-ch="tick" data-v="${esc(g.id)}"${G.ticks[g.id] ? " checked" : ""} aria-label="Tick ${esc(g.name)}">
<img class="gt-cov" loading="lazy" alt="" src="${esc(g.front_image_path || "")}">
<div class="gt-main"><a class="gt-name" href="${esc(root() + pageUrl(g.id))}" data-gt-act="open" data-v="${esc(g.id)}">${esc(g.name)}</a>
<div class="gt-sub">${plural(n, "scene")}${g.studio ? ` · ${esc(g.studio.name)}` : ""}${g.date ? ` · ${esc(String(g.date).slice(0, 4))}` : ""}</div>
${flagsHtml(r.needs)}
<div class="gt-tags">${siteTags(g.urls)}${needTags(r.needs, sc[g.id])}</div></div>
<button class="gt-btn gt-sm" data-gt-act="open" data-v="${esc(g.id)}">Fix</button></div>`;
    }).join("")}</div>${more}`;
  }
  async function scanTicked() {
    const rows = G.rows.filter((r) => G.ticks[r.g.id]);
    const L = window.MSBGroupLookups;
    G.scan = { done: 0, total: rows.length, stop: false, name: "" }; G.msg = "";
    const all = scans();
    for (const r of rows) {
      if (G.scan.stop) break;
      G.scan.name = r.g.name; draw();
      const rec = { unlinked: 0, epMissing: 0, epTotal: 0, at: Date.now() };
      try { rec.unlinked = (await L.candidates(r.g, { other: false })).length; } catch (e) { rec.err = e.message || String(e); }
      if (isShow(r.g.urls)) {
        try { const eps = await L.episodes(r.g, episodeSite(r.g.urls, r.g.scenes)); rec.epTotal = eps.length; rec.epMissing = episodeCounts(eps, r.g.scenes).filter((e) => !e.scenes).length; } catch (e) { rec.err = e.message || String(e); }
      }
      all[r.g.id] = rec;
      saveStore(SCAN_KEY, all);
      G.scan.done++;
    }
    const stopped = G.scan.stop, done = G.scan.done;
    G.scan = null;
    G.msg = `${stopped ? "Stopped. " : ""}Scanned ${plural(done, "group")}.`;
    draw();
  }
  async function bulkStudio(rows) {
    let done = 0; const failed = [];
    G.busy = "Setting studios…"; G.armed = false; draw();
    for (const r of rows) {
      try { const u = await applyStudio(r.g.id, r.needs.studioPick.id); syncRow(u); done++; }
      catch (e) { failed.push(`${r.g.name} (${e.message || e})`); }
    }
    G.busy = "";
    G.msg = `Studio set on ${plural(done, "group")}${failed.length ? `; ${failed.length} failed: ${failed.slice(0, 5).join(", ")}` : ""}.`;
    draw();
  }
  // the review goes through these groups, one at a time
  function startReview(rows, label, at) {
    if (!rows.length) return;
    G.queue = { ids: rows.map((r) => String(r.g.id)), label, i: Math.max(0, at || 0) };
    go(pageUrl(G.queue.ids[G.queue.i]));
  }
  function step(d) {
    const q = G.queue;
    if (!q) return go(pageUrl(""));
    const i = q.i + d;
    if (i < 0) return;
    if (i >= q.ids.length) { G.msg = `${q.label}: the review went through ${plural(q.ids.length, "group")}.`; G.queue = null; return go(pageUrl("")); }
    go(pageUrl(q.ids[i]));
  }

  // ── One group: Review ────────────────────────────────────────────────────
  async function setTitle(src, by) {
    const m = P.rv, t = await loadTitle(src);
    m.title = t.title; m.eps = t.episodes; m.cast = t.cast; m.all = t.all; m.by = by; m.ticks = {};
    // The other sites are asked in the background: the match shows at once, and what they add appears when it arrives
    // (never for another title or another group: the answer is dropped unless this is still the title on the page).
    m.combo = null; m.links = [];
    const mine = P, title = t.title;
    loadCombined(P.data.group, title, m.links).then((c) => { if (P === mine && m.title === title) { m.combo = c; draw(); } });
    if (t.title.site === "imdb" && t.title.kind === "tv") G.imdbSeries.add(String(t.title.id));
  }
  // The group's match: the title its link names (TMDB first, else IMDb, else Filmycast; a link whose IMDb title was never sent
  // is passed over), else the one title TMDB and the titles sent from IMDb have under exactly its name; else a list to pick from.
  async function loadMatch() {
    const mine = P, m = P.rv, g = P.data.group;
    m.busy = true; m.err = ""; draw();
    try {
      const srcs = matchSources(g.urls);
      let unsent = "";
      for (const src of srcs) {
        try { await setTitle(src, "link"); unsent = ""; break; } catch (e) { unsent = notSent(e.message || String(e)); if (!unsent) throw e; }
      }
      if (unsent) m.err = unsent;
      if (!srcs.length) {
        m.q = m.q || searchTexts(g)[0] || "";
        if (m.q) {
          m.results = await searchTitles(m.q);
          const one = autoMatch(m.results, g.name), src = one && pickSource(pickValue(one));
          if (src) await setTitle(src, "name");
        }
      }
    } catch (e) { m.err = armorerSays(e.message || String(e)); }
    m.busy = false; m.loaded = true;
    if (P === mine) draw();
  }
  // a site's name for the page: the three read by their own code, else what TheArmorer called it
  const siteLabel = (site) => SITE_NAME[site] || (((P && P.rv && P.rv.combo && P.rv.combo.sources) || []).find((x) => x.site === site) || {}).site_name || site;
  // What the other sites add to the match: where else the title was found, a site with several titles of the name (pick one),
  // and a site that could not be asked.
  function comboHtml() {
    const m = P.rv, c = m.combo, t = m.title;
    if (!c || !t) return "";
    const also = (c.sources || []).filter((x) => x.site !== t.site);
    const found = also.length ? `<div class="gt-note">Also found on ${also.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.site_name || x.site)} ${ic("ext")}</a>${x.sure === false ? " (same name only)" : ""}`).join(", ")}: what this title lacks is filled from there, and their addresses are offered for the group. What a site found by the name alone adds is not ticked: open it and check it is this title.</div>` : "";
    const pick = (c.choices || []).map((ch) => `<div class="gt-note">${esc(ch.site_name || ch.site)} has ${plural(ch.titles.length, "title")} of this name. Which one is it? ${ch.titles.map((x) => `<span class="gt-tag"><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.name)}${x.year ? ` (${esc(x.year)})` : ""} ${ic("ext")}</a> <button class="gt-btn gt-sm" data-gt-act="cuse" data-v="${esc(x.url)}">This one</button></span>`).join(" ")}</div>`).join("");
    const bad = (c.problems || []).map((x) => `<div class="gt-note gt-warn">${esc(x)}</div>`).join("");
    return found + pick + bad;
  }
  const FIELD_LABEL = { studio: "Studio", name: "Name", date: "Date", synopsis: "Synopsis", aliases: "Aliases", urls: "Link", front_image: "Cover" };
  // the rows of WHAT CHANGES, each with whether it is ticked now
  function changesNow() {
    const m = P.rv, g = P.data.group, out = [];
    const sr = studioRow(g, P.data.scenes);
    if (sr) { const pick = m.studio || sr.pick; out.push({ ...sr, pick, ticked: !!pick && ("studio" in m.ticks ? m.ticks.studio : sr.state === "fill" || (sr.state === "choose" && !!m.studio)) }); }
    const title = m.title && m.combo ? withCombined(m.title, m.combo.title, m.combo.sources) : m.title;
    if (title) for (const d of groupDiff(g, title)) if (d.state !== "same") out.push({ ...d, ticked: d.field in m.ticks ? m.ticks[d.field] : d.state === "fill" });
    return out;
  }
  const unorganized = () => P.data.scenes.filter((sc) => !sc.organized);
  function sceneTags(sc, isTv) {
    const t = [], perf = sc.performers || [];
    const gen = perf.filter((p) => isGenericName(p.name, G.suffixes));
    if (!perf.length) t.push(`<span class="gt-tag gt-warn">no performers</span>`);
    if (gen.length) t.push(`<span class="gt-tag gt-info">placeholder: ${esc(gen.map((p) => p.name).join(", "))}</span>`);
    const mt = P.rv.title;
    if (isTv && !hasEpisode(sc.urls, P.data.group.urls, mt && mt.site === "imdb" ? mt.id : "")) t.push(`<span class="gt-tag gt-warn">no episode</span>`);
    if (!sc.studio) t.push(`<span class="gt-tag gt-warn">no studio</span>`);
    if (!sc.organized) t.push(`<span class="gt-tag">not organized</span>`);
    return t.join("");
  }
  function matchHtml() {
    const m = P.rv, t = m.title;
    if (m.busy) return `<div class="gt-card">Asking TheArmorer…</div>`;
    const find = `<div class="gt-bar"><input class="gt-input" type="search" data-gt-in="mq" value="${esc(m.q)}" placeholder="Search TMDB and the titles you sent from IMDb"><button class="gt-btn gt-sm" data-gt-act="msearch">${ic("search")}Search</button>${siteLinks(P.data.group.urls).imdb ? "" : `<button class="gt-btn gt-sm" data-gt-act="imdbsearch" title="Opens IMDb's search for the text in the box (else the group's name) in a new tab">${ic("ext")}Search IMDb</button>`}</div>`;
    const others = m.results && m.results.length ? `<div class="gt-list gt-scroll" style="max-height:230px">${m.results.filter((r) => !t || String(r.id) !== String(t.id) || (r.site || "tmdb") !== (t.site || "tmdb") || (t.site !== "imdb" && r.kind !== t.kind)).map((r) => `<div class="gt-row"><img class="gt-cov" alt="" loading="lazy" src="${esc(r.image || "")}"><div class="gt-main"><span class="gt-name gt-plain">${esc(r.name)}</span><div class="gt-sub"><span class="gt-tag gt-site">${SITE_NAME[r.site] || "TMDB"}</span> ${esc(r.kind === "tv" ? "TV" : "Movie")} ${esc(r.year)}${r.overview ? ` · ${esc(r.overview.slice(0, 120))}` : ""}</div></div><button class="gt-btn gt-sm" data-gt-act="mpick" data-v="${esc(pickValue(r))}">Use this</button></div>`).join("")}</div>` : (m.results ? `<div class="gt-note">Nothing on TMDB or among the titles you sent from IMDb for that name. For a show only IMDb has: open it there, press To Armorer, then search again.</div>` : "");
    const il = imdbOf(P.data.group.urls), openImdb = il && m.err && !t ? `<div class="gt-note"><a href="${esc(il.url)}" target="_blank" rel="noopener noreferrer">Open it on IMDb ${ic("ext")}</a></div>` : "";
    if (!t) return `<div class="gt-card"><div class="gt-match"><div class="gt-nocov">No match</div><div class="gt-main"><div class="gt-gname">No match yet</div>
<div class="gt-note ${m.err ? "gt-err" : ""}">${esc(m.err || (m.results && m.results.length ? "Several titles are close to this name: pick the right one below." : "Search TMDB and the titles you sent from IMDb for this group's title. Its studio can still be set from its scenes."))}</div>${openImdb}</div></div>${find}${others}</div>`;
    const how = m.by === "link" ? `<span class="gt-pct gt-g">linked</span>` : m.by === "name" ? `<span class="gt-pct">same name</span>` : `<span class="gt-pct">your pick</span>`;
    const site = SITE_NAME[t.site] || "TMDB";
    const other = matchSources(P.data.group.urls).filter((x) => x.site !== t.site).map((x) => `<button class="gt-btn gt-sm" data-gt-act="msrc" data-v="${x.site}">Use ${SITE_NAME[x.site]} instead</button>`).join("");
    return `<div class="gt-card"><div class="gt-match">${t.image ? `<img class="gt-cov" alt="" src="${esc(t.image)}">` : `<div class="gt-nocov">No cover</div>`}
<div class="gt-main"><div class="gt-gname">${esc(t.name)} <a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">${site} ${ic("ext")}</a></div>
<div class="gt-tags"><span class="gt-tag gt-site">${site}</span>${how}<span class="gt-tag">${t.kind === "tv" ? "TV" : "Movie"}</span>${t.date ? `<span class="gt-tag">${esc(t.date)}</span>` : ""}${t.studio ? `<span class="gt-tag">${esc(t.studio)}</span>` : ""}${m.eps.length ? `<span class="gt-tag">${plural(m.eps.length, "episode")}</span>` : ""}</div>
<div class="gt-note gt-clip">${esc(t.synopsis || "")}</div>${other ? `<div class="gt-bar">${other}<span class="gt-note" style="margin:0">${m.combo ? "The details are put together from every site that has this title; the name is this site's." : "Each site has part of the details: save from one, then the other."}</span></div>` : ""}${comboHtml()}${t.site === "filmycast" ? `<div class="gt-note">Filmycast has no episodes: scenes keep the episode their file name says.</div>` : ""}${t.site === "imdb" && t.kind === "tv" && !m.eps.length ? `<div class="gt-note">No episodes were sent for this title: open it on IMDb and press To Armorer again.</div>` : ""}${m.by === "name" ? `<div class="gt-note" style="color:#E0BE4A">Matched by name only: check it is this one before saving.</div>` : ""}</div></div>
${m.err ? `<div class="gt-note gt-err">${esc(m.err)}</div>` : ""}${find}${others}</div>`;
  }
  function changesHtml() {
    const rows = changesNow();
    if (!rows.length) return `<div class="gt-card gt-note">${P.rv.title ? "Nothing to change: the group has what its match has." : "Nothing to change from its scenes. A match would offer the date, synopsis, link and cover."}</div>`;
    return `<div class="gt-list">${rows.map((r) => {
      let aft;
      if (r.field === "studio") {
        const sel = r.options.length > 1 ? `<select data-gt-ch="studio"><option value="">Choose…</option>${r.options.map((o) => `<option value="${esc(o.id)}"${o.id === r.pick ? " selected" : ""}>${esc(o.name)} (${plural(o.count, "scene")})</option>`).join("")}</select>` : esc(r.there);
        aft = `${sel} <span class="gt-tag gt-good">from its scenes${r.note && r.options.length === 1 ? `: ${esc(r.note)}` : ""}</span>`;
      } else if (r.field === "front_image") aft = `<img class="gt-cov" alt="" src="${esc(r.there)}">`;
      else aft = `<span class="gt-clip">${esc(r.there)}</span>`;
      const tag = r.state === "differs" ? `<span class="gt-tag gt-warn">replaces yours</span>` : r.state === "maybe" ? `<span class="gt-tag gt-warn">same name only: check it</span>` : "";
      return `<label class="gt-wc${r.ticked ? "" : " gt-off"}"><input type="checkbox" data-gt-ch="wc" data-v="${esc(r.field)}"${r.ticked ? " checked" : ""}${r.field === "studio" && !r.pick ? " disabled" : ""}>
<span class="gt-f">${FIELD_LABEL[r.field] || (String(r.field).startsWith("url:") ? "Link" : esc(r.field))}${r.src && r.src !== (P.rv.title || {}).site ? ` <small>from ${esc(siteLabel(r.src))}</small>` : ""}</span><span class="gt-now gt-clip">${esc(r.field === "front_image" ? "none" : r.now || "none")}</span><span class="gt-aft">${aft} ${tag}</span></label>`;
    }).join("")}</div>`;
  }
  function reviewHtml() {
    const { group: g, scenes } = P.data, n = groupNeeds({ ...g, scenes }, G.suffixes, G.imdbSeries), isTv = isShow(g.urls) || !!(P.rv.title && P.rv.title.site === "imdb" && P.rv.title.kind === "tv");
    const miss = (v, text) => (v ? `<dd>${v}</dd>` : `<dd class="gt-miss">${text}</dd>`);
    const links = (g.urls || []).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u.replace(/^https?:\/\/(www\.)?/, ""))}</a>`).join("<br>");
    const s = scans()[g.id];
    const next = recommend(n).filter((r) => (r.act === "tab:scenes" && scenes.length) || r.act === "tab:performers");
    const nextRows = next.map((r) => `<div class="gt-row"><div class="gt-main">${esc(r.text)}</div><button class="gt-btn gt-sm" data-gt-act="tab" data-v="${esc(r.act.slice(4))}">${esc(r.button)}</button></div>`).join("")
      + (s && (s.unlinked || s.epMissing) ? `<div class="gt-row"><div class="gt-main">The last scan found ${[s.unlinked ? plural(s.unlinked, "unlinked scene") + " by name" : "", s.epMissing ? `${s.epMissing} of ${plural(s.epTotal, "episode")} with no scene` : ""].filter(Boolean).join(" and ")}.</div><button class="gt-btn gt-sm" data-gt-act="tab" data-v="scenes">Find scenes</button></div>` : "");
    const sceneRows = scenes.map((sc) => {
      const perf = (sc.performers || []).map((p) => p.name).join(", "), tags = sceneTags(sc, isTv);
      const ep = (sc.urls || []).map((u) => episodeOf(u, P.rv.eps)).filter(Boolean).map((e) => `S${e.season}E${e.episode}`).join(" ");
      return `<div class="gt-row">${shotHtml(sc, true)}<div class="gt-main"><a class="gt-name" href="${esc(root())}/scenes/${esc(sc.id)}" data-gt-go="/scenes/${esc(sc.id)}">${esc(sc.title || ((sc.files || [])[0] || {}).basename || `Scene ${sc.id}`)}</a>
<div class="gt-sub">${[ep, perf, sc.date || ""].filter(Boolean).map(esc).join(" · ") || "—"}</div><div class="gt-tags">${studioTag(sc, g)}${tags}</div></div></div>`;
    }).join("");
    const rows = changesNow(), nTick = rows.filter((r) => r.ticked).length, nOrg = prefs.organized ? unorganized().length : 0;
    const q = G.queue, flash = P.msg || G.flash;
    return `<div class="gt-rv"><div>
<div class="gt-sect">Your group</div>
<div class="gt-card gt-gcard"><img class="gt-cov" alt="" src="${esc(g.front_image_path || "")}">
<div class="gt-main"><div class="gt-gname">${esc(g.name)} <a href="${esc(root())}/groups/${esc(g.id)}" data-gt-go="/groups/${esc(g.id)}">Open in Stash ${ic("ext")}</a>${siteLinks(g.urls).imdb ? "" : `<a href="${esc(imdbSearchUrl(g.name))}" target="_blank" rel="noopener noreferrer" title="Opens IMDb's search for this group's name in a new tab">Search IMDb ${ic("ext")}</a>`}</div>
${flagsHtml(n)}
<div class="gt-tags">${siteTags(g.urls)}</div>
<dl class="gt-kv"><dt>Date</dt>${miss(esc(g.date || ""), "none")}<dt>Studio</dt>${miss(g.studio ? esc(g.studio.name) : "", "none")}
<dt>Aliases</dt><dd>${esc(g.aliases || "—")}</dd><dt>Links</dt>${miss(links, "none")}<dt>Synopsis</dt>${miss(g.synopsis ? `<span class="gt-clip">${esc(g.synopsis)}</span>` : "", "none")}</dl></div></div>
<div class="gt-sect">Its scenes (${scenes.length})</div>
${nextRows ? `<div class="gt-list" style="margin-bottom:8px">${nextRows}</div>` : ""}
${scenes.length ? `<div class="gt-list gt-scroll">${sceneRows}</div>` : `<div class="gt-card gt-note">No scene is in this group yet. <button class="gt-btn gt-sm" data-gt-act="tab" data-v="scenes">Find scenes</button></div>`}
</div><div>
<div class="gt-sect">Match</div>${matchHtml()}
<div class="gt-sect">What changes</div>${changesHtml()}
</div></div>
<div class="gt-rvbar"><button class="gt-btn gt-pri gt-lg" data-gt-act="save"${(nTick || nOrg) && !P.busy ? "" : " disabled"}>${ic("check")}Save ${kbd("Enter")}</button>
${q ? `<button class="gt-btn gt-lg" data-gt-act="skip">Skip ${kbd("S")}</button><button class="gt-btn gt-lg" data-gt-act="prev"${q.i > 0 ? "" : " disabled"}>${ic("back")}Back ${kbd("←")}</button>` : ""}
<span class="gt-grow ${/failed/.test(flash) ? "gt-err" : "gt-ok"}">${esc(P.busy ? "Saving…" : flash || "")}</span>
<span class="gt-note" style="margin:0">${nTick ? plural(nTick, "field") : "no field"}${nOrg ? ` · ${plural(nOrg, "scene")} to mark` : ""}</span>
<label class="gt-sw"><input type="checkbox" data-gt-ch="organized"${prefs.organized ? " checked" : ""}>Mark scenes organized when saving ${kbd("O")}</label></div>`;
  }
  async function saveReview() {
    const mine = P;
    if (!mine || !mine.data || mine.busy) return;
    const g = mine.data.group, rows = changesNow().filter((r) => r.ticked);
    const input = { id: String(g.id) };
    for (const r of rows) {
      if (r.field === "studio") input.studio_id = String(r.pick);
      else if (r.field === "urls" || String(r.field).startsWith("url:")) continue;      // every ticked address is added together, below
      else input[r.field] = r.there;
    }
    const allUrls = urlsAfter(g.urls, rows);
    if (allUrls) input.urls = allUrls;
    const org = prefs.organized ? unorganized().map((sc) => String(sc.id)) : [];
    if (!rows.length && !org.length) return;
    mine.busy = true; mine.msg = ""; G.flash = ""; draw();
    let note = "", u = null;
    try {
      if (rows.length) {
        try { u = await applyGroup(input); }
        catch (err) {
          // Stash fails the whole save when it cannot fetch a picture: the rest is saved without it
          if (!input.front_image || rows.length < 2) throw err;
          delete input.front_image;
          u = await applyGroup(input);
          note = " The cover could not be fetched and was left out.";
        }
      }
      if (org.length) await gql(SCENE_BULK_M, { i: { ids: org, organized: true } });
    } catch (err) { mine.busy = false; mine.msg = `failed: ${err.message || err}`; if (P === mine) draw(); return; }
    const n = Object.keys(input).length - 1;
    const done = `Saved ${g.name}: ${plural(n, "field")}${org.length ? `, ${plural(org.length, "scene")} marked organized` : ""}.${note}`;
    if (u) syncRow(u);
    mine.busy = false;
    if (G.queue && P === mine) { G.flash = done; return step(1); }
    await reloadGroup(mine);
    mine.rv.ticks = {}; mine.rv.studio = ""; mine.msg = done;
    if (P === mine) draw();
  }

  // ── One group: Scenes ────────────────────────────────────────────────────
  // The episode a row's dropdown names ("1:3") from the list read for this search; null for "no episode".
  const epOf = (r) => { const [a, b] = String(r.guess || "").split(":").map(Number); return (P.sc.eps || []).find((e) => e.season === a && e.episode === b) || null; };
  // with no episode picked the title takes the numbers the name says, or none at all (a movie's scene: "{group} - {part}")
  const optsOf = (r) => ({ pattern: prefs.titleOn ? prefs.pattern : "", se: r.fg || { season: null, episode: null }, part: r.part, organized: prefs.organized });
  const fmtLen = (sec) => { const n = Math.round(Number(sec) || 0); return n ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}` : ""; };
  const planOf = (r) => sceneChanges(P.sc.by.get(r.id) || { urls: [], groups: [] }, P.data.group, epOf(r), optsOf(r));
  const hasChange = (pl) => pl.join || Object.keys(pl.fields).length > 0;
  // a row is ticked as you left it; else one of the group's own when something changes, a found one when its episode is known
  // (never one found by an alias only)
  const isOn = (r) => (r.user != null ? r.user : r.own ? hasChange(planOf(r)) : r.def || (r.by !== "alias" && !P.sc.eps.length && !!r.fg));
  function scenesHtml() {
    const s = P.sc;
    if (s.undo === null) { const u = readUndo(); s.undo = u && String(u.group) === String(P.id) ? u : false; }
    let list = "";
    if (s.busy) list = `<div class="gt-note">Searching…</div>`;
    else if (s.err) list = `<div class="gt-note gt-err">${esc(s.err)}</div>`;
    else if (s.rows && !s.rows.length) list = `<div class="gt-note">This group has no scenes, and no scene outside a group has its name in its title or file name.</div>`;
    else if (s.rows) {
      const finals = new Map();
      for (const r of s.rows) { const t = planOf(r).fields.title || (P.sc.by.get(r.id) || {}).title || ""; if (t && (r.own || isOn(r))) finals.set(t, (finals.get(t) || 0) + 1); }
      list = `<div class="gt-list">${s.rows.map((r) => {
        const pl = planOf(r), f = pl.fields, final = f.title || (P.sc.by.get(r.id) || {}).title || "";
        const twin = prefs.titleOn && (r.own || isOn(r)) && finals.get(final) > 1;
        const what = [pl.join ? "joins the group" : "", f.urls ? "+ episode address" : "", f.date ? `date ${f.date}` : "", f.details ? "+ details" : "", f.organized ? "organized" : ""].filter(Boolean).join(" · ");
        const sel = s.eps.length ? `<select data-gt-ch="ep" data-v="${esc(r.id)}">${r.options.map((o) => `<option value="${esc(o.value)}"${o.value === r.guess ? " selected" : ""}>${esc(o.label)}</option>`).join("")}</select>`
          : (r.fg ? `<span class="gt-tag" title="From the file name">${r.fg.season != null ? `S${pad2(r.fg.season)}` : ""}E${pad2(r.fg.episode)}</span>` : "");
        const scn = P.sc.by.get(r.id) || { id: r.id };
        return `<div class="gt-row"><input type="checkbox" data-gt-ch="pick" data-v="${esc(r.id)}"${isOn(r) ? " checked" : ""}>${shotHtml(scn)}
<div class="gt-main"><a class="gt-name" href="${esc(root())}/scenes/${esc(r.id)}" target="_blank" rel="noopener">${esc(r.title || r.file)}</a><div class="gt-sub">${esc(r.file)}${r.len ? ` · ${r.len}` : ""}${(scn.performers || []).length ? ` · ${esc(scn.performers.map((p) => p.name).join(", "))}` : ""}</div>
<div class="gt-tags">${studioTag(scn, P.data.group)}<span class="gt-tag ${r.own ? "" : "gt-info"}">${r.own ? "in the group" : (P.sc.by.get(r.id) || { groups: [] }).groups.length ? "in another group" : "not in any group"}</span>${!r.own && r.by === "alias" ? `<span class="gt-tag gt-warn" title="Found by an alias of the group, not by its name: tick it yourself if it belongs here">alias: ${esc(r.text)}</span>` : ""}${r.set ? `<span class="gt-tag gt-info" title="This scene already carries an episode address from ${esc(r.set)}, which is not in the list used here. It is left as it is; pick an episode in the list only if you want this site's address added too.">episode set on ${esc(r.set)}</span>` : ""}${r.part ? `<span class="gt-tag gt-info">part: ${esc(r.part)}</span>` : ""}${twin ? `<span class="gt-tag gt-warn">same title as another scene</span>` : ""}${f.title ? `<span class="gt-tag gt-good gt-wrap">title → ${esc(f.title)}</span>` : ""}<span class="gt-tag${what ? " gt-good" : ""}">${esc(what || (f.title ? "" : "nothing to change"))}</span></div></div>${sel}</div>`;
      }).join("")}</div>`;
      const n = s.rows.filter((r) => isOn(r) && hasChange(planOf(r))).length;
      list += `<div class="gt-bar"><button class="gt-btn gt-sm" data-gt-act="pickall">Tick all</button><button class="gt-btn gt-sm" data-gt-act="picknone">Untick all</button><span class="gt-grow"></span><button class="gt-btn gt-pri gt-lg" data-gt-act="applyscenes"${n && !s.busy ? "" : " disabled"}>${ic("check")}Save ${n}</button></div>`;
    }
    const counts = episodeCounts(s.eps, P.data.scenes), none = counts.filter((e) => !e.scenes);
    const epLine = counts.length ? `<div class="gt-note">${counts.length} episodes, ${none.length} with no scene${none.length ? `: ${esc(none.slice(0, 40).map((e) => `S${pad2(e.season)}E${pad2(e.episode)}`).join(", "))}${none.length > 40 ? "…" : ""}` : ""}.</div>` : "";
    return `<div class="gt-card"><h4>Scenes of ${esc(P.data.group.name)} <small>${s.rows ? `${s.rows.filter((r) => r.own).length} in the group · ${s.rows.filter((r) => !r.own).length} found by its name` : ""}</small></h4>
<p class="gt-intro">The group's scenes, and scenes in no group whose own title or file name has its name or an alias as whole words (one found by an alias is listed unticked). Each one's episode is guessed from its file name; change it in the list. Saving fills only what a scene lacks (it joins the group, gets the episode's address, and its date and details when empty); the title and organized are yours to switch on.</p>
<div class="gt-bar"><label class="gt-sw"><input type="checkbox" data-gt-ch="titleon"${prefs.titleOn ? " checked" : ""}>Give the scenes one title</label>
<input class="gt-input" style="min-width:270px" data-gt-ch="pattern" value="${esc(prefs.pattern)}" title="{group} the group's name, {s} and {e} season and episode (two digits), {title} the episode's title, {part} what the file name says after the episode number"${prefs.titleOn ? "" : " disabled"}>
<label class="gt-sw"><input type="checkbox" data-gt-ch="organized"${prefs.organized ? " checked" : ""}>Mark organized when saving</label></div>
<div class="gt-bar"><label class="gt-sw"><input type="checkbox" data-gt-ch="other"${s.other ? " checked" : ""}>Also scenes that are in another group</label>
<button class="gt-btn" data-gt-act="search"${s.busy ? " disabled" : ""}>${ic("search")}Search again</button></div>
${prefs.titleOn ? `<div class="gt-note">Pattern: {group}, {s}, {e}, {title} (the episode's), {part}: what the scene's title says after the episode number, else what its file name says there ("E01-2" is "Clip 2", "E02-scene2" is "Scene 2", a whole episode has none). A scene with no episode number (a movie's scenes) is named by the group and its part: "Movie", "Movie - Clip 2". A title is replaced, so check the list; Undo puts it back.</div>` : ""}
${s.note ? `<div class="gt-note">${esc(s.note)}</div>` : ""}${epLine}</div>${list ? `<div class="gt-card">${list}
${s.msg ? `<div class="${/failed/.test(s.msg) ? "gt-err" : "gt-ok"}">${esc(s.msg)}</div>` : ""}
${s.undo ? `<div class="gt-bar"><button class="gt-btn gt-sm" data-gt-act="undo">${ic("undo")}Undo the last save (${plural(s.undo.scenes.length, "scene")})</button></div>` : ""}</div>` : ""}`;
  }
  async function search() {
    const L = window.MSBGroupLookups || {}, mine = P;
    mine.sc = { ...mine.sc, busy: true, err: "", rows: null, note: "", msg: "" };
    draw();
    try {
      const g = mine.data.group;
      // the list the group's scenes already use (a group linked to both TMDB and IMDb), else the Review's match's
      const want = episodeSite(g.urls, mine.data.scenes), rvSite = mine.rv.title ? mine.rv.title.site || "tmdb" : "";
      let eps = mine.rv.eps.length && (!want || want === rvSite) ? mine.rv.eps : await L.episodes(g, want).catch((e) => { mine.sc.note = `Episode list: ${e.message}. Scenes can still be added to the group, without an episode.`; return []; });
      if (!eps.length && mine.rv.eps.length) { eps = mine.rv.eps; mine.sc.note = ""; }
      const listSite = eps.length ? (tmdbEpKey(eps[0].url) ? "tmdb" : imdbTitleId(eps[0].url) ? "imdb" : "") : "";
      if (eps !== mine.rv.eps && mine.rv.eps.length && listSite && listSite !== rvSite) mine.sc.note = `Episode list: ${SITE_NAME[listSite]}'s (${plural(eps.length, "episode")}), because this group's scenes carry ${SITE_NAME[listSite]} episode addresses. The match on Review is ${SITE_NAME[rvSite] || "another site"}'s (${plural(mine.rv.eps.length, "episode")}).`;
      if (!eps.length && !mine.sc.note) mine.sc.note = "No episode list (the group has no TMDB or IMDb show link, or its match is a movie): the episode shown is the one the file name says, used for the title only.";
      const mineIds = new Set(mine.data.scenes.map((sc) => String(sc.id)));
      const cands = (await L.candidates(g, { other: mine.sc.other })).filter((c) => !mineIds.has(String(c.scene.id)));
      // A scene's episode is the one of this list whose address it carries. One that carries an episode of the other site only
      // (set: that site's name) gets no episode beforehand: the two sites can number a show differently. It is sorted by what
      // its address or name says.
      const said = (sc) => (sc.urls || []).map((u) => episodeOf(u, eps)).find(Boolean) || guessOf(sc);
      const key = (c) => { const at = c.at || c.guess; return at ? (at.season || 0) * 1000 + at.episode : 1e9; };
      const own = mine.data.scenes.map((sc) => {
        const cur = listedEpisode(sc.urls, eps), set = !cur && hasEpisode(sc.urls, g.urls, rvSite === "imdb" ? mine.rv.title.id : "");
        return { scene: sc, guess: cur || (set ? null : guessOf(sc)), at: cur || said(sc), set: set ? ((sc.urls || []).some((u) => tmdbEpKey(u)) ? "TMDB" : "IMDb") : "" };
      }).sort((a, b) => key(a) - key(b));
      const all = [...own, ...cands];
      mine.sc.eps = eps;
      mine.sc.by = new Map(all.map((c) => [String(c.scene.id), c.scene]));
      const fileOf = (sc) => (sc.files || [])[0] || {};
      const names = [g.name, ...String(g.aliases || "").split(/[,;|]/)].map((x) => String(x || "").trim()).filter((x) => x && x !== "0");
      mine.sc.rows = rowsFor(all, eps).map((r, i) => ({ ...r, own: mineIds.has(r.id), set: all[i].set || "", fg: guessOf(all[i].scene), def: r.checked, user: null,
        part: scenePart(all[i].scene.title, fileOf(all[i].scene).basename, names), len: fmtLen(fileOf(all[i].scene).duration) }));
    } catch (e) { mine.sc.err = e.message || String(e); }
    mine.sc.busy = false;
    if (P === mine) draw();
  }

  // ── One group: Cast ──────────────────────────────────────────────────────
  const pfOn = (map, id) => (id in map ? map[id] : true);
  // the placeholder performers on this group's scenes: Map(id -> name)
  function generics() {
    const m = new Map();
    for (const sc of P.data.scenes) for (const p of sc.performers || []) if (isGenericName(p.name, G.suffixes)) m.set(String(p.id), p.name);
    return m;
  }
  function perfPicks() {
    const f = P.pf, ids = P.rv.cast.map((c) => String(c.performer.id)).filter((id) => pfOn(f.ps, id));
    const drop = f.drop ? [...generics().keys()] : [];
    return { ids, drop, picks: P.data.scenes.filter((sc) => pfOn(f.ss, String(sc.id))).map((sc) => ({ sc, plan: performerPlan(sc, ids, drop) })).filter((x) => x.plan) };
  }
  function perfHtml() {
    const m = P.rv, f = P.pf, scenes = P.data.scenes;
    if (m.busy) return `<div class="gt-card">Asking TheArmorer…</div>`;
    const gen = generics();
    const genLine = gen.size ? `<div class="gt-note">Placeholder performers on this group's scenes: ${esc([...gen.values()].join(", "))}.</div>` : "";
    if (!m.title) return `<div class="gt-card"><h4>Cast</h4><div class="gt-note ${m.err ? "gt-err" : ""}">${esc(m.err || "The cast comes from the group's match (TMDB, IMDb or Filmycast): pick it on the Review tab first.")}</div>${genLine}<div class="gt-bar"><button class="gt-btn" data-gt-act="tab" data-v="review">Open Review</button></div></div>`;
    const missing = (m.all || []).filter((c) => !c.in_stash);
    const missLine = missing.length ? `<div class="gt-note">Not performers in your Stash (${missing.length}): ${missing.map((c) => `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.name)}</a>`).join(", ")}. ${m.title.site === "imdb" ? "Make them in Stash (the Tagger makes them from this title's rows), then read this group again." : "Make them with the userscript on their Filmycast page, then read this group again."}</div>` : "";
    if (!m.cast.length) return `<div class="gt-card"><h4>Cast of ${esc(m.title.name)}</h4><div class="gt-note">None of its cast is a performer in your Stash (matched by their ${SITE_NAME[m.title.site] || "TMDB"} id, else by an exact name only one performer has).${m.all ? "" : " Cast who are not in your Stash are not listed: make them in TheArmorer's MovieDB page or with Stash's tagger first."}</div>${missLine}${genLine}</div>`;
    const { ids, drop, picks } = perfPicks();
    const cast = m.cast.map((c) => `<label class="gt-row"><input type="checkbox" data-gt-ch="pp" data-v="${esc(c.performer.id)}"${pfOn(f.ps, String(c.performer.id)) ? " checked" : ""}><img class="gt-cov" alt="" loading="lazy" src="${esc(c.performer.image_path || "")}"><div class="gt-main"><span class="gt-name gt-plain">${esc(c.performer.name)}</span><div class="gt-sub">${c.character ? `as ${esc(c.character)} · ` : ""}matched by ${esc(c.by === "id" ? `${SITE_NAME[m.title.site] || "TMDB"} id` : "name")}</div></div></label>`).join("");
    const sc = scenes.map((x) => {
      const pl = performerPlan(x, ids, drop), have = (x.performers || []);
      const added = pl ? pl.performer_ids.filter((i) => !have.some((p) => String(p.id) === i)).length : 0, removed = pl ? have.length + added - pl.performer_ids.length : 0;
      return `<label class="gt-row"><input type="checkbox" data-gt-ch="ps" data-v="${esc(x.id)}"${pfOn(f.ss, String(x.id)) ? " checked" : ""}><div class="gt-main"><span class="gt-name gt-plain">${esc(x.title || ((x.files || [])[0] || {}).basename || x.id)}</span>
<div class="gt-sub">${esc(have.map((p) => p.name).join(", ") || "no performers")}</div><div class="gt-tags">${pl ? `<span class="gt-tag gt-good">${added ? `+${plural(added, "performer")}` : ""}${added && removed ? ", " : ""}${removed ? "placeholder taken off" : ""}</span>` : `<span class="gt-tag">nothing to change</span>`}</div></div></label>`;
    }).join("");
    return `<div class="gt-rv"><div><div class="gt-sect">Cast of ${esc(m.title.name)} in your Stash</div>
<div class="gt-list">${cast}</div>${genLine}
${gen.size ? `<div class="gt-bar"><label class="gt-sw"><input type="checkbox" data-gt-ch="drop"${f.drop ? " checked" : ""}>Take the placeholder off scenes that get a real performer</label></div>` : ""}
<div class="gt-note">Ticked performers are added to the ticked scenes.${m.all ? "" : " Cast who are not performers in your Stash are not listed."}</div>${missLine}</div>
<div><div class="gt-sect">Scenes of this group (${scenes.length})</div>${scenes.length ? `<div class="gt-list">${sc}</div>` : `<div class="gt-card gt-note">No scene is in this group yet.</div>`}</div></div>
<div class="gt-rvbar"><button class="gt-btn gt-pri gt-lg" data-gt-act="papply"${picks.length && !f.busy ? "" : " disabled"}>${ic("check")}Save ${picks.length}</button>
<span class="gt-grow ${/failed/.test(f.msg) ? "gt-err" : "gt-ok"}">${esc(f.msg)}</span><span class="gt-note" style="margin:0">${plural(ids.length, "performer")} for ${plural(picks.length, "scene")}</span></div>`;
  }

  // ── Drawing ──────────────────────────────────────────────────────────────
  function draw() {
    if (!pageEl) return;
    let html;
    if (!P) {
      const read = G.rows ? `<span class="gt-read">${G.busy ? esc(G.busy) : `Read ${ago(G.readAt)}`} <button class="gt-btn gt-sm" data-gt-act="refresh"${G.busy ? " disabled" : ""}>${ic("refresh")}Read again</button></span>` : "";
      html = `<div class="gt-head"><span class="gt-title">${ic("groups")}Groups Toolkit</span>${read}<div class="gt-tabs" role="tablist"><button class="gt-tab on" style="--tc:var(--bl)">${ic("groups")}Groups</button></div></div>${listHtml()}`;
    } else {
      const q = G.queue;
      let body;
      if (P.err) body = `<div class="gt-card gt-err">${esc(P.err)} <button class="gt-btn gt-sm" data-gt-act="refresh">Try again</button></div>`;
      else if (!P.data) body = `<div class="gt-card">Reading the group…</div>`;
      else body = ({ review: reviewHtml, scenes: scenesHtml, performers: perfHtml }[P.tab] || reviewHtml)();
      html = `<div class="gt-rvtop"><button class="gt-btn gt-lg" data-gt-act="home">${ic("back")}Back</button>
<div class="gt-rvt"><b>${esc(q ? q.label : P.data ? P.data.group.name : "Group")}</b><span>${q ? `${q.i + 1} of ${q.ids.length}` : "one group"}</span></div>
<div class="gt-prog"><i style="width:${q ? Math.round(((q.i + 1) / q.ids.length) * 100) : 100}%"></i></div>
<div class="gt-tabs" role="tablist" style="margin-left:0">${GROUP_TABS.map(([k, l, i, c]) => `<button class="gt-tab${P.tab === k ? " on" : ""}" style="--tc:var(--${c})" data-gt-act="tab" data-v="${k}">${ic(i)}${l}</button>`).join("")}</div>
<button class="gt-btn gt-sm" data-gt-act="refresh" title="Read this group again">${ic("refresh")}</button></div>${body}`;
    }
    pageEl.innerHTML = `<div class="gt" data-tab="${P ? P.tab : "groups"}">${html}</div>`;
  }
  const onPage = () => location.pathname.replace(/\/+$/, "").endsWith(PAGE_PATH);
  // shows what the address names: the list, or one group and its tab
  function route() {
    if (!pageEl || !onPage()) return;
    const st = pageState(location.search);
    if (!st.group) {
      P = null; G.queue = null; G.flash = "";
      pingArmorer();
      if (!G.rows && !G.busy) loadList();
    } else {
      if (G.queue) { const i = G.queue.ids.indexOf(st.group); if (i < 0) G.queue = null; else G.queue.i = i; }
      if (!P || P.id !== st.group) { P = fresh(st.group, st.tab); loadGroup(); }
      else if (P.tab !== st.tab) { P.tab = st.tab; P.msg = ""; G.flash = ""; openTab(); }
    }
    draw();
    if (P && window.scrollY > 200) window.scrollTo(0, 0);
  }
  function setTab(tab) {
    try { history.replaceState(history.state, "", root() + pageUrl(P.id, tab)); } catch (_) {}
    route();
  }

  async function onClick(e) {
    const t = e.target;
    if (!t.closest) return;
    const lnk = t.closest("[data-gt-go]");
    if (lnk) { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); return go(lnk.dataset.gtGo); }
    const el = t.closest("[data-gt-act]");
    if (!el) return;
    const act = el.dataset.gtAct, v = el.dataset.v || "";
    if (act !== "setall" && G.armed) G.armed = false;
    if (act === "open") {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      const rows = listRows();
      return startReview(rows, PILE_LABEL[G.filter] || "Groups", rows.findIndex((r) => String(r.g.id) === v));
    }
    if (act === "home") return go(pageUrl(""));
    if (act === "tab") return setTab(v);
    if (act === "refresh") { if (P) { P = fresh(P.id, P.tab); loadGroup(); return draw(); } G.src = null; pingArmorer(); return loadList(); }
    // the list
    if (act === "filter") { G.filter = v; G.shown = 100; draw(); const a = pageEl.querySelector('[data-a="all"]'); if (a && el.classList.contains("gt-linkb") && a.scrollIntoView) a.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (act === "review") return startReview(v ? listRows(v) : listRows(), PILE_LABEL[v || G.filter] || "Groups", 0);
    if (act === "more") { G.shown += 200; return draw(); }
    if (act === "tickall") { for (const r of listRows().slice(0, G.shown)) G.ticks[r.g.id] = true; return draw(); }
    if (act === "tickoff") { G.ticks = {}; return draw(); }
    if (act === "scan") return scanTicked();
    if (act === "scanstop") { if (G.scan) G.scan.stop = true; return; }
    if (act === "bulkstudio") return bulkStudio(G.rows.filter((r) => G.ticks[r.g.id] && !r.g.studio && r.needs.studioPick));
    if (act === "setall") { if (!G.armed) { G.armed = true; return draw(); } return bulkStudio(G.rows.filter((r) => !r.g.studio && r.needs.studioPick)); }
    if (!P || !P.data) return;
    const mine = P;
    // one group
    if (act === "save") return saveReview();
    if (act === "skip") return step(1);
    if (act === "prev") return step(-1);
    if (act === "search") return search();
    if ((act === "pickall" || act === "picknone") && P.sc.rows) { P.sc.rows.forEach((r) => { r.user = act === "pickall"; }); return draw(); }
    if (act === "applyscenes") {
      const picks = P.sc.rows.filter((r) => isOn(r)).map((r) => ({ scene: P.sc.by.get(r.id), episode: epOf(r), opts: optsOf(r) })).filter((x) => x.scene);
      P.sc.busy = true; draw();
      const res = await applyScenes(mine.data.group, picks);
      await reloadGroup(mine);
      mine.sc.busy = false;
      const msg = `${plural(res.done, "scene")} saved${res.failed.length ? `; ${res.failed.length} failed: ${res.failed.map((f) => `${f.id} (${f.error})`).join(", ")}` : ""}.`;
      if (P === mine) { await search(); mine.sc.msg = msg; mine.sc.undo = readUndo() || false; draw(); }
      return;
    }
    if (act === "undo") {
      P.sc.busy = true; draw();
      const res = await undoScenes();
      await reloadGroup(mine);
      mine.sc.busy = false;
      const msg = `Undone for ${plural(res.done, "scene")}${res.failed.length ? `; ${res.failed.length} failed` : ""}.`;
      if (P === mine) { await search(); mine.sc.msg = msg; mine.sc.undo = readUndo() || false; draw(); }
      return;
    }
    if (act === "imdbsearch") {
      const url = imdbSearchUrl((pageEl.querySelector('[data-gt-in="mq"]') || {}).value || P.rv.q || P.data.group.name);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    if (act === "msearch") {
      const m = P.rv, q = (pageEl.querySelector('[data-gt-in="mq"]') || {}).value || m.q;
      m.q = q;
      if (!String(q).trim()) { m.err = "Type a title to search for."; return draw(); }
      m.busy = true; m.err = ""; draw();
      try { m.results = await searchTitles(q); } catch (err) { m.err = armorerHint(err.message || String(err)); }
      m.busy = false;
      if (P === mine) draw();
      return;
    }
    if (act === "cuse") {                       // a site had several titles of the name: this is the one
      const m = P.rv;
      if (!m.title || !v) return;
      m.links = [...(m.links || []), v];
      const title = m.title, combo = await loadCombined(P.data.group, title, m.links);
      if (P === mine && m.title === title) { m.combo = combo || m.combo; draw(); }
      return;
    }
    if (act === "msrc") {
      const src = matchSources(P.data.group.urls).find((x) => x.site === v), m = P.rv;
      if (!src) return;
      m.busy = true; m.err = ""; draw();
      try { await setTitle(src, "link"); } catch (err) { m.err = armorerSays(err.message || String(err)); }
      m.busy = false;
      if (P === mine) draw();
      return;
    }
    if (act === "mpick") {
      const src = pickSource(v), m = P.rv;
      if (!src) return;
      m.busy = true; m.err = ""; draw();
      try { await setTitle(src, "pick"); } catch (err) { m.err = armorerSays(err.message || String(err)); }
      m.busy = false;
      if (P === mine) draw();
      return;
    }
    if (act === "papply") {
      const f = P.pf, picks = perfPicks().picks.map((x) => ({ id: x.sc.id, performer_ids: x.plan.performer_ids }));
      f.busy = true; draw();
      const res = await applyPerformers(picks);
      await reloadGroup(mine);
      f.busy = false;
      f.msg = `${plural(res.done, "scene")} saved${res.failed.length ? `; ${res.failed.length} failed: ${res.failed.map((x) => `${x.id} (${x.error})`).join(", ")}` : ""}.`;
      if (P === mine) draw();
    }
  }
  function onChange(e) {
    const t = e.target;
    if (!t.dataset || !t.dataset.gtCh) return;
    const k = t.dataset.gtCh, v = t.dataset.v || "";
    if (k === "tick") { G.ticks[v] = t.checked; return draw(); }
    if (k === "organized") { prefs.organized = t.checked; savePrefs(); return draw(); }
    if (k === "titleon") { prefs.titleOn = t.checked; savePrefs(); return draw(); }
    if (k === "pattern") { prefs.pattern = t.value.trim() || PATTERN; savePrefs(); return draw(); }
    if (!P) return;
    if (k === "wc") P.rv.ticks[v] = t.checked;
    else if (k === "studio") { P.rv.studio = t.value; P.rv.ticks.studio = !!t.value; }
    else if (k === "other") { P.sc.other = t.checked; return search(); }
    else if (k === "pick" && P.sc.rows) { const r = P.sc.rows.find((x) => x.id === v); if (r) r.user = t.checked; }
    else if (k === "ep" && P.sc.rows) { const r = P.sc.rows.find((x) => x.id === v); if (r) { r.guess = t.value; if (!r.own) r.user = true; } }
    else if (k === "pp") P.pf.ps[v] = t.checked;
    else if (k === "ps") P.pf.ss[v] = t.checked;
    else if (k === "drop") P.pf.drop = t.checked;
    draw();
  }
  function onInput(e) {
    const t = e.target;
    if (!t.dataset || !t.dataset.gtIn) return;
    if (t.dataset.gtIn === "q") { G.q = t.value; G.shown = 100; const l = pageEl.querySelector('[data-a="list"]'); if (l) l.innerHTML = listBodyHtml(); }
    else if (t.dataset.gtIn === "mq" && P) P.rv.q = t.value;
  }
  // the review's keys (never while typing, never with a modifier)
  function onKeys(e) {
    if (!pageEl || !P || !P.data || !onPage() || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, tag = (t && t.tagName) || "";
    if (tag === "INPUT" && t.dataset && t.dataset.gtIn === "mq" && e.key === "Enter") { const b = pageEl.querySelector('[data-gt-act="msearch"]'); if (b) b.click(); return; }
    if ((tag === "INPUT" && t.type !== "checkbox") || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
    const k = e.key;
    if (k === "Escape") { e.preventDefault(); return go(pageUrl("")); }
    if (P.tab !== "review") return;
    if (k === "Enter") { if (tag === "BUTTON" || tag === "A") return; e.preventDefault(); return saveReview(); }
    if (k === "s" || k === "S" || k === "ArrowRight") { if (G.queue) { e.preventDefault(); step(1); } return; }
    if (k === "ArrowLeft") { if (G.queue) { e.preventDefault(); step(-1); } return; }
    if (k === "o" || k === "O") { e.preventDefault(); prefs.organized = !prefs.organized; savePrefs(); draw(); }
  }
  // Draws the page into `el`. What a group view read is dropped on every visit, so nothing stale is written from.
  function mountPage(el) {
    addCss();
    pageEl = el; P = null;
    el.addEventListener("click", onClick);
    el.addEventListener("change", onChange);
    el.addEventListener("input", onInput);
    document.addEventListener("keydown", onKeys);
    window.addEventListener("popstate", route);
    route();
    return () => {
      el.removeEventListener("click", onClick); el.removeEventListener("change", onChange); el.removeEventListener("input", onInput);
      document.removeEventListener("keydown", onKeys);
      window.removeEventListener("popstate", route);
      if (pageEl === el) pageEl = null;
    };
  }
  function registerPage() {
    const api = window.PluginApi;
    if (!api || !api.register || typeof api.register.route !== "function" || !api.React) return false;
    const R = api.React;
    function GroupToolkitPage() {
      const ref = R.useRef(null);
      R.useEffect(() => mountPage(ref.current), []);
      return R.createElement("div", { ref, className: "gt-root" });
    }
    try { api.register.route(PAGE_PATH, GroupToolkitPage); return true; } catch (_) { return false; }
  }
  const hasPage = registerPage();

  // ── The ways in: "Groups Toolkit" on the Groups list, "Fix group" (and "Search IMDb") on one group ──
  const SLOTS = [".detail-header .details-edit", ".detail-container .details-edit", ".detail-header"];
  function button(label, attr, href) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn btn-secondary gt-entry";
    b.setAttribute(attr, "1");
    b.innerHTML = `${ic("groups")}<span>${label}</span>`;
    b.addEventListener("click", (ev) => { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) window.open(root() + href(), "_blank", "noopener"); else { G.queue = null; go(href()); } });
    return b;
  }
  // "Search IMDb" beside "Fix group": IMDb's own title search for the group's name, in a new tab. Only for a group with no
  // IMDb link (with one there is nothing to search for): the button stays hidden until Stash has said so. The name is asked
  // from Stash when the button is made, so the click itself opens the tab; it is asked again after each click (a renamed group).
  function imdbButton(id) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn btn-secondary gt-entry";
    b.setAttribute("data-gt-imdb", "1");
    b.dataset.gid = id;
    b.title = "Opens IMDb's search for this group's name in a new tab";
    b.innerHTML = `${ic("ext")}<span>Search IMDb</span>`;
    b.style.display = "none";
    const ask = () => gql(`query ($id: ID!) { findGroup(id: $id) { name urls } }`, { id }).then((d) => {
      const g = (d && d.findGroup) || {};
      b.dataset.name = g.name || "";
      b.style.display = g.name && !siteLinks(g.urls).imdb ? "" : "none";
    });
    ask().catch(() => {});
    b.addEventListener("click", async () => {
      if (!b.dataset.name) { try { await ask(); } catch (_) {} }
      const url = imdbSearchUrl(b.dataset.name);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
      ask().catch(() => {});
    });
    return b;
  }
  function syncEntry() {
    if (!hasPage) return;
    const path = location.pathname.replace(/\/+$/, "");
    // the Groups list
    const bar = /\/groups$/.test(path) ? document.querySelector(".filtered-list-toolbar") : null;
    if (bar && !bar.querySelector("[data-gt-list]")) { addCss(); bar.appendChild(button("Groups Toolkit", "data-gt-list", () => pageUrl(""))); }
    // one group
    const id = groupIdFrom(location.pathname), have = document.querySelector("[data-gt-fix]"), haveImdb = document.querySelector("[data-gt-imdb]");
    if (!id) { if (have) have.remove(); if (haveImdb) haveImdb.remove(); }
    else if (!have || have.dataset.gid !== id || !document.body.contains(have)) {
      if (have) have.remove();
      if (haveImdb) haveImdb.remove();
      addCss();
      const b = button("Fix group", "data-gt-fix", () => pageUrl(groupIdFrom(location.pathname)));
      b.dataset.gid = id;
      const im = imdbButton(id);
      const slot = SLOTS.map((s) => document.querySelector(s)).find(Boolean);
      if (slot) { slot.appendChild(b); slot.appendChild(im); }
      else { b.classList.add("gt-fixed"); im.classList.add("gt-fixed"); im.style.top = "6.6rem"; document.body.appendChild(b); document.body.appendChild(im); }
    }
    // the address can change without a popstate reaching us (Stash's own links)
    if (pageEl && onPage()) { const st = pageState(location.search); if ((P ? P.id : "") !== st.group || (P && P.tab !== st.tab)) route(); }
  }
  syncEntry();
  setInterval(() => { try { syncEntry(); } catch (_) {} }, 800);
})();
