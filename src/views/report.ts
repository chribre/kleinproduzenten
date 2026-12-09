// Kleines, eingeklapptes Formular „Melden“ unter Angeboten und Anbieterseiten.
// Die Meldung landet auf der Moderationsseite (/moderation#meldungen).

import { html } from 'hono/html';

// target: was gemeldet wird, z. B. { name: 'offer_id', value: '12' } oder { name: 'username', value: 'peenehof' }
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
