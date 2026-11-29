import { faFolder } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Radio, RadioGroup } from '@mui/material';
import { useId, useMemo, useState } from 'react';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function isInside(parts, folderParts) {
    return folderParts.length <= parts.length && folderParts.every((part, index) => part === parts[index]);
}

/** Lists every folder (parents before children) that the items can be moved into. */
function listDestinations(manager, items) {
    const movedFolders = items.filter((item) => item.type === 'directory').map((item) => item.pathParts);
    const destinations = [{ key: '[]', parts: [], name: 'Storage', depth: 0 }];
    const visit = (parts) => {
        const folders = Object.values(manager.getChildren(parts))
            .filter((child) => child.type === 'directory')
            .sort((a, b) => collator.compare(a.name, b.name));
        for (const folder of folders) {
            if (movedFolders.some((moved) => isInside(folder.pathParts, moved))) {
                continue;
            }
            destinations.push({ key: JSON.stringify(folder.pathParts), parts: folder.pathParts, name: folder.name, depth: folder.pathParts.length });
            visit(folder.pathParts);
        }
    };
    visit([]);
    return destinations;
}

function MoveForm({ manager, items, onClose, onMove, titleId }) {
    const destinations = useMemo(() => listDestinations(manager, items), [manager, items]);
    const currentParents = new Set(items.map((item) => JSON.stringify(item.pathParts.slice(0, -1))));
    const isCurrentFolder = (key) => currentParents.size === 1 && currentParents.has(key);
    const firstEnabled = destinations.findIndex((destination) => !isCurrentFolder(destination.key));
    const [selected, setSelected] = useState(null);
    const selectedDestination = destinations.find((destination) => destination.key === selected);
    const label = items.length === 1 ? `"${items[0].name}"` : `${items.length} items`;

    return (
        <>
            <DialogTitle id={titleId} component="h1">Move {label} to…</DialogTitle>
            <DialogContent dividers sx={{ maxHeight: '55vh' }}>
                <RadioGroup aria-labelledby={titleId} value={selected ?? ''} onChange={(event) => setSelected(event.target.value)}>
                    {destinations.map((destination, index) => (
                        <FormControlLabel
                            key={destination.key}
                            value={destination.key}
                            disabled={isCurrentFolder(destination.key)}
                            control={<Radio size="small" autoFocus={index === firstEnabled} />}
                            sx={{ ml: destination.depth * 2 }}
                            label={(
                                <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, wordBreak: 'break-word' }}>
                                    <FontAwesomeIcon icon={faFolder} aria-hidden="true" />
                                    {destination.name}
                                    {isCurrentFolder(destination.key) && ' (current folder)'}
                                </Box>
                            )}
                        />
                    ))}
                </RadioGroup>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Cancel</Button>
                <Button variant="contained" disabled={!selectedDestination} onClick={() => onMove(items, selectedDestination.parts)}>Move</Button>
            </DialogActions>
        </>
    );
}

/** Folder picker used by "Move to…". */
export default function MoveDialog({ manager, items, onClose, onMove }) {
    const titleId = useId();
    const open = Boolean(manager && items?.length);
    return (
        <Dialog open={open} onClose={onClose} aria-labelledby={titleId} fullWidth maxWidth="sm">
            {open && <MoveForm manager={manager} items={items} onClose={onClose} onMove={onMove} titleId={titleId} />}
        </Dialog>
    );
}
