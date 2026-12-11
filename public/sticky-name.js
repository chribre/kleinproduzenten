// Provider page: a small bar with picture and name sits right below the
// navigation. It stays in place and fades in while the lower half of the
// page header scrolls away; once the header is gone it is fully visible.

const head = document.querySelector('.profile-head');
const bar = document.querySelector('.profile-sticky');
const siteHeader = document.querySelector('.topbar');

if (head && bar && siteHeader) {
  function update() {
    bar.style.top = `${siteHeader.offsetHeight}px`;
    const box = head.getBoundingClientRect();
    // How much of the header is already hidden under the navigation (0 to 1)
    const hidden = (siteHeader.offsetHeight - box.top) / box.height;
    // Start fading in at half: the name (top half) is gone by then
    const opacity = (hidden - 0.5) * 2;
    bar.style.opacity = String(Math.min(1, Math.max(0, opacity)));
  }
  update();
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
}
