"use client";

import { useMemo } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import type { LatLngExpression } from "leaflet";

export default function GeographyMap({
  latitude,
  longitude,
  countryName,
}: {
  latitude: number | null;
  longitude: number | null;
  countryName: string | null;
}) {
  const center: LatLngExpression = useMemo(
    () => latitude !== null && longitude !== null ? [latitude, longitude] : [20, 0],
    [latitude, longitude],
  );

  return (
    <MapContainer
      key={`${latitude ?? "world"}-${longitude ?? "world"}`}
      center={center}
      zoom={latitude !== null && longitude !== null ? 5 : 2}
      minZoom={2}
      maxZoom={18}
      scrollWheelZoom
      className="geography-leaflet-map"
      aria-label="Interactive map centered on your approximate country"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {latitude !== null && longitude !== null && countryName && (
        <CircleMarker
          center={[latitude, longitude]}
          radius={9}
          pathOptions={{ color: "#fff", weight: 3, fillColor: "#6d5dfc", fillOpacity: 0.95 }}
        >
          <Popup>Your approximate IP location · {countryName}</Popup>
        </CircleMarker>
      )}
    </MapContainer>
  );
}
