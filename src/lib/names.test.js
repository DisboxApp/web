import { describe, expect, test } from 'vitest';
import { getAvailableName, sanitizeName, validateName } from './names.js';

describe('names', () => {
    test('rejects the names the server rejects', () => {
        for (const name of ['', '   ', 'a/b', 'nul\0l', '.', '..', '__proto__', 'x'.repeat(1025)]) {
            expect(validateName(name)).not.toBeNull();
        }
        for (const name of ['constructor', ' spaced ', '...', 'ünïcødé 🎉.txt', 'x'.repeat(1024)]) {
            expect(validateName(name)).toBeNull();
        }
    });

    test('finds the next free name and keeps the extension', () => {
        const taken = new Set(['report.pdf', 'report (1).pdf', 'New Folder', '.env']);
        const isTaken = (name) => taken.has(name);
        expect(getAvailableName('report.pdf', isTaken)).toBe('report (2).pdf');
        expect(getAvailableName('New Folder', isTaken)).toBe('New Folder (1)');
        expect(getAvailableName('.env', isTaken)).toBe('.env (1)');
        expect(getAvailableName('free.txt', isTaken)).toBe('free.txt');
    });

    test('turns any local name into a valid one', () => {
        expect(sanitizeName('a/b')).toBe('a_b');
        expect(sanitizeName('..')).toBe('_..');
        expect(sanitizeName('')).toBe('Untitled');
        expect(getAvailableName('__proto__', () => false)).toBe('___proto__');
    });
});
