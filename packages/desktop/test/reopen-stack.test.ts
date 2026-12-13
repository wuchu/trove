import { describe, expect, it } from 'vitest';
import { REOPEN_STACK_MAX, ReopenStack } from '../src/browser/reopen-stack';

const page = (url: string) => ({ kind: 'page' as const, url });

describe('ReopenStack', () => {
  it('restores the most recently closed tab first', () => {
    const stack = new ReopenStack();
    stack.push(page('https://a.test/'));
    stack.push({ kind: 'internal', url: 'trove://library/' });
    expect(stack.pop()).toEqual({ kind: 'internal', url: 'trove://library/' });
    expect(stack.pop()).toEqual(page('https://a.test/'));
    expect(stack.pop()).toBeNull();
  });

  it('drops tabs without a re-navigable target', () => {
    const stack = new ReopenStack();
    stack.push(null);
    stack.push(undefined);
    stack.push({ kind: 'page', url: '' });
    expect(stack.size).toBe(0);
  });

  it('caps the stack at the oldest entries', () => {
    const stack = new ReopenStack(3);
    for (let index = 0; index < REOPEN_STACK_MAX; index += 1) {
      stack.push(page(`https://host-${index}.test/`));
    }
    expect(stack.size).toBe(3);
    expect(stack.pop()).toEqual(page(`https://host-${REOPEN_STACK_MAX - 1}.test/`));
    expect(stack.pop()).toEqual(page(`https://host-${REOPEN_STACK_MAX - 2}.test/`));
  });

  it('clears without losing the ability to record again', () => {
    const stack = new ReopenStack();
    stack.push(page('https://a.test/'));
    stack.clear();
    expect(stack.size).toBe(0);
    expect(stack.pop()).toBeNull();
    stack.push(page('https://c.test/'));
    expect(stack.pop()).toEqual(page('https://c.test/'));
  });
});
