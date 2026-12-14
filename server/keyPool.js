// Shared Groq API key pool. Every agent draws its key from here so one
// rate-limited key never blocks the whole team.
// Keys are read from GROQ_KEYS (comma-separated) at call time; nothing is hardcoded.
const DEFAULT_COOLDOWN_MS = 60_000; // used when a 429 carries no Retry-After header
const MAX_WAIT_MS = 5_000;          // longest single wait while every key is cooling down
export const POOL_WAIT_BUDGET_MS = 30_000; // whole-request wait budget; a request can never hang on cooldowns
// One provider call per credential at a time keeps concurrency bounded by the
// number of real credentials instead of letting a burst stampede one account.
const MAX_INFLIGHT_PER_KEY = 1;

const state = { cursor: 0, cooldowns: new Map(), uses: [], inFlight: new Map() };

export function poolKeys() {
  // A repeated credential is one account: counting it twice would multiply
  // retries and rotate back onto the same cooling key.
  return [...new Set(String(process.env.GROQ_KEYS || '')
    .split(',')
    .map((key) => key.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean))];
}
export const poolSize = () => poolKeys().length;
export const poolEnabled = () => poolSize() > 0;

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Stopped', 'AbortError'));
    const onAbort = () => { clearTimeout(timer); reject(new DOMException('Stopped', 'AbortError')); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// Round-robin over the pool, skipping keys that are cooling down or already
// serving another call. Returns null when no shared pool is configured
// (caller falls back to its own key).
export async function acquireKey({ signal, deadline } = {}) {
  const keys = poolKeys();
  if (!keys.length) return null;
  signal?.throwIfAborted?.();
  const limit = deadline || Date.now() + POOL_WAIT_BUDGET_MS;
  for (;;) {
    const now = Date.now();
    for (let probe = 0; probe < keys.length; probe++) {
      const index = (state.cursor + probe) % keys.length;
      const until = state.cooldowns.get(index);
      if ((until === undefined || until <= now) && (state.inFlight.get(index) || 0) < MAX_INFLIGHT_PER_KEY) {
        if (until !== undefined) state.cooldowns.delete(index);
        state.cursor = (index + 1) % keys.length;
        state.uses[index] = (state.uses[index] || 0) + 1;
        state.inFlight.set(index, (state.inFlight.get(index) || 0) + 1);
        return { key: keys[index], index, count: keys.length, reserved: true };
      }
    }
    // Every key is cooling down or busy. Wait briefly, but never past the deadline.
    const cooling = [...state.cooldowns.values()].filter((until) => until > now);
    const earliest = cooling.length ? Math.min(...cooling) : now + 40;
    if (Date.now() >= limit) {
      // Out of wait budget: hand back the least-cooled key so the provider's own
      // 429/error reaches the caller instead of a silent hang.
      const index = [...keys.keys()].sort((a, b) => (state.cooldowns.get(a) || 0) - (state.cooldowns.get(b) || 0))[0];
      state.cursor = (index + 1) % keys.length;
      state.uses[index] = (state.uses[index] || 0) + 1;
      return { key: keys[index], index, count: keys.length, reserved: false };
    }
    const wait = Math.min(Math.max(earliest - Date.now(), 1), MAX_WAIT_MS, Math.max(limit - Date.now(), 1));
    await sleep(wait, signal);
  }
}

// Return a reserved slot once its provider call has settled.
export function releaseKey(index, reserved = true) {
  if (!reserved || index === null || index === undefined) return;
  const current = state.inFlight.get(index) || 0;
  if (current <= 1) state.inFlight.delete(index);
  else state.inFlight.set(index, current - 1);
}

// Mark a key as rate-limited until the provider's Retry-After time (default 60s).
export function markLimited(index, retryAfterSeconds) {
  const seconds = Number(retryAfterSeconds);
  const cooldownMs = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 600) * 1000 : DEFAULT_COOLDOWN_MS;
  state.cooldowns.set(index, Date.now() + cooldownMs);
}

// Observability for the rotation check script: uses per key and remaining cooldowns.
export function poolStats() {
  const keys = poolKeys();
  const now = Date.now();
  return {
    size: keys.length,
    cursor: state.cursor,
    uses: keys.map((_, index) => state.uses[index] || 0),
    inFlight: keys.map((_, index) => state.inFlight.get(index) || 0),
    coolingDownMs: keys.map((_, index) => Math.max(0, (state.cooldowns.get(index) || 0) - now)),
  };
}

export function resetPool() {
  state.cursor = 0;
  state.cooldowns.clear();
  state.uses.length = 0;
  state.inFlight.clear();
}
