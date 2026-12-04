// Run with: node --test   (from the plugin folder)
// The plugin files are browser scripts that share window.MSBTaskManager; here they are loaded into Node with a
// minimal stand-in for the page. Nothing talks to a real Stash.
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

/**
 * Load plugin files into a fresh namespace. `inputs`: toolbar input values by element id; `answer(body)`: what
 * Stash's /graphql answers for a request body ({ data, errors }); `location`: { pathname, search }.
 */
function load(files, { inputs = {}, answer = () => ({ data: {} }), location = { pathname: "/scenes", search: "" } } = {}) {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(ROOT) && !key.includes(`${path.sep}test${path.sep}`)) delete require.cache[key];
  }
  const sent = [];
  const alerts = [];
  const listeners = {};
  global.window = global;
  delete global.MSBTaskManager;
  global.location = location;
  global.document = {
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: (id) => (id in inputs ? { value: inputs[id] } : null),
  };
  global.stashListener = new EventTarget();
  global.alert = (text) => alerts.push(text);
  const post = async (body) => {
    sent.push(body);
    return answer(body);
  };
  global.fetch = async (url, init) => ({ json: async () => post(JSON.parse(init.body)) });
  global.csLib = {
    callGQL: async (body) => (await post(body)).data,
    getConfiguration: async () => ({}),
  };
  global.PluginApi = { Event: { addEventListener: (name, fn) => (listeners[name] = fn) } };
  for (const file of files) require(path.join(ROOT, file));
  return { MSB: global.MSBTaskManager, sent, alerts, listeners };
}

const PARSER = ["utils/config.js", "utils/helpers.js", "utils/parser.js"];
const API = [...PARSER, "utils/stashApi.js"];
const EDITOR = [...API, "utils/cardEditor.js"];

const affix = (MSB, text, params) => MSB.applyParsers(text, [{ Method: "PrefixSuffix", params }]);

test("the dropdown offers Prefix/Suffix, and neither the old Prefix nor 4-Date", () => {
  const { MSB } = load(PARSER);
  const keys = Object.keys(MSB.PARSER_FUNCTIONS);
  assert.ok(keys.includes("1-Prefix/Suffix"));
  assert.ok(!keys.includes("1-Prefix"));
  assert.ok(!keys.includes("4-Date"));
});

test("a prefix is put in front and a suffix at the end", () => {
  const { MSB } = load(PARSER);
  assert.strictEqual(affix(MSB, "Beach Day", { prefix: "Set" }), "Set Beach Day");
  assert.strictEqual(affix(MSB, "Beach Day", { suffix: "HD" }), "Beach Day HD");
  assert.strictEqual(affix(MSB, "Beach Day", { prefix: "Set", suffix: "HD" }), "Set Beach Day HD");
});

test("with both boxes empty the title is left alone (no more built-in Set)", () => {
  const { MSB } = load(PARSER);
  assert.strictEqual(affix(MSB, "Beach Day", { prefix: "", suffix: "" }), "Beach Day");
  assert.strictEqual(affix(MSB, "Beach Day", {}), "Beach Day");
});

test("a prefix or suffix already in the title is moved, not repeated", () => {
  const { MSB } = load(PARSER);
  assert.strictEqual(affix(MSB, "Beach Set 12", { prefix: "Set" }), "Set Beach 12");
  assert.strictEqual(affix(MSB, "Set Beach 12", { prefix: "Set" }), "Set Beach 12");
  assert.strictEqual(affix(MSB, "beach set", { prefix: "Set" }), "Set beach");
  assert.strictEqual(affix(MSB, "HD Beach Day", { suffix: "HD" }), "Beach Day HD");
  assert.strictEqual(affix(MSB, "Beach Day HD", { suffix: "HD" }), "Beach Day HD");
  assert.strictEqual(affix(MSB, "Beach - Set", { prefix: "Set" }), "Set Beach");
});

test("only a whole word counts as the prefix: Sunset and Closet keep their letters", () => {
  const { MSB } = load(PARSER);
  assert.strictEqual(affix(MSB, "Sunset Beach", { prefix: "Set" }), "Set Sunset Beach");
  assert.strictEqual(affix(MSB, "Closet Door 3", { prefix: "Set" }), "Set Closet Door 3");
});

