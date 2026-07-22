# About Severn Trent Water Map of Shame

This project is being created to track sewage spillage in to rivers by Severn Trent. Only point in time data is exposed, but this app is being built to poll this data source every 15 minutes to create a historical dataset.

## Who Is This For

This app has been requested by an ecologist who will use this data to keep Severn Trent Water responsible for the sewage they are spilling.

## Data Set Information

Each spillage sensor can be in one of three states (offline, spilling, not spilling). It will also have a lat and long of where the sensor is.

## Planned Features

Planned features in order of importance:

- Map with markers of spillage sensors (Done)
- Each spillage sensor is clickable to show a modal of current information (Done)
- A stacked horizontal bar graph shows the last 30 days of spillage state (Done)
- Have a spillage sensor state filter on the main map page (Done)
- A integration with a weather service that can determine if it was raining at the sensor location at the time of a spillage
- Make the website mobile friendly
- Dedupe and simplify the codebase as much as possible
- A full page of information about a spillage sensor, rather than just a model that shows more historical data
- Perhaps some way to export a report about a spillage sensor that could be sent on an email

## Technology Used For Development

- `pnpm` is the package manager, don't use `npm` if `pnpm` can do it
- `docker` is used for both dev and prod
- `node` is the web server runtime

## Codebase Structure

The app itself lives in `mapofshame/` (a pnpm workspace) — run `pnpm dev`, `pnpm typecheck`, etc. from there, not the repo root.

- `app/routes/home/` — the main map route and its subcomponents (`map.tsx` the Leaflet map, `details.tsx` the selected-spillage side panel, `spillage-history-chart.tsx` the 30-day bar graph, `status-filter.tsx` the status filter panel). `home.tsx` is the route's loader/entry, fetching all spillages once via `fetchSpillagesFromDB()` — filtering (status, etc.) happens client-side in `map.tsx`, not in the loader.
- `app/scripts/spillage-types.ts` — canonical `SpillageStatus` enum (`Offline = -1, Stop = 0, Start = 1`) and `STATUS_META` (label + color per status). Reuse these rather than redefining status strings/colors.
- `app/scripts/spillages.ts` / `db.server.ts` — DB access (better-sqlite3) and the ArcGIS fetch that populates it.
- **URL state convention**: this app doesn't use React Router's `useSearchParams` anywhere — state like the selected spillage (`?spillage=`) and status filter (`?status=`) is read via `useLocation().search` + `URLSearchParams` and written via `useNavigate({ search })`. Follow this pattern for new URL-encoded UI state rather than introducing `useSearchParams`.
- **react-leaflet gotcha**: the `GeoJSON` layer only builds its Leaflet layer once at mount and ignores subsequent `data` prop changes (confirmed in `react-leaflet/lib/GeoJSON.js`). Any component that needs the rendered markers to change when `data` changes must force a remount, e.g. via a `key` derived from whatever changed.
- Styling throughout `app/routes/home/` is hand-rolled inline `style={{...}}` objects, not Tailwind classes (Tailwind is installed but only used minimally in `root.tsx`).