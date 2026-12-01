import { LinearProgress, linearProgressClasses, styled } from '@mui/material';
import { useEffect, useState } from 'react';
import { Button } from 'react-bootstrap';
import { useLocation, useSearchParams } from 'react-router';
import './App.css';
import { downloadFromAttachmentUrls } from './disbox-file-manager.js';
import { formatSize, isAbortError, pickLocationAsWritable } from './file-utils.js';
import { getExtensionStatus } from './lib/extension.js';
import { parseShareLink } from './lib/share-link.js';
import NavigationBar from './NavigationBar.jsx';

const BorderLinearProgress = styled(LinearProgress)(() => ({
    height: 20,
    borderRadius: 5,
    [`& .${linearProgressClasses.bar}`]: {
        borderRadius: 5,
    },
}));

/** Page opened from a share link: downloads the shared file. */
function File() {
    const [searchParams] = useSearchParams();
    const { hash } = useLocation();
    const [link, setLink] = useState({ status: 'loading' });
    const [progressValue, setProgressValue] = useState(-1);
    const [currentlyDownloading, setCurrentlyDownloading] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);
    const [usesProxy, setUsesProxy] = useState(false);

    useEffect(() => {
        let active = true;
        parseShareLink(searchParams, hash).then(
            (parsed) => active && setLink(parsed ? { status: 'ready', ...parsed } : { status: 'invalid' }),
            () => active && setLink({ status: 'invalid' }),
        );
        getExtensionStatus().then((status) => active && setUsesProxy(!status.installed));
        return () => {
            active = false;
        };
    }, [searchParams, hash]);

    useEffect(() => {
        if (link.status !== 'ready') {
            return undefined;
        }
        const previousTitle = document.title;
        document.title = link.name;
        return () => {
            document.title = previousTitle;
        };
    }, [link]);

    const onProgress = (value, total) => {
        if (total > 0) {
            setProgressValue(Math.min(100, Math.round((value / total) * 100)));
        }
    };

    async function download() {
        let writer;
        try {
            writer = await pickLocationAsWritable(link.name);
        } catch (error) {
            if (!isAbortError(error)) {
                setErrorMessage(`Could not save the file. ${error.message}`);
            }
            return;
        }
        setErrorMessage(null);
        setCurrentlyDownloading(true);
        setProgressValue(0);
        try {
            await downloadFromAttachmentUrls(link.urls, writer, onProgress, link.size);
            setProgressValue(100);
        } catch (error) {
            setProgressValue(-1);
            setErrorMessage(`Download failed. ${error.message}`);
        } finally {
            setCurrentlyDownloading(false);
        }
    }

    if (link.status === 'loading') {
        return null;
    }

    if (link.status === 'invalid') {
        return (
            <main className="App App-header" style={{ color: "red", justifyContent: "center", height: "100vh" }}>
                <h1 style={{ fontSize: "2rem" }}>
                    <b>Oops, something went wrong.</b>
                </h1>
                <p style={{ color: "black", fontSize: "1.25rem" }}>This share link is incomplete or damaged.</p>
            </main>
        );
    }

    return (<div>
        <NavigationBar />
        <main className="App App-header" style={{ color: "black" }}>
            <div className="page-panel" style={{ height: "90vh" }}>
                <div style={{ marginTop: "25%", marginBottom: "25%" }}>
                    <h1 style={{ fontSize: "clamp(1.75rem, 6vw, 3rem)", display: "inline", overflowWrap: "anywhere" }} className='mt-3'>
                        <b>{link.name}</b>
                    </h1>
                    <span className="h1" style={{ marginLeft: "1rem", fontSize: "1.25rem", display: "inline", color: "#6c6c6c" }}>
                        <b>{link.size === null ? '' : formatSize(link.size)}</b>
                    </span>
                    <Button type="button" variant="primary" disabled={currentlyDownloading} onClick={download} style={{ margin: "auto", marginTop: "1rem", fontSize: "2rem", display: "block" }}><b>Download</b></Button>
                    {currentlyDownloading &&
                        <BorderLinearProgress variant="determinate" value={Math.max(progressValue, 0)} aria-label={`Downloading ${link.name}`} style={{ width: "50%", marginLeft: "25%", marginTop: "1rem" }} />
                    }
                    <div role="status">
                        {(!currentlyDownloading && progressValue === 100) &&
                            <p className="h1" style={{ fontSize: "2rem", display: "block", marginTop: "1rem" }}><b>Download complete.</b></p>
                        }
                    </div>
                    {errorMessage && <p role="alert" style={{ color: "#b02a37", fontSize: "1.1rem", marginTop: "1rem" }}>{errorMessage}</p>}
                    {usesProxy && (
                        <p style={{ fontSize: "0.95rem", color: "#555555", marginTop: "1.5rem" }}>
                            Without the Disbox browser extension, the download goes through a public proxy (allOrigins),
                            which can see the file.
                        </p>
                    )}
                </div>
            </div>
        </main>
    </div>);
}

export default File;
