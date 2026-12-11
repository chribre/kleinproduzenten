// Registration: suggest the federated address from the display name
// ("Gut Maximilien" -> gut_maximilien). If it is taken, the server answers
// with a free one (gut_maximilien2). Once someone edits the field, it stays theirs.

const nameField = document.querySelector('[name=display_name]');
const handleField = document.querySelector('[name=username]');
const takenHint = document.getElementById('handle-taken');
let edited = handleField.value !== '';
let suggestTimer;

// Same rules as the server: a-z, digits and _, umlauts written out
function toHandle(name) {
  return name.toLowerCase()
    .replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // é -> e
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    .slice(0, 30);
}

async function suggest() {
  const wanted = toHandle(nameField.value);
  if (wanted.length < 3) {
    handleField.value = wanted;
    takenHint.hidden = true;
    return;
  }
  const response = await fetch(`/registrieren/adresse?name=${encodeURIComponent(wanted)}`);
  if (!response.ok || edited) return;
  const { handle } = await response.json();
  handleField.value = handle;
  takenHint.hidden = handle === wanted;
}

nameField.addEventListener('input', () => {
  if (edited) return;
  clearTimeout(suggestTimer);
  suggestTimer = setTimeout(suggest, 300); // wait until typing pauses
});

handleField.addEventListener('input', () => {
  edited = handleField.value !== ''; // an emptied field gets suggestions again
  takenHint.hidden = true;
});
