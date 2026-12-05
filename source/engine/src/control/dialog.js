// The in-page question box.
import { dom } from '../dom.js';

// (the browser's own confirm and prompt boxes stop the page, so they are never used)
export function ask(text, { input = null, ok = 'OK', noCancel = false } = {}) {
  return new Promise((resolve) => {
    const inp = input !== null ? dom('input', { type: 'text', value: input, class: 'dlginput' }) : null;
    const close = (v) => { back.remove(); resolve(v); };
    const okBtn = dom('button', { class: 'primary', onclick: () => close(inp ? inp.value : true) }, ok);
    const back = dom('div', { class: 'dlgback', onclick: (event) => { if (event.target === back && !noCancel) close(inp ? null : false); } },
      dom('div', { class: 'dlg' }, dom('p', {}, text), inp,
        dom('div', { class: 'dlgbtns' }, noCancel ? null : dom('button', { onclick: () => close(inp ? null : false) }, 'Cancel'), okBtn)));
    back.addEventListener('keydown', (event) => { if (event.key === 'Enter') okBtn.click(); if (event.key === 'Escape' && !noCancel) close(inp ? null : false); });
    document.body.append(back);
    (inp || okBtn).focus(); if (inp) inp.select();
  });
}
