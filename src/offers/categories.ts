// Kategorien für Angebote.
//
// Jede Kategorie hat:
// - key:          kurzer Schlüssel, so steht sie in der Datenbank
// - label:        Name auf der Webseite
// - color:        Farbe des Kreises auf der Karte
// - defaultDays:  vorgeschlagene Laufzeit beim Erstellen (Salat verdirbt schneller als Eingemachtes)
// - Symbol:       public/kategorien/<key>.svg (OpenMoji, CC BY-SA 4.0, siehe LIZENZ.md dort)
//
// Welche Kategorien eine Instanz sperrt, kommt in Meilenstein 2 (Hausregeln).

export type Category = {
  key: string;
  label: string;
  color: string;
  defaultDays: number;
};

export const categories: Category[] = [
  { key: 'gemuese', label: 'Gemüse', color: '#2e7d32', defaultDays: 7 },
  { key: 'obst', label: 'Obst', color: '#c62828', defaultDays: 7 },
  { key: 'kraeuter', label: 'Kräuter', color: '#558b2f', defaultDays: 3 },
  { key: 'eier', label: 'Eier', color: '#f9a825', defaultDays: 14 },
  { key: 'milchprodukte', label: 'Milchprodukte', color: '#5c6bc0', defaultDays: 3 },
  { key: 'backwaren', label: 'Backwaren', color: '#8d6e63', defaultDays: 3 },
  { key: 'eingemachtes', label: 'Eingemachtes', color: '#ad1457', defaultDays: 30 },
  { key: 'saft', label: 'Saft und Getränke', color: '#ef6c00', defaultDays: 30 },
  { key: 'honig', label: 'Honig', color: '#ffb300', defaultDays: 30 },
  { key: 'sonstiges', label: 'Sonstiges', color: '#607d8b', defaultDays: 7 },
];

export function findCategory(key: string): Category | undefined {
  return categories.find((category) => category.key === key);
}

// Adresse des Symbols einer Kategorie (für die runden Knöpfe auf der Karte)
export function categoryIconUrl(key: string): string {
  return `/static/kategorien/${key}.svg`;
}

// Schwarzes Umriss-Symbol ohne Farbe (neben dem Titel in der Angebotsliste)
export function categoryLineIconUrl(key: string): string {
  return `/static/kategorien/umriss/${key}.svg`;
}
