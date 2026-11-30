// Run from the plugin folder: node --test
// The pure parts of StudioCatalog.js (the IMDb tab on a studio's page).
const test = require("node:test");
const assert = require("node:assert");
const { studioIdFrom, studioNames, imdbTitleId, catalogRows, rowCounts, companySearchUrl, isPlaceholder, carriesName, looseScenes, groupInput, isLeeStudio, studioSets, setCounts, setPeople } = require("../StudioCatalog.js");

const IMDB = (id) => `https://www.imdb.com/title/${id}/`;

test("studioIdFrom reads a studio's page address and nothing else", () => {
  assert.strictEqual(studioIdFrom("/studios/12"), "12");
  assert.strictEqual(studioIdFrom("/studios/12/scenes"), "12");
  assert.strictEqual(studioIdFrom("/stash/studios/7/"), "7");
  for (const no of ["/studios", "/studios/new", "/groups/12", "", null]) assert.strictEqual(studioIdFrom(no), "");
});
test("studioNames gives the studio's name and aliases once each", () => {
  assert.deepStrictEqual(studioNames({ name: " ULLU ", aliases: ["Ullu App", " ullu ", "", "Ullu|Digital"] }), ["ULLU", "Ullu App", "Ullu Digital"]);
  assert.deepStrictEqual(studioNames({ name: "", aliases: null }), []);
  assert.deepStrictEqual(studioNames(null), []);
});
test("imdbTitleId reads an IMDb title address only", () => {
  assert.strictEqual(imdbTitleId("https://m.imdb.com/de/title/tt1234567/?ref_=x"), "tt1234567");
  for (const no of ["https://www.imdb.com/name/nm1234567/", "https://evil.example/title/tt1234567/", ""]) assert.strictEqual(imdbTitleId(no), "");
});
test("a title is had by its IMDb link, and a same-named group without an IMDb link is pointed out", () => {
  const titles = [{ id: "tt0000001", name: "Show One" }, { id: "tt0000002", name: "Show Two" }, { id: "tt0000003", name: "Show: Three!" }, { id: "tt0000004", name: "Show Four" }];
  const groups = [{ id: "5", name: "Another name", urls: [IMDB("tt0000001") + "?ref_=x"] }, { id: "6", name: "show three", urls: ["https://www.themoviedb.org/tv/9"] },
    { id: "7", name: "Show Four", urls: [IMDB("tt9999999")] }];        // the same name, but linked to another IMDb title: not this one
  const rows = catalogRows(titles, groups);
  assert.deepStrictEqual(rows.map((r) => [r.t.id, r.state, r.group ? r.group.id : ""]), [["tt0000001", "have", "5"], ["tt0000002", "missing", ""], ["tt0000003", "named", "6"], ["tt0000004", "missing", ""]]);
  assert.deepStrictEqual(rowCounts(rows), { have: 1, named: 1, missing: 2, all: 4, rec: 0 });
  assert.deepStrictEqual(rows.map((r) => r.loose), [[], [], [], []]);
  assert.deepStrictEqual(catalogRows(null, null), []);
});
test("a non-Latin title is compared by its own letters", () => {
  const rows = catalogRows([{ id: "tt0000001", name: "기생충" }, { id: "tt0000002", name: "극한직업" }], [{ id: "5", name: "기생충", urls: [] }]);
  assert.deepStrictEqual(rows.map((r) => r.state), ["named", "missing"]);
});
const SC = (id, title, file) => ({ id, title, files: file ? [{ basename: file }] : [] });
test("isPlaceholder knows a placeholder performer by the end of its name", () => {
  for (const yes of ["Webseries-Actress", "indian-actress ", "Bgrade-Actor"]) assert.strictEqual(isPlaceholder(yes, ["-Actress", "-Actor"]), true, yes);
  for (const no of ["Actress", "-Actress", "Taniya Chatterjee", "", null]) assert.strictEqual(isPlaceholder(no, ["-Actress", "-Actor"]), false, String(no));
  assert.strictEqual(isPlaceholder("Webseries-Actress", []), false);
});
test("carriesName finds a title's name as whole words in a scene's title or file name", () => {
  assert.strictEqual(carriesName(SC("1", "Khul Ja Sim Sim P01 E01"), "Khul Ja Sim Sim"), true);
  assert.strictEqual(carriesName(SC("1", "", "TaakCinema.Bhabhi_Ki_Pathshala.S01E03.mp4"), "Bhabhi Ki Pathshala"), true);
  assert.strictEqual(carriesName(SC("1", "BabujiS01-Ep01"), "Babuji"), true);                    // an episode mark right after the name
  assert.strictEqual(carriesName(SC("1", "Sajan Chale Sasural E01"), "Sasura"), false);          // a word inside a longer one
  assert.strictEqual(carriesName(SC("1", "PART 04", "PART 04.mp4"), "Khul Ja Sim Sim"), false);
  for (const short of ["", "X", "18", "2020", null]) assert.strictEqual(carriesName(SC("1", "X 18 2020 E01"), short), false, String(short));   // too little to go by
});
test("looseScenes gives each scene to the title with the longest name it carries", () => {
  const titles = [{ id: "tt0000001", name: "The Wife" }, { id: "tt0000002", name: "Prabha Ki Diary: The Wife" }, { id: "tt0000003", name: "Call Me" }, { id: "tt0000004", name: "Call Me" }, { id: "tt0000005", name: "Nobody" }];
  const scenes = [SC("1", "Prabha Ki Diary-The Wife S02 E05"), SC("2", "The Wife E01"), SC("3", "", "Call Me S01 E01.mp4"), SC("4", "PART 04")];
  const by = looseScenes(titles, scenes);
  assert.deepStrictEqual([...by.entries()].map(([k, v]) => [k, v.map((s) => s.id)]).sort(), [["tt0000001", ["2"]], ["tt0000002", ["1"]], ["tt0000003", ["3"]], ["tt0000004", ["3"]]]);
  assert.strictEqual(looseScenes(null, null).size, 0);
});
test("a row carries its loose scenes, whether or not a group is there, and they are counted", () => {
  const titles = [{ id: "tt0000001", name: "Show One" }, { id: "tt0000002", name: "Show Two" }, { id: "tt0000003", name: "Show Three" }];
  const groups = [{ id: "5", name: "Show One", urls: [IMDB("tt0000001")] }];
  const rows = catalogRows(titles, groups, [SC("1", "Show One E01"), SC("2", "Show Two E01"), SC("3", "Show Two E02"), SC("4", "Other")]);
  assert.deepStrictEqual(rows.map((r) => [r.state, r.loose.map((s) => s.id)]), [["have", ["1"]], ["missing", ["2", "3"]], ["missing", []]]);
  assert.deepStrictEqual(rowCounts(rows), { have: 1, named: 0, missing: 2, all: 3, rec: 2 });
});
test("groupInput is the least a new group needs: the title's name, its IMDb address and the studio", () => {
  assert.deepStrictEqual(groupInput({ id: "tt0000001", name: " Show One ", url: "https://www.imdb.com/title/tt0000001/", date: "2020-01-01" }, 12), { name: "Show One", urls: ["https://www.imdb.com/title/tt0000001/"], studio_id: "12" });
  assert.deepStrictEqual(groupInput({ id: "tt0000001", name: "Show One" }, ""), { name: "Show One", urls: ["https://www.imdb.com/title/tt0000001/"] });
  for (const no of [{ id: "tt0000001", name: " " }, { id: "nm0000001", name: "A person" }, null]) assert.strictEqual(groupInput(no, 12), null);
});
test("isLeeStudio knows the Leehee Express studio by its name", () => {
  for (const yes of ["Leehee Express", " leehee express "]) assert.strictEqual(isLeeStudio(yes), true, yes);
  for (const no of ["Leehee Express BTS", "LeeheeExpress-Enhanced", "", null]) assert.strictEqual(isLeeStudio(no), false, String(no));
});
const PIC = (id, gallery, name) => ({ id, paths: { thumbnail: `/t/${id}` }, galleries: [{ id: gallery }], visual_files: [{ basename: name }] });
const LEE = () => studioSets(
  [{ id: "1", performers: [{ id: "10", name: "Aicha" }] }, { id: "2", performers: [{ id: "11", name: "Bani" }] }],
  [PIC("100", "1", "LEBE-088A_Aicha_(X50)_Free_image008.jpg"), PIC("101", "1", "LEBE-088A_Aicha_(X50)_Free_image009.jpg"), PIC("102", "2", "lehf-006_Bani_x.jpg"), PIC("103", "2", "nocode.jpg"), PIC("104", "1", "LEBE-9_Aicha.jpg")],
  [{ id: "500", title: " lebe-088a ", organized: true, paths: { cover: "/c/500" }, performers: [{ id: "10", name: "Aicha" }] },
    { id: "501", title: "LEDG-052A", organized: true, paths: { cover: "/c/501" }, performers: [{ id: "12", name: "Che Che" }] },
    { id: "502", title: "LEBE-9", organized: false, paths: { cover: "/c/502" }, performers: [] },          // not organized: not collected
    { id: "503", title: "", organized: true, paths: { cover: "/c/503" }, performers: [] },
    { id: "504", title: "LEBE-088A", organized: true, paths: { cover: "/c/504" }, performers: [] }]);     // a second gallery of a set: the first counts
