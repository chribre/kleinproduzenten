// Standorte vergröbern (Datenschutz).
//
// Der genaue Ort eines Gartens ist oft die Wohnadresse. Deshalb zeigen wir
// öffentlich nur einen ungefähren Punkt.
//
// Wie: Wir legen ein festes Gitter mit Zellen von etwa 400 × 400 Metern über
// die Erde und ersetzen den echten Punkt durch die Mitte seiner Zelle.
//
// Warum ein festes Gitter und kein zufälliges Verschieben? Bei Zufall würde
// jedes neue Angebot vom selben Garten an einer anderen Stelle landen. Aus
// vielen Angeboten könnte man dann den echten Ort ausrechnen (Mittelwert).
// Beim Gitter landen alle Angebote vom selben Ort immer auf demselben Punkt.

export const GRID_METERS = 400;

// So viele Meter entspricht ein Breitengrad (überall auf der Erde ungefähr gleich).
const METERS_PER_DEGREE_LAT = 111_320;

export type Point = { lat: number; lon: number };

export function coarsen(point: Point, gridMeters: number = GRID_METERS): Point {
  // 1. Breite (Nord-Süd): Zeilen des Gitters
  const latStep = gridMeters / METERS_PER_DEGREE_LAT;
  const row = Math.floor(point.lat / latStep);
  const lat = (row + 0.5) * latStep;

  // 2. Länge (Ost-West): Ein Längengrad wird Richtung Pol schmaler.
  //    Deshalb rechnen wir die Breite der Spalte für die Mitte der Zeile aus.
  //    Weil die Zeilenmitte für alle Punkte der Zeile gleich ist, bleibt das Gitter fest.
  const metersPerDegreeLon = METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
  const lonStep = gridMeters / metersPerDegreeLon;
  const column = Math.floor(point.lon / lonStep);
  const lon = (column + 0.5) * lonStep;

  return { lat: round(lat), lon: round(lon) };
}

// 5 Nachkommastellen sind etwa 1 Meter, genauer muss der Mittelpunkt nicht sein.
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
