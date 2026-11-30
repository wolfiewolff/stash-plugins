#!/usr/bin/env python3
"""MSB Toolkit: the server side of our Catalog additions (kept apart from Performers Toolkit).

Raw plugin interface: stdin is Stash's JSON ({server_connection, args}), stdout {"output", "error"}.
Modes:
  ping
  tmdb       args.person    a TMDB person id (digits)        -> cast credits from api.themoviedb.org
  tmdb_episodes  args.tv  a TMDB show id (digits)      -> {show, episodes: [...]} from api.themoviedb.org
  armorer    args.path, args.params  a read-only call to TheArmorer's MovieDB API (allow-listed paths; address = setting armorerUrl)
  armorer_ping                       is TheArmorer answering
  filmycast  args.person    a Filmycast profile slug         -> credits read from filmycast.com/<slug>
Both answer {"total", "scenes": [...], "capped": false}. Hosts are fixed; the ids are checked before they are used.
"""
import configparser
import html
import ipaddress
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

PLUGIN_ID = "MSBToolkit"
VERSION = "0.1.0"
UA = "stash-msbtoolkit-plugin"
BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"


def answer(output=None, error=None):
    sys.stdout.write(json.dumps({"output": output, "error": error}))
    sys.stdout.flush()


# ── Stash (only to find the scrapers folder) ─────────────────────────────────
class Stash(object):
    def __init__(self, conn):
        conn = conn or {}
        host = conn.get("Host") or "localhost"
        if host in ("0.0.0.0", "::", ""):
            host = "localhost"
        self.url = "%s://%s:%s/graphql" % (conn.get("Scheme") or "http", host, conn.get("Port") or 9999)
        self.headers = {"Content-Type": "application/json", "Accept": "application/json"}
        ck = conn.get("SessionCookie") or {}
        if ck.get("Value"):
            self.headers["Cookie"] = "%s=%s" % (ck.get("Name") or "session", ck["Value"])
        if conn.get("ApiKey"):
            self.headers["ApiKey"] = conn["ApiKey"]

    def q(self, query, variables=None):
        req = urllib.request.Request(self.url, data=json.dumps({"query": query, "variables": variables or {}}).encode("utf-8"), headers=self.headers)
        with urllib.request.urlopen(req, timeout=60) as res:
            d = json.loads(res.read().decode("utf-8"))
        if d.get("errors"):
            raise RuntimeError(d["errors"][0].get("message") or "Stash error")
        return d.get("data") or {}


def web(req, timeout=30):
    """urlopen for a site outside Stash, asked once more when the connection (not the site) failed."""
    for n in (1, 2):
        try:
            return urllib.request.urlopen(req, timeout=timeout)
        except urllib.error.HTTPError:
            raise
        except OSError:
            if n == 2:
                raise


def why(name, e):
    if isinstance(e, urllib.error.HTTPError):
        return "%s answered %s" % (name, e.code)
    r = e.reason if isinstance(e, urllib.error.URLError) else e
    return "%s could not be reached from the Stash server (%s)" % (name, re.sub(r"\s+", " ", str(r) or type(r).__name__).strip()[:80])


# ── TMDB ─────────────────────────────────────────────────────────────────────
TMDB_IMG = "https://image.tmdb.org/t/p/w342"
TMDB_SKIP_GENRES = (10767, 10763)   # talk shows and news: a performer's "Self" appearances, not their work


def tmdb_ini_paths(base):
    """Where the TMDB-API scraper's key file may be below Stash's scrapers folder, most likely first (pure, apart from
    listing the folder). A scraper installed from a source lands in <scrapers>/<that source's folder>/TMDB-API/, a
    folder name this plugin cannot know, so each folder directly below the scrapers folder is tried too."""
    out = [os.path.join(base, sub, "TMDB-API.ini") for sub in ("community/TMDB-API", "TMDB-API", "")]
    try:
        names = sorted(n for n in os.listdir(base) if os.path.isdir(os.path.join(base, n)))
    except OSError:
        names = []
    out += [os.path.join(base, n, "TMDB-API", "TMDB-API.ini") for n in names if n not in ("community", "TMDB-API")]
    return out


