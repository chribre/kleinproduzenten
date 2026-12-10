// Instance configuration.
//
// Every value comes from an environment variable (see .env.example), so each
// community can adapt its instance without touching the code.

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
  // Time zone for dates shown on pages (servers usually run in UTC)
  timeZone: read('TIMEZONE', 'Europe/Berlin'),
  // Folder for uploaded images
  uploadDir: read('UPLOAD_DIR', './data/uploads'),
};
