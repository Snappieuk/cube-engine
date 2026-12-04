// Fills in the newest release from GitHub when the page loads, so the download button is right between rebuilds.
// If GitHub can't be reached the page keeps the details it was built with.

const WINDOWS_ZIP = /Windows\.zip$/;

const megabytes = (bytes) => `${(bytes / 1e6).toFixed(0)} MB`;
const shortDate = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const windowsZip = (release) => release.assets.find((asset) => WINDOWS_ZIP.test(asset.name));

export async function showLatestRelease() {
  const repo = document.documentElement.dataset.repo;
  if (!repo || !document.querySelector('[data-dl]')) return;
  let releases;
  try {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=12`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!response.ok) return;
    releases = (await response.json()).filter((release) => !release.draft && !release.prerelease && windowsZip(release));
  } catch {
    return;
  }
  if (!releases.length) return;

  const [latest, ...older] = releases;
  const zip = windowsZip(latest);
  for (const link of document.querySelectorAll('[data-dl]')) link.href = zip.browser_download_url;
  setText('[data-ver]', latest.tag_name.replace(/^v/, ''));
  setText('[data-size]', megabytes(zip.size));
  setText('[data-date]', shortDate(latest.published_at));
  setText('[data-file]', zip.name);

  const table = document.querySelector('[data-older]');
  if (table) table.replaceChildren(...older.slice(0, 9).map(olderReleaseRow));
}

function setText(selector, text) {
  for (const element of document.querySelectorAll(selector)) element.textContent = text;
}

function olderReleaseRow(release) {
  const zip = windowsZip(release);
  const row = document.createElement('tr');
  const link = document.createElement('a');
  link.href = zip.browser_download_url;
  link.textContent = zip.name;
  row.append(
    cell(release.tag_name.replace(/^v/, ''), 'mono'),
    cell(shortDate(release.published_at)),
    cell(megabytes(zip.size), 'mono'),
    cell(link),
  );
  return row;
}

function cell(content, className) {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.append(content);
  return td;
}
