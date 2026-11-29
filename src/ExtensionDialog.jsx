import { Alert, AlertTitle, Box, Button, Snackbar } from '@mui/material';
import { useEffect, useState } from 'react';
import { EXTENSION_STORE_URL } from './config.js';
import { getExtensionStatus } from './lib/extension.js';

// User-Agent Client Hints are only exposed by Chromium-based browsers, which can run the extension.
const isChromium = typeof navigator !== 'undefined' && navigator.userAgentData !== undefined;

/**
 * Recommends the Disbox extension when it is not installed. Shown as a small, non-blocking
 * notice rather than a modal dialog, so the file manager stays usable while it is open.
 */
export default function ExtensionDialog({ hidden = false }) {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        let active = true;
        getExtensionStatus().then((status) => {
            if (active && !status.installed) {
                setOpen(true);
            }
        });
        return () => {
            active = false;
        };
    }, []);

    return (
        // Hidden while an operation shows its progress, so the two never cover each other.
        <Snackbar open={open && !hidden} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
            <Alert severity="info" variant="filled" sx={{ maxWidth: 'min(520px, calc(100vw - 16px))' }}>
                <AlertTitle>Downloads may be slow</AlertTitle>
                Disbox recommends using {!isChromium && 'Google Chrome with '}the official Disbox Chrome extension for
                better download speeds and increased security. Without it, downloads go through a public proxy
                (allOrigins), which can see the files you download.
                <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 1 }}>
                    <Button color="inherit" size="small" onClick={() => setOpen(false)}>Remind me later</Button>
                    <Button color="inherit" size="small" variant="outlined" href={EXTENSION_STORE_URL} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
                        Install
                    </Button>
                </Box>
            </Alert>
        </Snackbar>
    );
}
