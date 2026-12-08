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
}

// Erst nach dem Setzen der Umgebungsvariablen laden (config.ts liest sie beim Import)
const { app } = databaseUrl ? await import('../src/app.ts') : { app: null };
const { sql } = databaseUrl ? await import('../src/db.ts') : { sql: null };
const { migrate } = databaseUrl ? await import('../src/migrate.ts') : { migrate: null };

before(async () => {
  if (!sql || !migrate) return;
  await migrate();
  await sql`TRUNCATE users, sessions, offers, conversations, messages RESTART IDENTITY CASCADE`;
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
