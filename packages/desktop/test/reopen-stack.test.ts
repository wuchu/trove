import { describe, expect, it } from 'vitest';
import { REOPEN_STACK_MAX, ReopenStack } from '../src/browser/reopen-stack';

describe('ReopenStack', () => {
  it('restores the most recently closed page first', () => {
    const stack = new ReopenStack();
    stack.push('https://a.test/');
    stack.push('https://b.test/');
    expect(stack.pop()).toBe('https://b.test/');
    expect(stack.pop()).toBe('https://a.test/');
    expect(stack.pop()).toBeNull();
  });

  it('drops tabs without a re-navigable url', () => {
    const stack = new ReopenStack();
    stack.push(null);
    stack.push(undefined);
    stack.push('');
    expect(stack.size).toBe(0);
  });

  it('caps the stack at the oldest entries', () => {
    const stack = new ReopenStack(3);
    for (let index = 0; index < REOPEN_STACK_MAX; index += 1) {
      stack.push(`https://host-${index}.test/`);
    }
    expect(stack.size).toBe(3);
    expect(stack.pop()).toBe(`https://host-${REOPEN_STACK_MAX - 1}.test/`);
    expect(stack.pop()).toBe(`https://host-${REOPEN_STACK_MAX - 2}.test/`);
  });

  it('clears without losing the ability to record again', () => {
    const stack = new ReopenStack();
    stack.push('https://a.test/');
    stack.clear();
    expect(stack.size).toBe(0);
    expect(stack.pop()).toBeNull();
    stack.push('https://c.test/');
    expect(stack.pop()).toBe('https://c.test/');
  });
});
