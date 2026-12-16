// End-to-end tests: accounts, offers, map, messages, moderation.
//
// Needs an empty test database with PostGIS, for example:
//   TEST_DATABASE_URL=postgres://kp:kp@localhost:5432/kp_test npm test
// Without TEST_DATABASE_URL these tests are skipped.
//
// WARNING: the tests delete all data in the test database.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const databaseUrl = process.env['TEST_DATABASE_URL'];
const skip = databaseUrl ? false : 'TEST_DATABASE_URL ist nicht gesetzt';

if (databaseUrl) {
  process.env['DATABASE_URL'] = databaseUrl;
  process.env['PUBLIC_URL'] = 'http://localhost';
  // Uploaded images go to a throwaway folder
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  process.env['UPLOAD_DIR'] = mkdtempSync(`${tmpdir()}/kp-uploads-`);
}

// Import only after setting the environment (config.ts reads it on import)
const { app } = databaseUrl ? await import('../src/app.ts') : { app: null };
const { sql } = databaseUrl ? await import('../src/db.ts') : { sql: null };
const { migrate } = databaseUrl ? await import('../src/migrate.ts') : { migrate: null };
const { mail } = databaseUrl ? await import('../src/mail.ts') : { mail: null };
const twoFactor = databaseUrl ? await import('../src/auth/two-factor.ts') : null;

before(async () => {
  if (!sql || !migrate) return;
  await migrate();
  await sql`TRUNCATE users, sessions, email_tokens, recovery_codes, offers, conversations, messages, profile_images, follows, invites, reports, news, badges, remote_actors, deliveries, groups RESTART IDENTITY CASCADE`;
  await sql`UPDATE instance_settings SET registration_mode = 'offen', about_text = '', house_rules = '', imprint = '', blocked_terms = '', blocked_domains = '', federation_mode = 'blocklist', allowed_domains = '', is_private = false, logo_path = NULL`;
});

after(async () => {
  await sql?.end();
});

// Helper: submit a form like a browser would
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

test('from account to offer on the map', { skip }, async () => {
  // 1. Create an account
  const register = await post('/registrieren', {
    display_name: 'Gartenhof Test',
    username: 'gartenhof',
    email: 'garten@example.org',
    password: 'ein-langes-passwort',
    lat: '53.5',
    lon: '12.7',
    place_name: 'Teststadt',
    accept_rules: 'on',
  });
  assert.equal(register.status, 302);
  const cookie = register.headers.get('set-cookie')!.split(';')[0]!;

  // The first account becomes admin
  const [admin] = await sql!`SELECT is_admin FROM users WHERE username = 'gartenhof'`;
  assert.equal(admin!['is_admin'], true);

  // 2. Post an offer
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

  // 3. Find it on the map – only with the coarsened point
  const map = await app!.request('/api/angebote?bbox=12.3,51.3,12.5,51.4');
  const data = (await map.json()) as { features: { geometry: { coordinates: number[] }; properties: { title: string; price: string } }[] };
  assert.equal(data.features.length, 1);
  assert.equal(data.features[0]!.properties.title, 'Zucchini aus dem Garten');
  // \s instead of a space: number formatting puts a non-breaking space before €
  assert.match(data.features[0]!.properties.price, /^1,50\s€ pro kg VB$/);
  assert.notDeepEqual(data.features[0]!.geometry.coordinates, [12.38456, 51.34123]);

  // The round category buttons show which categories exist in the area,
  // even while filtering by another category
  const filtered = (await (await app!.request('/api/angebote?bbox=12.3,51.3,12.5,51.4&category=obst')).json()) as { features: unknown[]; categories: string[] };
  assert.equal(filtered.features.length, 0);
  assert.deepEqual(filtered.categories, ['gemuese']);

  // Search: everywhere (no area), tolerant of umlauts, also finds category and provider
  type SearchResult = { features: { properties: { title: string } }[]; providers: { username: string }[] };
  const search = async (q: string) =>
    (await (await app!.request(`/api/angebote?q=${encodeURIComponent(q)}`)).json()) as SearchResult;
  assert.equal((await search('ZUCCHINI')).features.length, 1);
  assert.equal((await search('gemuse')).features.length, 1); // category "Gemüse"
  assert.equal((await search('Gemuese')).features.length, 1);
  const byProvider = await search('gartenhof');
  assert.equal(byProvider.features.length, 1);
  assert.deepEqual(byProvider.providers.map((p) => p.username), ['gartenhof']);
  assert.equal((await search('Kürbis')).features.length, 0);

  // 4. The detail page is public and does not reveal the exact location
  const detail = await app!.request(offerPath);
  const page = await detail.text();
  assert.equal(detail.status, 200);
  assert.ok(page.includes('Zucchini aus dem Garten'));
  assert.ok(!page.includes('51.34123'));

  // 5. The provider page shows the offer
  const profile = await (await app!.request('/gartenhof')).text();
  assert.ok(profile.includes('Gartenhof Test'));
  assert.ok(profile.includes('Zucchini aus dem Garten'));
  const offerId = offerPath.split('/').at(-1);

  // 6. Mark as taken: disappears from the map
  await post(`/angebote/${offerId}/vergeben`, {}, cookie);
  const after = (await (await app!.request('/api/angebote?bbox=12.3,51.3,12.5,51.4')).json()) as { features: unknown[] };
  assert.equal(after.features.length, 0);
});

// Create an account and return the session cookie
async function register(username: string) {
  const response = await post('/registrieren', {
    display_name: `Test ${username}`,
    username,
    email: `${username}@example.org`,
    password: 'ein-langes-passwort',
    lat: '53.5',
    lon: '12.7',
    place_name: 'Teststadt',
    accept_rules: 'on',
  });
  return response.headers.get('set-cookie')!.split(';')[0]!;
}

test('request about an offer and reply', { skip }, async () => {
  const provider = await register('anbieterin');
  const requester = await register('fragender');
  const stranger = await register('fremde');

  const create = await post(
    '/angebote/neu',
    { title: 'Äpfel', category: 'obst', price_type: 'free', lat: '53.5', lon: '12.7', duration_days: '7' },
    provider,
  );
  const offerId = create.headers.get('location')!.split('/').at(-1);

  // Requesting leads straight into the conversation
  const request = await post(`/angebote/${offerId}/anfragen`, { body: 'Sind die noch da?' }, requester);
  assert.equal(request.status, 302);
  const conversationPath = request.headers.get('location')!;
  assert.match(conversationPath, /^\/nachrichten\/\d+$/);

  // The provider sees an unread message in the header and the inbox
  const inbox = await (await app!.request('/nachrichten', { headers: { cookie: provider } })).text();
  assert.match(inbox, /Sind die noch da\?/);
  assert.match(inbox, /class="badge">1</);

  // She reads and replies
  await app!.request(conversationPath, { headers: { cookie: provider } });
  await post(conversationPath, { body: 'Ja, komm gern vorbei.' }, provider);
  const thread = await (await app!.request(conversationPath, { headers: { cookie: requester } })).text();
  assert.match(thread, /Ja, komm gern vorbei\./);

  // Others cannot see the conversation or reply
  const foreign = await app!.request(conversationPath, { headers: { cookie: stranger } });
  assert.equal(foreign.status, 404);
  const foreignReply = await post(conversationPath, { body: 'Hallo?' }, stranger);
  assert.equal(foreignReply.status, 404);

  // You cannot request your own offer
  const own = await post(`/angebote/${offerId}/anfragen`, { body: 'Ich selbst' }, provider);
  assert.equal(own.headers.get('location'), `/anbieterin/${offerId}`);
});

test('reserved usernames are rejected', { skip }, async () => {
  const response = await post('/registrieren', {
    display_name: 'Test',
    username: 'anmelden',
    email: 'reserviert@example.org',
    password: 'ein-langes-passwort',
    lat: '53.5',
    lon: '12.7',
    place_name: 'Teststadt',
    accept_rules: 'on',
  });
  assert.equal(response.status, 400);
  assert.match(await response.text(), /reserviert/);
});

test('forms from other sites are rejected (CSRF protection)', { skip }, async () => {
  const response = await app!.request('/anmelden', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://boese.example' },
    body: 'email=a%40b.de&password=x',
  });
  assert.equal(response.status, 403);
});

test('posting without login redirects to the login page', { skip }, async () => {
  const response = await app!.request('/angebote/neu');
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/anmelden');
});

