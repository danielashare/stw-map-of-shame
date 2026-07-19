import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { SpillageStatus, type SpillageHistoryEntry } from "~/scripts/spillage-types";

const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const STATUS_META: Record<SpillageStatus, { label: string; color: string }> = {
  [SpillageStatus.Start]: { label: "Spilling", color: "#d03b3b" },
  [SpillageStatus.Stop]: { label: "Not spilling", color: "#0ca30c" },
  [SpillageStatus.Offline]: { label: "Offline", color: "#898781" },
};

interface Segment {
  status: SpillageStatus;
  start: number;
  end: number;
}

function buildSegments(history: SpillageHistoryEntry[], windowStart: number, windowEnd: number): Segment[] {
  if (history.length === 0) return [];

  const segments: Segment[] = [];
  for (let i = 0; i < history.length; i++) {
    const start = Math.max(history[i].recorded_at, windowStart);
    const end = i + 1 < history.length ? history[i + 1].recorded_at : windowEnd;
    if (end <= start) continue;
    segments.push({ status: history[i].status, start, end });
  }
  return segments;
}

function formatDuration(ms: number): string {
  const hours = ms / (60 * 60 * 1000);
  if (hours < 1) return `${Math.max(1, Math.round(ms / 60000))} min`;
  if (hours < 48) return `${Math.round(hours)} hr`;
  return `${Math.round(hours / 24)} days`;
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export default function SpillageHistoryChart({ spillageId }: { spillageId: number }) {
  const fetcher = useFetcher<{ history: SpillageHistoryEntry[] }>();
  const [hovered, setHovered] = useState<number | null>(null);
  const loadedFor = useRef<number | null>(null);

  useEffect(() => {
    if (loadedFor.current === spillageId) return;
    loadedFor.current = spillageId;
    fetcher.load(`/api/spillage-history/${spillageId}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spillageId]);

  const now = Date.now();
  const windowStart = now - WINDOW_MS;
  const history = fetcher.data?.history ?? [];
  const segments = buildSegments(history, windowStart, now);
  const rangeStart = segments.length > 0 ? segments[0].start : windowStart;
  const totalRange = now - rangeStart;

  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontWeight: 500, color: "#1976d2", marginBottom: 8, fontSize: 14 }}>
        Last 30 days
      </div>

      {fetcher.state === "loading" && segments.length === 0 && (
        <div style={{ color: "#898781", fontSize: 13 }}>Loading history…</div>
      )}

      {fetcher.state !== "loading" && segments.length === 0 && (
        <div style={{ color: "#898781", fontSize: 13 }}>No history recorded yet.</div>
      )}

      {segments.length > 0 && (
        <>
          <div
            role="img"
            aria-label={`Status history for the last ${formatDuration(totalRange)}`}
            style={{
              display: "flex",
              width: "100%",
              height: 28,
              background: "#e1e0d9",
            }}
          >
            {segments.map((segment, index) => (
              <div
                key={index}
                tabIndex={0}
                onMouseEnter={() => setHovered(index)}
                onMouseLeave={() => setHovered((current) => (current === index ? null : current))}
                onFocus={() => setHovered(index)}
                onBlur={() => setHovered((current) => (current === index ? null : current))}
                style={{
                  position: "relative",
                  flexGrow: segment.end - segment.start,
                  flexBasis: 0,
                  minWidth: 2,
                  background: STATUS_META[segment.status]?.color ?? "#898781",
                  marginRight: index < segments.length - 1 ? 2 : 0,
                  cursor: "pointer",
                  outline: "none",
                  borderTopLeftRadius: index === 0 ? 4 : 0,
                  borderBottomLeftRadius: index === 0 ? 4 : 0,
                  borderTopRightRadius: index === segments.length - 1 ? 4 : 0,
                  borderBottomRightRadius: index === segments.length - 1 ? 4 : 0,
                }}
              >
                {hovered === index && (
                  <div
                    style={{
                      position: "absolute",
                      bottom: "calc(100% + 8px)",
                      left: "50%",
                      transform: "translateX(-50%)",
                      background: "#0b0b0b",
                      color: "#fff",
                      padding: "6px 10px",
                      borderRadius: 6,
                      fontSize: 12,
                      whiteSpace: "nowrap",
                      zIndex: 1100,
                      pointerEvents: "none",
                    }}
                  >
                    <strong>{STATUS_META[segment.status]?.label ?? "Unknown"}</strong>
                    {" · "}
                    {formatDuration(segment.end - segment.start)}
                    <div style={{ color: "#c3c2b7", marginTop: 2 }}>
                      {formatDate(segment.start)} – {formatDate(segment.end)}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#898781", marginTop: 4 }}>
            <span>{formatDate(rangeStart)}</span>
            <span>Today</span>
          </div>

          <div style={{ display: "flex", gap: 16, marginTop: 10, flexWrap: "wrap" }}>
            {Object.values(SpillageStatus)
              .filter((value): value is SpillageStatus => typeof value === "number")
              .map((status) => (
                <div key={status} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#52514e" }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: STATUS_META[status]?.color,
                      display: "inline-block",
                    }}
                  />
                  {STATUS_META[status]?.label}
                </div>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
