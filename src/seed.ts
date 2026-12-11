// Test data: 10 providers in the Mecklenburgische Seenplatte district with 1–7 offers each.
//
// Run with:
//   npm run seed                                     (without Docker)
//   docker compose exec app npx tsx src/seed.ts      (with Docker)
//
// All test accounts use an email address at @test.invalid and the password
// "testpasswort123". Running it again first deletes the old test accounts
// with their offers; real accounts are left untouched.
//
// The data is random but the same on every run (fixed seed), so bugs can be
// reproduced.
//
// The test accounts have a publicly known password (one of them is admin),
// so the script only runs on a local instance (PUBLIC_URL on localhost).
// For a test server on the internet: TESTDATEN=ja in front of the command.

import { config } from './config.ts';
import { sql } from './db.ts';
import { migrate } from './migrate.ts';
import { hashPassword } from './auth/passwords.ts';
import { createOffer, setOfferProduct } from './offers/repository.ts';
import { matchProduct } from './products/repository.ts';
import { addGalleryImage, updateProfile } from './users/profile.ts';
import { reply, startOrContinue, startOrContinueGeneral } from './messages/repository.ts';
import type { OfferInput } from './offers/validation.ts';

const PASSWORD = 'testpasswort123';

const isLocal = ['localhost', '127.0.0.1'].includes(new URL(config.publicUrl).hostname);
if (!isLocal && process.env['TESTDATEN'] !== 'ja') {
  console.error(`Test data is only created on local instances: the test accounts (including an admin) have a publicly
known password. This instance runs at ${config.publicUrl}. Only on a pure test server:
  docker compose exec -e TESTDATEN=ja app npx tsx src/seed.ts`);
  process.exit(1);
}

// Villages in the Mecklenburgische Seenplatte district (approximate centre).
// specialty: category of the first offer, so every category occurs at least once.
//
// gallery: sample images from public/beispiele for the provider page gallery.
const providers = [
  { username: 'gartenhof_lindner', specialty: 'gemuese', name: 'Gartenhof Lindner', town: 'Neubrandenburg', lat: 53.557, lon: 13.261, gallery: ['gemuesebeet.svg', 'hofladen.svg', 'obstwiese.svg'] },
  { username: 'mueritz_obst', specialty: 'obst', name: 'Obstwiese an der Müritz', town: 'Waren (Müritz)', lat: 53.516, lon: 12.68, gallery: ['obstwiese.svg', 'einmachglaeser.svg'] },
  { username: 'familie_krause', specialty: 'kraeuter', name: 'Familie Krause', town: 'Neustrelitz', lat: 53.364, lon: 13.063, gallery: ['gemuesebeet.svg'] },
  { username: 'peenehof', specialty: 'milchprodukte', name: 'Peenehof', town: 'Demmin', lat: 53.905, lon: 13.044, gallery: ['kuehe.svg', 'hofladen.svg', 'gemuesebeet.svg', 'huehner.svg'] },
  { username: 'inselgarten', specialty: 'saft', name: 'Inselgarten Malchow', town: 'Malchow', lat: 53.475, lon: 12.424, gallery: [] },
  { username: 'roebeler_imkerei', specialty: 'honig', name: 'Röbeler Imkerei', town: 'Röbel/Müritz', lat: 53.376, lon: 12.605, gallery: ['bienenstoecke.svg', 'obstwiese.svg'] },
  { username: 'anke_penzlin', specialty: 'backwaren', name: 'Anke aus Penzlin', town: 'Penzlin', lat: 53.505, lon: 13.085, gallery: ['brot.svg'] },
  { username: 'hof_friedland', specialty: 'sonstiges', name: 'Hof Sonnenfeld', town: 'Friedland', lat: 53.664, lon: 13.548, gallery: ['hofladen.svg', 'kuehe.svg'] },
  { username: 'tollense_eier', specialty: 'eier', name: 'Hühnerhof Tollensetal', town: 'Altentreptow', lat: 53.689, lon: 13.255, gallery: ['huehner.svg', 'hofladen.svg'] },
  { username: 'mirower_kueche', specialty: 'eingemachtes', name: 'Mirower Einmachküche', town: 'Mirow', lat: 53.275, lon: 12.815, gallery: [] },
];

