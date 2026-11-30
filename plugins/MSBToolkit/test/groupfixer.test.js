const test = require("node:test");
const assert = require("node:assert");
const { studioCounts, pickStudio, studioPlan, groupIdFrom, rowsFor } = require("../GroupFixer.js");

const A = { id: "1", name: "A" }, B = { id: "2", name: "B" };

test("studioCounts counts studios and scenes without one", () => {
  const c = studioCounts([{ studio: A }, { studio: A }, { studio: B }, { studio: null }]);
  assert.deepStrictEqual(c.studios, [{ id: "1", name: "A", count: 2 }, { id: "2", name: "B", count: 1 }]);
  assert.strictEqual(c.none, 1);
});
test("pickStudio picks the most common", () => {
  assert.deepStrictEqual(pickStudio(studioCounts([{ studio: A }, { studio: A }, { studio: B }])), { id: "1", name: "A" });
});
test("pickStudio is null on a tie", () => {
  assert.strictEqual(pickStudio(studioCounts([{ studio: A }, { studio: B }])), null);
});
test("pickStudio is null with no studios", () => {
  assert.strictEqual(pickStudio(studioCounts([{ studio: null }])), null);
  assert.strictEqual(pickStudio(studioCounts([])), null);
});
test("studioPlan sets an empty studio", () => {
  assert.strictEqual(studioPlan({ studio: null }, "1", false).set, true);
});
test("studioPlan keeps a different studio unless replace", () => {
  const p = studioPlan({ studio: { id: "2" } }, "1", false);
  assert.strictEqual(p.set, false);
  assert.match(p.reason, /Replace/);
  assert.strictEqual(studioPlan({ studio: { id: "2" } }, "1", true).set, true);
});
test("studioPlan does nothing for the same studio or no choice", () => {
  assert.strictEqual(studioPlan({ studio: { id: "1" } }, "1", true).set, false);
  assert.strictEqual(studioPlan({ studio: null }, "", false).set, false);
});

test("groupIdFrom", () => {
  assert.strictEqual(groupIdFrom("/groups/12"), "12");
  assert.strictEqual(groupIdFrom("/groups/12/scenes"), "12");
  assert.strictEqual(groupIdFrom("/groups"), "");
  assert.strictEqual(groupIdFrom("/performers/12"), "");
});

const eps = [{ season: 1, episode: 3, title: "Three" }, { season: 1, episode: 1, title: "One" }, { season: 2, episode: 1, title: "Again" }];
const scene = (id) => ({ id, title: "t" + id, studio: null, files: [{ basename: id + ".mp4" }] });
test("rowsFor preselects a listed guess", () => {
  const [r] = rowsFor([{ scene: scene("9"), guess: { season: 1, episode: 3 } }], eps);
  assert.strictEqual(r.guess, "1:3");
  assert.strictEqual(r.checked, true);
  assert.deepStrictEqual(r.options.map((o) => o.value), ["", "1:1", "1:3", "2:1"]);
});
test("rowsFor leaves no guess unchecked", () => {
  const [r] = rowsFor([{ scene: scene("9"), guess: null }], eps);
  assert.strictEqual(r.guess, "");
  assert.strictEqual(r.checked, false);
});
test("rowsFor ignores a guess not in the episode list", () => {
  const [r] = rowsFor([{ scene: scene("9"), guess: { season: 5, episode: 5 } }], eps);
  assert.strictEqual(r.guess, "");
  assert.strictEqual(r.checked, false);
});

const { tmdbTvId, episodeGuess, searchTexts } = require("../GroupFixer.js");
test("tmdbTvId reads the show id from a group's addresses", () => {
  assert.strictEqual(tmdbTvId(["https://filmycast.com/shows/tv-show/x", "https://www.themoviedb.org/tv/123-besharam"]), "123");
  assert.strictEqual(tmdbTvId(["https://www.themoviedb.org/movie/9-x"]), "");
  assert.strictEqual(tmdbTvId(null), "");
});
test("episodeGuess reads common episode patterns", () => {
  assert.deepStrictEqual(episodeGuess("Show.S05E04.1080p.mkv"), { season: 5, episode: 4 });
  assert.deepStrictEqual(episodeGuess("Show S05 E04"), { season: 5, episode: 4 });
  assert.deepStrictEqual(episodeGuess("Show 2x07"), { season: 2, episode: 7 });
  assert.deepStrictEqual(episodeGuess("Show - E07 - title"), { season: null, episode: 7 });
  assert.deepStrictEqual(episodeGuess("Show Ep 12"), { season: null, episode: 12 });
});
test("episodeGuess does not take resolutions, years or codecs", () => {
  assert.strictEqual(episodeGuess("Show 2024 1080p x264 WEB-DL"), null);
  assert.strictEqual(episodeGuess("Show 720p"), null);
  assert.strictEqual(episodeGuess(""), null);
});
test("searchTexts: the name and each alias, punctuation removed, once", () => {
  assert.deepStrictEqual(searchTexts({ name: "Besharam: The Show", aliases: "Shameless, besharam the show ,Ek Aur" }), ["Besharam The Show", "Shameless", "Ek Aur"]);
  assert.deepStrictEqual(searchTexts({ name: "X", aliases: "0" }), ["X"]);
});
test("rowsFor takes the only season for a guess without one", () => {
  const one = [{ season: 1, episode: 7, title: "Seven" }];
  const [r] = rowsFor([{ scene: scene("1"), guess: { season: null, episode: 7 } }], one);
  assert.strictEqual(r.guess, "1:7");
  const two = [...one, { season: 2, episode: 7, title: "Other" }];
  const [q] = rowsFor([{ scene: scene("1"), guess: { season: null, episode: 7 } }], two);
  assert.strictEqual(q.guess, "");
});

const { pageUrl, pageState } = require("../GroupFixer.js");
test("pageUrl", () => {
  assert.strictEqual(pageUrl("12", "performers"), "/grouptoolkit?group=12&tab=performers");
  assert.strictEqual(pageUrl("12"), "/grouptoolkit?group=12&tab=review");
  assert.strictEqual(pageUrl("12", "studio"), "/grouptoolkit?group=12&tab=review");
  assert.strictEqual(pageUrl(""), "/grouptoolkit");
});
test("pageState reads the group and tab from the address", () => {
  assert.deepStrictEqual(pageState("?group=12&tab=scenes"), { group: "12", tab: "scenes" });
  assert.deepStrictEqual(pageState("?group=12"), { group: "12", tab: "review" });
  assert.deepStrictEqual(pageState("?group=x&tab=nope"), { group: "", tab: "groups" });
  assert.deepStrictEqual(pageState(""), { group: "", tab: "groups" });
});

