import { Box, IconButton, LinearProgress, linearProgressClasses, Paper, Snackbar, Typography } from '@mui/material';
import { styled } from '@mui/material/styles';
import { GridCloseIcon } from '@mui/x-data-grid';
import { useId } from 'react';

const BorderLinearProgress = styled(LinearProgress)(({ theme }) => ({
    height: 10,
    borderRadius: 5,
    [`&.${linearProgressClasses.colorPrimary}`]: {
        backgroundColor: theme.palette.grey[theme.palette.mode === 'light' ? 200 : 800],
    },
    [`& .${linearProgressClasses.bar}`]: {
        borderRadius: 5,
        backgroundColor: theme.palette.mode === 'light' ? '#1a90ff' : '#308fe8',
    },
}));

/**
 * Progress of the current operation. The bar is labelled by the operation name; completion is
 * announced separately through a status region so screen readers are not flooded with updates.
 */
export default function ProgressToast({ task, open, onClose }) {
    const labelId = useId();
    const percent = task && task.total > 0 ? Math.min(100, Math.round((task.done / task.total) * 100)) : null;
    return (
        <Snackbar open={open && task !== null} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
            <Paper elevation={6} sx={{ width: 'min(500px, calc(100vw - 16px))', px: 1, pt: 1, pb: 0.5 }}>
                <Typography id={labelId} variant="body2" noWrap>{task?.label}</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', mt: 0.5 }}>
                    <Box sx={{ flex: 1, mr: 1 }}>
                        <BorderLinearProgress
                            variant={percent === null ? 'indeterminate' : 'determinate'}
                            value={percent ?? 0}
                            aria-labelledby={labelId}
                        />
                    </Box>
                    <Typography variant="body2" sx={{ minWidth: 35 }}>{percent === null ? '' : `${percent}%`}</Typography>
                    <IconButton size="small" aria-label="Hide progress" onClick={onClose}>
                        <GridCloseIcon fontSize="small" />
                    </IconButton>
                </Box>
            </Paper>
        </Snackbar>
    );
}
