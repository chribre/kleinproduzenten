// Menüknopf auf dem Handy: klappt die Navigation in der Kopfzeile auf und zu.
// Auf großen Bildschirmen ist der Knopf ausgeblendet und die Navigation immer sichtbar.

const menuButton = document.querySelector('.menu-toggle');
const topbar = document.querySelector('.topbar');

menuButton.addEventListener('click', () => {
  const open = topbar.classList.toggle('open');
  menuButton.setAttribute('aria-expanded', String(open));
});

// Zurück-Pfeil auf dem Handy (nicht auf der Karte selbst).
// Kam man von einer Seite dieser Instanz, geht es dorthin zurück, wie mit der
// Zurück-Taste des Browsers. Sonst führt der Link einfach zur Karte.
const backLink = document.querySelector('.back-link');
if (backLink) {
  backLink.addEventListener('click', (event) => {
    if (document.referrer.startsWith(location.origin) && history.length > 1) {
      event.preventDefault();
      history.back();
    }
  });
}
