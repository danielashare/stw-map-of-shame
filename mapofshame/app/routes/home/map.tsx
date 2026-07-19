import type { Feature, FeatureCollection, Geometry } from "geojson";
import { MapContainer, TileLayer, GeoJSON } from "react-leaflet";
import Details from "./details";
import { useLocation, useNavigate } from "react-router";
import type { Spillage } from "~/scripts/spillages";

export default function SpillageMap({ data }: { data: Spillage[] }) {
  const location = useLocation();
  const navigate = useNavigate();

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

  function handleFeatureClick(feature: Feature<Geometry, Spillage["properties"]> | null) {
    const params = new URLSearchParams(location.search);
    if (feature?.properties?.Id) {
      params.set("spillage", String(feature.properties.Id));
    } else {
      params.delete("spillage");
    }
    navigate({ search: params.toString() }, { replace: false });
  }

  const geoJsonData: FeatureCollection = {
    type: "FeatureCollection",
    features: data.filter(f => f?.geometry != null) as unknown as Feature[]
  };

  return (
    <div className="fullscreen-map">
      <MapContainer
        center={[55.3781, -3.4360]}
        zoom={6}
        minZoom={5}
        maxZoom={15}
        bounds={[[49.5, -10.5], [61.0, 2.0]]}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <GeoJSON data={geoJsonData} onEachFeature={(feature, layer) => {
          layer.on({
            click: () => handleFeatureClick(feature)
          });
        }} />
      </MapContainer>
      {selectedFeature && (
        <Details selectedFeature={selectedFeature} setSelectedFeature={handleFeatureClick} />
      )}
    </div>
  );
}
