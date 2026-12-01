// Small fetch helpers shared by the server and Discord clients.

export class HttpError extends Error {
    /**
     * @param {string} message
     * @param {{ status?: number, cause?: unknown }} [options]
     */
    constructor(message, { status, cause } = {}) {
        super(message, { cause });
        this.name = 'HttpError';
        this.status = status;
    }
}

/**
 * @param {number} ms
 * @param {AbortSignal} [signal]
 */
export function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(signal.reason);
            return;
        }
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(signal.reason);
        }, { once: true });
    });
}

/** Exponential back-off: 1 s, 2 s, 4 s, … capped at 30 s. */
export function backoffDelay(attempt) {
    return Math.min(30_000, 1000 * 2 ** attempt);
}

/**
 * Reads the `Retry-After` header (seconds or HTTP date) in milliseconds.
 * @param {Response} response
 * @param {number} fallbackMs
 */
export function getRetryAfterMs(response, fallbackMs) {
    const value = response.headers.get('Retry-After');
    if (value !== null) {
        const seconds = Number(value);
        if (Number.isFinite(seconds) && seconds >= 0) {
            return seconds * 1000;
        }
        const date = Date.parse(value);
        if (!Number.isNaN(date)) {
            return Math.max(0, date - Date.now());
        }
    }
    return fallbackMs;
}

/**
 * Returns the `error` or `message` field of a JSON error body, or null.
 * Raw bodies are never shown to users (older servers return internal error objects).
 * @param {Response} response
 */
export async function readJsonErrorMessage(response) {
    try {
        const data = await response.json();
        for (const key of ['error', 'message']) {
            if (typeof data?.[key] === 'string' && data[key] !== '') {
                return data[key];
            }
        }
    } catch {
        // Not JSON.
    }
    return null;
}
