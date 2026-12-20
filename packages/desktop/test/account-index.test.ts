import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AccountIndex } from '../src/credentials/account-index';

let dir = '';

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trove-index-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('AccountIndex', () => {
  it('records usernames newest-first and dedupes repeats', () => {
    const index = new AccountIndex(path.join(dir, 'index.json'));
    index.add('example.com', 'alice');
    index.add('example.com', 'bob');
    index.add('example.com', 'alice');
    expect(index.list('example.com')).toEqual(['alice', 'bob']);
  });

  it('keeps www variants in one bucket', () => {
    const index = new AccountIndex(path.join(dir, 'index.json'));
    index.add('www.example.com', 'alice');
    expect(index.list('example.com')).toEqual(['alice']);
  });

  it('caps the per-host list', () => {
    const index = new AccountIndex(path.join(dir, 'index.json'));
    for (let i = 0; i < 30; i += 1) index.add('example.com', `user${i}`);
    expect(index.list('example.com')).toHaveLength(20);
    expect(index.list('example.com')[0]).toBe('user29');
  });

  it('recovers from corrupt files', () => {
    const file = path.join(dir, 'index.json');
    fs.writeFileSync(file, '{not json', 'utf8');
    const index = new AccountIndex(file);
    expect(index.list('example.com')).toEqual([]);
    index.add('example.com', 'alice');
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ 'example.com': ['alice'] });
  });

  it('persists only hosts and usernames', () => {
    const file = path.join(dir, 'index.json');
    const index = new AccountIndex(file);
    index.add('example.com', 'alice');
    expect(fs.readFileSync(file, 'utf8')).not.toContain('password');
  });
});
