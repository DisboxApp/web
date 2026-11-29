// Discord webhook client and the chunked file storage built on it.
// Files are split into attachments named `${fileId}_${index}`; the database stores the
// message IDs as a JSON array. Readers only concatenate chunks, so chunk sizes may vary.

import { DISCORD_API_URL } from '../config.js';
import { fetchAttachment, writeChunks } from './attachments.js';
import { backoffDelay, HttpError, readJsonErrorMessage, sleep } from './http.js';
import { getWebhookCredentials } from './webhook.js';

/** Just under Discord's 10 MiB attachment limit for webhooks (the size used by the deployed app). */
export const DEFAULT_CHUNK_SIZE = 10 * 1024 * 1023;
export const MIN_CHUNK_SIZE = 1024 * 1024;

const MAX_NETWORK_RETRIES = 4;
const MAX_SERVER_ERROR_RETRIES = 4;
const MAX_RATE_LIMIT_RETRIES = 20;

export class PayloadTooLargeError extends HttpError {
    constructor(message) {
        super(message, { status: 413 });
        this.name = 'PayloadTooLargeError';
    }
}

export class DiscordWebhookClient {
    constructor(webhookUrl, { apiUrl = DISCORD_API_URL } = {}) {
        const { id, token } = getWebhookCredentials(webhookUrl);
        this.baseUrl = `${apiUrl}/webhooks/${id}/${token}`;
        this.rateLimitWaits = new Map();
    }

    async fetchFromApi(path, { type, method, body }) {
        let networkFailures = 0;
        let serverFailures = 0;
        let rateLimits = 0;
        for (;;) {
            const wait = this.rateLimitWaits.get(type) ?? 0;
            if (wait > 0) {
                await sleep(wait);
            }
            let response;
            try {
                response = await fetch(`${this.baseUrl}${path}`, { method, body });
            } catch (error) {
                if (networkFailures < MAX_NETWORK_RETRIES) {
                    await sleep(backoffDelay(networkFailures++));
                    continue;
                }
                throw new HttpError('Could not reach Discord. Check your connection and try again.', { cause: error });
            }
            const remaining = response.headers.get('X-RateLimit-Remaining');
            const resetAfter = Number(response.headers.get('X-RateLimit-Reset-After'));
            this.rateLimitWaits.set(type, remaining === '0' && Number.isFinite(resetAfter) ? resetAfter * 1000 : 0);

            if (response.status === 429) {
                let retryAfter = Number(response.headers.get('Retry-After'));
                try {
                    const data = await response.json();
                    if (Number.isFinite(data?.retry_after)) {
                        retryAfter = data.retry_after;
                    }
                } catch {
                    // Keep the header value.
                }
                this.rateLimitWaits.set(type, (Number.isFinite(retryAfter) ? retryAfter : 1) * 1000);
                if (rateLimits++ < MAX_RATE_LIMIT_RETRIES) {
                    continue;
                }
            }
            if (response.status === 413) {
                throw new PayloadTooLargeError('The file chunk is larger than Discord accepts.');
            }
            if (response.status >= 500 && serverFailures < MAX_SERVER_ERROR_RETRIES) {
                await sleep(backoffDelay(serverFailures++));
                continue;
            }
            if (!response.ok) {
                const message = await readJsonErrorMessage(response);
                throw new HttpError(`Discord could not ${describe(type)} (${response.status}${message ? `: ${message}` : ''}).`, { status: response.status });
            }
            return response;
        }
    }

    async sendAttachment(filename, blob) {
        const formData = new FormData();
        formData.append('payload_json', JSON.stringify({}));
        formData.append('file', blob, filename);
        const response = await this.fetchFromApi('?wait=true', { type: 'sendAttachment', method: 'POST', body: formData });
        return response.json();
    }

    async getMessage(id) {
        const response = await this.fetchFromApi(`/messages/${id}`, { type: 'getMessage', method: 'GET' });
        return response.json();
    }

    async deleteMessage(id) {
        try {
            await this.fetchFromApi(`/messages/${id}`, { type: 'deleteMessage', method: 'DELETE' });
        } catch (error) {
            // The message was already deleted (for example by hand in Discord).
            if (error instanceof HttpError && error.status === 404) {
                return;
            }
            throw error;
        }
    }
}

function describe(type) {
    switch (type) {
        case 'sendAttachment': return 'store the file';
        case 'getMessage': return 'find the file';
        case 'deleteMessage': return 'delete the file data';
        default: return 'complete the request';
    }
}

export class DiscordFileStorage {
    constructor(webhookUrl, { client } = {}) {
        this.webhookClient = client ?? new DiscordWebhookClient(webhookUrl);
        // Lowered for the rest of the session when Discord answers 413.
        this.chunkSize = DEFAULT_CHUNK_SIZE;
    }

    async getAttachmentUrl(messageId) {
        const message = await this.webhookClient.getMessage(messageId);
        const url = message?.attachments?.[0]?.url;
        if (typeof url !== 'string') {
            throw new Error('The file data is missing from Discord.');
        }
        return url;
    }

    async getAttachmentUrls(messageIds) {
        const urls = [];
        for (const id of messageIds) {
            urls.push(await this.getAttachmentUrl(id));
        }
        return urls;
    }

    /**
     * Uploads a file in chunks and returns the message IDs.
     * If an upload fails, the error carries the IDs of the chunks already stored
     * (`error.uploadedMessageIds`) so the caller can remove them.
     */
    async upload(sourceFile, namePrefix, onProgress = null) {
        const messageIds = [];
        let offset = 0;
        onProgress?.(0, sourceFile.size);
        try {
            while (offset < sourceFile.size) {
                const chunk = sourceFile.slice(offset, offset + this.chunkSize);
                let message;
                try {
                    message = await this.webhookClient.sendAttachment(`${namePrefix}_${messageIds.length}`, chunk);
                } catch (error) {
                    if (error instanceof PayloadTooLargeError && chunk.size > MIN_CHUNK_SIZE) {
                        // The last chunk can be smaller than chunkSize: halve what was actually sent.
                        this.chunkSize = Math.max(MIN_CHUNK_SIZE, Math.floor(Math.min(this.chunkSize, chunk.size) / 2));
                        continue;
                    }
                    throw error;
                }
                if (typeof message?.id !== 'string') {
                    throw new Error('Discord did not return a message ID.');
                }
                messageIds.push(message.id);
                offset += chunk.size;
                onProgress?.(offset, sourceFile.size);
            }
        } catch (error) {
            error.uploadedMessageIds = messageIds;
            throw error;
        }
        return messageIds;
    }

    /** Yields the chunks of a file, resolving each attachment URL just before it is needed. */
    async* readChunks(messageIds) {
        for (const id of messageIds) {
            yield await fetchAttachment(await this.getAttachmentUrl(id));
        }
    }

    async download(messageIds, writer, onProgress = null, fileSize = null) {
        await writeChunks(this.readChunks(messageIds), writer, { expectedSize: fileSize, onProgress: onProgress ?? undefined });
    }

    async delete(messageIds, onProgress = null) {
        onProgress?.(0, messageIds.length);
        let deleted = 0;
        for (const id of messageIds) {
            await this.webhookClient.deleteMessage(id);
            onProgress?.(++deleted, messageIds.length);
        }
    }
}
