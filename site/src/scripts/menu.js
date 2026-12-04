// The menu button that opens the links on small screens.

export function setUpMenu() {
  const button = document.querySelector('.menu');
  const links = document.querySelector('.tabs');
  if (!button || !links) return;
  button.addEventListener('click', () => {
    const open = links.classList.toggle('open');
    button.setAttribute('aria-expanded', String(open));
  });
}
