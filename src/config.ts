// Einstellungen der Instanz.
//
// Alle Werte kommen aus Umgebungsvariablen (siehe .env.example). So kann jede
// Gemeinde ihre Instanz anpassen, ohne den Code zu ändern.

function read(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Die Einstellung ${name} fehlt. Siehe .env.example.`);
  }
  return value;
}

const [centerLat, centerLon, centerZoom] = read('MAP_CENTER', '51.16,10.45,6')
  .split(',')
  .map(Number);

export const config = {
  publicUrl: read('PUBLIC_URL', 'http://localhost:3000'),
  instanceName: read('INSTANCE_NAME', 'Kleinproduzenten'),
  databaseUrl: read('DATABASE_URL'),
  port: Number(read('PORT', '3000')),
  mapStyleUrl: read('MAP_STYLE_URL', 'https://tiles.openfreemap.org/styles/liberty'),
  mapCenter: { lat: centerLat, lon: centerLon, zoom: centerZoom },
  // Zeitzone für Datum und Uhrzeit auf den Seiten (der Server selbst läuft oft in UTC)
  timeZone: read('TIMEZONE', 'Europe/Berlin'),
  // Ordner für hochgeladene Bilder
  uploadDir: read('UPLOAD_DIR', './data/uploads'),
};
