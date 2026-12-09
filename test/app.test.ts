// Ablauftest: Konto anlegen, Angebot einstellen, auf der Karte finden.
//
// Braucht eine leere Test-Datenbank mit PostGIS. Aufruf zum Beispiel:
//   TEST_DATABASE_URL=postgres://kp:kp@localhost:5432/kp_test npm test
// Ohne TEST_DATABASE_URL wird dieser Test übersprungen.
//
// ACHTUNG: Der Test löscht alle Daten in der Test-Datenbank.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const databaseUrl = process.env['TEST_DATABASE_URL'];
const skip = databaseUrl ? false : 'TEST_DATABASE_URL ist nicht gesetzt';

if (databaseUrl) {
  process.env['DATABASE_URL'] = databaseUrl;
  process.env['PUBLIC_URL'] = 'http://localhost';
  // Hochgeladene Bilder landen in einem Wegwerf-Ordner
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  process.env['UPLOAD_DIR'] = mkdtempSync(`${tmpdir()}/kp-uploads-`);
}

// Erst nach dem Setzen der Umgebungsvariablen laden (config.ts liest sie beim Import)
const { app } = databaseUrl ? await import('../src/app.ts') : { app: null };
const { sql } = databaseUrl ? await import('../src/db.ts') : { sql: null };
const { migrate } = databaseUrl ? await import('../src/migrate.ts') : { migrate: null };

before(async () => {
  if (!sql || !migrate) return;
  await migrate();
  await sql`TRUNCATE users, sessions, offers, conversations, messages, profile_images, follows, invites, reports, news, badges RESTART IDENTITY CASCADE`;
  await sql`UPDATE instance_settings SET registration_mode = 'offen', house_rules = '', imprint = '', blocked_terms = ''`;
});

after(async () => {
  await sql?.end();
});

// Hilfsfunktion: Formular abschicken, wie es ein Browser tun würde
function post(path: string, fields: Record<string, string>, cookie = '') {
  return app!.request(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      origin: 'http://localhost',
      cookie,
    },
    body: new URLSearchParams(fields).toString(),
  });
}

