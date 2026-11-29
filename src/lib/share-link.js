// Share links: `<base>/file/?name=<name>&size=<bytes>#<payload>`.
// The payload is the JSON array of attachment URLs, deflated (zlib format) and base64 encoded
// with "+" -> "~", "/" -> "_" and "=" -> "-". Links created before compression was added carry
// the uncompressed payload in an `attachmentUrls` query parameter instead; both stay readable.

import { base64ToBytes, bytesToBase64 } from './base64.js';

const MAX_URLS = 100_000;

export function toLinkSafeBase64(base64) {
    return base64.replaceAll('+', '~').replaceAll('/', '_').replaceAll('=', '-');
}

export function fromLinkSafeBase64(value) {
    return value.replaceAll('~', '+').replaceAll('_', '/').replaceAll('-', '=');
}

async function transformBytes(bytes, transformStream) {
    const stream = new Blob([bytes]).stream().pipeThrough(transformStream);
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

function parseUrlList(json) {
    const urls = JSON.parse(json);
    if (!Array.isArray(urls) || urls.length > MAX_URLS || !urls.every((url) => typeof url === 'string')) {
        throw new TypeError('The link does not contain a list of download URLs.');
    }
    return urls;
}

/**
 * Encodes attachment URLs into the link fragment format.
 * @param {string[]} urls
 */
export async function encodeAttachmentUrls(urls) {
    const json = new TextEncoder().encode(JSON.stringify(urls));
    const compressed = await transformBytes(json, new CompressionStream('deflate'));
    return toLinkSafeBase64(bytesToBase64(compressed));
}

/**
 * Decodes the link fragment (with or without the leading "#").
 * @param {string} fragment
 */
export async function decodeAttachmentUrls(fragment) {
    const compressed = base64ToBytes(fromLinkSafeBase64(fragment.replace(/^#/, '')));
    const json = new TextDecoder().decode(await transformBytes(compressed, new DecompressionStream('deflate')));
    return parseUrlList(json);
}

/**
 * Decodes the legacy `attachmentUrls` query parameter (uncompressed JSON).
 * @param {string} value
 */
export function decodeLegacyAttachmentUrls(value) {
    return parseUrlList(atob(fromLinkSafeBase64(value)));
}

/**
 * Reads a share link. Returns null when required parameters are missing.
 * @param {URLSearchParams} searchParams
 * @param {string} hash location hash, including the leading "#" when present
 */
export async function parseShareLink(searchParams, hash) {
    const name = searchParams.get('name');
    const sizeParam = searchParams.get('size');
    const legacyUrls = searchParams.get('attachmentUrls');
    if (name === null || sizeParam === null || (legacyUrls === null && hash.replace(/^#/, '') === '')) {
        return null;
    }
    const size = Number(sizeParam);
    const urls = legacyUrls !== null ? decodeLegacyAttachmentUrls(legacyUrls) : await decodeAttachmentUrls(hash);
    return { name, size: Number.isSafeInteger(size) && size >= 0 ? size : null, urls };
}

/**
 * Builds a share link for the app deployed at `appUrl` (for example "https://disboxapp.github.io/web/").
 * @param {{ appUrl: string, name: string, size: number | null, urls: string[] }} options
 */
export async function buildShareLink({ appUrl, name, size, urls }) {
    const link = new URL('file/', appUrl);
    link.searchParams.set('name', name);
    link.searchParams.set('size', String(size ?? 0));
    link.hash = await encodeAttachmentUrls(urls);
    return link.href;
}