const { scenePlan } = require("../GroupFixer.js");
const grp = { id: "7", name: "Besharam" };
const ep = { season: 1, episode: 3, title: "Three", date: "2024-05-15", overview: "Plot.", url: "https://www.themoviedb.org/tv/123/season/1/episode/3" };
const mk = (o) => ({ id: "1", urls: [], date: null, details: "", groups: [], ...o });
test("scenePlan appends the episode address and keeps the other urls", () => {
  const p = scenePlan(mk({ urls: ["https://a.example/x"] }), grp, ep);
  assert.deepStrictEqual(p.fields.urls, ["https://a.example/x", ep.url]);
  assert.strictEqual(p.join, true);
});
test("scenePlan adds nothing already there", () => {
  const p = scenePlan(mk({ urls: ["https://www.themoviedb.org/tv/123-besharam/season/1/episode/3"], date: "2020-01-01", details: "mine", groups: [{ group: { id: "7" } }] }), grp, ep);
  assert.deepStrictEqual(p.fields, {});
  assert.strictEqual(p.join, false);
});
test("scenePlan fills a missing date and empty details only", () => {
  const p = scenePlan(mk(), grp, ep);
  assert.strictEqual(p.fields.date, "2024-05-15");
  assert.strictEqual(p.fields.details, "Besharam:S01:E03:Three\n\nPlot.");
  const q = scenePlan(mk({ date: "2020-01-01", details: "mine" }), grp, ep);
  assert.strictEqual(q.fields.date, undefined);
  assert.strictEqual(q.fields.details, undefined);
});
test("scenePlan: a year-only scene date counts as missing", () => {
  assert.strictEqual(scenePlan(mk({ date: "2020" }), grp, ep).fields.date, "2024-05-15");
});
test("scenePlan with no episode only joins the group", () => {
  const p = scenePlan(mk(), grp, null);
  assert.deepStrictEqual(p.fields, {});
  assert.strictEqual(p.join, true);
});

const { groupDiff, episodeCounts, tmdbTitleOf, normEpisodes } = require("../GroupFixer.js");
const title = { kind: "tv", id: "123", name: "Besharam", aliases: "Shameless", date: "2024-05-01", synopsis: "Plot", url: "https://www.themoviedb.org/tv/123" };
const byField = (d) => Object.fromEntries(d.map((x) => [x.field, x.state]));
test("tmdbTitleOf reads kind and id from a group's addresses", () => {
  assert.deepStrictEqual(tmdbTitleOf(["https://x.example", "https://www.themoviedb.org/tv/123-besharam"]), { kind: "tv", id: "123" });
  assert.deepStrictEqual(tmdbTitleOf(["https://www.themoviedb.org/movie/9"]), { kind: "movie", id: "9" });
  assert.strictEqual(tmdbTitleOf(["https://filmycast.com/shows/tv-show/x"]), null);
});
test("groupDiff: empty fields fill, equal are same, different differ", () => {
  const d = byField(groupDiff({ date: "", synopsis: "Plot", aliases: "Other", urls: [] }, title));
  assert.deepStrictEqual(d, { date: "fill", synopsis: "same", aliases: "differs", urls: "fill" });
});
test("groupDiff: a group address with the same TMDB id (slug aside) is same", () => {
  const d = byField(groupDiff({ date: "2024-05-01", synopsis: "Plot", aliases: "Shameless", urls: ["https://www.themoviedb.org/tv/123-besharam"] }, title));
  assert.deepStrictEqual(d, { date: "same", synopsis: "same", aliases: "same", urls: "same" });
});
test("groupDiff leaves out what TMDB lacks", () => {
  const d = groupDiff({ date: "", synopsis: "", aliases: "", urls: ["https://www.themoviedb.org/tv/123"] }, { ...title, date: "", synopsis: "", aliases: "" });
  assert.deepStrictEqual(d.map((x) => x.field), ["urls"]);
});
test("normEpisodes reads TheArmorer's episode shape", () => {
  assert.deepStrictEqual(normEpisodes([{ season: 1, episode: 2, name: "Two", date: "2024-05-08", synopsis: "S", url: "u" }]),
    [{ season: 1, episode: 2, title: "Two", date: "2024-05-08", overview: "S", url: "u" }]);
});
test("normEpisodes: IMDb's stand-in name for an episode without a title (\"Episode #1.2\") is no title", () => {
  const out = normEpisodes([{ season: 1, episode: 2, name: "Episode #1.2", url: "u" }, { season: 1, episode: 3, name: "Episode 3", url: "v" }, { season: 1, episode: 4, name: " episode #1.4 ", url: "w" }]);
  assert.deepStrictEqual(out.map((e) => e.title), ["", "Episode 3", ""]);
  assert.deepStrictEqual(scenePlan({ urls: [], details: "", date: "" }, { id: "1", name: "Babuji" }, out[0]).fields.details, "Babuji:S01:E02");
});
test("episodeCounts counts scenes by episode address", () => {
  const eps = [{ season: 1, episode: 1, title: "One", url: "https://www.themoviedb.org/tv/123/season/1/episode/1" },
    { season: 1, episode: 2, title: "Two", url: "https://www.themoviedb.org/tv/123/season/1/episode/2" }];
  const scenes = [{ urls: ["https://www.themoviedb.org/tv/123-besharam/season/1/episode/1"] }, { urls: ["https://www.themoviedb.org/tv/123/season/1/episode/1"] }, { urls: [] }];
  assert.deepStrictEqual(episodeCounts(eps, scenes).map((e) => e.scenes), [2, 0]);
});

const { performerPlan } = require("../GroupFixer.js");
test("performerPlan adds only the new performers and keeps the current ones", () => {
  assert.deepStrictEqual(performerPlan({ performers: [{ id: "1" }] }, ["1", "2"]), { performer_ids: ["1", "2"] });
});
test("performerPlan is null when nothing is new", () => {
  assert.strictEqual(performerPlan({ performers: [{ id: "1" }, { id: "2" }] }, ["2", "1"]), null);
  assert.strictEqual(performerPlan({ performers: [] }, []), null);
});
test("performerPlan never removes and ignores duplicates", () => {
  assert.deepStrictEqual(performerPlan({ performers: [{ id: "5" }] }, ["2", "2", "3"]), { performer_ids: ["5", "2", "3"] });
});

const { undoPlan } = require("../GroupFixer.js");
test("undoPlan removes only the address the run added and keeps later urls", () => {
  const w = { id: "1", urls: ["a"], addedUrl: "EP", wroteDate: "", wroteDetails: "" };
  assert.deepStrictEqual(undoPlan({ urls: ["a", "EP", "later"], date: "2020-01-01", details: "mine" }, w), { urls: ["a", "later"] });
});
test("undoPlan puts a date or details back only while they are still what the run wrote", () => {
  const w = { id: "1", urls: [], addedUrl: "", wroteDate: "2024-05-15", wroteDetails: "X", was: { date: "", details: "" } };
  assert.deepStrictEqual(undoPlan({ urls: [], date: "2024-05-15", details: "X" }, w), { date: null, details: null });
  assert.deepStrictEqual(undoPlan({ urls: [], date: "2021-01-01", details: "edited" }, w), {});
});
test("undoPlan has nothing to do when the address is already gone", () => {
  assert.deepStrictEqual(undoPlan({ urls: ["a"], date: "", details: "" }, { id: "1", addedUrl: "EP", wroteDate: "", wroteDetails: "" }), {});
});
test("groupDiff offers a date only when it is a full date", () => {
  const d = groupDiff({ date: "", synopsis: "", aliases: "", urls: [] }, { ...title, date: "2024-05" });
  assert.ok(!d.some((x) => x.field === "date"));
});

