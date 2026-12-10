// Provider page on a phone: one offer is open as a tile, the others are flat rows.
// - A tap on a flat row opens it (and closes the open one) instead of following the link.
// - A tap on the name of the open tile closes it again.
// - "Mehr Details" (and the rest of the open tile) leads to the offer page as usual.
// On larger screens all tiles are normal links and nothing here applies.

const phone = window.matchMedia('(max-width: 760px)');

for (const tile of document.querySelectorAll('.compact-offers .offer-tile')) {
  tile.addEventListener('click', (event) => {
    if (!phone.matches) return;
    const isOpen = tile.classList.contains('open');
    const onName = event.target.closest('strong');
    if (isOpen && !onName) return; // follow the link to the offer page

    event.preventDefault();
    for (const other of document.querySelectorAll('.compact-offers .offer-tile.open')) other.classList.remove('open');
    if (!isOpen) tile.classList.add('open');
  });
}
