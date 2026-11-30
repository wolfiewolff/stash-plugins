#!/bin/bash
# AGPLv3.0
# https://github.com/stashapp/CommunityScripts/blob/main/LICENSE

# builds a repository of plugins
# outputs to _site with the following structure:
# index.yml
# <plugin_id>.zip
# Each zip file contains the plugin.yml file and any other files in the same directory

outdir="$1"
if [ -z "$outdir" ]; then
    outdir="_site"
fi

rm -rf "$outdir"
mkdir -p "$outdir"

# A text value for index.yml that is always valid YAML. The stock template wrote the value with its quotes stripped,
# so a description containing ": " (or "#", or starting with a symbol) broke the whole index and Stash refused it with
# "yaml: line 4: mapping values are not allowed in this context". A value that is already quoted in the plugin's yml is
# kept as it is (it is valid YAML already); any other value gets double quotes, with \ and " escaped.
yamlScalar()
{
    case "$1" in
        \"*\"|\'*\') printf '%s' "$1" ;;
        *) printf '"%s"' "$(printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')" ;;
    esac
}

buildPlugin()
{
    f=$1
    # get the plugin id from the directory
    dir=$(dirname "$f")
    plugin_id=$(basename "$f" .yml)

    echo "Processing $plugin_id"

    # create a directory for the version
    version=$(git log -n 1 --pretty=format:%h -- "$dir"/*)
    updated=$(TZ=UTC0 git log -n 1 --date="format-local:%F %T" --pretty=format:%ad -- "$dir"/*)
    
    # create the zip file
    # copy other files
    zipfile=$(realpath "$outdir/$plugin_id.zip")

    # files and folders left out of the zip, from a "# ignore: pattern pattern" line in the plugin yml
    # (zip patterns, e.g. "test/* docs/* *__pycache__*"; this line is an addition to the stock template)
    ignore=$(grep "^# ignore:" "$f" | cut -c 10- | sed -e 's/\r//')

    # set -f: the patterns go to zip as they are, not expanded by the shell against the plugin's own files
    pushd "$dir" > /dev/null
    set -f
    zip -r "$zipfile" . ${ignore:+-x $ignore} > /dev/null
    set +f
    popd > /dev/null

    name=$(yamlScalar "$(grep "^name:" "$f" | head -n 1 | cut -d' ' -f2- | sed -e 's/\r//')")
    description=$(yamlScalar "$(grep "^description:" "$f" | head -n 1 | cut -d' ' -f2- | sed -e 's/\r//')")
    ymlVersion=$(grep "^version:" "$f" | head -n 1 | cut -d' ' -f2- | sed -e 's/\r//' -e 's/^"\(.*\)"$/\1/')
    version="$ymlVersion-$version"
    # (the stock template wrote IFS=$'\n' in front of this assignment; that sets IFS for the rest of the script and breaks
    # word splitting for every plugin built after one that has a "# requires:" line, so it is dropped)
    dep=$(grep "^# requires:" "$f" | cut -c 12- | sed -e 's/\r//')

    # write to spec index
    echo "- id: $plugin_id
  name: $name
  metadata:
    description: $description
  version: $version
  date: $updated
  path: $plugin_id.zip
  sha256: $(sha256sum "$zipfile" | cut -d' ' -f1)" >> "$outdir"/index.yml

    # handle dependencies
    if [ ! -z "$dep" ]; then
        echo "  requires:" >> "$outdir"/index.yml
        for d in ${dep//,/ }; do
            echo "    - $d" >> "$outdir"/index.yml
        done
    fi

    echo "" >> "$outdir"/index.yml
}

find ./plugins -mindepth 1 -name *.yml | while read file; do
    buildPlugin "$file"
done
