#!/usr/bin/env bash
# Runs a command in backend/ with a .NET SDK that fits global.json:
#
#   scripts/backend.sh dotnet test --filter Type=Fast
#
# Uses the installed SDK if it fits, and downloads one to the cache the first time otherwise.
set -euo pipefail

cd "$(dirname "$0")/../backend"

channel=$(sed -nE 's/.*"version": "([0-9]+\.[0-9]+)\..*/\1/p' global.json)
cache="${XDG_CACHE_HOME:-$HOME/.cache}/factorio-builds-tech"
sdk=$cache/dotnet-$channel

export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1

# fails if no installed SDK fits global.json
if [ -d "$sdk" ] || ! dotnet --version > /dev/null 2>&1; then
    if [ ! -d "$sdk" ]; then
        echo "downloading the .NET $channel SDK to $cache" >&2
        mkdir -p "$cache"
        tmp=$(mktemp -d "$cache/download.XXXXXX")
        curl -fsSL https://dot.net/v1/dotnet-install.sh -o "$tmp/install.sh"
        bash "$tmp/install.sh" --channel "$channel" --install-dir "$tmp/sdk" --no-path >&2
        # another run may have finished first
        [ -d "$sdk" ] || mv "$tmp/sdk" "$sdk"
        rm -rf "$tmp"
    fi
    export DOTNET_ROOT=$sdk PATH="$sdk:$PATH"
fi

exec "$@"
