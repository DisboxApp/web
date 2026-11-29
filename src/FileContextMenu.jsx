import { faArrowRightArrowLeft, faDownload, faFolderOpen, faICursor, faShareNodes, faTrashCan, faUpload } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Divider, ListItemIcon, ListItemText, Menu, MenuItem } from '@mui/material';

/**
 * Actions for one item, or for every selected item when the menu was opened on a selection.
 * Opened by right-click (at the pointer), the ContextMenu key or Shift+F10 (at the focused cell),
 * or the "⋮" button in each row.
 */
export default function FileContextMenu({ menu, busy, onClose, actions }) {
    const rows = menu?.rows ?? [];
    const single = rows.length === 1 ? rows[0] : null;
    const isFolder = single?.type === 'directory';
    const label = single ? single.name : `${rows.length} items`;

    const items = [
        isFolder && { key: 'open', text: 'Open', icon: faFolderOpen, run: () => actions.open(single) },
        { key: 'download', text: single && !isFolder ? 'Download' : 'Download as ZIP', icon: faDownload, run: () => actions.download(rows) },
        single && !isFolder && { key: 'share', text: 'Share…', icon: faShareNodes, run: () => actions.share(single) },
        'divider',
        single && { key: 'rename', text: 'Rename', icon: faICursor, run: () => actions.rename(single) },
        { key: 'move', text: 'Move to…', icon: faArrowRightArrowLeft, run: () => actions.move(rows) },
        single && !isFolder && { key: 'replace', text: 'Replace…', icon: faUpload, run: () => actions.replace(single) },
        'divider',
        { key: 'delete', text: 'Delete', icon: faTrashCan, run: () => actions.delete(rows), danger: true },
    ].filter(Boolean);

    return (
        <Menu
            open={menu !== null && rows.length > 0}
            onClose={onClose}
            anchorReference={menu?.anchorPosition ? 'anchorPosition' : 'anchorEl'}
            anchorPosition={menu?.anchorPosition}
            anchorEl={menu?.anchorEl ?? null}
            slotProps={{ list: { 'aria-label': `Actions for ${label}`, dense: true } }}
        >
            {items.map((item, index) => (item === 'divider' ? (
                <Divider key={`divider-${index}`} />
            ) : (
                <MenuItem
                    key={item.key}
                    // Opening (navigation) stays available while another operation runs.
                    disabled={busy && item.key !== 'open'}
                    onClick={() => {
                        onClose();
                        item.run();
                    }}
                    sx={item.danger ? { color: 'error.main' } : undefined}
                >
                    <ListItemIcon sx={item.danger ? { color: 'error.main' } : undefined}>
                        <FontAwesomeIcon icon={item.icon} fixedWidth />
                    </ListItemIcon>
                    <ListItemText>{item.text}</ListItemText>
                </MenuItem>
            )))}
        </Menu>
    );
}