const { isGenericName, groupNeeds, needCounts, recommend, isDefaultCover } = require("../GroupFixer.js");
const SUF = ["-Actress", "-Actor"];
test("isGenericName: a name ending in a placeholder suffix", () => {
  assert.strictEqual(isGenericName("WebSeries-Actress", SUF), true);
  assert.strictEqual(isGenericName("indian-actress", SUF), true);
  assert.strictEqual(isGenericName("Korean-Actor", SUF), true);
  assert.strictEqual(isGenericName("Actress Jones", SUF), false);
  assert.strictEqual(isGenericName("Tamannaah Bhatia", SUF), false);
  assert.strictEqual(isGenericName("X", []), false);
});
test("isDefaultCover", () => {
  assert.strictEqual(isDefaultCover("http://x/group/3/frontimage?t=1&default=true"), true);
  assert.strictEqual(isDefaultCover("http://x/group/3/frontimage?t=1"), false);
  assert.strictEqual(isDefaultCover(""), true);
});
const U = { id: "9", name: "Ullu" };
const full = { id: "1", name: "G", date: "2024-01-01", synopsis: "s", urls: ["https://www.themoviedb.org/tv/5"], front_image_path: "http://x/f?t=1", studio: U,
  scenes: [{ id: "a", studio: U, performers: [{ id: "1", name: "Real One" }], urls: ["https://www.themoviedb.org/tv/5/season/1/episode/1"] }] };
test("groupNeeds: a complete group needs nothing", () => {
  const n = groupNeeds(full, SUF);
  assert.deepStrictEqual(n.keys, []);
});
test("groupNeeds lists what a group lacks", () => {
  const g = { id: "2", name: "G", date: "", synopsis: "", urls: [], front_image_path: "http://x/f?default=true", studio: null,
    scenes: [{ id: "a", studio: U, performers: [], urls: [] }, { id: "b", studio: U, performers: [{ id: "7", name: "WebSeries-Actress" }], urls: [] }] };
  const n = groupNeeds(g, SUF);
  assert.deepStrictEqual(n.keys, ["studio", "date", "synopsis", "link", "cover", "noperf", "generic"]);
  assert.deepStrictEqual(n.studioPick, { id: "9", name: "Ullu", count: 2, total: 2 });
  assert.strictEqual(n.noperf, 1);
  assert.strictEqual(n.generic, 1);
});
test("groupNeeds: scenes without an episode address count only for a TMDB show", () => {
  const g = { ...full, scenes: [{ id: "a", studio: U, performers: [{ id: "1", name: "R" }], urls: [] }] };
  const n = groupNeeds(g, SUF);
  assert.deepStrictEqual(n.keys, ["noep"]);
  assert.strictEqual(n.noep, 1);
  assert.deepStrictEqual(groupNeeds({ ...g, urls: ["https://www.themoviedb.org/movie/5"] }, SUF).keys, []);
});
test("groupNeeds: a group with no scenes", () => {
  assert.deepStrictEqual(groupNeeds({ ...full, scenes: [] }, SUF).keys, ["noscenes"]);
});
test("needCounts counts groups per need, and any", () => {
  const c = needCounts([{ needs: { keys: ["studio", "date"] } }, { needs: { keys: ["studio"] } }, { needs: { keys: [] } }]);
  assert.strictEqual(c.all, 3);
  assert.strictEqual(c.needs, 2);
  assert.strictEqual(c.studio, 2);
  assert.strictEqual(c.date, 1);
  assert.strictEqual(c.link, 0);
});
test("recommend turns needs into actions", () => {
  const r = recommend({ keys: ["studio", "date", "noperf"], studioPick: { id: "9", name: "Ullu", count: 2, total: 2 }, noperf: 3, generic: 0, noep: 0 });
  assert.deepStrictEqual(r.map((x) => x.act), ["studio:9", "tab:review", "tab:performers"]);
  assert.match(r[0].text, /Ullu/);
  assert.match(r[2].text, /3 scenes/);
});
test("recommend: date and synopsis are one metadata recommendation; a tied studio goes to the Studio tab", () => {
  const r = recommend({ keys: ["studio", "date", "synopsis", "link"], studioPick: null, noperf: 0, generic: 0, noep: 0 });
  assert.deepStrictEqual(r.map((x) => x.act), ["tab:review", "tab:review"]);
});
test("performerPlan can take placeholders off a scene that gets real cast", () => {
  assert.deepStrictEqual(performerPlan({ performers: [{ id: "7" }, { id: "1" }] }, ["2"], ["7"]), { performer_ids: ["1", "2"] });
  // a scene that already has the real performer loses only the placeholder
  assert.deepStrictEqual(performerPlan({ performers: [{ id: "7" }, { id: "2" }] }, ["2"], ["7"]), { performer_ids: ["2"] });
  // no real performer for this scene: the placeholder stays
  assert.strictEqual(performerPlan({ performers: [{ id: "7" }] }, [], ["7"]), null);
});
test("groupDiff offers a cover when the group has none", () => {
  const t2 = { ...title, image: "https://image.tmdb.org/p.jpg" };
  const d = groupDiff({ date: "2024-05-01", synopsis: "Plot", aliases: "Shameless", urls: [title.url], front_image_path: "http://x/f?default=true" }, t2);
  assert.strictEqual(d.find((x) => x.field === "front_image").state, "fill");
  const e = groupDiff({ date: "", synopsis: "", aliases: "", urls: [], front_image_path: "http://x/f?t=2" }, t2);
  assert.ok(!e.some((x) => x.field === "front_image"));
});

