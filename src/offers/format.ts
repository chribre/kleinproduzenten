// Werte eines Angebots lesbar machen, z. B. "2,50 € pro kg" oder "noch 3 Tage".

import { MONTHS, PERMANENT_ASK_DAYS } from './validation.ts';
import { uploadUrl } from '../uploads.ts';
import type { Offer } from './repository.ts';
import { findCategory } from './categories.ts';
import { config } from '../config.ts';

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: config.timeZone });

export function formatPrice(offer: Offer): string {
  if (offer.price_type === 'free') return 'Zu verschenken';

  const perUnit = offer.price_per_unit && offer.unit ? ` pro ${offer.unit}` : '';
  const amount = offer.price_cents !== null ? euro.format(offer.price_cents / 100) + perUnit : '';

  if (offer.price_type === 'fixed') return amount;
  return amount ? `${amount} VB` : 'Preis VB';
}

export function formatQuantity(offer: Offer): string {
  if (offer.quantity === null) return '';
  return `${number.format(Number(offer.quantity))} ${offer.unit ?? ''}`.trim();
}

export function categoryLabel(key: string): string {
  return findCategory(key)?.label ?? key;
}

export function formatDate(value: Date): string {
  return date.format(value);
}

// "noch 3 Tage", "noch heute", "abgelaufen"
export function formatRemaining(offer: Offer, now: Date = new Date()): string {
  if (offer.status === 'taken') return 'vergeben';
  if (offer.is_permanent) {
    if (!offer.in_season) return `außerhalb der Saison (${seasonLabel(offer)})`;
    if (offer.ends_at.getTime() <= now.getTime()) return 'pausiert';
    return offer.season_start ? `Dauerangebot, Saison ${seasonLabel(offer)}` : 'Dauerangebot';
  }
  const ms = offer.ends_at.getTime() - now.getTime();
  if (ms <= 0) return 'abgelaufen';
  const hours = ms / (60 * 60 * 1000);
  if (hours < 12) return 'läuft heute ab';
  // Aufrunden: Ein Angebot mit 30 Tagen Laufzeit zeigt "noch 30 Tage", nicht 29
  const days = Math.ceil(hours / 24);
  if (days === 1) return 'noch 1 Tag';
  return `noch ${days} Tage`;
}

// Saison als Text, z. B. "Aug–Okt"
export function seasonLabel(offer: Offer): string {
  if (!offer.season_start || !offer.season_end) return 'ganzjährig';
  const short = (m: number) => MONTHS[m - 1]!.slice(0, 3);
  return `${short(offer.season_start)}–${short(offer.season_end)}`;
}

// Dauerangebot: Soll „Meine Seite“ fragen, ob es das noch gibt?
// Ja, wenn die letzte Bestätigung lange her ist (oder es schon pausiert ist) und gerade Saison ist.
export function needsStillThereQuestion(offer: Offer, now: Date = new Date()): boolean {
  if (!offer.is_permanent || offer.status === 'taken' || !offer.in_season) return false;
  return offer.ends_at.getTime() - now.getTime() < PERMANENT_ASK_DAYS * 24 * 60 * 60 * 1000;
}

// Für "Meine Angebote": Soll gefragt werden, ob verlängert wird?
// Ja, wenn gewünscht und das Ende in weniger als 24 Stunden ist (oder schon vorbei).
export function needsExtensionPrompt(offer: Offer, now: Date = new Date()): boolean {
  if (offer.is_permanent || !offer.ask_before_expiry || offer.status === 'taken') return false;
  return offer.ends_at.getTime() - now.getTime() < 24 * 60 * 60 * 1000;
}

// Bild des Angebots oder, wenn es keins gibt, das Platzhalterbild.
// Der Platzhalter ist durchsichtig; die Seite legt die Kategoriefarbe darunter.
export function imageUrl(offer: Offer): string {
  return offer.image_path ? uploadUrl(offer.image_path) : '/static/placeholder.svg';
}

export function categoryColor(key: string): string {
  return findCategory(key)?.color ?? '#607d8b';
}

// Adresse der Angebotsseite: /benutzername/nummer (z. B. /gartenhof/11)
export function offerUrl(offer: { username: string; id: number }): string {
  return `/${offer.username}/${offer.id}`;
}
