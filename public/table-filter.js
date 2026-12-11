// Long lists in admin and moderation: pages of N entries and a search field.
//
//   <input type="search" data-filter="konten-tabelle">   (optional)
//   <table id="konten-tabelle" data-page="10">  or  <ul id="…" data-page="10">
//
// Entries are the rows of a table body, otherwise the direct children.
// The search covers all entries (case-insensitive); its matches are paged too.
// Without JavaScript everything stays visible.

for (const list of document.querySelectorAll('[data-page]')) {
  const size = Number(list.dataset.page);
  const entries = [...(list.tBodies ? list.tBodies[0].rows : list.children)];
  const input = document.querySelector(`input[data-filter="${list.id}"]`);
  let page = 0;

  const pager = document.createElement('p');
  pager.className = 'pager';
  const back = button('‹ Zurück', () => page--);
  const label = document.createElement('span');
  const next = button('Weiter ›', () => page++);
  pager.append(back, label, next);
  list.after(pager);

  function button(text, step) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'link';
    b.textContent = text;
    b.addEventListener('click', () => { step(); show(); });
    return b;
  }

  function show() {
    const search = input ? input.value.trim().toLowerCase() : '';
    const matches = entries.filter((e) => search === '' || e.textContent.toLowerCase().includes(search));
    const pages = Math.max(1, Math.ceil(matches.length / size));
    page = Math.min(Math.max(page, 0), pages - 1);
    for (const e of entries) e.hidden = true;
    for (const e of matches.slice(page * size, (page + 1) * size)) e.hidden = false;
    label.textContent = `Seite ${page + 1} von ${pages}`;
    back.disabled = page === 0;
    next.disabled = page === pages - 1;
    pager.hidden = pages === 1;
  }

  input?.addEventListener('input', () => { page = 0; show(); });
  show();
}
