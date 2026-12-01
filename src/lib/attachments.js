// Downloads Discord attachments. Discord's CDN does not allow cross-origin reads, so data comes
// from the browser extension when it is installed, or from a public CORS proxy otherwise.

import { ATTACHMENT_ORIGINS, PROXY_URL } from '../config.js';
import { fetchViaExtension } from './extension.js';
import { backoffDelay, sleep } from './http.js';

const MAX_PROXY_RETRIES = 2;

export class DownloadError extends Error {
    constructor(message, options) {
        super(message, options);
        this.name = 'DownloadError';
    }
}

/**
 * Only Discord attachment origins are fetched, so a crafted share link cannot make the
 * extension or the proxy request arbitrary URLs.
 * @param {string} url
 */
export function isAllowedAttachmentUrl(url) {
    try {
        const { origin } = new URL(url);
        return origin !== 'null' && ATTACHMENT_ORIGINS.includes(origin);
    } catch {
        return false;
    }
}

function describeHttpFailure(status) {
    if (status === 403 || status === 404) {
        return 'The file is no longer available on Discord. Shared links expire after about 24 hours.';
    }
    return `Discord returned an error (${status ?? 'unknown'}) while downloading the file.`;
}

/**
 * @param {string} url
 * @returns {Promise<Blob>}
 */
export async function fetchAttachment(url) {
    if (!isAllowedAttachmentUrl(url)) {
        throw new DownloadError('This download link does not point to a Discord attachment.');
    }
    const viaExtension = await fetchViaExtension(url);
    if (viaExtension && 'blob' in viaExtension) {
        return viaExtension.blob;
    }
    if (viaExtension && 'error' in viaExtension) {
        throw new DownloadError(describeHttpFailure(viaExtension.status));
    }
    for (let attempt = 0; ; attempt++) {
        let response;
        try {
            response = await fetch(`${PROXY_URL}${encodeURIComponent(url)}`);
        } catch (error) {
            if (attempt < MAX_PROXY_RETRIES) {
                await sleep(backoffDelay(attempt));
                continue;
            }
            throw new DownloadError('Could not reach the download proxy. Check your connection or install the Disbox extension.', { cause: error });
        }
        if (response.ok) {
            return response.blob();
        }
        if (response.status >= 500 && attempt < MAX_PROXY_RETRIES) {
            await sleep(backoffDelay(attempt));
            continue;
        }
        throw new DownloadError(describeHttpFailure(response.status));
    }
}

/**
 * @param {Iterable<string> | AsyncIterable<string>} urls
 */
export async function* fetchAttachments(urls) {
    for await (const url of urls) {
        yield await fetchAttachment(url);
    }
}

/**
 * Writes chunks to a writer, checks the total size and aborts the writer on failure so that
 * no truncated or corrupted file is left behind.
 * @param {AsyncIterable<Blob>} chunks
 * @param {WritableStreamDefaultWriter} writer
 * @param {{ expectedSize?: number | null, onProgress?: (done: number, total: number) => void }} [options]
 */
export async function writeChunks(chunks, writer, { expectedSize = null, onProgress } = {}) {
    const total = Number.isSafeInteger(expectedSize) && expectedSize >= 0 ? expectedSize : -1;
    let written = 0;
    try {
        onProgress?.(0, total);
        for await (const chunk of chunks) {
            await writer.write(chunk);
            written += chunk.size;
            onProgress?.(written, total);
        }
        if (total >= 0 && written !== total) {
            throw new DownloadError(`The downloaded data (${written} bytes) does not match the file size (${total} bytes). The link may have expired.`);
        }
        await writer.close();
    } catch (error) {
        await writer.abort(error).catch(() => {});
        throw error;
    }
}

/**
 * Downloads attachment URLs into a writer (used by share links).
 * @param {string[]} attachmentUrls
 * @param {WritableStreamDefaultWriter} writer
 * @param {(done: number, total: number) => void} [onProgress]
 * @param {number | null} [fileSize]
 */
export async function downloadFromAttachmentUrls(attachmentUrls, writer, onProgress = null, fileSize = null) {
    await writeChunks(fetchAttachments(attachmentUrls), writer, { expectedSize: fileSize, onProgress: onProgress ?? undefined });
}