test('vom Konto bis zum Angebot auf der Karte', { skip }, async () => {
  // 1. Konto anlegen
  const register = await post('/registrieren', {
    display_name: 'Gartenhof Test',
    username: 'gartenhof',
    email: 'garten@example.org',
    password: 'ein-langes-passwort',
    lat: '53.5',
    lon: '12.7',
    place_name: 'Teststadt',
  });
  assert.equal(register.status, 302);
  const cookie = register.headers.get('set-cookie')!.split(';')[0]!;

  // Das erste Konto wird Admin
  const [admin] = await sql!`SELECT is_admin FROM users WHERE username = 'gartenhof'`;
  assert.equal(admin!['is_admin'], true);

  // 2. Angebot einstellen
  const create = await post(
    '/angebote/neu',
    {
      title: 'Zucchini aus dem Garten',
      category: 'gemuese',
      quantity: '8',
      unit: 'kg',
      price_type: 'vb',
      price: '1,50',
      price_per_unit: 'on',
      lat: '51.34123',
      lon: '12.38456',
      place_name: 'Dorf A',
      duration_days: '7',
      ask_before_expiry: 'on',
    },
    cookie,
  );
  assert.equal(create.status, 302);
  const offerPath = create.headers.get('location')!;
  assert.match(offerPath, /^\/gartenhof\/\d+$/);

  // 3. Auf der Karte finden – nur mit dem vergröberten Punkt
  const map = await app!.request('/api/angebote?bbox=12.3,51.3,12.5,51.4');
  const data = (await map.json()) as { features: { geometry: { coordinates: number[] }; properties: { title: string; price: string } }[] };
  assert.equal(data.features.length, 1);
  assert.equal(data.features[0]!.properties.title, 'Zucchini aus dem Garten');
  // \s statt Leerzeichen: Die Zahlenformatierung nutzt ein geschütztes Leerzeichen vor dem €
  assert.match(data.features[0]!.properties.price, /^1,50\s€ pro kg VB$/);
  assert.notDeepEqual(data.features[0]!.geometry.coordinates, [12.38456, 51.34123]);

  // Die runden Kategorie-Knöpfe zeigen, welche Kategorien es im Ausschnitt gibt,
  // auch wenn gerade nach einer anderen Kategorie gefiltert wird
  const filtered = (await (await app!.request('/api/angebote?bbox=12.3,51.3,12.5,51.4&category=obst')).json()) as { features: unknown[]; categories: string[] };
  assert.equal(filtered.features.length, 0);
  assert.deepEqual(filtered.categories, ['gemuese']);

  // Suche: überall (ohne Ausschnitt), tolerant bei Umlauten, findet auch Kategorie und Anbieter
  type SearchResult = { features: { properties: { title: string } }[]; providers: { username: string }[] };
  const search = async (q: string) =>
    (await (await app!.request(`/api/angebote?q=${encodeURIComponent(q)}`)).json()) as SearchResult;
  assert.equal((await search('ZUCCHINI')).features.length, 1);
  assert.equal((await search('gemuse')).features.length, 1); // Kategorie „Gemüse“
  assert.equal((await search('Gemuese')).features.length, 1);
  const byProvider = await search('gartenhof');
  assert.equal(byProvider.features.length, 1);
  assert.deepEqual(byProvider.providers.map((p) => p.username), ['gartenhof']);
  assert.equal((await search('Kürbis')).features.length, 0);

  // 4. Detailseite ist öffentlich und verrät den genauen Ort nicht
  const detail = await app!.request(offerPath);
  const page = await detail.text();
  assert.equal(detail.status, 200);
  assert.ok(page.includes('Zucchini aus dem Garten'));
  assert.ok(!page.includes('51.34123'));

  // 5. Anbieterseite zeigt das Angebot; die alte Adresse leitet weiter
  const profile = await (await app!.request('/gartenhof')).text();
  assert.ok(profile.includes('Gartenhof Test'));
  assert.ok(profile.includes('Zucchini aus dem Garten'));
  const offerId = offerPath.split('/').at(-1);
  const old = await app!.request(`/angebote/${offerId}`);
  assert.equal(old.status, 301);
  assert.equal(old.headers.get('location'), offerPath);

  // 6. Als vergeben markieren: verschwindet von der Karte
  await post(`/angebote/${offerId}/vergeben`, {}, cookie);
  const after = (await (await app!.request('/api/angebote?bbox=12.3,51.3,12.5,51.4')).json()) as { features: unknown[] };
  assert.equal(after.features.length, 0);
});

// Konto anlegen und das Sitzungs-Cookie zurückgeben
async function register(username: string) {
  const response = await post('/registrieren', {
    display_name: `Test ${username}`,
    username,
    email: `${username}@example.org`,
    password: 'ein-langes-passwort',
    lat: '53.5',
    lon: '12.7',
    place_name: 'Teststadt',
  });
  return response.headers.get('set-cookie')!.split(';')[0]!;
}

test('Anfrage zu einem Angebot und Antwort', { skip }, async () => {
  const provider = await register('anbieterin');
  const requester = await register('fragender');
  const stranger = await register('fremde');

  const create = await post(
    '/angebote/neu',
    { title: 'Äpfel', category: 'obst', price_type: 'free', lat: '53.5', lon: '12.7', duration_days: '7' },
    provider,
  );
  const offerId = create.headers.get('location')!.split('/').at(-1);

  // Anfragen: führt direkt ins Gespräch
  const request = await post(`/angebote/${offerId}/anfragen`, { body: 'Sind die noch da?' }, requester);
  assert.equal(request.status, 302);
  const conversationPath = request.headers.get('location')!;
  assert.match(conversationPath, /^\/nachrichten\/\d+$/);

  // Die Anbieterin sieht eine ungelesene Nachricht in der Kopfzeile und im Postfach
  const inbox = await (await app!.request('/nachrichten', { headers: { cookie: provider } })).text();
  assert.match(inbox, /Sind die noch da\?/);
  assert.match(inbox, /class="badge">1</);

  // Sie liest und antwortet
  await app!.request(conversationPath, { headers: { cookie: provider } });
  await post(conversationPath, { body: 'Ja, komm gern vorbei.' }, provider);
  const thread = await (await app!.request(conversationPath, { headers: { cookie: requester } })).text();
  assert.match(thread, /Ja, komm gern vorbei\./);

  // Unbeteiligte sehen das Gespräch nicht und können nicht antworten
  const foreign = await app!.request(conversationPath, { headers: { cookie: stranger } });
  assert.equal(foreign.status, 404);
  const foreignReply = await post(conversationPath, { body: 'Hallo?' }, stranger);
  assert.equal(foreignReply.status, 404);

  // Das eigene Angebot kann man nicht anfragen
  const own = await post(`/angebote/${offerId}/anfragen`, { body: 'Ich selbst' }, provider);
  assert.equal(own.headers.get('location'), `/anbieterin/${offerId}`);
});

