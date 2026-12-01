// Single Page Apps for GitHub Pages (MIT License, https://github.com/rafgraph/spa-github-pages).
// GitHub Pages answers deep links such as /web/file/?name=… with 404.html, which redirects to
// /web/?/file/&name=…; this restores the original URL before the router reads it. It used to be an
// inline <script> in index.html and runs here so the Content Security Policy needs no inline scripts.
(function restoreRedirectedUrl(location) {
    if (location.search[1] === '/') {
        const decoded = location.search.slice(1).split('&').map((part) => part.replace(/~and~/g, '&')).join('?');
        window.history.replaceState(null, null, location.pathname.slice(0, -1) + decoded + location.hash);
    }
})(window.location);
