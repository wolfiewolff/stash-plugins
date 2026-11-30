# stash-plugins

My [Stash](https://github.com/stashapp/stash) plugins, published as a plugin source index. Made from the official
[plugins-repo-template](https://github.com/stashapp/plugins-repo-template).

## Install

In Stash: **Settings → Plugins → Available Plugins → Add Source**, then use this URL (give it any name and local path):

```
https://wolfiewolff.github.io/stash-plugins/main/index.yml
```

The plugins then appear in the list to install and update.

## Plugins

| Plugin | What it does | Needs |
|---|---|---|
| [MSB Toolkit](plugins/MSBToolkit) | Extra tabs for Performers Toolkit: Leehee Express sets, a performer's movies and TV (TMDB, Filmycast, IMDb) against your groups, a Group Fixer, and Sets and IMDb tabs on a studio's page | Performers Toolkit; Python; the TMDB-API scraper's key for TMDB |
| [MSBPluginTaskManager](plugins/MSBPluginTaskManager) | Plugin task manager: title changer and performer activity | CommunityScriptsUILibrary |

## Adding or changing a plugin

Each plugin lives in `plugins/<id>/` with its yml named `<id>.yml`. The index and the zip are built on every push to
`main` by [build_site.sh](build_site.sh); the version shown in Stash is the yml `version:` plus the plugin folder's last
commit, so raise `version:` in the yml when you release.

Two comment lines in a plugin's yml steer the build:

- `# requires: OtherPluginId` lists a plugin it needs (comma-separated for several).
- `# ignore: test/* docs/* *__pycache__*` lists files left out of the zip (zip patterns; `*` also matches `/`).
  This line is an addition to the stock template, which has no ignore support for plugins.

Changes from the stock template: the `# ignore:` support above, and a fix for `IFS=$'\n'` in front of the dependency
line, which leaked into the rest of the script and broke the ignore patterns of every plugin built after one with a
`# requires:` line. Also the plugin's name and description are written to the index as quoted strings: the stock template
stripped their quotes, so a description containing `: ` made the whole index invalid YAML and Stash refused it
(`yaml: line 4: mapping values are not allowed in this context`).

## Tests

`node --test` and `python -m unittest discover -s test -p "test_*.py"` inside `plugins/MSBToolkit`;
`node --test` inside `plugins/MSBPluginTaskManager`.

## License

[AGPL-3.0](LICENCE), the template's default. Change it before publishing if you want a different one.
