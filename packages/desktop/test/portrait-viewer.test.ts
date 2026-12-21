import { describe, expect, it } from 'vitest';
import { buildPortraitViewerScript } from '../src/capture/portrait-viewer';

interface FakeEl {
  tagName: string;
  parentNode: FakeEl | null;
  parentElement: FakeEl | null;
  children: FakeEl[];
  style: AnyRecord;
  computed: AnyRecord;
  title: string;
  innerHTML: string;
  isConnected: boolean;
  rect: { width: number; height: number };
  setAttribute: (name: string, value: string) => void;
  getAttribute: (name: string) => string | null;
  removeAttribute: (name: string) => void;
  appendChild: (child: FakeEl) => void;
  removeChild: (child: FakeEl) => void;
  contains: (other: FakeEl) => boolean;
  insertBefore: (child: FakeEl, ref: FakeEl | null) => void;
  addEventListener: (type: string, fn: (e: AnyRecord) => void) => void;
  listeners: Map<string, ((e: AnyRecord) => void)[]>;
  [key: string]: unknown;
}

type AnyRecord = Record<string, unknown>;

function makeStyle(): AnyRecord {
  const props = new Map<string, { v: string; p: string }>();
  const api: AnyRecord = {
    setProperty: (name: string, value: string, priority = '') => {
      props.set(name, { v: value, p: priority });
    },
    getPropertyValue: (name: string) => props.get(name)?.v ?? '',
    getPropertyPriority: (name: string) => props.get(name)?.p ?? '',
    removeProperty: (name: string) => {
      props.delete(name);
    },
  };
  return new Proxy(api, {
    get: (target, key) =>
      key in target ? target[key as string] : (props.get(String(key))?.v ?? ''),
    set: (target, key, value) => {
      props.set(String(key), { v: String(value), p: '' });
      return true;
    },
  });
}

function makeEl(tag: string, extra: AnyRecord = {}): FakeEl {
  const attrs = new Map<string, string>();
  const listeners = new Map<string, ((e: AnyRecord) => void)[]>();
  const el: FakeEl = {
    tagName: tag,
    parentNode: null,
    parentElement: null,
    children: [],
    style: makeStyle(),
    computed: {},
    title: '',
    innerHTML: '',
    isConnected: true,
    rect: { width: 300, height: 533 },
    setAttribute: (name, value) => void attrs.set(name, value),
    getAttribute: (name) => attrs.get(name) ?? null,
    removeAttribute: (name) => void attrs.delete(name),
    appendChild: (child) => {
      child.parentNode = el;
      child.parentElement = el;
      el.children.push(child);
    },
    insertBefore: (child, ref) => {
      child.parentNode = el;
      child.parentElement = el;
      const i = ref ? el.children.indexOf(ref) : -1;
      if (i < 0) el.children.push(child);
      else el.children.splice(i, 0, child);
    },
    removeChild: (child) => {
      el.children = el.children.filter((c) => c !== child);
      child.parentNode = null;
      child.parentElement = null;
    },
    contains: (other) => {
      let n: FakeEl | null = other;
      while (n) {
        if (n === el) return true;
        n = n.parentNode;
      }
      return false;
    },
    addEventListener: (type, fn) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    listeners,
    getBoundingClientRect: () => {
      const x = Number(el.rect.x ?? 0);
      const y = Number(el.rect.y ?? 0);
      return {
        x,
        y,
        ...el.rect,
        left: x,
        top: y,
        right: x + el.rect.width,
        bottom: y + el.rect.height,
      };
    },
    ...extra,
  };
  return el;
}

interface FakeMedia {
  matches: boolean;
  listeners: ((e: AnyRecord) => void)[];
  addEventListener: (type: string, fn: (e: AnyRecord) => void) => void;
  removeEventListener: (type: string, fn: (e: AnyRecord) => void) => void;
  change: () => void;
}

