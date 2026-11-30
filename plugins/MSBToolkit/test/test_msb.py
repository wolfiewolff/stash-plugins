import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import MSBToolkit as m


class Episodes(unittest.TestCase):
    def test_shape(self):
        show = {"id": 123, "name": "Besharam", "first_air_date": "2024-05-01"}
        seasons = {1: [{"episode_number": 2, "name": "Two", "air_date": "2024-05-08", "overview": "o2"},
                       {"episode_number": 1, "name": "One", "air_date": "2024-05-01", "overview": "o1"}],
                   2: [{"episode_number": 1, "name": "Again", "air_date": None, "overview": ""}]}
        out = m.tmdb_episodes_shape(show, seasons)
        self.assertEqual(out["show"], {"id": 123, "name": "Besharam", "date": "2024-05-01"})
        self.assertEqual([(e["season"], e["episode"]) for e in out["episodes"]], [(1, 1), (1, 2), (2, 1)])
        self.assertEqual(out["episodes"][0]["url"], "https://www.themoviedb.org/tv/123/season/1/episode/1")
        self.assertEqual(out["episodes"][2]["date"], "")
        self.assertEqual(out["episodes"][0]["title"], "One")

    def test_skips_specials_and_bad_rows(self):
        out = m.tmdb_episodes_shape({"id": 5, "name": "S"}, {0: [{"episode_number": 1, "name": "x"}], 1: [{"name": "no number"}]})
        self.assertEqual(out["episodes"], [])

    def test_rejects_bad_id(self):
        with self.assertRaises(RuntimeError):
            m.tmdb_episodes(None, "12a")


class TmdbIni(unittest.TestCase):
    """Where the TMDB-API scraper's key file may be: Stash puts a scraper installed from a source into
    <scrapers>/<the source's folder>/<id>/, which is not a name this plugin can know."""

    def _tree(self, *files):
        import tempfile
        root = tempfile.mkdtemp()
        for f in files:
            p = os.path.join(root, *f.split("/"))
            os.makedirs(os.path.dirname(p), exist_ok=True)
            open(p, "w").close()
        return root

    def test_known_places_come_first_in_order(self):
        root = self._tree()
        got = [os.path.relpath(p, root).replace(os.sep, "/") for p in m.tmdb_ini_paths(root)]
        self.assertEqual(got[:3], ["community/TMDB-API/TMDB-API.ini", "TMDB-API/TMDB-API.ini", "TMDB-API.ini"])

    def test_a_scraper_installed_from_a_source_is_found_under_the_source_folder(self):
        root = self._tree("mine/TMDB-API/TMDB-API.ini", "mine/Other/Other.ini", "zeta/TMDB-API/TMDB-API.ini")
        got = [os.path.relpath(p, root).replace(os.sep, "/") for p in m.tmdb_ini_paths(root)]
        self.assertEqual(got[3:], ["mine/TMDB-API/TMDB-API.ini", "zeta/TMDB-API/TMDB-API.ini"])

    def test_one_candidate_per_folder_directly_below_and_nothing_deeper(self):
        root = self._tree("a/b/TMDB-API/TMDB-API.ini", "c/readme.txt")
        got = [os.path.relpath(p, root).replace(os.sep, "/") for p in m.tmdb_ini_paths(root)]
        self.assertEqual(got[3:], ["a/TMDB-API/TMDB-API.ini", "c/TMDB-API/TMDB-API.ini"])   # a/b/... is never looked at

    def test_a_missing_base_gives_only_the_known_places(self):
        self.assertEqual(len(m.tmdb_ini_paths(os.path.join(os.path.dirname(os.path.abspath(__file__)), "no-such-folder"))), 3)


