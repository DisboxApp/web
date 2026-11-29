// Base64 helpers for binary data. `btoa`/`atob` work on "binary strings" (one byte per
// UTF-16 code unit); building that string in slices avoids the call stack overflow of
// `String.fromCharCode.apply(null, bytes)` on large arrays.

const SLICE_SIZE = 0x8000;

/** @param {Uint8Array} bytes */
export function bytesToBase64(bytes) {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += SLICE_SIZE) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + SLICE_SIZE));
    }
    return btoa(binary);
}

/** @param {string} base64 */
export function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) {
        bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
}
