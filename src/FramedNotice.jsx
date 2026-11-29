export default function FramedNotice() {
    return (
        <main className="App App-header framed-notice">
            <h1>Disbox cannot be used inside another page</h1>
            <p>
                To keep your webhook URL safe, Disbox only works in its own tab.{' '}
                <a href={window.location.href} target="_blank" rel="noopener noreferrer">Open Disbox in a new tab</a>
            </p>
        </main>
    );
}
