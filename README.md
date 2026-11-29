# Disbox Web Client

### Try Disbox here: https://disboxapp.github.io/web

This is the web client for the Disbox project.

Disbox is a cloud storage service that stores your files on discord. It bypasses the file size limit by splitting files into chunks, and wraps everything in a virtual file system.

Using Discord allows for easy and secure logins, fast uploads and downloads, multiple drives, and easy access management.

# Features

| Feature                    | Support                  | UI                                    | JavaScript API                                        |
|----------------------------|--------------------------|---------------------------------------|-------------------------------------------------------|
| Login using Webhook URL    | ✅                        | Setup page                            | `DisboxFileManager.create(webhookUrl)`                |
| Upload files               | ✅                        | "Upload file" button, or drag and drop files onto the list | `uploadFile(path, file, onProgress)`  |
| Create folders             | ✅                        | "New folder" button                   | `createDirectory(path)`                               |
| Download files             | ✅                        | "Download" column                     | `downloadFile(path, fileSystemWritable, onProgress)`  |
| Share files             | ✅                        | "Share" column                     | `getAttachmentUrls(path)`  |
| Delete files and folders   | ✅                        | "Delete" column                       | `deleteFile(path, onProgress, { recursive })`         |
| Rename                     | ✅                        | Double-click name column             | `renameFile(path, newName)`                           |
| Show folder                | ✅                        | Double-click row (except name column), or Enter | `getChildren(path)`                         |
| Sort              | ✅ UI Only                | Click column header                  | -                                                     |
| Filter              | ✅ UI Only                | Click 3 dots on column headers                  | -                                                     |
| Search                     | ✅ UI Only                | Search bar                            | -                                                     |
| File icons      | ✅ UI Only             | On the left of the file name                                     | -                                                     |
| Move                       | ✅                        | "Move to…" in the right-click menu    | `moveFile(path, newParentPath)`                       |
| Edit files                 | ✅                        | "Replace…" in the right-click menu    | `uploadFile(path, file, onProgress)` on an existing file |
| Right-click menu      | ✅ UI Only               | Right-click a row, the "⋮" button, or the Menu key / Shift+F10 | -                         |
| Mobile      | ✅ UI Only               | Responsive layout                     | -                                                     |
| Delete non-empty folders   | ✅                        | "Delete" column (asks for confirmation) | `deleteFile(path, onProgress, { recursive: true })` |
| Upload folders             | ✅                        | "Upload folder" button, or drag and drop folders | `uploadItems(path, items, onProgress)`     |
| Download folders           | ✅                        | "Download" column (saved as a ZIP file) | `downloadZip(paths, fileSystemWritable, onProgress)` |

Several selected rows can be downloaded (as one ZIP file), moved or deleted together from the right-click menu.

...And more!

Suggestions and contributions are welcome!

# How it works

In essence, Disbox simply takes your upload files, and splits them to fit in Discord's file size limit (currently 10 MB for webhook attachments; smaller chunks are used automatically if Discord rejects a chunk). It then stores metadata about the file like the file name and path in a separate central database. This allows for a simple way to manage your files and download them back as one chunk.

## Technical Details

This section will include techincal details about how Disbox is implemented. It exists to help understand why Disbox does requires certain things and what are it's limitations. 
It also includes challenges in implementing a project like this, for people who are interested.

### Database

Disbox's database only stores file metadata, and the message IDs that contain the attachments for the files. Disbox uses webhook URLs as accounts, which are hashed on the client side. This means that even though disbox has the message ID, it can't access the message itself - so it can't access any of your files.

### Discord API

#### Webhooks

There are 2 main ways to implement this project:
- Bots: bots have a lot of permissions, and can eliminate the need for a database, storing everything, even metadata, on Discord itself. This is not recommended for 2 reasons:
    - Storing the metadata on Discord itself would make fetching the file system a much slower process.
    - It requires every user to create a bot account, which is a hassle, and makes using Disbox a lot more difficult.
- Webhooks: While webhooks have very minimal permissions, they are very easy to create. This is the main reason Disbox uses webhooks and not bots.

#### CORS

As with any secure site, discord doesn't allow other websites to fetch and download data from the API. This is a big issue, because it blocks the ability to download your files from the web client directly.

There are 2 main ways to solve this, and because both are viable and fit for different use cases, Disbox implements both.

- Proxy: All downloaded are forwarded to an external proxy, which downloads the files and sends them back to the client. Disbox uses the [allOrigins](https://allorigins.win) proxy for this. This option is less secure as it exposes your data to the proxy. It also decreases download speeds as the proxy's server may be slower than Discord' servers.

- Browser extension: Instead of forwarding the requests to an external source, Disbox uses an extension to download the files. This is the recommended option, but it requires a browser extension to be installed by every user, which is not always an option.

Only Discord attachment URLs (`cdn.discordapp.com`, `media.discordapp.net`) are ever downloaded, and a download whose size does not match the file is discarded instead of being saved.

#### Share links

A share link contains the Discord download URLs of the file. Discord signs these URLs and they expire after about 24 hours, so share links stop working after that.

# Security and privacy

- The webhook URL works like a password. It is stored in this browser only (`localStorage`, or `sessionStorage` when "Keep me signed in on this device" is unchecked) and removed by "Sign out". The server only receives its SHA-256 hash.
- The production build sends a strict Content Security Policy (as a `<meta>` tag, since GitHub Pages cannot set headers): scripts only from the site itself, network requests only to the Disbox server, the Discord API and the download proxy, and [Trusted Types](https://developer.mozilla.org/docs/Web/API/Trusted_Types_API) enforcement.
- The app refuses to run inside a frame on another site.

# Compatibility

This version keeps every existing account, file and link working:

- Accounts are still identified by the same hash of the webhook URL, and the `webhookUrl` key in `localStorage` is unchanged. Users whose files were stored under the older `discordapp.com` webhook address now see them again.
- Files keep the same storage format (chunks named `<file id>_<index>`, message IDs stored as a JSON array), so files uploaded by any version can be downloaded by any other.
- Share links created by earlier versions still work, and new links can be opened by earlier versions.
- It works with the current [Disbox server](https://github.com/DisboxApp/server) and with older server deployments, with or without the [browser extension](https://github.com/DisboxApp/extension).

# Development

Requirements: Node.js 22.22 or later (Node.js 24 LTS recommended).

```sh
npm ci            # install the exact dependency versions from package-lock.json
npm run dev       # development server at http://localhost:5173/web/
npm test          # unit tests (Vitest)
npm run lint      # ESLint
npm run build     # production build in build/
npm run preview   # serve the production build at http://localhost:4173/web/
npm run deploy    # build and publish build/ to the gh-pages branch
```

Optional build settings (environment variables, for example in a `.env.local` file):

| Variable | Default | Purpose |
|---|---|---|
| `VITE_SERVER_URL` | `https://disbox-server.fly.dev` | Disbox server to use (for a self-hosted or local server) |
| `VITE_DISCORD_API_URL` | `https://discordapp.com/api` | Discord API base URL |
| `VITE_EXTENSION_ID` | ID of the Chrome Web Store extension | ID of an unpacked extension during development |
| `VITE_BASE_PATH` | `/web/` | Path the app is served from |

The server URL and Discord API origins are added to the Content Security Policy automatically.