// Possible offers per category: title, unit, quantity from–to, price per unit from–to (euro)
type Template = { title: string; unit: string; min: number; max: number; priceMin: number; priceMax: number };

const templates: Record<string, Template[]> = {
  gemuese: [
    { title: 'Zucchini aus dem Garten', unit: 'kg', min: 2, max: 10, priceMin: 1, priceMax: 2 },
    { title: 'Kürbis Hokkaido', unit: 'Stück', min: 3, max: 15, priceMin: 1.5, priceMax: 3 },
    { title: 'Kartoffeln, festkochend', unit: 'kg', min: 5, max: 25, priceMin: 0.8, priceMax: 1.5 },
    { title: 'Tomaten, verschiedene Sorten', unit: 'kg', min: 1, max: 6, priceMin: 2, priceMax: 4 },
    { title: 'Mangold', unit: 'Bund', min: 2, max: 8, priceMin: 1, priceMax: 2 },
    { title: 'Möhren mit Grün', unit: 'Bund', min: 3, max: 10, priceMin: 1, priceMax: 2 },
    { title: 'Grünkohl', unit: 'kg', min: 1, max: 5, priceMin: 2, priceMax: 3.5 },
    { title: 'Rote Bete', unit: 'kg', min: 2, max: 8, priceMin: 1, priceMax: 2 },
  ],
  obst: [
    { title: 'Äpfel Boskoop', unit: 'kg', min: 5, max: 30, priceMin: 0.5, priceMax: 1.5 },
    { title: 'Birnen', unit: 'kg', min: 3, max: 15, priceMin: 1, priceMax: 2 },
    { title: 'Pflaumen', unit: 'kg', min: 2, max: 10, priceMin: 1.5, priceMax: 3 },
    { title: 'Fallobst zum Mosten', unit: 'Kiste', min: 2, max: 10, priceMin: 0, priceMax: 0 },
    { title: 'Quitten', unit: 'kg', min: 2, max: 8, priceMin: 2, priceMax: 3 },
    { title: 'Sanddorn', unit: 'kg', min: 1, max: 3, priceMin: 5, priceMax: 8 },
  ],
  kraeuter: [
    { title: 'Petersilie und Schnittlauch', unit: 'Bund', min: 3, max: 10, priceMin: 0.5, priceMax: 1 },
    { title: 'Minze für Tee', unit: 'Bund', min: 2, max: 6, priceMin: 0.5, priceMax: 1 },
  ],
  eier: [{ title: 'Eier von freilaufenden Hühnern', unit: 'Stück', min: 6, max: 30, priceMin: 0.3, priceMax: 0.5 }],
  milchprodukte: [{ title: 'Ziegenkäse, selbst gemacht', unit: 'Stück', min: 2, max: 6, priceMin: 3, priceMax: 5 }],
  backwaren: [{ title: 'Sauerteigbrot', unit: 'Stück', min: 2, max: 6, priceMin: 3, priceMax: 5 }],
  eingemachtes: [
    { title: 'Erdbeermarmelade', unit: 'Glas', min: 3, max: 12, priceMin: 3, priceMax: 4.5 },
    { title: 'Apfelmus', unit: 'Glas', min: 3, max: 10, priceMin: 2.5, priceMax: 3.5 },
    { title: 'Saure Gurken', unit: 'Glas', min: 2, max: 8, priceMin: 3, priceMax: 4 },
  ],
  saft: [{ title: 'Apfelsaft, naturtrüb', unit: 'Liter', min: 5, max: 20, priceMin: 1.5, priceMax: 2.5 }],
  honig: [{ title: 'Blütenhonig', unit: 'Glas', min: 3, max: 15, priceMin: 6, priceMax: 9 }],
  sonstiges: [{ title: 'Sonnenblumenkerne', unit: 'kg', min: 1, max: 3, priceMin: 4, priceMax: 6 }],
  nuesse: [
    { title: 'Walnüsse, getrocknet', unit: 'kg', min: 1, max: 5, priceMin: 5, priceMax: 8 },
    { title: 'Haselnüsse aus dem Garten', unit: 'kg', min: 1, max: 3, priceMin: 0, priceMax: 0 },
  ],
  pilze: [{ title: 'Austernpilze aus eigener Zucht', unit: 'kg', min: 1, max: 3, priceMin: 8, priceMax: 12 }],
  pflanzen: [
    { title: 'Tomatenpflanzen, verschiedene Sorten', unit: 'Stück', min: 5, max: 20, priceMin: 0, priceMax: 0 },
    { title: 'Bohnensamen zum Tauschen', unit: 'Tüte', min: 3, max: 10, priceMin: 0, priceMax: 0 },
  ],
};

