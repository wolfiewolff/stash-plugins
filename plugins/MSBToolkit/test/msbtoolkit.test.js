// Run from the plugin folder: node --test
// The pure parts of MSBToolkit.js (the performer's Catalog sub-tabs).
const test = require("node:test");
const assert = require("node:assert");
const { imdbIdOf, tmdbIdOf, filmycastIdOf, addressHave, creditsMerge, imdbCredits } = require("../MSBToolkit.js");

test("a performer's IMDb id is their imdb_id field, else their IMDb name address", () => {
  assert.strictEqual(imdbIdOf({ custom_fields: { imdb_id: " nm15692019 " }, urls: [] }), "nm15692019");
  assert.strictEqual(imdbIdOf({ custom_fields: { imdb_id: " " }, urls: ["https://x.example/", "https://m.imdb.com/de/name/nm0000001/?ref_=x"] }), "nm0000001");
  assert.strictEqual(imdbIdOf({ custom_fields: { imdb_id: "tt1234567" }, urls: ["https://www.imdb.com/title/tt1234567/", "https://evil.example/name/nm0000001/"] }), "");
  assert.strictEqual(imdbIdOf(null), "");
  assert.strictEqual(tmdbIdOf({ custom_fields: { tmdb_id: "85721-some-name" } }), "85721");            // the other two still read as before
  assert.strictEqual(filmycastIdOf({ custom_fields: {}, urls: ["https://filmycast.com/some-one"] }), "some-one");
});
test("TheArmorer's answer for a person becomes catalog credits", () => {
  const got = imdbCredits({ id: "nm0000001", name: "A One", titles: [
    { id: "tt7000001", kind: "tv", name: "Later Show", date: "2024", image: "https://m.media-amazon.com/images/M/x._V1_UX342_.jpg", url: "https://www.imdb.com/title/tt7000001/", role: "Rani", episodes: 3 },
    { id: "tt7654321", kind: "movie", name: "A Film", date: "2019-09-13", image: "", url: "https://www.imdb.com/title/tt7654321/", role: "", episodes: 0 },
    { id: "nope", kind: "tv", name: "Bad id" }, { id: "tt7000009", kind: "tv", name: "" }] });
  assert.deepStrictEqual(got.scenes, [
    { id: "imdb:tt7000001", kind: "tv", title: "Later Show", date: "2024", image: "https://m.media-amazon.com/images/M/x._V1_UX342_.jpg", url: "https://www.imdb.com/title/tt7000001/", characters: ["Rani"], episodes: 3, site: "imdb" },
    { id: "imdb:tt7654321", kind: "movie", title: "A Film", date: "2019-09-13", image: "", url: "https://www.imdb.com/title/tt7654321/", characters: [], episodes: 0, site: "imdb" }]);
  assert.deepStrictEqual(imdbCredits(null).scenes, []);
});
test("a group with an IMDb title link counts as having that title", () => {
  const have = addressHave([{ id: "5", urls: ["https://www.imdb.com/title/tt7000001/?ref_=x", "https://www.themoviedb.org/tv/123-x"] }, { id: "6", urls: ["https://filmycast.com/shows/tv-show/some-title-2025", "https://www.imdb.com/name/nm0000001/"] }]);
  assert.deepStrictEqual([have.get("imdb:tt7000001"), have.get("tv/123"), have.get("fc:tv-show/some-title-2025"), have.size], ["5", "5", "6", 3]);
});
test("a title two sites list is one entry that keeps every site's id and link", () => {
  const out = creditsMerge([{ scenes: [{ id: "tv/123", kind: "tv", title: "Later Show", date: "2024-03-01", url: "t", site: "tmdb", characters: ["Rani"], image: "", episodes: 0 }] },
    { scenes: [{ id: "imdb:tt7000001", kind: "tv", title: "Later Show", date: "2024", url: "i", site: "imdb", characters: ["Rani", "Asha"], image: "p", episodes: 3 }] }]);
  assert.strictEqual(out.length, 1);
  assert.deepStrictEqual([out[0].ids, out[0].links.map((l) => l.site), out[0].characters, out[0].image, out[0].episodes], [["tv/123", "imdb:tt7000001"], ["tmdb", "imdb"], ["Rani", "Asha"], "p", 3]);
});
