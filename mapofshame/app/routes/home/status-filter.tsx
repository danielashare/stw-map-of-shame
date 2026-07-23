import { useState } from "react";
import { STATUS_META, SpillageStatus } from "~/scripts/spillage-types";

interface StatusFilterProps {
  selectedStatuses: Set<SpillageStatus>;
  onToggle: (status: SpillageStatus) => void;
}

// Matches Leaflet's own control styling (.leaflet-bar / .leaflet-touch) so this
// control reads as part of the map's own UI rather than a bolted-on overlay.
const CONTROL_BORDER = "2px solid rgba(0,0,0,0.2)";
const CONTROL_SHADOW = "0 1px 5px rgba(0,0,0,0.4)";
const BUTTON_SIZE = 34;

export default function StatusFilter({ selectedStatuses, onToggle }: StatusFilterProps) {
  const [expanded, setExpanded] = useState(false);

  const statuses = Object.values(SpillageStatus).filter(
    (value): value is SpillageStatus => typeof value === "number"
  );

  return (
    <div
      style={{
        position: "absolute",
        bottom: "calc(20px + env(safe-area-inset-bottom))",
        left: "calc(20px + env(safe-area-inset-left))",
        zIndex: 1000,
      }}
    >
      {expanded && (
        <div
          style={{
            position: "absolute",
            bottom: BUTTON_SIZE + 10,
            left: 0,
            width: 200,
            background: "#fff",
            backgroundClip: "padding-box",
            border: CONTROL_BORDER,
            borderRadius: 4,
            boxShadow: CONTROL_SHADOW,
            padding: "10px 14px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#222" }}>
              Filter by status
            </div>
            <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>
              Choose which sensor states to show on the map.
            </div>
          </div>
          {statuses.map((status) => (
            <label
              key={status}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 14,
                color: "#222",
                cursor: "pointer",
                userSelect: "none",
              }}
            >
              <input
                type="checkbox"
                checked={selectedStatuses.has(status)}
                onChange={() => onToggle(status)}
              />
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
            </label>
          ))}
        </div>
      )}
      <button
        onClick={() => setExpanded(e => !e)}
        aria-label={expanded ? "Hide status filter" : "Show status filter"}
        aria-expanded={expanded}
        style={{
          width: BUTTON_SIZE,
          height: BUTTON_SIZE,
          background: "#fff",
          backgroundClip: "padding-box",
          border: CONTROL_BORDER,
          borderRadius: 4,
          boxShadow: CONTROL_SHADOW,
          cursor: "pointer",
          padding: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 4,
        }}
      >
        <span style={{ width: 16, height: 2, background: "#333", borderRadius: 1, display: "block" }} />
        <span style={{ width: 16, height: 2, background: "#333", borderRadius: 1, display: "block" }} />
        <span style={{ width: 16, height: 2, background: "#333", borderRadius: 1, display: "block" }} />
      </button>
    </div>
  );
}