// Weighting: fruit and vegetables are much more common than the rest
const categoryWeights: [string, number][] = [
  ['gemuese', 30],
  ['obst', 30],
  ['kraeuter', 5],
  ['eier', 7],
  ['milchprodukte', 3],
  ['backwaren', 4],
  ['eingemachtes', 8],
  ['saft', 5],
  ['honig', 5],
  ['sonstiges', 3],
  ['nuesse', 4],
  ['pilze', 2],
  ['pflanzen', 4],
];

// ---------- Random numbers with a fixed seed ----------
// Math.random() gives different numbers every time. This small generator
// ("mulberry32") always gives the same sequence for the same seed.
let seed = 20261208;
function random(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (min: number, max: number) => min + random() * (max - min);
const wholeBetween = (min: number, max: number) => Math.floor(between(min, max + 1));
const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)]!;

function pickCategory(): string {
  const total = categoryWeights.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [category, weight] of categoryWeights) {
    roll -= weight;
    if (roll < 0) return category;
  }
  return 'gemuese';
}

// ---------- Building an offer ----------

type Point = { lat: number; lon: number };

// A random point up to `km` kilometres around `center`.
// 1 km ≈ 0.009° latitude and ≈ 0.015° longitude (this far north).
function near(center: Point, km: number): Point {
  return {
    lat: center.lat + between(-0.009, 0.009) * km,
    lon: center.lon + between(-0.015, 0.015) * km,
  };
}

// home: location of the provider (farm, garden, house)
function makeOffer(provider: (typeof providers)[number], home: Point, index: number): OfferInput {
  const category = index === 0 ? provider.specialty : pickCategory();
  const template = pick(templates[category]!);
  const quantity = wholeBetween(template.min, template.max);

  // Price type: about 25 % free, 45 % negotiable, 30 % fixed
  const roll = random();
  const priceType: OfferInput['priceType'] = template.priceMax === 0 || roll < 0.25 ? 'free' : roll < 0.7 ? 'vb' : 'fixed';
  const euros = Math.round(between(template.priceMin, template.priceMax) * 10) / 10;

  // Location: usually picked up at home (about 80 %).
  // Sometimes elsewhere, e.g. at a market stall or field, up to about 2 km away.
  const location = random() < 0.8 ? home : near(home, 2);

  return {
    title: template.title,
    description: pick(['', '', 'Frisch geerntet.', 'Bitte eigene Tüte oder Kiste mitbringen.', 'Kleine Mengen gern auch zum Probieren.']),
    category,
    quantity,
    unit: template.unit,
    priceType,
    priceCents: priceType === 'free' ? null : Math.round(euros * 100),
    pricePerUnit: priceType !== 'free',
    location,
    // Farm shops and beekeepers show their exact location, private people do not
    locationIsExactPublic: /Hof|Imkerei/.test(provider.name),
    placeName: provider.town,
    pickupInfo: pick(['', 'Sa 9–12 Uhr', 'Nach Absprache', 'Mo–Fr ab 17 Uhr', 'Am Gartentor, Kasse des Vertrauens']),
    durationDays: index === 0 ? 90 : pick([1, 3, 7, 7, 14, 30]),
    askBeforeExpiry: index !== 0 && random() < 0.7,
    // The first offer (the specialty) is permanent. Fruit only in season August–October,
    // so it is hidden in winter (shows how that looks on the dashboard).
    isPermanent: index === 0,
    seasonStart: index === 0 && category === 'obst' ? 8 : null,
    seasonEnd: index === 0 && category === 'obst' ? 10 : null,
  };
}

// ---------- Run ----------

await migrate();

// Delete old test accounts (offers and sessions go with them via ON DELETE CASCADE)
const removed = await sql`DELETE FROM users WHERE email LIKE '%@test.invalid'`;
if (removed.count > 0) console.log(`${removed.count} old test accounts deleted.`);