class Armorer(unittest.TestCase):
    def test_url(self):
        self.assertEqual(m.armorer_url("http://127.0.0.1:9876", "moviedb/tmdb/titles", {"q": "Besharam"}),
                         "http://127.0.0.1:9876/api/moviedb/tmdb/titles?q=Besharam")
        self.assertEqual(m.armorer_url("http://127.0.0.1:9876/", "moviedb/work/title", {"kind": "tv", "tmdb_id": "123"}),
                         "http://127.0.0.1:9876/api/moviedb/work/title?kind=tv&tmdb_id=123")

    def test_filmycast_title_is_allowed(self):
        self.assertEqual(m.armorer_url("http://127.0.0.1:9876", "moviedb/filmycast/title", {"url": "https://filmycast.com/shows/tv-show/x-2025"}),
                         "http://127.0.0.1:9876/api/moviedb/filmycast/title?url=https%3A%2F%2Ffilmycast.com%2Fshows%2Ftv-show%2Fx-2025")

    def test_path_allow_list(self):
        for bad in ("stashbox/graphql", "moviedb/../x", "moviedb/work/apply", "", "/api/moviedb/work/title"):
            with self.assertRaises(RuntimeError):
                m.armorer_url("http://127.0.0.1:9876", bad, {})

    def test_host_must_be_local(self):
        for ok in ("http://127.0.0.1:9876", "http://localhost:9876", "http://192.168.1.5:9876", "http://[::1]:9876"):
            m.armorer_url(ok, "moviedb/tmdb/titles", {})
        for bad in ("http://example.com", "https://8.8.8.8:9876", "ftp://127.0.0.1", "127.0.0.1:9876", ""):
            with self.assertRaises(RuntimeError):
                m.armorer_url(bad, "moviedb/tmdb/titles", {})


    def test_imdb_paths_are_allowed(self):
        self.assertEqual(m.armorer_url("http://127.0.0.1:9876", "moviedb/imdb/title", {"url": "tt1234567"}),
                         "http://127.0.0.1:9876/api/moviedb/imdb/title?url=tt1234567")
        self.assertEqual(m.armorer_url("http://127.0.0.1:9876", "moviedb/imdb/titles", {"q": ""}),
                         "http://127.0.0.1:9876/api/moviedb/imdb/titles?q=")
        self.assertEqual(m.armorer_url("http://127.0.0.1:9876", "moviedb/imdb/person", {"id": "nm0000001"}),
                         "http://127.0.0.1:9876/api/moviedb/imdb/person?id=nm0000001")
        self.assertEqual(m.armorer_url("http://127.0.0.1:9876", "moviedb/imdb/studio", {"names": "ULLU|Ullu App"}),
                         "http://127.0.0.1:9876/api/moviedb/imdb/studio?names=ULLU%7CUllu+App")
        with self.assertRaises(RuntimeError):
            m.armorer_url("http://127.0.0.1:9876", "imdb/import", {})


class ArmorerSafety(unittest.TestCase):
    def test_stricter_addresses(self):
        for bad in ("http://0.0.0.0:9876", "http://192.0.2.1:9876", "http://[2002::1]:9876", "http://8.8.8.8:9876", "http://user@8.8.8.8"):
            with self.assertRaises(RuntimeError):
                m.armorer_url(bad, "moviedb/tmdb/titles", {})
        for ok in ("http://10.0.0.5:9876", "http://172.16.3.4:9876", "http://192.168.0.9:9876", "http://127.0.0.1:9876", "http://[fe80::1]:9876"):
            m.armorer_url(ok, "moviedb/tmdb/titles", {})

    def test_opener_does_not_follow_redirects_or_proxies(self):
        import urllib.request as ur
        hs = m.armorer_opener().handlers
        self.assertFalse(any(type(h) is ur.HTTPRedirectHandler for h in hs))
        self.assertFalse(any(isinstance(h, ur.ProxyHandler) for h in hs))   # the environment's proxy is never installed
        red = [h for h in hs if isinstance(h, ur.HTTPRedirectHandler)]
        self.assertTrue(red and all(h.redirect_request(None, None, 302, "", {}, "http://8.8.8.8/") is None for h in red))


if __name__ == "__main__":
    unittest.main()
