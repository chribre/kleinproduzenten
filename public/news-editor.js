// Bild in einen Neuigkeiten-Beitrag einfügen.
// Nach der Auswahl wird das Bild sofort hochgeladen (POST /admin/bilder).
// Der Server antwortet mit der Adresse, und hier wird
//   ![Bildbeschreibung](/uploads/….jpg)
// an der Stelle des Cursors in den Text eingefügt.

const fileInput = document.getElementById('news-image');
const textarea = document.getElementById('news-body');
const status = document.getElementById('news-image-status');

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  status.textContent = 'Lädt hoch …';

  const form = new FormData();
  form.append('image', file);
  const response = await fetch('/admin/bilder', { method: 'POST', body: form });
  const result = await response.json();
  fileInput.value = '';

  if (!response.ok) {
    status.textContent = result.error;
    return;
  }

  const snippet = `\n![Bildbeschreibung](${result.url})\n`;
  const at = textarea.selectionStart;
  textarea.value = textarea.value.slice(0, at) + snippet + textarea.value.slice(at);
  textarea.focus();
  status.textContent = 'Eingefügt. Ersetze „Bildbeschreibung“ durch einen kurzen Text zum Bild.';
});
