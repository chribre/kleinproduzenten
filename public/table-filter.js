// Search field above a table: shows only rows containing the search text.
// Usage: <input type="search" data-filter="konten-tabelle"> filters <table id="konten-tabelle">.
// Case-insensitive.

for (const input of document.querySelectorAll('input[data-filter]')) {
  const table = document.getElementById(input.dataset.filter);
  if (!table) continue;
  input.addEventListener('input', () => {
    const search = input.value.trim().toLowerCase();
    for (const row of table.tBodies[0].rows) {
      row.hidden = search !== '' && !row.textContent.toLowerCase().includes(search);
    }
  });
}
