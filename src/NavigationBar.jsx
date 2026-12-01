import { Button as MuiButton, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import { useId, useState } from 'react';
import { Container, Nav, Navbar } from 'react-bootstrap';
import { Link, NavLink, useNavigate } from 'react-router';
import { SOURCE_CODE_URL } from './config.js';
import { clearWebhookUrl, getWebhookUrl } from './lib/storage.js';

function SignOut() {
    const [open, setOpen] = useState(false);
    const navigate = useNavigate();
    const titleId = useId();
    const signOut = () => {
        clearWebhookUrl();
        setOpen(false);
        navigate('/home', { replace: true });
    };
    return (
        <>
            <Nav.Link as="button" type="button" onClick={() => setOpen(true)}>Sign out</Nav.Link>
            <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby={titleId}>
                <DialogTitle id={titleId} component="h1">Sign out?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        Your webhook URL will be removed from this browser. Your files stay on Discord;
                        paste the same webhook URL on the Setup page to see them again.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <MuiButton onClick={() => setOpen(false)} autoFocus>Cancel</MuiButton>
                    <MuiButton variant="contained" onClick={signOut}>Sign out</MuiButton>
                </DialogActions>
            </Dialog>
        </>
    );
}

function NavigationBar() {
    const signedIn = getWebhookUrl() !== null;
    return (
        <Navbar bg="dark" variant="dark" className="font" expand="md" aria-label="Main">
            <Container>
                <Navbar.Brand as={Link} to="/"><b style={{ fontSize: '1.3rem' }}>Disbox</b></Navbar.Brand>
                <Navbar.Toggle aria-controls="main-navigation" />
                <Navbar.Collapse id="main-navigation">
                    <Nav className="me-auto">
                        <Nav.Link as={NavLink} to="/home">Home</Nav.Link>
                        <Nav.Link as={NavLink} to="/setup">Setup</Nav.Link>
                    </Nav>
                    <Nav>
                        <Nav.Link href="https://github.com/DisboxApp/web" target="_blank" rel="noopener noreferrer">Source code</Nav.Link>
                        <Nav.Link href={`$"https://github.com/DisboxApp/web/issues"`} target="_blank" rel="noopener noreferrer">Report problems</Nav.Link>
                        {signedIn && <SignOut />}
                    </Nav>
                </Navbar.Collapse>
            </Container>
        </Navbar>
    );
}

export default NavigationBar;
