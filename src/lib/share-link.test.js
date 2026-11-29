import { describe, expect, test } from 'vitest';
import {
    buildShareLink,
    decodeAttachmentUrls,
    decodeLegacyAttachmentUrls,
    encodeAttachmentUrls,
    parseShareLink,
} from './share-link.js';

// Produced by the code of the currently deployed web client (pako 2.1.0 deflate + btoa).
const LEGACY_FIXTURE = {
    urls: [
        'https://cdn.discordapp.com/attachments/111/222/5_0?ex=6650a1b2&is=664f5032&hm=abc123&',
        'https://cdn.discordapp.com/attachments/111/333/5_1?ex=6650a1b3&is=664f5033&hm=def456&',
    ],
    hash: 'eJyVzDEOwyAMAMC_MDBVMbYDQ6WoD4mqihgiMpCg4qHPb7pl7XbTzaaotn4HkLQPaetyvFNsbZCjQlSNUmretQMiAhGBf7lH_kwheBdxIbv10~PqHZMtdYqLILE1t39eZj5fvLx8efn3pryOPljz_AKxwDaJ',
    legacyParam: 'WyJodHRwczovL2Nkbi5kaXNjb3JkYXBwLmNvbS9hdHRhY2htZW50cy8xMTEvMjIyLzVfMD9leD02NjUwYTFiMiZpcz02NjRmNTAzMiZobT1hYmMxMjMmIiwiaHR0cHM6Ly9jZG4uZGlzY29yZGFwcC5jb20vYXR0YWNobWVudHMvMTExLzMzMy81XzE_ZXg9NjY1MGExYjMmaXM9NjY0ZjUwMzMmaG09ZGVmNDU2JiJd',
};

describe('share links', () => {
    test('links created by the deployed client still decode', async () => {
        expect(await decodeAttachmentUrls(`#${LEGACY_FIXTURE.hash}`)).toEqual(LEGACY_FIXTURE.urls);
        expect(decodeLegacyAttachmentUrls(LEGACY_FIXTURE.legacyParam)).toEqual(LEGACY_FIXTURE.urls);
    });

    test('new links use the same alphabet and round-trip', async () => {
        const encoded = await encodeAttachmentUrls(LEGACY_FIXTURE.urls);
        expect(encoded).toMatch(/^[A-Za-z0-9~_-]+$/);
        expect(await decodeAttachmentUrls(encoded)).toEqual(LEGACY_FIXTURE.urls);
    });

    test('large files with many chunks do not overflow the call stack', async () => {
        // Random-looking URLs compress poorly, so the payload is several hundred kilobytes.
        const urls = Array.from({ length: 5000 }, (_, index) => `https://cdn.discordapp.com/attachments/1/${index}/${Math.random().toString(36).slice(2)}_${index}?ex=${(index * 7919).toString(16)}`);
        const encoded = await encodeAttachmentUrls(urls);
        expect(encoded.length).toBeGreaterThan(65_536);
        expect(await decodeAttachmentUrls(encoded)).toEqual(urls);
    });

    test('file names are encoded so that "&", "#", "+" and spaces survive', async () => {
        const name = 'Q&A #1 + notes (final).txt';
        const link = await buildShareLink({ appUrl: 'https://disboxapp.github.io/web/', name, size: 42, urls: LEGACY_FIXTURE.urls });
        expect(link.startsWith('https://disboxapp.github.io/web/file/?name=')).toBe(true);
        const url = new URL(link);
        const parsed = await parseShareLink(url.searchParams, url.hash);
        expect(parsed).toEqual({ name, size: 42, urls: LEGACY_FIXTURE.urls });
    });

    test('incomplete or malformed links are rejected', async () => {
        expect(await parseShareLink(new URLSearchParams('name=a.txt'), '#abc')).toBeNull();
        expect(await parseShareLink(new URLSearchParams('name=a.txt&size=1'), '')).toBeNull();
        await expect(parseShareLink(new URLSearchParams('name=a.txt&size=1'), '#bm90LWRlZmxhdGVk')).rejects.toThrow();
        await expect(decodeAttachmentUrls(await encodeAttachmentUrls({ not: 'a list' }))).rejects.toThrow(/list of download URLs/);
    });

    test('an invalid size is reported as unknown instead of breaking the page', async () => {
        const params = new URLSearchParams({ name: 'a', size: 'abc' });
        expect((await parseShareLink(params, `#${LEGACY_FIXTURE.hash}`)).size).toBeNull();
    });
});