const passwordHash = await hashPassword(PASSWORD);

const bios = [
  'Wir bewirtschaften einen großen Garten am Ortsrand und geben ab, was wir selbst nicht schaffen.',
  'Kleiner Nebenerwerb mit alten Obstsorten. Alles unbehandelt.',
  'Hobbygärtner mit zu viel Ernte. Meldet euch gern!',
  'Familienbetrieb, Direktvermarktung ab Hof.',
];
const availabilities = ['Sa 9–12 Uhr', 'Mo–Fr ab 17 Uhr, Sa vormittags', 'Nach Absprache', 'Hofladen: Do–Sa 10–18 Uhr'];
let offerCount = 0;
// Remember who has which offers, for the sample messages below
const created: { userId: number; offerId: number; title: string }[] = [];

for (const provider of providers) {
  const [user] = await sql<{ id: number }[]>`
    INSERT INTO users (username, display_name, email, password_hash)
    VALUES (${provider.username}, ${provider.name}, ${provider.username + '@test.invalid'}, ${passwordHash})
    RETURNING id
  `;

  // Location: somewhere up to 2 km around the village centre (farms and gardens are rarely right in the centre)
  const home = near(provider, 2);

  // Profile: description, times and location
  await updateProfile(user!.id, {
    displayName: provider.name,
    bio: pick(bios),
    availability: pick(availabilities),
    placeName: provider.town,
    location: home,
    locationIsExactPublic: /Hof|Imkerei/.test(provider.name),
  });

  const count = wholeBetween(1, 7);
  for (let i = 0; i < count; i++) {
    const offer = makeOffer(provider, home, i);
    const offerId = await createOffer(user!.id, offer);
    created.push({ userId: user!.id, offerId, title: offer.title });
    offerCount++;
  }
  // Sample images for the gallery ("beispiel:" = bundled file, not an upload)
  for (const image of provider.gallery) await addGalleryImage(user!.id, `beispiel:${image}`);

  console.log(`${provider.name} (${provider.town}): ${count} ${count === 1 ? 'offer' : 'offers'}`);
}

// Sample conversation: the second test account asks the first, the first replies.
// Logging in as gartenhof_lindner shows a message right away.
const first = created[0]!;
const second = created.find((o) => o.userId !== first.userId)!;
const conversationId = await startOrContinue({
  offerId: first.offerId,
  offerTitle: first.title,
  providerId: first.userId,
  requesterId: second.userId,
  body: 'Hallo, ist das noch zu haben? Ich könnte Samstag vorbeikommen.',
});
await reply(conversationId, first.userId, 'Ja, gern! Samstag ab 9 Uhr passt.');
await reply(conversationId, second.userId, 'Super, bis dann.');

// Sample general message from the provider page (no offer)
const third = created.find((o) => o.userId !== first.userId && o.userId !== second.userId)!;
await startOrContinueGeneral({
  providerId: first.userId,
  requesterId: third.userId,
  body: 'Hallo! Habt ihr im Herbst auch Kürbisse? Wir würden gern eine größere Menge abnehmen.',
});

// A normal account without offers (someone who only wants to buy),
// with conversations in both directions. Log in: kundin@test.invalid
const [kundin] = await sql<{ id: number }[]>`
  INSERT INTO users (username, display_name, email, password_hash)
  VALUES ('kerstin', 'Kerstin', 'kundin@test.invalid', ${passwordHash})
  RETURNING id
`;
await updateProfile(kundin!.id, {
  displayName: 'Kerstin',
  bio: '',
  availability: '',
  placeName: 'Neubrandenburg',
  location: { lat: 53.56, lon: 13.25 },
  locationIsExactPublic: false,
});