test('reservierte Benutzernamen werden abgelehnt', { skip }, async () => {
  const response = await post('/registrieren', {
    display_name: 'Test',
    username: 'anmelden',
    email: 'reserviert@example.org',
    password: 'ein-langes-passwort',
    lat: '53.5',
    lon: '12.7',
    place_name: 'Teststadt',
  });
  assert.equal(response.status, 400);
  assert.match(await response.text(), /reserviert/);
});

test('Formulare von fremden Seiten werden abgelehnt (CSRF-Schutz)', { skip }, async () => {
  const response = await app!.request('/anmelden', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://boese.example' },
    body: 'email=a%40b.de&password=x',
  });
  assert.equal(response.status, 403);
});

test('ohne Anmeldung geht es beim Einstellen zur Anmeldeseite', { skip }, async () => {
  const response = await app!.request('/angebote/neu');
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/anmelden');
});

test('allgemeine Nachricht über die Anbieterseite', { skip }, async () => {
  const provider = await register('hofladen');
  const writer = await register('kundin');

  // Auf der Anbieterseite gibt es für Angemeldete ein Nachrichtenformular
  const page = await (await app!.request('/hofladen', { headers: { cookie: writer } })).text();
  assert.match(page, /action="\/hofladen\/nachricht"/);

  const first = await post('/hofladen/nachricht', { body: 'Habt ihr im Herbst Kürbisse?' }, writer);
  const path = first.headers.get('location')!;
  assert.match(path, /^\/nachrichten\/\d+$/);

  // Eine zweite Nachricht landet im selben Gespräch
  const second = await post('/hofladen/nachricht', { body: 'Und Äpfel?' }, writer);
  assert.equal(second.headers.get('location'), path);

  const thread = await (await app!.request(path, { headers: { cookie: provider } })).text();
  assert.match(thread, /Allgemeine Nachricht/);
  assert.match(thread, /Habt ihr im Herbst Kürbisse\?/);
  assert.match(thread, /Und Äpfel\?/);

  // Sich selbst schreiben geht nicht
  const self = await post('/hofladen/nachricht', { body: 'Hallo ich' }, provider);
  assert.equal(self.headers.get('location'), '/hofladen');
});

// Ein winziges, aber echtes PNG-Bild (1 × 1 Pixel)
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),
  (char) => char.charCodeAt(0),
);

function postMultipart(path: string, form: FormData, cookie: string) {
  return app!.request(path, { method: 'POST', headers: { origin: 'http://localhost', cookie }, body: form });
}

