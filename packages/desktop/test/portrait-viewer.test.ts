import { describe, expect, it } from 'vitest';
import { buildPortraitViewerScript } from '../src/capture/portrait-viewer';

interface FakeEl {
  tagName: string;
  parentNode: FakeEl | null;
  children: FakeEl[];
  style: Record<string, string>;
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
  addEventListener: (type: string, fn: (e: AnyRecord) => void) => void;
  listeners: Map<string, ((e: AnyRecord) => void)[]>;
  [key: string]: unknown;
}

type AnyRecord = Record<string, unknown>;

function makeEl(tag: string, extra: AnyRecord = {}): FakeEl {
  const attrs = new Map<string, string>();
  const listeners = new Map<string, ((e: AnyRecord) => void)[]>();
  const el: FakeEl = {
    tagName: tag,
    parentNode: null,
    children: [],
    style: {},
    title: '',
    innerHTML: '',
    isConnected: true,
    rect: { width: 300, height: 533 },
    setAttribute: (name, value) => void attrs.set(name, value),
    getAttribute: (name) => attrs.get(name) ?? null,
    removeAttribute: (name) => void attrs.delete(name),
    appendChild: (child) => {
      child.parentNode = el;
      el.children.push(child);
    },
    removeChild: (child) => {
      el.children = el.children.filter((c) => c !== child);
      child.parentNode = null;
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
    getBoundingClientRect: () => ({
      x: 0,
      y: 0,
      ...el.rect,
      right: el.rect.width,
      bottom: el.rect.height,
    }),
    ...extra,
  };
  return el;
}

interface Harness {
  window: AnyRecord;
  document: AnyRecord;
  body: FakeEl;
  docListeners: Map<string, ((e: AnyRecord) => void)[]>;
  evalScript: (script: string) => void;
  fire: (type: string, event: AnyRecord) => void;
}

function installHarness(): Harness {
  const docListeners = new Map<string, ((e: AnyRecord) => void)[]>();
  const body = makeEl('BODY');
  const win: AnyRecord = {
    addEventListener: () => {},
    removeEventListener: () => {},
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
  const run = (script: string) => {
    new Function('window', 'document', 'innerWidth', 'innerHeight', 'MutationObserver', script)(
      win,
      document,
      986,
      753,
      class {
        observe(): void {}
        disconnect(): void {}
      }
    );
  };
  run(buildPortraitViewerScript({ entry: 'Rotate to view', exit: 'Exit' }));
  return {
    window: win,
    document,
    body,
    docListeners,
    evalScript: run,
    fire: (type, event) => {
      for (const fn of docListeners.get(type) ?? []) fn(event);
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
    const video = makeVideo({ rect: { width: 1200, height: 1400 } });
    h.fire('pointerover', { target: video });
    const button = h.body.children[0];
    // Viewport 986x753 → right/bottom clamp to innerWidth/innerHeight − 48.
    expect(button.style.left).toBe('938px');
    expect(button.style.top).toBe('705px');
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
    // ratio 294/640 → footprint 986x453 → box 453x986 (rotated).
    expect(style).toContain('width:453px !important');
    expect(style).toContain('height:986px !important');
    expect(style).toContain('transform:translate(-50%,-50%) rotate(90deg) !important');
    expect(style).toContain('position:fixed !important');
    expect(sentinel.isImmersive()).toBe(true);
    // backdrop + close button appended.
    expect(h.body.children).toHaveLength(2);
  });

  it('reveals the close button near the top and hides it elsewhere', () => {
    const h = installHarness();
    const sentinel = h.window.__trovePortraitViewer as { enter: (el: FakeEl) => void };
    sentinel.enter(makeVideo());
    const closeBtn = h.body.children[1];
    h.fire('pointermove', { clientY: 40 });
    expect(closeBtn.style.opacity).toBe('1');
    expect(closeBtn.style.pointerEvents).toBe('auto');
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
    for (const fn of button.listeners.get('click') ?? []) fn({});
    expect(sentinel.isImmersive()).toBe(true);

    sentinel.exit();
    sentinel.setLabels('旋转观看', '退出');
    h.fire('pointerover', { target: makeVideo() });
    expect(h.body.children.some((c) => c.title === '旋转观看')).toBe(true);
  });
});
