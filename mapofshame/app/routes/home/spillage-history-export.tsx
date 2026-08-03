import { useState } from "react";

interface SpillageHistoryExportProps {
  spillageId: string;
}

// The export CSV now includes a full hourly rainfall timeline (not just one
// reading per status change), so an unbounded export could pull a sensor's
// entire history. Default to a bounded range instead of leaving it blank.
const DEFAULT_RANGE_DAYS = 30;

function formatDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export default function SpillageHistoryExport({ spillageId }: SpillageHistoryExportProps) {
  const [from, setFrom] = useState(() => formatDateInput(new Date(Date.now() - DEFAULT_RANGE_DAYS * 24 * 60 * 60 * 1000)));
  const [to, setTo] = useState(() => formatDateInput(new Date()));

  const invalidRange = from !== "" && to !== "" && from > to;

  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const qs = params.toString();
  const href = `/api/spillage-history/${spillageId}/export${qs ? `?${qs}` : ""}`;

  return (
    <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid #e1e0d9" }}>
      <div style={{ fontWeight: 500, color: "#1976d2", marginBottom: 8, fontSize: 14 }}>
        Export history
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
        <label style={{ fontSize: 12, color: "#52514e", display: "flex", flexDirection: "column", gap: 4 }}>
          From
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
            style={{ fontSize: 13, padding: "4px 6px" }}
          />
        </label>
        <label style={{ fontSize: 12, color: "#52514e", display: "flex", flexDirection: "column", gap: 4 }}>
          To
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
            style={{ fontSize: 13, padding: "4px 6px" }}
          />
        </label>
        <a
          href={invalidRange ? undefined : href}
          download
          aria-disabled={invalidRange}
          style={{
            fontSize: 13,
            padding: "6px 14px",
            background: invalidRange ? "#c7c6c0" : "#1976d2",
            color: "#fff",
            borderRadius: 4,
            textDecoration: "none",
            pointerEvents: invalidRange ? "none" : "auto",
          }}
        >
          Export CSV
        </a>
      </div>
      {invalidRange && (
        <div style={{ color: "#d03b3b", fontSize: 12, marginTop: 6 }}>"From" date must be before "To" date.</div>
      )}
      <div style={{ color: "#898781", fontSize: 11, marginTop: 6 }}>
        Defaults to the last {DEFAULT_RANGE_DAYS} days — clear both fields to export all recorded history.
      </div>
    </div>
  );
}
