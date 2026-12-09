// Adresse einer Datei aus public/ (Skripte, CSS) mit Versionsnummer.
//
// Browser merken sich Skripte und CSS, um Seiten schneller zu laden. Nach einem
// Update würden sie sonst noch die alte Datei benutzen. Die Nummer ändert sich bei
// jedem Neustart des Servers, dann holt der Browser automatisch die neue Datei.

const version = Date.now().toString(36);

export function asset(path: string): string {
  return `/static/${path}?v=${version}`;
}
