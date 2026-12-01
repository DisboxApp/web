// Browser storage. `localStorage.webhookUrl` is the original key and stays the source of truth;
// new keys are prefixed with "disbox.". Storage can be unavailable (blocked site data), so every
// access is guarded.

const WEBHOOK_KEY = 'webhookUrl';
// Used instead of WEBHOOK_KEY when the user chose not to stay signed in on this device.
const SESSION_WEBHOOK_KEY = 'disbox.webhookUrl';
export const THEME_KEY = 'disbox.theme';

function getStorage(name) {
    try {
        return globalThis[name] ?? null;
    } catch {
        return null;
    }
}

function read(name, key) {
    try {
        return getStorage(name)?.getItem(key) ?? null;
    } catch {
        return null;
    }
}

function write(name, key, value) {
    try {
        const storage = getStorage(name);
        if (value === null) {
            storage?.removeItem(key);
        } else {
            storage?.setItem(key, value);
        }
        return storage !== null;
    } catch {
        return false;
    }
}

/** @returns {string | null} */
export function getWebhookUrl() {
    return read('localStorage', WEBHOOK_KEY) ?? read('sessionStorage', SESSION_WEBHOOK_KEY);
}

/**
 * @param {string} url
 * @param {{ remember?: boolean }} [options] remember: keep the URL after the browser is closed
 * @returns {boolean} whether the URL could be saved
 */
export function saveWebhookUrl(url, { remember = true } = {}) {
    clearWebhookUrl();
    return remember ? write('localStorage', WEBHOOK_KEY, url) : write('sessionStorage', SESSION_WEBHOOK_KEY, url);
}

export function clearWebhookUrl() {
    write('localStorage', WEBHOOK_KEY, null);
    write('sessionStorage', SESSION_WEBHOOK_KEY, null);
}

/** @returns {'light' | 'dark' | null} null means "follow the system setting" */
export function getStoredTheme() {
    const value = read('localStorage', THEME_KEY);
    return value === 'light' || value === 'dark' ? value : null;
}

/** @param {'light' | 'dark' | null} value */
export function setStoredTheme(value) {
    write('localStorage', THEME_KEY, value);
}
