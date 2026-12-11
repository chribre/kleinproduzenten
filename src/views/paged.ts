// Long lists in admin and moderation show PAGE_SIZE entries per page
// (public/table-filter.js). Put data-page="${PAGE_SIZE}" and an id on the list.

import { html } from 'hono/html';

export const PAGE_SIZE = 10;

// Search field above a list, only when the list has more than one page
export function searchField(listId: string, count: number, placeholder: string) {
  if (count <= PAGE_SIZE) return '';
  return html`<input type="search" class="table-search" data-filter="${listId}" placeholder="${placeholder}" aria-label="${placeholder}">`;
}