test("studioSets lists every set of the Index pictures and of the organized galleries, each with its performer", () => {
  assert.deepStrictEqual(LEE(), [
    { code: "LEBE-9", gallery: "", cover: "/t/104", image: "104", performer: { id: "10", name: "Aicha" } },
    { code: "LEBE-088A", gallery: "500", cover: "/c/500", image: "100", performer: { id: "10", name: "Aicha" } },
    { code: "LEDG-052A", gallery: "501", cover: "/c/501", image: "", performer: { id: "12", name: "Che Che" } },
    { code: "LEHF-006", gallery: "", cover: "/t/102", image: "102", performer: { id: "11", name: "Bani" } }]);
  assert.deepStrictEqual(studioSets(null, null, null), []);
});
test("the sets are counted, and so is each performer's share", () => {
  assert.deepStrictEqual(setCounts(LEE()), { have: 2, missing: 2, all: 4 });
  assert.deepStrictEqual(setPeople(LEE()), [{ id: "10", name: "Aicha", all: 2, missing: 1 }, { id: "11", name: "Bani", all: 1, missing: 1 }, { id: "12", name: "Che Che", all: 1, missing: 0 }]);
});
test("companySearchUrl builds IMDb's company search for a name", () => {
  assert.strictEqual(companySearchUrl("Prime Shots"), "https://www.imdb.com/find/?q=Prime%20Shots&s=co");
  assert.strictEqual(companySearchUrl(" "), "");
});
