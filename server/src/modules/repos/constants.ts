/**
 * F1 — repos module constants (extracted from routes.ts; no behaviour change).
 */

/** JobRunner kind for the asynchronous `git clone` job. */
export const CLONE_JOB_KIND = 'clone';

/** Clone depth — shallow clone (latest commit only) keeps imports fast. */
export const CLONE_DEPTH = 1;

/** Secret name (via the Secrets adapter) holding the GitHub PAT for private clones. */
export const GITHUB_TOKEN_SECRET = 'GITHUB_TOKEN';

/** The only host a repo may be imported from (S1, security hardening). */
export const GITHUB_HOST = 'github.com';

/**
 * GitHub login rules: alphanumerics and single hyphens, no leading hyphen,
 * max 39 chars. Deliberately rejects `.`/`..` — the owner becomes a directory
 * under `cloneDir`, so a dot-segment here is a path traversal.
 */
export const GITHUB_OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/** GitHub repository name rules: `[A-Za-z0-9._-]`, max 100 chars. `.`/`..` are rejected separately. */
export const GITHUB_REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

/** Strict scp-like SSH form: `git@github.com:owner/repo(.git)`. */
export const GITHUB_SSH_RE = /^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?\/?$/;

/**
 * What git prints when GitHub refuses the token. GitHub answers an HTTPS clone
 * the token cannot read with 403 "Write access to repository not granted" (for
 * a fine-grained PAT that lacks the repo) or 404 "Repository not found" — the
 * word "Write" is misleading: a clone only needs read access.
 */
export const CLONE_ACCESS_DENIED_RE =
  /Write access to repository not granted|Repository not found|Authentication failed|could not read Username|terminal prompts disabled|returned error: (?:401|403|404)\b/i;

export const CLONE_ACCESS_DENIED_MESSAGE =
  'GitHub refused access to this repository. Make sure the GitHub token in Settings can read it — for a fine-grained token, add the repo under "Repository access" with Contents: Read-only — then press Refresh.';

export const CLONE_FAILED_PREFIX = 'Clone failed: ';

/** Cap on the git detail echoed to the UI. */
export const MAX_CLONE_ERROR_CHARS = 300;