// Conversation 1: Kerstin asks Peenehof, they reply, she replies back.
// Peenehof's last reply is still unread.
const peenehofOffer = (await sql<{ id: number; user_id: number; title: string }[]>`
  SELECT offers.id, offers.user_id, offers.title FROM offers JOIN users ON users.id = offers.user_id
  WHERE users.username = 'peenehof' ORDER BY offers.id LIMIT 1
`)[0]!;
const talk = await startOrContinue({
  offerId: peenehofOffer.id,
  offerTitle: peenehofOffer.title,
  providerId: peenehofOffer.user_id,
  requesterId: kundin!.id,
  body: 'Guten Tag, ist das noch zu haben? Ich würde gern am Freitag vorbeikommen.',
});
await reply(talk, peenehofOffer.user_id, 'Hallo Kerstin, ja, gern! Freitag ab 15 Uhr sind wir auf dem Hof.');
await reply(talk, kundin!.id, 'Prima, dann komme ich gegen 16 Uhr. Kann ich mit Bargeld zahlen?');
await sql`UPDATE messages SET read_at = now() WHERE conversation_id = ${talk}`;
await reply(talk, peenehofOffer.user_id, 'Bargeld passt. Klingeln Sie einfach am Hoftor.');

// Conversation 2: Kerstin writes to Röbeler Imkerei via their provider page, they reply

const imkerei = (await sql<{ id: number }[]>`SELECT id FROM users WHERE username = 'roebeler_imkerei'`)[0]!;
const general = await startOrContinueGeneral({
  providerId: imkerei.id,
  requesterId: kundin!.id,
  body: 'Hallo, verkaufen Sie auch Wabenhonig? Ich hätte Interesse an zwei Gläsern.',
});
await sql`UPDATE messages SET read_at = now() WHERE conversation_id = ${general}`;
await reply(general, imkerei.id, 'Ja, ab nächster Woche wieder. Ich lege Ihnen zwei Gläser zurück.');

// Following: gartenhof_lindner follows three other providers
await sql`
  INSERT INTO follows (follower_id, followee_id)
  SELECT follower.id, followee.id FROM users follower, users followee
  WHERE follower.username = 'gartenhof_lindner'
    AND followee.username IN ('peenehof', 'roebeler_imkerei', 'anke_penzlin')
`;
// Kerstin follows two providers
await sql`
  INSERT INTO follows (follower_id, followee_id)
  SELECT ${kundin!.id}, id FROM users WHERE username IN ('peenehof', 'roebeler_imkerei')
`;

// ---------- Groups ----------

// "Gartenfreunde Seenplatte", founded by gartenhof_lindner: Kerstin and Peenehof
// are members, Anke Penzlin is invited. One offer is only for the group,
// and there are two requests.
const [garden] = await sql<{ id: number }[]>`
  INSERT INTO groups (name, description, owner_id, image_path)
  SELECT 'Gartenfreunde Seenplatte', 'Wir tauschen Überschüsse aus unseren Gärten.', id, 'beispiel:gemuesebeet.svg'
  FROM users WHERE username = 'gartenhof_lindner'
  RETURNING id
`;
await sql`
  INSERT INTO group_members (group_id, user_id, accepted)
  SELECT ${garden!.id}, id, username <> 'anke_penzlin' FROM users
  WHERE username IN ('gartenhof_lindner', 'peenehof', 'anke_penzlin') OR id = ${kundin!.id}
`;
await sql`
  UPDATE offers SET group_id = ${garden!.id}
  WHERE id = (SELECT min(offers.id) FROM offers JOIN users ON users.id = offers.user_id WHERE users.username = 'gartenhof_lindner')
`;
await sql`
  INSERT INTO group_posts (group_id, user_id, body, created_at)
  SELECT ${garden!.id}::int, id, 'Suche Erdbeerpflanzen zum Tauschen, wer hat Ableger?', now() - interval '2 days' FROM users WHERE username = 'peenehof'
  UNION ALL
  SELECT ${garden!.id}::int, ${kundin!.id}::int, 'Hat jemand Rhabarber übrig? Ich backe am Wochenende.', now()
`;

// A second group with an open invitation for Kerstin (shown on her dashboard)
const [bees] = await sql<{ id: number }[]>`
  INSERT INTO groups (name, owner_id) SELECT 'Imkerrunde Röbel', id FROM users WHERE username = 'roebeler_imkerei' RETURNING id
`;
await sql`
  INSERT INTO group_members (group_id, user_id, accepted)
  SELECT ${bees!.id}::int, id, true FROM users WHERE username = 'roebeler_imkerei'
  UNION ALL SELECT ${bees!.id}::int, ${kundin!.id}::int, false
`;

// ---------- Admin, house rules, news, report, application ----------

