import { Alert, Button, CssBaseline, Snackbar, Tooltip } from '@mui/material';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { DataGrid, useGridApiRef } from '@mui/x-data-grid';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button as BsButton } from 'react-bootstrap';
import './App.css';
import buildColumns from './columns.jsx';
import { useConfirmDialog } from './ConfirmDialog.jsx';
import DisboxFileManager, { PartialFailureError } from './disbox-file-manager.js';
import { collectDroppedItems, collectSelectedFiles } from './drop.js';
import ExtensionDialog from './ExtensionDialog.jsx';
import FileContextMenu from './FileContextMenu.jsx';
import { formatSize, isAbortError, pickLocationAsWritable } from './file-utils.js';
import { getAvailableName, validateName } from './lib/names.js';
import { buildShareLink } from './lib/share-link.js';
import { getWebhookUrl } from './lib/storage.js';
import MoveDialog from './MoveDialog.jsx';
import NavigationBar from './NavigationBar.jsx';
import PathParts from './PathParts.jsx';
import ProgressToast from './ProgressToast.jsx';
import SearchBar from './SearchBar.jsx';
import ShareDialog from './ShareDialog.jsx';
import ThemeSwitch from './ThemeSwitch.jsx';
import { useColorScheme } from './useColorScheme.js';
import { useElementWidth } from './useElementWidth.js';

// The free DataGrid shows at most 100 rows per page; the footer (with paging) appears above that.
const PAGE_SIZE = 100;
// Below this grid width, secondary columns are hidden and actions move to the "⋮" menu.
const COMPACT_WIDTH = 760;
const COMPACT_HIDDEN_COLUMNS = { created_at: false, updated_at: false, path: false, share: false, download: false, delete: false };
const EMPTY_SELECTION = { type: 'include', ids: new Set() };
const ROOT = [];
const OPEN_ON_ENTER_FIELDS = new Set(['type', 'created_at', 'updated_at', 'size', 'path']);

const gridSx = {
    width: 1,
    border: 0,
    '& .MuiDataGrid-cell--editing': {
        bgcolor: 'rgb(255,215,115, 0.19)',
        color: '#1a3e72',
        '& .MuiInputBase-root': {
            height: '100%',
        },
    },
    '& .Mui-error': {
        bgcolor: (theme) => `rgb(126,10,15, ${theme.palette.mode === 'dark' ? 0 : 0.1})`,
        color: (theme) => (theme.palette.mode === 'dark' ? '#ff4343' : '#750f0f'),
    },
};

function getRows(manager, path, searchResults) {
    if (!manager) {
        return [];
    }
    if (path === null) {
        return searchResults.map((parts) => manager.getFile(parts)).filter(Boolean);
    }
    try {
        return Object.values(manager.getChildren(path));
    } catch {
        return [];
    }
}

function getSelectedRows(rows, selection) {
    return selection.type === 'include'
        ? rows.filter((row) => selection.ids.has(row.id))
        : rows.filter((row) => !selection.ids.has(row.id));
}

function describeItems(rows) {
    return rows.length === 1 ? `"${rows[0].name}"` : `${rows.length} items`;
}

