import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BlobNotFoundError, ThumbnailStorage, getDecodableImageMimeTypes } from '../src/thumbnail';

const tempDirs: string[] = [];

function tempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trove-thumb-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'blobs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'thumbnails'), { recursive: true });
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('thumbnail decoder capabilities', () => {
  it('reports the formats the bundled decoder can read', () => {
    const mimeTypes = getDecodableImageMimeTypes();

    for (const mimeType of ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/tiff']) {
      expect(mimeTypes).toContain(mimeType);
    }
  });

  it('excludes formats the bundled build cannot decode', () => {
    const mimeTypes = getDecodableImageMimeTypes();

    expect(mimeTypes).not.toContain('image/x-icon');
    expect(mimeTypes).not.toContain('image/vnd.microsoft.icon');
    expect(mimeTypes).not.toContain('image/bmp');
  });

  it('returns a copy so callers cannot mutate the cache', () => {
    const first = getDecodableImageMimeTypes();
    first.push('image/x-icon');

    expect(getDecodableImageMimeTypes()).not.toContain('image/x-icon');
  });
});

describe('generateThumbnailForBlob', () => {
  it('serves a cached thumbnail even when the source blob is gone', async () => {
    const workspace = tempWorkspace();
    const storage = new ThumbnailStorage(workspace);
    const hash = 'a'.repeat(64);
    const cached = Buffer.from('cached-thumbnail');
    fs.writeFileSync(storage.getThumbnailPath(hash, 'medium'), cached);

    await expect(
      storage.generateThumbnailForBlob(hash, 'jpg', 'image/jpeg', 'medium')
    ).resolves.toEqual(cached);
  });

  it('raises BlobNotFoundError when neither the blob nor a thumbnail exists', async () => {
    const workspace = tempWorkspace();
    const storage = new ThumbnailStorage(workspace);
    const hash = 'b'.repeat(64);

    const error = await storage
      .generateThumbnailForBlob(hash, 'jpg', 'image/jpeg', 'medium')
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BlobNotFoundError);
    expect((error as BlobNotFoundError).hash).toBe(hash);
  });
});

describe('ThumbnailStorage blob root', () => {
  const PNG_1PX = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );

  it('reads source blobs from a custom media storage root', async () => {
    const workspace = tempWorkspace();
    const customRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'trove-blobs-'));
    tempDirs.push(customRoot);
    const hash = 'c'.repeat(64);
    fs.writeFileSync(path.join(customRoot, `${hash}.png`), PNG_1PX);

    const storage = new ThumbnailStorage(workspace, { blobsPath: customRoot });
    const thumbnail = await storage.generateThumbnailForBlob(hash, 'png', 'image/png', 'small');

    expect(thumbnail.length).toBeGreaterThan(0);
    expect(storage.thumbnailExists(hash, 'small')).toBe(true);
  });
});
