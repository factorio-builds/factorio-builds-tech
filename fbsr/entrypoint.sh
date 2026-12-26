#!/usr/bin/env bash
set -euo pipefail

# FBSR launcher: configures the renderer on first start, then runs `bot-run`.
#
# Required env (only when the assets have to be built: on the first start of a
# fresh ${FBSR_DATA} volume, or with FBSR_FORCE_REBUILD):
#   FACTORIO_INSTALL    — path to a Factorio install root (must contain bin/, data/)
#
# Optional:
#   FBSR_WEBAPI_PORT    — defaults to 8080
#   FBSR_PROFILE        — defaults to vanilla
#   FBSR_FORCE_REBUILD  — if "1", regenerates assets on this start
#   FBSR_ATLAS_CACHE    — folder for decoded sprites, defaults to ${FBSR_DATA}/atlas-cache;
#                         empty turns the cache off

FBSR_HOME="${FBSR_HOME:-/fbsr}"
FBSR_DATA="${FBSR_DATA:-/data}"
WEBAPI_PORT="${FBSR_WEBAPI_PORT:-8080}"
PROFILE="${FBSR_PROFILE:-vanilla}"
export FBSR_ATLAS_CACHE="${FBSR_ATLAS_CACHE-${FBSR_DATA}/atlas-cache}"

cd "${FBSR_DATA}"

fbsr() {
    # Always run from $FBSR_DATA so config.json + profiles/ resolve there.
    java -cp "${FBSR_HOME}/classes:${FBSR_HOME}/lib/*" com.demod.fbsr.FBSRMain "$@"
}

write_initial_config() {
    # Upstream requires mod portal credentials to be set, but only uses them to
    # download third-party mods. The vanilla profile has none.
    cat > "${FBSR_DATA}/config.json" <<EOF
{
    "discord": { "enabled": false },
    "webapi": {
        "enabled": true,
        "bind": "0.0.0.0",
        "port": ${WEBAPI_PORT},
        "local_storage": "${FBSR_DATA}/output"
    },
    "fbsr": {
        "profiles": "${FBSR_DATA}/profiles",
        "build":    "${FBSR_DATA}/build",
        "assets":   "${FBSR_DATA}/assets"
    },
    "factorio": {
        "install": null,
        "executable": null
    },
    "modportal": {
        "username": "${MODPORTAL_USERNAME:-unused}",
        "password": "${MODPORTAL_PASSWORD:-unused}"
    }
}
EOF
}

needs_build() {
    [[ "${FBSR_FORCE_REBUILD:-0}" == "1" ]] && return 0
    [[ ! -d "${FBSR_DATA}/profiles/${PROFILE}" ]] && return 0
    [[ ! -f "${FBSR_DATA}/assets/${PROFILE}.zip" ]] && return 0
    return 1
}

if needs_build && [[ -z "${FACTORIO_INSTALL:-}" || ! -d "${FACTORIO_INSTALL}/data" ]]; then
    echo ">>> fbsr: building the assets of profile '${PROFILE}' needs a Factorio install, and there is none at FACTORIO_INSTALL='${FACTORIO_INSTALL:-}'." >&2
    echo ">>> fbsr: mount one, or fill ${FBSR_DATA} with assets that were built on another machine (see fbsr/README.md)." >&2
    exit 1
fi

if [[ ! -f "${FBSR_DATA}/config.json" ]]; then
    echo ">>> fbsr: first run on this volume — writing config.json"
    write_initial_config
fi

if needs_build; then
    echo ">>> fbsr: building profile '${PROFILE}' (one-time; needs lots of heap)"
    fbsr cfg-factorio -install "${FACTORIO_INSTALL}"
    if [[ ! -d "${FBSR_DATA}/profiles/${PROFILE}" ]]; then
        fbsr profile-default-vanilla
    fi
    # Asset build can be heap-hungry. Override JAVA_TOOL_OPTIONS for this step.
    JAVA_TOOL_OPTIONS="-Xmx${FBSR_BUILD_HEAP:-5g}" fbsr build "${PROFILE}"
fi

# Only the build reads the install. The bot exits if config.json names one that
# isn't there, so it starts without it.
if grep -Eq '"install": *"' "${FBSR_DATA}/config.json"; then
    fbsr cfg-factorio -no-install
fi

echo ">>> fbsr: starting bot (Web API on :${WEBAPI_PORT})"
# bot-run stops when it reads anything from stdin, including the end of file that
# a container without a terminal gives it. This stdin stays open and silent.
exec java -cp "${FBSR_HOME}/classes:${FBSR_HOME}/lib/*" com.demod.fbsr.FBSRMain bot-run "${PROFILE}" < <(exec sleep infinity)
