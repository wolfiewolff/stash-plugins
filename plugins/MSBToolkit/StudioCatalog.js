/* MSB Toolkit on a studio's page: two tabs of our own beside Stash's, each only for a studio that has something to show.
 *
 * "Sets": the Leehee Express collection, as the performer Catalog's Leehee sub-tab shows it but for the whole studio. Every set
 * code in the performers' Portfolio "Index" galleries (a LeeheeExpress folder; one picture per set, named with its code) and
 * every organized gallery of the studio: collected when an organized gallery of the studio is titled with the code. Read from
 * Stash's own galleries; nothing is written, no other site is asked. Only on the studio named "Leehee Express".
 *
 * "IMDb": the studio's IMDb catalog.
 * It lists the shows and movies TheArmorer holds for the studio (the IMDb titles sent to it whose studio is the studio's name
 * or one of its aliases; an ending like App, Network, Digital or Original aside) against your groups:
 *   In your library   a group carries the title's IMDb address;
 *   Same name         a group has exactly the title's name but no IMDb address yet (it opens in Groups Toolkit to link);
 *   Not in library    neither.
 * Recommended: a title whose name is carried (as whole words, in the title or the file name) by scenes of yours that are in no
 * group and still have a placeholder performer ("Webseries-Actress"): this studio's scenes, and scenes with no studio. For a
 * title with no group, "Create group" makes one (the title's name, its IMDb address, this studio: the one write here, on that
 * button) and opens it in Groups Toolkit, which fills the details, adds the scenes and the cast, each on its own Save.
 * Nothing here reads IMDb: TheArmorer is asked through the plugin's server side, and it only knows what was sent to it (the
 * "List To Armorer" button on a company's title list). The tab is there only for a studio TheArmorer has titles for.
 * Studios Toolkit's Catalog tab (a stash-box's scenes) is another thing and is left alone: the two tabs take turns.
 * The pure parts are exported for Node tests (test/studiocatalog.test.js).
 */
