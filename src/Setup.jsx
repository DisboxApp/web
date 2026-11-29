import { useEffect, useRef, useState } from 'react';
import { Button, Form } from 'react-bootstrap';
import { useNavigate } from 'react-router';
import './App.css';
import { parseWebhookUrl } from './lib/webhook.js';
import { saveWebhookUrl } from './lib/storage.js';
import NavigationBar from './NavigationBar.jsx';

const INPUT_ID = 'webhookUrl';
const HINT_ID = 'webhookUrl-hint';
const ERROR_ID = 'webhookUrl-error';
const stepStyle = { color: '#555555' };

function Setup() {
    const navigate = useNavigate();
    const inputRef = useRef(null);
    const announceTimer = useRef(null);
    const [error, setError] = useState(() => parseWebhookUrl('').error);
    const [invalidShown, setInvalidShown] = useState(false);
    const [announcement, setAnnouncement] = useState('');
    const [remember, setRemember] = useState(true);
    const [saveFailed, setSaveFailed] = useState(false);

    // The browser's own validation (and :user-invalid styling) uses the same message.
    useEffect(() => {
        inputRef.current?.setCustomValidity(error ?? '');
    }, [error]);

    useEffect(() => () => clearTimeout(announceTimer.current), []);

    // aria-invalid follows :user-invalid, so the error is only reported after the user has
    // changed the field and left it, or tried to continue.
    const syncInvalidState = (announce) => {
        const input = inputRef.current;
        const shown = Boolean(input?.matches(':user-invalid'));
        setInvalidShown(shown);
        clearTimeout(announceTimer.current);
        setAnnouncement('');
        if (shown && announce) {
            // Wait until the screen reader has announced the element that receives focus next.
            announceTimer.current = setTimeout(() => setAnnouncement(`Webhook URL: ${input.validationMessage}`), 500);
        }
    };

    const onChange = (event) => {
        const message = parseWebhookUrl(event.target.value).error ?? null;
        event.target.setCustomValidity(message ?? '');
        setError(message);
        setSaveFailed(false);
        if (invalidShown) {
            syncInvalidState(false);
        }
    };

    const onSubmit = (event) => {
        event.preventDefault();
        const result = parseWebhookUrl(inputRef.current.value);
        if ('error' in result) {
            setError(result.error);
            inputRef.current.focus();
            return;
        }
        if (!saveWebhookUrl(result.url, { remember })) {
            setSaveFailed(true);
            return;
        }
        navigate('/');
    };

    const describedBy = invalidShown ? `${HINT_ID} ${ERROR_ID}` : HINT_ID;

    return (<div>
        <NavigationBar />
        <main className="App App-header" style={{ color: "black" }}>
            <div className="page-panel">
                <h1 className="mt-3 display-title">
                    <b>Setup</b>
                </h1>
                <p className="h1" style={{ fontSize: "clamp(1.25rem, 3.5vw, 2rem)" }}>
                    <b>Just a few steps and we're ready to go.</b>
                </p>
                <div style={{ fontSize: "clamp(1.1rem, 2.5vw, 1.5rem)", textAlign: "left", width: "min(80%, 100%)", margin: "2rem auto" }} className="mt-4">
                    <b style={stepStyle}>1.</b> Open a <a href="https://discord.com/app" target="_blank" rel="noopener noreferrer">Discord</a> account, if you don't already have one.
                    <div style={{ height: "1rem" }} />
                    <b style={stepStyle}>2.</b> Open a new server.
                    Don't share this server with anyone, as it will be used to store your files.
                    <div style={{ height: "1rem" }} />
                    <b style={stepStyle}>3.</b> Open <b>Server Settings</b> from the top left menu, select <b>Integrations</b> and click <b>Create Webhook</b>.
                    <div style={{ height: "1rem" }} />
                    <b style={stepStyle}>4.</b> Copy the URL of the webhook you just created by clicking on the <b>Copy Webhook URL</b> button.
                    <div style={{ height: "1rem" }} />
                    This URL will be used as your password for the Disbox client and it provides full access to all your files, so don't share it with anyone or store it anywhere.
                    You can always access this URL from the Integrations menu again, if you forget it.
                    <div style={{ height: "1rem" }} />
                    <label htmlFor={INPUT_ID}><b style={stepStyle}>5.</b> Paste your URL here:</label>
                </div>
                <Form onSubmit={onSubmit} style={{ width: "min(80%, 100%)", margin: "auto", textAlign: "left" }}>
                    <Form.Group>
                        <Form.Text id={HINT_ID} as="p" muted style={{ fontSize: "1rem" }}>
                            It looks like https://discord.com/api/webhooks/123…/abc…
                        </Form.Text>
                        <Form.Control
                            ref={inputRef}
                            id={INPUT_ID}
                            type="password"
                            placeholder="Webhook URL"
                            required
                            autoComplete="off"
                            spellCheck={false}
                            style={{ fontSize: "clamp(1.25rem, 3vw, 2rem)" }}
                            aria-invalid={invalidShown}
                            aria-describedby={describedBy}
                            onChange={onChange}
                            onBlur={() => syncInvalidState(true)}
                            onInvalid={() => requestAnimationFrame(() => syncInvalidState(false))}
                        />
                        <div id={ERROR_ID} className="field-error">
                            <span role="img" aria-label="Error">⚠</span> {error}
                        </div>
                    </Form.Group>
                    <Form.Check
                        className="mt-3"
                        style={{ fontSize: "1.1rem" }}
                        id="remember-webhook"
                        type="checkbox"
                        label="Keep me signed in on this device"
                        checked={remember}
                        onChange={(event) => setRemember(event.target.checked)}
                    />
                    {saveFailed && (
                        <p role="alert" className="mt-2" style={{ color: "#b02a37" }}>
                            Your browser blocked saving the webhook URL. Allow site data for this site and try again.
                        </p>
                    )}
                    <Button type="submit" variant="primary" style={{ width: "100%", marginTop: "1rem", fontSize: "clamp(1.25rem, 3vw, 2rem)" }}><b>Continue</b></Button>
                </Form>
                <div className="visually-hidden" aria-live="polite">{announcement}</div>
            </div>
        </main>
    </div>
    );
}

export default Setup;
