// Discord webhook URLs are the Disbox "account": the server only sees a SHA-256 hash of the URL.

import { sha256 } from 'js-sha256';

const DISCORD_DOMAINS = ['discord.com', 'discordapp.com'];
const WEBHOOK_PATH = /^\/api(?:\/v\d+)?\/webhooks\/(\d+)\/([\w-]+)\/?$/;

function isDiscordHostname(hostname) {
    // Exact or dot-prefixed match against known registrable domains (covers canary. and ptb.).
    return DISCORD_DOMAINS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

/**
 * Checks a webhook URL typed by the user.
 * The value is returned trimmed but otherwise unchanged, because the exact URL is the account identity.
 * @param {string} input
 * @returns {{ url: string } | { error: string }}
 */
export function parseWebhookUrl(input) {
    const value = String(input ?? '').trim();
    if (value === '') {
        return { error: 'Paste the webhook URL you copied from Discord.' };
    }
    if (!URL.canParse(value)) {
        return { error: 'This is not a valid URL. Copy it again with the "Copy Webhook URL" button in Discord.' };
    }
    const url = new URL(value);
    if (url.protocol !== 'https:' || !isDiscordHostname(url.hostname) || !WEBHOOK_PATH.test(url.pathname)) {
        return { error: 'This is not a Discord webhook URL. It should look like https://discord.com/api/webhooks/123…/abc…' };
    }
    return { url: value };
}

/**
 * Extracts the webhook ID and token from a stored webhook URL.
 * @param {string} webhookUrl
 */
export function getWebhookCredentials(webhookUrl) {
    try {
        const match = new URL(webhookUrl.trim()).pathname.match(/\/webhooks\/(\d+)\/([^/]+)/);
        if (match) {
            return { id: match[1], token: match[2] };
        }
    } catch {
        // Fall through to the original parsing below.
    }
    const parts = webhookUrl.split('/');
    return { id: parts.at(-2), token: parts.at(-1) };
}

/**
 * Lists the user IDs a webhook URL may own data under. Discord moved webhooks from
 * discordapp.com to discord.com, so older data is stored under the discordapp.com hash.
 * The derivation must stay byte-identical to keep existing data reachable.
 * @param {string} webhookUrl the URL exactly as stored
 */
export function getUserIdCandidates(webhookUrl) {
    const url = new URL(webhookUrl);
    return DISCORD_DOMAINS.map((hostname) => {
        url.hostname = hostname;
        return { hostname, userId: sha256(url.href) };
    });
}

/**
 * Picks the file tree to open among the candidates returned by the server.
 * A tree that has files wins over an empty one; otherwise the discord.com tree is used,
 * which is the tree earlier versions always opened.
 * @param {{ hostname: string, userId: string, tree: { children?: object } }[]} candidates
 */
export function chooseFileTree(candidates) {
    const nonEmpty = candidates.filter(({ tree }) => Object.keys(tree?.children ?? {}).length > 0);
    const chosen = nonEmpty.length === 1 ? nonEmpty[0] : candidates[0];
    return { ...chosen, alternatives: nonEmpty.filter((candidate) => candidate !== chosen) };
}
