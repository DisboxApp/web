import './spa-redirect.js';

import { config as fontAwesomeConfig } from '@fortawesome/fontawesome-svg-core';
import '@fortawesome/fontawesome-svg-core/styles.css';
import 'bootstrap/dist/css/bootstrap.css';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import FramedNotice from './FramedNotice.jsx';
import './index.css';
import { getWebhookUrl } from './lib/storage.js';

// Font Awesome injects its stylesheet with innerHTML by default, which Trusted Types blocks;
// the same stylesheet is imported above instead.
fontAwesomeConfig.autoAddCss = false;

const App = lazy(() => import('./App.jsx'));
const File = lazy(() => import('./File.jsx'));
const Home = lazy(() => import('./Home.jsx'));
const Setup = lazy(() => import('./Setup.jsx'));

function HomeOrApp() {
    return getWebhookUrl() === null ? <Home /> : <App />;
}

const basename = import.meta.env.BASE_URL.replace(/\/$/, '');

// The page holds the webhook URL, which works like a password. GitHub Pages cannot send
// `frame-ancestors`/`X-Frame-Options`, so the app refuses to render inside a frame instead.
const framed = window.top !== window.self;

createRoot(document.getElementById('root')).render(
    <StrictMode>
        {framed ? <FramedNotice /> : (
            <BrowserRouter basename={basename}>
                <Suspense fallback={null}>
                    <Routes>
                        <Route index element={<HomeOrApp />} />
                        <Route path="home" element={<Home />} />
                        <Route path="setup" element={<Setup />} />
                        <Route path="file" element={<File />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                </Suspense>
            </BrowserRouter>
        )}
    </StrictMode>,
);
