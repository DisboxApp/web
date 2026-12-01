import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import { useCallback, useId, useRef, useState } from 'react';

/**
 * Promise-based confirmation dialog (replaces window.confirm, which blocks the page and
 * cannot be styled). For destructive actions the safe choice (Cancel) has the initial focus.
 * @returns {[(options: { title: string, message: string, confirmText?: string, destructive?: boolean }) => Promise<boolean>, JSX.Element]}
 */
export function useConfirmDialog() {
    const [state, setState] = useState({ open: false, options: {} });
    const resolveRef = useRef(null);
    const titleId = useId();
    const messageId = useId();

    const confirm = useCallback((options) => {
        resolveRef.current?.(false);
        const { promise, resolve } = Promise.withResolvers();
        resolveRef.current = resolve;
        setState({ open: true, options });
        return promise;
    }, []);

    const close = (result) => {
        resolveRef.current?.(result);
        resolveRef.current = null;
        setState((current) => ({ ...current, open: false }));
    };

    const { title, message, confirmText = 'OK', destructive = false } = state.options;
    const element = (
        <Dialog open={state.open} onClose={() => close(false)} aria-labelledby={titleId} aria-describedby={messageId}>
            <DialogTitle id={titleId} component="h1">{title}</DialogTitle>
            <DialogContent>
                <DialogContentText id={messageId}>{message}</DialogContentText>
            </DialogContent>
            <DialogActions>
                <Button onClick={() => close(false)} autoFocus={destructive}>Cancel</Button>
                <Button onClick={() => close(true)} variant="contained" color={destructive ? 'error' : 'primary'} autoFocus={!destructive}>
                    {confirmText}
                </Button>
            </DialogActions>
        </Dialog>
    );
    return [confirm, element];
}