function FileManager() {
    const [manager, setManager] = useState(null);
    const [loadError, setLoadError] = useState(null);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [path, setPath] = useState([]);
    const [searchResults, setSearchResults] = useState([]);
    const [version, setVersion] = useState(0);
    const [busy, setBusy] = useState(false);
    const [task, setTask] = useState(null);
    const [progressOpen, setProgressOpen] = useState(false);
    const [notice, setNotice] = useState(null);
    const [announcement, setAnnouncement] = useState('');
    const [selection, setSelection] = useState(EMPTY_SELECTION);
    const [columnVisibility, setColumnVisibility] = useState({});
    const [menu, setMenu] = useState(null);
    const [moveItems, setMoveItems] = useState(null);
    const [shareLink, setShareLink] = useState(null);
    const [dropActive, setDropActive] = useState(false);
    const [gridElement, setGridElement] = useState(null);
    const [confirm, confirmDialog] = useConfirmDialog();
    const [webhookUrl] = useState(getWebhookUrl);
    const invalidWebhook = !webhookUrl || !URL.canParse(webhookUrl);
    const fileInputRef = useRef(null);
    const folderInputRef = useRef(null);
    const replaceInputRef = useRef(null);
    const replaceTargetRef = useRef(null);
    const apiRef = useGridApiRef();
    const gridWidth = useElementWidth(gridElement);
    const compact = gridWidth !== null && gridWidth < COMPACT_WIDTH;

    useEffect(() => {
        if (invalidWebhook) {
            return undefined;
        }
        let active = true;
        DisboxFileManager.create(webhookUrl).then((created) => {
            if (active) {
                setLoadError(null);
                setManager(created);
                setPath([]);
            }
        }, (error) => {
            if (active) {
                setLoadError(`Could not load your files. ${error.message}`);
            }
        });
        return () => {
            active = false;
        };
    }, [invalidWebhook, webhookUrl, loadAttempt]);

    // A folder that disappeared (for example after a failed operation was rolled back) shows the root instead.
    const folderMissing = manager !== null && path !== null && path.length > 0 && manager.getFile(path)?.type !== 'directory';
    const currentPath = folderMissing ? ROOT : path;
    const rows = useMemo(() => getRows(manager, currentPath, searchResults, version), [manager, currentPath, searchResults, version]);
    const selectedRows = useMemo(() => getSelectedRows(rows, selection), [rows, selection]);
    const refresh = useCallback(() => setVersion((value) => value + 1), []);

    const showFolder = useCallback((parts) => {
        setPath(parts);
        setSelection(EMPTY_SELECTION);
        setMenu(null);
    }, []);

    useEffect(() => {
        if (!task?.finished) {
            return undefined;
        }
        const timer = setTimeout(() => {
            setProgressOpen(false);
            setTask(null);
        }, 1500);
        return () => clearTimeout(timer);
    }, [task]);

    /** Runs one long operation at a time, with progress, error reporting and a final refresh. */
    const runTask = useCallback(async (label, operation, { doneMessage } = {}) => {
        if (busy) {
            return undefined;
        }
        setBusy(true);
        setTask({ label, done: 0, total: 0, finished: false });
        setProgressOpen(true);
        setAnnouncement('');
        const onProgress = (done, total, detail) => {
            setTask((current) => current && { ...current, label: detail ?? current.label, done, total });
        };
        try {
            const result = await operation(onProgress);
            setTask((current) => current && { ...current, done: 1, total: 1, finished: true });
            setAnnouncement(doneMessage ?? `${label}: done.`);
            return result;
        } catch (error) {
            setTask(null);
            setProgressOpen(false);
            if (!isAbortError(error)) {
                setNotice({ severity: error instanceof PartialFailureError ? 'warning' : 'error', message: error.message });
                // Multi-step operations may have partly succeeded: show what the server has now.
                await manager?.reload().catch(() => {});
            }
            return undefined;
        } finally {
            setBusy(false);
            refresh();
        }
    }, [busy, manager, refresh]);

    const uploadItems = useCallback(async (items) => {
        if (!manager || path === null || items.length === 0) {
            return;
        }
        const fileCount = items.filter((item) => item.file).length;
        const label = fileCount === 1 && items.length === 1 ? `Uploading ${items[0].file.name}` : `Uploading ${fileCount} files`;
        await runTask(label, (onProgress) => manager.uploadItems(path, items, (done, total, detail) => {
            onProgress(done, total, fileCount > 1 ? `Uploading ${detail}` : undefined);
        }), { doneMessage: 'Upload complete.' });
    }, [manager, path, runTask]);

    const onFilesChosen = useCallback((event) => {
        const items = collectSelectedFiles(event.target.files);
        event.target.value = '';
        uploadItems(items);
    }, [uploadItems]);

    const onNewFolderClick = useCallback(async () => {
        if (!manager || path === null || busy) {
            return;
        }
        try {
            const name = getAvailableName('New Folder', (candidate) => manager.getFile([...path, candidate]) !== null);
            await manager.createDirectory([...path, name]);
        } catch (error) {
            setNotice({ severity: 'error', message: `Failed to create the folder. ${error.message}` });
        }
        refresh();
    }, [busy, manager, path, refresh]);

    const downloadRows = useCallback(async (targetRows) => {
        if (!manager || busy || targetRows.length === 0) {
            return;
        }
        const single = targetRows.length === 1 && targetRows[0].type !== 'directory' ? targetRows[0] : null;
        const fileName = single?.name ?? `${targetRows.length === 1 ? targetRows[0].name : path?.at(-1) ?? 'Disbox'}.zip`;
        let writer;
        try {
            // Called first so the save dialog opens within the click that requested it.
            writer = await pickLocationAsWritable(fileName, single ? undefined : 'application/zip');
        } catch (error) {
            if (!isAbortError(error)) {
                setNotice({ severity: 'error', message: `Could not save the file. ${error.message}` });
            }
            return;
        }
        await runTask(`Downloading ${fileName}`, async (onProgress) => {
            if (single) {
                await manager.downloadFile(single.pathParts, writer, onProgress);
                return;
            }
            const { skipped } = await manager.downloadZip(targetRows.map((row) => row.pathParts), writer, onProgress);
            if (skipped.length > 0) {
                setNotice({ severity: 'warning', message: `Left out ${skipped.length} file(s) whose upload never finished: ${skipped.join(', ')}` });
            }
        }, { doneMessage: 'Download complete.' });
    }, [busy, manager, path, runTask]);

    const shareRow = useCallback(async (row) => {
        const url = await runTask(`Creating a share link for ${row.name}`, async () => {
            const urls = await manager.getAttachmentUrls(row.pathParts);
            const appUrl = new URL(import.meta.env.BASE_URL, window.location.origin).href;
            return buildShareLink({ appUrl, name: row.name, size: row.size, urls });
        }, { doneMessage: 'Share link created.' });
        if (url) {
            setShareLink({ name: row.name, url });
        }
    }, [manager, runTask]);

    const deleteRows = useCallback(async (targetRows) => {
        if (!manager || busy || targetRows.length === 0) {
            return;
        }
        const summary = targetRows.reduce((total, row) => {
            const { files, folders } = manager.summarize(row.pathParts);
            return { files: total.files + files, folders: total.folders + folders };
        }, { files: 0, folders: 0 });
        const onlyEmptyFolders = summary.files === 0 && summary.folders === targetRows.length;
        if (!onlyEmptyFolders) {
            const [first] = targetRows;
            let message;
            if (targetRows.length > 1) {
                message = `${targetRows.length} items will be deleted, with ${summary.files} file(s) and ${summary.folders} folder(s) in total.`;
            } else if (first.type === 'directory') {
                message = `The folder "${first.name}" and everything in it (${summary.files} file(s), ${summary.folders - 1} subfolder(s)) will be deleted.`;
            } else {
                message = `"${first.name}" will be deleted.`;
            }
            const confirmed = await confirm({
                title: `Delete ${describeItems(targetRows)}?`,
                message: `${message} This cannot be undone.`,
                confirmText: 'Delete',
                destructive: true,
            });
            if (!confirmed) {
                return;
            }
        }
        const label = targetRows.length === 1 ? `Deleting ${targetRows[0].name}` : `Deleting ${targetRows.length} items`;
        await runTask(label, async (onProgress) => {
            const partialFailures = [];
            for (const [index, row] of targetRows.entries()) {
                try {
                    await manager.deleteFile(row.pathParts, (done, total) => onProgress(index + (total ? done / total : 0), targetRows.length), { recursive: true });
                } catch (error) {
                    if (!(error instanceof PartialFailureError)) {
                        throw error;
                    }
                    partialFailures.push(...error.errors);
                }
            }
            if (partialFailures.length > 0) {
                throw new PartialFailureError('The items were deleted, but some of their data could not be removed from Discord.', partialFailures);
            }
        }, { doneMessage: 'Delete complete.' });
        setSelection(EMPTY_SELECTION);
    }, [busy, confirm, manager, runTask]);

    const moveRows = useCallback(async (targetRows, targetParts) => {
        setMoveItems(null);
        await runTask(`Moving ${describeItems(targetRows)}`, async (onProgress) => {
            const failures = [];
            for (const [index, row] of targetRows.entries()) {
                try {
                    await manager.moveFile(row.pathParts, targetParts);
                } catch (error) {
                    failures.push(`${row.name}: ${error.message}`);
                }
                onProgress(index + 1, targetRows.length);
            }
            if (failures.length > 0) {
                throw new Error(`Some items could not be moved. ${failures.join(' ')}`);
            }
        }, { doneMessage: 'Move complete.' });
        setSelection(EMPTY_SELECTION);
    }, [manager, runTask]);

    const startReplace = useCallback((row) => {
        replaceTargetRef.current = row;
        replaceInputRef.current?.click();
    }, []);

    const onReplacementChosen = useCallback(async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        const row = replaceTargetRef.current;
        if (!file || !row) {
            return;
        }
        const confirmed = await confirm({
            title: `Replace "${row.name}"?`,
            message: `Its contents will be replaced with "${file.name}" (${formatSize(file.size) || '0 Bytes'}) and the current contents will be deleted. The name stays the same.`,
            confirmText: 'Replace',
            destructive: true,
        });
        if (confirmed) {
            await runTask(`Replacing ${row.name}`, (onProgress) => manager.uploadFile(row.pathParts, file, onProgress), { doneMessage: 'File replaced.' });
        }
    }, [confirm, manager, runTask]);

    const startRename = useCallback((row) => {
        apiRef.current?.setCellFocus(row.id, 'name');
        apiRef.current?.startCellEditMode({ id: row.id, field: 'name' });
    }, [apiRef]);

    const processRowUpdate = useCallback(async (newRow, oldRow) => {
        if (newRow.name === oldRow.name) {
            return oldRow;
        }
        if (busy) {
            throw new Error('Wait for the current operation to finish.');
        }
        const error = validateName(newRow.name);
        if (error) {
            throw new Error(error);
        }
        const renamed = await manager.renameFile(oldRow.pathParts, newRow.name);
        refresh();
        return renamed;
    }, [busy, manager, refresh]);

    const openMenu = useCallback((row, anchor) => {
        const targetRows = selectedRows.length > 1 && selectedRows.some((selected) => selected.id === row.id) ? selectedRows : [row];
        setMenu({ rows: targetRows, ...anchor });
    }, [selectedRows]);

    const onRowContextMenu = useCallback((event) => {
        // Keep the browser menu (copy, paste…) inside the rename field.
        if (event.target.closest('input, textarea')) {
            return;
        }
        const row = rows.find((candidate) => String(candidate.id) === event.currentTarget.getAttribute('data-id'));
        if (!row) {
            return;
        }
        event.preventDefault();
        openMenu(row, { anchorPosition: { top: event.clientY, left: event.clientX } });
    }, [openMenu, rows]);

    const onCellKeyDown = useCallback((params, event) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
            event.preventDefault();
            event.defaultMuiPrevented = true;
            const { left, bottom } = event.target.getBoundingClientRect();
            openMenu(params.row, { anchorPosition: { top: bottom, left } });
        } else if (event.key === 'Enter' && params.row.type === 'directory' && OPEN_ON_ENTER_FIELDS.has(params.field)) {
            event.defaultMuiPrevented = true;
            showFolder(params.row.pathParts);
        }
    }, [openMenu, showFolder]);

    const onCellDoubleClick = useCallback((params) => {
        if (params.field !== 'name' && params.row.type === 'directory') {
            showFolder(params.row.pathParts);
        }
    }, [showFolder]);

    const acceptsDrop = (event) => manager !== null && path !== null && !busy && [...event.dataTransfer.types].includes('Files');

    const onDragOver = (event) => {
        if (!acceptsDrop(event)) {
            return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setDropActive(true);
    };

    const onDragLeave = (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
            setDropActive(false);
        }
    };

    const onDrop = (event) => {
        setDropActive(false);
        if (!acceptsDrop(event)) {
            return;
        }
        event.preventDefault();
        collectDroppedItems(event.dataTransfer).then(uploadItems, (error) => {
            setNotice({ severity: 'error', message: `Could not read the dropped files. ${error.message}` });
        });
    };

    const switchTree = useCallback(async (candidate) => {
        try {
            const tree = await manager.api.getFileTree(candidate.userId);
            const other = new DisboxFileManager(candidate.userId, manager.discordFileStorage, tree, { api: manager.api });
            other.hostname = candidate.hostname;
            other.alternativeTrees = [{ hostname: manager.hostname, userId: manager.userId }];
            setManager(other);
            showFolder([]);
        } catch (error) {
            setNotice({ severity: 'error', message: `Could not load those files. ${error.message}` });
        }
    }, [manager, showFolder]);

    const columns = useMemo(() => buildColumns({
        busy,
        onShare: shareRow,
        onDownload: (row) => downloadRows([row]),
        onDelete: (row) => deleteRows([row]),
        onOpenMenu: (row, element) => openMenu(row, { anchorEl: element }),
        compact,
    }), [busy, compact, deleteRows, downloadRows, openMenu, shareRow]);

    const effectiveVisibility = compact ? { ...columnVisibility, ...COMPACT_HIDDEN_COLUMNS } : columnVisibility;
    const alternative = manager?.alternativeTrees?.[0];

    return (
        <main className="file-manager">
            <ExtensionDialog hidden={busy || notice !== null} />
            {confirmDialog}
            <ProgressToast task={task} open={progressOpen} onClose={() => setProgressOpen(false)} />
            <div className="visually-hidden" role="status">{announcement}</div>
            <Snackbar open={notice !== null} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} onClose={(event, reason) => reason !== 'clickaway' && setNotice(null)}>
                <Alert severity={notice?.severity ?? 'error'} variant="filled" onClose={() => setNotice(null)} sx={{ maxWidth: 'min(720px, calc(100vw - 16px))' }}>
                    {notice?.message}
                </Alert>
            </Snackbar>

            <div className="m-2">
                <Tooltip title="Select a file or directory to show them or hit enter to show all matching results" placement="bottom-end">
                    <div>
                        <SearchBar manager={manager} version={version}
                            onShowFolder={showFolder}
                            onShowResults={(results) => {
                                setSearchResults(results);
                                setPath(null);
                                setSelection(EMPTY_SELECTION);
                            }}
                            placeholder="Search for files, directories, extensions (e.g. ext:png)" />
                    </div>
                </Tooltip>
            </div>
            <div className="m-2 file-toolbar">
                <input ref={fileInputRef} type="file" multiple hidden onChange={onFilesChosen} />
                <input ref={folderInputRef} type="file" webkitdirectory="" hidden onChange={onFilesChosen} />
                <input ref={replaceInputRef} type="file" hidden onChange={onReplacementChosen} />
                <BsButton variant="outline-primary" onClick={() => fileInputRef.current?.click()} disabled={busy || !manager || path === null}>Upload file</BsButton>
                <BsButton variant="outline-primary" onClick={() => folderInputRef.current?.click()} disabled={busy || !manager || path === null}>Upload folder</BsButton>
                <BsButton variant="outline-primary" onClick={onNewFolderClick} disabled={busy || !manager || path === null}>New Folder</BsButton>
            </div>
            <PathParts path={path} onNavigate={showFolder} />
            {alternative && (
                <Alert severity="info" className="m-2" action={<Button color="inherit" size="small" onClick={() => switchTree(alternative)}>Show them</Button>}>
                    This webhook also has files saved under its {alternative.hostname} address.
                </Alert>
            )}
            {invalidWebhook ? (
                <Alert severity="error" className="m-2">
                    The saved webhook URL is not valid. Sign out and set up Disbox again.
                </Alert>
            ) : loadError ? (
                <Alert severity="error" className="m-2" action={<Button color="inherit" size="small" onClick={() => setLoadAttempt((value) => value + 1)}>Try again</Button>}>
                    {loadError}
                </Alert>
            ) : (
                <div ref={setGridElement} className={`file-grid${dropActive ? ' drop-active' : ''}`} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
                    <DataGrid
                        apiRef={apiRef}
                        label="Files"
                        sx={gridSx}
                        rows={rows}
                        columns={columns}
                        loading={!manager}
                        columnVisibilityModel={effectiveVisibility}
                        onColumnVisibilityModelChange={(model) => setColumnVisibility(compact ? { ...columnVisibility, ...Object.fromEntries(Object.entries(model).filter(([field]) => !(field in COMPACT_HIDDEN_COLUMNS))) } : model)}
                        hideFooter={rows.length <= PAGE_SIZE}
                        pageSizeOptions={[PAGE_SIZE]}
                        initialState={{ pagination: { paginationModel: { pageSize: PAGE_SIZE } } }}
                        checkboxSelection
                        disableRowSelectionOnClick
                        rowSelectionModel={selection}
                        onRowSelectionModelChange={setSelection}
                        isCellEditable={(params) => !busy && params.colDef.editable === true}
                        processRowUpdate={processRowUpdate}
                        onProcessRowUpdateError={(error) => setNotice({ severity: 'error', message: `Could not rename. ${error.message}` })}
                        onCellDoubleClick={onCellDoubleClick}
                        onCellKeyDown={onCellKeyDown}
                        slotProps={{ row: { onContextMenu: onRowContextMenu } }}
                    />
                </div>
            )}

            <FileContextMenu
                menu={menu}
                busy={busy}
                onClose={() => setMenu(null)}
                actions={{
                    open: (row) => showFolder(row.pathParts),
                    download: downloadRows,
                    share: shareRow,
                    rename: startRename,
                    move: setMoveItems,
                    replace: startReplace,
                    delete: deleteRows,
                }}
            />
            <MoveDialog manager={manager} items={moveItems} onClose={() => setMoveItems(null)} onMove={moveRows} />
            <ShareDialog link={shareLink} onClose={() => setShareLink(null)} />
        </main>
    );
}

function App() {
    const { scheme, toggle } = useColorScheme();
    const theme = useMemo(() => createTheme({ palette: { mode: scheme } }), [scheme]);
    return (
        <ThemeProvider theme={theme}>
            <CssBaseline enableColorScheme />
            <div className="app-layout">
                <NavigationBar />
                <FileManager />
                <div className="theme-row">
                    <ThemeSwitch theme={scheme === 'dark'} setTheme={toggle} />
                </div>
            </div>
        </ThemeProvider>
    );
}

export default App;
