// The in-page question box.
import { h } from '../dom.js';

// (the browser's own confirm and prompt boxes stop the page, so they are never used)
export function ask(text, { input = null, ok = 'OK', noCancel = false } = {}) {
  return new Promise((resolve) => {
    const inp = input !== null ? h('input', { type: 'text', value: input, class: 'dlginput' }) : null;
    const close = (v) => { back.remove(); resolve(v); };
    const okBtn = h('button', { class: 'primary', onclick: () => close(inp ? inp.value : true) }, ok);
    const back = h('div', { class: 'dlgback', onclick: (event) => { if (event.target === back && !noCancel) close(inp ? null : false); } },
      h('div', { class: 'dlg' }, h('p', {}, text), inp,
        h('div', { class: 'dlgbtns' }, noCancel ? null : h('button', { onclick: () => close(inp ? null : false) }, 'Cancel'), okBtn)));
    back.addEventListener('keydown', (event) => { if (event.key === 'Enter') okBtn.click(); if (event.key === 'Escape' && !noCancel) close(inp ? null : false); });
    document.body.append(back);
    (inp || okBtn).focus(); if (inp) inp.select();
  });
}