def tmdb_ini(st):
    """The TMDB key and language of the TMDB-API scraper, from its own ini (the key stays in this process).
    Stash's scrapers folder is usually relative, to the folder of its config.yml (two above this plugin)."""
    d = st.q("{ configuration { general { scrapersPath } } }")
    sp = str(((d.get("configuration") or {}).get("general") or {}).get("scrapersPath") or "scrapers")
    here = os.path.dirname(os.path.abspath(__file__))
    bases = [sp] if os.path.isabs(sp) else [os.path.join(b, sp) for b in (os.getcwd(), os.path.abspath(os.path.join(here, "..", "..")))]
    for b in bases:
        for p in tmdb_ini_paths(b):
            if os.path.isfile(p):
                cfg = configparser.ConfigParser()
                cfg.read(p, encoding="utf-8")
                t = cfg["tmdb"] if cfg.has_section("tmdb") else {}
                key = str(t.get("api_key", "")).strip()
                if key:
                    return key, (str(t.get("language", "")).strip() or "en-US")
    raise RuntimeError("no TMDB key: put it in the TMDB-API scraper's TMDB-API.ini ([tmdb] api_key = ...)")


def tmdb_credits_shape(d):
    """The cast credits of TMDB's /person/<id>/combined_credits in catalog shape (pure). A show or movie once,
    characters joined, newest first; talk-show and news appearances left out."""
    seen, order = {}, []
    for c in (d or {}).get("cast") or []:
        kind, i = c.get("media_type"), c.get("id")
        if kind not in ("movie", "tv") or not isinstance(i, int):
            continue
        if any(g in TMDB_SKIP_GENRES for g in c.get("genre_ids") or []):
            continue
        k = "%s/%d" % (kind, i)
        ch = str(c.get("character") or "").strip()
        if k in seen:
            if ch and ch not in seen[k]["characters"]:
                seen[k]["characters"].append(ch)
            continue
        date = str(c.get("release_date") if kind == "movie" else c.get("first_air_date") or "")[:10]
        seen[k] = {"id": k, "kind": kind, "title": str((c.get("title") if kind == "movie" else c.get("name")) or ""), "date": date,
                   "image": (TMDB_IMG + c["poster_path"]) if c.get("poster_path") else "", "url": "https://www.themoviedb.org/%s" % k,
                   "characters": [ch] if ch else [], "episodes": int(c.get("episode_count") or 0) if kind == "tv" else 0, "site": "tmdb"}
        order.append(k)
    out = [seen[k] for k in order if seen[k]["title"]]
    out.sort(key=lambda s: s["date"] or "", reverse=True)
    return {"total": len(out), "scenes": out, "capped": False}


