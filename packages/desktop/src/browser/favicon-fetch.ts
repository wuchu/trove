import { nativeImage, session } from 'electron';
import { SHARED_PARTITION } from '../session/profiles';

/** Icons are tiny; anything larger is a mis-declared asset and is rejected. */
const MAX_ICON_BYTES = 256 * 1024;
const STRIP_ICON_PX = 32;
const IMAGE_MIME = /^image\/(vnd\.microsoft\.icon|x-icon|png|jpeg|gif|webp|svg\+xml)$/i;

/**
 * `nativeImage` cannot decode every format a site declares, most commonly SVG.
 * Those bytes are handed to the renderer unchanged: an `<img>` source cannot run
 * script embedded in an SVG document.
 */
function passThrough(contentType: string | null, bytes: Buffer): string | null {
  if (!contentType || !IMAGE_MIME.test(contentType)) return null;
  return `data:${contentType};base64,${bytes.toString('base64')}`;
}

/**
 * Fetch a declared favicon with the shared web session, so sites that gate
 * icons behind authentication still resolve, and normalize it to a data URL.
 * `Session.fetch` is used rather than `net.fetch` because only the session
 * variant is typed to carry cookies and partition state.
 */
export async function fetchFaviconDataUrl(url: string): Promise<string | null> {
  const response = await session.fromPartition(SHARED_PARTITION).fetch(url);
  if (!response.ok) return null;

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_ICON_BYTES) return null;

  const contentType = response.headers.get('content-type');
  const image = nativeImage.createFromBuffer(bytes);
  if (image.isEmpty()) return passThrough(contentType, bytes);

  const { width, height } = image.getSize();
  const resized =
    width > STRIP_ICON_PX || height > STRIP_ICON_PX
      ? image.resize(width >= height ? { width: STRIP_ICON_PX } : { height: STRIP_ICON_PX })
      : image;
  const png = resized.toPNG();
  if (png.length === 0 || png.length > MAX_ICON_BYTES) return passThrough(contentType, bytes);

  return `data:image/png;base64,${png.toString('base64')}`;
}