const { siteLinks, titleFor, sceneChanges, studioRow } = require("../GroupFixer.js");
test("siteLinks: which of the sites a group's addresses name", () => {
  assert.deepStrictEqual(siteLinks(["https://www.themoviedb.org/tv/5", "https://x.example"]), { tmdb: true, imdb: false, kinorium: false, filmycast: false });
  assert.deepStrictEqual(siteLinks(["https://en.kinorium.com/123456/"]), { tmdb: false, imdb: false, kinorium: true, filmycast: false });
  assert.deepStrictEqual(siteLinks(["https://filmycast.com/shows/tv-show/x-2025"]), { tmdb: false, imdb: false, kinorium: false, filmycast: true });
  assert.deepStrictEqual(siteLinks(null), { tmdb: false, imdb: false, kinorium: false, filmycast: false });
});
test("groupNeeds: a Kinorium or Filmycast address is a link", () => {
  const base = { id: "1", name: "G", date: "2024-01-01", synopsis: "s", front_image_path: "http://x/f?t=1", studio: U, scenes: [{ id: "a", studio: U, performers: [{ id: "1", name: "R" }], urls: [] }] };
  assert.deepStrictEqual(groupNeeds({ ...base, urls: ["https://en.kinorium.com/123/"] }, SUF).keys, []);
  assert.deepStrictEqual(groupNeeds({ ...base, urls: ["https://filmycast.com/shows/movie/x"] }, SUF).keys, []);
  assert.deepStrictEqual(groupNeeds({ ...base, urls: ["https://imdb.com/title/tt1"] }, SUF).keys, ["link"]);
});
test("titleFor fills the pattern", () => {
  assert.strictEqual(titleFor("{group} S{s}E{e}", "Besharam", { season: 1, episode: 3 }), "Besharam S01E03");
  assert.strictEqual(titleFor("{group} S{s}E{e}", "Besharam", { season: null, episode: 3 }), "Besharam E03");
  assert.strictEqual(titleFor("{group} S{s}E{e} - {title}", "Besharam", { season: 1, episode: 3, title: "Three" }), "Besharam S01E03 - Three");
  assert.strictEqual(titleFor("{group} S{s}E{e} - {title}", "Besharam", { season: 1, episode: 3 }), "Besharam S01E03");
  assert.strictEqual(titleFor("{group} S{s}E{e}", "Besharam", null), "");
  assert.strictEqual(titleFor("", "Besharam", { season: 1, episode: 3 }), "");
});
test("sceneChanges adds a consistent title and organized on top of the episode plan", () => {
  const sc = mk({ title: "besharam.s01e03.720p", organized: false, groups: [{ group: { id: "7" } }] });
  const c = sceneChanges(sc, grp, ep, { pattern: "{group} S{s}E{e}", organized: true });
  assert.strictEqual(c.fields.title, "Besharam S01E03");
  assert.strictEqual(c.fields.organized, true);
  assert.strictEqual(c.join, false);
  assert.ok(c.fields.urls);
});
test("sceneChanges leaves a title that is already right, and an organized scene, alone", () => {
  const sc = mk({ title: "Besharam S01E03", organized: true, urls: [ep.url], date: "2020-01-01", details: "d", groups: [{ group: { id: "7" } }] });
  assert.deepStrictEqual(sceneChanges(sc, grp, ep, { pattern: "{group} S{s}E{e}", organized: true }).fields, {});
});
test("sceneChanges: with no episode the title comes from the file name's numbers, or not at all", () => {
  const sc = mk({ title: "x", groups: [{ group: { id: "7" } }] });
  assert.strictEqual(sceneChanges(sc, grp, null, { pattern: "{group} S{s}E{e}", se: { season: null, episode: 4 } }).fields.title, "Besharam E04");
  assert.deepStrictEqual(sceneChanges(sc, grp, null, { pattern: "{group} S{s}E{e}" }).fields, {});
  assert.deepStrictEqual(sceneChanges(sc, grp, null, {}).fields, {});
});
test("undoPlan puts a title and organized back only while they are what the run wrote", () => {
  const w = { id: "1", addedUrl: "", wroteDate: "", wroteDetails: "", wroteTitle: "New", wroteOrganized: true, was: { title: "old" } };
  assert.deepStrictEqual(undoPlan({ urls: [], title: "New", organized: true }, w), { title: "old", organized: false });
  assert.deepStrictEqual(undoPlan({ urls: [], title: "Edited", organized: false }, w), {});
});
test("studioRow: what the scenes say about the group's studio", () => {
  const two = [{ studio: A }, { studio: A }, { studio: B }];
  assert.deepStrictEqual(studioRow({ studio: null }, two), { field: "studio", now: "", state: "fill", pick: "1", there: "A", note: "2 of 3 scenes", options: [{ id: "1", name: "A", count: 2 }, { id: "2", name: "B", count: 1 }] });
  assert.strictEqual(studioRow({ studio: null }, [{ studio: A }, { studio: B }]).state, "choose");
  assert.strictEqual(studioRow({ studio: null }, [{ studio: A }, { studio: B }]).pick, "");
  assert.strictEqual(studioRow({ studio: { id: "2", name: "B" } }, two).state, "differs");
  assert.strictEqual(studioRow({ studio: { id: "1", name: "A" } }, two), null);
  assert.strictEqual(studioRow({ studio: null }, [{ studio: null }]), null);
});
test("groupDiff offers the title's name only when the group's differs", () => {
  const d = groupDiff({ name: "besharam", date: "2024-05-01", synopsis: "Plot", aliases: "Shameless", urls: [title.url] }, title);
  assert.deepStrictEqual(d.find((x) => x.field === "name"), { field: "name", now: "besharam", there: "Besharam", state: "differs" });
  assert.ok(!groupDiff({ name: "Besharam", urls: [] }, title).some((x) => x.field === "name"));
});

const { linkKey, matchSources } = require("../GroupFixer.js");
test("linkKey: one comparable key per site address", () => {
  assert.strictEqual(linkKey("https://www.themoviedb.org/tv/123-besharam/season/1"), "tmdb:tv/123");
  assert.strictEqual(linkKey("https://filmycast.com/shows/tv-show/Chhu-Le-Zara-2025/?x=1"), "fc:tv-show/chhu-le-zara-2025");
  assert.strictEqual(linkKey("https://en.kinorium.com/555/"), "ki:555");
  assert.strictEqual(linkKey("https://filmycast.com/anamika-singh"), "");
  assert.strictEqual(linkKey("https://x.example"), "");
});
test("matchSources: the sites a group's addresses can be read from, TMDB first", () => {
  assert.deepStrictEqual(matchSources(["https://filmycast.com/shows/tv-show/x-2025", "https://www.themoviedb.org/tv/5-x", "https://en.kinorium.com/9/"]),
    [{ site: "tmdb", kind: "tv", id: "5" }, { site: "filmycast", url: "https://filmycast.com/shows/tv-show/x-2025" }]);
  assert.deepStrictEqual(matchSources(["https://en.kinorium.com/9/"]), []);
});
test("groupDiff: a Filmycast title's address is a link of its own", () => {
  const ft = { name: "X", url: "https://filmycast.com/shows/tv-show/x-2025", date: "", synopsis: "", aliases: "" };
  assert.strictEqual(groupDiff({ urls: ["https://www.themoviedb.org/tv/5"] }, ft).find((d) => d.field === "urls").state, "fill");
  assert.strictEqual(groupDiff({ urls: ["https://www.filmycast.com/shows/tv-show/X-2025/"] }, ft).find((d) => d.field === "urls").state, "same");
});