def tmdb_credits(st, tid):
    if not re.match(r"^\d{1,10}$", str(tid or "")):
        raise RuntimeError("not a TMDB person id")
    key, lang = tmdb_ini(st)
    hdr, qs = {"Accept": "application/json", "User-Agent": UA}, {"language": lang}
    if key.startswith("eyJ") and len(key) > 100:
        hdr["Authorization"] = "Bearer " + key
    else:
        qs["api_key"] = key
    req = urllib.request.Request("https://api.themoviedb.org/3/person/%s/combined_credits?%s" % (tid, urllib.parse.urlencode(qs)), headers=hdr)
    try:
        with web(req) as res:
            d = json.loads(res.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        raise RuntimeError("TMDB did not accept the key" if e.code in (401, 403) else "TMDB does not know that person" if e.code == 404 else "TMDB answered %s" % e.code)
    except Exception as e:  # network, TLS, a body that is not JSON (the key is never in the text)
        raise RuntimeError(why("TMDB", e).replace(key, "***"))
    return tmdb_credits_shape(d)


def tmdb_episodes_shape(show, seasons):
    """A TMDB show and its seasons ({season number: [episode, ...]} as /tv/<id>/season/<n> lists them) in group-fixer shape
    (pure). Specials (season 0) and rows with no episode number are left out; episodes by season then number."""
    out = []
    sid = (show or {}).get("id")
    for sn, eps in (seasons or {}).items():
        if not isinstance(sn, int) or sn < 1:
            continue
        for e in eps or []:
            n = e.get("episode_number")
            if not isinstance(n, int):
                continue
            out.append({"season": sn, "episode": n, "title": str(e.get("name") or ""), "date": str(e.get("air_date") or "")[:10],
                        "overview": str(e.get("overview") or ""),
                        "url": "https://www.themoviedb.org/tv/%s/season/%d/episode/%d" % (sid, sn, n)})
    out.sort(key=lambda e: (e["season"], e["episode"]))
    return {"show": {"id": sid, "name": str((show or {}).get("name") or ""), "date": str((show or {}).get("first_air_date") or "")[:10]},
            "episodes": out}


def tmdb_get(path, key, lang):
    hdr, qs = {"Accept": "application/json", "User-Agent": UA}, {"language": lang}
    if key.startswith("eyJ") and len(key) > 100:
        hdr["Authorization"] = "Bearer " + key
    else:
        qs["api_key"] = key
    req = urllib.request.Request("https://api.themoviedb.org/3/%s?%s" % (path, urllib.parse.urlencode(qs)), headers=hdr)
    try:
        with web(req) as res:
            return json.loads(res.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        raise RuntimeError("TMDB did not accept the key" if e.code in (401, 403) else "TMDB does not know that show" if e.code == 404 else "TMDB answered %s" % e.code)
    except Exception as e:  # network, TLS, a body that is not JSON (the key is never in the text)
        raise RuntimeError(why("TMDB", e).replace(key, "***"))


def tmdb_episodes(st, tv):
    """Every episode of a TMDB show (a season is one request; a short pause between them)."""
    if not re.match(r"^\d{1,10}$", str(tv or "")):
        raise RuntimeError("not a TMDB show id")
    key, lang = tmdb_ini(st)
    show = tmdb_get("tv/%s" % tv, key, lang)
    seasons = {}
    for s in show.get("seasons") or []:
        n = s.get("season_number")
        if not isinstance(n, int) or n < 1:
            continue
        seasons[n] = (tmdb_get("tv/%s/season/%d" % (tv, n), key, lang).get("episodes")) or []
        time.sleep(0.25)
    return tmdb_episodes_shape(show, seasons)


# ── TheArmorer (read-only proxy: the browser may not call it) ────────────────
ARMORER_DEFAULT = "http://127.0.0.1:9876"
ARMORER_PATHS = ("moviedb/tmdb/titles", "moviedb/work/title", "moviedb/filmycast/title", "moviedb/imdb/title", "moviedb/imdb/titles", "moviedb/imdb/person", "moviedb/imdb/studio", "moviedb/combined/title")
_LAN4 = [ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]
_LAN6 = ipaddress.ip_network("fe80::/10")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """TheArmorer's answer is taken as it comes: never sent on to another address."""

    def redirect_request(self, *a, **k):
        return None


def armorer_opener():
    """urllib's opener for TheArmorer: no proxy from the environment, no redirects."""
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())


def armorer_url(base, path, params):
    """The address of one allow-listed TheArmorer read (pure). The base must be http on this machine or a private network;
    the path must be one of ARMORER_PATHS exactly."""
    if path not in ARMORER_PATHS:
        raise RuntimeError("that TheArmorer call is not allowed")
    u = urllib.parse.urlsplit(str(base or "").strip())
    host = u.hostname or ""
    if u.scheme != "http" or not host:
        raise RuntimeError("TheArmorer's address must be http://host:port")
    if host != "localhost":
        try:
            ip = ipaddress.ip_address(host)
        except ValueError:
            raise RuntimeError("TheArmorer's address must be this machine or a private network")
        if not (ip.is_loopback or (ip.version == 4 and any(ip in n for n in _LAN4)) or (ip.version == 6 and ip in _LAN6)):
            raise RuntimeError("TheArmorer's address must be this machine or a private network")
    root = "%s://%s%s" % (u.scheme, ("[%s]" % host) if ":" in host else host, (":%d" % u.port) if u.port else "")
    qs = urllib.parse.urlencode({k: str(v) for k, v in (params or {}).items() if v is not None})
    return "%s/api/%s%s" % (root, path, ("?" + qs) if qs else "")


def armorer_base(st):
    """TheArmorer's address from this plugin's setting `armorerUrl` (default ARMORER_DEFAULT)."""
    d = st.q('{ configuration { plugins(include: ["%s"]) } }' % PLUGIN_ID)
    mine = ((d.get("configuration") or {}).get("plugins") or {}).get(PLUGIN_ID) or {}
    return str(mine.get("armorerUrl") or "").strip() or ARMORER_DEFAULT


def armorer_get(st, path, params):
    base = armorer_base(st)
    url = armorer_url(base, path, params)
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": UA})
    try:
        with armorer_opener().open(req, timeout=60) as res:
            return json.loads(res.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            detail = str((json.loads(e.read().decode("utf-8")) or {}).get("detail") or "")[:160]
        except Exception:
            pass
        raise RuntimeError("TheArmorer answered %s%s" % (e.code, (": " + detail) if detail else ""))
    except Exception as e:  # not running, wrong address, a body that is not JSON
        raise RuntimeError("TheArmorer is not answering at %s (%s)" % (base, re.sub(r"\s+", " ", str(getattr(e, "reason", e)) or type(e).__name__)[:80]))


def armorer_ping(st):
    base = armorer_base(st)
    armorer_get(st, "moviedb/tmdb/titles", {"q": "a"})
    return {"ok": True, "url": base}


# ── Filmycast ────────────────────────────────────────────────────────────────
FC_HOST = "https://filmycast.com"


def filmycast_credits_shape(page):
    """The credit cards of a Filmycast profile page in catalog shape (pure). A card is a <span class="credit-card-item">
    with no link: its address is in the onclick text. Newest first; a title once."""
    out, seen = [], set()
    parts = re.split(r'(?=<[a-z]+\b[^>]*\bcredit-card-item\b)', str(page or ""))
    for blk in parts[1:]:
        head = blk[:blk.find(">") + 1] if ">" in blk else blk
        m = re.search(r"https?://[^'\"\s)]+", head)
        if not m:
            continue
        path = urllib.parse.urlsplit(m.group(0)).path
        t = re.match(r"^/shows/(tv-show|movie)/([A-Za-z0-9._-]+)$", path) or re.match(r"^/shows/([a-z0-9-]+)/((?!released-in-)[a-z0-9-]+-\d{4})$", path, re.I)
        if not t:
            continue
        key = path[len("/shows/"):].lower()
        if key in seen:
            continue
        seen.add(key)
        card = blk[:6000]
        nm = re.search(r'class="[^"]*credit-title-text[^"]*"[^>]*\btitle="([^"]*)"', card) or re.search(r'\btitle="([^"]*)"[^>]*class="[^"]*credit-title-text', card)
        title = html.unescape(nm.group(1)).strip() if nm else ""
        ym = re.search(r"credit-title-text.*?\((\d{4})\)", card, re.S)
        img = re.search(r'<img[^>]*\bsrc="([^"]+)"', card)
        src = html.unescape(img.group(1)) if img else ""
        role = re.search(r'class="[^"]*text-accent[^"]*"[^>]*>\s*([^<]*?)\s*<', card)
        kind = "tv" if t.group(1).lower() == "tv-show" or 'data-type="tv-show"' in head else "movie"
        out.append({"id": "fc:" + key, "kind": kind, "title": title, "date": (ym.group(1) + "-01-01") if ym else "",
                    "image": src if src.startswith("http") else (FC_HOST + "/" + src.lstrip("/") if src else ""),
                    "url": FC_HOST + path, "characters": [html.unescape(role.group(1))] if role and role.group(1).strip() else [], "episodes": 0, "site": "filmycast"})
    out = [c for c in out if c["title"]]
    out.sort(key=lambda s: s["date"] or "", reverse=True)
    return {"total": len(out), "scenes": out, "capped": False}


def filmycast_credits(slug):
    if not re.match(r"^[a-z0-9][a-z0-9._-]{0,80}$", str(slug or "")):
        raise RuntimeError("not a Filmycast profile")
    req = urllib.request.Request("%s/%s" % (FC_HOST, slug), headers={"User-Agent": BROWSER_UA, "Accept": "text/html"})
    try:
        with web(req) as res:
            page = res.read(6000000).decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raise RuntimeError("Filmycast does not know that profile" if e.code == 404 else "Filmycast answered %s" % e.code)
    except Exception as e:
        raise RuntimeError(why("Filmycast", e))
    if re.search(r"<title>\s*Just a moment", page, re.I):
        raise RuntimeError("Filmycast asked for a bot check")
    return filmycast_credits_shape(page)


def main():
    try:
        inp = json.loads(sys.stdin.read() or "{}")
    except Exception:
        inp = {}
    args, conn = inp.get("args") or {}, inp.get("server_connection")
    mode = args.get("mode")
    try:
        if mode == "ping":
            out = {"ok": True, "python": sys.version.split()[0], "version": VERSION}
        elif mode == "tmdb":
            out = tmdb_credits(Stash(conn), str(args.get("person") or ""))
        elif mode == "tmdb_episodes":
            out = tmdb_episodes(Stash(conn), str(args.get("tv") or ""))
        elif mode == "armorer":
            out = armorer_get(Stash(conn), str(args.get("path") or ""), args.get("params") or {})
        elif mode == "armorer_ping":
            out = armorer_ping(Stash(conn))
        elif mode == "filmycast":
            out = filmycast_credits(str(args.get("person") or ""))
        else:
            raise RuntimeError("unknown mode")
        answer(out, None)
    except Exception as e:
        answer(None, str(e))


if __name__ == "__main__":
    main()
