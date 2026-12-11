// Search field above a table: shows only rows containing the search text.
// Usage: <input type="search" data-filter="konten-tabelle"> filters <table id="konten-tabelle">.
// Case-insensitive. The search always covers all rows.
//
// Long tables: <table data-limit="10"> shows only the first 10 rows and a
// button below that shows all of them.

for (const input of document.querySelectorAll('input[data-filter]')) {
  const table = document.getElementById(input.dataset.filter);
  if (!table) continue;
  input.addEventListener('input', () => {
    const search = input.value.trim().toLowerCase();
    [...table.tBodies[0].rows].forEach((row, index) => {
      const shortened = table.dataset.limit && index >= Number(table.dataset.limit);
      row.hidden = search === '' ? Boolean(shortened) : !row.textContent.toLowerCase().includes(search);
    });
  });
}

for (const table of document.querySelectorAll('table[data-limit]')) {
  const rows = [...table.tBodies[0].rows];
  const limit = Number(table.dataset.limit);
  if (rows.length <= limit) continue;
  rows.slice(limit).forEach((row) => (row.hidden = true));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'link';
  button.textContent = `Alle ${rows.length} anzeigen`;
  button.addEventListener('click', () => {
    delete table.dataset.limit;
    rows.forEach((row) => (row.hidden = false));
    button.remove();
  });
  table.after(button);
}
