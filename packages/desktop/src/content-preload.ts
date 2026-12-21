import { ipcRenderer } from 'electron';

// Sandboxed preloads cannot require local modules, so the channel names are
// duplicated here; keep them in sync with the IPC contract.
const CHANNELS = {
  state: 'desktop:keychain-autofill-state',
  list: 'desktop:keychain-fill-list',
  fill: 'desktop:keychain-fill',
  changed: 'desktop:keychain-autofill-changed',
} as const;

interface Labels {
  fill: string;
  noAccounts: string;
  loading: string;
  denied: string;
  notFound: string;
  timeout: string;
  unavailable: string;
  failed: string;
}

interface FillTarget {
  password: HTMLInputElement;
  username: HTMLInputElement | null;
}

const LOCK_SIZE = 20;
const DETECT_DEBOUNCE_MS = 150;
const POSITION_INTERVAL_MS = 1500;
const NO_LABEL = '';

let enabled = false;
let labels: Labels = {
  fill: NO_LABEL,
  noAccounts: NO_LABEL,
  loading: NO_LABEL,
  denied: NO_LABEL,
  notFound: NO_LABEL,
  timeout: NO_LABEL,
  unavailable: NO_LABEL,
  failed: NO_LABEL,
};
let host: HTMLDivElement | null = null;
let shadow: ShadowRoot | null = null;
let button: HTMLButtonElement | null = null;
let panel: HTMLDivElement | null = null;
let panelOpen = false;
let target: FillTarget | null = null;
let detectTimer: number | null = null;
let positionInterval: number | null = null;

function isVisible(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && element.getClientRects().length > 0;
}

function isExcludedInput(element: HTMLInputElement): boolean {
  return ['password', 'hidden', 'submit', 'button', 'checkbox', 'radio', 'file'].includes(
    (element.type || '').toLowerCase()
  );
}

function findTarget(): FillTarget | null {
  const passwords = Array.from(document.querySelectorAll<HTMLInputElement>('input[type=password]'));
  const password = passwords.find(isVisible);
  if (!password) return null;
  const scope: ParentNode = password.closest('form') ?? document;
  const inputs = Array.from(scope.querySelectorAll<HTMLInputElement>('input')).filter(
    (element) => element !== password && !isExcludedInput(element)
  );
  const before = inputs.filter((element) =>
    Boolean(password.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING)
  );
  const auto = before.find((element) =>
    (element.getAttribute('autocomplete') ?? '').toLowerCase().includes('username')
  );
  const typed = before.filter((element) =>
    ['email', 'tel', 'text', ''].includes((element.type || '').toLowerCase())
  );
  return {
    password,
    username: auto ?? typed[typed.length - 1] ?? before[before.length - 1] ?? null,
  };
}

function positionLock(current: FillTarget): void {
  if (!host) return;
  const rect = current.password.getBoundingClientRect();
  const inset = rect.width > 40 && rect.height > 16 ? 6 : -4;
  const left = Math.min(
    Math.max(2, rect.right - LOCK_SIZE - inset),
    Math.max(2, window.innerWidth - LOCK_SIZE - 2)
  );
  const top = Math.min(
    Math.max(2, rect.top + rect.height / 2 - LOCK_SIZE / 2),
    Math.max(2, window.innerHeight - LOCK_SIZE - 2)
  );
  const inViewport =
    rect.bottom > 0 &&
    rect.top < window.innerHeight &&
    rect.right > 0 &&
    rect.left < window.innerWidth;
  host.style.left = `${Math.round(left)}px`;
  host.style.top = `${Math.round(top)}px`;
  host.style.display = inViewport ? 'block' : 'none';
  if (!inViewport && panelOpen) closePanel();
}

function setMessage(text: string): void {
  if (!panel) return;
  panel.textContent = '';
  const row = document.createElement('div');
  row.textContent = text;
  row.style.padding = '6px 8px';
  row.style.opacity = '0.85';
  panel.appendChild(row);
}

function reasonText(reason: unknown): string {
  if (reason === 'denied') return labels.denied;
  if (reason === 'not-found') return labels.notFound;
  if (reason === 'timeout') return labels.timeout;
  if (reason === 'unavailable') return labels.unavailable;
  if (reason === 'invalid') return labels.unavailable;
  return labels.failed;
}

