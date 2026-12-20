import { describe, expect, it } from 'vitest';
import { executeCredentialFill, probeFormUsername } from '../src/credentials/fill';

function targetReturning(result: unknown, calls?: { code: string; gesture?: boolean }[]) {
  return {
    executeJavaScript: async (code: string, userGesture?: boolean) => {
      calls?.push({ code, gesture: userGesture });
      return result;
    },
  };
}

describe('executeCredentialFill', () => {
  it('reports success when the page script acknowledges the fill', async () => {
    const calls: { code: string; gesture?: boolean }[] = [];
    await expect(
      executeCredentialFill(targetReturning({ ok: true }, calls), {
        username: 'alice',
        password: 's3cret',
      })
    ).resolves.toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].gesture).toBe(false);
    expect(calls[0].code).toContain('"s3cret"');
  });

  it('reports failure when the page script cannot find a field', async () => {
    await expect(
      executeCredentialFill(targetReturning({ ok: false }), {
        username: 'alice',
        password: 's3cret',
      })
    ).resolves.toBe(false);
  });

  it('swallows execution errors', async () => {
    const target = {
      executeJavaScript: async () => {
        throw new Error('frame detached');
      },
    };
    await expect(
      executeCredentialFill(target, { username: 'alice', password: 's3cret' })
    ).resolves.toBe(false);
  });
});

describe('probeFormUsername', () => {
  it('returns a string result from the page', async () => {
    await expect(probeFormUsername(targetReturning('alice'))).resolves.toBe('alice');
  });

  it('returns null for non-string results and errors', async () => {
    await expect(probeFormUsername(targetReturning(null))).resolves.toBeNull();
    const broken = {
      executeJavaScript: async () => {
        throw new Error('frame detached');
      },
    };
    await expect(probeFormUsername(broken)).resolves.toBeNull();
  });
});
