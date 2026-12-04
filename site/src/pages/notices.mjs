// Pages that hold one message: the holding page for the online remote, and the 404.

import { layout } from '../layout.mjs';

function noticeBody(label, heading, paragraphs, buttons) {
  return `
<div class="wrap"><div class="notice-page">
  <div>
    <span class="label">${label}</span>
    <h2>${heading}</h2>
    ${paragraphs.map((text) => `<p>${text}</p>`).join('\n    ')}
    <div class="button-row">${buttons}</div>
  </div>
  <div class="drawing"><canvas data-room="cube" aria-hidden="true"></canvas></div>
</div></div>`;
}

export function remotePage(context) {
  const body = noticeBody(
    'Online remote',
    'Not available yet',
    [
      'The online remote will let you control an engine from another network. You will start a session on the engine, then join it here with a short code or by signing in. Each new device has to be approved on the engine PC before it can control anything.',
      "For now, use the network remote. Turn on network access in the engine's Settings and open the address it shows on a phone or tablet on the same network.",
    ],
    '<a class="button" href="/docs/shows/#remote">How the network remote works</a>',
  );
  return {
    url: '/remote/',
    html: layout(context, {
      url: '/remote/',
      tab: '/remote/',
      noIndex: true,
      title: 'Online remote · Engine³',
      description: 'The Engine³ online remote.',
      body,
    }),
  };
}

export function notFoundPage(context) {
  const body = noticeBody(
    '404',
    'Page not found',
    ['There is nothing at this address. It may have moved.'],
    '<a class="button primary" href="/">Home</a><a class="button" href="/docs/">Docs</a>',
  );
  return {
    url: '/404.html',
    html: layout(context, {
      url: '/404.html',
      noIndex: true,
      title: 'Page not found · Engine³',
      description: 'This page does not exist.',
      body,
    }),
  };
}
