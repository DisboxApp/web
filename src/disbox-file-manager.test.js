import { describe, expect, test, vi } from 'vitest';
import DisboxFileManager, { PartialFailureError } from './disbox-file-manager.js';

/** In-memory stand-in for the Disbox server, with the same tree format. */
function fakeServer(rows = []) {
    let nextId = Math.max(0, ...rows.map((row) => row.id)) + 1;
    const table = new Map(rows.map((row) => [row.id, { ...row }]));
    const calls = [];
    return {
        table,
        calls,
        async getFileTree() {
            const tree = { children: {} };
            const nodes = new Map([...table.values()].map((row) => [row.id, { ...row, ...(row.type === 'directory' ? { children: {} } : {}) }]));
            for (const node of nodes.values()) {
                const parent = node.parent_id === null ? tree : nodes.get(node.parent_id);
                if (parent) {
                    parent.children[node.name] = node;
                }
            }
            return JSON.parse(JSON.stringify(tree));
        },
        async createFile(userId, file) {
            calls.push(['create', JSON.parse(JSON.stringify(file))]);
            const id = nextId++;
            table.set(id, { id, parent_id: null, size: null, content: null, ...file });
            return id;
        },
        async updateFile(userId, id, changes) {
            calls.push(['update', id, { ...changes }]);
            Object.assign(table.get(id), changes);
        },
        async deleteFile(userId, id) {
            calls.push(['delete', id]);
            table.delete(id);
        },
    };
}

function fakeStorage() {
    const messages = new Map();
    let nextId = 1;
    return {
        messages,
        upload: vi.fn(async (file, prefix, onProgress) => {
            const id = `msg${nextId++}`;
            messages.set(id, file);
            onProgress?.(file.size, file.size);
            return [id];
        }),
        delete: vi.fn(async (ids) => ids.forEach((id) => messages.delete(id))),
        async* readChunks(ids) {
            for (const id of ids) {
                yield messages.get(id);
            }
        },
        getAttachmentUrls: async (ids) => ids.map((id) => `https://cdn.discordapp.com/attachments/1/${id}`),
    };
}

async function managerWith(rows) {
    const api = fakeServer(rows);
    const storage = fakeStorage();
    const manager = new DisboxFileManager('user', storage, await api.getFileTree(), { api });
    return { manager, api, storage };
}

const row = (id, parent_id, name, type = 'file', extra = {}) => ({ id, parent_id, name, type, size: type === 'file' ? 0 : null, content: type === 'file' ? '[]' : null, created_at: '2024-01-01T00:00:00.000Z', updated_at: '2024-01-01T00:00:00.000Z', ...extra });