test("a prefix with special characters is plain text, not a pattern", () => {
  const { MSB } = load(PARSER);
  assert.strictEqual(affix(MSB, "Beach Day", { prefix: "[HD" }), "[HD Beach Day");
  assert.strictEqual(affix(MSB, "Beach Day", { suffix: "(C++)" }), "Beach Day (C++)");
});

test("remove keywords: keywords are plain whole words, whatever characters they hold", () => {
  const { MSB } = load(PARSER);
  const run = (text, search) => MSB.applyParsers(text, [{ Method: "ReplaceArray", params: { search, replace: "" } }]);
  assert.strictEqual(run("Webster Hall [HD C++ web", ["[HD", "C++", "web"]), "Webster Hall");
  assert.strictEqual(run("A.B Title", ["."]), "A.B Title");
});

test("only a real month name makes a date", () => {
  const { MSB } = load(PARSER);
  assert.strictEqual(MSB.extractDate("November 15, 2016"), "2016-11-15");
  assert.strictEqual(MSB.extractDate("Nov 5 2016"), "2016-11-05");
  assert.strictEqual(MSB.extractDate("Marie 12 2019"), "2019");
  assert.strictEqual(MSB.extractDate("Jane 02 1080p"), null);
  assert.strictEqual(MSB.extractDate("May 40 2019"), "2019");
});

test("a numeric date with an impossible month or day is not a date", () => {
  const { MSB } = load(PARSER);
  assert.strictEqual(MSB.extractDate("(2022.10.27)"), "2022-10-27");
  assert.strictEqual(MSB.extractDate("2022.13.45"), "2022");
  assert.strictEqual(MSB.extractDate("2022-13-45"), "2022");
  assert.strictEqual(MSB.extractDate("2024-09-24"), "2024-09-24");
});

test("Clean Title keeps the season when a year follows it", () => {
  const { MSB } = load(PARSER);
  assert.strictEqual(MSB.cleanTitle("Money Heist Season 2 2019"), "Money Heist S02 (2019)");
  assert.strictEqual(MSB.cleanTitle("Show Part 2 2019"), "Show Part 2 (2019)");
  assert.strictEqual(MSB.cleanTitle("Nov 15, 2016 Beach Day"), "Beach Day (2016)");
});

test("Clean Title keeps ordinary words of a dot-separated name and still drops websites", () => {
  const { MSB } = load(PARSER);
  assert.strictEqual(MSB.cleanTitle("Lost.in.Space.2018.1080p"), "Lost In Space (2018)");
  assert.strictEqual(MSB.cleanTitle("Welcome.to.the.Jungle"), "Welcome To The Jungle");
  assert.strictEqual(MSB.cleanTitle("Trust.me.S01E02"), "Trust Me S01 E02");
  assert.strictEqual(MSB.cleanTitle("www.site.com Beach Day"), "Beach Day");
  assert.strictEqual(MSB.cleanTitle("www.desi.in.Beach.Day"), "Beach Day");
  assert.strictEqual(MSB.cleanTitle("site.com - Beach Day"), "Beach Day");
  assert.strictEqual(MSB.cleanTitle("Site.com.Beach.Day.720p"), "Beach Day");
  assert.strictEqual(MSB.cleanTitle("desi.to Beach Day"), "Beach Day");
});

test("the list a page shows is the same when only the zoom changes", () => {
  const { MSB } = load(PARSER);
  assert.strictEqual(MSB.listKey("/scenes", "?p=1&z=2"), MSB.listKey("/scenes", "?z=0&p=1"));
  assert.strictEqual(MSB.listKey("/scenes", ""), MSB.listKey("/scenes", "?z=3"));
  assert.notStrictEqual(MSB.listKey("/scenes", "?p=1"), MSB.listKey("/scenes", "?p=2"));
  assert.notStrictEqual(MSB.listKey("/scenes", "?p=1"), MSB.listKey("/galleries", "?p=1"));
});

test("a thinner answer adds to what is cached about an object and does not replace it", () => {
  const { MSB } = load(API);
  const say = (data) => global.stashListener.dispatchEvent(Object.assign(new Event("response"), { detail: { data } }));
  say({ findGalleries: { galleries: [{ id: "1", title: "A", studio: { name: "Studio" }, performers: [{ name: "Jane Doe" }] }] } });
  say({ findGalleries: { galleries: [{ id: "1", title: "A", image_count: 9 }] } });
  assert.deepStrictEqual(MSB.stash.galleries["1"], { id: "1", title: "A", studio: { name: "Studio" }, performers: [{ name: "Jane Doe" }], image_count: 9 });
});