const { episodePart } = require("../GroupFixer.js");
test("episodePart: what a file name says after the episode number", () => {
  assert.strictEqual(episodePart("Secrets Of A Nympho S01 E01 (2022).mp4"), "");
  assert.strictEqual(episodePart("Secrets Of A Nympho S01 E01 (2022)-2.mp4"), "Clip 2");
  assert.strictEqual(episodePart("Secrets of a Nympho S01E01 Sex Scene 3.mp4"), "Sex Scene 3");
  assert.strictEqual(episodePart("Show E01.mkv"), "");
  assert.strictEqual(episodePart("Show E01-1.mkv"), "Clip 1");
  assert.strictEqual(episodePart("Show E02-scene2.mp4"), "Scene 2");
  assert.strictEqual(episodePart("Show.S01E03.720p.WEB-DL.x264.AAC.mp4"), "");
  assert.strictEqual(episodePart("Show S01E03 [Uncut] 1080p - Part 2"), "Part 2");
  assert.strictEqual(episodePart("No episode here.mp4"), "");
  assert.strictEqual(episodePart(""), "");
});
test("titleFor: {part} is kept, and dropped with its separator when there is none", () => {
  const P = "{group} S{s}E{e} - {part}";
  assert.strictEqual(titleFor(P, "Secrets of a Nympho", { season: 1, episode: 1, part: "" }), "Secrets of a Nympho S01E01");
  assert.strictEqual(titleFor(P, "Secrets of a Nympho", { season: 1, episode: 1, part: "Clip 2" }), "Secrets of a Nympho S01E01 - Clip 2");
  assert.strictEqual(titleFor(P, "X", { season: null, episode: 2, part: "Scene 2" }), "X E02 - Scene 2");
  assert.strictEqual(titleFor("{group} S{s}E{e} - {title} - {part}", "X", { season: 1, episode: 2, title: "Two", part: "Clip 1" }), "X S01E02 - Two - Clip 1");
  assert.strictEqual(titleFor("{group} S{s}E{e} - {title} - {part}", "X", { season: 1, episode: 2, part: "Clip 1" }), "X S01E02 - Clip 1");
});
test("sceneChanges: a clip keeps its part; the episode's own title is not a part", () => {
  const sc = mk({ title: "x", urls: [ep.url], date: "2020-01-01", details: "d", groups: [{ group: { id: "7" } }] });
  const P = "{group} S{s}E{e} - {part}";
  assert.strictEqual(sceneChanges(sc, grp, ep, { pattern: P, part: "Clip 2" }).fields.title, "Besharam S01E03 - Clip 2");
  assert.strictEqual(sceneChanges(sc, grp, ep, { pattern: P, part: "" }).fields.title, "Besharam S01E03");
  assert.strictEqual(sceneChanges(sc, grp, ep, { pattern: P, part: "three" }).fields.title, "Besharam S01E03");
  assert.strictEqual(sceneChanges(sc, grp, null, { pattern: P, se: { season: null, episode: 4 }, part: "Scene 2" }).fields.title, "Besharam E04 - Scene 2");
});

const { scenePart } = require("../GroupFixer.js");
test("scenePart: the title is read first, the file name only when the title has no episode number", () => {
  assert.strictEqual(scenePart("E01-3", "E01-3 sometext.mp4", ["Show"]), "Clip 3");
  assert.strictEqual(scenePart("", "E01-2.mp4", ["Show"]), "Clip 2");
  assert.strictEqual(scenePart("Some words", "Show E02-scene2.mp4", ["Show"]), "Scene 2");
  assert.strictEqual(scenePart("Show S01E01 - Clip 3", "junk E01 other.mp4", ["Show"]), "Clip 3");
  assert.strictEqual(scenePart("Show S01E01", "Show S01E01-2.mp4", ["Show"]), "Clip 2");
  assert.strictEqual(scenePart("Show S01E01", "Show S01 E01 (2022).mp4", ["Show"]), "");
});
test("scenePart: with no episode number anywhere it is what the name says besides the group's name", () => {
  const names = ["My Movie", "Mi Pelicula"];
  assert.strictEqual(scenePart("My Movie (2020)-2", "x.mp4", names), "Clip 2");
  assert.strictEqual(scenePart("My Movie", "x.mp4", names), "");
  assert.strictEqual(scenePart("my.movie 2020 720p", "x.mp4", names), "");
  assert.strictEqual(scenePart("", "My.Movie.2020.720p.Scene 3.mp4", names), "Scene 3");
  assert.strictEqual(scenePart("Behind the scenes", "", names), "Behind The Scenes");
  assert.strictEqual(scenePart("Mi Pelicula - 2", "", names), "Clip 2");
  assert.strictEqual(scenePart("My Movie - Clip 2", "whatever.mp4", names), "Clip 2");
  assert.strictEqual(scenePart("", "", names), "");
});
test("titleFor: a scene with no episode number is the group and its part", () => {
  const P = "{group} S{s}E{e} - {part}";
  assert.strictEqual(titleFor(P, "My Movie", { season: null, episode: null, part: "Clip 2" }), "My Movie - Clip 2");
  assert.strictEqual(titleFor(P, "My Movie", { season: null, episode: null, part: "" }), "My Movie");
  assert.strictEqual(titleFor("{group} S{s}E{e} - {title} - {part}", "My Movie", { season: null, episode: null, part: "Scene 3" }), "My Movie - Scene 3");
  assert.strictEqual(titleFor(P, "My Movie", null), "");
});
test("sceneChanges: a movie's scenes are renamed too", () => {
  const sc = mk({ title: "x", groups: [{ group: { id: "7" } }] });
  const P = "{group} S{s}E{e} - {part}", none = { season: null, episode: null };
  assert.strictEqual(sceneChanges(sc, grp, null, { pattern: P, se: none, part: "Scene 3" }).fields.title, "Besharam - Scene 3");
  assert.strictEqual(sceneChanges(sc, grp, null, { pattern: P, se: none, part: "" }).fields.title, "Besharam");
  assert.deepStrictEqual(sceneChanges(mk({ title: "Besharam", groups: [{ group: { id: "7" } }] }), grp, null, { pattern: P, se: none, part: "" }).fields, {});
});

