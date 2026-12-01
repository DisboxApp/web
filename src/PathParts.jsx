import { Button } from '@mui/material';

/**
 * Breadcrumbs from the root ("Storage") to the current folder. `path` is null while
 * search results are shown.
 */
export default function PathParts({ path, onNavigate }) {
    const crumbs = [{ name: 'Storage', parts: [] }, ...(path ?? []).map((name, index) => ({ name, parts: path.slice(0, index + 1) }))];
    return (
        <nav className="path-parts" aria-label="Breadcrumbs">
            <ol>
                {crumbs.map((crumb, index) => (
                    <li key={JSON.stringify(crumb.parts)}>
                        <Button
                            onClick={() => onNavigate(crumb.parts)}
                            aria-current={path !== null && index === crumbs.length - 1 ? 'page' : undefined}
                        >
                            {crumb.name}
                            <span aria-hidden="true">&nbsp;&gt;</span>
                        </Button>
                    </li>
                ))}
            </ol>
        </nav>
    );
}
