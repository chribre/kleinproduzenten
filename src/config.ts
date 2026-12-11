// Instance configuration.
//
// Every value comes from an environment variable (see .env.example), so each
// community can adapt its instance without touching the code.

function read(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`The setting ${name} is missing. See .env.example.`);
  }
  return value;
}

// Settings that may stay empty
function optional(name: string): string {
  return (process.env[name] ?? '').trim();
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
  // Map style in dark mode
  mapStyleDarkUrl: read('MAP_STYLE_DARK_URL', 'https://tiles.openfreemap.org/styles/dark'),
  mapCenter: { lat: centerLat, lon: centerLon, zoom: centerZoom },
  // Time zone for dates shown on pages (servers usually run in UTC)
  timeZone: read('TIMEZONE', 'Europe/Berlin'),
  // Place search while typing (src/site/place-search.ts). Empty = off.
  photonUrl: (process.env['PHOTON_URL'] ?? 'https://photon.komoot.io').trim(),
  // Folder for uploaded images
  uploadDir: read('UPLOAD_DIR', './data/uploads'),
  // Outgoing mail (optional). Without SMTP_HOST no mails are sent and
  // registration works without confirming the address (see src/mail.ts).
  smtp: {
    host: optional('SMTP_HOST'),
    port: Number(optional('SMTP_PORT') || '587'),
    user: optional('SMTP_USER'),
    password: optional('SMTP_PASSWORD'),
    from: optional('MAIL_FROM'),
  },
};