test("a refused mutation is an error, an accepted one returns its data", async () => {
  let { MSB } = load(API, { answer: () => ({ data: null, errors: [{ message: "invalid date" }] }) });
  await assert.rejects(MSB.updateStash("sceneUpdate", { id: 1, date: "2016" }), /sceneUpdate.*invalid date/);
  ({ MSB } = load(API, { answer: () => ({}) }));
  await assert.rejects(MSB.updateStash("sceneUpdate", { id: 1 }), /sceneUpdate/);
  ({ MSB } = load(API, { answer: () => ({ data: { sceneUpdate: { id: "1" } } }) }));
  assert.deepStrictEqual(await MSB.updateStash("sceneUpdate", { id: 1 }), { sceneUpdate: { id: "1" } });
});

test("the portfolio query asks for every gallery, and for galleries that include the performer and the tag", async () => {
  const { MSB, sent } = load(API);
  await MSB.queryStash("portfolioGalleries", { performerId: "7", tagId: 2702 });
  const { query, variables } = sent[0];
  assert.match(query, /findGalleries\(filter:\$page_filter gallery_filter:\$gallery_filter\)/);
  assert.deepStrictEqual(variables, {
    gallery_filter: { performers: { modifier: "INCLUDES", value: "7" }, tags: { modifier: "INCLUDES", value: 2702 } },
    page_filter: { per_page: -1 },
  });
});

test("every query passes the variables its text declares", async () => {
  const { MSB, sent } = load(API);
  for (const name of ["performerByTmdbId", "groupsByUrl", "scenesByGroup", "galleryScenes", "performerByName", "studioByName"]) {
    await MSB.queryStash(name, "x");
    const { query, variables } = sent.pop();
    const declared = [...query.matchAll(/\$(\w+):/g)].map((m) => m[1]);
    for (const key of Object.keys(variables)) assert.ok(declared.includes(key), `${name}: $${key} is not declared`);
    assert.ok(Object.keys(variables).length, `${name}: no variables`);
  }
});

test("Prefix/Suffix takes the first box as the prefix and the second as the suffix", () => {
  const { MSB } = load(EDITOR, { inputs: { "msb-parser-arg1": " Set ", "msb-parser-arg2": "HD" } });
  assert.deepStrictEqual(MSB.resolveParsers("1-Prefix/Suffix"), [{ Method: "PrefixSuffix", params: { prefix: "Set", suffix: "HD" } }]);
  const empty = load(EDITOR, { inputs: {} }).MSB;
  assert.deepStrictEqual(empty.resolveParsers("1-Prefix/Suffix"), [{ Method: "PrefixSuffix", params: { prefix: "", suffix: "" } }]);
});

test("the Find date button still has its parser", () => {
  const { MSB } = load(EDITOR);
  assert.deepStrictEqual(MSB.resolveParsers("date"), [{ Method: "FindDate", params: {} }]);
});

test("a change Stash refuses stays staged and is reported; the accepted ones are not sent again", async () => {
  const refuse = (body) => (body.variables.input.id === 2 ? { data: null, errors: [{ message: "invalid date" }] } : { data: { sceneUpdate: { id: "1" } } });
  const { MSB, sent } = load(EDITOR, { answer: refuse });
  MSB.stageCardChanges({ id: "1", type: "scenes", title: "old" }, { title: "new 1" }, "scene");
  MSB.stageCardChanges({ id: "2", type: "scenes", title: "old" }, { title: "new 2" }, "scene");
  const errors = await MSB.saveCardChanges("scene");
  assert.strictEqual(errors.length, 1);
  assert.match(errors[0], /scenes\/2.*invalid date/);
  assert.strictEqual(sent.length, 2);
  await MSB.saveCardChanges("scene");
  assert.strictEqual(sent.length, 3);
  assert.strictEqual(sent[2].variables.input.id, 2);
});

