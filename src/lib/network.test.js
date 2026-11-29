import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('./http.js', async (importOriginal) => ({ ...(await importOriginal()), sleep: vi.fn(async () => {}) }));

const { DiscordFileStorage, DiscordWebhookClient, PayloadTooLargeError } = await import('./discord.js');
const { ServerApi } = await import('./server-api.js');
const { isAllowedAttachmentUrl, writeChunks, fetchAttachment } = await import('./attachments.js');

const WEBHOOK = 'https://discord.com/api/webhooks/123/token-abc';

function jsonResponse(status, body, headers = {}) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

let fetchMock;
beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
    vi.unstubAllGlobals();
});

describe('Discord webhook client', () => {
    test('uses the unversioned discordapp.com API with the webhook ID and token', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: 'm1' }));
        await new DiscordWebhookClient(WEBHOOK).getMessage('m1');
        expect(fetchMock.mock.calls[0][0]).toBe('https://discordapp.com/api/webhooks/123/token-abc/messages/m1');
    });

    test('waits and retries on rate limits, server errors and network errors', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(429, { retry_after: 0.5 }))
            .mockResolvedValueOnce(new Response('bad gateway', { status: 502 }))
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockResolvedValueOnce(jsonResponse(200, { id: 'm1' }));
        expect(await new DiscordWebhookClient(WEBHOOK).getMessage('m1')).toEqual({ id: 'm1' });
        expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    test('deleting a message that is already gone succeeds', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(404, { message: 'Unknown Message', code: 10008 }));
        await expect(new DiscordWebhookClient(WEBHOOK).deleteMessage('m1')).resolves.toBeUndefined();
    });

    test('other errors include the Discord message', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(401, { message: 'Invalid Webhook Token', code: 50027 }));
        await expect(new DiscordWebhookClient(WEBHOOK).getMessage('m1')).rejects.toThrow(/401: Invalid Webhook Token/);
    });

    test('uploads shrink the chunk size when Discord answers 413', async () => {
        const sizes = [];
        fetchMock.mockImplementation(async (url, { body }) => {
            const file = body.get('file');
            if (file.size > 3 * 1024 * 1024) {
                return jsonResponse(413, { message: 'Request entity too large', code: 40005 });
            }
            sizes.push([file.name, file.size]);
            return jsonResponse(200, { id: `m${sizes.length}` });
        });
        const storage = new DiscordFileStorage(WEBHOOK);
        const progress = [];
        const ids = await storage.upload(new Blob([new Uint8Array(7 * 1024 * 1024)]), 42, (done, total) => progress.push([done, total]));
        expect(ids).toEqual(sizes.map((_, index) => `m${index + 1}`));
        expect(sizes.map(([name]) => name)).toEqual(sizes.map((_, index) => `42_${index}`));
        expect(sizes.reduce((sum, [, size]) => sum + size, 0)).toBe(7 * 1024 * 1024);
        expect(sizes.every(([, size]) => size <= 3 * 1024 * 1024)).toBe(true);
        expect(progress.at(-1)).toEqual([7 * 1024 * 1024, 7 * 1024 * 1024]);
    });

    test('a failed upload reports the chunks already stored', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { id: 'm1' }))
            .mockResolvedValueOnce(jsonResponse(403, { message: 'Missing Access' }));
        const storage = new DiscordFileStorage(WEBHOOK);
        storage.chunkSize = 4;
        const error = await storage.upload(new Blob(['12345678']), 7).catch((caught) => caught);
        expect(error.uploadedMessageIds).toEqual(['m1']);
        expect(error).not.toBeInstanceOf(PayloadTooLargeError);
    });
});

describe('Disbox server API', () => {
    test('reads ids from both the current (JSON) and the original (text) server', async () => {
        fetchMock.mockResolvedValueOnce(new Response('5', { headers: { 'Content-Type': 'application/json' } }));
        fetchMock.mockResolvedValueOnce(new Response('6', { headers: { 'Content-Type': 'text/html' } }));
        const api = new ServerApi('https://server.test');
        expect(await api.createFile('u', { name: 'a', type: 'file' })).toBe(5);
        expect(await api.createFile('u', { name: 'b', type: 'file' })).toBe(6);
        expect(fetchMock.mock.calls[0][0]).toBe('https://server.test/files/create/u');
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ name: 'a', type: 'file' });
    });

    test('shows JSON error messages but never raw error bodies', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(409, { error: 'An item with this name already exists in this folder' }));
        fetchMock.mockResolvedValueOnce(jsonResponse(500, { errno: 1, code: 'SQLITE_ERROR' }));
        const api = new ServerApi('https://server.test');
        await expect(api.updateFile('u', 1, { name: 'x' })).rejects.toMatchObject({ status: 409, message: 'An item with this name already exists in this folder' });
        await expect(api.updateFile('u', 1, { name: 'x' })).rejects.toThrow('The Disbox server returned an error (500).');
    });

    test('retries rate-limited requests, but never retries a create that may have been stored', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(429, { error: 'Too many requests' }, { 'Retry-After': '2' }))
            .mockResolvedValueOnce(new Response('7'));
        const api = new ServerApi('https://server.test');
        expect(await api.createFile('u', { name: 'a', type: 'file' })).toBe(7);

        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        await expect(api.createFile('u', { name: 'b', type: 'file' })).rejects.toThrow(/Could not reach/);
        expect(fetchMock).toHaveBeenCalledTimes(3);

        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(jsonResponse(200, { children: {} }));
        expect(await api.getFileTree('u')).toEqual({ children: {} });
    });
});

describe('attachment downloads', () => {
    test('only Discord attachment origins are allowed', () => {
        expect(isAllowedAttachmentUrl('https://cdn.discordapp.com/attachments/1/2/a')).toBe(true);
        expect(isAllowedAttachmentUrl('https://media.discordapp.net:443/attachments/1/2/a')).toBe(true);
        for (const url of ['http://cdn.discordapp.com/a', 'https://cdn.discordapp.com.evil.example/a', 'https://evil.example/?https://cdn.discordapp.com/', 'javascript:alert(1)', 'data:text/plain,x', 'not a url']) {
            expect(isAllowedAttachmentUrl(url)).toBe(false);
        }
    });

    test('without the extension, the proxy is used and HTTP errors are reported', async () => {
        fetchMock.mockResolvedValueOnce(new Response('chunk'));
        const blob = await fetchAttachment('https://cdn.discordapp.com/attachments/1/2/a?ex=1');
        expect(await blob.text()).toBe('chunk');
        expect(fetchMock.mock.calls[0][0]).toBe(`https://api.allorigins.win/raw?url=${encodeURIComponent('https://cdn.discordapp.com/attachments/1/2/a?ex=1')}`);

        fetchMock.mockResolvedValueOnce(new Response('This content is no longer available.', { status: 404 }));
        await expect(fetchAttachment('https://cdn.discordapp.com/attachments/1/2/a')).rejects.toThrow(/expire/);
        await expect(fetchAttachment('https://evil.example/a')).rejects.toThrow(/does not point to a Discord attachment/);
    });

    test('a download that does not match the file size is aborted', async () => {
        const writer = { write: vi.fn(async () => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
        async function* chunks() {
            yield new Blob(['short']);
        }
        await expect(writeChunks(chunks(), writer, { expectedSize: 100 })).rejects.toThrow(/does not match the file size/);
        expect(writer.abort).toHaveBeenCalled();
        expect(writer.close).not.toHaveBeenCalled();
    });
});
