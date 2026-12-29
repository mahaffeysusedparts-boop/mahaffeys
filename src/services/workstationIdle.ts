const IDLE_AFTER_MS = 20_000;
const listeners = new Set<() => void>();

let lastInteractionAt = Date.now();
let lastWeightChangeAt = Date.now();
let watching = false;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let lastIdle = false;

function notifyIfChanged() {
  const idle = isWorkstationIdle();
  if (idle === lastIdle) return;
  lastIdle = idle;
  listeners.forEach((listener) => listener());
}

function scheduleIdleCheck() {
  if (idleTimer) clearTimeout(idleTimer);
  const wait = Math.max(50, IDLE_AFTER_MS - Math.min(Date.now() - lastInteractionAt, Date.now() - lastWeightChangeAt));
  idleTimer = setTimeout(() => {
    idleTimer = null;
    notifyIfChanged();
    if (!isWorkstationIdle()) scheduleIdleCheck();
  }, wait);
}

function markInteraction() {
  lastInteractionAt = Date.now();
  notifyIfChanged();
  scheduleIdleCheck();
}

export function startWorkstationIdleWatch() {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  lastIdle = isWorkstationIdle();
  for (const event of ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const) {
    window.addEventListener(event, markInteraction, { capture: true, passive: true });
  }
  scheduleIdleCheck();
}

export function noteScaleWeightChange() {
  lastWeightChangeAt = Date.now();
  notifyIfChanged();
  scheduleIdleCheck();
}

export function isWorkstationIdle(now = Date.now()): boolean {
  return now - lastInteractionAt >= IDLE_AFTER_MS && now - lastWeightChangeAt >= IDLE_AFTER_MS;
}

export function subscribeWorkstationIdle(listener: () => void): () => void {
  startWorkstationIdleWatch();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function resetWorkstationIdleForTests() {
  lastInteractionAt = Date.now();
  lastWeightChangeAt = Date.now();
  lastIdle = false;
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
}
