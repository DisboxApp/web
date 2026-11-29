// Messaging with the Disbox browser extension (https://github.com/DisboxApp/extension).
// Protocol (all fields beyond the original ones are optional):
//   { message: {} }      -> { installed: true, version?, capabilities? }
//   { message: { url } } -> { data: "data:<mime>;base64,…" } | { error: "<code>", status? }
// Older extensions never send `error`; a missing answer means "use the fallback".

import { EXTENSION_ID } from '../config.js';
import { base64ToBytes } from './base64.js';

const HANDSHAKE_TIMEOUT_MS = 3_000;
const FETCH_TIMEOUT_MS = 5 * 60_000;

function sendMessage(message, timeoutMs) {
    const runtime = globalThis.chrome?.runtime;
    if (typeof runtime?.sendMessage !== 'function') {
        return Promise.resolve(null);
    }
    const { promise, resolve } = Promise.withResolvers();
    const timer = setTimeout(() => resolve(null), timeoutMs);
    try {
        runtime.sendMessage(EXTENSION_ID, message, (response) => {
            clearTimeout(timer);
            // Reading lastError marks it as handled: the extension is missing or did not answer.
            if (runtime.lastError) {
                resolve(null);
                return;
            }
            resolve(response ?? null);
        });
    } catch {
        clearTimeout(timer);
        resolve(null);
    }
    return promise;
}

let statusPromise = null;

/**
 * @returns {Promise<{ installed: boolean, version: string | null, capabilities: string[] }>}
 */
export function getExtensionStatus() {
    statusPromise ??= sendMessage({ message: {} }, HANDSHAKE_TIMEOUT_MS).then((response) => ({
        installed: response?.installed === true,
        version: typeof response?.version === 'string' ? response.version : null,
        capabilities: Array.isArray(response?.capabilities) ? response.capabilities : [],
    }));
    return statusPromise;
}

function dataUrlToBlob(dataUrl) {
    const comma = dataUrl.indexOf(',');
    const header = dataUrl.slice(5, comma);
    const payload = dataUrl.slice(comma + 1);
    const type = header.split(';')[0] || 'application/octet-stream';
    if (header.endsWith(';base64')) {
        const bytes = typeof Uint8Array.fromBase64 === 'function' ? Uint8Array.fromBase64(payload) : base64ToBytes(payload);
        return new Blob([bytes], { type });
    }
    return new Blob([decodeURIComponent(payload)], { type });
}

/**
 * Downloads a URL through the extension.
 * @param {string} url
 * @returns {Promise<{ blob: Blob } | { error: string, status?: number } | null>} null when the extension cannot be used
 */
export async function fetchViaExtension(url) {
    const status = await getExtensionStatus();
    if (!status.installed) {
        return null;
    }
    const response = await sendMessage({ message: { url } }, FETCH_TIMEOUT_MS);
    if (typeof response?.data === 'string' && response.data.startsWith('data:') && response.data.includes(',')) {
        return { blob: dataUrlToBlob(response.data) };
    }
    if (typeof response?.error === 'string') {
        return { error: response.error, status: Number.isInteger(response.status) ? response.status : undefined };
    }
    return null;
}