(function () {
  "use strict";

  // ── Pure parts ───────────────────────────────────────────────────────────
  // The studio id of a Stash address (/studios/12, /studios/12/scenes); "" elsewhere.
  function studioIdFrom(pathname) {
    const m = String(pathname || "").match(/\/studios\/(\d+)(?:\/|$)/);
    return m ? m[1] : "";
  }
  // A studio's name and aliases, tidied, once each (case aside). "|" separates the names when they are sent, so it is taken out.
  function studioNames(studio) {
    const seen = new Set(), out = [];
    for (const raw of [(studio && studio.name) || "", ...((studio && studio.aliases) || [])]) {
      const n = String(raw || "").replace(/\|/g, " ").replace(/\s+/g, " ").trim(), k = n.toLowerCase();
      if (!n || seen.has(k)) continue;
      seen.add(k);
      out.push(n);
    }
    return out;
  }
  const IMDB_TITLE = /^https?:\/\/(?:www\.|m\.)?imdb\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(tt\d{7,10})(?:[/?#]|$)/i;
  const imdbTitleId = (url) => { const m = String(url || "").match(IMDB_TITLE); return m ? m[1] : ""; };
  // a name for comparing: lower case, accents off, letters and digits of any script only
  const nameKey = (s) => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, "");
  // A placeholder performer: a name ending in one of the suffixes ("Webseries-Actress"), case aside (as Groups Toolkit has it).
  function isPlaceholder(name, suffixes) {
    const n = String(name || "").trim().toLowerCase();
    return (suffixes || []).some((x) => { const k = String(x || "").trim().toLowerCase(); return !!k && n.length > k.length && n.endsWith(k); });
  }
  const flat = (x) => String(x == null ? "" : x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  // A name as a test for a flattened text: whole words, an episode mark may follow at once ("BabujiS01-Ep01"). null for a name
  // with too little to go by (under three letters or digits, or digits only).
  function nameTest(name) {
    const n = flat(name), k = n.replace(/ /g, "");
    return k.length < 3 || /^\d+$/.test(k) ? null : new RegExp(`(?:^| )${n}(?= |$|s\\d|ep?\\d)`, "u");   // n is letters, digits and spaces only
  }
  const sceneTexts = (sc) => [sc && sc.title, ...((sc && sc.files) || []).map((f) => f && f.basename)].map(flat).filter(Boolean);
  // Whether a scene's own title or file name carries a title's name.
  function carriesName(scene, name) {
    const re = nameTest(name);
    return !!re && sceneTexts(scene).some((h) => re.test(h));
  }
  // Scenes against titles: Map(title id -> its scenes). A scene goes to the title with the longest name it carries ("Prabha Ki
  // Diary: The Wife" before "The Wife"); to each of them when two titles share that name.
  function looseScenes(titles, scenes) {
    const tests = (titles || []).map((t) => ({ t, re: nameTest(t.name), len: flat(t.name).length })).filter((x) => x.re);
    const out = new Map();
    for (const sc of scenes || []) {
      const hay = sceneTexts(sc);
      let best = [], len = 0;
      for (const x of tests) {
        if (x.len < len || !hay.some((h) => x.re.test(h))) continue;
        if (x.len > len) { best = [x.t]; len = x.len; } else best.push(x.t);
      }
      for (const t of best) out.set(t.id, [...(out.get(t.id) || []), sc]);
    }
    return out;
  }
  // What a new group for a title is made with: its name, its IMDb address and the studio (when there is one). null for a
  // title without a name or an IMDb id. Date, synopsis and cover are left to Groups Toolkit's review.
  function groupInput(t, studioId) {
    const name = String((t && t.name) || "").trim(), id = String((t && t.id) || "");
    if (!name || !/^tt\d{7,10}$/.test(id)) return null;
    return { name, urls: [`https://www.imdb.com/title/${id}/`], ...(studioId ? { studio_id: String(studioId) } : {}) };
  }
  // Each title against your groups ([{ id, name, urls }]): { t, state: "have" | "named" | "missing", group, loose }.
  // "have": a group carries the title's IMDb address. "named": a group has exactly its name and no IMDb address at all (a
  // group linked to another IMDb title is that title, not a namesake). loose: the scenes (of `scenes`, the ones in no group)
  // that carry the title's name.
  function catalogRows(titles, groups, scenes) {
    const byImdb = new Map(), byName = new Map();
    for (const g of groups || []) {
      const ids = (g.urls || []).map(imdbTitleId).filter(Boolean), k = nameKey(g.name);
      for (const i of ids) if (!byImdb.has(i)) byImdb.set(i, g);
      if (!ids.length && k && !byName.has(k)) byName.set(k, g);
    }
    const loose = looseScenes(titles, scenes);
    return (titles || []).map((t) => {
      const have = byImdb.get(t.id), named = have ? null : byName.get(nameKey(t.name));
      return { t, state: have ? "have" : named ? "named" : "missing", group: have || named || null, loose: loose.get(t.id) || [] };
    });
  }
  // rec: the titles with loose scenes (the recommended ones)
  function rowCounts(rows) {
    const n = (s) => (rows || []).filter((r) => r.state === s).length;
    return { have: n("have"), named: n("named"), missing: n("missing"), all: (rows || []).length, rec: (rows || []).filter((r) => (r.loose || []).length).length };
  }
  // ── Leehee Express sets (the same rules as the performer Catalog's, in MSBToolkit.js) ──
  const LEE_STUDIO = "Leehee Express", LEE_TAG = "Portfolio";
  const leeKey = (s) => String(s || "").trim().toUpperCase();
  const isLeeStudio = (name) => leeKey(name) === leeKey(LEE_STUDIO);
  const leeIsIndex = (g) => !!g && leeKey(g.title) === "INDEX" && (g.tags || []).some((t) => leeKey(t.name) === leeKey(LEE_TAG))
    && /[\\/]LeeheeExpress[\\/]/i.test(String((g.folder && g.folder.path) || ""));
  const leeCodeOf = (basename) => { const s = String(basename || ""), i = s.indexOf("_"); return i > 0 ? s.slice(0, i).toUpperCase() : ""; };
  // indexes: the Index galleries ([{ id, performers }]); images: their pictures ([{ id, paths, galleries, visual_files }]); sets:
  // the studio's galleries ([{ id, title, organized, paths, performers }]) -> every set, by code:
  // [{ code, gallery (the organized gallery titled with it, "" when not collected), cover, image (its Index picture), performer }].
  function studioSets(indexes, images, sets) {
    const who = new Map(), have = new Map(), pics = new Map();
    for (const g of indexes || []) who.set(String(g.id), (g.performers || [])[0] || null);
    for (const g of sets || []) { const k = g && g.organized ? leeKey(g.title) : ""; if (k && !have.has(k)) have.set(k, g); }
    for (const im of images || []) {
      const k = leeCodeOf(((im.visual_files || [])[0] || {}).basename);
      if (!k || pics.has(k)) continue;
      const g = (im.galleries || []).map((x) => String(x.id)).find((id) => who.has(id));
      pics.set(k, { id: String(im.id), thumb: (im.paths && im.paths.thumbnail) || "", performer: (g && who.get(g)) || null });
    }
    const person = (p) => (p ? { id: String(p.id), name: p.name || "" } : null);
    const out = [];
    for (const k of new Set([...pics.keys(), ...have.keys()])) {
      const pic = pics.get(k), g = have.get(k);
      out.push({ code: k, gallery: g ? String(g.id) : "", cover: (g && g.paths && g.paths.cover) || (pic ? pic.thumb : ""), image: pic ? pic.id : "",
        performer: person((pic && pic.performer) || (g && (g.performers || [])[0])) });
    }
    return out.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  }
  const setCounts = (sets) => { const have = (sets || []).filter((x) => x.gallery).length, all = (sets || []).length; return { have, missing: all - have, all }; };
  // The performers of the sets, by name: [{ id, name, all, missing }].
  function setPeople(sets) {
    const by = new Map();
    for (const x of sets || []) {
      if (!x.performer) continue;
      const e = by.get(x.performer.id) || { id: x.performer.id, name: x.performer.name, all: 0, missing: 0 };
      e.all++; if (!x.gallery) e.missing++;
      by.set(e.id, e);
    }
    return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  // IMDb's own company search for a name, as an address the browser opens ("" for no name).
  function companySearchUrl(name) {
    const q = String(name || "").trim();
    return q ? `https://www.imdb.com/find/?q=${encodeURIComponent(q)}&s=co` : "";
  }

  if (typeof window === "undefined") {
    if (typeof module !== "undefined") module.exports = { studioIdFrom, studioNames, imdbTitleId, nameKey, catalogRows, rowCounts, companySearchUrl, isPlaceholder, carriesName, looseScenes, groupInput, isLeeStudio, studioSets, setCounts, setPeople };
    return;
  }
  if (window.__MSBStudioCatalog) return;
  window.__MSBStudioCatalog = true;

  // ── Stash ────────────────────────────────────────────────────────────────
  const base = () => (document.querySelector("base") && document.querySelector("base").getAttribute("href")) || "/";
  const root = () => base().replace(/\/$/, "");
  async function gql(query, variables) {
    const r = await fetch(`${base()}graphql`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables: variables || {} }) });
    const d = await r.json();
    if (d.errors && d.errors.length) throw new Error(d.errors[0].message || "Stash error");
    return d.data;
  }
  async function op(mode, args) {
    const d = await gql(`mutation ($a: Map) { runPluginOperation(plugin_id: "MSBToolkit", args: $a) }`, { a: { mode, ...(args || {}) } });
    const o = d && d.runPluginOperation;
    if (o && o.error) throw new Error(o.error);
    return o && o.output !== undefined ? o.output : o;
  }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtN = (n) => Number(n || 0).toLocaleString();
  // a link inside Stash without a page load
  function go(href) {
    try { history.pushState({}, "", root() + href); window.dispatchEvent(new PopStateEvent("popstate")); } catch (_) { location.href = root() + href; }
  }
  function ago(at) {
    const m = Math.round((Date.now() - at) / 60000);
    return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  }
  const copyText = (t) => (navigator.clipboard ? navigator.clipboard.writeText(t).then(() => true, () => false) : Promise.resolve(false));

  const STUDIO_Q = `query ($id: ID!) { findStudio(id: $id) { id name aliases urls } }`;
  const GROUPS_Q = `{ findGroups(filter: { per_page: -1 }) { groups { id name urls front_image_path } } }`;
  const PERF_Q = `query ($f: PerformerFilterType) { findPerformers(performer_filter: $f, filter: { per_page: -1 }) { performers { id name } } }`;
  const LOOSE_Q = `query ($f: SceneFilterType) { findScenes(scene_filter: $f, filter: { per_page: -1 }) { scenes { id title files { basename } studio { id name } } } }`;
  const LINKED_Q = `query ($f: GroupFilterType) { findGroups(group_filter: $f, filter: { per_page: -1 }) { groups { id urls } } }`;
  const GROUP_NEW_M = `mutation ($i: GroupCreateInput!) { groupCreate(input: $i) { id } }`;
  const LEE_IDX_Q = `{ findGalleries(gallery_filter: { title: { value: "Index", modifier: EQUALS } }, filter: { per_page: -1 }) { galleries { id title tags { name } folder { path } performers { id name } } } }`;
  const LEE_SETS_Q = `query ($f: GalleryFilterType) { findGalleries(gallery_filter: $f, filter: { per_page: -1 }) { galleries { id title organized paths { cover } performers { id name } } } }`;
  const LEE_IMG_Q = `query ($f: ImageFilterType) { findImages(image_filter: $f, filter: { per_page: -1 }) { images { id paths { thumbnail } galleries { id } visual_files { ... on ImageFile { basename } ... on VideoFile { basename } } } } }`;
  let SUFFIXES = null;   // the plugin's "Placeholder performer suffixes", read once
  async function suffixes() {
    if (SUFFIXES) return SUFFIXES;
    let s = [];
    try {
      const d = await gql(`{ configuration { plugins(include: ["MSBToolkit"]) } }`);
      s = String(((((d || {}).configuration || {}).plugins || {}).MSBToolkit || {}).genericSuffixes || "").split(",").map((x) => x.trim()).filter(Boolean);
    } catch (_) {}
    SUFFIXES = s.length ? s : ["-Actress", "-Actor"];
    return SUFFIXES;
  }
  // The scenes a recommendation goes by: in no group, with a placeholder performer, of this studio or of no studio.
  async function looseOf(sid) {
    const suf = await suffixes(), ids = new Set();
    for (const x of suf.slice(0, 6)) {
      const d = await gql(PERF_Q, { f: { name: { value: x, modifier: "INCLUDES" } } });
      for (const p of (d && d.findPerformers && d.findPerformers.performers) || []) if (isPlaceholder(p.name, suf)) ids.add(String(p.id));
    }
    if (!ids.size) return [];
    const f = { groups: { modifier: "IS_NULL" }, performers: { value: [...ids], modifier: "INCLUDES" } };
    const [a, b] = await Promise.all([gql(LOOSE_Q, { f: { ...f, studios: { value: [String(sid)], modifier: "INCLUDES" } } }), gql(LOOSE_Q, { f: { ...f, studios: { modifier: "IS_NULL" } } })]);
    return [...((a && a.findScenes && a.findScenes.scenes) || []), ...((b && b.findScenes && b.findScenes.scenes) || [])];
  }

  // ── Style ────────────────────────────────────────────────────────────────
  const CSS = `.msc-wrap{padding:.5rem 0 1.5rem}.msc-head{display:flex;flex-wrap:wrap;align-items:center;gap:.75rem;margin:.25rem 0 .5rem}
.msc-grow{flex:1}.msc-muted{opacity:.7}.msc-green{color:#3fb950}.msc-track{height:6px;border-radius:3px;background:rgba(127,127,127,.3);overflow:hidden;margin-bottom:.6rem}
.msc-track i{display:block;height:100%;background:#2ea44f}.msc-bar{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem;margin:.4rem 0 .75rem}
.msc-chip,.msc-btn{cursor:pointer;border:1px solid rgba(127,127,127,.45);background:transparent;color:inherit;border-radius:999px;padding:.15rem .7rem;font-size:.85rem;text-decoration:none;display:inline-block}
.msc-btn{border-radius:6px;padding:.1rem .5rem;font-size:.8rem}.msc-chip.on{background:rgba(127,127,127,.3);font-weight:600}.msc-chip:hover,.msc-btn:hover{background:rgba(127,127,127,.2);color:inherit;text-decoration:none}
.msc-note{opacity:.75;font-size:.85rem;margin:.25rem 0 .75rem}.msc-err{color:#f85149}.msc-empty{padding:1.5rem;text-align:center;opacity:.8}
.msc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:.75rem}
.msc-card{display:flex;flex-direction:column;border:1px solid rgba(127,127,127,.35);border-radius:8px;overflow:hidden;background:rgba(127,127,127,.08)}
.msc-card.have{border-color:#2ea44f}.msc-card.named{border-color:#d29922}
.msc-cov{position:relative;display:flex;align-items:center;justify-content:center;aspect-ratio:2/3;background:rgba(127,127,127,.15);color:inherit}
.msc-cov img{width:100%;height:100%;object-fit:cover}
.msc-pill{position:absolute;left:6px;top:6px;font-size:.7rem;padding:.05rem .45rem;border-radius:999px;background:rgba(0,0,0,.7);color:#fff}.have .msc-pill{background:#2ea44f}.named .msc-pill{background:#9e6a03}
.msc-body{display:flex;flex-direction:column;gap:.2rem;padding:.5rem;font-size:.85rem}.msc-title{font-weight:600;color:inherit;text-decoration:none;overflow-wrap:anywhere}
.msc-acts{display:flex;flex-wrap:wrap;gap:.3rem;margin-top:.25rem}.msc-more{display:block;margin:1rem auto}
.msc-btn.msc-pri{border-color:#2ea44f;background:rgba(46,164,79,.2);font-weight:600}.msc-btn[disabled]{opacity:.55;cursor:default}
.msc-cov.msc-wide{aspect-ratio:4/3}.msc-sel{background:transparent;color:inherit;border:1px solid rgba(127,127,127,.45);border-radius:6px;padding:.15rem .4rem;font-size:.85rem;max-width:100%}.msc-sel option{color:#000}
.msc-loose{font-size:.8rem}.msc-loose summary{cursor:pointer;color:#d29922}.msc-loose a{display:block;color:inherit;overflow-wrap:anywhere;padding:.1rem 0 .1rem .6rem}`;
  function addCss() {
    if (document.getElementById("msb-sc-css")) return;
    const s = document.createElement("style");
    s.id = "msb-sc-css";
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  // ── The studio being shown ───────────────────────────────────────────────
  const TABS = { lee: "studio-tabs-tab-msb-sets", imdb: "studio-tabs-tab-msb-imdb" }, PANE_ID = "msb-sc-pane";
  const tabKey = (id) => Object.keys(TABS).find((k) => TABS[k] === id) || "";
  const PILL = { have: "In your library", named: "Same name, no IMDb link", missing: "Not in library" };
  // { sid, open ("" | "lee" | "imdb": which of our tabs shows), data: { studio, rows, at } | null, err, chip, shown, making (a title's
  //   group being made): the IMDb tab; lee: { data: { studio, sets, at } | null, err, chip, shown, who (a performer's id), busy };
  //   prev (the Stash tab that was active), content }
  let S = null;

  // The Leehee Express collection (three reads of Stash; only for that studio).
  async function loadLee(mine, studio) {
    const L = mine.lee;
    if (L.busy) return;
    L.busy = true; L.err = "";
    if (S === mine && mine.open === "lee") draw();
    try {
      const [i, g] = await Promise.all([gql(LEE_IDX_Q), gql(LEE_SETS_Q, { f: { studios: { value: [String(studio.id)], modifier: "INCLUDES" } } })]);
      const indexes = ((i && i.findGalleries && i.findGalleries.galleries) || []).filter(leeIsIndex);
      const im = indexes.length ? await gql(LEE_IMG_Q, { f: { galleries: { value: indexes.map((x) => String(x.id)), modifier: "INCLUDES" } } }) : null;
      L.data = { studio, sets: studioSets(indexes, (im && im.findImages && im.findImages.images) || [], (g && g.findGalleries && g.findGalleries.galleries) || []), at: Date.now() };
    } catch (e) {
      L.err = e.message || String(e);
      if (!L.data) console.log(`[MSB Toolkit] studio sets: ${L.err}`);
    }
    L.busy = false;
    if (S === mine) { place(); if (mine.open === "lee") draw(); }
  }

  async function load() {
    const mine = S;
    mine.err = "";
    try {
      const d = await gql(STUDIO_Q, { id: mine.sid });
      const studio = d && d.findStudio;
      if (!studio) throw new Error("this studio is not in your Stash");
      if (isLeeStudio(studio.name) && !mine.lee.data) loadLee(mine, studio);   // on its own: it does not wait for (or need) TheArmorer
      const names = studioNames(studio);
      if (!names.length) throw new Error("this studio has no name");
      const [a, g] = await Promise.all([op("armorer", { path: "moviedb/imdb/studio", params: { names: names.join("|") } }), gql(GROUPS_Q)]);
      const titles = (a && a.titles) || [];
      // the recommendations are an extra: a studio with no titles here is not read for them, and a failed read leaves the tab without them
      let loose = [], looseErr = "";
      if (titles.length) { try { loose = await looseOf(mine.sid); } catch (e) { looseErr = e.message || String(e); } }
      mine.data = { studio, names, rows: catalogRows(titles, (g && g.findGroups && g.findGroups.groups) || [], loose), at: Date.now() };
      if (looseErr) mine.err = `The scenes in no group could not be read (${looseErr}), so nothing is recommended.`;
    } catch (e) {
      mine.err = e.message || String(e);
      if (!mine.data) console.log(`[MSB Toolkit] studio IMDb catalog: ${mine.err}`);   // no tab for it: quiet (TheArmorer off, or an older one)
    }
    if (S === mine) { place(); if (mine.open === "imdb") draw(); }
  }

  function drawLee() {
    const pane = document.getElementById(PANE_ID), L = S && S.lee;
    if (!pane || !L || !L.data) return;
    const { studio, sets, at } = L.data, people = setPeople(sets);
    const who = people.some((p) => p.id === L.who) ? L.who : "";
    const mine = who ? sets.filter((x) => x.performer && x.performer.id === who) : sets, c = setCounts(mine);
    const chip = ["missing", "have", "all"].includes(L.chip) ? L.chip : "missing";
    const list = chip === "all" ? mine : mine.filter((x) => (chip === "have") === !!x.gallery);
    const pct = c.all ? Math.round((c.have / c.all) * 100) : 0;
    const card = (x) => {
      const to = x.gallery ? `/galleries/${x.gallery}` : x.image ? `/images/${x.image}` : "";
      const open = to ? `href="${esc(root() + to)}" data-msc-go="${esc(to)}"` : "";
      const p = x.performer;
      return `<div class="msc-card${x.gallery ? " have" : ""}"><a class="msc-cov msc-wide" ${open}>${x.cover ? `<img src="${esc(x.cover)}" alt="" loading="lazy">` : ""}<span class="msc-pill">${x.gallery ? "In your library" : "Not in library"}</span></a>
<div class="msc-body"><a class="msc-title" ${open}>${esc(x.code)}</a>${p ? `<a class="msc-muted" href="${esc(root())}/performers/${esc(p.id)}" data-msc-go="/performers/${esc(p.id)}">${esc(p.name)}</a>` : ""}
<span class="msc-acts">${x.gallery ? "" : `<button class="msc-btn" data-msc-copy="${esc(`${LEE_STUDIO} ${x.code}`)}">Copy</button>`}</span></div></div>`;
    };
    const chips = [["missing", "Missing"], ["have", "Have"], ["all", "All"]].map(([k, l]) => `<button class="msc-chip${chip === k ? " on" : ""}" data-msc-chip="${k}">${l} <b>${fmtN(c[k])}</b></button>`).join("");
    const pick = `<select class="msc-sel" data-msc-who aria-label="Performer"><option value="">All performers (${fmtN(people.length)})</option>${people.map((p) => `<option value="${esc(p.id)}"${p.id === who ? " selected" : ""}>${esc(p.name)}: ${fmtN(p.missing)} missing of ${fmtN(p.all)}</option>`).join("")}</select>`;
    pane.innerHTML = `<div class="msc-wrap"><div class="msc-head"><b>${esc(studio.name)} lists ${fmtN(c.all)}</b><span>you have <b class="msc-green">${fmtN(c.have)}</b> (${pct}%)</span><span class="msc-grow"></span>
<span class="msc-muted">${L.busy ? "Reading…" : esc(ago(at))}</span><button class="msc-btn" data-msc-act="again"${L.busy ? " disabled" : ""}>Look again</button></div>
<div class="msc-track"><i style="width:${pct}%"></i></div>
<div class="msc-bar">${pick}<span class="msc-grow"></span>${chips}</div>
<div class="msc-note">The sets in the performers' Portfolio Index galleries, and the organized ${esc(studio.name)} galleries you have. A set is collected when an organized gallery of this studio is titled with its code. A set not collected opens its Index picture.${L.err ? ` <span class="msc-err">${esc(L.err)}</span>` : ""}</div>
${list.length ? `<div class="msc-grid">${list.slice(0, L.shown).map(card).join("")}</div>` : `<div class="msc-empty">${chip === "missing" ? `You have every set ${esc(studio.name)} lists${who ? " for this performer" : ""}.` : "Nothing here."}</div>`}
${list.length > L.shown ? `<button class="msc-btn msc-more" data-msc-act="more">Show ${fmtN(Math.min(60, list.length - L.shown))} more</button>` : ""}</div>`;
  }

  function draw() {
    if (S && S.open === "lee") return drawLee();
    const pane = document.getElementById(PANE_ID);
    if (!pane || !S || !S.data) return;
    const { studio, names, rows, at } = S.data, c = rowCounts(rows);
    const chip = ["rec", "missing", "named", "have", "all"].includes(S.chip) ? S.chip : c.rec ? "rec" : "missing";
    const list = chip === "all" ? rows : chip === "rec" ? rows.filter((r) => r.loose.length) : rows.filter((r) => r.state === chip);
    const pct = c.all ? Math.round((c.have / c.all) * 100) : 0;
    const own = new Set(names.map(nameKey));
    const card = (r) => {
      const t = r.t, g = r.group, yr = String(t.date || "").slice(0, 4);
      const inner = g ? `href="${esc(root())}/groups/${esc(g.id)}" data-msc-go="/groups/${esc(g.id)}"` : `href="${esc(t.url)}" target="_blank" rel="noopener noreferrer"`;
      const cover = t.image || (g && g.front_image_path) || "";
      const meta = [yr, t.kind === "tv" ? "TV" : "Movie", t.kind === "tv" && t.episodes ? `${fmtN(t.episodes)} ep. sent` : ""].filter(Boolean).join(" · ");
      const as = t.studio && !own.has(nameKey(t.studio)) ? `<span class="msc-muted" title="The studio's name on IMDb">as ${esc(t.studio)}</span>` : "";
      const fix = g ? `<a class="msc-btn" href="${esc(root())}/grouptoolkit?group=${esc(g.id)}&amp;tab=review" data-msc-go="/grouptoolkit?group=${esc(g.id)}&amp;tab=review" title="Open this group in Groups Toolkit">${r.state === "named" ? "Link it" : "Fix group"}</a>` : "";
      const n = r.loose.length, sid = String(studio.id);
      const loose = n ? `<details class="msc-loose"><summary>${fmtN(n)} scene${n === 1 ? "" : "s"} in no group carr${n === 1 ? "ies" : "y"} this name</summary>${r.loose.slice(0, 40).map((sc) => `<a href="${esc(root())}/scenes/${esc(sc.id)}" target="_blank" rel="noopener noreferrer" title="Open the scene in Stash">${esc(sc.title || ((sc.files || [])[0] || {}).basename || `Scene ${sc.id}`)}${sc.studio ? "" : ` <span class="msc-muted">(no studio)</span>`}</a>`).join("")}${n > 40 ? `<span class="msc-muted">and ${fmtN(n - 40)} more</span>` : ""}</details>` : "";
      const act = !n ? "" : g ? `<a class="msc-btn msc-pri" href="${esc(root())}/grouptoolkit?group=${esc(g.id)}&amp;tab=scenes" data-msc-go="/grouptoolkit?group=${esc(g.id)}&amp;tab=scenes" title="Open this group's Scenes tab in Groups Toolkit, which finds scenes by the group's name">Add scenes</a>`
        : `<button class="msc-btn msc-pri" data-msc-make="${esc(t.id)}"${S.making ? " disabled" : ""} title="Makes a group with this name, its IMDb address and the studio ${esc(studio.name)}, then opens it in Groups Toolkit. Nothing is written to the scenes here.">${S.making === t.id ? "Creating…" : "Create group"}</button>`;
      return `<div class="msc-card ${r.state}" data-msc-sid="${esc(sid)}"><a class="msc-cov" ${inner}>${cover ? `<img src="${esc(cover)}" alt="" loading="lazy">` : ""}<span class="msc-pill">${PILL[r.state]}</span></a>
<div class="msc-body"><a class="msc-title" ${inner}>${esc(t.name || "(no title)")}</a>${meta ? `<span class="msc-muted">${esc(meta)}</span>` : ""}${as}${g && r.state === "named" ? `<span class="msc-muted">Your group: ${esc(g.name)}</span>` : ""}${loose}
<span class="msc-acts">${act}${fix}<a class="msc-btn" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">IMDb ↗</a>${g ? "" : `<button class="msc-btn" data-msc-copy="${esc(`${t.name}${yr ? ` ${yr}` : ""}`)}">Copy</button>`}</span></div></div>`;
    };
    const chips = [["rec", "Recommended"], ["missing", "Missing"], ["named", "Same name"], ["have", "Have"], ["all", "All"]]
      .map(([k, l]) => `<button class="msc-chip${chip === k ? " on" : ""}" data-msc-chip="${k}"${k === "rec" ? ` title="Titles whose name is carried by scenes of yours that are in no group and still have a placeholder performer"` : ""}>${l} <b>${fmtN(c[k])}</b></button>`).join("");
    const recNote = chip === "rec" ? `<div class="msc-note"><b>Recommended:</b> a title here whose name is in the title or file name of scenes of yours that are in no group and still have a placeholder performer (this studio's scenes, and scenes with no studio). Open the scene list on a card to check them: a name alone can be another show's.
<b>Create group</b> makes the group with the title's name, its IMDb address and this studio, and opens it in Groups Toolkit, where the review fills the details and the Scenes and Cast tabs add the scenes and the real cast, each on its own Save.</div>` : "";
    const find = companySearchUrl(studio.name);
    pane.innerHTML = `<div class="msc-wrap"><div class="msc-head"><b>IMDb lists ${fmtN(c.all)} for ${esc(studio.name)}</b><span>you have <b class="msc-green">${fmtN(c.have)}</b> (${pct}%)</span><span class="msc-grow"></span>
<span class="msc-muted">${esc(ago(at))}</span><button class="msc-btn" data-msc-act="again">Look again</button></div>
<div class="msc-track"><i style="width:${pct}%"></i></div>
<div class="msc-bar"><span class="msc-grow"></span>${chips}</div>${recNote}
<div class="msc-note">The shows and movies sent to TheArmorer from IMDb whose studio is ${esc(names.join(" or "))} (an ending like App, Network, Digital or Original aside). You have one when a group of yours carries its IMDb address.
To add more, send the company's title list from IMDb with List To Armorer${find ? ` (<a href="${esc(find)}" target="_blank" rel="noopener noreferrer">find the company on IMDb ↗</a>)` : ""}; a title IMDb files under another company name shows up once that name is an alias of this studio.${S.err ? ` <span class="msc-err">${esc(S.err)}</span>` : ""}</div>
${list.length ? `<div class="msc-grid">${list.slice(0, S.shown).map(card).join("")}</div>` : `<div class="msc-empty">${chip === "missing" ? `You have every title IMDb lists here for ${esc(studio.name)}.` : chip === "rec" ? "No scene in no group with a placeholder performer carries one of these names." : "Nothing here."}</div>`}
${list.length > S.shown ? `<button class="msc-btn msc-more" data-msc-act="more">Show ${fmtN(Math.min(60, list.length - S.shown))} more</button>` : ""}</div>`;
  }

  // Makes the group for a title (the one write of this tab, on its button) and opens it in Groups Toolkit. Your groups are
  // read again first: one that carries the title's IMDb address by now is opened instead of making a second.
  async function makeGroup(id) {
    const mine = S;
    if (!mine || !mine.data || mine.making) return;
    const r = mine.data.rows.find((x) => x.t.id === id && !x.group), input = r && groupInput(r.t, mine.data.studio.id);
    if (!input) return;
    mine.making = id; mine.err = "";
    if (S === mine && mine.open === "imdb") draw();
    let to = "";
    try {
      const d = await gql(LINKED_Q, { f: { url: { value: `imdb.com/title/${id}`, modifier: "INCLUDES" } } });
      const there = ((d && d.findGroups && d.findGroups.groups) || []).find((g) => (g.urls || []).some((u) => imdbTitleId(u) === id));
      if (there) to = String(there.id);
      else {
        const m = await gql(GROUP_NEW_M, { i: input });
        if (!m || !m.groupCreate || !m.groupCreate.id) throw new Error("Stash did not make the group");
        to = String(m.groupCreate.id);
      }
    } catch (e) { mine.err = `The group for ${r.t.name} was not made: ${e.message || String(e)}`; }
    mine.making = "";
    if (S !== mine) return;
    if (to) return go(`/grouptoolkit?group=${to}&tab=review`);
    if (mine.open === "imdb") draw();
  }
  function onPaneClick(ev) {
    const t = ev.target.closest && ev.target.closest("[data-msc-go],[data-msc-chip],[data-msc-act],[data-msc-copy],[data-msc-make]");
    if (!t || !S) return;
    const d = t.dataset;
    if (d.mscGo) { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); return go(d.mscGo); }
    ev.preventDefault();
    const lee = S.open === "lee", V = lee ? S.lee : S;   // the tab that shows: its chip and how many cards
    if (d.mscChip) { V.chip = d.mscChip; V.shown = 60; draw(); }
    else if (d.mscAct === "more") { V.shown += 60; draw(); }
    else if (d.mscAct === "again") { if (lee) { if (S.lee.data) loadLee(S, S.lee.data.studio); } else load(); }
    else if (d.mscMake) makeGroup(d.mscMake);
    else if (d.mscCopy) copyText(d.mscCopy).then((ok) => { const o = t.textContent; t.textContent = ok ? "Copied" : "Not copied"; setTimeout(() => { t.textContent = o; }, 1200); });
  }

  function onPaneChange(ev) {
    const t = ev.target;
    if (!t || !t.matches || !t.matches("[data-msc-who]") || !S) return;
    S.lee.who = t.value; S.lee.shown = 60;
    draw();
  }

  // ── The tabs, beside Stash's own (and Studios Toolkit's) ─────────────────
  const navOf = () => { const first = document.querySelector('[id^="studio-tabs-tab-"]:not([id^="studio-tabs-tab-msb-"])'); return first ? first.closest(".nav") : null; };
  const contentOf = (nav) => (nav && nav.parentElement ? [...nav.parentElement.children].find((x) => x.classList.contains("tab-content")) || null : null);
  // Stash's tab that was active gets its mark back when ours closes and nothing else took it (Stash does not draw a tab it thinks is still active)
  function restoreActive(nav) {
    const l = S && S.prev;
    if (l && l.isConnected && nav && !nav.querySelector(".nav-link.active")) { l.classList.add("active"); l.setAttribute("aria-selected", "true"); }
  }
  const unmark = () => { for (const id of Object.values(TABS)) { const a = document.getElementById(id); if (a) { a.classList.remove("active"); a.setAttribute("aria-selected", "false"); } } };
  // key: which of our tabs shows ("" for none: Stash's content comes back)
  function setOpen(key) {
    if (!S || S.open === key) return;
    S.open = key;
    const nav = navOf();
    if (!key) {
      if (S.content) { try { S.content.hidden = false; } catch (_) {} S.content = null; }
      unmark();
      restoreActive(nav);
    } else (key === "lee" ? S.lee : S).shown = 60;
    place();
    if (key) draw();
  }
  // Runs before the others' handlers on the tab strip: one of their tabs picked while ours shows closes ours first (so they
  // find Stash's tab active again); ours picked opens ours after they have closed theirs.
  function onNavClick(ev) {
    const l = ev.target.closest && ev.target.closest(".nav-link");
    if (!l || !S) return;
    const key = tabKey(l.id);
    if (key) { ev.preventDefault(); setTimeout(() => setOpen(key), 0); }
    else if (S.open) setOpen("");
  }
  const badge = (text, title) => `<span class="left-spacing badge badge-pill badge-secondary" title="${esc(title)}">${esc(text)}</span>`;
  function labelOf(key) {
    if (key === "lee") { const c = setCounts(S.lee.data.sets); return `Sets${badge(`${fmtN(c.have)}/${fmtN(c.all)}`, "Sets you have of the ones this studio lists")}`; }
    const c = rowCounts(S.data.rows);
    return `IMDb${badge(`${c.have}/${c.all}`, "Titles you have of the ones IMDb lists (sent to TheArmorer)")}`;
  }
  function place() {
    const nav = navOf();
    let pane = document.getElementById(PANE_ID);
    // a tab is there only for what there is to show
    const has = { lee: !!(nav && S && S.lee.data && S.lee.data.sets.length), imdb: !!(nav && S && S.data && S.data.rows.length) };
    if (S && S.open && !has[S.open]) { S.open = ""; if (S.content) { try { S.content.hidden = false; } catch (_) {} S.content = null; } unmark(); restoreActive(nav); }
    for (const key of Object.keys(TABS)) if (!has[key]) { const a = document.getElementById(TABS[key]); if (a) a.remove(); }
    if (!has.lee && !has.imdb) {
      if (pane) pane.remove();
      return;
    }
    addCss();
    for (const key of Object.keys(TABS)) {
      if (!has[key]) continue;
      let a = document.getElementById(TABS[key]);
      if (!a || a.parentElement !== nav) {
        if (a) a.remove();
        a = document.createElement("a");
        a.id = TABS[key]; a.href = "#"; a.setAttribute("role", "tab"); a.className = "nav-item nav-link";
        nav.appendChild(a);
      }
      const label = labelOf(key);
      if (a.dataset.label !== label) { a.dataset.label = label; a.innerHTML = label; }
      a.classList.toggle("active", S.open === key);
      a.setAttribute("aria-selected", S.open === key ? "true" : "false");
    }
    if (!nav.__msbScTabs) { nav.__msbScTabs = true; nav.addEventListener("click", onNavClick, true); }
    const content = contentOf(nav);
    if (S.open) {
      for (const l of nav.querySelectorAll(".nav-link.active")) if (!tabKey(l.id)) { S.prev = l; l.classList.remove("active"); l.setAttribute("aria-selected", "false"); }
      if (content && !content.hidden) content.hidden = true;
      S.content = content;
    } else if (!nav.querySelector(".nav-link.active")) restoreActive(nav);
    // at the end of the tabs' own box: Studios Toolkit keeps its pane right after Stash's content, and is left there
    const host = nav.parentElement;
    if (!pane || pane.parentElement !== host) {
      if (pane) pane.remove();
      pane = document.createElement("div");
      pane.id = PANE_ID;
      pane.addEventListener("click", onPaneClick);
      pane.addEventListener("change", onPaneChange);
      host.appendChild(pane);
      if (S.open) draw();
    }
    pane.hidden = !S.open;
  }
  function leave() {
    if (!S) return;
    if (S.open) setOpen("");
    S = null;
    for (const id of Object.values(TABS)) { const a = document.getElementById(id); if (a) a.remove(); }
    const pane = document.getElementById(PANE_ID);
    if (pane) pane.remove();
  }
  // the studio's page is read when it opens (one read of TheArmorer through the plugin, one of your groups), so the tab is
  // there, with its count, by the time it is wanted; a studio TheArmorer has nothing for gets no tab
  function sync() {
    const sid = studioIdFrom(location.pathname);
    if (!sid) return leave();
    if (!S || S.sid !== sid) {
      leave();
      S = { sid, open: "", data: null, err: "", chip: "", shown: 60, making: "", lee: { data: null, err: "", chip: "missing", shown: 60, who: "", busy: false }, prev: null, content: null };
      load();
    }
    place();
  }
  sync();
  setInterval(() => { try { sync(); } catch (_) {} }, 700);
})();
