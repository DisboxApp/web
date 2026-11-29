import { faEllipsisVertical } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Button, IconButton } from '@mui/material';
import { formatSize, getMimeType } from './file-utils.js';
import FileIcon from './FileIcon.jsx';

function toDate(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
    return value ? value.toLocaleString() : '';
}

const actionColumn = { sortable: false, filterable: false, disableColumnMenu: true };

/**
 * @param {{ busy: boolean, compact: boolean, onShare: Function, onDownload: Function, onDelete: Function, onOpenMenu: Function }} options
 */
export default function buildColumns({ busy, compact, onShare, onDownload, onDelete, onOpenMenu }) {
    return [
        {
            field: 'type',
            headerName: 'Type',
            renderHeader: () => <span className="visually-hidden">Type</span>,
            width: 44,
            minWidth: 44,
            resizable: false,
            sortable: false,
            disableColumnMenu: true,
            cellClassName: 'icon-cell',
            renderCell: (params) => (
                <FileIcon mimeType={params.row.type === 'directory' ? 'inode/directory' : getMimeType(params.row.name)} />
            ),
        },
        {
            field: 'name',
            headerName: 'Name',
            ...(compact ? { flex: 1, minWidth: 150 } : { width: 470 }),
            editable: true,
        },
        {
            field: 'created_at',
            headerName: 'Created at',
            type: 'dateTime',
            width: 200,
            valueGetter: toDate,
            valueFormatter: formatDate,
        },
        {
            field: 'updated_at',
            headerName: 'Updated at',
            type: 'dateTime',
            width: 200,
            valueGetter: toDate,
            valueFormatter: formatDate,
        },
        {
            field: 'size',
            headerName: 'Size',
            width: compact ? 100 : 150,
            valueFormatter: (value) => formatSize(value),
        },
        {
            field: 'path',
            headerName: 'Path',
            width: 490,
        },
        {
            field: 'share',
            headerName: 'Share',
            width: 85,
            ...actionColumn,
            renderCell: (params) => (
                <Button
                    disabled={busy || params.row.type === 'directory'}
                    variant="text"
                    color="primary"
                    onClick={() => onShare(params.row)}
                >
                    Share
                </Button>
            ),
        },
        {
            field: 'download',
            headerName: 'Download',
            width: 120,
            ...actionColumn,
            renderCell: (params) => (
                <Button
                    disabled={busy}
                    variant="text"
                    color="primary"
                    onClick={() => onDownload(params.row)}
                >
                    Download
                </Button>
            ),
        },
        {
            field: 'delete',
            headerName: 'Delete',
            width: 85,
            ...actionColumn,
            renderCell: (params) => (
                <Button
                    disabled={busy}
                    variant="text"
                    color="error"
                    onClick={() => onDelete(params.row)}
                >
                    Delete
                </Button>
            ),
        },
        {
            field: 'actions',
            headerName: 'More actions',
            renderHeader: () => <span className="visually-hidden">More actions</span>,
            width: 56,
            minWidth: 56,
            resizable: false,
            ...actionColumn,
            renderCell: (params) => (
                <IconButton
                    aria-label={`Actions for ${params.row.name}`}
                    aria-haspopup="menu"
                    size="small"
                    sx={{ minWidth: 32, minHeight: 32 }}
                    onClick={(event) => onOpenMenu(params.row, event.currentTarget)}
                >
                    <FontAwesomeIcon icon={faEllipsisVertical} />
                </IconButton>
            ),
        },
    ];
}
