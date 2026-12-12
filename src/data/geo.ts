import { geoAlbers, geoAlbersUsa } from "d3-geo";

// Matches the pre-projected us-atlas *-albers-10m.json files (975×610).
export const MAP_WIDTH = 975;
export const MAP_HEIGHT = 610;

export const projection = geoAlbersUsa().scale(1300).translate([487.5, 305]);

// The lower-48 part of `projection` without the Alaska/Hawaii insets, so it inverts anywhere.
export const flatProjection = geoAlbers().scale(1300).translate([487.5, 305]);

export function project(lon: number, lat: number): [number, number] {
  const p = projection([lon, lat]);
  if (!p) throw new Error(`Point ${lat},${lon} is outside the projection`);
  return [p[0], p[1]];
}

const EARTH_RADIUS_MILES = 3958.8;

export function milesBetween(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}
