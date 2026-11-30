/* MSB Toolkit: our own Catalog sub-tabs for Performers Toolkit, kept in a plugin of their own.
 *
 * Performers Toolkit lets another plugin add a sub-tab to a performer's Catalog tab: it reads the array
 * window.PerformersToolkitCatalogSections (before or after it loads) and calls each { tab, label, mount(el, pid, ctl) }
 * once per performer. Nothing here edits Performers Toolkit, so it can be replaced by a new version at any time.
 *
 *   Leehee   a Leehee performer's sets: collected (an organized gallery of the studio "Leehee Express" titled with the
 *            set code) or not (only the picture in their Portfolio "Index" gallery).
 *   Credits  a performer with no stash-box link: their movies and TV on TMDB, Filmycast and IMDb (ids in the custom fields
 *            tmdb_id, filmycast_id and imdb_id, else their address), merged by title and year, against your groups. IMDb's
 *            are the titles sent to TheArmorer that have the person in their cast (TheArmorer does not read IMDb).
 * The pure parts are exported for Node tests (test/msbtoolkit.test.js).
 */
(function () {
  "use strict";
  const inNode = typeof window === "undefined";
  if (!inNode) {
    if (window.__MSBToolkit) return;
    window.__MSBToolkit = true;
  }

  const PLUGIN_ID = "MSBToolkit";
  const LEE_STUDIO = "Leehee Express", LEE_TAG = "Portfolio";

  // ── Stash ────────────────────────────────────────────────────────────────
  const base = () => (document.querySelector("base") && document.querySelector("base").getAttribute("href")) || "/";
  async function gql(query, variables) {
    const r = await fetch(`${base()}graphql`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables: variables || {} }) });
    const d = await r.json();
    if (d.errors && d.errors.length) throw new Error(d.errors[0].message || "Stash error");
    return d.data;
  }
  async function op(mode, args) {
    const d = await gql(`mutation ($a: Map) { runPluginOperation(plugin_id: "${PLUGIN_ID}", args: $a) }`, { a: { mode, ...(args || {}) } });
    const o = d && d.runPluginOperation;
    if (o && o.error) throw new Error(o.error);
    return o && o.output !== undefined ? o.output : o;
  }

  // ── Pure parts ───────────────────────────────────────────────────────────
  const fold = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "");
  const norm = (s) => fold(String(s == null ? "" : s).toLowerCase()).replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
  const leeKey = (s) => String(s || "").trim().toUpperCase();
  const leeIsIndex = (g) => !!g && leeKey(g.title) === "INDEX" && (g.tags || []).some((t) => leeKey(t.name) === leeKey(LEE_TAG))
    && /[\\/]LeeheeExpress[\\/]/i.test(String((g.folder && g.folder.path) || ""));
  const leeIsSet = (g) => !!g && !!g.organized && leeKey(g.studio && g.studio.name) === leeKey(LEE_STUDIO) && !!leeKey(g.title);
  function leeCodeOf(basename) { const s = String(basename || ""), i = s.indexOf("_"); return i > 0 ? s.slice(0, i).toUpperCase() : ""; }
  // images: the Index galleries' pictures; sets: the performer's organized studio galleries -> { scenes, have: Map(code -> gallery id) }
  function leeheeSets(images, sets) {
    const have = new Map(), pics = new Map();
    for (const g of sets || []) { const k = leeKey(g.title); if (k && !have.has(k)) have.set(k, String(g.id)); }
    for (const im of images || []) {
      const k = leeCodeOf(((im.visual_files || [])[0] || {}).basename);
      if (k && !pics.has(k)) pics.set(k, { id: String(im.id), thumb: (im.paths && im.paths.thumbnail) || "" });
    }
    const out = [];
    for (const k of new Set([...pics.keys(), ...have.keys()])) {
      const pic = pics.get(k);
      out.push({ id: k, title: k, image: pic ? pic.thumb : "", url: pic ? `/images/${pic.id}` : "", gallery: have.get(k) || "" });
    }
    out.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    return { scenes: out, have };
  }
  // The performer's TMDB id: the tmdb_id custom field ("85721-tamannaah-bhatia", a lone space when empty: the leading digits),
  // else their themoviedb.org/person address. "" for none.
  function tmdbIdOf(p) {
    const f = String(((p && p.custom_fields) || {}).tmdb_id == null ? "" : p.custom_fields.tmdb_id).trim().match(/^\d+/);
    if (f) return f[0];
    for (const u of (p && p.urls) || []) { const m = String(u).match(/themoviedb\.org\/person\/(\d+)/i); if (m) return m[1]; }
    return "";
  }
  // The performer's Filmycast slug: the filmycast_id custom field, else their filmycast.com/<slug> address. "" for none.
  function filmycastIdOf(p) {
    const f = String(((p && p.custom_fields) || {}).filmycast_id == null ? "" : p.custom_fields.filmycast_id).trim().toLowerCase();
    if (/^[a-z0-9][a-z0-9._-]{0,80}$/.test(f)) return f;
    for (const u of (p && p.urls) || []) { const m = String(u).match(/^https?:\/\/(?:www\.)?filmycast\.com\/([a-z0-9][a-z0-9._-]*)\/?$/i); if (m && m[1].toLowerCase() !== "shows") return m[1].toLowerCase(); }
    return "";
  }
  // The performer's IMDb id ("nm1234567"): the imdb_id custom field, else their imdb.com/name address. "" for none.
  const IMDB_NAME = /^https?:\/\/(?:www\.|m\.)?imdb\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?name\/(nm\d{7,10})(?:[/?#]|$)/i;
  const IMDB_TITLE = /^https?:\/\/(?:www\.|m\.)?imdb\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(tt\d{7,10})(?:[/?#]|$)/i;
  function imdbIdOf(p) {
    const f = String(((p && p.custom_fields) || {}).imdb_id == null ? "" : p.custom_fields.imdb_id).trim();
    if (/^nm\d{7,10}$/.test(f)) return f;
    for (const u of (p && p.urls) || []) { const m = String(u).match(IMDB_NAME); if (m) return m[1]; }
    return "";
  }
  // TheArmorer's answer for a person ({ titles: [{ id, kind, name, date, image, url, role, episodes }] }: the titles sent to it
  // that have them in their cast) in catalog shape, as the TMDB and Filmycast reads give it.
  function imdbCredits(answer) {
    const scenes = [];
    for (const t of (answer && answer.titles) || []) {
      if (!t || !/^tt\d{7,10}$/.test(String(t.id)) || !t.name) continue;
      scenes.push({ id: `imdb:${t.id}`, kind: t.kind === "tv" ? "tv" : "movie", title: String(t.name), date: String(t.date || ""), image: String(t.image || ""),
        url: String(t.url || `https://www.imdb.com/title/${t.id}/`), characters: t.role ? [String(t.role)] : [], episodes: Number(t.episodes) || 0, site: "imdb" });
    }
    return { total: scenes.length, scenes, capped: false };
  }
  // The groups you have by their TMDB, Filmycast or IMDb address:
  // Map("movie/123" | "tv/456" | "fc:tv-show/some-title-2025" | "imdb:tt1234567" -> group id).
  function addressHave(groups) {
    const m = new Map(), put = (k, g) => { if (!m.has(k)) m.set(k, String(g.id)); };
    for (const g of groups || []) for (const u of g.urls || []) {
      const x = String(u).match(/themoviedb\.org\/(movie|tv)\/(\d+)/i), f = String(u).match(/filmycast\.com\/shows\/([a-z0-9-]+\/[A-Za-z0-9._-]+)/i), i = String(u).match(IMDB_TITLE);
      if (x) put(`${x[1].toLowerCase()}/${x[2]}`, g);
      if (f) put(`fc:${f[1].toLowerCase()}`, g);
      if (i) put(`imdb:${i[1]}`, g);
    }
    return m;
  }
  // The credit lists of several sites as one: a title on two sites (the same name and year) is one entry that keeps every
  // site's id and address. The first list's data wins (TMDB's is the richest); newest first.
  function creditsMerge(lists) {
    const by = new Map(), out = [];
    for (const l of lists || []) for (const c of (l && l.scenes) || []) {
      const yr = String(c.date || "").slice(0, 4), k = `${norm(c.title)}|${yr}`, link = { site: c.site || "", url: c.url || "" };
      const e = by.get(k);
      if (!e) { const n = { ...c, ids: [c.id], links: [link], characters: [...(c.characters || [])] }; by.set(k, n); out.push(n); continue; }
      if (!e.ids.includes(c.id)) e.ids.push(c.id);
      if (!e.links.some((x) => x.site === link.site)) e.links.push(link);
      for (const ch of c.characters || []) if (!e.characters.includes(ch)) e.characters.push(ch);
      if (!e.image && c.image) e.image = c.image;
      if (!e.episodes && c.episodes) e.episodes = c.episodes;
    }
    out.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    return out;
  }
  const creditHave = (have, x) => (x.ids || [x.id]).map((i) => have.get(i)).find(Boolean) || "";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtN = (n) => Number(n || 0).toLocaleString();
  const SITE_NAME = { tmdb: "TMDB", filmycast: "Filmycast", imdb: "IMDb" };

  if (inNode) {
    if (typeof module !== "undefined") module.exports = { leeheeSets, tmdbIdOf, filmycastIdOf, imdbIdOf, imdbCredits, addressHave, creditsMerge, creditHave };
    return;
  }

  // ── What is known about a performer (read once per performer; cheap Stash reads only) ──
  const PERF_Q = `query ($id: ID!) { findPerformer(id: $id) { id name urls custom_fields stash_ids { endpoint stash_id } } }`;
  const GAL_Q = `query ($f: GalleryFilterType) { findGalleries(gallery_filter: $f, filter: {per_page: -1}) { galleries { id title organized tags { name } studio { name } folder { path } } } }`;
  const IMG_Q = `query ($f: ImageFilterType) { findImages(image_filter: $f, filter: {per_page: -1}) { images { id paths { thumbnail } visual_files { ... on ImageFile { basename } ... on VideoFile { basename } } } } }`;
  const GRP_Q = `query ($f: GroupFilterType) { findGroups(group_filter: $f, filter: {per_page: -1}) { groups { id urls } } }`;
  const known = new Map();   // performer id -> { p: Promise, done: info | null }
  function infoOf(pid) {
    pid = String(pid);
    let e = known.get(pid);
    if (e) return e.p;
    e = { done: null, p: null };
    e.p = (async () => {
      const d = await gql(PERF_Q, { id: pid });
      const perf = d && d.findPerformer;
      if (!perf) throw new Error("this performer is not in your Stash");
      const g = await gql(GAL_Q, { f: { performers: { value: [pid], modifier: "INCLUDES" } } });
      const all = (g && g.findGalleries && g.findGalleries.galleries) || [];
      // a stash id on a local address (TheArmorer at 127.0.0.1:9876) is not a real stash-box link
      perf.real_ids = (perf.stash_ids || []).filter((x) => !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/i.test(String(x.endpoint || "")));
      const idx = all.filter(leeIsIndex), noLink = !perf.real_ids.length;
      const tid = noLink ? tmdbIdOf(perf) : "", fid = noLink ? filmycastIdOf(perf) : "", iid = noLink ? imdbIdOf(perf) : "";
      e.done = { perf, idx, sets: all.filter(leeIsSet), leehee: idx.length > 0, tid, fid, iid, credits: !!(tid || fid || iid) };
      return e.done;
    })().catch((err) => { known.delete(pid); throw err; });
    known.set(pid, e);
    return e.p;
  }
  const pidNow = () => { const m = location.pathname.match(/\/performers\/(\d+)/); return m ? m[1] : ""; };
  // the sub-tab shows unless the performer is known not to need it (the tab is read when the Catalog tab opens)
  const needs = (key) => { const p = pidNow(), e = p && known.get(p); return !(e && e.done) || !!e.done[key]; };

  // ── Drawing ──────────────────────────────────────────────────────────────
  const CSS = `.msb-wrap{padding:.25rem 0 1rem}.msb-head{display:flex;flex-wrap:wrap;align-items:center;gap:.75rem;margin:.25rem 0 .5rem}
.msb-grow{flex:1}.msb-muted{opacity:.7}.msb-green{color:#3fb950}.msb-track{height:6px;border-radius:3px;background:rgba(127,127,127,.3);overflow:hidden;margin-bottom:.6rem}
.msb-track i{display:block;height:100%;background:#2ea44f}.msb-bar{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem;margin:.4rem 0 .75rem}
.msb-chip,.msb-btn{cursor:pointer;border:1px solid rgba(127,127,127,.45);background:transparent;color:inherit;border-radius:999px;padding:.15rem .7rem;font-size:.85rem;text-decoration:none;display:inline-block}
.msb-btn{border-radius:6px;padding:.1rem .5rem;font-size:.8rem}.msb-chip.on{background:rgba(127,127,127,.3);font-weight:600}.msb-chip:hover,.msb-btn:hover{background:rgba(127,127,127,.2);color:inherit}
.msb-note{opacity:.75;font-size:.85rem;margin:.25rem 0 .75rem}.msb-err{color:#f85149}.msb-empty{padding:1.5rem;text-align:center;opacity:.8}
.msb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:.75rem}
.msb-card{display:flex;flex-direction:column;border:1px solid rgba(127,127,127,.35);border-radius:8px;overflow:hidden;background:rgba(127,127,127,.08)}
.msb-card.have{border-color:#2ea44f}.msb-cov{position:relative;display:flex;align-items:center;justify-content:center;aspect-ratio:2/3;background:rgba(127,127,127,.15);color:inherit}
.msb-cov.wide{aspect-ratio:4/3}.msb-cov img{width:100%;height:100%;object-fit:cover}
.msb-pill{position:absolute;left:6px;top:6px;font-size:.7rem;padding:.05rem .45rem;border-radius:999px;background:rgba(0,0,0,.7);color:#fff}.have .msb-pill{background:#2ea44f}
.msb-body{display:flex;flex-direction:column;gap:.2rem;padding:.5rem;font-size:.85rem}.msb-title{font-weight:600;color:inherit;text-decoration:none;overflow-wrap:anywhere}
.msb-acts{display:flex;flex-wrap:wrap;gap:.3rem;margin-top:.25rem}.msb-more{display:block;margin:1rem auto}`;
  function addCss() {
    if (document.getElementById("msb-pt-css")) return;
    const s = document.createElement("style");
    s.id = "msb-pt-css";
    s.textContent = CSS;
    document.head.appendChild(s);
  }
  // a link inside Stash without a page load
  function go(href) {
    try { history.pushState({}, "", href); window.dispatchEvent(new PopStateEvent("popstate")); } catch (_) { location.href = href; }
  }
  const spin = `<span class="msb-muted">Reading…</span>`;
  const copyText = (t) => (navigator.clipboard ? navigator.clipboard.writeText(t).then(() => true, () => false) : Promise.resolve(false));
  function ago(at) {
    const m = Math.round((Date.now() - at) / 60000);
    return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  }

  // One grid of cards with the chips; `cfg.rows` [{ x, gid, cover, href, ext, meta, sub, acts }]
  function listHtml(el, st, cfg) {
    const rows = cfg.rows.filter((r) => !st.kind || st.kind === "all" || r.x.kind === st.kind);
    const c = { have: rows.filter((r) => r.gid).length, missing: rows.filter((r) => !r.gid).length, all: rows.length };
    const chip = ["missing", "have", "all"].includes(st.chip) ? st.chip : "missing";
    const list = chip === "all" ? rows : rows.filter((r) => (chip === "have") === !!r.gid);
    const pct = c.all ? Math.round((c.have / c.all) * 100) : 0;
    const card = (r) => {
      const href = r.gid ? r.href : r.ext || r.href;
      const open = href ? (r.gid ? `href="${esc(href)}" data-msb-go="${esc(href)}"` : `href="${esc(href)}" target="_blank" rel="noopener"`) : "";
      return `<div class="msb-card${r.gid ? " have" : ""}"><a class="msb-cov${cfg.wide ? " wide" : ""}" ${open}>${r.cover ? `<img src="${esc(r.cover)}" alt="" loading="lazy">` : ""}
          <span class="msb-pill">${r.gid ? "In your library" : "Not in library"}</span></a>
        <div class="msb-body"><a class="msb-title" ${open}>${esc(r.x.title || "(no title)")}</a>${r.meta ? `<span class="msb-muted">${esc(r.meta)}</span>` : ""}${r.sub ? `<span class="msb-muted" title="${esc(r.sub)}">${esc(r.sub.length > 60 ? `${r.sub.slice(0, 60)}…` : r.sub)}</span>` : ""}
          <span class="msb-acts">${r.gid ? "" : `${(r.links || []).map((l) => `<a class="msb-btn" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(SITE_NAME[l.site] || "Open")} ↗</a>`).join("")}<button class="msb-btn" data-msb-copy="${esc(r.copy || r.x.title)}">Copy</button>`}</span></div></div>`;
    };
    const kinds = cfg.kinds ? `<span class="msb-bar" style="margin:0">${["all", "movie", "tv"].map((k) => `<button class="msb-chip${(st.kind || "all") === k ? " on" : ""}" data-msb-kind="${k}">${k === "all" ? "All kinds" : k === "movie" ? "Movies" : "TV"} <b>${fmtN(cfg.rows.filter((r) => k === "all" || r.x.kind === k).length)}</b></button>`).join("")}</span>` : "";
    st.shown = st.shown || 60;
    el.innerHTML = `<div class="msb-wrap"><div class="msb-head"><b>${esc(cfg.title)} ${fmtN(c.all)}</b><span>you have <b class="msb-green">${fmtN(c.have)}</b> (${pct}%)</span><span class="msb-grow"></span>
        <span class="msb-muted">${esc(ago(cfg.at))}</span><button class="msb-btn" data-msb-act="again">Look again</button></div>
      <div class="msb-track"><i style="width:${pct}%"></i></div>
      <div class="msb-bar">${kinds}<span class="msb-grow"></span>${[["missing", "Missing"], ["have", "Have"], ["all", "All"]].map(([k, l]) => `<button class="msb-chip${chip === k ? " on" : ""}" data-msb-chip="${k}">${l} <b>${fmtN(c[k])}</b></button>`).join("")}</div>
      <div class="msb-note">${cfg.note}</div>
      ${list.length ? `<div class="msb-grid">${list.slice(0, st.shown).map(card).join("")}</div>` : `<div class="msb-empty">${chip === "missing" ? cfg.allHave : "Nothing here."}</div>`}
      ${list.length > st.shown ? `<button class="msb-btn msb-more" data-msb-act="more">Show ${fmtN(Math.min(60, list.length - st.shown))} more</button>` : ""}</div>`;
    return c;
  }

  // the clicks of one section's box (it is redrawn whole)
  function wire(el, st, redraw, again) {
    el.addEventListener("click", (ev) => {
      const t = ev.target.closest && ev.target.closest("[data-msb-go],[data-msb-chip],[data-msb-kind],[data-msb-act],[data-msb-copy]");
      if (!t || !el.contains(t)) return;
      const d = t.dataset;
      if (d.msbGo) { ev.preventDefault(); ev.stopPropagation(); go(d.msbGo); return; }
      ev.preventDefault(); ev.stopPropagation();
      if (d.msbChip) { st.chip = d.msbChip; st.shown = 60; redraw(); }
      else if (d.msbKind) { st.kind = d.msbKind; st.shown = 60; redraw(); }
      else if (d.msbAct === "more") { st.shown = (st.shown || 60) + 60; redraw(); }
      else if (d.msbAct === "again") again();
      else if (d.msbCopy) copyText(d.msbCopy).then((ok) => { const o = t.textContent; t.textContent = ok ? "Copied" : "Not copied"; setTimeout(() => { t.textContent = o; }, 1200); });
    }, true);
  }

  // ── Leehee ───────────────────────────────────────────────────────────────
  function mountLeehee(el, pid, ctl) {
    if (!ctl) return;   // no sub-tab: the performer is known not to need it, so nothing is drawn under Scenes
    addCss();
    let live = true;
    const st = { chip: "missing", shown: 60 };
    let data = null;
    const draw = () => {
      if (!data) return;
      const rows = data.scenes.map((x) => ({ x, gid: data.have.get(x.id) || "", cover: data.have.get(x.id) ? `/gallery/${data.have.get(x.id)}/cover` : x.image, href: data.have.get(x.id) ? `/galleries/${data.have.get(x.id)}` : x.url,
        ext: "", meta: LEE_STUDIO, copy: `${LEE_STUDIO} ${x.title}`, links: [] }));
      const c = listHtml(el, st, { title: `${LEE_STUDIO} lists`, at: data.at, wide: true, rows, allHave: `You have every set ${LEE_STUDIO} lists for this performer.`,
        note: "The sets in their Portfolio Index gallery, and the organized Leehee Express galleries you have. A set is collected when a gallery is titled with its code." });
      ctl && ctl.count && ctl.count(c.all ? `${fmtN(c.missing)} missing` : "");
    };
    const load = async () => {
      try {
        const i = await infoOf(pid);
        if (!live) return;
        if (!i.leehee) { el.innerHTML = `<div class="msb-wrap"><div class="msb-empty">This performer has no Leehee Express Index gallery.</div></div>`; return; }
        el.innerHTML = `<div class="msb-wrap">${spin}</div>`;
        const d = await gql(IMG_Q, { f: { galleries: { value: i.idx.map((x) => String(x.id)), modifier: "INCLUDES" } } });
        if (!live) return;
        const s = leeheeSets((d && d.findImages && d.findImages.images) || [], i.sets);
        data = { ...s, at: Date.now() };
        draw();
      } catch (e) { if (live) el.innerHTML = `<div class="msb-wrap"><div class="msb-empty msb-err">${esc(e.message)}</div></div>`; }
    };
    wire(el, st, draw, () => { known.delete(String(pid)); data = null; load(); });
    // Leehee's Index pictures are Stash's own: the sub-tab links to them inside Stash
    el.addEventListener("click", (ev) => {
      const a = ev.target.closest && ev.target.closest("a.msb-cov[href^='/images/'],a.msb-title[href^='/images/']");
      if (a && el.contains(a)) { ev.preventDefault(); go(a.getAttribute("href")); }
    }, true);
    el.innerHTML = `<div class="msb-wrap">${spin}</div>`;
    load();
    return () => { live = false; };
  }

  // ── Credits (TMDB + Filmycast) ──────────────────────────────────────────
  function mountCredits(el, pid, ctl) {
    if (!ctl) return;   // no sub-tab: the performer is known not to need it, so nothing is drawn under Scenes
    addCss();
    let live = true;
    const st = { chip: "missing", kind: "all", shown: 60 };
    let data = null;
    const draw = () => {
      if (!data) return;
      const rows = data.scenes.map((x) => {
        const gid = creditHave(data.have, x);
        return { x, gid, cover: gid ? `/group/${gid}/frontimage` : x.image, href: gid ? `/groups/${gid}` : "", ext: (x.links[0] || {}).url || x.url,
          meta: [String(x.date || "").slice(0, 4), x.kind === "tv" ? "TV" : "Movie", x.kind === "tv" && x.episodes ? `${fmtN(x.episodes)} ep.` : ""].filter(Boolean).join(" · "),
          sub: (x.characters || []).length ? `as ${x.characters.join(", ")}` : "", links: x.links, copy: `${x.title}${x.date ? ` ${String(x.date).slice(0, 4)}` : ""}` };
      });
      const names = data.sites.join(" + ");
      const c = listHtml(el, st, { title: `${names} list${data.sites.length > 1 ? "" : "s"}`, at: data.at, kinds: true, rows, allHave: `You have everything ${names} lists for this performer.`,
        note: `Their movies and shows (cast credits${data.sites.length > 1 ? ", the sites merged by title and year" : ""}). You have one when a group of yours has its ${esc(data.sites.join(" or "))} address.${data.sites.includes("IMDb") ? " IMDb lists only the titles sent to TheArmorer: press Credits To Armorer on their IMDb page to add theirs." : ""}${data.errs.length ? ` <span class="msb-err">${esc(data.errs.join("; "))}</span>` : ""}` });
      ctl && ctl.count && ctl.count(c.all ? `${fmtN(c.missing)} missing` : "");
    };
    const load = async () => {
      try {
        const i = await infoOf(pid);
        if (!live) return;
        if (!i.credits) { el.innerHTML = `<div class="msb-wrap"><div class="msb-empty">${(i.perf.real_ids || []).length ? "This performer has a stash-box link: their catalog is the Scenes tab." : "No TMDB, Filmycast or IMDb id on this performer."}</div></div>`; return; }
        el.innerHTML = `<div class="msb-wrap">${spin}</div>`;
        const srcs = [i.tid && ["TMDB", "tmdb", i.tid], i.fid && ["Filmycast", "filmycast", i.fid], i.iid && ["IMDb", "imdb", i.iid]].filter(Boolean);
        // IMDb's list is TheArmorer's (the titles sent to it); the other two are read from their sites
        const read = ([, mode, id]) => (mode === "imdb" ? op("armorer", { path: "moviedb/imdb/person", params: { id } }).then(imdbCredits) : op(mode, { person: id }));
        const [rs, g] = await Promise.all([Promise.allSettled(srcs.map(read)),
          gql(GRP_Q, { f: { url: { value: "themoviedb.org", modifier: "INCLUDES" }, OR: { url: { value: "filmycast.com", modifier: "INCLUDES" }, OR: { url: { value: "imdb.com/title/", modifier: "INCLUDES" } } } } })]);
        if (!live) return;
        const ok = rs.filter((x) => x.status === "fulfilled" && x.value).map((x) => x.value);
        const errs = rs.map((x, n) => (x.status === "rejected" ? `${srcs[n][0]}: ${x.reason && x.reason.message ? x.reason.message : x.reason}` : "")).filter(Boolean);
        if (!ok.length) throw new Error(errs.join("; ") || "nothing was listed");
        data = { scenes: creditsMerge(ok), have: addressHave((g && g.findGroups && g.findGroups.groups) || []), at: Date.now(), sites: srcs.map((x) => x[0]), errs };
        draw();
      } catch (e) { if (live) el.innerHTML = `<div class="msb-wrap"><div class="msb-empty msb-err">${esc(e.message)}</div></div>`; }
    };
    wire(el, st, draw, () => { data = null; el.innerHTML = `<div class="msb-wrap">${spin}</div>`; load(); });
    el.innerHTML = `<div class="msb-wrap">${spin}</div>`;
    load();
    return () => { live = false; };
  }

  // ── Registration with Performers Toolkit ─────────────────────────────────
  // `tab` is read each time the Catalog tab opens: the sub-tab is left out (an empty section with no sub-tab) for a performer
  // already known not to need it.
  const reg = (window.PerformersToolkitCatalogSections = window.PerformersToolkitCatalogSections || []);
  reg.push({ get tab() { return needs("leehee") ? "leehee" : ""; }, label: "Leehee", mount: mountLeehee });
  reg.push({ get tab() { return needs("credits") ? "credits" : ""; }, label: "Credits", mount: mountCredits });

  // the cheap reads start when a performer's page opens, so the sub-tabs are known by the time the Catalog tab is
  let lastPid = "";
  function watch() {
    const p = pidNow();
    if (p && p !== lastPid) { lastPid = p; infoOf(p).catch(() => {}); }
    if (!p) lastPid = "";
  }
  watch();
  setInterval(watch, 1000);
})();
