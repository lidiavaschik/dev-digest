import { describe, it, expect } from 'vitest';
import { describeCloneError, toRepoDto } from '../src/modules/repos/helpers.js';
import { CLONE_ACCESS_DENIED_MESSAGE, CLONE_FAILED_PREFIX } from '../src/modules/repos/constants.js';

/**
 * A failed clone job's raw git output → the message the UI shows on the repo
 * (and the conventions scan echoes). Real-world 403 from a fine-grained PAT
 * that does not include the repo.
 */
describe('describeCloneError', () => {
  it.each([
    [
      "Cloning into '/Users/x/clones/acme/widgets'...\nremote: Write access to repository not granted.\nfatal: unable to access 'https://github.com/acme/widgets/': The requested URL returned error: 403\n",
    ],
    ["Cloning into '/srv/clones/acme/w'...\nremote: Repository not found.\nfatal: repository 'https://github.com/acme/w.git/' not found"],
    ['fatal: Authentication failed for https://github.com/acme/widgets.git/'],
    ["fatal: could not read Username for 'https://github.com': terminal prompts disabled"],
  ])('access problems get the actionable token hint: %#', (raw) => {
    expect(describeCloneError(raw)).toBe(CLONE_ACCESS_DENIED_MESSAGE);
  });

  it('other failures keep the fatal line, without server paths or URL credentials', () => {
    const msg = describeCloneError(
      "Cloning into '/Users/x/clones/acme/w'...\nfatal: destination path '/Users/x/clones/acme/w' already exists and is not an empty directory.",
    );
    expect(msg).toBe(`${CLONE_FAILED_PREFIX}fatal: destination path '…' already exists and is not an empty directory.`);
    expect(describeCloneError('fatal: unable to connect to https://user:tok@example.com/x')).not.toContain('tok');
  });

  it('an empty error still yields a message', () => {
    expect(describeCloneError(null)).toBe(`${CLONE_FAILED_PREFIX}unknown error`);
  });
});

describe('toRepoDto', () => {
  const row = {
    id: 'r1',
    workspaceId: 'w1',
    owner: 'acme',
    name: 'widgets',
    fullName: 'acme/widgets',
    defaultBranch: 'main',
    clonePath: null,
    lastPolledAt: null,
    createdBy: null,
    createdAt: new Date(),
  };
  it('carries the clone error (null by default)', () => {
    expect(toRepoDto(row).clone_error).toBeNull();
    expect(toRepoDto(row, 'boom').clone_error).toBe('boom');
  });
});
