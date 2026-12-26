# fbsr

Thin Docker wrapper around upstream [`demodude4u/Factorio-FBSR`](https://github.com/demodude4u/Factorio-FBSR). Replaces the old Spring Boot `fbsr-wrapper` directory.

The image builds upstream FBSR at container build time and runs `bot-run` with the Web API enabled at runtime. The Web API contract (`POST /blueprint`, JSON body with `blueprint` and `return-single-image`, `image/png` response when `return-single-image: true`) is consumed by [`backend/src/FactorioTech.Core/Services/FbsrClient.cs`](../backend/src/FactorioTech.Core/Services/FbsrClient.cs).

## First-run prerequisites

The first time the `fbsr-data` volume is empty, the container builds a profile from scratch. This requires:

- **A Factorio install with a Linux x64 binary**, mounted read-write at `.local/volumes/factorio`. FBSR runs `bin/x64/factorio` to dump `data.raw`, and reads the sprites from `data/`. The Linux download from factorio.com has both. The headless download has no sprites; the `data/` folder of a Steam install (tested with the macOS one) works when combined with the `bin/` of the headless download of the same version.
- **Memory**: the asset build uses a 5 GB heap by default (`FBSR_BUILD_HEAP`). Docker Desktop's VM needs more than that, or the build is killed.

Mod portal credentials are not needed: the vanilla profile (base game and Space Age) only uses files from the install.

The image runs as `linux/amd64`, because the bundled WebP encoder has no arm64 Linux build. On Apple Silicon it's emulated, which makes the asset build slower.

After the first build, the resulting `profiles/`, `build/`, and `assets/` directories live in the `fbsr-data` named volume and subsequent boots skip straight to `bot-run`. They don't need the Factorio install or the memory of the build any more.

## Running without a Factorio install

A server only needs the image and a filled data volume (about 95 MB), not the install (4.2 GB). Build the assets once on another machine as described above, and copy its volume. `docker volume ls` shows its full name, with Docker Compose it starts with the name of the project:

```sh
# On the machine that built the assets
docker run --rm -v <project>_fbsr-data:/data:ro alpine tar -C /data -cz config.json profiles build assets > fbsr-data.tar.gz

# On the server, before the first start of the renderer
docker run --rm -i -v <project>_fbsr-data:/data alpine tar -C /data -xz < fbsr-data.tar.gz
```

`FACTORIO_INSTALL` can stay set there, a missing or empty folder is fine. If the volume has no assets, or with `FBSR_FORCE_REBUILD=1`, the container stops with a message that it needs the install. For new assets, rebuild them on the other machine and copy the volume again.

## Knobs (env vars)

| Var | Default | Purpose |
|---|---|---|
| `FACTORIO_INSTALL` | _(required to build the assets)_ | Path to Factorio install (typically `/mnt/factorio`) |
| `FBSR_PROFILE` | `vanilla` | Profile name; must exist or be `vanilla` (auto-created) |
| `FBSR_WEBAPI_PORT` | `8080` | Web API bind port |
| `FBSR_BUILD_HEAP` | `5g` | `-Xmx` value for the one-time asset build |
| `FBSR_FORCE_REBUILD` | unset | Set to `1` to regenerate the profile on next start |
| `FBSR_ATLAS_CACHE` | `/data/atlas-cache` | Folder for decoded sprite atlases, up to 1.1 GB. Can be deleted at any time. Set it to an empty value to turn it off |

## Layout

- `Dockerfile` — multi-stage build, pins three upstream repos via `ARG`s (see `FBSR_REF`, `FDW_REF`, `DCBA_REF`).
- `entrypoint.sh` — writes `config.json` on first boot, runs `profile-default-vanilla` + `build`, then `bot-run`. The path of the install is only in `config.json` during the build, because `bot-run` exits if it's there and the install isn't.
- `patches/` — changes that aren't merged upstream. For Factorio 2.1: `0001` is [PR #169](https://github.com/demodude4u/Factorio-FBSR/pull/169) (the recycler moved to its own mod), `0002` is [PR #172](https://github.com/demodude4u/Factorio-FBSR/pull/172) (built-in mods depend on each other). `0003` makes the Web API read the `max_width` and `max_height` that the renderer already supports, and adds `supersample`. `0004` loads a sprite atlas when a blueprint needs it, instead of all of them at the start (64 MB each). `0005` keeps the decoded atlases on the disk, because decoding them takes most of the time of the first drawing after a break. Drop a patch once `FBSR_REF` contains it.
- `smoke-test.sh` — renders a small blueprint and checks that a PNG of the requested size comes back.

## Bumping upstream

```sh
# Verify upstream master is healthy
gh api repos/demodude4u/Factorio-FBSR/commits/master --jq '.sha,.commit.message'

# Pin to a specific SHA in docker-compose.yaml or as a build arg:
docker build \
  --build-arg FBSR_REF=<sha> \
  --build-arg FDW_REF=<sha> \
  --build-arg DCBA_REF=<sha> \
  fbsr
```

Before rolling out a bump, rebuild the assets with `FBSR_FORCE_REBUILD=1` and run `fbsr/smoke-test.sh`. CI can't do this, because it has no Factorio install.
