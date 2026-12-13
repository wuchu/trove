import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const fixturePath = path.join(repoRoot, 'packages/desktop/src/__silent-catch-fixture__.ts');

function linter(): ESLint {
  return new ESLint({
    overrideConfigFile: path.join(repoRoot, 'eslint.config.mjs'),
    cwd: repoRoot,
  });
}

const EMPTY_CATCH = [
  'export function parse(raw: string): number | null {',
  '  try {',
  '    return Number(JSON.parse(raw));',
  '  } catch {}',
  '}',
  '',
].join('\n');

const COMMENTED_CATCH = [
  'export function parse(raw: string): number | null {',
  '  try {',
  '    return Number(JSON.parse(raw));',
  '  } catch {',
  '    // Malformed payloads fall through to the null return; the caller',
  '    // surfaces the parse error.',
  '  }',
  '  return null;',
  '}',
  '',
].join('\n');

describe('silent-catch policy (no-empty)', () => {
  it('flags an empty catch block under the repo eslint config', async () => {
    const results = await linter().lintText(EMPTY_CATCH, { filePath: fixturePath });
    const ruleIds = results[0].messages.map((message) => message.ruleId);
    expect(ruleIds).toContain('no-empty');
  });

  it('passes a comment-only catch block under the repo eslint config', async () => {
    const results = await linter().lintText(COMMENTED_CATCH, { filePath: fixturePath });
    const errors = results[0].messages.filter((message) => message.severity === 2);
    expect(errors).toEqual([]);
  });
});