// Admin account for trying the instance settings. Log in: admin@test.invalid
const [admin] = await sql<{ id: number }[]>`
  INSERT INTO users (username, display_name, email, password_hash, is_admin)
  VALUES ('instanzleitung', 'Instanzleitung', 'admin@test.invalid', ${passwordHash}, true)
  RETURNING id
`;
await updateProfile(admin!.id, {
  displayName: 'Instanzleitung',
  bio: 'Testkonto der Instanzleitung.',
  availability: '',
  placeName: 'Waren (Müritz)',
  location: { lat: 53.516, lon: 12.683 },
  locationIsExactPublic: false,
});

// Sample settings, only if nothing is set yet
await sql`
  UPDATE instance_settings SET
    blocked_terms = ${['Rohmilch', 'Hackfleisch', 'Wildpilze'].join('\n')},
    imprint = ${'BEISPIEL – bitte im Adminpanel durch die echten Angaben ersetzen.\nName der Instanzleitung\nStraße und Hausnummer\nPLZ Ort\nE-Mail-Adresse'}
  WHERE id = 1 AND imprint = ''
`;

await sql`DELETE FROM news WHERE author_id IS NULL`;
await sql`
  INSERT INTO news (author_id, title, body) VALUES
  (${admin!.id}, 'Willkommen auf der Testinstanz', ${[
    'Hier bieten Höfe und Gärten aus der Seenplatte ihre Überschüsse an.',
    '',
    '![Obstwiese im Herbst](/static/beispiele/obstwiese.svg)',
    '',
    '## So funktioniert es',
    '',
    '- Auf der **Karte** sehen, was es gerade wo gibt',
    '- Über „Anfragen“ direkt mit den Anbietenden schreiben',
    '- Abholen und bezahlen machen beide unter sich aus',
    '',
    'Bitte lest vorher die [Hausregeln](/ueber#hausregeln).',
  ].join('\n')}),
  (${admin!.id}, 'Treffen zum Saisonstart', ${[
    'Wir treffen uns im Frühjahr zum Pflanzentausch. Bringt Jungpflanzen und Saatgut mit!',
    '',
    '![Gemüsebeet](/static/beispiele/gemuesebeet.svg)',
    '',
    'Ort und Datum folgen hier.',
    '',
    '## Was wir schon wissen',
    '',
    '| Was | Wer bringt es mit | Menge |',
    '|-----|-------------------|------:|',
    '| Tomatenpflanzen | Familie Krause | 20 |',
    '| Kürbissaatgut | ~~noch offen~~ Hof Peene | 5 Tüten |',
    '',
    '- [x] Raum angefragt',
    '- [ ] Termin festlegen',
    '',
    '> Tauschen statt kaufen: Jede Pflanze findet ein Beet.',
  ].join('\n')})
`;

// An open report by Kerstin about an offer, so moderation has something to show
await sql`
  INSERT INTO reports (reporter_id, offer_id, reason)
  VALUES (${kundin!.id}, ${third.offerId}, 'Das Foto passt nicht zum Angebot, bitte einmal prüfen.')
`;

// Badges: the instance list and a few examples on providers and offers.
// The logos in public/beispiele/siegel are third-party marks, for test data only (see HINWEIS.md there).
await sql`
  INSERT INTO badges (name, description, image_path, filter_group, url, needs_check) VALUES
    ('Bioland', 'Verbandslabel für öko-zertifizierte Betriebe', 'beispiel:siegel/bioland.svg', 'Bio', 'https://www.bioland.de', true),
    ('Natur im Garten', 'geprüftes Zertifikat für naturnahe Privatgärten', 'beispiel:siegel/natur-im-garten.png', 'Naturnaher Garten', 'https://www.naturimgarten.at', true),
    ('Öko-zertifiziert', 'Betrieb mit Bio-Zertifikat nach EU-Öko-Verordnung', NULL, 'Bio', '', true),
    ('Ohne Spritzmittel', 'keine chemischen Pflanzenschutzmittel', NULL, '', '', false),
    ('Versand möglich', 'Lieferung oder Versand nach Absprache', NULL, '', '', false)
  ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description, image_path = EXCLUDED.image_path,
    filter_group = EXCLUDED.filter_group, url = EXCLUDED.url, needs_check = EXCLUDED.needs_check
`;
// Older test data had "Naturnaher Garten", now called "Natur im Garten"
await sql`DELETE FROM badges WHERE name = 'Naturnaher Garten'`;

