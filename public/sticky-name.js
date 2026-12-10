// Provider page: once the header with picture and name has scrolled away,
// a small bar with both stays right below the navigation.

const head = document.querySelector('.profile-head');
const bar = document.querySelector('.profile-sticky');
const topbar = document.querySelector('.topbar');

if (head && bar && topbar) {
  // The navigation is sticky too; the bar sits just below it
  const placeBar = () => { bar.style.top = `${topbar.offsetHeight}px`; };
  placeBar();
  window.addEventListener('resize', placeBar);

  // Show the bar while the header is hidden under the navigation
  new IntersectionObserver(([entry]) => bar.classList.toggle('visible', !entry.isIntersecting), {
    rootMargin: `-${topbar.offsetHeight}px 0px 0px 0px`,
  }).observe(head);
}
