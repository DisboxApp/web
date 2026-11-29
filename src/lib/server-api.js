// Client for the Disbox metadata server (https://github.com/DisboxApp/server).
// Works with both the current server (JSON errors, 409/429 codes) and older deployments
// (text bodies, 500 for every error): success is only ever detected from `response.ok`.

import { SERVER_URL } from '../config.js';
import { backoffDelay, getRetryAfterMs, HttpError, readJsonErrorMessage, sleep } from './http.js';

const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 3;
const RETRYABLE_GATEWAY_STATUSES = new Set([502, 503, 504]);

export class ServerApi {
    constructor(baseUrl = SERVER_URL) {
        this.baseUrl = baseUrl;
    }

    /**
     * @param {string} method
     * @param {string} path
     * @param {{ body?: object, idempotent?: boolean }} [options]
     */
    async request(method, path, { body, idempotent = false } = {}) {
        for (let attempt = 0; ; attempt++) {
            let response;
            try {
                response = await fetch(`${this.baseUrl}${path}`, {
                    method,
                    headers: body ? { 'Content-Type': 'application/json' } : undefined,
                    body: body ? JSON.stringify(body) : undefined,
                    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
                });
            } catch (error) {
                // A failed create may still have been stored, so only idempotent requests are retried.
                if (idempotent && attempt < MAX_RETRIES) {
                    await sleep(backoffDelay(attempt));
                    continue;
                }
                throw new HttpError('Could not reach the Disbox server. Check your connection and try again.', { cause: error });
            }
            // 429 means the request was rejected before being processed, so it is always safe to retry.
            if (response.status === 429 && attempt < MAX_RETRIES) {
                await sleep(getRetryAfterMs(response, backoffDelay(attempt)));
                continue;
            }
            if (idempotent && RETRYABLE_GATEWAY_STATUSES.has(response.status) && attempt < MAX_RETRIES) {
                await sleep(backoffDelay(attempt));
                continue;
            }
            if (!response.ok) {
                const message = await readJsonErrorMessage(response);
                throw new HttpError(message ?? `The Disbox server returned an error (${response.status}).`, { status: response.status });
            }
            return response;
        }
    }

    /** @param {string} userId */
    async getFileTree(userId) {
        const response = await this.request('GET', `/files/get/${userId}`, { idempotent: true });
        return response.json();
    }

    /**
     * @param {string} userId
     * @param {object} file
     * @returns {Promise<number>} the new row id
     */
    async createFile(userId, file) {
        const response = await this.request('POST', `/files/create/${userId}`, { body: file });
        const id = Number(await response.text());
        if (!Number.isSafeInteger(id)) {
            throw new HttpError('The Disbox server returned an unexpected response.');
        }
        return id;
    }

    /**
     * @param {string} userId
     * @param {number} id
     * @param {object} changes
     */
    async updateFile(userId, id, changes) {
        await this.request('POST', `/files/update/${userId}/${id}`, { body: changes, idempotent: true });
    }

    /**
     * @param {string} userId
     * @param {number} id
     */
    async deleteFile(userId, id) {
        await this.request('DELETE', `/files/delete/${userId}/${id}`, { idempotent: true });
    }
}