async function giveBadges(username: string, names: string[]) {
  await sql`
    INSERT INTO user_badges (user_id, badge_id)
    SELECT users.id, badges.id FROM users, badges
    WHERE users.username = ${username} AND badges.name IN ${sql(names)}
    ON CONFLICT DO NOTHING
  `;
}
await giveBadges('peenehof', ['Öko-zertifiziert']);
await giveBadges('anke_penzlin', ['Natur im Garten']);
await giveBadges('inselgarten', ['Natur im Garten']);
await giveBadges('gartenhof_lindner', ['Ohne Spritzmittel']);
await giveBadges('familie_krause', ['Ohne Spritzmittel']);

// Professional farms with larger vegetable offers, farm shop and website
const professionals = [
  {
    username: 'hohenwankel',
    name: 'Gartenbaubetrieb Hohenwankel',
    town: 'Hohenwankel',
    home: { lat: 53.452, lon: 13.392 },
    website: 'https://www.gartenbau-hohenwankel.invalid',
    bio: 'Wir bewirtschaften 20 Hektar Freilandgemüse nach Bioland-Richtlinien. Eigener Hofladen; Versand und Lieferung in der Region nach Absprache.',
    availability: 'Hofladen: Di–Fr 9–18 Uhr, Sa 8–13 Uhr',
    badges: ['Bioland', 'Öko-zertifiziert', 'Versand möglich'],
    offers: 8,
  },
  {
    username: 'gemuesehof_kummerow',
    name: 'Gemüsehof am Kummerower See',
    town: 'Kummerow',
    home: { lat: 53.763, lon: 12.858 },
    website: 'https://www.gemuesehof-kummerow.invalid',
    bio: 'Gemüsebau auf 6 Hektar, Gewächshäuser für Tomaten und Gurken. Wochenmarkt in Demmin und Malchin.',
    availability: 'Hofverkauf Fr 14–18 Uhr, Sa 9–12 Uhr',
    badges: ['Öko-zertifiziert'],
    offers: 6,
  },
];

for (const pro of professionals) {
  const [user] = await sql<{ id: number }[]>`
    INSERT INTO users (username, display_name, email, password_hash, account_type)
    VALUES (${pro.username}, ${pro.name}, ${pro.username + '@test.invalid'}, ${passwordHash}, 'gewerblich')
    RETURNING id
  `;
  await updateProfile(user!.id, {
    displayName: pro.name,
    bio: pro.bio,
    availability: pro.availability,
    placeName: pro.town,
    location: pro.home,
    locationIsExactPublic: true, // farm shop: exact location public
    website: pro.website,
  });
  await giveBadges(pro.username, pro.badges);
  await addGalleryImage(user!.id, 'beispiel:gemuesebeet.svg');
  await addGalleryImage(user!.id, 'beispiel:hofladen.svg');

  // Larger quantities of vegetables, all picked up at the farm; the first one is permanent
  const vegetables = [...templates['gemuese']!].sort(() => random() - 0.5).slice(0, pro.offers);
  for (const [i, template] of vegetables.entries()) {
    const offer = makeOffer({ ...pro, specialty: 'gemuese', lat: pro.home.lat, lon: pro.home.lon, gallery: [] }, pro.home, i);
    offer.category = 'gemuese';
    offer.title = template.title;
    offer.unit = template.unit;
    offer.quantity = wholeBetween(template.max * 3, template.max * 10);
    offer.priceType = 'fixed';
    offer.priceCents = Math.round(between(template.priceMin, template.priceMax) * 100);
    offer.pricePerUnit = true;
    offer.location = pro.home;
    offer.locationIsExactPublic = true;
    offer.pickupInfo = pro.availability;
    offer.description = `Aus eigenem Anbau, ${pro.badges.includes('Bioland') ? 'Bioland-zertifiziert' : 'öko-zertifiziert'}. Größere Mengen auf Anfrage.`;
    await createOffer(user!.id, offer);
    offerCount++;
  }
  console.log(`${pro.name} (${pro.town}): ${vegetables.length} offers`);
}

