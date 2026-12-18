# CLAUDE.md — flightaware-mcp

Guidance for Claude working in this repo.

## TL;DR

**FlightAware AeroAPI** (v4) MCP server. Wraps the AeroAPI REST API
(`https://aeroapi.flightaware.com/aeroapi`) and exposes 34 tools (incl. fa_healthcheck) to Claude over
stdio: flight lookup/search/positions/count/track/position/route/map/history/
canonical, airport boards + counts + routes + delays + weather + nearby +
canonical, operators, aircraft owner, scheduled flights, Foresight predictive
search, and flight-alert management.

Auth is an AeroAPI key (`AEROAPI_API_KEY`) sent in the **`x-apikey`** header —
AeroAPI does **not** use `Authorization: Bearer`. This is the bearer/direct-API
archetype: reads go through the fleet-shared `createApiClient` (configured with
a non-Bearer `tokenHeader`); mutations go through `write()`, which uses the same
client's `fetchRaw` because AeroAPI returns the new-resource id in the `Location`
header on create and an empty body on delete (neither fits a JSON-only client) —
so writes share the timeout, cancellation, 429 retry and 401/429 messages. No fetchproxy.

## Environment

```
AEROAPI_API_KEY=<key>            # Required. Create at https://www.flightaware.com/aeroapi/portal/
AEROAPI_OUTPUT_DIR=<dir>         # Optional. Where flight-map PNGs are written on a LOCAL install (default: ~/Downloads/flightaware-mcp); a per-call output_dir must be inside it. Hosted (MCP_DATA_DIR/MCP_BLOB_BASE_URL) never writes disk: deliverFile → inline image ≤10 MiB, else a signed blob link
AEROAPI_CACHE_TTL=<secs>        # Optional. Live-data read-cache TTL (default 15; 0 disables)
AEROAPI_STATIC_CACHE_TTL=<secs> # Optional. Reference-data read-cache TTL (default 3600; 0 disables)
MCP_CONFIRM_MODE=<mode>         # Optional. ask-user|auto|refuse for writes on clients without prompts (default ask-user; unrecognised = refuse)
MCP_CONFIRM_ELICITATION=<on|off> # Optional. off: never prompt; every client takes the MCP_CONFIRM_MODE path (for clients whose prompt never shows, e.g. opencode 2.0.x)
MCP_CONFIRM_TTL_SECONDS=<secs>  # Optional. confirmToken lifetime (default 600)
MCP_CONFIRM_SECRET=<secret>     # Optional. Token signing key (default random per process; set to survive restarts)
```

`client.get(path, { cache })` is backed by an in-memory cache keyed by full
path, with two TTL tiers to cut AeroAPI's per-query billing: **dynamic**
(`AEROAPI_CACHE_TTL`, default 15s) for live data, and **static**
(`AEROAPI_STATIC_CACHE_TTL`, default 3600s) for reference data that barely
changes — opted in per tool via `get(path, { cache: 'static' })` (airport/
operator info, `fa_list_*`, routes, aircraft owner, `fa_resolve_*`). Writes are
never cached, and a successful write clears the cache so a follow-up read is fresh. Tier note: alerts, `fa_get_flight_history`, and the `fa_resolve_*`
canonical tools require a Standard/Premium tier (Personal 401s).

Loaded via `loadDotenvSafely` from `.env` next to `dist/` (failure swallowed —
the .mcpb bundle has no dotenv). The config error is **deferred**: the server
boots without a key and the actionable error surfaces on the first tool call,
so the host's install-time `tools/list` probe still succeeds.

## Layout

- `src/client.ts` — `FlightAwareClient` (deferred config via `deferredEnv`; `get()` reads via
  `createApiClient`; `write()` mutations via `fetchRaw` + Location parsing).
- `src/tools/shared.ts` — path-segment guards (`FlightIdent`/`AirportCode`/
  `OperatorCode`/`AlertId`), pagination/date-window schemas and `qs()`. The flight-map PNG is
  written with mcp-utils' `resolveOutputDir` + `writeBinaryOutput`.
- `src/tools/hints.ts` — `_meta.mint` context-group hints (`travelMeta` =
  mcp-utils `mintMeta('travel')`) and the brief lines (mcp-utils `briefLine`)
  of the one canonical read, `fa_list_alerts` (*what's on*; ranged by `start`/`end`, filtered here by
  overlap because AeroAPI has no date filter for alerts);
  `tests/mint-hints.test.ts` holds the built bundle's tools/list to the
  contract (`expectMintHintContract`) and the repo's intent table.
- `src/view.ts` — the `view` rungs via mcp-utils `createViewKit` (compact =
  strip media URLs); `alertListKit` adds `brief` for `fa_list_alerts`.
- `src/tools/{flights,airports,operators,aircraft,schedules,alerts}.ts` — each
  exports `register*Tools(server)`; `index.ts` wires them via `runMcp`.

## Conventions

- **Confirmed writes.** Every alert mutation takes `confirmToken`
  (`confirmTokenParam`) and gates on `confirmAlertWrite()` in `alerts.ts`
  (mcp-utils `requireConfirmationWithFallback` + `confirmationFromEnv`). A client
  with elicitation gets a prompt; one without gets a phase-1 preview of the exact
  `{ method, path, body }` plus a token and NO network call, and only a repeat
  call with that token routes through `client.write()`. The request is hashed
  into the token, so a changed argument is refused as `DRAFT_CHANGED`.
  `MCP_CONFIRM_MODE` / `MCP_CONFIRM_ELICITATION` / `MCP_CONFIRM_TTL_SECONDS` / `MCP_CONFIRM_SECRET` tune it.
- **Path-injection guards.** `ident`/`id`/codes are interpolated into the URL
  path, so their zod schemas restrict the charset (see `shared.ts`).
- **Verify before trusting a shape.** Many response shapes are coded from the
  documented v4 surface and marked **[verify-pending]** in `docs/FLIGHTAWARE-API.md`
  — re-verify against a real 200 (free Personal key) before treating as confirmed.
- TDD; mock the network in tests. `npm test` typechecks `src` and `tests` (`tsconfig.test.json`, the mcp-utils test preset) before vitest.

## Fleet conventions

PR titles and labels, first-party dependency bumps, versioning (release-please owns it — never hand-bump), the version-carrying files and the `server.json` 100-char limit: see [`chrischall/workflows` `docs/fleet-conventions.md`](https://github.com/chrischall/workflows/blob/main/docs/fleet-conventions.md).
