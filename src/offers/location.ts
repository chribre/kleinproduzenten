// Coarsening locations (privacy).
//
// The exact location of a garden is often someone's home address, so publicly
// we only show an approximate point.
//
// How: a fixed grid of roughly 400 × 400 m cells covers the earth, and the
// real point is replaced by the centre of its cell.
//
// Why a fixed grid instead of random jitter? With randomness every new offer
// from the same garden would land somewhere else, and averaging many offers
// would reveal the real place. With the grid all offers from one place
// always land on the same point.

export const GRID_METERS = 400;

// Metres per degree of latitude (roughly the same everywhere).
const METERS_PER_DEGREE_LAT = 111_320;

export type Point = { lat: number; lon: number };

export function coarsen(point: Point, gridMeters: number = GRID_METERS): Point {
  // 1. Latitude (north–south): grid rows
  const latStep = gridMeters / METERS_PER_DEGREE_LAT;
  const row = Math.floor(point.lat / latStep);
  const lat = (row + 0.5) * latStep;

  // 2. Longitude (east–west): a degree of longitude shrinks towards the poles,
  //    so the column width is computed for the middle of the row. That middle
  //    is the same for every point in the row, so the grid stays fixed.
  const metersPerDegreeLon = METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
  const lonStep = gridMeters / metersPerDegreeLon;
  const column = Math.floor(point.lon / lonStep);
  const lon = (column + 0.5) * lonStep;

  return { lat: round(lat), lon: round(lon) };
}

// 5 decimal places are about 1 metre, precise enough for a cell centre.
function round(value: number): number {
  return Math.round(value * 100_000) / 100_000;
}

export function isValidPoint(point: Point): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lon) &&
    point.lat >= -85 &&
    point.lat <= 85 &&
    point.lon >= -180 &&
    point.lon <= 180
  );
}
