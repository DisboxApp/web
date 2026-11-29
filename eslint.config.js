import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

export default defineConfig([
    globalIgnores(['build', 'node_modules']),
    {
        files: ['**/*.{js,jsx}'],
        extends: [js.configs.recommended, reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            globals: globals.browser,
            parserOptions: { ecmaFeatures: { jsx: true } },
        },
        rules: {
            eqeqeq: 'error',
            'no-var': 'error',
            'prefer-const': 'error',
        },
    },
    {
        // The entry point renders the app; it is not a hot-reloaded component module.
        files: ['src/main.jsx'],
        rules: { 'react-refresh/only-export-components': 'off' },
    },
    {
        files: ['vite.config.js', 'eslint.config.js', '**/*.test.{js,jsx}'],
        languageOptions: { globals: globals.node },
    },
]);
