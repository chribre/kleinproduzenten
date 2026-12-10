// URL of a file in public/ (scripts, CSS) with a version number.
//
// Browsers cache scripts and CSS to load pages faster, and would keep using
// the old file after an update. The number changes on every server start,
// so the browser fetches the new file automatically.

const version = Date.now().toString(36);

export function asset(path: string): string {
  return `/static/${path}?v=${version}`;
}
