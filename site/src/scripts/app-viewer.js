// The screenshot viewer: tabs like the app's own, each showing one screenshot and its caption.

export function setUpAppViewer() {
  const viewer = document.querySelector('[data-app-viewer]');
  if (!viewer) return;
  const tabs = [...viewer.querySelectorAll('[role="tab"]')];
  const panels = [...viewer.querySelectorAll('[role="tabpanel"]')];

  function select(index, moveFocus) {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
    });
    if (moveFocus) tabs[index].focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(index, false));
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (step) select((index + step + tabs.length) % tabs.length, true);
    });
  });
  select(0, false);
}