test('general message from the provider page', { skip }, async () => {
  const provider = await register('hofladen');
  const writer = await register('kundin');

  // The provider page has a message form for signed-in users
  const page = await (await app!.request('/hofladen', { headers: { cookie: writer } })).text();
  assert.match(page, /action="\/hofladen\/nachricht"/);

  const first = await post('/hofladen/nachricht', { body: 'Habt ihr im Herbst Kürbisse?' }, writer);
  const path = first.headers.get('location')!;
  assert.match(path, /^\/nachrichten\/\d+$/);

  // A second message ends up in the same conversation
  const second = await post('/hofladen/nachricht', { body: 'Und Äpfel?' }, writer);
  assert.equal(second.headers.get('location'), path);

  const thread = await (await app!.request(path, { headers: { cookie: provider } })).text();
  assert.match(thread, /Allgemeine Nachricht/);
  assert.match(thread, /Habt ihr im Herbst Kürbisse\?/);
  assert.match(thread, /Und Äpfel\?/);

  // No messages to yourself
  const self = await post('/hofladen/nachricht', { body: 'Hallo ich' }, provider);
  assert.equal(self.headers.get('location'), '/hofladen');
});

// A tiny but real PNG image (1 × 1 pixel)
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),
  (char) => char.charCodeAt(0),
);

function postMultipart(path: string, form: FormData, cookie: string) {
  return app!.request(path, { method: 'POST', headers: { origin: 'http://localhost', cookie }, body: form });
}

test('upload profile picture, gallery and offer photo', { skip }, async () => {
  const cookie = await register('bildergarten');

  // Profile with picture and two gallery images
  const profile = new FormData();
  profile.set('display_name', 'Bildergarten');
  profile.set('lat', '53.5');
  profile.set('lon', '12.7');
  profile.append('gallery', new File([PNG], 'beet.png'));
  profile.append('gallery', new File([PNG], 'hof.png'));
  const saved = await postMultipart('/profil', profile, cookie);
  assert.equal(saved.status, 302);
  const avatar = new FormData();
  avatar.set('avatar', new File([PNG], 'ich.png'));
  assert.equal((await postMultipart('/konto/profilbild', avatar, cookie)).status, 302);

  const page = await (await app!.request('/bildergarten')).text();
  assert.match(page, /class="avatar" src="\/uploads\/[0-9a-f]+\.png"/);
  assert.equal(page.match(/<div class="gallery">/g)?.length, 1);
  const galleryImages = [...page.matchAll(/alt="Bild \d von Bildergarten"/g)];
  assert.equal(galleryImages.length, 2);

  // The file is actually served
  const src = page.match(/src="(\/uploads\/[0-9a-f]+\.png)"/)![1]!;
  assert.equal((await app!.request(src)).status, 200);

  // A renamed text file is not accepted as an image
  const fake = new FormData();
  fake.set('display_name', 'Bildergarten');
  fake.set('lat', '53.5');
  fake.set('lon', '12.7');
  fake.append('gallery', new File(['kein Bild'], 'falsch.png'));
  const rejected = await postMultipart('/profil', fake, cookie);
  assert.equal(rejected.status, 400);
  assert.match(await rejected.text(), /kein JPEG-, PNG- oder WebP-Bild/);

  // Remove a gallery image
  const [image] = await sql!`SELECT id FROM profile_images ORDER BY id LIMIT 1`;
  const remove = new FormData();
  remove.set('display_name', 'Bildergarten');
  remove.set('lat', '53.5');
  remove.set('lon', '12.7');
  remove.set('remove_image', String(image!.id));
  await postMultipart('/profil', remove, cookie);
  const [{ count }] = await sql!`SELECT count(*)::int AS count FROM profile_images`;
  assert.equal(count, 1);

  // Offer with photo
  const offer = new FormData();
  for (const [name, value] of Object.entries({
    title: 'Radieschen', category: 'gemuese', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7',
  })) offer.set(name, value);
  offer.set('image', new File([PNG], 'radieschen.png'));
  const created = await postMultipart('/angebote/neu', offer, cookie);
  const offerPage = await (await app!.request(created.headers.get('location')!)).text();
  assert.match(offerPage, /class="offer-image " src="\/uploads\/[0-9a-f]+\.png"/);
});

test('registration requires a location', { skip }, async () => {
  const response = await post('/registrieren', {
    display_name: 'Ohne Ort',
    username: 'ohne_ort',
    email: 'ohne-ort@example.org',
    password: 'ein-langes-passwort',
  });
  assert.equal(response.status, 400);
  assert.match(await response.text(), /auf deinen Standort/);
});

test('following providers and dashboard', { skip }, async () => {
  const provider = await register('folgehof');
  const fan = await register('fan');
  await post(
    '/angebote/neu',
    { title: 'Honig vom Folgehof', category: 'honig', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' },
    provider,
  );

  // Follow via the provider page
  const followed = await post('/folgehof/folgen', {}, fan);
  assert.equal(followed.headers.get('location'), '/folgehof');
  const page = await (await app!.request('/folgehof', { headers: { cookie: fan } })).text();
  assert.match(page, /Gefolgt ✓/);

  // The dashboard shows the followed provider's offer
  const overview = await (await app!.request('/uebersicht', { headers: { cookie: fan } })).text();
  assert.match(overview, /Honig vom Folgehof/);

  // The provider sees her own offer on her dashboard
  const own = await (await app!.request('/uebersicht', { headers: { cookie: provider } })).text();
  assert.match(own, /Meine Angebote[\s\S]*Honig vom Folgehof/);

  // Unfollow
  await post('/folgehof/entfolgen', {}, fan);
  const after = await (await app!.request('/uebersicht', { headers: { cookie: fan } })).text();
  assert.doesNotMatch(after, /Honig vom Folgehof/);
});

// ---------- Access control and moderation ----------

// Log in and return the session cookie (for existing accounts)
async function login(email: string) {
  const response = await post('/anmelden', { email, password: 'ein-langes-passwort' });
  return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

// Set settings directly in the database (the admin forms are tested separately below)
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
  accept_rules: 'on', // there are always house rules (default: texte/hausregeln.txt)
  ...extra,
});