function setInputValue(element: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value');
  if (descriptor?.set) descriptor.set.call(element, value);
  else element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

function fillCredential(current: FillTarget, username: string, password: string): void {
  if (current.username) setInputValue(current.username, username);
  setInputValue(current.password, password);
  current.password.focus();
}

async function chooseAccount(account: string): Promise<void> {
  setMessage(labels.loading);
  try {
    const result = (await ipcRenderer.invoke(CHANNELS.fill, { account })) as {
      ok?: boolean;
      username?: unknown;
      password?: unknown;
      reason?: unknown;
    } | null;
    if (!panelOpen) return;
    if (!result || result.ok !== true || typeof result.password !== 'string') {
      setMessage(reasonText(result?.reason));
      return;
    }
    const current = target && document.contains(target.password) ? target : findTarget();
    if (!current) {
      setMessage(labels.notFound);
      return;
    }
    const username = typeof result.username === 'string' ? result.username : account;
    fillCredential(current, username, result.password);
    closePanel();
  } catch {
    if (panelOpen) setMessage(labels.failed);
  }
}

function renderAccounts(accounts: string[]): void {
  if (!panel) return;
  panel.textContent = '';
  for (const account of accounts) {
    const row = document.createElement('button');
    row.type = 'button';
    row.textContent = account;
    row.style.width = '100%';
    row.style.textAlign = 'left';
    row.style.padding = '6px 8px';
    row.style.border = 'none';
    row.style.borderRadius = '6px';
    row.style.background = 'transparent';
    row.style.color = 'inherit';
    row.style.font = 'inherit';
    row.style.cursor = 'pointer';
    row.style.overflow = 'hidden';
    row.style.textOverflow = 'ellipsis';
    row.style.whiteSpace = 'nowrap';
    row.addEventListener('mouseenter', () => {
      row.style.background = 'rgba(255,255,255,0.12)';
    });
    row.addEventListener('mouseleave', () => {
      row.style.background = 'transparent';
    });
    row.addEventListener('click', (event) => {
      if (!event.isTrusted) return;
      event.preventDefault();
      event.stopPropagation();
      void chooseAccount(account);
    });
    panel.appendChild(row);
  }
}

async function openPanel(): Promise<void> {
  if (!panel) return;
  panelOpen = true;
  panel.style.display = 'flex';
  setMessage(labels.loading);
  try {
    const hint =
      target?.username && typeof target.username.value === 'string'
        ? target.username.value.slice(0, 320)
        : '';
    const result = (await ipcRenderer.invoke(CHANNELS.list, { pageUsername: hint })) as {
      ok?: boolean;
      accounts?: unknown;
    } | null;
    if (!panelOpen) return;
    if (!result || result.ok !== true || !Array.isArray(result.accounts)) {
      setMessage(labels.unavailable);
      return;
    }
    const accounts = result.accounts.filter((entry): entry is string => typeof entry === 'string');
    if (accounts.length === 0) {
      setMessage(labels.noAccounts);
      return;
    }
    renderAccounts(accounts);
  } catch {
    if (panelOpen) setMessage(labels.unavailable);
  }
}

function closePanel(): void {
  panelOpen = false;
  if (panel) panel.style.display = 'none';
}

function buildUi(): void {
  if (host) return;
  host = document.createElement('div');
  host.setAttribute('data-trove-keychain', '1');
  host.style.position = 'fixed';
  host.style.zIndex = '2147483647';
  host.style.display = 'none';
  host.style.width = `${LOCK_SIZE}px`;
  host.style.height = `${LOCK_SIZE}px`;
  shadow = host.attachShadow({ mode: 'closed' });

  button = document.createElement('button');
  button.type = 'button';
  button.tabIndex = -1;
  button.setAttribute('aria-haspopup', 'menu');
  button.style.width = `${LOCK_SIZE}px`;
  button.style.height = `${LOCK_SIZE}px`;
  button.style.padding = '0';
  button.style.display = 'flex';
  button.style.alignItems = 'center';
  button.style.justifyContent = 'center';
  button.style.borderRadius = '50%';
  button.style.border = '1px solid rgba(255,255,255,0.32)';
  button.style.background = 'rgba(22,22,22,0.78)';
  button.style.color = '#fff';
  button.style.cursor = 'pointer';
  button.style.boxShadow = '0 2px 8px rgba(0,0,0,0.35)';
  button.style.backdropFilter = 'blur(8px)';
  button.innerHTML =
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3"></path></svg>';
  button.addEventListener('click', (event) => {
    if (!event.isTrusted) return;
    event.preventDefault();
    event.stopPropagation();
    if (panelOpen) closePanel();
    else void openPanel();
  });

  panel = document.createElement('div');
  panel.style.position = 'absolute';
  panel.style.right = '0';
  panel.style.top = `${LOCK_SIZE + 4}px`;
  panel.style.minWidth = '180px';
  panel.style.maxWidth = '280px';
  panel.style.display = 'none';
  panel.style.flexDirection = 'column';
  panel.style.padding = '4px';
  panel.style.borderRadius = '10px';
  panel.style.border = '1px solid rgba(255,255,255,0.16)';
  panel.style.background = 'rgba(24,24,24,0.94)';
  panel.style.color = '#f5f5f5';
  panel.style.boxShadow = '0 10px 30px rgba(0,0,0,0.45)';
  panel.style.font = '12px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  panel.style.backdropFilter = 'blur(14px)';
  panel.setAttribute('role', 'menu');

  shadow.append(button, panel);
  document.documentElement.appendChild(host);
}

function teardown(): void {
  closePanel();
  stopObserver();
  if (positionInterval !== null) {
    window.clearInterval(positionInterval);
    positionInterval = null;
  }
  if (detectTimer !== null) {
    window.clearTimeout(detectTimer);
    detectTimer = null;
  }
  host?.remove();
  host = null;
  shadow = null;
  button = null;
  panel = null;
  target = null;
}

function scheduleDetect(): void {
  if (!enabled || detectTimer !== null) return;
  detectTimer = window.setTimeout(() => {
    detectTimer = null;
    detect();
  }, DETECT_DEBOUNCE_MS);
}

function detect(): void {
  if (!enabled) {
    teardown();
    return;
  }
  const next = findTarget();
  target = next;
  if (!next) {
    if (panelOpen) closePanel();
    if (host) host.style.display = 'none';
    return;
  }
  buildUi();
  positionLock(next);
}

function normalizeLabels(value: unknown): Labels {
  const record =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : ({} as Record<string, unknown>);
  const read = (key: keyof Labels): string =>
    typeof record[key] === 'string' ? (record[key] as string) : NO_LABEL;
  return {
    fill: read('fill'),
    noAccounts: read('noAccounts'),
    loading: read('loading'),
    denied: read('denied'),
    notFound: read('notFound'),
    timeout: read('timeout'),
    unavailable: read('unavailable'),
    failed: read('failed'),
  };
}

function applyState(state: unknown): void {
  if (!state || typeof state !== 'object') return;
  const record = state as Record<string, unknown>;
  // The list/fill IPC gates are HTTPS-only; hide the affordance to match.
  const nextEnabled = record.enabled === true && window.location.protocol === 'https:';
  labels = normalizeLabels(record.labels);
  enabled = nextEnabled;
  if (!enabled) {
    teardown();
    return;
  }
  buildUi();
  if (button) {
    button.setAttribute('aria-label', labels.fill);
    button.title = labels.fill;
  }
  if (positionInterval === null) {
    positionInterval = window.setInterval(scheduleDetect, POSITION_INTERVAL_MS);
  }
  startObserver();
  scheduleDetect();
}

window.addEventListener('scroll', scheduleDetect, true);
window.addEventListener('resize', scheduleDetect);
document.addEventListener('focusin', scheduleDetect, true);
document.addEventListener(
  'pointerdown',
  (event) => {
    if (!panelOpen) return;
    if (host && event.composedPath().includes(host)) return;
    closePanel();
  },
  true
);
document.addEventListener(
  'keydown',
  (event) => {
    if (event.isTrusted && event.key === 'Escape' && panelOpen) closePanel();
  },
  true
);

const observer = new MutationObserver((records) => {
  if (host && records.every((record) => record.target === host)) return;
  scheduleDetect();
});
let observing = false;

function startObserver(): void {
  if (observing) return;
  if (!document.documentElement) {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
    return;
  }
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  observing = true;
  scheduleDetect();
}

function stopObserver(): void {
  if (!observing) return;
  observer.disconnect();
  observing = false;
}

void ipcRenderer
  .invoke(CHANNELS.state)
  .then(applyState)
  .catch(() => undefined);
ipcRenderer.on(CHANNELS.changed, (_event, state) => applyState(state));
