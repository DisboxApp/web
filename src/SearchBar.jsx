import { Autocomplete, TextField } from '@mui/material';
import { useMemo, useState } from 'react';

function buildIndex(manager) {
    const options = [];
    const byPath = new Map();
    const byExtension = new Map();
    if (!manager) {
        return { options, byPath, byExtension };
    }
    for (const item of manager.walk('')) {
        if (byPath.has(item.path)) {
            continue;
        }
        byPath.set(item.path, item);
        options.push(item.path);
        // The key an item is stored under is always a string; legacy rows can have a null `name`.
        const name = item.pathParts.at(-1);
        if (item.type !== 'directory' && name.includes('.')) {
            const extension = name.split('.').pop().toLowerCase();
            byExtension.set(extension, [...(byExtension.get(extension) ?? []), item.path]);
        }
    }
    return { options, byPath, byExtension };
}

function search(index, value) {
    const terms = value.split(' ');
    const extensionTerms = terms.filter((term) => term.startsWith('ext:'));
    const textTerms = terms.filter((term) => !term.startsWith('ext:'));
    const query = textTerms.join(' ');
    const matches = index.options.filter((option) => textTerms.some((term) => option.toLowerCase().includes(term.toLowerCase())));
    if (index.byPath.has(query)) {
        matches.unshift(query);
    }
    for (const term of extensionTerms) {
        matches.push(...(index.byExtension.get(term.slice(4).toLowerCase()) ?? []));
    }
    return [...new Set(matches)];
}

/**
 * Searches every file and folder by path, with `ext:<extension>` filters.
 * Choosing a folder opens it; Enter shows every match.
 */
function SearchBar({ manager, version, placeholder = 'Search', onShowFolder, onShowResults }) {
    // `version` changes after every modification of the file tree.
    const index = useMemo(() => buildIndex(manager, version), [manager, version]);
    const [value, setValue] = useState('');
    const options = useMemo(() => search(index, value), [index, value]);

    const showResults = (selected = value) => {
        const item = index.byPath.get(selected);
        if (item?.type === 'directory') {
            onShowFolder(item.pathParts);
            return;
        }
        onShowResults(options.map((option) => index.byPath.get(option).pathParts));
    };

    return (
        <Autocomplete
            freeSolo
            disableClearable
            options={options}
            filterOptions={(candidates) => candidates}
            inputValue={value}
            onInputChange={(event, newValue) => setValue(newValue)}
            onChange={(event, selected) => {
                if (typeof selected === 'string') {
                    setValue(selected);
                    showResults(selected);
                }
            }}
            onKeyDown={(event) => {
                // Enter also confirms IME composition (Japanese, Chinese, Korean…): ignore it then.
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                    showResults();
                }
            }}
            renderInput={(params) => <TextField {...params} type="search" label={placeholder} />}
        />
    );
}

export default SearchBar;
