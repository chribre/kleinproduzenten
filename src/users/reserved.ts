// Benutzernamen, die nicht vergeben werden dürfen.
//
// Anbieterseiten liegen direkt unter /benutzername. Deshalb darf niemand
// "anmelden" oder "api" heißen, sonst wäre die Seite nicht mehr erreichbar.
// Die Liste enthält auch Namen, die wir später für die Föderation brauchen.

export const RESERVED_USERNAMES = new Set([
  'abmelden', 'admin', 'angebote', 'anmelden', 'api', 'about', 'datenschutz', 'gruppe', 'gruppen',
  'hilfe', 'impressum', 'inbox', 'karte', 'melden', 'nachrichten', 'neuigkeiten', 'ueber', 'nodeinfo', 'outbox', 'profil', 'registrieren',
  'static', 'suche', 'uebersicht', 'meine_angebote', 'uploads', 'users', 'vendor', 'well_known',
  'moderation', 'warnungen',
]);
