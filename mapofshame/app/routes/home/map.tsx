import L from "leaflet";
import { useEffect, useRef } from "react";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { MapContainer, TileLayer, GeoJSON, useMap } from "react-leaflet";
import Details from "./details";
import StatusFilter from "./status-filter";
import { useLocation, useNavigate } from "react-router";
import type { Spillage } from "~/scripts/spillages";
import { STATUS_META, SpillageStatus } from "~/scripts/spillage-types";

const ALL_STATUSES = Object.values(SpillageStatus).filter(
  (value): value is SpillageStatus => typeof value === "number"
);

const MIN_ZOOM = 5;
const MAX_ZOOM = 15;
const INITIAL_ZOOM = 6;
const MIN_MARKER_RADIUS = 3;
const MAX_MARKER_RADIUS = 9;

function radiusForZoom(zoom: number): number {
  const t = (zoom - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM);
  return MIN_MARKER_RADIUS + t * (MAX_MARKER_RADIUS - MIN_MARKER_RADIUS);
}

// Leaflet's GeoJSON layer only calls pointToLayer once, at creation, so the
// initial zoom's radius sticks even as the user zooms. This keeps every
// circleMarker's radius in sync with the current zoom level instead.
function ZoomScaledMarkers({ layerRef, layerKey }: { layerRef: React.RefObject<L.GeoJSON | null>; layerKey: string }) {
  const map = useMap();

  useEffect(() => {
    function updateRadii() {
      const radius = radiusForZoom(map.getZoom());
      layerRef.current?.eachLayer((layer) => {
        if (layer instanceof L.CircleMarker) {
          layer.setRadius(radius);
        }
      });
    }

    updateRadii();
    map.on("zoomend", updateRadii);
    return () => {
      map.off("zoomend", updateRadii);
    };
    // layerKey changes whenever the GeoJSON layer remounts (e.g. status filter
    // toggled), so re-run to size the freshly created markers correctly.
  }, [map, layerRef, layerKey]);

  return null;
}

export default function SpillageMap({ data }: { data: Spillage[] }) {
  const location = useLocation();
  const navigate = useNavigate();
  const geoJsonRef = useRef<L.GeoJSON | null>(null);

  // Derive selectedFeature from URL param
  const urlParams = new URLSearchParams(location.search);
  const spillageId = urlParams.get("spillage");
  let selectedFeature: Feature<Geometry, Spillage["properties"]> | null = null;
  if (spillageId) {
    const feature = data.find(f => String(f.properties?.Id) === spillageId);
    if (feature) {
      selectedFeature = feature as unknown as Feature<Geometry, Spillage["properties"]>;
    }
  }

  // Derive selectedStatuses from URL param; absent means all statuses are selected
  const statusParam = urlParams.get("status");
  let selectedStatuses: Set<SpillageStatus>;
  if (statusParam !== null) {
    const parsed = statusParam
      .split(",")
      .filter(s => s !== "")
      .map(s => Number(s))
      .filter((n): n is SpillageStatus => ALL_STATUSES.includes(n as SpillageStatus));
    selectedStatuses = new Set(parsed);
  } else {
    selectedStatuses = new Set(ALL_STATUSES);
  }

  function handleFeatureClick(feature: Feature<Geometry, Spillage["properties"]> | null) {
    const params = new URLSearchParams(location.search);
    if (feature?.properties?.Id) {
      params.set("spillage", String(feature.properties.Id));
    } else {
      params.delete("spillage");
    }
    navigate({ search: params.toString() }, { replace: false });
  }

  function handleStatusToggle(status: SpillageStatus) {
    const newSelection = new Set(selectedStatuses);
    if (newSelection.has(status)) {
      newSelection.delete(status);
    } else {
      newSelection.add(status);
    }

    const params = new URLSearchParams(location.search);
    if (newSelection.size === ALL_STATUSES.length) {
      params.delete("status");
    } else {
      params.set("status", [...newSelection].join(","));
    }
    navigate({ search: params.toString() }, { replace: false });
  }

  const geoJsonData: FeatureCollection = {
    type: "FeatureCollection",
    features: data.filter(f => f?.geometry != null && selectedStatuses.has(f.properties?.Status)) as unknown as Feature[]
  };

  // react-leaflet's GeoJSON layer only builds markers once at mount and never
  // reacts to `data` prop changes, so force a remount when the filter changes.
  const statusKey = [...selectedStatuses].sort((a, b) => a - b).join(",");

  return (
    <div className="fullscreen-map">
      <MapContainer
        center={[55.3781, -3.4360]}
        zoom={INITIAL_ZOOM}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        bounds={[[49.5, -10.5], [61.0, 2.0]]}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <GeoJSON
          key={statusKey}
          ref={geoJsonRef}
          data={geoJsonData}
          pointToLayer={(feature, latlng) =>
            L.circleMarker(latlng, {
              radius: radiusForZoom(INITIAL_ZOOM),
              weight: 2,
              color: "#fff",
              fillColor: STATUS_META[feature.properties?.Status as SpillageStatus]?.color ?? STATUS_META[SpillageStatus.Offline].color,
              fillOpacity: 0.9,
            })
          }
          onEachFeature={(feature, layer) => {
            layer.on({
              click: () => handleFeatureClick(feature)
            });
          }}
        />
        <ZoomScaledMarkers layerRef={geoJsonRef} layerKey={statusKey} />
      </MapContainer>
      {/* Fades the map into the status bar / notch / Dynamic Island area
          instead of leaving bare tiles showing through there, and keeps the
          iOS status bar icons legible against light-colored tiles. */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "calc(env(safe-area-inset-top, 0px) + 48px)",
          background: "linear-gradient(to bottom, rgba(0,0,0,0.35), rgba(0,0,0,0))",
          pointerEvents: "none",
          zIndex: 900,
        }}
      />
      <StatusFilter selectedStatuses={selectedStatuses} onToggle={handleStatusToggle} />
      {selectedFeature && (
        <Details selectedFeature={selectedFeature} setSelectedFeature={handleFeatureClick} />
      )}
    </div>
  );
}
