// Suchfeld über einer Tabelle: zeigt nur die Zeilen, in denen der Suchtext vorkommt.
// Benutzung im HTML: <input type="search" data-filter="konten-tabelle"> filtert <table id="konten-tabelle">.
// Groß-/Kleinschreibung ist egal.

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