// ── IMDb (titles sent to TheArmorer from the IMDb page) ─────────────────────
const { imdbTitleId, epKey, episodeOf, autoMatch, hasEpisode } = require("../GroupFixer.js");
const SHOW = "https://www.imdb.com/title/tt1234567/", EP1 = "https://www.imdb.com/title/tt2000001/", EP2 = "https://m.imdb.com/de/title/tt2000002/?ref_=x";
const TMDB_EP = "https://www.themoviedb.org/tv/123-x/season/1/episode/3";
test("an IMDb title address has an id, a name address and other hosts do not", () => {
  assert.strictEqual(imdbTitleId(EP2), "tt2000002");
  for (const bad of ["https://www.imdb.com/name/nm0000001/", "https://evil.example/title/tt1234567/", "https://imdb.com.evil.example/title/tt1234567/", ""]) assert.strictEqual(imdbTitleId(bad), "");
});
test("epKey reads TMDB episodes and IMDb titles", () => {
  assert.strictEqual(epKey(TMDB_EP), "tv/123/s1e3");
  assert.strictEqual(epKey(EP1), "imdb:tt2000001");
  assert.strictEqual(epKey("https://filmycast.com/shows/tv-show/x-2025"), "");
});
test("IMDb counts as a link and is read after TMDB, before Filmycast", () => {
  const urls = ["https://filmycast.com/shows/tv-show/x-2025", SHOW, "https://www.themoviedb.org/tv/123"];
  assert.deepStrictEqual(matchSources(urls).map((s) => s.site), ["tmdb", "imdb", "filmycast"]);
  assert.deepStrictEqual(matchSources([SHOW])[0], { site: "imdb", id: "tt1234567", url: SHOW });
  assert.strictEqual(linkKey(SHOW), "imdb:tt1234567");
  assert.strictEqual(siteLinks([SHOW]).imdb, true);
  assert.strictEqual(siteLinks(["https://www.imdb.com/name/nm0000001/"]).imdb, false);
});
test("scenePlan adds an IMDb episode address once", () => {
  const ep = { season: 1, episode: 1, title: "One", date: "2019-09-13", overview: "s", url: EP1 }, g = { id: "9", name: "Charmsukh" };
  assert.deepStrictEqual(scenePlan({ urls: ["https://x.example/a"], groups: [] }, g, ep).fields.urls, ["https://x.example/a", EP1]);
  assert.strictEqual("urls" in scenePlan({ urls: ["https://m.imdb.com/title/tt2000001/"], date: "2019-09-13", details: "d", groups: [] }, g, ep).fields, false);
  assert.deepStrictEqual(scenePlan({ urls: [SHOW], date: "2019-09-13", details: "d", groups: [] }, g, ep).fields.urls, [SHOW, EP1]);
});
test("episodeCounts and episodeOf work on IMDb addresses", () => {
  const eps = [{ season: 1, episode: 1, title: "One", url: EP1 }, { season: 1, episode: 2, title: "Two", url: "https://www.imdb.com/title/tt2000002/" }];
  assert.deepStrictEqual(episodeCounts(eps, [{ urls: [EP2] }, { urls: [EP2, "x"] }]).map((e) => e.scenes), [0, 2]);
  assert.deepStrictEqual(episodeOf(EP2, eps), { season: 1, episode: 2 });
  assert.deepStrictEqual(episodeOf(TMDB_EP, []), { season: 1, episode: 3 });
  assert.strictEqual(episodeOf(SHOW, eps), null);
});
test("an IMDb show's scenes need an episode only when the series is known, and the show's own address is not an episode", () => {
  const g = { studio: { id: "1" }, date: "2019-09-13", synopsis: "s", urls: [SHOW], front_image_path: "/x.jpg",
    scenes: [{ performers: [{ name: "A" }], urls: [EP1], studio: { id: "1", name: "S" } }, { performers: [{ name: "A" }], urls: [SHOW], studio: { id: "1", name: "S" } }, { performers: [{ name: "A" }], urls: [], studio: { id: "1", name: "S" } }] };
  assert.strictEqual(groupNeeds(g, []).noep, 0);
  assert.strictEqual(groupNeeds(g, [], new Set(["tt7654321"])).noep, 0);
  const n = groupNeeds(g, [], new Set(["tt1234567"]));
  assert.strictEqual(n.noep, 2);
  assert.ok(n.keys.includes("noep") && !n.keys.includes("link"));
});
test("a TMDB show counts its scenes without an episode exactly as before: an IMDb address on a scene is not its episode", () => {
  const g = { studio: { id: "1" }, date: "2019-09-13", synopsis: "s", urls: ["https://www.themoviedb.org/tv/123"], front_image_path: "/x.jpg",
    scenes: [{ performers: [{ name: "A" }], urls: [TMDB_EP] }, { performers: [{ name: "A" }], urls: [EP1] }, { performers: [{ name: "A" }], urls: [SHOW] }, { performers: [{ name: "A" }], urls: [] }] };
  assert.strictEqual(groupNeeds(g, []).noep, 3);
  assert.strictEqual(groupNeeds(g, [], new Set(["tt1234567"])).noep, 3);
});
test("hasEpisode: which addresses say a scene's episode depends on what the group is linked to", () => {
  const tmdb = ["https://www.themoviedb.org/tv/123"], both = [...tmdb, SHOW];
  assert.strictEqual(hasEpisode([TMDB_EP], tmdb), true);
  assert.strictEqual(hasEpisode([EP1], tmdb), false);                 // a TMDB show: TMDB episode addresses only
  assert.strictEqual(hasEpisode([SHOW], tmdb), false);
  assert.strictEqual(hasEpisode([EP1], [SHOW]), true);                // a series sent from IMDb: a title address that is not its own
  assert.strictEqual(hasEpisode([SHOW], [SHOW]), false);
  assert.strictEqual(hasEpisode([TMDB_EP], [SHOW]), false);
  assert.strictEqual(hasEpisode([EP1], both), true);                  // linked to both: either kind
  assert.strictEqual(hasEpisode([TMDB_EP], both), true);
  assert.strictEqual(hasEpisode([SHOW], both), false);
  assert.strictEqual(hasEpisode([EP1], [], "tt1234567"), true);       // no link yet, the match read is an IMDb series
  assert.strictEqual(hasEpisode([SHOW], [], "tt1234567"), false);
  assert.strictEqual(hasEpisode([EP1], []), false);
  assert.strictEqual(hasEpisode(null, null), false);
});
test("undo takes out the IMDb episode address a save added and leaves the rest", () => {
  const live = { urls: ["https://x.example/a", EP1, SHOW], date: "2019-09-13", details: "d" };
  assert.deepStrictEqual(undoPlan(live, { addedUrl: EP1 }), { urls: ["https://x.example/a", SHOW] });
  assert.deepStrictEqual(undoPlan({ ...live, urls: [SHOW] }, { addedUrl: EP1 }), {});
});
test("a match by name is taken only when exactly one title across the sites has the name", () => {
  const t = { site: "tmdb", kind: "tv", id: "5", name: "Charmsukh" }, i = { site: "imdb", kind: "tv", id: "tt1234567", name: "Charm Sukh", exact: true };
  assert.strictEqual(autoMatch([t, { site: "tmdb", kind: "tv", id: "6", name: "Other" }], "charmsukh"), t);
  assert.strictEqual(autoMatch([i], "Something else"), i);
  assert.strictEqual(autoMatch([t, i], "Charmsukh"), null);
  assert.strictEqual(autoMatch([{ site: "tmdb", kind: "tv", id: "6", name: "Other" }], "Charmsukh"), null);
  assert.strictEqual(autoMatch([], "Charmsukh"), null);
});
const { pickValue, pickSource } = require("../GroupFixer.js");
test("a search row becomes a button value and back", () => {
  assert.strictEqual(pickValue({ site: "tmdb", kind: "tv", id: "5" }), "tmdb:tv:5");
  assert.strictEqual(pickValue({ kind: "movie", id: "7" }), "tmdb:movie:7");
  assert.deepStrictEqual(pickSource("tmdb:movie:7"), { site: "tmdb", kind: "movie", id: "7" });
  assert.deepStrictEqual(pickSource(pickValue({ site: "imdb", kind: "tv", id: "tt1234567" })), { site: "imdb", id: "tt1234567", url: "https://www.imdb.com/title/tt1234567/" });
  assert.deepStrictEqual(pickSource("tv:5"), { site: "tmdb", kind: "tv", id: "5" });
  assert.strictEqual(pickSource("imdb:tv:https://evil.example/"), null);
});
const { notSent } = require("../GroupFixer.js");
test("TheArmorer's own sentence is kept when a title was never sent to it", () => {
  assert.strictEqual(notSent("TheArmorer answered 404: Not sent to TheArmorer yet: open it on IMDb and press To Armorer."), "Not sent to TheArmorer yet: open it on IMDb and press To Armorer.");
  assert.strictEqual(notSent("TheArmorer is not answering at http://127.0.0.1:9876 (refused)"), "");
  assert.strictEqual(notSent("TheArmorer answered 502: TMDB"), "");
});
const { nameMatch } = require("../GroupFixer.js");
const BABUJI = { name: "Babuji", aliases: "Ristey,Sasura" };
const named = (title, file, extra) => ({ title, files: file ? [{ basename: file }] : [], ...(extra || {}) });
test("a found scene carries the group's name when its own title or file name has it as whole words", () => {
  assert.deepStrictEqual(nameMatch(named("Babuji S01 E01 (2023)", "x.mp4"), BABUJI), { by: "name", text: "Babuji" });
  assert.deepStrictEqual(nameMatch(named("BabuJi S01 E04-06 -Sleep sex 2", ""), BABUJI), { by: "name", text: "Babuji" });
  assert.deepStrictEqual(nameMatch(named("", "BabujiS01-Ep01 2023 @MovieHDzone.mp4"), BABUJI), { by: "name", text: "Babuji" });   // an episode mark right after the name
  assert.deepStrictEqual(nameMatch(named("", "darwaza.mat.kholna.s01e02.mp4"), { name: "Darwaza Mat Kholna", aliases: "" }), { by: "name", text: "Darwaza Mat Kholna" });
});
test("an alias inside a longer word is not the group's name (Stash's search finds \"Sasura\" in \"Sasural\")", () => {
  assert.strictEqual(nameMatch(named("Sajan Chale Sasural S01 E01 (2024)", "Sajan Chale Sasural S01 E01 (2024).mp4"), BABUJI), null);
  assert.strictEqual(nameMatch(named("Babujiwala S01 E01", ""), BABUJI), null);
});
test("the name in a scene's details or nowhere in its own name is not a match", () => {
  assert.strictEqual(nameMatch(named("Palang Tod Siskiyaan S03 E01", "Siskiyaan S03 E01.mp4", { details: "Babuji and Renu's life is hunky dory" }), BABUJI), null);
  assert.strictEqual(nameMatch(named("", ""), BABUJI), null);
  assert.strictEqual(nameMatch(named("0 S01E01", ""), { name: "", aliases: "0" }), null);
  assert.strictEqual(nameMatch(null, null), null);
});
test("a scene named by an alias is found, and says it was the alias", () => {
  assert.deepStrictEqual(nameMatch(named("Sasura S01E02", ""), BABUJI), { by: "alias", text: "Sasura" });
  assert.deepStrictEqual(nameMatch(named("Babuji aka Ristey E01", ""), BABUJI), { by: "name", text: "Babuji" });   // the name wins
});
test("rowsFor never ticks a scene found by an alias: its episode is offered, the tick is yours", () => {
  const [a, b] = rowsFor([{ scene: scene("9"), guess: { season: 1, episode: 3 }, by: "alias", text: "Sasura" }, { scene: scene("8"), guess: { season: 1, episode: 3 }, by: "name", text: "Babuji" }], eps);
  assert.strictEqual(a.guess, "1:3");
  assert.strictEqual(a.checked, false);
  assert.deepStrictEqual([a.by, a.text], ["alias", "Sasura"]);
  assert.strictEqual(b.checked, true);
  assert.strictEqual(b.by, "name");
});
const { detailFlags } = require("../GroupFixer.js");
test("detailFlags: the same five details in the same order for every group, each had or missing", () => {
  const full = { studio: { id: "1", name: "PrimePlay" }, date: "2023-02-03", synopsis: "s", urls: ["https://www.imdb.com/title/tt27734730/"], front_image_path: "/g/1/frontimage?t=1", scenes: [] };
  assert.deepStrictEqual(detailFlags(groupNeeds(full, [])).map((f) => [f.key, f.label, f.ok]),
    [["cover", "Cover", true], ["link", "Link", true], ["date", "Date", true], ["studio", "Studio", true], ["synopsis", "Synopsis", true]]);
  const bare = { studio: null, date: "", synopsis: "", urls: [], front_image_path: "/g/1/frontimage?default=true", scenes: [] };
  assert.deepStrictEqual(detailFlags(groupNeeds(bare, [])).map((f) => f.ok), [false, false, false, false, false]);
  const some = { ...full, synopsis: "", front_image_path: "/g/1/frontimage?t=1&default=true" };
  assert.deepStrictEqual(detailFlags(groupNeeds(some, [])).filter((f) => !f.ok).map((f) => f.key), ["cover", "synopsis"]);
  assert.deepStrictEqual(detailFlags(null).map((f) => f.ok), [true, true, true, true, true]);
});