test('Profilbild, Galerie und Angebotsfoto hochladen', { skip }, async () => {
  const cookie = await register('bildergarten');

  // Profil mit Profilbild und zwei Galeriebildern
  const profile = new FormData();
  profile.set('display_name', 'Bildergarten');
  profile.set('lat', '53.5');
  profile.set('lon', '12.7');
  profile.set('avatar', new File([PNG], 'ich.png'));
  profile.append('gallery', new File([PNG], 'beet.png'));
  profile.append('gallery', new File([PNG], 'hof.png'));
  const saved = await postMultipart('/profil', profile, cookie);
  assert.equal(saved.status, 302);

  const page = await (await app!.request('/bildergarten')).text();
  assert.match(page, /class="avatar" src="\/uploads\/[0-9a-f]+\.png"/);
  assert.equal(page.match(/<div class="gallery">/g)?.length, 1);
  const galleryImages = [...page.matchAll(/alt="Bild \d von Bildergarten"/g)];
  assert.equal(galleryImages.length, 2);

  // Die Datei wird tatsächlich ausgeliefert
  const src = page.match(/src="(\/uploads\/[0-9a-f]+\.png)"/)![1]!;
  assert.equal((await app!.request(src)).status, 200);

  // Ein umbenanntes Textdokument wird nicht als Bild angenommen
  const fake = new FormData();
  fake.set('display_name', 'Bildergarten');
  fake.set('lat', '53.5');
  fake.set('lon', '12.7');
  fake.append('gallery', new File(['kein Bild'], 'falsch.png'));
  const rejected = await postMultipart('/profil', fake, cookie);
  assert.equal(rejected.status, 400);
  assert.match(await rejected.text(), /kein JPEG-, PNG- oder WebP-Bild/);

  // Ein Galeriebild entfernen
  const [image] = await sql!`SELECT id FROM profile_images ORDER BY id LIMIT 1`;
  const remove = new FormData();
  remove.set('display_name', 'Bildergarten');
  remove.set('lat', '53.5');
  remove.set('lon', '12.7');
  remove.set('remove_image', String(image!.id));
  await postMultipart('/profil', remove, cookie);
  const [{ count }] = await sql!`SELECT count(*)::int AS count FROM profile_images`;
  assert.equal(count, 1);

  // Angebot mit Foto
  const offer = new FormData();
  for (const [name, value] of Object.entries({
    title: 'Radieschen', category: 'gemuese', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7',
  })) offer.set(name, value);
  offer.set('image', new File([PNG], 'radieschen.png'));
  const created = await postMultipart('/angebote/neu', offer, cookie);
  const offerPage = await (await app!.request(created.headers.get('location')!)).text();
  assert.match(offerPage, /class="offer-image " src="\/uploads\/[0-9a-f]+\.png"/);
});

test('ohne Standort ist keine Registrierung möglich', { skip }, async () => {
  const response = await post('/registrieren', {
    display_name: 'Ohne Ort',
    username: 'ohne_ort',
    email: 'ohne-ort@example.org',
    password: 'ein-langes-passwort',
  });
  assert.equal(response.status, 400);
  assert.match(await response.text(), /auf deinen Standort/);
});

