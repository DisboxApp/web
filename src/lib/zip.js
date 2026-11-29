// Minimal streaming ZIP writer used to download folders.
// Entries are stored without compression (files are usually already compressed and this keeps
// memory use flat), names are UTF-8, sizes and CRC-32 follow each entry in a data descriptor so
// nothing has to be buffered, and ZIP64 records are written when sizes or offsets need them.

const encoder = new TextEncoder();

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[n] = c >>> 0;
    }
    return table;
})();

/**
 * Updates a CRC-32 with more bytes (start with 0).
 * @param {Uint8Array} bytes
 * @param {number} [crc]
 */
export function crc32(bytes, crc = 0) {
    let c = (crc ^ 0xffffffff) >>> 0;
    for (let index = 0; index < bytes.length; index++) {
        c = CRC_TABLE[(c ^ bytes[index]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

const MAX_32 = 0xffffffff;
const MAX_16 = 0xffff;
const FLAG_DATA_DESCRIPTOR = 0x0008;
const FLAG_UTF8 = 0x0800;
const VERSION_DEFAULT = 20;
const VERSION_ZIP64 = 45;

function toDosDateTime(date) {
    const valid = date instanceof Date && !Number.isNaN(date.getTime()) && date.getFullYear() >= 1980;
    const d = valid ? date : new Date(1980, 0, 1);
    return {
        time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
        date: ((Math.min(d.getFullYear(), 2107) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
    };
}

class ByteWriter {
    constructor(length) {
        this.bytes = new Uint8Array(length);
        this.view = new DataView(this.bytes.buffer);
        this.offset = 0;
    }

    u16(value) { this.view.setUint16(this.offset, value, true); this.offset += 2; return this; }
    u32(value) { this.view.setUint32(this.offset, value >>> 0, true); this.offset += 4; return this; }
    u64(value) { this.view.setBigUint64(this.offset, BigInt(value), true); this.offset += 8; return this; }
    raw(bytes) { this.bytes.set(bytes, this.offset); this.offset += bytes.length; return this; }
}

/**
 * Makes a ZIP-safe relative path segment out of a Disbox name: path separators and
 * dot segments would let an archive extract outside of its folder.
 * @param {string} name
 */
export function toZipSegment(name) {
    // eslint-disable-next-line no-control-regex
    let segment = String(name).replace(/[\\/\u0000-\u001f]/g, '_');
    if (segment === '' || segment === '.' || segment === '..') {
        segment = `_${segment}`;
    }
    return segment;
}

export class ZipWriter {
    /**
     * @param {{ write(chunk: Uint8Array): Promise<void> }} writer destination (for example a WritableStream writer)
     * @param {{ zip64Threshold?: number }} [options] tests lower the threshold to exercise ZIP64 records
     */
    constructor(writer, { zip64Threshold = MAX_32 } = {}) {
        this.writer = writer;
        this.threshold = zip64Threshold;
        this.offset = 0;
        this.entries = [];
        this.closed = false;
    }

    async #write(bytes) {
        await this.writer.write(bytes);
        this.offset += bytes.length;
    }

    /**
     * @param {string} path folder path inside the archive, without trailing slash
     * @param {{ lastModified?: Date }} [options]
     */
    async addDirectory(path, { lastModified } = {}) {
        const entry = this.#createEntry(`${path}/`, { lastModified, zip64: false, directory: true });
        await this.#writeLocalHeader(entry);
        entry.crc = 0;
        entry.size = 0;
        this.entries.push(entry);
    }

    /**
     * @param {string} path file path inside the archive
     * @param {{ size?: number | null, lastModified?: Date }} options size from metadata (null if unknown)
     * @param {AsyncIterable<Blob | Uint8Array> | Iterable<Blob | Uint8Array>} chunks
     */
    async addFile(path, { size = null, lastModified } = {}, chunks) {
        const knownSize = Number.isSafeInteger(size) && size >= 0;
        const entry = this.#createEntry(path, { lastModified, zip64: !knownSize || size >= this.threshold, directory: false });
        await this.#writeLocalHeader(entry);
        let crc = 0;
        let written = 0;
        for await (const chunk of chunks) {
            const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(await chunk.arrayBuffer());
            crc = crc32(bytes, crc);
            written += bytes.length;
            await this.#write(bytes);
        }
        if (knownSize && written !== size) {
            throw new Error(`"${path}" has ${written} bytes instead of ${size}.`);
        }
        if (!entry.zip64 && written >= this.threshold) {
            throw new Error(`"${path}" is larger than expected.`);
        }
        entry.crc = crc;
        entry.size = written;
        const descriptor = new ByteWriter(entry.zip64 ? 24 : 16).u32(0x08074b50).u32(crc);
        if (entry.zip64) {
            descriptor.u64(written).u64(written);
        } else {
            descriptor.u32(written).u32(written);
        }
        await this.#write(descriptor.bytes);
        this.entries.push(entry);
    }

    /** Writes the central directory. The underlying writer is left open. */
    async close() {
        if (this.closed) {
            return;
        }
        this.closed = true;
        const centralDirectoryOffset = this.offset;
        for (const entry of this.entries) {
            await this.#write(this.#centralDirectoryHeader(entry));
        }
        const centralDirectorySize = this.offset - centralDirectoryOffset;
        const count = this.entries.length;
        const needsZip64 = count >= MAX_16 || centralDirectoryOffset >= this.threshold || centralDirectorySize >= this.threshold;
        if (needsZip64) {
            const zip64EndOffset = this.offset;
            const record = new ByteWriter(56 + 20)
                .u32(0x06064b50).u64(44).u16(VERSION_ZIP64).u16(VERSION_ZIP64).u32(0).u32(0)
                .u64(count).u64(count).u64(centralDirectorySize).u64(centralDirectoryOffset)
                .u32(0x07064b50).u32(0).u64(zip64EndOffset).u32(1);
            await this.#write(record.bytes);
        }
        const end = new ByteWriter(22)
            .u32(0x06054b50).u16(0).u16(0)
            .u16(needsZip64 ? MAX_16 : count).u16(needsZip64 ? MAX_16 : count)
            .u32(needsZip64 ? MAX_32 : centralDirectorySize).u32(needsZip64 ? MAX_32 : centralDirectoryOffset)
            .u16(0);
        await this.#write(end.bytes);
    }

    #createEntry(path, { lastModified, zip64, directory }) {
        if (this.closed) {
            throw new Error('The archive is already closed.');
        }
        return {
            nameBytes: encoder.encode(path),
            dos: toDosDateTime(lastModified),
            zip64,
            directory,
            // Folders have no data, so they do not need a data descriptor.
            flags: directory ? FLAG_UTF8 : FLAG_DATA_DESCRIPTOR | FLAG_UTF8,
            offset: this.offset,
            crc: 0,
            size: 0,
        };
    }

    async #writeLocalHeader(entry) {
        const extraLength = entry.zip64 ? 20 : 0;
        const header = new ByteWriter(30 + entry.nameBytes.length + extraLength)
            .u32(0x04034b50)
            .u16(entry.zip64 ? VERSION_ZIP64 : VERSION_DEFAULT)
            .u16(entry.flags)
            .u16(0)
            .u16(entry.dos.time).u16(entry.dos.date)
            .u32(0)
            .u32(entry.zip64 ? MAX_32 : 0).u32(entry.zip64 ? MAX_32 : 0)
            .u16(entry.nameBytes.length).u16(extraLength)
            .raw(entry.nameBytes);
        if (entry.zip64) {
            // Sizes are unknown here; they are written in the data descriptor.
            header.u16(0x0001).u16(16).u64(0).u64(0);
        }
        await this.#write(header.bytes);
    }

    #centralDirectoryHeader(entry) {
        const offsetNeedsZip64 = entry.offset >= this.threshold;
        const extraLength = (entry.zip64 || offsetNeedsZip64 ? 4 : 0) + (entry.zip64 ? 16 : 0) + (offsetNeedsZip64 ? 8 : 0);
        const version = extraLength > 0 ? VERSION_ZIP64 : VERSION_DEFAULT;
        const header = new ByteWriter(46 + entry.nameBytes.length + extraLength)
            .u32(0x02014b50)
            .u16(version).u16(version)
            .u16(entry.flags)
            .u16(0)
            .u16(entry.dos.time).u16(entry.dos.date)
            .u32(entry.crc)
            .u32(entry.zip64 ? MAX_32 : entry.size).u32(entry.zip64 ? MAX_32 : entry.size)
            .u16(entry.nameBytes.length).u16(extraLength).u16(0)
            .u16(0).u16(0)
            .u32(entry.directory ? 0x10 : 0)
            .u32(offsetNeedsZip64 ? MAX_32 : entry.offset)
            .raw(entry.nameBytes);
        if (extraLength > 0) {
            header.u16(0x0001).u16(extraLength - 4);
            if (entry.zip64) {
                header.u64(entry.size).u64(entry.size);
            }
            if (offsetNeedsZip64) {
                header.u64(entry.offset);
            }
        }
        return header.bytes;
    }
}
