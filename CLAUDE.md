# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Repository layout

Monorepo with three deployable components plus infra:

- **`backend/`** — ASP.NET Core 10, three projects: `FactorioTech.Api` (REST), `FactorioTech.Identity` (Duende IdentityServer), `FactorioTech.Core` (domain + EF). Tests in `backend/test/FactorioTech.Tests`.
- **`frontend/`** — TanStack Start + Vite + React + TypeScript. Routes are file-based under `src/routes/`. Stitches for CSS-in-JS. Auth0 via `@auth0/auth0-spa-js` (client) and a server route handler at `src/routes/api/auth.$.ts`.
- **`fbsr-wrapper/`** — Spring Boot HTTP wrapper around Factorio-FBSR for blueprint rendering.
- **`infrastructure/`**, **`deploy/`**, **`scripts/`**, **`.local/`** — infra-as-code, deploy configs, dev scripts, local secrets/volumes.

The full stack runs locally via `docker-compose up --detach --build --remove-orphans`. See `README.md` for OAuth/cert setup.

## Commands

Run frontend commands through `scripts/frontend.sh`. It changes to `frontend/` and puts the Node version of `.nvmrc` on the `PATH`, with its npm 10 (npm 11 rejects the lockfile). It also installs the dependencies when `node_modules` doesn't match the lockfile, by cloning them from another worktree's install if there is one. So don't run `npm ci`, and don't copy or link `node_modules` yourself:

```bash
scripts/frontend.sh npm run type-check
scripts/frontend.sh npm run test:changed         # tests that import a file changed since origin/main
scripts/frontend.sh npm test                     # all unit tests
scripts/frontend.sh npx vitest run src/utils     # some of them
```

While working on a change, run `test:changed`. It misses changes that no test imports, such as `serve-prod.mjs`, dependencies and config, so run all tests after those. CI runs all of them in about a minute, so there is no need to run them all again after they passed or after a clean rebase.

Don't use `npx -p node@22`, which adds several seconds to every command.

Run backend commands through `scripts/backend.sh`. It changes to `backend/` and uses the .NET SDK of `global.json`, which it downloads the first time:

```bash
scripts/backend.sh dotnet test --filter Type=Fast                      # seconds, without Docker
scripts/backend.sh dotnet test --filter FullyQualifiedName~LoginTests  # one class
scripts/backend.sh dotnet test                                         # all, needs Docker for its containers
```

Don't start a container for the SDK. The first build of a worktree takes more than twice as long there.

## Waiting

- Run a long command in the background and end the turn or do other work. The harness reports when it finishes, so don't poll its output with `sleep`.
- CI takes about 1 minute for the unit tests of each component and 5 minutes for the images and e2e tests. Watch the pull request with the tool of your harness, or run `gh pr checks <number> --watch --fail-fast` in the background.
- When a script has to wait for a server, poll the server every second instead of sleeping for a fixed time.

## Architecture references

Read the relevant doc before making non-trivial changes in a component:

- **Backend** — [`.claude/backend-architecture.md`](.claude/backend-architecture.md). Conventions for the ASP.NET Core projects: layering, `[AutoConstructor]` DI, sealed-record service results, rich domain entities, EF/Postgres patterns, view-model + HAL `_links` mapping, NodaTime, testing tiers.
- **Frontend testing** — [`.claude/frontend-testing.md`](.claude/frontend-testing.md). Vitest + RTL conventions: query priority, components-vs-hooks rules, TanStack Router/Query patterns, MSW guidance, and the test helpers worth adding as the suite grows.

(Frontend architecture and fbsr-wrapper docs not yet written — ask before authoring one.)

## General

- The backend is the source of truth for the OpenAPI spec; the frontend's API client is generated from it. Keep XML docs and `[ProducesResponseType]` accurate on controller actions.
- Don't mix concerns across project boundaries — `FactorioTech.Core` must not reference `FactorioTech.Api`.
- Don't introduce new DI frameworks, mappers (e.g. AutoMapper), or validation libraries — the existing patterns (`AutoConstructor`, hand-written `ToViewModel` extensions, DataAnnotations + `Hellang.Middleware.ProblemDetails`) are deliberate.
