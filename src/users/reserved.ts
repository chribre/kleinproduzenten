// Usernames that cannot be registered.
//
// Provider pages live directly at /username, so nobody may be called
// "anmelden" or "api", or that page would become unreachable. The list also
// holds names needed for federation.

export const RESERVED_USERNAMES = new Set([
  'abmelden', 'admin', 'angebote', 'anmelden', 'api', 'about', 'datenschutz', 'gruppe', 'gruppen',
  'hilfe', 'impressum', 'inbox', 'karte', 'melden', 'nachrichten', 'neuigkeiten', 'ueber', 'nodeinfo', 'outbox', 'profil', 'registrieren',
  'static', 'suche', 'uebersicht', 'meine_angebote', 'uploads', 'users', 'vendor', 'well_known',
  'moderation', 'warnungen', 'ap', 'instanz', 'folgen-extern', 'gruppen',
]);
