import fs from 'node:fs';
import path from 'node:path';
import { canonicalIndexHost } from './host-match';

const MAX_ACCOUNTS_PER_HOST = 20;
const MAX_USERNAME_LENGTH = 320;

/**
 * Non-secret `host -> usernames` index used to populate the fill menu.
 * Passwords never enter this file.
 */
export class AccountIndex {
  constructor(private readonly filePath: string) {}

  list(host: string): string[] {
    const key = canonicalIndexHost(host);
    if (!key) return [];
    return this.read()[key] ?? [];
  }

  add(host: string, username: string): string[] {
    const key = canonicalIndexHost(host);
    const name = username.trim().slice(0, MAX_USERNAME_LENGTH);
    if (!key || !name) return key ? this.list(key) : [];
    const data = this.read();
    const current = data[key] ?? [];
    data[key] = [name, ...current.filter((entry) => entry !== name)].slice(
      0,
      MAX_ACCOUNTS_PER_HOST
    );
    this.write(data);
    return data[key];
  }

  private read(): Record<string, string[]> {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const result: Record<string, string[]> = {};
      for (const [host, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (!Array.isArray(value)) continue;
        const names = value
          .filter((entry): entry is string => typeof entry === 'string')
          .map((entry) => entry.trim().slice(0, MAX_USERNAME_LENGTH))
          .filter(Boolean);
        const unique = Array.from(new Set(names)).slice(0, MAX_ACCOUNTS_PER_HOST);
        if (unique.length > 0) result[canonicalIndexHost(host)] = unique;
      }
      return result;
    } catch {
      return {};
    }
  }

  private write(data: Record<string, string[]>): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temp = `${this.filePath}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(data), 'utf8');
      fs.renameSync(temp, this.filePath);
    } catch (error) {
      console.warn('[credentials] failed to save account index:', String(error));
    }
  }
}
