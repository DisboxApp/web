import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const DEFAULT_SERVER_URL = 'https://disbox-server.fly.dev';
const DEFAULT_DISCORD_API_URL = 'https://discordapp.com/api';
const PROXY_ORIGIN = 'https://api.allorigins.win';
const FONT_ORIGIN = 'https://fonts.cdnfonts.com';

/**
 * GitHub Pages cannot send response headers, so the Content Security Policy is added to the
 * built index.html as a <meta> tag (right after <meta charset>, before any other element).
 * It is not added in development because the dev server injects inline scripts for hot reload.
 */
function contentSecurityPolicy(env) {
    const connectSources = new Set([
        "'self'",
        new URL(env.VITE_SERVER_URL || DEFAULT_SERVER_URL).origin,
        new URL(env.VITE_DISCORD_API_URL || DEFAULT_DISCORD_API_URL).origin,
        PROXY_ORIGIN,
    ]);
    const policy = [
        "default-src 'self'",
        "script-src 'self'",
        // MUI (emotion) injects <style> elements at runtime.
        `style-src 'self' 'unsafe-inline' ${FONT_ORIGIN}`,
        `font-src 'self' ${FONT_ORIGIN}`,
        "img-src 'self' data:",
        `connect-src ${[...connectSources].join(' ')}`,
        "manifest-src 'self'",
        "worker-src 'none'",
        "frame-src 'none'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "require-trusted-types-for 'script'",
        "trusted-types 'none'",
    ].join('; ');
    return {
        name: 'disbox-content-security-policy',
        apply: 'build',
        transformIndexHtml: {
            order: 'post',
            handler(html) {
                const charset = '<meta charset="utf-8" />';
                if (!html.includes(charset)) {
                    throw new Error('index.html must start its <head> with <meta charset="utf-8" />');
                }
                return html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
            },
        },
    };
}

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), 'VITE_');
    return {
        // The app is served from https://disboxapp.github.io/web/.
        base: env.VITE_BASE_PATH || '/web/',
        plugins: [react(), contentSecurityPolicy(env)],
        build: {
            // Kept as "build" so the existing `gh-pages -d build` deployment works unchanged.
            outDir: 'build',
            // The file manager chunk contains MUI X DataGrid (~700 kB); it is only loaded once signed in.
            chunkSizeWarningLimit: 800,
        },
        test: {
            environment: 'node',
            include: ['src/**/*.test.{js,jsx}'],
        },
    };
});
