
import React from "react";
import type { Feature, Geometry } from "geojson";
import type { Spillage } from "~/scripts/spillages";
import SpillageHistoryChart from "./spillage-history-chart";

interface DetailsParams {
    selectedFeature: Feature<Geometry, Spillage["properties"]> | null,
    setSelectedFeature: (feature: Feature<Geometry, Spillage["properties"]> | null) => void
};

export default function Details({ selectedFeature, setSelectedFeature }: DetailsParams) {
    if (!selectedFeature) return null;

    const details = [
      { label: "Company", value: selectedFeature.properties.Company },
      { label: "Status", value: selectedFeature.properties.Status === 1 ? "Active" : "Resolved" },
      { label: "Status Start", value: new Date(selectedFeature.properties.StatusStart).toLocaleString() },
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
        style={{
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
            padding: "18px 24px 18px 24px",
            borderTopLeftRadius: 10,
            borderTopRightRadius: 10,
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
            padding: 24,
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
          {selectedFeature.id != null && (
            <SpillageHistoryChart spillageId={Number(selectedFeature.id)} />
          )}
        </div>
      </div>
    );
}