interface Harness {
  window: AnyRecord;
  document: AnyRecord;
  body: FakeEl;
  docListeners: Map<string, ((e: AnyRecord) => void)[]>;
  winListeners: Map<string, ((e: AnyRecord) => void)[]>;
  media: FakeMedia;
  evalScript: (script: string) => void;
  fire: (type: string, event: AnyRecord) => void;
  fireWin: (type: string, event: AnyRecord) => void;
}

function installHarness(preferDark = true): Harness {
  const docListeners = new Map<string, ((e: AnyRecord) => void)[]>();
  const media: FakeMedia = {
    matches: preferDark,
    listeners: [],
    addEventListener(_type, fn) {
      media.listeners.push(fn);
    },
    removeEventListener(_type, fn) {
      media.listeners = media.listeners.filter((f) => f !== fn);
    },
    change() {
      for (const fn of [...media.listeners]) fn({});
    },
  };
  const matchMedia = (query: string) => {
    if (query !== '(prefers-color-scheme: dark)') throw new Error(`unexpected query: ${query}`);
    return media;
  };
  const body = makeEl('BODY');
  const winListeners = new Map<string, ((e: AnyRecord) => void)[]>();
  const win: AnyRecord = {
    addEventListener: (type: string, fn: (e: AnyRecord) => void) => {
      const list = winListeners.get(type) ?? [];
      list.push(fn);
      winListeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (e: AnyRecord) => void) => {
      winListeners.set(
        type,
        (winListeners.get(type) ?? []).filter((f) => f !== fn)
      );
    },
  };
  const document: AnyRecord = {
    fullscreenElement: null,
    body,
    hitStack: [] as FakeEl[],
    elementsFromPoint: function () {
      return this.hitStack;
    },
    createElement: (tag: string) => makeEl(tag.toUpperCase()),
    addEventListener: (type: string, fn: (e: AnyRecord) => void) => {
      const list = docListeners.get(type) ?? [];
      list.push(fn);
      docListeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (e: AnyRecord) => void) => {
      docListeners.set(
        type,
        (docListeners.get(type) ?? []).filter((f) => f !== fn)
      );
    },
  };
  const computedDefaults: AnyRecord = {
    position: 'static',
    zIndex: 'auto',
    transform: 'none',
    opacity: '1',
    filter: 'none',
    willChange: 'auto',
    isolation: 'auto',
    mixBlendMode: 'normal',
    contain: 'none',
  };
  const getComputedStyle = (el: FakeEl) => ({ ...computedDefaults, ...(el.computed ?? {}) });
  const run = (script: string) => {
    new Function(
      'window',
      'document',
      'innerWidth',
      'innerHeight',
      'MutationObserver',
      'getComputedStyle',
      'matchMedia',
      script
    )(
      win,
      document,
      986,
      753,
      class {
        observe(): void {}
        disconnect(): void {}
      },
      getComputedStyle,
      matchMedia
    );
  };
  run(buildPortraitViewerScript({ entry: 'Rotate to view', exit: 'Exit' }));
  return {
    window: win,
    document,
    body,
    docListeners,
    winListeners,
    media,
    evalScript: run,
    fire: (type, event) => {
      for (const fn of docListeners.get(type) ?? []) fn(event);
    },
    fireWin: (type, event) => {
      for (const fn of winListeners.get(type) ?? []) fn(event);
    },
  };
}

function makeVideo(overrides: AnyRecord = {}): FakeEl {
  return makeEl('VIDEO', { videoWidth: 294, videoHeight: 640, ...overrides });
}

function makeImage(overrides: AnyRecord = {}): FakeEl {
  return makeEl('IMG', { naturalWidth: 600, naturalHeight: 900, ...overrides });
}

const script = () => installHarness().window as AnyRecord;

