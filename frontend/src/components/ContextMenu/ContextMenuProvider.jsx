import { useState, useCallback } from 'react';
import ContextMenu from './ContextMenu';

import { ContextMenuContext } from './useContextMenu';

export function ContextMenuProvider({ children }) {
    const [menu, setMenu] = useState(null);

    const openMenu = (x, y, items, options = {}) => {
        setMenu({ x, y, items, ...options });
    };

    const closeMenu = useCallback(() => setMenu(null), []);

    return (
        <ContextMenuContext.Provider value={{ openMenu, closeMenu, triggerId: menu?.trigger?.id }}>
            {children}
            {menu && <ContextMenu {...menu} onClose={closeMenu} />}
        </ContextMenuContext.Provider>
    );
}
