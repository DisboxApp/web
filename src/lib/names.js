// File and folder name rules. They mirror the server validation so users get a clear
// message before a request is sent, and also work against older servers that accept anything.

export const MAX_NAME_LENGTH = 1024;
const RESERVED_NAMES = new Set(['.', '..', '__proto__']);

/**
 * Returns an error message for an invalid name, or null when the name can be used.
 * @param {unknown} name
 * @returns {string | null}
 */
export function validateName(name) {
    if (typeof name !== 'string' || name.trim() === '') {
        return 'Name cannot be empty.';
    }
    if (name.length > MAX_NAME_LENGTH) {
        return `Name cannot be longer than ${MAX_NAME_LENGTH} characters.`;
    }
    if (name.includes('/')) {
        return 'Name cannot contain "/".';
    }
    if (name.includes('\0')) {
        return 'Name cannot contain null characters.';
    }
    if (RESERVED_NAMES.has(name)) {
        return `"${name}" cannot be used as a name.`;
    }
    return null;
}

function splitExtension(name) {
    const dot = name.lastIndexOf('.');
    // Names such as ".env" have no extension to preserve.
    if (dot <= 0) {
        return [name, ''];
    }
    return [name.slice(0, dot), name.slice(dot)];
}

/**
 * Returns `name`, or the first free "name (n).ext" variant, that is valid and not taken.
 * @param {string} name
 * @param {(candidate: string) => boolean} isTaken
 */
export function getAvailableName(name, isTaken) {
    let candidate = validateName(name) === null ? name : sanitizeName(name);
    if (!isTaken(candidate)) {
        return candidate;
    }
    const [base, extension] = splitExtension(candidate);
    for (let index = 1; ; index++) {
        candidate = `${base} (${index})${extension}`;
        if (!isTaken(candidate)) {
            return candidate;
        }
    }
}

/**
 * Turns any string into a valid name (used for names coming from the local file system).
 * @param {string} name
 */
export function sanitizeName(name) {
    let result = String(name).replaceAll('/', '_').replaceAll('\0', '');
    if (result.trim() === '') {
        result = 'Untitled';
    }
    if (RESERVED_NAMES.has(result)) {
        result = `_${result}`;
    }
    return result.slice(0, MAX_NAME_LENGTH);
}
