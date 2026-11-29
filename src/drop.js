// Turns selected or dropped files into upload items: `{ path: [...folders, name], file }`, plus
// `{ path }` entries for empty folders (which a folder picker never reports).

/** @param {FileList} fileList files from <input type="file"> (with or without webkitdirectory) */
export function collectSelectedFiles(fileList) {
    return [...(fileList ?? [])].map((file) => ({
        path: (file.webkitRelativePath || file.name).split('/').filter(Boolean),
        file,
    }));
}

function readEntries(reader) {
    return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}

function getFile(entry) {
    return new Promise((resolve, reject) => entry.file(resolve, reject));
}

/**
 * @param {DataTransfer} dataTransfer from a drop event
 */
export async function collectDroppedItems(dataTransfer) {
    // Entries must be read synchronously: the drag data is no longer available after the event.
    const entries = [...dataTransfer.items]
        .filter((item) => item.kind === 'file')
        .map((item) => item.webkitGetAsEntry?.())
        .filter(Boolean);
    if (entries.length === 0) {
        return collectSelectedFiles(dataTransfer.files);
    }
    const items = [];
    const visit = async (entry, parents) => {
        const path = [...parents, entry.name];
        if (entry.isFile) {
            items.push({ path, file: await getFile(entry) });
            return;
        }
        if (!entry.isDirectory) {
            return;
        }
        const reader = entry.createReader();
        const children = [];
        // readEntries returns results in batches until it returns an empty array.
        for (let batch = await readEntries(reader); batch.length > 0; batch = await readEntries(reader)) {
            children.push(...batch);
        }
        if (children.length === 0) {
            items.push({ path });
        }
        for (const child of children) {
            await visit(child, path);
        }
    };
    for (const entry of entries) {
        await visit(entry, []);
    }
    return items;
}
