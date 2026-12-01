// Build-time configuration. Every value can be overridden with a Vite environment variable
// (for example in `.env.local`) so forks and local setups do not need code changes.

function withoutTrailingSlash(url) {
    return url.replace(/\/+$/, '');
}

/** Base URL of the Disbox metadata server. */
export const SERVER_URL = withoutTrailingSlash(import.meta.env.VITE_SERVER_URL || 'https://disbox-server.fly.dev');

/** Base URL of the Discord API used for webhook calls (kept unversioned, as before). */
export const DISCORD_API_URL = withoutTrailingSlash(import.meta.env.VITE_DISCORD_API_URL || 'https://discordapp.com/api');

/** Chrome Web Store ID of the official Disbox extension. Unpacked builds get a different ID. */
export const EXTENSION_ID = import.meta.env.VITE_EXTENSION_ID || 'jklpfhklkhbfgeencifbmkoiaokeieah';

export const EXTENSION_STORE_URL = 'https://chromewebstore.google.com/detail/disboxdownloader/jklpfhklkhbfgeencifbmkoiaokeieah';

/**
 * Public CORS proxy used to download attachments when the extension is not installed.
 * The proxy operator can see the downloaded data, which is disclosed in the UI.
 */
export const PROXY_URL = 'https://api.allorigins.win/raw?url=';

/** Origins that serve Discord attachments. Downloads are refused for any other origin. */
export const ATTACHMENT_ORIGINS = ['https://cdn.discordapp.com', 'https://media.discordapp.net'];

export const SOURCE_CODE_URL = 'https://github.com/DisboxApp/web';
