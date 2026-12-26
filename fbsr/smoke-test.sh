#!/usr/bin/env bash
set -euo pipefail

# Renders one blueprint with the request that FbsrClient.cs sends, and checks
# that a PNG comes back. Needs a running fbsr with its assets built.
#
# Usage: fbsr/smoke-test.sh [url] [output.png]

URL="${1:-http://localhost:8080}"
OUT="${2:-$(mktemp)}"

BODY="$(python3 - <<'PY'
import base64, json, zlib

blueprint = {
    "blueprint": {
        "item": "blueprint",
        "label": "smoke test",
        "icons": [{"index": 1, "signal": {"name": "assembling-machine-1"}}],
        "entities": [
            {"entity_number": 1, "name": "assembling-machine-1", "position": {"x": 1.5, "y": 1.5}, "recipe": "iron-gear-wheel"},
            {"entity_number": 2, "name": "inserter", "position": {"x": 3.5, "y": 1.5}, "direction": 4},
            {"entity_number": 3, "name": "transport-belt", "position": {"x": 4.5, "y": 0.5}, "direction": 8},
            {"entity_number": 4, "name": "transport-belt", "position": {"x": 4.5, "y": 1.5}, "direction": 8},
            {"entity_number": 5, "name": "transport-belt", "position": {"x": 4.5, "y": 2.5}, "direction": 8},
        ],
        "version": 562949958402048,
    }
}
encoded = "0" + base64.b64encode(zlib.compress(json.dumps(blueprint).encode())).decode()
print(json.dumps({"blueprint": encoded, "return-single-image": True, "max_width": 200, "max_height": 200, "supersample": 2}))
PY
)"

curl --fail --silent --show-error --max-time 120 \
    --header "Content-Type: application/json" \
    --data-binary "${BODY}" --output "${OUT}" "${URL%/}/blueprint"

if [[ "$(head -c 8 "${OUT}" | od -An -tx1 | tr -d ' \n')" != "89504e470d0a1a0a" ]]; then
    echo "not a PNG: $(head -c 500 "${OUT}")" >&2
    exit 1
fi

# width and height are at bytes 16 to 23 of a PNG
read -r WIDTH HEIGHT < <(python3 -c 'import struct, sys; print(*struct.unpack(">II", open(sys.argv[1], "rb").read()[16:24]))' "${OUT}")
if (( WIDTH > 200 || HEIGHT > 200 )); then
    echo "the size limit was ignored: ${WIDTH}x${HEIGHT}" >&2
    exit 1
fi

echo "ok: ${WIDTH}x${HEIGHT}, $(wc -c < "${OUT}" | tr -d ' ') bytes in ${OUT}"
