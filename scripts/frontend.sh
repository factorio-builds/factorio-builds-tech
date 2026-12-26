#!/usr/bin/env bash
# Runs a command in frontend/ with the Node version of .nvmrc and the npm that comes with it:
#
#   scripts/frontend.sh npm test
#   scripts/frontend.sh npx vitest run src/utils
#
# Uses that version from the PATH or nvm, and downloads it to the cache the first time otherwise.
# Installs the dependencies first if they don't match the lockfile. Other worktrees with the same
# lockfile get a copy-on-write clone of them, which takes about a second instead of a minute.
set -euo pipefail

cd "$(dirname "$0")/../frontend"

major=$(cat .nvmrc)
cache="${XDG_CACHE_HOME:-$HOME/.cache}/factorio-builds-tech"

# macOS and most Linux distributions have only one of the two
sha256() {
    if command -v sha256sum > /dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi
}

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
    # shellcheck disable=SC2064
    trap "rm -rf '$tmp'" EXIT
    echo "downloading Node $major to $cache" >&2
    curl -fsSL "$url/SHASUMS256.txt" | grep -- "-$os-$arch.tar.gz\$" > "$tmp/checksum"
    name=$(awk '{ print $2 }' "$tmp/checksum")
    curl -fsSL "$url/$name" -o "$tmp/$name"
    (cd "$tmp" && sha256 -c checksum >&2)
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

# The lockfile repeats the dependencies of package.json, so a change to its scripts installs nothing.
deps_key() {
    { uname -sm; node -v; cat package-lock.json .npmrc; } | sha256 | cut -c 1-16
}

# `cp -c` clones file by file and is as slow as an install. One clonefile call takes the whole folder.
clone_dir() {
    if [ "$(uname -s)" = Darwin ]; then
        /usr/bin/python3 -c '
import ctypes, os, sys
libc = ctypes.CDLL(None, use_errno=True)
if libc.clonefile(os.fsencode(sys.argv[1]), os.fsencode(sys.argv[2]), 0):
    sys.exit(os.strerror(ctypes.get_errno()))' "$1" "$2"
    else
        cp -a --reflink=always "$1" "$2"
    fi
}

# Deleting this many files takes a minute on a busy machine, so it happens in the background.
delete_later() {
    local trash
    trash=$(mktemp -d "$cache/trash.XXXXXX")
    mv "$@" "$trash"
    (nohup rm -rf "$trash" > /dev/null 2>&1 &)
}

install_deps() {
    local key entry tmp old
    key=$(deps_key)
    [ "$(cat node_modules/.deps-key 2> /dev/null)" = "$key" ] && return
    mkdir -p "$cache"
    entry=$cache/node_modules-$key

    [ -e node_modules ] && delete_later node_modules
    if [ -d "$entry" ] && clone_dir "$entry" node_modules; then
        touch "$entry"
        return
    fi

    npm ci --no-audit --no-fund >&2
    echo "$key" > node_modules/.deps-key

    tmp=$(mktemp -d "$cache/clone.XXXXXX")
    if clone_dir node_modules "$tmp/node_modules" 2> /dev/null && [ ! -d "$entry" ]; then
        mv "$tmp/node_modules" "$entry"
    fi
    delete_later "$tmp"

    # keep the three used last
    # shellcheck disable=SC2012
    old=$({ ls -dt "$cache"/node_modules-* 2> /dev/null || true; } | tail -n +4)
    [ -z "$old" ] || while read -r dir; do delete_later "$dir"; done <<< "$old"
}

case "$1 ${2:-}" in
    "npm ci") install_deps ;;
    "npm install" | "npm i" | "npm uninstall" | "npm update")
        # npm changes the lockfile and node_modules together
        "$@"
        [ ! -d node_modules ] || deps_key > node_modules/.deps-key
        ;;
    *)
        install_deps
        exec "$@"
        ;;
esac