describe('portrait viewer controller', () => {
  it('installs once with hover listeners and no auto-rotation semantics', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as AnyRecord;
    expect(typeof sentinel.enter).toBe('function');
    expect(typeof sentinel.exit).toBe('function');
    expect(h.docListeners.get('pointerover')).toHaveLength(1);
    expect(h.docListeners.get('pointerout')).toHaveLength(1);

    // Re-evaluating must not stack a second listener set.
    h.evalScript(buildPortraitViewerScript({ entry: 'x', exit: 'y' }));
    expect(h.docListeners.get('pointerover')).toHaveLength(1);

    const built = buildPortraitViewerScript({ entry: 'a', exit: 'b' });
    expect(built).not.toContain('setEnabled');
    expect(built).not.toContain('__trovePortraitRotate');
    expect(built).not.toContain('dySwiperSlide');
  });

  it('applies eligibility thresholds for video, image, and box size', () => {
    const sentinel = script().__trovePortraitViewer as { isEligible: (el: FakeEl) => boolean };
    expect(sentinel.isEligible(makeVideo())).toBe(true);
    expect(sentinel.isEligible(makeVideo({ videoWidth: 1280, videoHeight: 720 }))).toBe(false);
    // 720/850 = 0.847 >= 0.8 → not portrait enough for videos.
    expect(sentinel.isEligible(makeVideo({ videoWidth: 720, videoHeight: 850 }))).toBe(false);
    expect(sentinel.isEligible(makeImage())).toBe(true);
    expect(sentinel.isEligible(makeImage({ naturalWidth: 900, naturalHeight: 600 }))).toBe(false);
    expect(sentinel.isEligible(makeImage({ naturalWidth: 600, naturalHeight: 600 }))).toBe(false);
    expect(sentinel.isEligible(makeVideo({ rect: { width: 100, height: 200 } }))).toBe(false);
    expect(sentinel.isEligible(makeEl('DIV'))).toBe(false);
  });

  it('shows the entry button on hover of eligible media only', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as { hasEntry: () => boolean };
    const video = makeVideo();
    h.fire('pointerover', { target: video });
    expect(sentinel.hasEntry()).toBe(true);
    expect(h.body.children).toHaveLength(1);

    h.fire('pointerover', { target: makeEl('DIV') });
    expect(sentinel.hasEntry()).toBe(false);

    h.fire('pointerover', { target: makeVideo({ videoWidth: 1280, videoHeight: 720 }) });
    expect(sentinel.hasEntry()).toBe(false);
  });

  it('hides the entry when the pointer moves onto non-eligible media', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as { hasEntry: () => boolean };
    h.fire('pointerover', { target: makeVideo() });
    expect(sentinel.hasEntry()).toBe(true);
    // A small avatar img (e.g. Douyin's right rail): media resolves, but it is
    // not eligible, so the previous button must not linger.
    const avatar = makeEl('IMG', { naturalWidth: 50, naturalHeight: 50 });
    h.fire('pointerover', { target: avatar });
    expect(sentinel.hasEntry()).toBe(false);
  });

  it('keeps the entry when the pointer moves onto the button itself', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as { hasEntry: () => boolean };
    const video = makeVideo();
    h.fire('pointerover', { target: video });
    const button = h.body.children[0];
    h.fire('pointerout', { target: video, relatedTarget: button });
    expect(sentinel.hasEntry()).toBe(true);
    h.fire('pointerover', { target: button });
    expect(sentinel.hasEntry()).toBe(true);
    h.fire('pointerout', { target: video, relatedTarget: makeEl('DIV') });
    expect(sentinel.hasEntry()).toBe(false);
  });

  it('resolves media under pointer overlays via elementsFromPoint', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as { hasEntry: () => boolean };
    const video = makeVideo();
    const overlay = makeEl('DIV');
    h.document.hitStack = [overlay, video];
    h.fire('pointerover', { target: overlay, clientX: 500, clientY: 400 });
    expect(sentinel.hasEntry()).toBe(true);
  });

  it('clamps the entry button into the viewport when the media box overflows', () => {
    const h = installHarness();
    // Media scrolled up and pushed right: cx = 700 + 600 + 24 → left clamps to
    // innerWidth − 44; top edge is off-screen → clamps to 8.
    const video = makeVideo({ rect: { x: 700, y: -200, width: 1200, height: 1400 } });
    h.fire('pointerover', { target: video });
    const button = h.body.children[0];
    expect(button.style.left).toBe('942px');
    expect(button.style.top).toBe('8px');
  });

  it('places the entry at the media top edge, centered with a right bias', () => {
    const h = installHarness();
    const video = makeVideo({ rect: { x: 100, y: 80, width: 300, height: 533 } });
    h.fire('pointerover', { target: video });
    const button = h.body.children[0];
    // cx = 100 + 150 + 24 = 274 → left = 274 − 18 = 256; top = 80 + 12 = 92.
    expect(button.style.left).toBe('256px');
    expect(button.style.top).toBe('92px');
  });

  it('enters immersive mode with rotated fill and backdrop', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as {
      enter: (el: FakeEl) => void;
      isImmersive: () => boolean;
    };
    const video = makeVideo();
    sentinel.enter(video);
    const style = video.getAttribute('style') ?? '';
    // ratio 294/640 → cover 986x753: screen box 1639x753 → CSS 753x1639.
    expect(style).toContain('width:753px !important');
    expect(style).toContain('height:1639px !important');
    expect(style).toContain('transform:translate(-50%,-50%) rotate(90deg) !important');
    expect(style).toContain('position:fixed !important');
    expect(sentinel.isImmersive()).toBe(true);
    // video re-parented to body + backdrop + close button appended.
    expect(h.body.children).toHaveLength(3);
    expect(h.body.children[0]).toBe(video);
  });

  it('reveals the close button near the top and hides it elsewhere', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as { enter: (el: FakeEl) => void };
    sentinel.enter(makeVideo());
    const closeBtn = h.body.children[2];
    h.fire('pointermove', { clientY: 40 });
    expect(closeBtn.style.opacity).toBe('1');
    expect(closeBtn.style.getPropertyValue('pointer-events')).toBe('auto');
    expect(closeBtn.style.getPropertyPriority('pointer-events')).toBe('important');
    h.fire('pointermove', { clientY: 400 });
    expect(closeBtn.style.opacity).toBe('0');
  });

  it('exits on Escape and restores the original style', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as {
      enter: (el: FakeEl) => void;
      isImmersive: () => boolean;
    };
    const video = makeVideo();
    video.setAttribute('style', 'color: red;');
    sentinel.enter(video);
    expect(video.getAttribute('style')).toContain('rotate(90deg)');
    let stopped = false;
    h.fire('keydown', {
      key: 'Escape',
      stopPropagation: () => {
        stopped = true;
      },
      preventDefault: () => {},
    });
    expect(stopped).toBe(true);
    expect(sentinel.isImmersive()).toBe(false);
    expect(video.getAttribute('style')).toBe('color: red;');
    expect(h.body.children).toHaveLength(0);
  });

  it('removes the style attribute entirely when the media had none', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as {
      enter: (el: FakeEl) => void;
      exit: () => void;
    };
    const image = makeImage();
    sentinel.enter(image);
    expect(image.getAttribute('style')).not.toBeNull();
    sentinel.exit();
    expect(image.getAttribute('style')).toBeNull();
  });

  it('exits silently when the node detaches', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as {
      enter: (el: FakeEl) => void;
      isImmersive: () => boolean;
    };
    const video = makeVideo();
    sentinel.enter(video);
    video.isConnected = false;
    h.fire('pointermove', { clientY: 400 });
    expect(sentinel.isImmersive()).toBe(false);
    expect(h.body.children).toHaveLength(0);
  });

  it('backs the session with the theme color and follows live theme flips', () => {
    const h = installHarness(true);
    const sentinel = h.window.__trovePortraitViewer as { enter: (el: FakeEl) => void };
    sentinel.enter(makeVideo());
    const backdrop = h.body.children[1];
    expect(backdrop.getAttribute('data-trove-portrait')).toBe('backdrop');
    expect(backdrop.style.background).toBe('#1F1F1F');

    h.media.matches = false;
    h.media.change();
    expect(backdrop.style.background).toBe('#EFEFEE');
  });

  it('paints a light backdrop from the start under the light theme', () => {
    const h = installHarness(false);
    const sentinel = h.window.__trovePortraitViewer as { enter: (el: FakeEl) => void };
    sentinel.enter(makeVideo());
    expect(h.body.children[1].style.background).toBe('#EFEFEE');
    expect(h.media.listeners).toHaveLength(1);
  });

  it('drops the theme listener when the session exits', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as {
      enter: (el: FakeEl) => void;
      exit: () => void;
    };
    sentinel.enter(makeVideo());
    expect(h.media.listeners).toHaveLength(1);
    sentinel.exit();
    expect(h.media.listeners).toHaveLength(0);
  });

  it('no longer hard-codes a black backdrop in the injected script', () => {
    const built = buildPortraitViewerScript({ entry: 'a', exit: 'b' });
    expect(built).not.toContain('background:#000');
    expect(built).toContain('#1F1F1F');
    expect(built).toContain('#EFEFEE');
  });

  it('clicking the entry button enters, and labels refresh on re-install', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as {
      isImmersive: () => boolean;
      exit: () => void;
      setLabels: (entry: string, exit: string) => void;
    };
    const video = makeVideo();
    h.fire('pointerover', { target: video });
    const button = h.body.children[0];
    expect(button.title).toBe('Rotate to view');
    h.fireWin('click', { target: button });
    expect(sentinel.isImmersive()).toBe(true);

    sentinel.exit();
    sentinel.setLabels('旋转观看', '退出');
    h.fire('pointerover', { target: makeVideo() });
    expect(h.body.children.some((c) => c.title === '旋转观看')).toBe(true);
  });

  it('routes overlay clicks through one window capture listener', () => {
    const h = installHarness();
    expect(h.winListeners.get('click')).toHaveLength(1);
    // Re-evaluation must not stack a second router (sentinel guard).
    h.evalScript(buildPortraitViewerScript({ entry: 'a', exit: 'b' }));
    expect(h.winListeners.get('click')).toHaveLength(1);

    const sentinel = h.window.__trovePortraitViewer as {
      enter: (el: FakeEl) => void;
      isImmersive: () => boolean;
    };
    sentinel.enter(makeVideo());
    const closeBtn = h.body.children[2];
    expect(closeBtn.listeners.get('click') ?? []).toHaveLength(0);
    let stopped = false;
    // Click lands on the icon <path> inside the button, like a real hit test.
    h.fireWin('click', {
      target: { parentNode: closeBtn },
      stopPropagation: () => {
        stopped = true;
      },
    });
    expect(stopped).toBe(true);
    expect(sentinel.isImmersive()).toBe(false);
  });

  it('ignores page clicks outside the overlays', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as {
      enter: (el: FakeEl) => void;
      isImmersive: () => boolean;
    };
    sentinel.enter(makeVideo());
    h.fireWin('click', { target: makeEl('DIV') });
    expect(sentinel.isImmersive()).toBe(true);
  });

  it('declares no-drag on every injected overlay so site drag regions cannot eat clicks', () => {
    const built = buildPortraitViewerScript({ entry: 'a', exit: 'b' });
    expect(built).toContain('-webkit-app-region:no-drag !important');
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as { enter: (el: FakeEl) => void };
    h.fire('pointerover', { target: makeVideo() });
    expect(h.body.children[0].getAttribute('style')).toContain(
      '-webkit-app-region:no-drag !important'
    );
    sentinel.enter(makeVideo());
    expect(h.body.children[2].getAttribute('style')).toContain(
      '-webkit-app-region:no-drag !important'
    );
  });
});