test('instance settings only for admins, settings appear on the about page', { skip }, async () => {
  const normal = await register('keinadmin');
  assert.equal((await app!.request('/admin', { headers: { cookie: normal } })).status, 403);

  // gartenhof is the first account and therefore admin
  const admin = await login('garten@example.org');
  assert.equal((await app!.request('/admin', { headers: { cookie: admin.cookie } })).status, 200);

  const saved = await post('/admin/einstellungen', { about_text: 'Gemüse aus Testdorf.', blocked_terms: '', imprint: 'Verein Beispiel e. V.' }, admin.cookie);
  assert.equal(saved.status, 302);

  // Danger zone: only saved with the instance name typed in
  const rules = { registration_mode: 'offen', house_rules: 'Nur Selbstgemachtes.' };
  const unconfirmed = await post('/admin/gefahrenzone', { ...rules, confirm: 'falsch' }, admin.cookie);
  assert.equal(unconfirmed.status, 400);
  assert.match(await unconfirmed.text(), /Bitte zur Bestätigung[\s\S]*Nur Selbstgemachtes\./);
  assert.doesNotMatch(await (await app!.request('/ueber')).text(), /Nur Selbstgemachtes\./);
  assert.equal((await post('/admin/gefahrenzone', { ...rules, confirm: 'Kleinproduzenten' }, admin.cookie)).status, 302);
  const about = await (await app!.request('/ueber')).text();
  assert.match(about, /Nur Selbstgemachtes\./);
  assert.match(about, /Verein Beispiel e\. V\./);

  // Logo: without it the header has only the name; uploaded (sizes rendered
  // by the browser), it shows up in the header, as favicon, in the manifest
  // and on the instance actor
  assert.doesNotMatch(about, /class="brand" href="\/"><img/);
  const logo = new FormData();
  for (const size of ['kopf', '32', '180', '192', '512']) logo.set(size, new File([PNG], `${size}.png`));
  assert.equal((await postMultipart('/admin/logo', logo, admin.cookie)).status, 200);
  const withLogo = await (await app!.request('/ueber')).text();
  const logoPath = withLogo.match(/<link rel="icon" type="image\/png" href="(\/logo\/32\?v=logo-[0-9a-f]+)">/)![1]!;
  assert.match(withLogo, /class="brand" href="\/"><img src="\/logo\/kopf\?v=/);
  assert.match(withLogo, /<meta property="og:image" content="http:\/\/localhost\/logo\/512\?v=/);
  assert.equal((await app!.request(logoPath)).headers.get('content-type'), 'image/png');
  const manifest = await (await app!.request('/manifest.webmanifest')).json();
  assert.equal(manifest.icons.length, 2);
  const actor = await (await app!.request('/ap/instanz')).json();
  assert.match(actor.icon.url, /\/logo\/512\?v=/);
  assert.equal((await post('/admin/logo/loeschen', {}, admin.cookie)).status, 302);
  assert.equal((await app!.request(logoPath)).status, 404);

  // Publish a Markdown news post: tile in the overview, HTML on the article page
  const created = await post(
    '/admin/neuigkeiten',
    { title: 'Saisonstart', body: '## Es geht los!\n\n**Erdbeeren** gibt es ab Juni.\n\n<script>alert(1)</script>\n\n![fremd](https://example.com/t.png)' },
    admin.cookie,
  );
  const articlePath = created.headers.get('location')!;
  assert.match(articlePath, /^\/neuigkeiten\/\d+$/);
  assert.match(await (await app!.request('/neuigkeiten')).text(), /Saisonstart[\s\S]*Erdbeeren gibt es ab Juni/);
  const article = await (await app!.request(articlePath)).text();
  assert.match(article, /<h2 id="es-geht-los">Es geht los!<\/h2>/);
  assert.match(article, /<strong>Erdbeeren<\/strong>/);
  assert.doesNotMatch(article, /alert\(1\)/);
  assert.doesNotMatch(article, /example\.com/);
  await setSettings({});
});

test('default texts from texte/ until admins replace them', { skip }, async () => {
  await setSettings({});
  assert.match(await (await app!.request('/ueber')).text(), /Respektvoller Umgang/);
  // Saving the default text unchanged keeps the field empty, so later updates of the default apply
  const admin = await login('garten@example.org');
  const rules = (await sql!`SELECT house_rules FROM instance_settings`)[0]!;
  assert.equal(rules['house_rules'], '');
  const { DEFAULT_TEXTS } = await import('../src/admin/texts.ts');
  await post('/admin/gefahrenzone', { registration_mode: 'offen', house_rules: DEFAULT_TEXTS.house_rules, confirm: 'Kleinproduzenten' }, admin.cookie);
  await post('/admin/einstellungen', { about_text: '' }, admin.cookie);
  const after = (await sql!`SELECT house_rules, about_text FROM instance_settings`)[0]!;
  assert.deepEqual([after['house_rules'], after['about_text']], ['', '']);
});

test('house rules must be accepted when registering', { skip }, async () => {
  await setSettings({ rules: 'Seid nett.' });
  const without = await post('/registrieren', newUser('regellos', { accept_rules: '' }));
  assert.equal(without.status, 400);
  assert.match(await without.text(), /Bitte bestätige die Hausregeln/);
  const withRules = await post('/registrieren', newUser('regeltreu', { accept_rules: 'on' }));
  assert.equal(withRules.status, 302);
  await setSettings({});
});

test('registration by application: login only after approval', { skip }, async () => {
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

test('registration by invite only, or not at all', { skip }, async () => {
  await setSettings({ mode: 'einladung' });
  assert.equal((await post('/registrieren', newUser('ohnelink'))).status, 403);

  const admin = await login('garten@example.org');
  await post('/admin/einladungen', {}, admin.cookie);
  const [invite] = await sql!`SELECT code FROM invites WHERE used_by IS NULL`;
  const code = String(invite!['code']);
  assert.equal((await post('/registrieren', newUser('mitlink', { einladung: code }))).status, 302);
  // Each link works only once
  assert.equal((await post('/registrieren', newUser('zweitermitlink', { einladung: code }))).status, 403);

  await setSettings({ mode: 'geschlossen' });
  assert.equal((await post('/registrieren', newUser('zuspaet'))).status, 403);
  await setSettings({});
});

test('blocked terms are rejected', { skip }, async () => {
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

test('a report leads to hiding, blocking ends the session', { skip }, async () => {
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

  // Invisible to others, still visible to the provider (with a note)
  assert.equal((await app!.request(offerPath)).status, 404);
  assert.match(await (await app!.request(offerPath, { headers: { cookie: provider } })).text(), /ausgeblendet/);

  // Blocking the account: the session ends, the provider page disappears
  const [user] = await sql!`SELECT id FROM users WHERE username = 'meldehof'`;
  await post(`/moderation/konten/${user!['id']}/sperren`, {}, admin.cookie);
  assert.equal((await app!.request('/uebersicht', { headers: { cookie: provider } })).status, 302);
  assert.equal((await app!.request('/meldehof')).status, 404);
});

test('permanent offer: season, "still available" and hiding after 90 days', { skip }, async () => {
  const cookie = await register('ziegenhof');
  const base = { category: 'milchprodukte', price_type: 'vb', lat: '53.5', lon: '12.7' };
  const created = await post('/angebote/neu', { ...base, title: 'Ziegenkäse', duration_days: 'dauer' }, cookie);
  const offerId = created.headers.get('location')!.split('/').at(-1)!;
  const visible = async () =>
    (await app!.request('/api/angebote?anbieter=ziegenhof')).json().then((d) => (d as { features: unknown[] }).features.length);
  assert.equal(await visible(), 1);

  // After 70 days without confirmation: still visible, but the dashboard asks
  await sql!`UPDATE offers SET ends_at = now() + interval '20 days' WHERE id = ${offerId}`;
  assert.equal(await visible(), 1);
  assert.match(await (await app!.request('/uebersicht', { headers: { cookie } })).text(), /Gibt es das noch\?/);

  // After 90 days: hidden (not deleted), one click brings it back
  await sql!`UPDATE offers SET starts_at = now() - interval '91 days', ends_at = now() - interval '1 day' WHERE id = ${offerId}`;
  assert.equal(await visible(), 0);
  await post(`/angebote/${offerId}/noch-da`, {}, cookie);
  assert.equal(await visible(), 1);
  const [row] = await sql!`SELECT ends_at > now() + interval '89 days' AS fresh FROM offers WHERE id = ${offerId}`;
  assert.equal(row!['fresh'], true);

  // Season: not visible out of season
  const month = new Date().getMonth() + 1;
  const other = ((month + 5) % 12) + 1; // a month that is surely not the current one
  await post('/angebote/neu', { ...base, title: 'Sommeräpfel', duration_days: 'dauer', season_start: String(other), season_end: String(other) }, cookie);
  assert.equal(await visible(), 1);
});

test('re-list an expired offer', { skip }, async () => {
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

test('badges: admin creates, provider picks, pills are visible', { skip }, async () => {
  const admin = await login('garten@example.org');
  await post('/admin/auszeichnungen', { name: 'Naturnaher Garten', description: '' }, admin.cookie);
  await post('/admin/auszeichnungen', { name: 'Öko-zertifiziert', description: '' }, admin.cookie);
  const badges = await sql!`SELECT id, name FROM badges ORDER BY name`;
  const garden = String(badges.find((b) => b['name'] === 'Naturnaher Garten')!['id']);
  const eco = String(badges.find((b) => b['name'] === 'Öko-zertifiziert')!['id']);

  const cookie = await register('naturgarten');
  // On "Meine Seite": check both (form with several fields of the same name)
  assert.match(await (await app!.request('/uebersicht', { headers: { cookie } })).text(), /Auszeichnungen wählen/);
  const chosen = new URLSearchParams();
  chosen.append('badge', garden);
  chosen.append('badge', eco);
  await app!.request('/uebersicht/auszeichnungen', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://localhost', cookie },
    body: chosen.toString(),
  });
  assert.match(await (await app!.request('/naturgarten')).text(), /<li><a href="\/ueber#auszeichnung-\d+">Naturnaher Garten<\/a><\/li>/);

  // Badges belong to the account: every offer shows them
  const created = await post(
    '/angebote/neu',
    { title: 'Bio-Möhren', category: 'gemuese', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' },
    cookie,
  );
  const page = await (await app!.request(created.headers.get('location')!)).text();
  assert.match(page, /<li><a href="\/ueber#auszeichnung-\d+">Öko-zertifiziert<\/a><\/li>/);
  assert.match(page, /<li><a href="\/ueber#auszeichnung-\d+">Naturnaher Garten<\/a><\/li>/);

  // On the map both are attached to the offer
  const map = (await (await app!.request('/api/angebote?anbieter=naturgarten')).json()) as { features: { properties: { badges: { name: string; image: string | null }[] } }[] };
  assert.deepEqual(map.features[0]!.properties.badges.map((b) => b.name).sort(), ['Naturnaher Garten', 'Öko-zertifiziert'].sort());

  // Searching for a badge name (on the provider) finds the offer
  const titles = async (query: string) =>
    ((await (await app!.request(`/api/angebote?${query}`)).json()) as { features: { properties: { title: string } }[] }).features.map((f) => f.properties.title);
  assert.deepEqual(await titles('q=naturnaher'), ['Bio-Möhren']);
  // Filter group: "Öko-zertifiziert" belongs to the group "Bio"
  await sql!`UPDATE badges SET filter_group = 'Bio' WHERE name = 'Öko-zertifiziert'`;
  assert.deepEqual(await titles('bbox=12,53,13,54&gruppe=Bio'), ['Bio-Möhren']);
  assert.deepEqual(await titles('bbox=12,53,13,54&gruppe=Naturnaher%20Garten'), []);

  // The provider removes a badge again: saving without it
  await post('/uebersicht/auszeichnungen', { badge: garden }, cookie);
  assert.deepEqual(await titles('bbox=12,53,13,54&gruppe=Bio'), []);
});

test('protected badges stay hidden until moderation verifies them', { skip }, async () => {
  const admin = await login('garten@example.org');
  await post('/admin/auszeichnungen', { name: 'Demeter', description: '', filter_group: 'Bio', needs_check: 'on' }, admin.cookie);
  const [badge] = await sql!`SELECT id FROM badges WHERE name = 'Demeter'`;
  const cookie = await register('demeterhof');
  await post('/uebersicht/auszeichnungen', { badge: String(badge!['id']) }, cookie);
  await post(
    '/angebote/neu',
    { title: 'Demeter-Kartoffeln', category: 'gemuese', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' },
    cookie,
  );
  const titles = async (query: string) =>
    ((await (await app!.request(`/api/angebote?${query}`)).json()) as { features: { properties: { title: string } }[] }).features.map((f) => f.properties.title);

  // Before the check: not on the provider page, not in filter or search; the owner sees it waiting
  assert.doesNotMatch(await (await app!.request('/demeterhof')).text(), /Demeter<\/a>/);
  assert.deepEqual(await titles('bbox=12,53,13,54&gruppe=Bio&q=kartoffeln'), []);
  assert.match(await (await app!.request('/uebersicht', { headers: { cookie } })).text(), /Wartet auf Prüfung/);

  // After the check: shown everywhere
  const [user] = await sql!`SELECT id FROM users WHERE username = 'demeterhof'`;
  await post(`/moderation/pruefen/${user!['id']}/${badge!['id']}/bestaetigen`, {}, admin.cookie);
  assert.match(await (await app!.request('/demeterhof')).text(), /Demeter ✓/);
  assert.deepEqual(await titles('bbox=12,53,13,54&gruppe=Bio&q=kartoffeln'), ['Demeter-Kartoffeln']);
});

test('custom CSS from the instance settings is served as /instanz.css', { skip }, async () => {
  const admin = await login('garten@example.org');
  await post('/admin/aussehen', { custom_css: ':root { --green: #6a1b9a; }' }, admin.cookie);
  const response = await app!.request('/instanz.css');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/css/);
  assert.equal(await response.text(), ':root { --green: #6a1b9a; }');
  assert.match(await (await app!.request('/ueber')).text(), /href="\/instanz.css"/);
});

test('moderation: role from admin, warnings, verified badges', { skip }, async () => {
  const admin = await login('garten@example.org');
  const modCookie = await register('mona');
  // Without the role: no moderation page
  assert.equal((await app!.request('/moderation', { headers: { cookie: modCookie } })).status, 403);

  // Admin grants the role; then moderation yes, instance settings no
  await post('/admin/moderation', { account: '@mona' }, admin.cookie);
  assert.equal((await app!.request('/moderation', { headers: { cookie: modCookie } })).status, 200);
  assert.equal((await app!.request('/admin', { headers: { cookie: modCookie } })).status, 403);

  // Warning to an account: shown on its dashboard until "Verstanden"
  const userCookie = await register('gewarnt');
  const [warned] = await sql!`SELECT id FROM users WHERE username = 'gewarnt'`;
  await post('/moderation/warnungen', { account: 'Test gewarnt', reason: 'kommunikation', message: 'Bitte freundlich bleiben.' }, modCookie);
  const dashboard = async () => (await app!.request('/uebersicht', { headers: { cookie: userCookie } })).text();
  assert.match(await dashboard(), /Bitte freundlich bleiben/);
  const [warning] = await sql!`SELECT id FROM warnings`;
  await post(`/warnungen/${warning!['id']}/verstanden`, {}, userCookie);
  assert.doesNotMatch(await dashboard(), /Bitte freundlich bleiben/);

  // Verify a profile badge; it stays verified when the badges are saved again
  await post('/admin/auszeichnungen', { name: 'Bioland', description: '', needs_check: 'on' }, admin.cookie);
  const [badge] = await sql!`SELECT id FROM badges WHERE name = 'Bioland'`;
  await sql!`INSERT INTO user_badges (user_id, badge_id) VALUES (${warned!['id']}, ${badge!['id']})`;
  await post(`/moderation/pruefen/${warned!['id']}/${badge!['id']}/bestaetigen`, {}, modCookie);
  await post('/uebersicht/auszeichnungen', { badge: String(badge!['id']) }, userCookie);
  await post('/profil', { display_name: 'Gewarnt', lat: '53.5', lon: '12.7', place_name: 'Teststadt', account_type: 'gewerblich' }, userCookie);
  const page = await (await app!.request('/gewarnt')).text();
  assert.match(page, /Bioland ✓/);
  assert.match(page, /gewerblich/);

  // Only admins may take a verification back
  const revoke = `/moderation/pruefen/${warned!['id']}/${badge!['id']}/zuruecknehmen`;
  assert.equal((await post(revoke, {}, modCookie)).status, 403);
  await post(revoke, {}, admin.cookie);
  const [claim] = await sql!`SELECT verified FROM user_badges WHERE badge_id = ${badge!['id']}`;
  assert.equal(claim!['verified'], false);

  // Admins can edit a badge; the profile shows the new name
  await post(`/admin/auszeichnungen/${badge!['id']}`, { name: 'Bioland e. V.', description: 'Anbauverband', filter_group: 'Bio' }, admin.cookie);
  assert.match(await (await app!.request('/gewarnt')).text(), /Bioland e\. V\./);
});

test('moderators cannot block admins or other moderators', { skip }, async () => {
  const admin = await login('garten@example.org');
  const modCookie = await register('moritz');
  await register('mira');
  await post('/admin/moderation', { account: '@moritz' }, admin.cookie);
  await post('/admin/moderation', { account: '@mira' }, admin.cookie);
  const id = async (username: string) => (await sql!`SELECT id FROM users WHERE username = ${username}`)[0]!['id'];
  const status = async (username: string) => (await sql!`SELECT status FROM users WHERE username = ${username}`)[0]!['status'];

  assert.equal((await post(`/moderation/konten/${await id('gartenhof')}/sperren`, {}, modCookie)).status, 403);
  assert.equal((await post(`/moderation/konten/${await id('mira')}/sperren`, {}, modCookie)).status, 403);
  assert.equal(await status('gartenhof'), 'active');
  assert.equal(await status('mira'), 'active');
  // Admins may block moderators
  await post(`/moderation/konten/${await id('mira')}/sperren`, {}, admin.cookie);
  assert.equal(await status('mira'), 'blocked');
});

test('too many wrong passwords block further tries for a while', { skip }, async () => {
  await register('vergesslich');
  for (let i = 0; i < 10; i++) {
    assert.equal((await post('/anmelden', { email: 'vergesslich@example.org', password: 'falsch-falsch' })).status, 401);
  }
  // Now even the right password has to wait
  assert.equal((await login('vergesslich@example.org')).status, 429);
});

test('links in offers from other servers must be web links of that server', { skip }, async () => {
  const { parseOffer } = await import('../src/federation/remote-offers.ts');
  const note = (id: string, url: string) => ({
    type: 'Note', id, url, name: 'Äpfel', category: 'obst',
    location: { latitude: 53.5, longitude: 12.7 },
  });
  assert.equal(parseOffer(note('javascript://b.example/%0Aalert(1)', ''), 'b.example'), null);
  assert.equal(parseOffer(note('https://b.example/ap/angebote/1', 'javascript://b.example/%0Aalert(1)'), 'b.example')!.url,
    'https://b.example/ap/angebote/1');
  assert.equal(parseOffer(note('https://b.example/ap/angebote/1', 'https://b.example/hof/1'), 'b.example')!.url, 'https://b.example/hof/1');
});

test('pages forbid scripts inside the HTML (Content Security Policy)', { skip }, async () => {
  const response = await app!.request('/');
  assert.match(response.headers.get('content-security-policy') ?? '', /script-src 'self';/);
  const admin = await login('garten@example.org');
  for (const path of ['/', '/admin', '/moderation', '/uebersicht', '/admin/produkte']) {
    const page = await (await app!.request(path, { headers: { cookie: admin.cookie } })).text();
    assert.doesNotMatch(page, / on[a-z]+="|<script>/, path);
  }
});

test('reports: one open per offer and at most 5 per day', { skip }, async () => {
  const seller = await register('verkauf');
  const offerIds: string[] = [];
  for (let i = 0; i < 7; i++) {
    const created = await post('/angebote/neu', { title: `Angebot ${i}`, category: 'gemuese', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' }, seller);
    offerIds.push(created.headers.get('location')!.split('/').pop()!);
  }
  const reporter = await register('vielmelder');
  const report = (id: string) => post('/melden', { offer_id: id, reason: 'Stimmt nicht.' }, reporter);
  assert.equal((await report(offerIds[0]!)).status, 200);
  assert.equal((await report(offerIds[0]!)).status, 429); // same offer still open
  for (const id of offerIds.slice(1, 5)) assert.equal((await report(id)).status, 200);
  assert.equal((await report(offerIds[5]!)).status, 429); // sixth report on the same day
});

test('sausage and meat only for commercial accounts', { skip }, async () => {
  const cookie = await register('privatgarten');
  const offer = { title: 'Bratwurst', category: 'fleisch', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' };
  const refused = await post('/angebote/neu', offer, cookie);
  assert.equal(refused.status, 400); // form comes back with an error message
  assert.match(await refused.text(), /nur gewerbliche Konten/);
  await sql!`UPDATE users SET account_type = 'gewerblich' WHERE username = 'privatgarten'`;
  assert.equal((await post('/angebote/neu', offer, cookie)).status, 302);
});


// ---------- Federation ----------

test('federation: discovery, signed Follow from another server, offers to connected instances', { skip }, async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { signedHeaders } = await import('../src/federation/signatures.ts');
  const cookie = await register('fedhof');

  // Discovery: WebFinger, actor and NodeInfo
  const finger = await (await app!.request('/.well-known/webfinger?resource=acct:fedhof@localhost')).json();
  assert.equal(finger.links[0].href, 'http://localhost/ap/u/fedhof');
  const actor = await (await app!.request('/fedhof', { headers: { accept: 'application/activity+json' } })).json();
  assert.equal(actor.type, 'Person');
  assert.match(actor.publicKey.publicKeyPem, /BEGIN PUBLIC KEY/);
  assert.equal((await (await app!.request('/nodeinfo/2.1')).json()).software.name, 'kleinproduzenten');

  // A fake remote server: its actor document is served by a stubbed fetch
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const remote = 'http://remote.example/ap/instanz';
  const remoteDoc = { id: remote, type: 'Group', preferredUsername: 'instanz', inbox: `${remote}/inbox`, publicKey: { id: `${remote}#main-key`, owner: remote, publicKeyPem: keys.publicKey } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL) => {
    if (String(input).startsWith(remote)) return new Response(JSON.stringify(remoteDoc), { status: 200 });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;

  async function deliver(activity: Record<string, unknown>, key = keys.privateKey) {
    const body = JSON.stringify(activity);
    const headers = signedHeaders('POST', new URL('http://localhost/ap/inbox'), body, { id: `${remote}#main-key`, privateKey: key });
    return app!.request('/ap/inbox', { method: 'POST', headers: { 'content-type': 'application/activity+json', ...headers }, body });
  }

  try {
    // Wrongly signed: rejected
    const other = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    const follow = { id: 'http://remote.example/f1', type: 'Follow', actor: remote, object: 'http://localhost/ap/u/fedhof' };
    assert.equal((await deliver(follow, other.privateKey)).status, 401);

    // Correctly signed Follow: stored, and an Accept is queued for the remote inbox
    assert.equal((await deliver(follow)).status, 202);
    const [queued] = await sql!`SELECT inbox, body FROM deliveries ORDER BY id DESC LIMIT 1`;
    assert.equal(queued!.inbox, `${remote}/inbox`);
    assert.equal(JSON.parse(queued!.body).type, 'Accept');

    // A new offer is delivered to the follower as Create
    await post('/angebote/neu', { title: 'Bohnen', category: 'gemuese', price_type: 'free', duration_days: '7', lat: '53.5', lon: '13.1', place_name: 'Dorf' }, cookie);
    const [create] = await sql!`SELECT body FROM deliveries WHERE body LIKE '%"Create"%' ORDER BY id DESC LIMIT 1`;
    assert.equal(JSON.parse(create!.body).object.name, 'Bohnen');

    // Offers from a server we are not connected with are ignored
    const note = { id: 'http://remote.example/ap/angebote/1', type: 'Note', attributedTo: remote, name: 'Fremde Kirschen', category: 'obst',
      location: { type: 'Place', latitude: 53.5, longitude: 13.1, name: 'Anderswo' }, endTime: new Date(Date.now() + 86400000).toISOString() };
    await deliver({ id: 'http://remote.example/c1', type: 'Create', actor: remote, object: note });
    const search = async () => (await (await app!.request('/api/angebote?q=kirschen')).json()).features;
    assert.equal((await search()).length, 0);

    // Once connected (our Follow accepted), they appear on the map with a link to the other server
    const [remoteActor] = await sql!`SELECT id FROM remote_actors WHERE uri = ${remote}`;
    await sql!`INSERT INTO connections (actor_id, follow_id, accepted) VALUES (${remoteActor!.id}, 'x', true)`;
    await deliver({ id: 'http://remote.example/c2', type: 'Create', actor: remote, object: note });
    const [found] = await search();
    assert.equal(found.properties.remote, true);
    assert.equal(found.properties.domain, 'remote.example');

    // Delete removes it again
    await deliver({ id: 'http://remote.example/d1', type: 'Delete', actor: remote, object: note.id });
    assert.equal((await search()).length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('federation: users follow accounts on other instances, photos, messages, admins can allow only listed servers', { skip }, async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { signedHeaders } = await import('../src/federation/signatures.ts');
  const cookie = await register('fernfan');
  const otherCookie = await register('nachbar');
  const admin = await register('fernadmin');
  await sql!`UPDATE users SET is_admin = true WHERE username = 'fernadmin'`;

  // A remote person, found via WebFinger (stubbed fetch)
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const remote = 'http://ernte.example/ap/u/hof';
  const remoteDoc = { id: remote, type: 'Person', preferredUsername: 'hof', name: 'Hof Ernte', url: 'http://ernte.example/hof', inbox: `${remote}/inbox`, publicKey: { id: `${remote}#main-key`, owner: remote, publicKeyPem: keys.publicKey } };
  let software = 'mastodon'; // what the remote server says it runs (NodeInfo)
  let down = false; // the remote server does not answer
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    if (down) return new Response('unavailable', { status: 503 });
    if (url.endsWith('/.well-known/nodeinfo')) return new Response(JSON.stringify({ links: [{ href: 'http://ernte.example/nodeinfo/2.1' }] }), { status: 200 });
    if (url.endsWith('/nodeinfo/2.1')) return new Response(JSON.stringify({ software: { name: software } }), { status: 200 });
    if (url.includes('/.well-known/webfinger')) return new Response(JSON.stringify({ links: [{ rel: 'self', type: 'application/activity+json', href: remote }] }), { status: 200 });
    if (url.startsWith(remote)) return new Response(JSON.stringify(remoteDoc), { status: 200 });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;

  async function deliver(activity: Record<string, unknown>) {
    const body = JSON.stringify(activity);
    const headers = signedHeaders('POST', new URL('http://localhost/ap/inbox'), body, { id: `${remote}#main-key`, privateKey: keys.privateKey });
    return app!.request('/ap/inbox', { method: 'POST', headers: { 'content-type': 'application/activity+json', ...headers }, body });
  }
  const mapTitles = async (who: string) =>
    (await (await app!.request('/api/angebote?q=quitten', { headers: { cookie: who } })).json()).features.map((f: { properties: { title: string } }) => f.properties.title);

  try {
    // Accounts on servers that are not Kleinproduzenten instances cannot be followed
    const mastodon = await post('/folgen-extern', { handle: '@hof@ernte.example' }, cookie);
    assert.equal(mastodon.status, 400);
    assert.match(await mastodon.text(), /keine Kleinproduzenten-Instanz/);
    software = 'kleinproduzenten';

    // Follow: a Follow activity is queued, the dashboard shows "waiting"
    const response = await post('/folgen-extern', { handle: '@hof@ernte.example' }, cookie);
    assert.equal(response.status, 302);
    const [queued] = await sql!`SELECT body FROM deliveries ORDER BY id DESC LIMIT 1`;
    const follow = JSON.parse(queued!.body);
    assert.equal(follow.type, 'Follow');
    assert.match(await (await app!.request('/uebersicht', { headers: { cookie } })).text(), /wartet auf Bestätigung/);

    // Accepted, then an offer arrives: only the follower sees it
    await deliver({ id: 'http://ernte.example/a1', type: 'Accept', actor: remote, object: follow.id });
    const note = { id: 'http://ernte.example/ap/angebote/5', type: 'Note', attributedTo: remote, name: 'Quitten', category: 'obst', url: 'http://ernte.example/hof/5',
      attachment: [{ type: 'Image', url: 'http://ernte.example/uploads/quitte.jpg' }],
      location: { type: 'Place', latitude: 53.5, longitude: 13.1, name: 'Ernte' }, endTime: new Date(Date.now() + 86400000).toISOString() };
    await deliver({ id: 'http://ernte.example/c1', type: 'Create', actor: remote, object: note });
    assert.deepEqual(await mapTitles(cookie), ['Quitten']);
    assert.deepEqual(await mapTitles(otherCookie), []);
    assert.deepEqual(await mapTitles(''), []);
    const dashboard = await (await app!.request('/uebersicht', { headers: { cookie } })).text();
    assert.match(dashboard, /Quitten/);
    assert.doesNotMatch(dashboard, /wartet auf Bestätigung/);

    // The photo is loaded from the other instance; one from a third server is ignored
    const features = async () => (await (await app!.request('/api/angebote?q=quitten', { headers: { cookie } })).json()).features;
    assert.equal((await features())[0].properties.image, 'http://ernte.example/uploads/quitte.jpg');
    await deliver({ id: 'http://ernte.example/u1', type: 'Update', actor: remote,
      object: { ...note, attachment: [{ type: 'Image', url: 'http://tracker.example/pixel.png' }] } });
    assert.equal((await features())[0].properties.image, '/static/kategorien/obst.svg');

    // A message to the provider there: sent as a direct message about the offer
    const remoteId = (await features())[0].properties.remoteId;
    assert.match(await (await app!.request(`/angebote/extern/${remoteId}`, { headers: { cookie } })).text(), /wird an ernte.example geschickt/);
    const asked = await post(`/angebote/extern/${remoteId}`, { body: 'Habt ihr noch Quitten?' }, cookie);
    const conversationPath = asked.headers.get('location')!;
    assert.match(conversationPath, /^\/nachrichten\/\d+$/);
    const [dm] = await sql!`SELECT inbox, body FROM deliveries ORDER BY id DESC LIMIT 1`;
    assert.equal(dm!.inbox, `${remote}/inbox`);
    const sent = JSON.parse(dm!.body);
    assert.equal(sent.type, 'Create');
    assert.deepEqual(sent.object.to, [remote]);
    assert.equal(sent.object.inReplyTo, note.id);
    assert.equal(sent.object.source.content, 'Habt ihr noch Quitten?');

    // The answer (replying to our message) lands in the same conversation, unread
    await deliver({ id: 'http://ernte.example/c2', type: 'Create', actor: remote, object: {
      id: 'http://ernte.example/ap/nachrichten/9', type: 'Note', attributedTo: remote, to: ['http://localhost/ap/u/fernfan'],
      inReplyTo: sent.object.id, content: '<p>Ja, &amp; gern!</p>', source: { content: 'Ja, & gern!', mediaType: 'text/plain' } } });
    const [unread] = await sql!`SELECT count(*)::int AS n FROM messages WHERE read_at IS NULL AND sender_id IS NULL`;
    assert.equal(unread!.n, 1);
    const thread = await (await app!.request(conversationPath, { headers: { cookie } })).text();
    assert.match(thread, /Ja, &amp; gern!/);
    assert.match(thread, /Hof Ernte/);
    assert.match(thread, /@hof@ernte.example/);

    // Their page here, fetched live; if their server does not answer, a notice with "unfollow"
    const live = await (await app!.request('/extern/hof@ernte.example', { headers: { cookie } })).text();
    assert.match(live, /Hof Ernte/);
    assert.match(live, /Gefolgt ✓/);
    down = true;
    const offline = await app!.request('/extern/hof@ernte.example', { headers: { cookie } });
    assert.equal(offline.status, 404);
    assert.match(await offline.text(), /antwortet gerade nicht[\s\S]*Entfolgen/);
    down = false;

    // A direct message from there without a known reference (e.g. Mastodon): a general conversation
    await deliver({ id: 'http://ernte.example/c3', type: 'Create', actor: remote, object: {
      id: 'http://ernte.example/ap/nachrichten/10', type: 'Note', attributedTo: remote, to: ['http://localhost/ap/u/nachbar'],
      content: '<p><span class="h-card"><a href="http://localhost/nachbar">@nachbar</a></span> Hallo<br>Nachbar</p>' } });
    const inbox = await (await app!.request('/nachrichten', { headers: { cookie: otherCookie } })).text();
    assert.match(inbox, /Nachricht an dich/);
    assert.match(inbox, /@nachbar Hallo\nNachbar/);

    // Admin switches to "only allowed servers": the offer disappears, new follows are refused
    await post('/admin/domains', { federation_mode: 'allowlist', blocked_domains: '', allowed_domains: 'dorf-b.example' }, admin);
    assert.deepEqual(await mapTitles(cookie), []);
    const refused = await post('/folgen-extern', { handle: '@hof@ernte.example' }, cookie);
    assert.equal(refused.status, 400);
    assert.match(await refused.text(), /tauscht diese Instanz nichts aus/);

    // Allowed again: visible again; unfollowing removes it and sends Undo
    await post('/admin/domains', { federation_mode: 'allowlist', blocked_domains: '', allowed_domains: 'dorf-b.example\nernte.example' }, admin);
    assert.deepEqual(await mapTitles(cookie), ['Quitten']);
    const [actor] = await sql!`SELECT id FROM remote_actors WHERE uri = ${remote}`;
    await post(`/folgen-extern/${actor!.id}/entfolgen`, {}, cookie);
    assert.deepEqual(await mapTitles(cookie), []);
    const [undo] = await sql!`SELECT body FROM deliveries ORDER BY id DESC LIMIT 1`;
    assert.equal(JSON.parse(undo!.body).type, 'Undo');
  } finally {
    globalThis.fetch = realFetch;
    await sql!`UPDATE instance_settings SET federation_mode = 'blocklist', allowed_domains = ''`;
  }
});

test('private instance: only login pages without account, no federation', { skip }, async () => {
  const cookie = await register('privathof');
  await sql!`UPDATE instance_settings SET is_private = true`;
  try {
    assert.equal((await app!.request('/')).status, 302);
    assert.equal((await app!.request('/api/angebote')).headers.get('location'), '/anmelden');
    assert.equal((await app!.request('/anmelden')).status, 200);
    assert.equal((await app!.request('/ueber')).status, 200);
    assert.equal((await app!.request('/', { headers: { cookie } })).status, 200);
    assert.equal((await app!.request('/.well-known/webfinger?resource=acct:privathof@localhost')).status, 404);
    assert.equal((await app!.request('/privathof', { headers: { cookie, accept: 'application/activity+json' } })).status, 404);
    const refused = await post('/folgen-extern', { handle: '@hof@ernte.example' }, cookie);
    assert.match(await refused.text(), /Instanz ist privat/);
  } finally {
    await sql!`UPDATE instance_settings SET is_private = false`;
  }
});

test('groups: invite and accept, group-only offers stay inside, requests, leaving', { skip }, async () => {
  const founder = await register('gruender');
  const friend = await register('freundin');
  const stranger = await register('fremder');
  const offer = { category: 'gemuese', price_type: 'free', duration_days: '7', lat: '53.5', lon: '13.1', place_name: 'Dorf' };
  const titles = async (query: string, cookie = '') => {
    const response = await app!.request(`/api/angebote?${query}`, { headers: { cookie } });
    if (!response.ok) return response.status;
    return (await response.json()).features.map((f: { properties: { title: string } }) => f.properties.title).sort();
  };

  // Found a group, invite: the invitation waits on the dashboard
  const created = await post('/gruppen', { name: 'Gartenfreunde', description: '' }, founder);
  const groupUrl = created.headers.get('location')!;
  const groupId = groupUrl.split('/').pop()!;
  await post(`${groupUrl}/einladen`, { username: '@freundin' }, founder);
  assert.match(await (await app!.request('/uebersicht', { headers: { cookie: friend } })).text(), /lädt dich in die Gruppe „Gartenfreunde“ ein/);
  assert.equal((await app!.request(groupUrl, { headers: { cookie: friend } })).status, 404);
  await post(`${groupUrl}/annehmen`, {}, friend);
  assert.equal((await app!.request(groupUrl, { headers: { cookie: friend } })).status, 200);
  assert.equal((await app!.request(groupUrl, { headers: { cookie: stranger } })).status, 404);

  // One offer for everyone, one only for the group
  await post('/angebote/neu', { ...offer, title: 'Gruppentomaten', sichtbarkeit: groupId }, founder);
  await post('/angebote/neu', { ...offer, title: 'Gruppenaepfel' }, founder);
  const [tomatoes] = await sql!`SELECT id FROM offers WHERE title = 'Gruppentomaten'`;
  assert.deepEqual(await titles('q=gruppen'), ['Gruppenaepfel']);
  assert.deepEqual(await titles('q=gruppen', stranger), ['Gruppenaepfel']);
  assert.deepEqual(await titles('q=gruppen', friend), ['Gruppenaepfel', 'Gruppentomaten']);
  assert.deepEqual(await titles(`bbox=12,53,14,54&nur_gruppe=${groupId}`, friend), ['Gruppenaepfel', 'Gruppentomaten']);
  assert.equal(await titles(`bbox=12,53,14,54&nur_gruppe=${groupId}`, stranger), 403);
  assert.doesNotMatch(await (await app!.request('/gruender')).text(), /Gruppentomaten/);
  assert.equal((await app!.request(`/gruender/${tomatoes!['id']}`, { headers: { cookie: stranger } })).status, 404);
  assert.equal((await app!.request(`/gruender/${tomatoes!['id']}`, { headers: { cookie: friend } })).status, 200);
  // Never federated
  assert.equal((await app!.request(`/ap/angebote/${tomatoes!['id']}`)).status, 404);
  assert.doesNotMatch(await (await app!.request('/ap/u/gruender/outbox')).text(), /Gruppentomaten/);
  // Only members can post offers for the group
  assert.equal((await post('/angebote/neu', { ...offer, title: 'Fremde Sache', sichtbarkeit: groupId }, stranger)).status, 400);

  // The group box counts the members' new offers (both above)
  const groupView = await (await app!.request(`/api/angebote?bbox=12,53,14,54&nur_gruppe=${groupId}`, { headers: { cookie: founder } })).json();
  assert.equal(groupView.groups[0].newOffers, 2);

  // Requests on the group page: one per member and day
  await post(`${groupUrl}/gesuche`, { body: 'Suche Erdbeeren, wer hat?' }, friend);
  assert.match(await (await app!.request(groupUrl, { headers: { cookie: founder } })).text(), /Suche Erdbeeren, wer hat\?/);
  const second = await post(`${groupUrl}/gesuche`, { body: 'Und Himbeeren?' }, friend);
  assert.equal(second.status, 400);
  assert.match(await second.text(), /ein Gesuch pro Tag/);

  // Leaving deletes one's group-only offers; deleting the group deletes the rest
  await post('/angebote/neu', { ...offer, title: 'Freundinnenkohl', sichtbarkeit: groupId }, friend);
  await post(`${groupUrl}/verlassen`, {}, friend);
  assert.equal((await sql!`SELECT 1 FROM offers WHERE title = 'Freundinnenkohl'`).length, 0);
  assert.deepEqual(await titles('q=gruppen', friend), ['Gruppenaepfel']);
  await post(`${groupUrl}/loeschen`, {}, founder);
  assert.equal((await sql!`SELECT 1 FROM offers WHERE title = 'Gruppentomaten'`).length, 0);
  assert.equal((await sql!`SELECT 1 FROM offers WHERE title = 'Gruppenaepfel'`).length, 1);
});

test('product list: title recognises the product, offer shows the season bar', { skip }, async () => {
  const seller = await register('saisonhof');
  const offer = {
    category: 'gemuese', price_type: 'vb', lat: '53.5', lon: '12.7', place_name: 'Teststadt', duration_days: '7',
  };
  // Without JavaScript (empty product_id) the server recognises the product,
  // also by another name and with a plural ending
  await post('/angebote/neu', { ...offer, title: 'Karotten vom Feld', product_id: '' }, seller);
  await post('/angebote/neu', { ...offer, title: 'Apfelsaft', category: 'saft', product_id: '' }, seller);
  await post('/angebote/neu', { ...offer, title: 'Möhren ohne Balken', product_id: '0' }, seller);
  const rows = await sql!`
    SELECT offers.title, products.name FROM offers LEFT JOIN products ON products.id = offers.product_id
    WHERE offers.user_id = (SELECT id FROM users WHERE username = 'saisonhof') ORDER BY offers.id`;
  assert.deepEqual(rows.map((r) => [r['title'], r['name']]), [
    ['Karotten vom Feld', 'Möhre'],
    ['Apfelsaft', 'Apfelsaft'], // its own product, not "Apfel"
    ['Möhren ohne Balken', null], // removed in the form
  ]);

  // Offer page and side panel show the season bar
  const [carrots] = await sql!`SELECT id FROM offers WHERE title = 'Karotten vom Feld'`;
  const page = await (await app!.request(`/saisonhof/${carrots!['id']}`)).text();
  assert.match(page, /class="season-bar"/);
  assert.match(page, /Saison Möhre: Jun–Nov/);
  const map = await (await app!.request('/api/angebote?q=karotten')).json();
  assert.deepEqual(map.features[0].properties.season.months, [6, 7, 8, 9, 10, 11]);

  // The form offers the suggestions
  assert.match(await (await app!.request('/angebote/neu', { headers: { cookie: seller } })).text(), /<option value="Karotte"><\/option>/);
});

test('admins maintain the product list', { skip }, async () => {
  const admin = await register('produktadmin');
  await sql!`UPDATE users SET is_admin = true WHERE username = 'produktadmin'`;
  const someone = await register('produktgast');
  await sql!`DELETE FROM products WHERE name LIKE 'Testfrucht%'`;

  assert.equal((await app!.request('/admin/produkte', { headers: { cookie: someone } })).status, 403);
  assert.equal((await post('/admin/produkte', { name: 'Testfrucht', category: 'obst' }, someone)).status, 403);

  // Create with a split season; a second one with the same name is refused
  const fields = new URLSearchParams({ name: 'Testfrucht', synonyms: 'Probefrucht ,  Prüffrucht', category: 'obst' });
  for (const month of ['4', '5', '9']) fields.append('month', month);
  const create = (body: URLSearchParams) => app!.request('/admin/produkte', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://localhost', cookie: admin }, body: body.toString(),
  });
  assert.equal((await create(fields)).status, 302);
  assert.equal((await create(fields)).status, 400);
  const [fruit] = await sql!`SELECT id, synonyms, months FROM products WHERE name = 'Testfrucht'`;
  assert.equal(fruit!['synonyms'], 'Probefrucht, Prüffrucht');
  assert.deepEqual(fruit!['months'], [4, 5, 9]);
  assert.match(await (await app!.request('/admin/produkte', { headers: { cookie: admin } })).text(), /Apr–Mai, Sep/);

  // Edit, then delete: the offer keeps its title but loses the product
  await post(`/admin/produkte/${fruit!['id']}`, { name: 'Testfrucht neu', synonyms: '', category: 'obst', month: '7' }, admin);
  assert.deepEqual((await sql!`SELECT months FROM products WHERE id = ${fruit!['id']}`)[0]!['months'], [7]);
  await post('/angebote/neu', {
    title: 'Testfrucht neu, reif', category: 'obst', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7',
  }, admin);
  await post(`/admin/produkte/${fruit!['id']}/loeschen`, {}, admin);
  const [kept] = await sql!`SELECT product_id FROM offers WHERE title = 'Testfrucht neu, reif'`;
  assert.equal(kept!['product_id'], null);
});

test('group picture and group cards with members and offers', { skip }, async () => {
  const founder = await register('bildgruender');
  const other = await register('bildmitglied');
  await post('/gruppen', { name: 'Bildgruppe' }, founder);
  const [group] = await sql!`SELECT id FROM groups WHERE name = 'Bildgruppe'`;
  const url = `/gruppen/${group!['id']}`;
  await post(`${url}/einladen`, { username: 'bildmitglied' }, founder);
  await post(`${url}/annehmen`, {}, other);
  await post('/angebote/neu', { title: 'Bildgruppenkohl', category: 'gemuese', price_type: 'vb', lat: '53.5', lon: '12.7', duration_days: '7' }, other);

  // Upload a picture (only the founder), then remove it again
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  const upload = (cookie: string, fields: Record<string, string | Blob>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    return app!.request(`${url}/bild`, { method: 'POST', headers: { origin: 'http://localhost', cookie }, body: form });
  };
  await upload(other, { image: new File([png], 'g.png', { type: 'image/png' }) });
  assert.equal((await sql!`SELECT image_path FROM groups WHERE id = ${group!['id']}`)[0]!['image_path'], null);
  await upload(founder, { image: new File([png], 'g.png', { type: 'image/png' }) });
  const [withImage] = await sql!`SELECT image_path FROM groups WHERE id = ${group!['id']}`;
  assert.ok(withImage!['image_path']);
  assert.match(await (await app!.request(url, { headers: { cookie: other } })).text(), /class="avatar" src="\/uploads\//);
  await upload(founder, { remove: 'on' });
  assert.equal((await sql!`SELECT image_path FROM groups WHERE id = ${group!['id']}`)[0]!['image_path'], null);

  // "Meine Seite": a card with members and offers
  const dashboard = await (await app!.request('/uebersicht', { headers: { cookie: founder } })).text();
  assert.match(dashboard, /class="group-card"/);
  assert.match(dashboard, /2 Mitglieder ·\s+1 Angebot</);
});

test('badges link to their explanation on the about page', { skip }, async () => {
  const admin = await register('linkadmin');
  await sql!`UPDATE users SET is_admin = true WHERE username = 'linkadmin'`;
  await post('/admin/auszeichnungen', { name: 'Linksiegel', description: 'Geprüfte Testerklärung', url: 'www.example.org' }, admin);
  const [badge] = await sql!`SELECT id, url FROM badges WHERE name = 'Linksiegel'`;
  assert.equal(badge!['url'], 'https://www.example.org');
  await sql!`INSERT INTO user_badges (user_id, badge_id) SELECT id, ${badge!['id']} FROM users WHERE username = 'linkadmin'`;

  const profile = await (await app!.request('/linkadmin')).text();
  assert.match(profile, new RegExp(`<a href="/ueber#auszeichnung-${badge!['id']}">Linksiegel</a>`));
  const about = await (await app!.request('/ueber')).text();
  assert.match(about, new RegExp(`id="auszeichnung-${badge!['id']}"`));
  assert.match(about, /Geprüfte Testerklärung <a href="https:\/\/www.example.org"/);
});

// Pretends that SMTP is configured and collects the mails instead of sending them
async function withMail(run: (outbox: { to: string; subject: string; text: string }[]) => Promise<void>) {
  const outbox: { to: string; subject: string; text: string }[] = [];
  const original = mail!.send;
  mail!.enabled = true;
  mail!.send = async (message) => { outbox.push(message); };
  try {
    await run(outbox);
  } finally {
    mail!.enabled = false;
    mail!.send = original;
  }
}

// The path of the link in a mail, e.g. /email-bestaetigen?token=…
function linkIn(text: string) {
  return text.match(/http:\/\/localhost(\/\S+)/)![1]!;
}

test('without mail: registration works as before, no password reset', { skip }, async () => {
  await register('ohnemail'); // not the first account
  const [user] = await sql!`SELECT email_confirmed FROM users WHERE username = 'ohnemail'`;
  assert.equal(user!['email_confirmed'], true);
  assert.doesNotMatch(await (await app!.request('/anmelden')).text(), /Passwort vergessen/);
  assert.match(await (await app!.request('/passwort-vergessen')).text(), /kein Mailversand eingerichtet/);
});

test('with mail: confirm the address, then reset the password', { skip }, async () => {
  await withMail(async (outbox) => {
    const fields = {
      display_name: 'Mail Test', username: 'mailtest', email: 'MailTest@example.org', password: 'ein-langes-passwort',
      lat: '53.5', lon: '12.7', place_name: 'Teststadt', accept_rules: 'on',
    };
    const login = (password = fields.password) => post('/anmelden', { email: 'mailtest@example.org', password });

    // Registration sends a link instead of signing in
    const register = await post('/registrieren', fields);
    assert.equal(register.status, 200);
    assert.equal(register.headers.get('set-cookie'), null);
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0]!.to, 'mailtest@example.org');

    // Login before confirming: refused, a new link is sent, the old one stops working
    assert.equal((await login()).status, 403);
    assert.equal(outbox.length, 2);
    assert.equal((await app!.request(linkIn(outbox[0]!.text))).status, 400);

    // Confirm, then login works; a link works only once
    assert.equal((await app!.request(linkIn(outbox[1]!.text))).status, 200);
    assert.equal((await app!.request(linkIn(outbox[1]!.text))).status, 400);
    const session = await login();
    assert.equal(session.status, 302);
    const cookie = session.headers.get('set-cookie')!.split(';')[0]!;

    // Forgot password: the same answer for unknown addresses, mail only for known ones
    assert.match(await (await app!.request('/anmelden')).text(), /Passwort vergessen/);
    const unknown = await post('/passwort-vergessen', { email: 'niemand@example.org' });
    assert.match(await unknown.text(), /Falls es zu/);
    assert.equal(outbox.length, 2);
    await post('/passwort-vergessen', { email: 'mailtest@example.org' });
    assert.equal(outbox.length, 3);
    const resetPath = linkIn(outbox[2]!.text);

    // Showing the form does not use up the link; a short password is refused
    assert.equal((await app!.request(resetPath)).status, 200);
    const token = new URL(resetPath, 'http://localhost').searchParams.get('token')!;
    assert.equal((await post('/passwort-neu', { token, password: 'kurz' })).status, 400);
    assert.equal((await post('/passwort-neu', { token, password: 'das-neue-passwort' })).status, 200);
    assert.equal((await post('/passwort-neu', { token, password: 'noch-ein-passwort' })).status, 400);

    // Old sessions are signed out, the old password no longer works
    const page = await app!.request('/uebersicht', { headers: { cookie } });
    assert.equal(page.status, 302);
    assert.equal((await login()).status, 401);
    assert.equal((await login('das-neue-passwort')).status, 302);
  });
});

test('two-factor login with app code and recovery code', { skip }, async () => {
  const cookie = await register('zweifaktor');
  const login = () => post('/anmelden', { email: 'zweifaktor@example.org', password: 'ein-langes-passwort' });
  const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]!;
  const signedIn = async (cookie: string) => (await app!.request('/uebersicht', { headers: { cookie } })).status === 200;

  // The setup page shows a QR code and the secret
  const setup = await (await app!.request('/konto', { headers: { cookie } })).text();
  assert.match(setup, /<svg/);
  const secret = setup.match(/name="secret" value="([A-Z2-7]{32})"/)![1]!;
  const codeAt = (offsetSeconds: number) => {
    const step = Math.floor(Date.now() / 1000 / 30) + offsetSeconds / 30;
    return twoFactor!.totpCode(twoFactor!.base32Decode(secret), step);
  };

  const [current, next] = [codeAt(0), codeAt(30)]; // computed once, in case the 30 seconds run out meanwhile

  // A wrong code does not switch it on, the right one does and shows recovery codes
  assert.equal((await post('/konto/zwei-faktor/an', { secret, code: current === '000000' ? '111111' : '000000' }, cookie)).status, 400);
  const enabled = await (await post('/konto/zwei-faktor/an', { secret, code: current }, cookie)).text();
  const recovery = [...enabled.matchAll(/<code>([a-z2-7]{4}-[a-z2-7]{4})<\/code>/g)].map((m) => m[1]!);
  assert.equal(recovery.length, 8);

  // Password alone is not enough: the session waits for the code
  const first = await login();
  assert.equal(first.headers.get('location'), '/anmelden/code');
  const waiting = cookieOf(first);
  assert.equal(await signedIn(waiting), false);

  // The code that switched it on cannot be used again; the next one works
  assert.equal((await post('/anmelden/code', { code: current }, waiting)).status, 401);
  const done = await post('/anmelden/code', { code: next }, waiting);
  assert.equal(done.status, 302);
  assert.equal(await signedIn(cookieOf(done)), true);

  // A recovery code works once
  const second = cookieOf(await login());
  const withRecovery = await post('/anmelden/code', { code: recovery[0]!.toUpperCase() }, second);
  assert.equal(withRecovery.status, 302);
  const third = cookieOf(await login());
  assert.equal((await post('/anmelden/code', { code: recovery[0]! }, third)).status, 401);

  // After 5 wrong codes the password is needed again
  for (let i = 0; i < 4; i++) await post('/anmelden/code', { code: '999999' }, third);
  assert.equal((await app!.request('/anmelden/code', { headers: { cookie: third } })).headers.get('location'), '/anmelden');

  // Switching off needs the password
  assert.equal((await post('/konto/zwei-faktor/aus', { password: 'falsch-falsch' }, cookie)).status, 400);
  assert.equal((await post('/konto/zwei-faktor/aus', { password: 'ein-langes-passwort' }, cookie)).status, 302);
  assert.equal((await login()).headers.get('location'), '/');

  // Changing the password needs the old one; other devices are signed out
  const other = cookieOf(await login());
  assert.equal((await post('/konto/passwort', { password: 'falsch-falsch', new_password: 'noch-ein-passwort' }, cookie)).status, 400);
  const changed = await post('/konto/passwort', { password: 'ein-langes-passwort', new_password: 'noch-ein-passwort' }, cookie);
  assert.equal(changed.status, 302);
  assert.equal(await signedIn(other), false);
  assert.equal(await signedIn(cookieOf(changed)), true);
  assert.equal((await post('/anmelden', { email: 'zweifaktor@example.org', password: 'noch-ein-passwort' })).status, 302);
});

test('with mail: a new message sends one mail until it is read', { skip }, async () => {
  const writer = await register('schreiberin');
  await register('empfaenger');
  const wait = () => new Promise((resolve) => setTimeout(resolve, 100)); // the mail is sent in the background
  await withMail(async (outbox) => {
    const first = await post('/empfaenger/nachricht', { body: 'Hallo!' }, writer);
    await wait();
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0]!.to, 'empfaenger@example.org');
    assert.match(outbox[0]!.subject, /Neue Nachricht von Test schreiberin/);
    assert.doesNotMatch(outbox[0]!.text, /Hallo!/); // no message text in the mail
    assert.match(outbox[0]!.text, /\n-- \n/); // footer with instance name and address

    // Still unread: no second mail
    await post('/empfaenger/nachricht', { body: 'Noch was.' }, writer);
    await wait();
    assert.equal(outbox.length, 1);

    // Read, then a new message sends a mail again
    const reader = (await login('empfaenger@example.org')).cookie;
    await app!.request(first.headers.get('location')!, { headers: { cookie: reader } });
    await post('/empfaenger/nachricht', { body: 'Und nochmal.' }, writer);
    await wait();
    assert.equal(outbox.length, 2);
  });
});
