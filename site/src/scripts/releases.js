// The latest release, straight from GitHub's public release list, so the download details are right even between
// rebuilds of the site. If GitHub can't be reached, the page keeps the details it was built with.

const WINDOWS_ZIP = /Windows\.zip$/;

const megabytes = (bytes) => (bytes / 1e6).toFixed(0) + ' MB';
const shortDate = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const versionOf = (release) => release.tag_name.replace(/^v/, '');
const windowsZip = (release) => release.assets.find((asset) => WINDOWS_ZIP.test(asset.name));

function setAll(selector, update) {
  for (const element of document.querySelectorAll(selector)) update(element);
}

function cell(content, className) {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.append(content);
  return td;
}

function olderReleaseRow(release) {
  const zip = windowsZip(release);
  const link = document.createElement('a');
  link.href = zip.browser_download_url;
  link.textContent = zip.name;
  const row = document.createElement('tr');
  row.append(cell(versionOf(release), 'mono'), cell(shortDate(release.published_at)), cell(megabytes(zip.size), 'mono'), cell(link));
  return row;
}

function showReleases(list) {
  const releases = list.filter((release) => !release.draft && !release.prerelease && windowsZip(release));
  if (!releases.length) return;
  const [latest, ...older] = releases;
  const zip = windowsZip(latest);
  setAll('[data-dl]', (link) => (link.href = zip.browser_download_url));
  setAll('[data-ver]', (element) => (element.textContent = versionOf(latest)));
  setAll('[data-size]', (element) => (element.textContent = megabytes(zip.size)));
  setAll('[data-date]', (element) => (element.textContent = shortDate(latest.published_at)));
  setAll('[data-file]', (element) => (element.textContent = zip.name));
  const table = document.querySelector('[data-older]');
  if (table) table.replaceChildren(...older.slice(0, 9).map(olderReleaseRow));
}

export function showLatestRelease() {
  const repo = document.documentElement.dataset.repo;
  if (!repo || !document.querySelector('[data-dl]')) return;
  fetch(`https://api.github.com/repos/${repo}/releases?per_page=12`, { headers: { Accept: 'application/vnd.github+json' } })
    .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
    .then(showReleases)
    .catch(() => {
      // keep the details the page was built with
    });
}
