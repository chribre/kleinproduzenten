// Light or dark colours (dark values: style.css, :root[data-theme="dark"]).
//
// Follows the system setting of the phone or computer. The button at the right
// edge of the header overrides it; the choice is kept in this browser only.
// Loaded in <head>, before the page is drawn, so it never flashes in the wrong colours.
{
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const currentTheme = () => localStorage.getItem('theme') ?? (systemDark.matches ? 'dark' : 'light');
  const applyTheme = () => {
    document.documentElement.dataset.theme = currentTheme();
  };
  applyTheme();
  systemDark.addEventListener('change', applyTheme);

  // The button shows the current mode (sun = light, moon = dark); its title names what a click switches to
  const updateButton = (button) => {
    const dark = currentTheme() === 'dark';
    button.querySelector('img').src = dark ? '/static/symbole/mond.svg' : '/static/symbole/sonne.svg';
    button.title = dark ? 'Helle Ansicht' : 'Dunkle Ansicht';
    button.setAttribute('aria-label', button.title);
    button.querySelector('span').textContent = button.title; // label in the phone menu
  };

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('.theme-toggle');
    updateButton(button);
    button.hidden = false;
    button.addEventListener('click', () => {
      localStorage.setItem('theme', currentTheme() === 'dark' ? 'light' : 'dark');
      // Maps choose their light or dark style only when they start
      if (document.querySelector('.maplibregl-map')) {
        location.reload();
        return;
      }
      applyTheme();
      updateButton(button);
    });
  });
}
