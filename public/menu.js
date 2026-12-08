// Menüknopf auf dem Handy: klappt die Navigation in der Kopfzeile auf und zu.
// Auf großen Bildschirmen ist der Knopf ausgeblendet und die Navigation immer sichtbar.

const menuButton = document.querySelector('.menu-toggle');
const topbar = document.querySelector('.topbar');

menuButton.addEventListener('click', () => {
  const open = topbar.classList.toggle('open');
  menuButton.setAttribute('aria-expanded', String(open));
});