test('Anbietern folgen und Übersicht', { skip }, async () => {
  const provider = await register('folgehof');
  const fan = await register('fan');
  await post(
    '/angebote/neu',
    { title: 'Honig vom Folgehof', category: 'honig', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' },
    provider,
  );

  // Folgen über die Anbieterseite
  const followed = await post('/folgehof/folgen', {}, fan);
  assert.equal(followed.headers.get('location'), '/folgehof');
  const page = await (await app!.request('/folgehof', { headers: { cookie: fan } })).text();
  assert.match(page, /Gefolgt ✓/);

  // Die Übersicht zeigt das Angebot des gefolgten Anbieters
  const overview = await (await app!.request('/uebersicht', { headers: { cookie: fan } })).text();
  assert.match(overview, /Honig vom Folgehof/);

  // Die Anbieterin sieht ihr eigenes Angebot in ihrer Übersicht
  const own = await (await app!.request('/uebersicht', { headers: { cookie: provider } })).text();
  assert.match(own, /Meine Angebote[\s\S]*Honig vom Folgehof/);

  // Nicht mehr folgen
  await post('/folgehof/entfolgen', {}, fan);
  const after = await (await app!.request('/uebersicht', { headers: { cookie: fan } })).text();
  assert.doesNotMatch(after, /Honig vom Folgehof/);
});

// ---------- Meilenstein 2: Zugang und Moderation ----------

// Anmelden und das Sitzungs-Cookie zurückgeben (für schon vorhandene Konten)
async function login(email: string) {
  const response = await post('/anmelden', { email, password: 'ein-langes-passwort' });
  return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

// Die Einstellungen direkt in der Datenbank setzen (die Admin-Formulare testen wir unten extra)
async function setSettings(fields: { mode?: string; rules?: string; blocked?: string }) {
  await sql!`
    UPDATE instance_settings SET
      registration_mode = ${fields.mode ?? 'offen'},
      house_rules = ${fields.rules ?? ''},
      blocked_terms = ${fields.blocked ?? ''}
  `;
}

const newUser = (username: string, extra: Record<string, string> = {}) => ({
  display_name: `Test ${username}`,
  username,
  email: `${username}@example.org`,
  password: 'ein-langes-passwort',
  lat: '53.5',
  lon: '12.7',
  place_name: 'Teststadt',
  ...extra,
});

test('Adminpanel nur für Admins, Einstellungen erscheinen auf „Über“', { skip }, async () => {
  const normal = await register('keinadmin');
  assert.equal((await app!.request('/admin', { headers: { cookie: normal } })).status, 403);

  // gartenhof ist das erste Konto und damit Admin
  const admin = await login('garten@example.org');
  assert.equal((await app!.request('/admin', { headers: { cookie: admin.cookie } })).status, 200);

  const saved = await post(
    '/admin/einstellungen',
    { registration_mode: 'offen', house_rules: 'Nur Selbstgemachtes.', blocked_terms: '', imprint: 'Verein Beispiel e. V.' },
    admin.cookie,
  );
  assert.equal(saved.status, 302);
  const about = await (await app!.request('/ueber')).text();
  assert.match(about, /Nur Selbstgemachtes\./);
  assert.match(about, /Verein Beispiel e\. V\./);

  // Neuigkeit mit Markdown veröffentlichen: Übersicht als Kachel, Artikelseite als HTML
  const created = await post(
    '/admin/neuigkeiten',
    { title: 'Saisonstart', body: '## Es geht los!\n\n**Erdbeeren** gibt es ab Juni.\n\n<script>alert(1)</script>\n\n![fremd](https://example.com/t.png)' },
    admin.cookie,
  );
  const articlePath = created.headers.get('location')!;
  assert.match(articlePath, /^\/neuigkeiten\/\d+$/);
  assert.match(await (await app!.request('/neuigkeiten')).text(), /Saisonstart[\s\S]*Erdbeeren gibt es ab Juni/);
  const article = await (await app!.request(articlePath)).text();
  assert.match(article, /<h2>Es geht los!<\/h2>/);
  assert.match(article, /<strong>Erdbeeren<\/strong>/);
  assert.doesNotMatch(article, /alert\(1\)/);
  assert.doesNotMatch(article, /example\.com/);
  await setSettings({});
});

test('Hausregeln müssen bei der Registrierung bestätigt werden', { skip }, async () => {
  await setSettings({ rules: 'Seid nett.' });
  const without = await post('/registrieren', newUser('regellos'));
  assert.equal(without.status, 400);
  assert.match(await without.text(), /Bitte bestätige die Hausregeln/);
  const withRules = await post('/registrieren', newUser('regeltreu', { accept_rules: 'on' }));
  assert.equal(withRules.status, 302);
  await setSettings({});
});

test('Registrierung auf Antrag: erst nach Freigabe anmelden', { skip }, async () => {
  await setSettings({ mode: 'antrag' });
  const applied = await post('/registrieren', newUser('antragsteller', { application_text: 'Ich habe Äpfel.' }));
  assert.equal(applied.status, 200);
  assert.equal(applied.headers.get('set-cookie'), null);
  assert.equal((await login('antragsteller@example.org')).status, 403);

  const admin = await login('garten@example.org');
  const [user] = await sql!`SELECT id FROM users WHERE username = 'antragsteller'`;
  await post(`/moderation/konten/${user!['id']}/freigeben`, {}, admin.cookie);
  assert.equal((await login('antragsteller@example.org')).status, 302);
  await setSettings({});
});

test('Registrierung nur mit Einladung oder gar nicht', { skip }, async () => {
  await setSettings({ mode: 'einladung' });
  assert.equal((await post('/registrieren', newUser('ohnelink'))).status, 403);

  const admin = await login('garten@example.org');
  await post('/admin/einladungen', {}, admin.cookie);
  const [invite] = await sql!`SELECT code FROM invites WHERE used_by IS NULL`;
  const code = String(invite!['code']);
  assert.equal((await post('/registrieren', newUser('mitlink', { einladung: code }))).status, 302);
  // Jeder Link gilt nur einmal
  assert.equal((await post('/registrieren', newUser('zweitermitlink', { einladung: code }))).status, 403);

  await setSettings({ mode: 'geschlossen' });
  assert.equal((await post('/registrieren', newUser('zuspaet'))).status, 403);
  await setSettings({});
});

test('Begriffe auf der Ausschlussliste werden abgelehnt', { skip }, async () => {
  await setSettings({ blocked: 'Rohmilch\nPilze' });
  const cookie = await register('milchhof');
  const response = await post(
    '/angebote/neu',
    { title: 'Frische ROHMILCH', category: 'sonstiges', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' },
    cookie,
  );
  assert.equal(response.status, 400);
  assert.match(await response.text(), /darf auf dieser Instanz nicht angeboten werden/);
  await setSettings({});
});

test('Meldung führt zum Ausblenden, Sperren beendet die Anmeldung', { skip }, async () => {
  const provider = await register('meldehof');
  const reporter = await register('melderin');
  const create = await post(
    '/angebote/neu',
    { title: 'Seltsames Angebot', category: 'sonstiges', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' },
    provider,
  );
  const offerPath = create.headers.get('location')!;
  const offerId = offerPath.split('/').at(-1)!;

  assert.equal((await post('/melden', { offer_id: offerId, reason: 'Das ist kein Lebensmittel.' }, reporter)).status, 200);

  const admin = await login('garten@example.org');
  assert.match(await (await app!.request('/moderation', { headers: { cookie: admin.cookie } })).text(), /Das ist kein Lebensmittel/);
  const [report] = await sql!`SELECT id FROM reports WHERE resolved_at IS NULL`;
  await post(`/moderation/meldungen/${report!['id']}/angebot-ausblenden`, {}, admin.cookie);

  // Für andere nicht mehr zu sehen, für die Anbieterin schon (mit Hinweis)
  assert.equal((await app!.request(offerPath)).status, 404);
  assert.match(await (await app!.request(offerPath, { headers: { cookie: provider } })).text(), /ausgeblendet/);

  // Konto sperren: die Sitzung endet, die Anbieterseite verschwindet
  const [user] = await sql!`SELECT id FROM users WHERE username = 'meldehof'`;
  await post(`/moderation/konten/${user!['id']}/sperren`, {}, admin.cookie);
  assert.equal((await app!.request('/uebersicht', { headers: { cookie: provider } })).status, 302);
  assert.equal((await app!.request('/meldehof')).status, 404);
});

test('Dauerangebot: mit Saison, „noch da“ und Ausblenden nach 90 Tagen', { skip }, async () => {
  const cookie = await register('ziegenhof');
  const base = { category: 'milchprodukte', price_type: 'vb', lat: '53.5', lon: '12.7' };
  const created = await post('/angebote/neu', { ...base, title: 'Ziegenkäse', duration_days: 'dauer' }, cookie);
  const offerId = created.headers.get('location')!.split('/').at(-1)!;
  const visible = async () =>
    (await app!.request('/api/angebote?anbieter=ziegenhof')).json().then((d) => (d as { features: unknown[] }).features.length);
  assert.equal(await visible(), 1);

  // Nach 70 Tagen ohne Bestätigung: noch sichtbar, aber „Meine Seite“ fragt nach
  await sql!`UPDATE offers SET ends_at = now() + interval '20 days' WHERE id = ${offerId}`;
  assert.equal(await visible(), 1);
  assert.match(await (await app!.request('/uebersicht', { headers: { cookie } })).text(), /Gibt es das noch\?/);

  // Nach 90 Tagen: ausgeblendet (nicht gelöscht), ein Klick holt es zurück
  await sql!`UPDATE offers SET starts_at = now() - interval '91 days', ends_at = now() - interval '1 day' WHERE id = ${offerId}`;
  assert.equal(await visible(), 0);
  await post(`/angebote/${offerId}/noch-da`, {}, cookie);
  assert.equal(await visible(), 1);
  const [row] = await sql!`SELECT ends_at > now() + interval '89 days' AS fresh FROM offers WHERE id = ${offerId}`;
  assert.equal(row!['fresh'], true);

  // Saison: außerhalb der Saison nicht sichtbar
  const month = new Date().getMonth() + 1;
  const other = ((month + 5) % 12) + 1; // ein Monat, der sicher nicht der aktuelle ist
  await post('/angebote/neu', { ...base, title: 'Sommeräpfel', duration_days: 'dauer', season_start: String(other), season_end: String(other) }, cookie);
  assert.equal(await visible(), 1);
});

test('abgelaufenes Angebot erneut einstellen', { skip }, async () => {
  const cookie = await register('nochmalhof');
  const created = await post(
    '/angebote/neu',
    { title: 'Bohnen', category: 'gemuese', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '3' },
    cookie,
  );
  const offerId = created.headers.get('location')!.split('/').at(-1)!;
  await sql!`UPDATE offers SET starts_at = now() - interval '5 days', ends_at = now() - interval '2 days' WHERE id = ${offerId}`;
  assert.match(await (await app!.request('/uebersicht', { headers: { cookie } })).text(), /Erneut einstellen/);
  await post(`/angebote/${offerId}/verlaengern`, { days: '7' }, cookie);
  const [row] = await sql!`SELECT ends_at > now() + interval '6 days' AS fresh FROM offers WHERE id = ${offerId}`;
  assert.equal(row!['fresh'], true);
});

test('Auszeichnungen: Admin legt an, Anbieter wählt aus, Abzeichen sind sichtbar', { skip }, async () => {
  const admin = await login('garten@example.org');
  await post('/admin/auszeichnungen', { name: 'Naturnaher Garten', description: '' }, admin.cookie);
  await post('/admin/auszeichnungen', { name: 'Öko-zertifiziert', description: '' }, admin.cookie);
  const badges = await sql!`SELECT id, name FROM badges ORDER BY name`;
  const garden = String(badges.find((b) => b['name'] === 'Naturnaher Garten')!['id']);
  const eco = String(badges.find((b) => b['name'] === 'Öko-zertifiziert')!['id']);

  const cookie = await register('naturgarten');
  // Profil: Häkchen bei „Naturnaher Garten“ (Formular mit mehreren Feldern gleichen Namens)
  const profile = new URLSearchParams({ display_name: 'Naturgarten', lat: '53.5', lon: '12.7', place_name: 'Teststadt' });
  profile.append('badge', garden);
  await app!.request('/profil', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://localhost', cookie },
    body: profile.toString(),
  });
  assert.match(await (await app!.request('/naturgarten')).text(), /<li>Naturnaher Garten<\/li>/);

  // Angebot mit „Öko-zertifiziert“
  const created = await post(
    '/angebote/neu',
    { title: 'Bio-Möhren', category: 'gemuese', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7', badge: eco },
    cookie,
  );
  const page = await (await app!.request(created.headers.get('location')!)).text();
  assert.match(page, /<li>Öko-zertifiziert<\/li>/);
  assert.match(page, /<li>Naturnaher Garten<\/li>/); // vom Anbieter

  // Auf der Karte stehen beide am Angebot
  const map = (await (await app!.request('/api/angebote?anbieter=naturgarten')).json()) as { features: { properties: { badges: { name: string; image: string | null }[] } }[] };
  assert.deepEqual(map.features[0]!.properties.badges.map((b) => b.name).sort(), ['Naturnaher Garten', 'Öko-zertifiziert'].sort());

  // Suche nach dem Namen einer Auszeichnung (die am Anbieter hängt) findet das Angebot
  const titles = async (query: string) =>
    ((await (await app!.request(`/api/angebote?${query}`)).json()) as { features: { properties: { title: string } }[] }).features.map((f) => f.properties.title);
  assert.deepEqual(await titles('q=naturnaher'), ['Bio-Möhren']);
  // Filtergruppe: „Öko-zertifiziert“ (am Angebot) gehört zur Gruppe „Bio“
  await sql!`UPDATE badges SET filter_group = 'Bio' WHERE name = 'Öko-zertifiziert'`;
  assert.deepEqual(await titles('bbox=12,53,13,54&gruppe=Bio'), ['Bio-Möhren']);
  assert.deepEqual(await titles('bbox=12,53,13,54&gruppe=Naturnaher%20Garten'), []);
});

test('Eigenes CSS aus dem Adminpanel wird als /instanz.css ausgeliefert', { skip }, async () => {
  const admin = await login('garten@example.org');
  await post('/admin/einstellungen', { registration_mode: 'offen', custom_css: ':root { --green: #6a1b9a; }' }, admin.cookie);
  const response = await app!.request('/instanz.css');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/css/);
  assert.equal(await response.text(), ':root { --green: #6a1b9a; }');
  assert.match(await (await app!.request('/ueber')).text(), /href="\/instanz.css"/);
});

test('Moderation: Rolle vom Admin, Warnungen, geprüfte Auszeichnungen', { skip }, async () => {
  const admin = await login('garten@example.org');
  const modCookie = await register('mona');
  const [mona] = await sql!`SELECT id FROM users WHERE username = 'mona'`;
  // Ohne Rolle: keine Moderationsseite
  assert.equal((await app!.request('/moderation', { headers: { cookie: modCookie } })).status, 403);

  // Admin vergibt die Rolle; danach Moderation ja, Instanz-Einstellungen nein
  await post('/admin/moderation', { user_id: String(mona!['id']) }, admin.cookie);
  assert.equal((await app!.request('/moderation', { headers: { cookie: modCookie } })).status, 200);
  assert.equal((await app!.request('/admin', { headers: { cookie: modCookie } })).status, 403);

  // Warnung an ein Konto: erscheint auf dessen „Meine Seite“, bis „Verstanden“
  const userCookie = await register('gewarnt');
  const [warned] = await sql!`SELECT id FROM users WHERE username = 'gewarnt'`;
  await post('/moderation/warnungen', { user_id: String(warned!['id']), reason: 'kommunikation', message: 'Bitte freundlich bleiben.' }, modCookie);
  const dashboard = async () => (await app!.request('/uebersicht', { headers: { cookie: userCookie } })).text();
  assert.match(await dashboard(), /Bitte freundlich bleiben/);
  const [warning] = await sql!`SELECT id FROM warnings`;
  await post(`/warnungen/${warning!['id']}/verstanden`, {}, userCookie);
  assert.doesNotMatch(await dashboard(), /Bitte freundlich bleiben/);

  // Auszeichnung am Profil bestätigen; bleibt geprüft, wenn das Profil gespeichert wird
  await post('/admin/auszeichnungen', { name: 'Bioland', description: '' }, admin.cookie);
  const [badge] = await sql!`SELECT id FROM badges WHERE name = 'Bioland'`;
  await sql!`INSERT INTO user_badges (user_id, badge_id) VALUES (${warned!['id']}, ${badge!['id']})`;
  await post(`/moderation/pruefen/${warned!['id']}/${badge!['id']}/bestaetigen`, {}, modCookie);
  const profile = new URLSearchParams({ display_name: 'Gewarnt', lat: '53.5', lon: '12.7', place_name: 'Teststadt', account_type: 'gewerblich' });
  profile.append('badge', String(badge!['id']));
  await app!.request('/profil', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://localhost', cookie: userCookie },
    body: profile.toString(),
  });
  const page = await (await app!.request('/gewarnt')).text();
  assert.match(page, /Bioland ✓/);
  assert.match(page, /gewerblich/);
});

test('Meldungen: nur eine offene pro Angebot und höchstens 5 am Tag', { skip }, async () => {
  const seller = await register('verkauf');
  const offerIds: string[] = [];
  for (let i = 0; i < 7; i++) {
    const created = await post('/angebote/neu', { title: `Angebot ${i}`, category: 'gemuese', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' }, seller);
    offerIds.push(created.headers.get('location')!.split('/').pop()!);
  }
  const reporter = await register('vielmelder');
  const report = (id: string) => post('/melden', { offer_id: id, reason: 'Stimmt nicht.' }, reporter);
  assert.equal((await report(offerIds[0]!)).status, 200);
  assert.equal((await report(offerIds[0]!)).status, 429); // dasselbe Angebot noch offen
  for (const id of offerIds.slice(1, 5)) assert.equal((await report(id)).status, 200);
  assert.equal((await report(offerIds[5]!)).status, 429); // sechste Meldung am selben Tag
});

test('Wurst und Fleisch nur für gewerbliche Konten', { skip }, async () => {
  const cookie = await register('privatgarten');
  const offer = { title: 'Bratwurst', category: 'fleisch', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' };
  const refused = await post('/angebote/neu', offer, cookie);
  assert.equal(refused.status, 400); // Formular kommt mit Fehlermeldung zurück
  assert.match(await refused.text(), /nur gewerbliche Konten/);
  await sql!`UPDATE users SET account_type = 'gewerblich' WHERE username = 'privatgarten'`;
  assert.equal((await post('/angebote/neu', offer, cookie)).status, 302);
});

