import type { MessageKey } from 'i18n';

/** Electron permission names mapped to catalog keys, shared by the chrome and the bubble. */
export const PERMISSION_LABELS: Record<string, MessageKey> = {
  media: 'permission.media',
  geolocation: 'permission.geolocation',
  notifications: 'permission.notifications',
  'clipboard-read': 'permission.clipboardRead',
  'clipboard-sanitized-write': 'permission.clipboardWrite',
  fullscreen: 'permission.fullscreen',
  'display-capture': 'permission.displayCapture',
  mediaKeySystem: 'permission.mediaKeySystem',
  'media-key-system': 'permission.mediaKeySystem',
  pointerLock: 'permission.pointerLock',
  midi: 'permission.midi',
  openExternal: 'permission.openExternal',
};