// Peenehof is a commercial farm and also offers sausage
// (the category "Wurst und Fleisch" is only available to commercial accounts)
const [peenehof] = await sql<{ id: number; lat: number; lon: number }[]>`
  UPDATE users SET account_type = 'gewerblich' WHERE username = 'peenehof'
  RETURNING id, ST_Y(location_exact::geometry) AS lat, ST_X(location_exact::geometry) AS lon
`;
await createOffer(peenehof!.id, {
  title: 'Bratwurst und Leberwurst aus eigener Schlachtung',
  description: 'Von unseren Weiderindern und Schweinen, im Hofladen gekühlt. Bitte vorher Bescheid geben.',
  category: 'fleisch',
  quantity: 40,
  unit: 'Stück',
  priceType: 'fixed',
  priceCents: 250,
  pricePerUnit: true,
  location: { lat: peenehof!.lat, lon: peenehof!.lon },
  locationIsExactPublic: true,
  placeName: 'Demmin',
  pickupInfo: 'Hofladen Fr 14–18 Uhr, Sa 9–12 Uhr',
  durationDays: 14,
  askBeforeExpiry: true,
  isPermanent: false,
  seasonStart: null,
  seasonEnd: null,
});
offerCount++;

// An open application (account waiting for approval)
await sql`
  INSERT INTO users (username, display_name, email, password_hash, status, application_text)
  VALUES ('neuer_garten', 'Neuer Garten', 'antrag@test.invalid', ${passwordHash}, 'pending',
          'Ich habe einen großen Garten in Penzlin und viele Äpfel übrig.')
`;

// ---------- Moderation ----------

// Moderator account. Log in: moderation@test.invalid (same password), then "Moderation" in the menu
const [moderator] = await sql<{ id: number }[]>`
  INSERT INTO users (username, display_name, email, password_hash, is_moderator)
  VALUES ('mona', 'Mona (Moderation)', 'moderation@test.invalid', ${passwordHash}, true)
  RETURNING id
`;
await updateProfile(moderator!.id, {
  displayName: 'Mona (Moderation)',
  bio: 'Testkonto für die Moderation.',
  availability: '',
  placeName: 'Penzlin',
  location: { lat: 53.504, lon: 13.087 },
  locationIsExactPublic: false,
});

// Hohenwankel showed the Bioland certificate: verified
await sql`
  UPDATE user_badges SET verified = true
  WHERE user_id = (SELECT id FROM users WHERE username = 'hohenwankel')
    AND badge_id = (SELECT id FROM badges WHERE name = 'Bioland')
`;

// An unread warning, visible on Familie Krause's dashboard
await sql`
  INSERT INTO warnings (user_id, moderator_id, reason, message)
  SELECT id, ${moderator!.id}, 'inhalt', 'Das Foto bei „Minze für Tee“ zeigt keine Minze. Bitte tausche es aus.'
  FROM users WHERE username = 'familie_krause'
`;

// To make the list order (new, ending soon, rest) visible:
// about a quarter of the test offers stay "new", the rest are backdated as if
// listed 4 to 20 days ago.
await sql`
  UPDATE offers SET created_at = now() - make_interval(days => 4 + floor(random() * 17)::int)
  WHERE random() < 0.75
    AND user_id IN (SELECT id FROM users WHERE email LIKE '%@test.invalid')
`;

// Recognise products in the titles (as the offer form does), for the season bars
const allOffers = await sql<{ id: number; user_id: number; title: string }[]>`SELECT id, user_id, title FROM offers`;
for (const offer of allOffers) {
  const product = await matchProduct(offer.title);
  if (product) await setOfferProduct(offer.id, offer.user_id, product.id);
}

console.log(`\nDone: ${providers.length + professionals.length} test accounts, ${offerCount} offers, 1 account without offers (kundin@test.invalid), 4 sample conversations, 2 groups.`);
console.log(`Log in e.g. as ${providers[0]!.username}@test.invalid with the password "${PASSWORD}".`);
console.log('Instance settings: admin@test.invalid (same password), then "Admin" in the menu.');
console.log('Moderation: moderation@test.invalid (same password), then "Moderation" in the menu.');
console.log('Tip: set MAP_CENTER=53.5,12.95,9 in .env, then the map starts over the Seenplatte.');

await sql.end();
