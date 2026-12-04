/**
 * The release this build is, from git at build time (see vite.config.ts).
 *
 * `git describe --long` gives "v1.2.0-22-g60f212d": the last release tag,
 * the number of changes made since it, and the commit that was built. Shown
 * as-is rather than rounded to "v1.2.0", which would claim a release that this
 * build has moved past.
 */
export interface Release {
  /** Last release tag, e.g. "v1.2.0"; empty when no tag was found. */
  version: string;
  /** Commits since that release (0 = exactly the tagged release). */
  changesSince: number;
  /** Short commit id that was built; empty when unknown. */
  commit: string;
  /** Commit date, YYYY-MM-DD; empty when unknown. */
  date: string;
}

export function parseRelease(describe: string, date: string): Release {
  const tagged = /^(v\d+\.\d+\.\d+)-(\d+)-g([0-9a-f]+)$/.exec(describe);
  if (tagged) return { version: tagged[1], changesSince: Number(tagged[2]), commit: tagged[3], date };
  // `--always` falls back to the bare commit id when no release tag is reachable.
  if (/^[0-9a-f]{4,}$/.test(describe)) return { version: '', changesSince: 0, commit: describe, date };
  return { version: '', changesSince: 0, commit: '', date };
}

/** One short line: "v1.2.0", "v1.2.0 + 22 changes (60f212d)", "build 60f212d" or "unknown version". */
export function releaseLabel(r: Release): string {
  if (r.version && r.changesSince === 0) return r.version;
  if (r.version) return `${r.version} + ${r.changesSince} change${r.changesSince === 1 ? '' : 's'} (${r.commit})`;
  if (r.commit) return `build ${r.commit}`;
  return 'unknown version';
}

export const RELEASE: Release = parseRelease(__APP_RELEASE__.describe, __APP_RELEASE__.date);
