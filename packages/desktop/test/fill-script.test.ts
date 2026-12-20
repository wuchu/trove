import { describe, expect, it } from 'vitest';
import { buildFillScript, buildUsernameProbeScript } from '../src/credentials/fill-script';

describe('buildFillScript', () => {
  const script = buildFillScript({ username: 'alice', password: 's3cret' });

  it('embeds JSON-escaped values', () => {
    expect(script).toContain(JSON.stringify('alice'));
    expect(script).toContain(JSON.stringify('s3cret'));
    const tricky = buildFillScript({ username: 'a"b\\c', password: 'p\nw' });
    expect(tricky).toContain(JSON.stringify('a"b\\c'));
    expect(tricky).toContain(JSON.stringify('p\nw'));
  });

  it('uses native value setters and input/change events', () => {
    expect(script).toContain('Object.getOwnPropertyDescriptor');
    expect(script).toContain("new Event('input'");
    expect(script).toContain("new Event('change'");
  });

  it('derives the username input that precedes the password field', () => {
    expect(script).toContain('compareDocumentPosition(el) & 2');
  });

  it('never submits the form', () => {
    expect(script).not.toMatch(/\.submit\s*\(/);
    expect(script).not.toContain('requestSubmit');
  });

  it('targets the clicked point only when one is provided', () => {
    expect(buildFillScript({ username: 'a', password: 'b' })).toContain('var point = null;');
    expect(buildFillScript({ username: 'a', password: 'b' }, { x: 12.4, y: 98.7 })).toContain(
      'var point = { x: 12, y: 99 };'
    );
  });
});

describe('buildUsernameProbeScript', () => {
  it('returns the derived username value or null', () => {
    const script = buildUsernameProbeScript();
    expect(script).toContain('return username');
    expect(script).toContain('document.querySelectorAll');
    expect(script).not.toContain('dispatchEvent');
  });
});
