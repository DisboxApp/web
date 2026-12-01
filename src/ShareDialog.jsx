import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, TextField, Typography } from '@mui/material';
import { useEffect, useId, useRef, useState } from 'react';

const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/**
 * Shows a share link with a copy button. Copying happens in its own click, so the clipboard
 * write keeps the user activation it needs (it used to fail after the link was generated).
 */
export default function ShareDialog({ link, onClose }) {
    const titleId = useId();
    const fieldId = useId();
    const [status, setStatus] = useState('');
    const timerRef = useRef(null);
    const lastMessageRef = useRef('');

    useEffect(() => () => clearTimeout(timerRef.current), []);

    const report = (message) => {
        clearTimeout(timerRef.current);
        // Screen readers skip a message identical to the previous one; a no-break space makes it differ.
        const text = message === lastMessageRef.current ? `${message}\u00A0` : message;
        lastMessageRef.current = text;
        setStatus('');
        requestAnimationFrame(() => setStatus(text));
        timerRef.current = setTimeout(() => setStatus(''), 4000);
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(link.url);
            report('Link copied');
        } catch {
            report('Copy failed. Select the link and copy it manually.');
        }
    };

    const share = async () => {
        try {
            await navigator.share({ title: link.name, url: link.url });
        } catch (error) {
            if (error.name !== 'AbortError') {
                report('Sharing failed. Copy the link instead.');
            }
        }
    };

    return (
        <Dialog open={link !== null} onClose={onClose} aria-labelledby={titleId} fullWidth maxWidth="sm">
            <DialogTitle id={titleId} component="h1">Share &quot;{link?.name}&quot;</DialogTitle>
            <DialogContent>
                <DialogContentText>
                    Anyone with this link can download the file. Discord download links expire after about
                    24 hours, so the link will stop working after that.
                </DialogContentText>
                <TextField
                    id={fieldId}
                    label="Share link"
                    value={link?.url ?? ''}
                    fullWidth
                    margin="normal"
                    onFocus={(event) => event.target.select()}
                    slotProps={{ htmlInput: { readOnly: true } }}
                />
                <Typography role="status" variant="body2" sx={{ minHeight: '1.5em' }}>{status}</Typography>
            </DialogContent>
            <DialogActions>
                {canShare && <Button onClick={share}>Share…</Button>}
                <Button onClick={onClose}>Close</Button>
                <Button variant="contained" onClick={copy} autoFocus>Copy link</Button>
            </DialogActions>
        </Dialog>
    );
}
