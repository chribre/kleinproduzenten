// Shows how many characters are typed, e.g. "42/160", next to fields with
// data-counter="id-of-the-display".
for (const field of document.querySelectorAll('[data-counter]')) {
  const display = document.getElementById(field.dataset.counter);
  const update = () => (display.textContent = `${field.value.length}/${field.maxLength}`);
  field.addEventListener('input', update);
  update();
}
