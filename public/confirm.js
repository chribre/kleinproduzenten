// Asks before deleting or blocking: every form with data-confirm="Question?"
// is only sent after "OK". (A separate file, because the Content Security
// Policy allows no JavaScript inside the HTML.)
document.addEventListener('submit', (event) => {
  const question = event.target.dataset.confirm;
  if (question && !confirm(question)) event.preventDefault();
});
