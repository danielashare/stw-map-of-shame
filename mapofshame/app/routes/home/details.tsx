
import React, { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import type { Feature, Geometry } from "geojson";
import type { Spillage } from "~/scripts/spillages";
import { RAINFALL_LOOKBACK_HOURS, type SpillageHistoryEntry } from "~/scripts/spillage-types";
import SpillageHistoryChart from "./spillage-history-chart";
import SpillageHistoryExport from "./spillage-history-export";

interface DetailsParams {
    selectedFeature: Feature<Geometry, Spillage["properties"]> | null,
    setSelectedFeature: (feature: Feature<Geometry, Spillage["properties"]> | null) => void
};

// Below this width the details panel takes over the whole screen instead of
// floating as a card, matching Tailwind's default `sm` breakpoint.
const MOBILE_BREAKPOINT = "(max-width: 640px)";

function useIsMobile(): boolean {
    const [isMobile, setIsMobile] = useState(() =>
        typeof window !== "undefined" ? window.matchMedia(MOBILE_BREAKPOINT).matches : false
    );

    useEffect(() => {
        const mql = window.matchMedia(MOBILE_BREAKPOINT);
        const onChange = () => setIsMobile(mql.matches);
        onChange();
        mql.addEventListener("change", onChange);
        return () => mql.removeEventListener("change", onChange);
    }, []);

    return isMobile;
}

function describeRain(rainfallPrecedingMm: number | null): string {
    if (rainfallPrecedingMm === null) return "No data";
    if (rainfallPrecedingMm > 0) return `${rainfallPrecedingMm.toFixed(1)}mm in preceding ${RAINFALL_LOOKBACK_HOURS}h`;
    return `No rain in preceding ${RAINFALL_LOOKBACK_HOURS}h`;
}

export default function Details({ selectedFeature, setSelectedFeature }: DetailsParams) {
    const fetcher = useFetcher<{ history: SpillageHistoryEntry[]; rainfallPrecedingMm: number | null }>();
    const loadedFor = useRef<string | null>(null);
    const spillageId = selectedFeature?.properties.Id ?? null;
    const isMobile = useIsMobile();

    useEffect(() => {
        if (spillageId === null || loadedFor.current === spillageId) return;
        loadedFor.current = spillageId;
        fetcher.load(`/api/spillage-history/${spillageId}`);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [spillageId]);

    if (!selectedFeature) return null;

    const history = fetcher.data?.history ?? [];
    const rain =
      fetcher.state === "loading" && history.length === 0
        ? "Loading…"
        : describeRain(fetcher.data?.rainfallPrecedingMm ?? null);

    const details = [
      { label: "Company", value: selectedFeature.properties.Company },
      { label: "Status", value: selectedFeature.properties.Status === 1 ? "Active" : "Resolved" },
      { label: "Status Start", value: new Date(selectedFeature.properties.StatusStart).toLocaleString() },
      { label: `Rainfall (${RAINFALL_LOOKBACK_HOURS}h)`, value: rain },
      { label: "Latest Event Start", value: new Date(selectedFeature.properties.LatestEventStart).toLocaleString() },
      { label: "Latest Event End", value: new Date(selectedFeature.properties.LatestEventEnd).toLocaleString() },
      { label: "Receiving Water Course", value: selectedFeature.properties.ReceivingWaterCourse },
      { label: "Latitude", value: selectedFeature.properties.Latitude },
      { label: "Longitude", value: selectedFeature.properties.Longitude },
      { label: "Last Updated", value: new Date(selectedFeature.properties.LastUpdated).toLocaleString() },
    ];

    const Cell = ({ value }: { value: string | number }) => {
      return (
        <td
          style={{
            padding: "8px 0 8px 0",
            verticalAlign: "top",
            wordBreak: "break-word",
            maxWidth: 400,
            minWidth: 200,
            width: 200,
            textOverflow: "ellipsis",
            overflow: "hidden",
            fontFamily: "inherit",
            whiteSpace: "nowrap",
            position: "relative"
          }}
        >
          {value}
        </td>
      );
    };

    return (
      <div
        style={isMobile ? {
          position: "fixed",
          inset: 0,
          width: "100%",
          background: "#fff",
          color: "#222",
          zIndex: 1000,
          maxHeight: "100%",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column"
        } : {
          position: "absolute",
          top: 20,
          right: 20,
          width: 540,
          background: "#fff",
          color: "#222",
          borderRadius: 10,
          boxShadow: "0 2px 16px rgba(0,0,0,0.25)",
          zIndex: 1000,
          maxHeight: "90%",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column"
        }}
      >
        {/* Header */}
        <div
          style={{
            background: "#1976d2",
            color: "#fff",
            padding: isMobile
              ? "calc(18px + env(safe-area-inset-top)) 24px 18px 24px"
              : "18px 24px 18px 24px",
            borderTopLeftRadius: isMobile ? 0 : 10,
            borderTopRightRadius: isMobile ? 0 : 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: 56,
          }}
        >
          <span style={{ fontSize: 20, fontWeight: 600, letterSpacing: 0.5 }}>Spillage Details</span>
          <button
            style={{
              border: "none",
              background: "none",
              color: "#fff",
              fontSize: 28,
              cursor: "pointer",
              marginLeft: 12,
              lineHeight: 1,
              padding: 0,
              fontWeight: 400
            }}
            onClick={() => setSelectedFeature(null)}
            aria-label="Close"
          >
            ×
          </button>
        </div>
        {/* Details Table */}
        <div
          style={{
            padding: isMobile ? "24px 24px calc(24px + env(safe-area-inset-bottom)) 24px" : 24,
            overflowY: "auto",
            flex: 1,
          }}
        >
          <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0 }}>
            <tbody>
              {details.map(({ label, value }) => (
                <tr key={label}>
                  <td
                    style={{
                      fontWeight: 500,
                      padding: "8px 12px 8px 0",
                      verticalAlign: "top",
                      color: "#1976d2",
                      whiteSpace: "nowrap",
                      textOverflow: "ellipsis",
                      overflow: "hidden",
                      minWidth: 140,
                      width: 140,
                      maxWidth: 180
                    }}
                  >
                    {label}
                  </td>
                  <Cell value={value} />
                </tr>
              ))}
            </tbody>
          </table>
          {spillageId != null && (
            <>
              <SpillageHistoryChart history={history} loading={fetcher.state === "loading"} />
              <SpillageHistoryExport spillageId={spillageId} />
            </>
          )}
        </div>
      </div>
    );
}