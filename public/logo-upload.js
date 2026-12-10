// Instance logo (/admin): render all sizes in the browser and upload them.
//
// The browser can draw any image it can show (PNG, JPEG, WebP, SVG) onto a
// canvas and save that as PNG. So the server needs no image library: it gets
// finished PNG files (sizes see src/uploads.ts).

const form = document.getElementById('logo-form');
const fileInput = document.getElementById('logo-file');
const status = document.getElementById('logo-status');

// Draws the image into a canvas and returns it as PNG.
// height only: keep the proportions (header logo).
// side: square, the image fits inside and is centred; background colour or transparent.
function render(image, { height, side, background }) {
  const canvas = document.createElement('canvas');
  const ratio = image.width / image.height;
  if (height) {
    canvas.height = height;
    canvas.width = Math.min(Math.round(height * ratio), height * 5);
  } else {
    canvas.width = canvas.height = side;
  }
  const context = canvas.getContext('2d');
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  // Largest size that fits, centred (with a small margin on the squares)
  const room = height ? 1 : 0.9;
  const scale = Math.min((canvas.width * room) / image.width, (canvas.height * room) / image.height);
  const width = image.width * scale;
  const drawnHeight = image.height * scale;
  context.drawImage(image, (canvas.width - width) / 2, (canvas.height - drawnHeight) / 2, width, drawnHeight);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = URL.createObjectURL(file);
  });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = fileInput.files[0];
  if (!file) return;
  status.textContent = 'Wird verarbeitet …';

  let image;
  try {
    image = await loadImage(file);
  } catch {
    status.textContent = 'Diese Datei ist kein Bild, das der Browser lesen kann.';
    return;
  }

  const data = new FormData();
  data.append('kopf', await render(image, { height: 96 }), 'kopf.png');
  data.append('32', await render(image, { side: 32 }), '32.png');
  // Phones fill transparent parts of the home screen icon with black, so white
  data.append('180', await render(image, { side: 180, background: '#ffffff' }), '180.png');
  data.append('192', await render(image, { side: 192, background: '#ffffff' }), '192.png');
  data.append('512', await render(image, { side: 512, background: '#ffffff' }), '512.png');

  const response = await fetch('/admin/logo', { method: 'POST', body: data });
  if (!response.ok) {
    status.textContent = (await response.json()).error;
    return;
  }
  // Show the new logo everywhere on the page
  location.reload();
});
