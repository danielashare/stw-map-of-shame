import { useLayoutEffect, useRef, useState } from "react";
import { SpillageStatus, STATUS_META, type SpillageHistoryEntry } from "~/scripts/spillage-types";

const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

interface Segment {
  status: SpillageStatus;
  start: number;
  end: number;
  precipitationMm: number | null;
}

function buildSegments(history: SpillageHistoryEntry[], windowStart: number, windowEnd: number): Segment[] {
  if (history.length === 0) return [];

  const segments: Segment[] = [];
  for (let i = 0; i < history.length; i++) {
    const start = Math.max(history[i].recorded_at, windowStart);
    const end = i + 1 < history.length ? history[i + 1].recorded_at : windowEnd;
    if (end <= start) continue;
    segments.push({ status: history[i].status, start, end, precipitationMm: history[i].precipitation_mm });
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

interface SpillageHistoryChartProps {
  history: SpillageHistoryEntry[];
  loading: boolean;
}

const TOOLTIP_EDGE_MARGIN = 8;

// The tooltip should stay within whichever ancestor actually clips/scrolls it
// (e.g. the details panel's scrollable body), not just the browser window —
// on desktop the panel is a fixed-width card far from the window edges.
function findClippingAncestor(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement;
  while (node && node !== document.body) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (/(auto|scroll|hidden)/.test(overflowX) || /(auto|scroll|hidden)/.test(overflowY)) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export default function SpillageHistoryChart({ history, loading }: SpillageHistoryChartProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [tooltipOffset, setTooltipOffset] = useState(0);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (hovered === null || !tooltipRef.current) return;

    const tooltip = tooltipRef.current;
    const rect = tooltip.getBoundingClientRect();
    const boundsEl = findClippingAncestor(tooltip);
    const bounds = boundsEl?.getBoundingClientRect() ?? {
      left: 0,
      right: window.innerWidth,
    };

    // rect already reflects the previously-applied offset, so back it out to find
    // where the tooltip would sit if it were still centered (offset 0).
    const idealLeft = rect.left - tooltipOffset;
    const idealRight = rect.right - tooltipOffset;

    let offset = 0;
    if (idealRight > bounds.right - TOOLTIP_EDGE_MARGIN) {
      offset = bounds.right - TOOLTIP_EDGE_MARGIN - idealRight;
    } else if (idealLeft < bounds.left + TOOLTIP_EDGE_MARGIN) {
      offset = bounds.left + TOOLTIP_EDGE_MARGIN - idealLeft;
    }

    if (offset !== tooltipOffset) setTooltipOffset(offset);
    // tooltipOffset intentionally omitted: it's read to un-apply the previous
    // offset above, not to retrigger this effect on its own change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hovered]);

  const now = Date.now();
  const windowStart = now - WINDOW_MS;
  const segments = buildSegments(history, windowStart, now);
  const rangeStart = segments.length > 0 ? segments[0].start : windowStart;
  const totalRange = now - rangeStart;

  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontWeight: 500, color: "#1976d2", marginBottom: 8, fontSize: 14 }}>
        Last 30 days
      </div>

      {loading && segments.length === 0 && (
        <div style={{ color: "#898781", fontSize: 13 }}>Loading history…</div>
      )}

      {!loading && segments.length === 0 && (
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
                    ref={tooltipRef}
                    style={{
                      position: "absolute",
                      bottom: "calc(100% + 8px)",
                      left: "50%",
                      transform: `translateX(calc(-50% + ${tooltipOffset}px))`,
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
                    {segment.precipitationMm !== null && (
                      <div style={{ color: "#c3c2b7", marginTop: 2 }}>
                        {segment.precipitationMm > 0
                          ? `🌧 Raining (${segment.precipitationMm.toFixed(1)}mm)`
                          : "☀️ Not raining"}
                      </div>
                    )}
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
