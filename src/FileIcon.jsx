import {
    faFile, faFileAudio, faFileCode, faFileExcel, faFileImage, faFileLines, faFilePdf,
    faFilePowerpoint, faFileVideo, faFileWord, faFileZipper, faFolder,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

// MIME type prefixes, checked in order.
const ICONS = [
    ['image', faFileImage],
    ['audio', faFileAudio],
    ['video', faFileVideo],
    ['application/pdf', faFilePdf],
    ['application/msword', faFileWord],
    ['application/vnd.ms-word', faFileWord],
    ['application/vnd.oasis.opendocument.text', faFileWord],
    ['application/vnd.openxmlformats-officedocument.wordprocessingml', faFileWord],
    ['application/vnd.ms-excel', faFileExcel],
    ['application/vnd.openxmlformats-officedocument.spreadsheetml', faFileExcel],
    ['application/vnd.oasis.opendocument.spreadsheet', faFileExcel],
    ['application/vnd.ms-powerpoint', faFilePowerpoint],
    ['application/vnd.openxmlformats-officedocument.presentationml', faFilePowerpoint],
    ['application/vnd.oasis.opendocument.presentation', faFilePowerpoint],
    ['text/plain', faFileLines],
    ['text/html', faFileCode],
    ['application/json', faFileCode],
    ['application/gzip', faFileZipper],
    ['application/zip', faFileZipper],
    ['inode/directory', faFolder],
];

function getIcon(mimeType) {
    return ICONS.find(([prefix]) => mimeType.startsWith(prefix))?.[1] ?? faFile;
}

function FileIcon({ mimeType }) {
    return (
        <div>
            <FontAwesomeIcon icon={getIcon(mimeType)} size="xl" title={mimeType === 'inode/directory' ? 'Folder' : 'File'} />
        </div>
    );
}

export default FileIcon;
