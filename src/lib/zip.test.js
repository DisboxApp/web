import { crc32 as nodeCrc32 } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { crc32, toZipSegment, ZipWriter } from './zip.js';

function collectingWriter() {
    const chunks = [];
    return {
        chunks,
        async write(chunk) {
            chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(await chunk.arrayBuffer()));
        },
        bytes() {
            return Buffer.concat(this.chunks);
        },
    };
}

/** Reads an archive through its central directory, like extraction tools do. */
function readZip(buffer) {
    const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    const endOffset = buffer.length - 22;
    expect(view.getUint32(endOffset, true)).toBe(0x06054b50);
    let count = view.getUint16(endOffset + 10, true);
    let cdOffset = view.getUint32(endOffset + 16, true);
    if (cdOffset === 0xffffffff) {
        const locator = endOffset - 20;
        expect(view.getUint32(locator, true)).toBe(0x07064b50);
        const record = Number(view.getBigUint64(locator + 8, true));
        expect(view.getUint32(record, true)).toBe(0x06064b50);
        count = Number(view.getBigUint64(record + 32, true));
        cdOffset = Number(view.getBigUint64(record + 48, true));
    }
    const entries = [];
    let position = cdOffset;
    for (let index = 0; index < count; index++) {
        expect(view.getUint32(position, true)).toBe(0x02014b50);
        const flags = view.getUint16(position + 8, true);
        const crc = view.getUint32(position + 16, true);
        let size = view.getUint32(position + 24, true);
        const nameLength = view.getUint16(position + 28, true);
        const extraLength = view.getUint16(position + 30, true);
        let offset = view.getUint32(position + 42, true);
        const name = new TextDecoder().decode(buffer.subarray(position + 46, position + 46 + nameLength));
        let extra = position + 46 + nameLength;
        if (extraLength > 0) {
            expect(view.getUint16(extra, true)).toBe(0x0001);
            extra += 4;
            if (size === 0xffffffff) {
                size = Number(view.getBigUint64(extra, true));
                extra += 16;
            }
            if (offset === 0xffffffff) {
                offset = Number(view.getBigUint64(extra, true));
            }
        }
        expect(view.getUint32(offset, true)).toBe(0x04034b50);
        const localNameLength = view.getUint16(offset + 26, true);
        const localExtraLength = view.getUint16(offset + 28, true);
        const dataStart = offset + 30 + localNameLength + localExtraLength;
        const data = buffer.subarray(dataStart, dataStart + size);
        entries.push({ name, flags, crc, size, data });
        position += 46 + nameLength + extraLength + view.getUint16(position + 32, true);
    }
    return entries;
}

describe('ZIP writer', () => {
    test('CRC-32 matches zlib', () => {
        const bytes = new TextEncoder().encode('The quick brown fox jumps over the lazy dog');
        expect(crc32(bytes)).toBe(nodeCrc32(bytes));
        expect(crc32(bytes.subarray(10), crc32(bytes.subarray(0, 10)))).toBe(nodeCrc32(bytes));
    });

    test.each([
        ['classic records', undefined],
        ['ZIP64 records', 1],
    ])('writes readable archives with %s', async (_, zip64Threshold) => {
        const output = collectingWriter();
        const zip = new ZipWriter(output, { zip64Threshold });
        const first = new TextEncoder().encode('hello ');
        const second = new Blob(['wörld 🎉']);
        await zip.addDirectory('Photos');
        await zip.addFile('Photos/notes.txt', { size: first.length + second.size, lastModified: new Date(2024, 4, 3, 10, 20, 30) }, [first, second]);
        await zip.addFile('empty.bin', { size: 0 }, []);
        await zip.addFile('unknown size.txt', { size: null }, [new Uint8Array([1, 2, 3])]);
        await zip.close();

        const entries = readZip(output.bytes());
        expect(entries.map((entry) => entry.name)).toEqual(['Photos/', 'Photos/notes.txt', 'empty.bin', 'unknown size.txt']);
        const notes = entries[1];
        expect(new TextDecoder().decode(notes.data)).toBe('hello wörld 🎉');
        expect(notes.crc).toBe(nodeCrc32(notes.data));
        expect(notes.flags & 0x0808).toBe(0x0808);
        expect(entries[0].flags & 0x0008).toBe(0);
        expect(entries[2].size).toBe(0);
        expect([...entries[3].data]).toEqual([1, 2, 3]);
    });

    test('refuses data that does not match the expected size', async () => {
        const zip = new ZipWriter(collectingWriter());
        await expect(zip.addFile('a.txt', { size: 5 }, [new Uint8Array(3)])).rejects.toThrow(/3 bytes instead of 5/);
    });

    test('names cannot escape the archive folder', () => {
        expect(toZipSegment('../../etc')).toBe('.._.._etc');
        expect(toZipSegment('..')).toBe('_..');
        expect(toZipSegment('a\\b/c')).toBe('a_b_c');
        expect(toZipSegment('')).toBe('_');
    });
});
