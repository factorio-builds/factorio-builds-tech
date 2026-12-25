#!/usr/bin/env bash
# Runs a command in frontend/ with the Node version of .nvmrc and the npm that comes with it:
#
#   scripts/frontend.sh npm test
#   scripts/frontend.sh npx vitest run src/utils
#
# Uses that version from the PATH or nvm, and downloads it to the cache the first time otherwise.
set -euo pipefail

cd "$(dirname "$0")/../frontend"

major=$(cat .nvmrc)
cache="${XDG_CACHE_HOME:-$HOME/.cache}/factorio-builds-tech"

download_node() {
    local os arch url name tmp
    os=$(uname -s | tr '[:upper:]' '[:lower:]')
    arch=$(uname -m)
    case $arch in
        x86_64) arch=x64 ;;
        aarch64) arch=arm64 ;;
    esac
    url="https://nodejs.org/dist/latest-v$major.x"
    mkdir -p "$cache"
    tmp=$(mktemp -d "$cache/download.XXXXXX")
    echo "downloading Node $major to $cache" >&2
    curl -fsSL "$url/SHASUMS256.txt" | grep -- "-$os-$arch.tar.gz\$" > "$tmp/checksum"
    name=$(awk '{ print $2 }' "$tmp/checksum")
    curl -fsSL "$url/$name" -o "$tmp/$name"
    (cd "$tmp" && shasum -a 256 -c checksum >&2)
    tar -xzf "$tmp/$name" -C "$tmp"
    # another run may have finished first
    [ -d "$cache/node-$major" ] || mv "$tmp/${name%.tar.gz}" "$cache/node-$major"
    rm -rf "$tmp"
}

if [[ $(node -v 2> /dev/null) != v$major.* ]]; then
    # the last match is the one to use
    for bin in "$cache/node-$major/bin" "${NVM_DIR:-$HOME/.nvm}/versions/node/v$major."*/bin; do
        [ -x "$bin/node" ] && node_bin=$bin
    done
    if [ -z "${node_bin:-}" ]; then
        download_node
        node_bin=$cache/node-$major/bin
    fi
    export PATH="$node_bin:$PATH"
fi

exec "$@"
