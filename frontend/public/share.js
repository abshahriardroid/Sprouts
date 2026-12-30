// Copy buttons: <button data-copy="id"> copies the text of that box.
for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const box = document.getElementById(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(box.value);
      button.textContent = 'Copied';
    } catch {
      box.select(); // copying was refused: leave it selected to copy by hand
    }
  });
}
