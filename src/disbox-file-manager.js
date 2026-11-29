// Disbox virtual file system: a metadata tree stored by the Disbox server, with file contents
// stored as Discord attachments. Paths are strings such as "/Folder/file.txt" (the root is "");
// every method also accepts an array of names, which is needed for legacy items whose names
// contain "/".

import { DiscordFileStorage } from './lib/discord.js';
import { getAvailableName, validateName } from './lib/names.js';
import { ServerApi } from './lib/server-api.js';
import { chooseFileTree, getUserIdCandidates } from './lib/webhook.js';
import { toZipSegment, ZipWriter } from './lib/zip.js';

export { downloadFromAttachmentUrls } from './lib/attachments.js';

export const FILE_DELIMITER = '/';

/** Raised when items were deleted but some of their Discord data could not be removed. */
export class PartialFailureError extends Error {
    constructor(message, errors) {
        super(message, { cause: errors[0] });
        this.name = 'PartialFailureError';
        this.errors = errors;
    }
}

// Children are plain objects keyed by name, as returned by the server. These helpers only use
// own properties, so names such as "constructor" or "__proto__" never hit Object.prototype.
function getChild(node, name) {
    const children = node?.children;
    return children && Object.hasOwn(children, name) ? children[name] : null;
}

function setChild(node, name, child) {
    node.children ??= {};
    Object.defineProperty(node.children, name, { value: child, writable: true, enumerable: true, configurable: true });
}

function removeChild(node, name) {
    if (node?.children && Object.hasOwn(node.children, name)) {
        delete node.children[name];
    }
}

function childEntries(node) {
    return node?.children ? Object.entries(node.children) : [];
}

/** @param {string | string[]} path */
export function toPathParts(path) {
    if (Array.isArray(path)) {
        return [...path];
    }
    if (typeof path !== 'string' || path === '' || path === FILE_DELIMITER) {
        return [];
    }
    return path.split(FILE_DELIMITER).slice(1);
}

/** @param {string[]} parts */
export function toPathString(parts) {
    return parts.map((part) => `${FILE_DELIMITER}${part}`).join('');
}

function isPrefix(prefix, parts) {
    return prefix.length <= parts.length && prefix.every((part, index) => part === parts[index]);
}

/** Parses the `content` column: a JSON array of Discord message IDs (null for empty uploads). */
function getMessageIds(node) {
    if (node.content === null || node.content === undefined || node.content === '') {
        return [];
    }
    const ids = JSON.parse(node.content);
    if (!Array.isArray(ids)) {
        throw new Error(`The data of "${node.name}" is unreadable.`);
    }
    return ids.map(String);
}

function toDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date;
}

class DisboxFileManager {
    /**
     * @param {string} webhookUrl the stored webhook URL
     * @param {{ api?: ServerApi, storage?: DiscordFileStorage }} [options]
     */
    static async create(webhookUrl, { api = new ServerApi(), storage } = {}) {
        const candidates = getUserIdCandidates(webhookUrl);
        const trees = await Promise.all(candidates.map(({ userId }) => api.getFileTree(userId)));
        const chosen = chooseFileTree(candidates.map((candidate, index) => ({ ...candidate, tree: trees[index] })));
        const manager = new this(chosen.userId, storage ?? new DiscordFileStorage(webhookUrl), chosen.tree, { api });
        manager.hostname = chosen.hostname;
        manager.alternativeTrees = chosen.alternatives.map(({ hostname, userId }) => ({ hostname, userId }));
        return manager;
    }

    constructor(userId, storage, fileTree, { api = new ServerApi() } = {}) {
        this.userId = userId;
        this.discordFileStorage = storage;
        this.api = api;
        this.hostname = null;
        this.alternativeTrees = [];
        this.setFileTree(fileTree);
    }

    setFileTree(fileTree) {
        this.fileTree = fileTree && typeof fileTree === 'object' ? fileTree : {};
        this.fileTree.children ??= {};
    }

    /** Fetches the tree again, for example after a partial failure. */
    async reload() {
        this.setFileTree(await this.api.getFileTree(this.userId));
    }