/** Fake .card-section elements for a list page: { type, id, title } each */
function fakeCards(items) {
  return items.map(({ type, id, title }) => {
    const appended = [];
    return {
      appended,
      append: (node) => appended.push(node),
      querySelector: (selector) => {
        if (selector === "a") return { href: `http://stash/${type}/${id}` };
        if (selector === ".TruncatedText") return { innerText: title };
        return null;
      },
    };
  });
}

function withCards(env, cards) {
  global.document.querySelectorAll = (selector) => (selector === ".card-section" ? cards : []);
  global.document.createElement = () => ({ style: {}, dataset: {}, append() {}, addEventListener() {} });
  return env;
}

test("FileToCode: a gallery's folder name, a scene's and an image's file name without extension", async () => {
  const answer = ({ query }) => {
    if (query.includes("findGallery")) return { data: { findGallery: { folder: { path: "D:\\Pics\\Studio\\Beach.Day.2020" }, files: [] } } };
    if (query.includes("findScene")) return { data: { findScene: { files: [{ basename: "clip.part1.mp4" }] } } };
    if (query.includes("findImage")) return { data: { findImage: { visual_files: [{ basename: "IMG_0001.jpg" }] } } };
    return { data: {} };
  };
  const env = load(EDITOR, { answer });
  withCards(env, fakeCards([
    { type: "galleries", id: "1", title: "G" },
    { type: "scenes", id: "2", title: "S" },
    { type: "images", id: "3", title: "I" },
  ]));
  await env.MSB.applyParserToCards("6-FileToCode", "scene");
  env.sent.length = 0;
  await env.MSB.saveCardChanges("scene");
  const saved = Object.fromEntries(env.sent.map(({ query, variables }) => [query.match(/mutation (\w+)/)[1], variables.input]));
  assert.deepStrictEqual(saved, {
    GalleryUpdate: { id: 1, code: "Beach.Day.2020" },
    SceneUpdate: { id: 2, code: "clip.part1" },
    ImageUpdate: { id: 3, code: "IMG_0001" },
  });
});

test("FileToCode: a zip gallery uses the zip's name without extension", async () => {
  const answer = () => ({ data: { findGallery: { folder: null, files: [{ basename: "Set 12.zip" }] } } });
  const env = load(EDITOR, { answer });
  withCards(env, fakeCards([{ type: "galleries", id: "1", title: "G" }]));
  await env.MSB.applyParserToCards("6-FileToCode", "gallery");
  env.sent.length = 0;
  await env.MSB.saveCardChanges("gallery");
  assert.deepStrictEqual(env.sent[0].variables.input, { id: 1, code: "Set 12" });
});

test("TitleToCode: the card title becomes the code, without asking Stash", async () => {
  const env = load(EDITOR, { answer: () => ({ data: { sceneUpdate: { id: "2" } } }) });
  withCards(env, fakeCards([{ type: "scenes", id: "2", title: " Beach Day " }, { type: "scenes", id: "3", title: "" }]));
  await env.MSB.applyParserToCards("6-TitleToCode", "scene");
  assert.strictEqual(env.sent.length, 0);
  await env.MSB.saveCardChanges("scene");
  assert.deepStrictEqual(env.sent.map((body) => body.variables.input), [{ id: 2, code: "Beach Day" }]);
});

test("the page is set up when the plugin loads, and staged edits survive a zoom change but not another page", async () => {
  const location = { pathname: "/scenes", search: "?p=1" };
  const { MSB, sent, listeners } = load(EDITOR, { location });
  const seen = [];
  MSB.setupToolbar = (type) => seen.push(type);
  MSB.setupPerformerPage = () => seen.push("performer");
  MSB.loadUserSettings = () => {};
  require(path.join(ROOT, "MSBPluginTaskManager.js"));
  assert.deepStrictEqual(seen, ["scene"]);                                  // without waiting for a stash:location event

  MSB.stageCardChanges({ id: "1", type: "scenes", title: "old" }, { title: "new" }, "scene");
  location.search = "?p=1&z=2";
  listeners["stash:location"]();
  await MSB.saveCardChanges("scene");
  assert.strictEqual(sent.length, 1);

  MSB.stageCardChanges({ id: "1", type: "scenes", title: "old" }, { title: "new" }, "scene");
  location.search = "?p=2&z=2";
  listeners["stash:location"]();
  await MSB.saveCardChanges("scene");
  assert.strictEqual(sent.length, 1);
});
