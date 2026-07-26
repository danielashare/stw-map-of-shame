import { fetchSpillageHistory, type SpillageHistoryEntry } from "../scripts/spillages";
import { STATUS_META } from "../scripts/spillage-types";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function parseBound(value: string | null, endOfDay: boolean): number | null {
  if (!value) return null;
  if (!DATE_ONLY.test(value)) return NaN;
  return Date.parse(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function buildCsv(history: SpillageHistoryEntry[]): string {
  const header = ["Recorded At", "Status", "Precipitation (mm)"];
  const rows = history.map((entry) => [
    new Date(entry.recorded_at).toISOString(),
    STATUS_META[entry.status]?.label ?? "Unknown",
    entry.precipitation_mm === null ? "" : String(entry.precipitation_mm),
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

  const csv = buildCsv(fetchSpillageHistory(params.id, since, until));

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${buildFilename(params.id, fromParam, toParam)}"`,
    },
  });
}