// ── A group linked to both TMDB and IMDb ────────────────────────────────────
const { episodeSite, listedEpisode } = require("../GroupFixer.js");
test("episodeSite: the site whose episode addresses more of the group's scenes carry", () => {
  const both = ["https://www.themoviedb.org/tv/123-x", SHOW];
  assert.strictEqual(episodeSite(both, [{ urls: [EP1] }, { urls: [EP2] }]), "imdb");
  assert.strictEqual(episodeSite(both, [{ urls: [TMDB_EP] }, { urls: [TMDB_EP] }, { urls: [EP1] }]), "tmdb");
  assert.strictEqual(episodeSite(both, [{ urls: [TMDB_EP] }, { urls: [EP1] }]), "");               // as many of each: no say
  assert.strictEqual(episodeSite(both, [{ urls: [SHOW] }, { urls: [] }]), "");                     // the show's own address is no episode
  assert.strictEqual(episodeSite(both, [{ urls: ["https://www.themoviedb.org/tv/999/season/1/episode/1"] }]), ""); // another show's episode
  assert.strictEqual(episodeSite(["https://www.themoviedb.org/tv/123"], [{ urls: [EP1] }]), "");   // the group is not linked to IMDb
  assert.strictEqual(episodeSite(null, null), "");
});
test("listedEpisode: the episode of the list in use whose address a scene carries", () => {
  const imdb = [{ season: 1, episode: 1, url: EP1 }, { season: 1, episode: 3, url: "https://www.imdb.com/title/tt2000002/" }];
  const tmdb = [{ season: 1, episode: 3, url: "https://www.themoviedb.org/tv/123/season/1/episode/3" }];
  assert.deepStrictEqual(listedEpisode(["https://x.example/a", EP2], imdb), { season: 1, episode: 3 });
  assert.deepStrictEqual(listedEpisode([TMDB_EP], tmdb), { season: 1, episode: 3 });
  assert.strictEqual(listedEpisode([TMDB_EP], imdb), null);   // a TMDB episode is not one of IMDb's list, whatever its number
  assert.strictEqual(listedEpisode([EP1], tmdb), null);
  assert.strictEqual(listedEpisode(null, null), null);
});

