# About Severn Trent Water Map of Shame

This project is being created to track sewage spillage in to rivers by Severn Trent. Only point in time data is exposed, but this app is being built to poll this data source every 15 minutes to create a historical dataset.

## Who Is This For

This app has been requested by an ecologist who will use this data to keep Severn Trent Water responsible for the sewage they are spilling.

## Data Set Information

Each spillage sensor can be in one of three states (offline, spilling, not spilling). It will also have a lat and long of where the sensor is.

**Identity gotcha**: the ArcGIS feed's top-level `id` (and `OBJECTID`) is a per-poll record id, not a stable sensor identifier — it's different every time the feed is queried, even for the same physical sensor. `properties.Id` (e.g. `"SVT01998"`, called `ExternalId` in the DB) is the actual stable identifier. Anything that needs to recognize "the same sensor across polls" — DB primary keys, change-detection, weather lookups, history/details routing — must key off `ExternalId`/`properties.Id`, never `id`/`OBJECTID`. Getting this wrong fails silently (no errors, every sensor just looks "new" on every poll), and did for a while: it made `spillages`/`spillage_history` grow unbounded and made the weather integration fire far more Open-Meteo requests than intended.

## Planned Features

Planned features in order of importance:

- Map with markers of spillage sensors (Done)
- Each spillage sensor is clickable to show a modal of current information (Done)
- A stacked horizontal bar graph shows the last 30 days of spillage state (Done)
- Have a spillage sensor state filter on the main map page (Done)
- A integration with a weather service that can determine if it was raining at the sensor location at the time of a spillage (Done)
- Make the website mobile friendly (Done)
- Dedupe and simplify the codebase as much as possible
- A full page of information about a spillage sensor, rather than just a modal that shows more historical data
- Perhaps some way to export a report about a spillage sensor that could be sent on an email

## Technology Used For Development

- `pnpm` is the package manager, don't use `npm` if `pnpm` can do it
- `docker` is used for both dev and prod
- `node` is the web server runtime
- Weather data comes from Open-Meteo (`api.open-meteo.com/v1/forecast`, `current=precipitation`) — free, no API key. Free-tier limits: 600 calls/min, 5,000/hour, 10,000/day, and each comma-separated location in a batched request counts as one call toward those limits.

## Codebase Structure

The app itself lives in `mapofshame/` (a pnpm workspace) — run `pnpm dev`, `pnpm typecheck`, etc. from there, not the repo root.

- `app/routes/home/` — the main map route and its subcomponents (`map.tsx` the Leaflet map, `details.tsx` the selected-spillage side panel, `spillage-history-chart.tsx` the 30-day bar graph, `status-filter.tsx` the status filter panel). `home.tsx` is the route's loader/entry, fetching all spillages once via `fetchSpillagesFromDB()` — filtering (status, etc.) happens client-side in `map.tsx`, not in the loader. `details.tsx` owns the `/api/spillage-history/:id` fetch (keyed by `ExternalId`, not `id`) and passes the result down to `spillage-history-chart.tsx` as `history`/`loading` props, rather than each component fetching independently.
- `app/scripts/spillage-types.ts` — canonical `SpillageStatus` enum (`Offline = -1, Stop = 0, Start = 1`) and `STATUS_META` (label + color per status). Reuse these rather than redefining status strings/colors. `SpillageHistoryEntry.precipitation_mm` is nullable — `null` means no weather data (row predates the weather feature, or the Open-Meteo request failed/was rate-limited that tick), not "0mm".
- `app/scripts/spillages.ts` / `db.server.ts` — DB access (better-sqlite3) and the ArcGIS fetch that populates it. `spillages` is keyed by `ExternalId TEXT PRIMARY KEY`; `spillage_history.spillage_id` is also `ExternalId` text, not a numeric FK. `writeSpillageHistory` only inserts a new history row when a sensor's status actually changed since its last recorded row — that's also what triggers a weather lookup, so `precipitation_mm` only updates on real status transitions, not every poll.
- `app/scripts/weather.server.ts` — Open-Meteo integration for `precipitation_mm`. Batches changed sensors into comma-separated lat/lon requests, and geographically clusters them first (leader-clustering algorithm, 2-mile radius — nearby sensors share a weather grid cell anyway) to cut down how many distinct locations one poll needs to query. Aborts remaining weather lookups immediately on a `429`, but spillage/history rows still get written for every changed sensor regardless — unfetched sensors just get `precipitation_mm = null` for that tick rather than blocking the write.
- **URL state convention**: this app doesn't use React Router's `useSearchParams` anywhere — state like the selected spillage (`?spillage=`) and status filter (`?status=`) is read via `useLocation().search` + `URLSearchParams` and written via `useNavigate({ search })`. Follow this pattern for new URL-encoded UI state rather than introducing `useSearchParams`.
- **react-leaflet gotcha**: the `GeoJSON` layer only builds its Leaflet layer once at mount and ignores subsequent `data` prop changes (confirmed in `react-leaflet/lib/GeoJSON.js`). Any component that needs the rendered markers to change when `data` changes must force a remount, e.g. via a `key` derived from whatever changed.
- Styling throughout `app/routes/home/` is hand-rolled inline `style={{...}}` objects, not Tailwind classes (Tailwind is installed but only used minimally in `root.tsx`).

## Docker / Data Persistence

- `docker-compose.yml` (prod-style) runs `app` and `poller` services, both bind-mounting `./data:/data` on the host (`DB_PATH=/data/local.db`). The sqlite file is a plain host file at `data/local.db` next to the compose file, not a Docker-managed named volume — it survives container rebuilds/teardown and can be copied/backed up directly. `data/` is gitignored.
- `docker-compose.dev.yml` bind-mounts the whole repo into both containers for live-reload, but excludes `node_modules` *and* `.pnpm-store` from that shared bind mount (each as its own per-service anonymous volume). Both `app` and `poller` run `pnpm install` concurrently at container startup — if `.pnpm-store` were part of the shared bind mount, both containers would race on the same SQLite-backed pnpm store index and crash with `disk I/O error`. Don't remove that exclusion.
- Manually trigger a poll without waiting 15 minutes: `docker compose exec poller pnpm run cron` — hits the same volume `app` reads from, no restart needed.
- When testing schema or migration changes against real data, copy `local.db`/`data/local.db` to a scratch path first and run `DB_PATH=/path/to/scratch.db pnpm cron` (or `pnpm dev`) against the copy — both respect `DB_PATH`, so this is cheap insurance against mutating the real file.
- As of writing, this project isn't deployed/launched yet — for schema-breaking fixes the user has said resetting `local.db`/`data/` from scratch is fine rather than writing a data migration. Re-confirm this once real production data exists.