    #resolve(parts) {
        let node = this.fileTree;
        for (const part of parts) {
            node = getChild(node, part);
            if (!node) {
                return null;
            }
        }
        return node;
    }

    #resolveExisting(parts) {
        const node = parts.length > 0 ? this.#resolve(parts) : null;
        if (!node) {
            throw new Error(`"${toPathString(parts)}" no longer exists. Refresh the page to see the latest files.`);
        }
        return node;
    }

    #resolveDirectory(parts) {
        const node = this.#resolve(parts);
        if (!node || (parts.length > 0 && node.type !== 'directory')) {
            throw new Error(`The folder "${toPathString(parts) || '/'}" no longer exists.`);
        }
        return node;
    }

    #describe(node, parts) {
        return { ...node, path: toPathString(parts), pathParts: parts };
    }

    getFile(path, copy = true) {
        const parts = toPathParts(path);
        const node = this.#resolve(parts);
        if (!node) {
            return null;
        }
        return copy ? this.#describe(node, parts) : node;
    }

    /** @returns {Record<string, object>} the children of a folder, keyed by name */
    getChildren(path) {
        const parts = toPathParts(path);
        const node = this.#resolve(parts);
        if (!node) {
            throw new Error(`File not found: ${toPathString(parts)}`);
        }
        if (parts.length > 0 && node.type !== 'directory') {
            throw new Error(`File is not a directory: ${toPathString(parts)}`);
        }
        const children = Object.create(null);
        for (const [name, child] of childEntries(node)) {
            children[name] = this.#describe(child, [...parts, name]);
        }
        return children;
    }

    getParent(path) {
        const parts = toPathParts(path);
        if (parts.length === 0) {
            return null;
        }
        if (parts.length === 1) {
            return this.fileTree;
        }
        return this.getFile(parts.slice(0, -1));
    }

    /** Yields every item below a folder (depth first, parents before children). */
    * walk(path = '') {
        const start = toPathParts(path);
        const stack = [[this.#resolve(start), start]];
        while (stack.length > 0) {
            const [node, parts] = stack.pop();
            for (const [name, child] of childEntries(node).reverse()) {
                const childParts = [...parts, name];
                yield this.#describe(child, childParts);
                if (child.type === 'directory') {
                    stack.push([child, childParts]);
                }
            }
        }
    }

    /** Counts the files, folders and bytes of an item, including the item itself and everything in it. */
    summarize(path) {
        const parts = toPathParts(path);
        const node = this.#resolveExisting(parts);
        const summary = { files: 0, folders: 0, bytes: 0 };
        const items = [this.#describe(node, parts), ...(node.type === 'directory' ? this.walk(parts) : [])];
        for (const item of items) {
            if (item.type === 'directory') {
                summary.folders++;
            } else {
                summary.files++;
                summary.bytes += Number.isSafeInteger(item.size) ? item.size : 0;
            }
        }
        return summary;
    }

    async updateFile(path, changes) {
        const parts = toPathParts(path);
        const node = this.#resolveExisting(parts);
        if (!('updated_at' in changes)) {
            changes.updated_at = new Date().toISOString();
        }
        await this.api.updateFile(this.userId, node.id, changes);
        Object.assign(node, changes);
        return node;
    }

    async renameFile(path, newName) {
        const parts = toPathParts(path);
        const node = this.#resolveExisting(parts);
        const oldName = parts.at(-1);
        if (newName === oldName) {
            return this.getFile(parts);
        }
        const error = validateName(newName);
        if (error) {
            throw new Error(error);
        }
        const parent = this.#resolve(parts.slice(0, -1));
        if (getChild(parent, newName)) {
            throw new Error(`An item named "${newName}" already exists in this folder.`);
        }
        await this.updateFile(parts, { name: newName });
        removeChild(parent, oldName);
        setChild(parent, newName, node);
        return this.getFile([...parts.slice(0, -1), newName]);
    }

    async moveFile(path, newParentPath) {
        const parts = toPathParts(path);
        const node = this.#resolveExisting(parts);
        const name = parts.at(-1);
        const targetParts = toPathParts(newParentPath);
        const target = this.#resolveDirectory(targetParts);
        const parent = this.#resolve(parts.slice(0, -1));
        if (node.type === 'directory' && isPrefix(parts, targetParts)) {
            throw new Error('A folder cannot be moved into itself or one of its subfolders.');
        }
        if (target === parent) {
            return this.getFile(parts);
        }
        if (getChild(target, name)) {
            throw new Error(`An item named "${name}" already exists in the destination folder.`);
        }
        // The root has no id; null moves the item to the root.
        await this.updateFile(parts, { parent_id: target.id ?? null });
        removeChild(parent, name);
        setChild(target, name, node);
        return this.getFile([...targetParts, name]);
    }

    /**
     * Deletes a file or a folder. Non-empty folders are only deleted with `recursive: true`;
     * their contents are deleted first, deepest items first.
     */
    async deleteFile(path, onProgress = null, { recursive = false } = {}) {
        const parts = toPathParts(path);
        const node = this.#resolveExisting(parts);
        if (node.type === 'directory' && childEntries(node).length > 0 && !recursive) {
            throw new Error(`The folder "${node.name}" is not empty.`);
        }
        const items = node.type === 'directory' ? [...this.walk(parts)].reverse() : [];
        items.push(this.#describe(node, parts));

        const messageCount = (item) => {
            try {
                return item.type === 'directory' ? 0 : getMessageIds(item).length;
            } catch {
                return 0;
            }
        };
        const total = items.reduce((sum, item) => sum + 1 + messageCount(item), 0);
        let done = 0;
        onProgress?.(0, total);
        const failures = [];
        for (const item of items) {
            await this.api.deleteFile(this.userId, item.id);
            removeChild(this.#resolve(item.pathParts.slice(0, -1)), item.pathParts.at(-1));
            onProgress?.(++done, total);
            const count = messageCount(item);
            if (count > 0) {
                const base = done;
                try {
                    await this.discordFileStorage.delete(getMessageIds(item), (deleted) => onProgress?.(base + deleted, total));
                } catch (error) {
                    failures.push(error);
                }
                done = base + count;
            }
        }
        onProgress?.(total, total);
        if (failures.length > 0) {
            throw new PartialFailureError('The items were deleted, but some of their data could not be removed from Discord.', failures);
        }
        return node.id;
    }

    async createDirectory(path) {
        return this.createFile(path, 'directory');
    }

    async createFile(path, type = 'file') {
        const parts = toPathParts(path);
        const name = parts.at(-1);
        const parent = this.#resolveDirectory(parts.slice(0, -1));
        const error = validateName(name);
        if (error) {
            throw new Error(error);
        }
        if (getChild(parent, name)) {
            throw new Error(`An item named "${name}" already exists in this folder.`);
        }
        const now = new Date().toISOString();
        // `parent_id` is undefined for the root and is then left out of the request, as before.
        const newFile = { parent_id: parent.id, name, type, created_at: now, updated_at: now };
        const id = await this.api.createFile(this.userId, newFile);
        setChild(parent, name, {
            ...newFile,
            id,
            parent_id: parent.id ?? null,
            size: null,
            content: null,
            ...(type === 'directory' ? { children: {} } : {}),
        });
        return this.getFile(parts);
    }

    async #deleteMessagesQuietly(messageIds) {
        if (messageIds?.length) {
            await this.discordFileStorage.delete(messageIds).catch((error) => console.warn('Could not remove uploaded data from Discord.', error));
        }
    }

    /**
     * Uploads a file. When the path already holds a file, its content is replaced: the new
     * data is uploaded and saved first, and the old data is removed afterwards.
     */
    async uploadFile(path, fileBlob, onProgress = null) {
        const parts = toPathParts(path);
        const existing = this.#resolve(parts);
        if (existing && existing.type === 'directory') {
            throw new Error(`"${parts.at(-1)}" is a folder.`);
        }
        if (existing) {
            return this.#replaceContent(parts, existing, fileBlob, onProgress);
        }
        await this.createFile(parts);
        const node = this.#resolve(parts);
        try {
            const messageIds = await this.discordFileStorage.upload(fileBlob, node.id, onProgress);
            try {
                await this.updateFile(parts, { size: fileBlob.size, content: JSON.stringify(messageIds) });
            } catch (error) {
                error.uploadedMessageIds = messageIds;
                throw error;
            }
        } catch (error) {
            // Do not leave an empty entry or unreferenced chunks behind.
            await this.#deleteMessagesQuietly(error.uploadedMessageIds);
            try {
                await this.api.deleteFile(this.userId, node.id);
                removeChild(this.#resolve(parts.slice(0, -1)), parts.at(-1));
            } catch (cleanupError) {
                console.warn('Could not remove the incomplete upload.', cleanupError);
            }
            throw error;
        }
        onProgress?.(1, 1);
        return this.getFile(parts);
    }

    async #replaceContent(parts, node, fileBlob, onProgress) {
        const oldMessageIds = (() => {
            try {
                return getMessageIds(node);
            } catch {
                return [];
            }
        })();
        let messageIds;
        try {
            messageIds = await this.discordFileStorage.upload(fileBlob, node.id, onProgress);
            await this.updateFile(parts, { size: fileBlob.size, content: JSON.stringify(messageIds) });
        } catch (error) {
            await this.#deleteMessagesQuietly(error.uploadedMessageIds ?? messageIds);
            throw error;
        }
        await this.#deleteMessagesQuietly(oldMessageIds);
        onProgress?.(1, 1);
        return this.getFile(parts);
    }

    /**
     * Uploads files and folders into a folder.
     * @param {string | string[]} targetPath
     * @param {{ path: string[], file?: File }[]} items relative paths; items without a file are folders
     * @param {(done: number, total: number, label: string) => void} [onProgress]
     * @returns {Promise<string[]>} names of the top-level items created
     */
    async uploadItems(targetPath, items, onProgress = null) {
        const targetParts = toPathParts(targetPath);
        this.#resolveDirectory(targetParts);
        const totalBytes = items.reduce((sum, item) => sum + (item.file?.size ?? 0), 0);
        const fileCount = items.filter((item) => item.file).length;
        let uploadedBytes = 0;
        let fileIndex = 0;
        const renamed = new Map();
        const created = [];

        const resolveTarget = async (relativeParts, isFolder) => {
            let parentParts = targetParts;
            for (let depth = 0; depth < relativeParts.length; depth++) {
                const isLast = depth === relativeParts.length - 1;
                const key = JSON.stringify(relativeParts.slice(0, depth + 1));
                let name = renamed.get(key);
                if (name === undefined) {
                    const parent = this.#resolve(parentParts);
                    const wanted = relativeParts[depth];
                    const existing = getChild(parent, wanted);
                    // Top-level items never overwrite existing ones; folders created by this upload are reused.
                    name = existing || validateName(wanted) !== null
                        ? getAvailableName(wanted, (candidate) => getChild(parent, candidate) !== null)
                        : wanted;
                    renamed.set(key, name);
                    if (!isLast || isFolder) {
                        await this.createDirectory([...parentParts, name]);
                    }
                    if (depth === 0) {
                        created.push(name);
                    }
                }
                parentParts = [...parentParts, name];
            }
            return parentParts;
        };

        for (const item of items.toSorted((a, b) => a.path.length - b.path.length)) {
            if (!item.file) {
                await resolveTarget(item.path, true);
            }
        }
        for (const item of items) {
            if (!item.file) {
                continue;
            }
            fileIndex++;
            const destination = await resolveTarget(item.path, false);
            const label = fileCount > 1 ? `${fileIndex} of ${fileCount}: ${item.file.name}` : item.file.name;
            const base = uploadedBytes;
            onProgress?.(base, totalBytes, label);
            await this.uploadFile(destination, item.file, (done) => {
                // uploadFile reports (1, 1) when it finishes, which is ignored here.
                if (done <= item.file.size) {
                    onProgress?.(base + done, totalBytes, label);
                }
            });
            uploadedBytes = base + item.file.size;
            onProgress?.(uploadedBytes, totalBytes, label);
        }
        return created;
    }

    #messageIdsForDownload(node, parts) {
        const messageIds = getMessageIds(node);
        if (messageIds.length === 0 && Number(node.size) > 0) {
            throw new Error(`"${toPathString(parts)}" has no stored data (its upload did not finish).`);
        }
        return messageIds;
    }

    async downloadFile(path, writeStream, onProgress = null) {
        const parts = toPathParts(path);
        const node = this.#resolveExisting(parts);
        if (node.type === 'directory') {
            throw new Error(`Cannot download content from directory: ${toPathString(parts)}`);
        }
        let messageIds;
        try {
            messageIds = this.#messageIdsForDownload(node, parts);
        } catch (error) {
            await writeStream.abort(error).catch(() => {});
            throw error;
        }
        await this.discordFileStorage.download(messageIds, writeStream, onProgress, messageIds.length > 0 ? node.size : 0);
        onProgress?.(1, 1);
    }

    /**
     * Streams files and folders into a ZIP archive.
     * @param {(string | string[])[]} paths
     * @param {WritableStreamDefaultWriter} writer
     * @param {(done: number, total: number) => void} [onProgress]
     * @returns {Promise<{ skipped: string[] }>} files left out because they have no stored data
     */
    async downloadZip(paths, writer, onProgress = null) {
        const entries = [];
        const usedNames = new Map();
        const zipPathFor = (zipParent, name) => {
            const taken = usedNames.get(zipParent) ?? new Set();
            usedNames.set(zipParent, taken);
            let segment = toZipSegment(name);
            for (let index = 1; taken.has(segment.toLowerCase()); index++) {
                segment = `${toZipSegment(name)} (${index})`;
            }
            taken.add(segment.toLowerCase());
            return zipParent ? `${zipParent}/${segment}` : segment;
        };
        const addEntry = (node, parts, zipParent) => {
            const zipPath = zipPathFor(zipParent, parts.at(-1));
            entries.push({ node, parts, zipPath });
            if (node.type === 'directory') {
                for (const [name, child] of childEntries(node)) {
                    addEntry(child, [...parts, name], zipPath);
                }
            }
        };
        for (const path of paths) {
            const parts = toPathParts(path);
            addEntry(this.#resolveExisting(parts), parts, '');
        }

        const totalBytes = entries.reduce((sum, { node }) => sum + (node.type !== 'directory' && Number.isSafeInteger(node.size) ? node.size : 0), 0);
        let doneBytes = 0;
        const skipped = [];
        const zip = new ZipWriter(writer);
        try {
            onProgress?.(0, totalBytes);
            for (const { node, parts, zipPath } of entries) {
                const lastModified = toDate(node.updated_at ?? node.created_at);
                if (node.type === 'directory') {
                    await zip.addDirectory(zipPath, { lastModified });
                    continue;
                }
                let messageIds;
                try {
                    messageIds = this.#messageIdsForDownload(node, parts);
                } catch {
                    skipped.push(toPathString(parts));
                    continue;
                }
                const storage = this.discordFileStorage;
                const chunks = (async function* countBytes() {
                    for await (const chunk of storage.readChunks(messageIds)) {
                        doneBytes += chunk.size;
                        yield chunk;
                        onProgress?.(doneBytes, totalBytes);
                    }
                })();
                await zip.addFile(zipPath, { size: messageIds.length > 0 ? node.size : 0, lastModified }, chunks);
            }
            await zip.close();
            await writer.close();
        } catch (error) {
            await writer.abort(error).catch(() => {});
            throw error;
        }
        return { skipped };
    }

    async getAttachmentUrls(path) {
        const parts = toPathParts(path);
        const node = this.#resolveExisting(parts);
        if (node.type === 'directory') {
            throw new Error(`Cannot share directory: ${toPathString(parts)}`);
        }
        return this.discordFileStorage.getAttachmentUrls(this.#messageIdsForDownload(node, parts));
    }
}

export default DisboxFileManager;