// ── Search IMDb for a group's title (a link the browser opens; nothing is asked from here) ──
const { imdbSearchUrl } = require("../GroupFixer.js");
test("imdbSearchUrl builds IMDb's title search for a name", () => {
  assert.strictEqual(imdbSearchUrl("Bade Achhe Lagte Hai"), "https://www.imdb.com/find/?q=Bade%20Achhe%20Lagte%20Hai&s=tt");
  assert.strictEqual(imdbSearchUrl("  Tom & Jerry: #1?  "), "https://www.imdb.com/find/?q=Tom%20%26%20Jerry%3A%20%231%3F&s=tt");
  assert.strictEqual(imdbSearchUrl(""), "");
  assert.strictEqual(imdbSearchUrl(null), "");
});

// ── every site's part of a title (TheArmorer's combined lookup) ──────────────
const { withCombined, anyLinkKey, groupDiff: diffOf } = require("../GroupFixer.js");
const TMDB_T = { site: "tmdb", kind: "tv", id: "123", name: "Palang Tod", aliases: "", date: "2020", synopsis: "", image: "", url: "https://www.themoviedb.org/tv/123" };
const COMBO = { name: "Palang Tod (other spelling)", aliases: "Palangtod", date: "2020-05-01", synopsis: "From IMDb.", image: "https://i/p.jpg", studio: "Ullu Digital",
  from: { aliases: "ottgiri", date: "imdb", synopsis: "imdb", image: "imdb", studio: "imdb" },
  urls: ["https://www.themoviedb.org/tv/123", "https://www.imdb.com/title/tt1234567/", "https://ottgiri.com/web-series/palang-tod/"] };

test("anyLinkKey knows the sites with ids and compares any other address by host and path", () => {
  assert.strictEqual(anyLinkKey("https://www.themoviedb.org/tv/123-palang-tod"), "tmdb:tv/123");
  assert.strictEqual(anyLinkKey("https://www.ottgiri.com/web-series/Palang-Tod/?x=1"), anyLinkKey("http://ottgiri.com/web-series/palang-tod"));
  assert.notStrictEqual(anyLinkKey("https://ottgiri.com/web-series/a/"), anyLinkKey("https://ottgiri.com/web-series/b/"));
  assert.strictEqual(anyLinkKey("not an address"), "");
});
test("withCombined fills what the matched title lacks, keeps its name, and carries every address", () => {
  const t = withCombined(TMDB_T, COMBO);
  assert.strictEqual(t.name, "Palang Tod");
  assert.strictEqual(t.synopsis, "From IMDb.");
  assert.strictEqual(t.date, "2020-05-01", "a whole day replaces a bare year");
  assert.deepStrictEqual(t.from, { date: "imdb", synopsis: "imdb", aliases: "ottgiri", image: "imdb", studio: "imdb" });
  assert.deepStrictEqual(t.urls, COMBO.urls);
  assert.strictEqual(withCombined({ ...TMDB_T, synopsis: "TMDB's own." }, COMBO).synopsis, "TMDB's own.", "what the matched title has stays");
  assert.strictEqual(withCombined(TMDB_T, null), TMDB_T, "no combined answer: the title as it is");
});
test("groupDiff offers every address the group lacks, each its own row, and says where a field came from", () => {
  const group = { name: "Palang Tod", date: "", synopsis: "", aliases: "", urls: ["https://www.imdb.com/title/tt1234567/"] };
  const rows = diffOf(group, withCombined(TMDB_T, COMBO));
  const links = rows.filter((r) => r.field === "urls" || r.field.startsWith("url:"));
  assert.deepStrictEqual(links.map((r) => [r.there, r.state]), [["https://www.themoviedb.org/tv/123", "fill"], ["https://ottgiri.com/web-series/palang-tod/", "fill"]]);
  assert.strictEqual(new Set(links.map((r) => r.field)).size, 2, "each row has its own name, so each can be ticked by itself");
  assert.strictEqual(rows.find((r) => r.field === "synopsis").src, "imdb");
  assert.strictEqual(rows.find((r) => r.field === "date").there, "2020-05-01");
  assert.ok(!diffOf(group, TMDB_T).some((r) => r.field.startsWith("url:")), "a title with no other address adds no row");
});
test("the save adds every ticked address to the group's own", () => {
  const { urlsAfter } = require("../GroupFixer.js");
  const rows = [{ field: "urls", there: "https://t/1" }, { field: "url:ottgiri.com/x", there: "https://ottgiri.com/x" }, { field: "synopsis", there: "s" }];
  assert.deepStrictEqual(urlsAfter(["https://have/0"], rows), ["https://have/0", "https://t/1", "https://ottgiri.com/x"]);
  assert.strictEqual(urlsAfter(["https://have/0"], [{ field: "synopsis", there: "s" }]), null);
});

// ── the review's fixes ───────────────────────────────────────────────────────
test("what a site joined by its name alone adds is offered, not ticked", () => {
  const sources = [{ site: "tmdb", url: COMBO.urls[0], sure: true }, { site: "imdb", url: COMBO.urls[1], sure: true }, { site: "ottgiri", url: COMBO.urls[2], sure: false }];
  const rows = diffOf({ name: "Palang Tod", date: "", synopsis: "", aliases: "", urls: [] }, withCombined(TMDB_T, COMBO, sources));
  const state = (f) => rows.find((r) => r.field === f || (f.startsWith("http") && r.there === f)).state;
  assert.strictEqual(state(COMBO.urls[1]), "fill");
  assert.strictEqual(state(COMBO.urls[2]), "maybe", "OTTGiri was found by the name alone");
  assert.strictEqual(state("synopsis"), "fill");
  assert.strictEqual(state("aliases"), "maybe", "a field from a site that is a guess is a guess");
});
test("the other sites are asked by the matched title's own name, year and kind", () => {
  const { combinedAsk } = require("../GroupFixer.js");
  const group = { name: "Palangtod (old name)", date: "2023-01-01", urls: ["https://www.themoviedb.org/tv/123"] };
  assert.deepStrictEqual(combinedAsk(group, TMDB_T, ["https://ottgiri.com/x"]),
    { name: "Palang Tod", year: "2020", kind: "tv", urls: "https://www.themoviedb.org/tv/123|https://ottgiri.com/x" });
  assert.deepStrictEqual(combinedAsk({ name: "G", date: "2019-02-02", urls: [] }, { name: "", date: "", kind: "movie", url: "" }, []), { name: "G", year: "2019", kind: "movie", urls: "" });
});
