import { useEffect, useState } from 'react';

/**
 * Tracks the width of an element (so layouts adapt to their own space, not only the viewport).
 * @param {Element | null} element
 * @returns {number | null} null until measured
 */
export function useElementWidth(element) {
    const [width, setWidth] = useState(null);
    useEffect(() => {
        if (!element) {
            return undefined;
        }
        const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
        observer.observe(element);
        return () => observer.disconnect();
    }, [element]);
    return width;
}