describe('DisboxFileManager', () => {
    test('names that exist on Object.prototype are ordinary entries', async () => {
        const { manager } = await managerWith([row(1, null, 'constructor', 'directory'), row(2, 1, 'toString')]);
        expect(manager.getFile('/hasOwnProperty')).toBeNull();
        expect(manager.getFile('/constructor').type).toBe('directory');
        expect(Object.keys(manager.getChildren('/constructor'))).toEqual(['toString']);
        expect(manager.getFile('/constructor/toString').path).toBe('/constructor/toString');
    });

    test('legacy names containing "/" are reachable with path arrays', async () => {
        const { manager, api } = await managerWith([row(1, null, 'a/b', 'file', { size: 3, content: '[]' })]);
        const [child] = Object.values(manager.getChildren(''));
        expect(child.pathParts).toEqual(['a/b']);
        await manager.renameFile(child.pathParts, 'a-b');
        expect(api.calls).toContainEqual(['update', 1, expect.objectContaining({ name: 'a-b' })]);
        expect(manager.getFile('/a-b').id).toBe(1);
    });

    test('legacy rows without a name are listed under the "null" key the server gives them', async () => {
        const { manager, api } = await managerWith([row(1, null, null)]);
        const [item] = [...manager.walk('')];
        expect(item.name).toBeNull();
        // Code that needs a string name (search, labels) uses the key, as the original client did.
        expect(item.pathParts).toEqual(['null']);
        await manager.renameFile(item.pathParts, 'named.txt');
        expect(api.calls).toContainEqual(['update', 1, expect.objectContaining({ name: 'named.txt' })]);
    });

    test('rename only replaces the last path segment', async () => {
        const { manager } = await managerWith([row(1, null, 'x', 'directory'), row(2, 1, 'x')]);
        const renamed = await manager.renameFile('/x/x', 'y');
        expect(renamed.path).toBe('/x/y');
        await expect(manager.renameFile('/x/y', 'a/b')).rejects.toThrow('Name cannot contain "/".');
    });

    test('moving to the root sends parent_id null and rejects cycles and duplicates', async () => {
        const { manager, api } = await managerWith([
            row(1, null, 'A', 'directory'), row(2, 1, 'B', 'directory'), row(3, 2, 'f.txt'), row(4, null, 'f.txt'),
        ]);
        await expect(manager.moveFile('/A', '/A/B')).rejects.toThrow(/into itself/);
        await expect(manager.moveFile('/A/B/f.txt', '')).rejects.toThrow(/already exists/);
        const moved = await manager.moveFile('/A/B', '');
        expect(moved.path).toBe('/B');
        expect(api.calls.at(-1)).toEqual(['update', 2, expect.objectContaining({ parent_id: null })]);
        expect(Object.keys(manager.getChildren('')).sort()).toEqual(['A', 'B', 'f.txt']);
        expect(await api.getFileTree()).toEqual(manager.fileTree);
    });

    test('creating at the root omits parent_id like earlier versions', async () => {
        const { manager, api } = await managerWith([]);
        await manager.createDirectory('/New Folder');
        expect(api.calls[0]).toEqual(['create', { name: 'New Folder', type: 'directory', created_at: expect.any(String), updated_at: expect.any(String) }]);
        await expect(manager.createDirectory('/New Folder')).rejects.toThrow(/already exists/);
    });

    test('non-empty folders are deleted deepest items first, with their Discord data', async () => {
        const { manager, api, storage } = await managerWith([
            row(1, null, 'A', 'directory'), row(2, 1, 'B', 'directory'), row(3, 2, 'deep.txt', 'file', { content: '["m1","m2"]' }), row(4, 1, 'top.txt', 'file', { content: '["m3"]' }),
        ]);
        await expect(manager.deleteFile('/A')).rejects.toThrow(/not empty/);
        const progress = [];
        await manager.deleteFile('/A', (done, total) => progress.push([done, total]), { recursive: true });
        const deletes = api.calls.filter(([kind]) => kind === 'delete').map(([, id]) => id);
        expect(deletes.indexOf(3)).toBeLessThan(deletes.indexOf(2));
        expect(deletes.indexOf(2)).toBeLessThan(deletes.indexOf(1));
        expect(deletes.at(-1)).toBe(1);
        expect(storage.delete.mock.calls.map(([ids]) => ids).flat().sort()).toEqual(['m1', 'm2', 'm3']);
        expect(progress.at(-1)).toEqual([7, 7]);
        expect(manager.getChildren('')).toEqual({});
    });

    test('Discord cleanup failures are reported after the items are gone', async () => {
        const { manager, storage } = await managerWith([row(1, null, 'a.txt', 'file', { content: '["m1"]' })]);
        storage.delete.mockRejectedValueOnce(new Error('Discord is down'));
        await expect(manager.deleteFile('/a.txt')).rejects.toBeInstanceOf(PartialFailureError);
        expect(manager.getFile('/a.txt')).toBeNull();
    });

    test('a failed upload leaves no entry and no stored chunks behind', async () => {
        const { manager, api, storage } = await managerWith([]);
        storage.upload.mockImplementationOnce(async () => {
            const error = new Error('Discord rejected the file');
            error.uploadedMessageIds = ['m9'];
            throw error;
        });
        await expect(manager.uploadFile('/a.bin', new Blob(['data']))).rejects.toThrow('Discord rejected the file');
        expect(storage.delete).toHaveBeenCalledWith(['m9']);
        expect(api.table.size).toBe(0);
        expect(manager.getFile('/a.bin')).toBeNull();
    });

    test('replacing a file saves the new data before removing the old data', async () => {
        const { manager, api, storage } = await managerWith([row(1, null, 'doc.txt', 'file', { size: 3, content: '["old"]' })]);
        storage.messages.set('old', new Blob(['old']));
        await manager.uploadFile('/doc.txt', new Blob(['new data']));
        const update = api.calls.find(([kind]) => kind === 'update');
        expect(update[2]).toMatchObject({ size: 8, content: '["msg1"]' });
        expect(storage.delete).toHaveBeenCalledWith(['old']);
        expect(storage.delete.mock.invocationCallOrder[0]).toBeGreaterThan(storage.upload.mock.invocationCallOrder[0]);
        expect(manager.getFile('/doc.txt').size).toBe(8);
    });

    test('uploading folders recreates their structure without overwriting existing items', async () => {
        const { manager } = await managerWith([row(1, null, 'Photos', 'directory')]);
        const file = (name, text) => new File([text], name);
        const created = await manager.uploadItems('', [
            { path: ['Photos', 'trip', 'a.jpg'], file: file('a.jpg', 'aaa') },
            { path: ['Photos', 'b.jpg'], file: file('b.jpg', 'bb') },
            { path: ['Photos', 'empty'] },
            { path: ['notes.txt'], file: file('notes.txt', 'n') },
        ]);
        expect(created).toEqual(['Photos (1)', 'notes.txt']);
        expect(Object.keys(manager.getChildren('/Photos (1)')).sort()).toEqual(['b.jpg', 'empty', 'trip']);
        expect(manager.getFile('/Photos (1)/trip/a.jpg').size).toBe(3);
        expect(Object.keys(manager.getChildren('/Photos'))).toEqual([]);
    });

    test('folders download as a ZIP stream', async () => {
        const { manager, storage } = await managerWith([
            row(1, null, 'A', 'directory'), row(2, 1, 'x.txt', 'file', { size: 5, content: '["m1"]' }), row(3, 1, 'broken.bin', 'file', { size: 10, content: null }),
        ]);
        storage.messages.set('m1', new Blob(['hello']));
        const chunks = [];
        const writer = { write: async (chunk) => chunks.push(chunk), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
        const result = await manager.downloadZip(['/A'], writer);
        expect(result.skipped).toEqual(['/A/broken.bin']);
        expect(writer.close).toHaveBeenCalled();
        const archive = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
        expect(archive.includes(Buffer.from('A/x.txt'))).toBe(true);
        expect(archive.includes(Buffer.from('hello'))).toBe(true);
    });

    test('create() opens the tree that actually holds the files', async () => {
        const api = { getFileTree: vi.fn(async (userId) => (userId.startsWith('d9f1') ? { children: { 'old.txt': { id: 1 } } } : { children: {} })) };
        const manager = await DisboxFileManager.create('https://discordapp.com/api/webhooks/1/tok', { api, storage: fakeStorage() });
        expect(manager.userId).toBe('d9f1b0e5c85779179167765627460709025b64aa9dfc8d462579f705439cee9a');
        expect(Object.keys(manager.getChildren(''))).toEqual(['old.txt']);
    });
});
