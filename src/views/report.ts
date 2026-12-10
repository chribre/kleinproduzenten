// Small collapsed "Melden" (report) form below offers and provider pages.
// The report goes to the moderation page (/moderation#meldungen).

import { html } from 'hono/html';

// target: what is reported, e.g. { name: 'offer_id', value: '12' } or { name: 'username', value: 'peenehof' }
export function reportForm(target: { name: 'offer_id' | 'username'; value: string }, what: string) {
  return html`
  <details class="report">
    <summary><img src="/static/symbole/flagge.svg" alt="" class="flag">${what} melden</summary>
    <form method="post" action="/melden">
      <input type="hidden" name="${target.name}" value="${target.value}">
      <label>Was stimmt nicht? Die Meldung sieht nur die Moderation.
        <textarea name="reason" rows="3" required maxlength="1000"></textarea>
      </label>
      <button type="submit">Meldung senden</button>
    </form>
  </details>`;
}
