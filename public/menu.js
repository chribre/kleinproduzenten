// Menu button on phones: opens and closes the navigation in the header.
// On large screens the button is hidden and the navigation always visible.

const menuButton = document.querySelector('.menu-toggle');
const topbar = document.querySelector('.topbar');

menuButton.addEventListener('click', () => {
  const open = topbar.classList.toggle('open');
  menuButton.setAttribute('aria-expanded', String(open));
});

// Back arrow on phones (not on the map itself).
// Coming from a page of this instance, it goes back there like the browser's
// back button. Otherwise the link simply leads to the map.
const backLink = document.querySelector('.back-link');
if (backLink) {
  backLink.addEventListener('click', (event) => {
    if (document.referrer.startsWith(location.origin) && history.length > 1) {
      event.preventDefault();
      history.back();
    }
  });
}
