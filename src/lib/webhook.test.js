import { describe, expect, test } from 'vitest';
import { chooseFileTree, getUserIdCandidates, getWebhookCredentials, parseWebhookUrl } from './webhook.js';

describe('user ID derivation', () => {
    // Expected values computed with js-sha256 0.9.0 and the original DisboxFileManager.create code.
    test.each([
        ['https://discord.com/api/webhooks/123456789012345678/AbC-dEf_123',
            '7023294880ba13e7ab1dd0a787c621c03c5aa6bd84b773de60a6dfed7daf7338',
            '264bb03fb369f9c9ccaeea8c8d4b58b08f614045432ff7c74fe7eead763ff635'],
        ['https://discordapp.com/api/webhooks/1/tok',
            'cfaf4f3eda39c86187ff30e9396524cda1fb4f9777e56585a6ad7aa5d455d893',
            'd9f1b0e5c85779179167765627460709025b64aa9dfc8d462579f705439cee9a'],
        [' https://canary.discord.com/api/webhooks/42/t0k3n ',
            '4bc7d343c546ab280bcd60cc417642af011944c661565bf5194b821e149dc418',
            '20441d818dfb966d4c726f9581e7a55bfbf75b58de280a0d2659cfffd73bf1d0'],
    ])('%j keeps the same user IDs', (stored, discordHash, discordappHash) => {
        expect(getUserIdCandidates(stored)).toEqual([
            { hostname: 'discord.com', userId: discordHash },
            { hostname: 'discordapp.com', userId: discordappHash },
        ]);
    });
});

describe('file tree selection', () => {
    const empty = { children: {} };
    const withFiles = { children: { 'a.txt': { id: 1 } } };
    const candidates = (first, second) => [
        { hostname: 'discord.com', userId: 'new', tree: first },
        { hostname: 'discordapp.com', userId: 'old', tree: second },
    ];

    test('legacy users whose files are under the discordapp.com hash get their files', () => {
        expect(chooseFileTree(candidates(empty, withFiles)).userId).toBe('old');
    });

    test('otherwise the discord.com tree is used, as before', () => {
        expect(chooseFileTree(candidates(empty, empty)).userId).toBe('new');
        expect(chooseFileTree(candidates(withFiles, empty)).userId).toBe('new');
        const both = chooseFileTree(candidates(withFiles, withFiles));
        expect(both.userId).toBe('new');
        expect(both.alternatives.map((tree) => tree.userId)).toEqual(['old']);
    });
});

describe('webhook URL input', () => {
    test.each([
        'https://discord.com/api/webhooks/123456789012345678/AbC-dEf_123',
        'https://discordapp.com/api/webhooks/1/tok',
        'https://canary.discord.com/api/webhooks/1/tok',
        'https://ptb.discord.com/api/v10/webhooks/1/tok',
        '  https://discord.com/api/webhooks/1/tok/  ',
    ])('accepts %j', (input) => {
        expect(parseWebhookUrl(input)).toEqual({ url: input.trim() });
    });

    test.each([
        ['', /Paste/],
        ['not a url', /not a valid URL/],
        ['http://discord.com/api/webhooks/1/tok', /not a Discord webhook/],
        ['https://discord.com.evil.example/api/webhooks/1/tok', /not a Discord webhook/],
        ['https://evil-discord.com/api/webhooks/1/tok', /not a Discord webhook/],
        ['https://discord.com/channels/1/2', /not a Discord webhook/],
        ['https://discord.com/api/webhooks/1', /not a Discord webhook/],
    ])('rejects %j', (input, message) => {
        expect(parseWebhookUrl(input).error).toMatch(message);
    });

    test('credentials come from the URL path, with the original parsing as fallback', () => {
        expect(getWebhookCredentials('https://discord.com/api/webhooks/123/abc')).toEqual({ id: '123', token: 'abc' });
        expect(getWebhookCredentials('https://discord.com/api/webhooks/123/abc/?wait=1')).toEqual({ id: '123', token: 'abc' });
        expect(getWebhookCredentials('garbage/123/abc')).toEqual({ id: '123', token: 'abc' });
    });
});
