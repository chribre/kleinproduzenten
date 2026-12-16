// Human-readable offer values, e.g. "2,50 € pro kg" or "noch 3 Tage".

import { MONTHS, PERMANENT_ASK_DAYS } from './validation.ts';
import { uploadUrl } from '../uploads.ts';
import type { Offer } from './repository.ts';
import { findCategory } from './categories.ts';
import { offerIconUrl } from './product-icons.ts';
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

// "noch 3 Tage" (3 days left), "läuft heute ab" (ends today), "abgelaufen" (expired)
export function formatRemaining(offer: Offer, now: Date = new Date()): string {
  if (offer.status === 'taken') return 'vergeben';
  if (offer.is_permanent) {
    if (!offer.in_season) return `außerhalb der Saison (${seasonLabel(offer)})`;
    if (offer.ends_at.getTime() <= now.getTime()) return 'pausiert';
    return offer.season_start ? `Dauerangebot, Saison ${seasonLabel(offer)}` : 'Dauerangebot';
  }
  return formatRemainingUntil(offer.ends_at, now);
}

// Remaining time until an end date (also used for offers from other instances)
export function formatRemainingUntil(endsAt: Date, now: Date = new Date()): string {
  const ms = endsAt.getTime() - now.getTime();
  if (ms <= 0) return 'abgelaufen';
  const hours = ms / (60 * 60 * 1000);
  if (hours < 12) return 'läuft heute ab';
  // Round up: an offer running 30 days shows "noch 30 Tage", not 29
  const days = Math.ceil(hours / 24);
  if (days === 1) return 'noch 1 Tag';
  return `noch ${days} Tage`;
}

// Age of a post: "heute", "gestern", "vor 3 Tagen"
export function formatAge(createdAt: Date, now: Date = new Date()): string {
  const days = Math.floor((now.getTime() - createdAt.getTime()) / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'heute';
  if (days === 1) return 'gestern';
  return `vor ${days} Tagen`;
}

// Season as text, e.g. "Aug–Okt"
export function seasonLabel(offer: Offer): string {
  if (!offer.season_start || !offer.season_end) return 'ganzjährig';
  const short = (m: number) => MONTHS[m - 1]!.slice(0, 3);
  return `${short(offer.season_start)}–${short(offer.season_end)}`;
}

// Permanent offer: should the dashboard ask whether it is still available?
// Yes if the last confirmation is long ago (or it is already paused) and it is in season.
export function needsStillThereQuestion(offer: Offer, now: Date = new Date()): boolean {
  if (!offer.is_permanent || offer.status === 'taken' || !offer.in_season) return false;
  return offer.ends_at.getTime() - now.getTime() < PERMANENT_ASK_DAYS * 24 * 60 * 60 * 1000;
}

// Should the dashboard offer to extend this offer?
// Yes if the owner asked for it and the offer ends within 24 hours (or has ended).
export function needsExtensionPrompt(offer: Offer, now: Date = new Date()): boolean {
  if (offer.is_permanent || !offer.ask_before_expiry || offer.status === 'taken') return false;
  return offer.ends_at.getTime() - now.getTime() < 24 * 60 * 60 * 1000;
}

// Offer photo, or an OpenMoji symbol if there is none (class "placeholder").
// The symbol is transparent; the page puts the category colour behind it.
export function imageUrl(offer: Offer): string {
  return offer.image_path ? uploadUrl(offer.image_path) : offerIconUrl(offer.category, offer.product_name);
}

export function categoryColor(key: string): string {
  return findCategory(key)?.color ?? '#607d8b';
}

// URL of the offer page: /username/id (e.g. /gartenhof/11)
export function offerUrl(offer: { username: string; id: number }): string {
  return `/${offer.username}/${offer.id}`;
}
