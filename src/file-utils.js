import * as mime from 'react-native-mime-types';
import { FILE_DELIMITER, toPathParts } from './disbox-file-manager.js';
import { getAvailableName } from './lib/names.js';

export function getMimeType(name) {
    return mime.lookup(name) || 'application/octet-stream';
}

// File System Access only accepts short extensions made of letters, digits, "+" and ".".
const PICKER_EXTENSION = /^\.[A-Za-z0-9+.]{1,15}$/;

/**
 * Asks where to save a file and returns a writer for it.
 * Uses the browser's save dialog when available, and otherwise a fallback that downloads the
 * data once it is complete (loaded only in browsers that need it).
 * @param {string} suggestedName
 * @param {string} [mimeType]
 * @returns {Promise<WritableStreamDefaultWriter>}
 */
export async function pickLocationAsWritable(suggestedName, mimeType = getMimeType(suggestedName)) {
    const options = { suggestedName };
    const extension = suggestedName.includes('.') ? `.${suggestedName.split('.').pop()}` : '';
    if (PICKER_EXTENSION.test(extension)) {
        options.types = [{ description: extension, accept: { [mimeType]: [extension] } }];
    }
    let handle;
    if (typeof window.showSaveFilePicker === 'function') {
        handle = await window.showSaveFilePicker(options);
    } else {
        const { showSaveFilePicker } = await import('native-file-system-adapter');
        handle = await showSaveFilePicker({ ...options, _preferPolyfill: true });
    }
    return (await handle.createWritable()).getWriter();
}

/** True when the user closed a file picker without choosing a file. */
export function isAbortError(error) {
    return error?.name === 'AbortError';
}

export function formatSize(bytes, decimals = 1) {
    if (bytes === 0) return '0 Bytes';
    if (!bytes) return '';

    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];

    const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/** Returns `originalName` or the first free "name (n).ext" variant in a folder. */
export async function getAvailableFileName(fileManager, path, originalName) {
    const parts = toPathParts(path);
    return getAvailableName(originalName, (name) => fileManager.getFile([...parts, name]) !== null);
}

export { FILE_DELIMITER };
