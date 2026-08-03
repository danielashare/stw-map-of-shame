import {
  fetchSpillageHistory,
  fetchRainfallForSpillage,
  sumRainfall,
  type SpillageHistoryEntry,
  type RainfallEntry,
} from "../scripts/spillages";
import { STATUS_META, RAINFALL_LOOKBACK_HOURS, type SpillageStatus } from "../scripts/spillage-types";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_MS = 60 * 60 * 1000;
const RAINFALL_LOOKBACK_MS = RAINFALL_LOOKBACK_HOURS * HOUR_MS;

function parseBound(value: string | null, endOfDay: boolean): number | null {
  if (!value) return null;
  if (!DATE_ONLY.test(value)) return NaN;
  return Date.parse(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

interface TimelineRow {
  recordedAt: number;
  status: SpillageStatus | null;
  rainThisHour: number | null;
  rainPrecedingLookback: number | null;
}

// Merges status-change events and hourly rainfall into a single chronological
// timeline (rather than two separate tables) so the exported CSV reads as one
// continuous record of "what was the status, and how much had it rained"
// instead of requiring the reader to cross-reference two tables. `now` bounds
// the timeline so a row is never included for a time that hasn't happened yet
// - regardless of what's actually sitting in rainfall_history - since this is
// evidence sent to a regulator and must only ever show what actually occurred.
function buildTimeline(history: SpillageHistoryEntry[], rainfall: RainfallEntry[], now: number): TimelineRow[] {
  const statusTimestamps = new Set(history.map((h) => h.recorded_at));
  const rainByHour = new Map(rainfall.map((r) => [r.recorded_at, r.precipitation_mm]));
  const allTimestamps = Array.from(new Set([...statusTimestamps, ...rainByHour.keys()]))
    .filter((t) => t <= now)
    .sort((a, b) => a - b);

  return allTimestamps.map((t) => {
    let status: SpillageStatus | null = null;
    for (const h of history) {
      if (h.recorded_at > t) break;
      status = h.status;
    }
    const hourBucket = Math.floor(t / HOUR_MS) * HOUR_MS;

    return {
      recordedAt: t,
      status,
      rainThisHour: rainByHour.get(hourBucket) ?? null,
      rainPrecedingLookback: sumRainfall(rainfall, t - RAINFALL_LOOKBACK_MS, t),
    };
  });
}

function buildCsv(history: SpillageHistoryEntry[], rainfall: RainfallEntry[], now: number): string {
  const header = ["Recorded At", "Status", "Rainfall This Hour (mm)", `Rainfall Preceding ${RAINFALL_LOOKBACK_HOURS}h (mm)`];
  const rows = buildTimeline(history, rainfall, now).map((row) => [
    new Date(row.recordedAt).toISOString(),
    row.status !== null ? STATUS_META[row.status]?.label ?? "Unknown" : "",
    row.rainThisHour === null ? "" : String(row.rainThisHour),
    row.rainPrecedingLookback === null ? "" : String(row.rainPrecedingLookback),
  ]);
  return "﻿" + [header, ...rows].map((row) => row.map(csvField).join(",")).join("\r\n") + "\r\n";
}

function buildFilename(id: string, from: string | null, to: string | null): string {
  const parts = [`spillage-history-${id}`];
  if (from) parts.push(`from-${from}`);
  if (to) parts.push(`to-${to}`);
  return `${parts.join("_")}.csv`;
}

export async function loader({ params, request }: { params: { id: string }; request: Request }): Promise<Response> {
  const url = new URL(request.url);
  const fromParam = url.searchParams.get("from");
  const toParam = url.searchParams.get("to");

  const since = parseBound(fromParam, false);
  const until = parseBound(toParam, true);

  if (Number.isNaN(since) || Number.isNaN(until)) {
    return new Response("Invalid date format for 'from' or 'to'; expected YYYY-MM-DD.", { status: 400 });
  }
  if (since !== null && until !== null && since > until) {
    return new Response("'from' date must not be after 'to' date.", { status: 400 });
  }

  const now = Date.now();
  // A `to` of today resolves to today's 23:59:59 - clamp it to `now` so the
  // query itself can never reach into the future, even if `until` says otherwise.
  const effectiveUntil = until !== null ? Math.min(until, now) : now;

  const history = fetchSpillageHistory(params.id, since, effectiveUntil);

  // Fetch rainfall with a lookback buffer before `since` so the rolling
  // preceding-rainfall column is correct for the very first rows in the range.
  const rainfallSince = (since ?? history[0]?.recorded_at ?? now) - RAINFALL_LOOKBACK_MS;
  const rainfall = fetchRainfallForSpillage(params.id, rainfallSince, effectiveUntil);

  const csv = buildCsv(history, rainfall, now);

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${buildFilename(params.id, fromParam, toParam)}"`,
    },
  });
}
