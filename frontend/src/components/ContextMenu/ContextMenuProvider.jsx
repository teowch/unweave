import React, { useState, useCallback } from 'react';
import ContextMenu from './ContextMenu';

import { ContextMenuContext } from './useContextMenu';

export function ContextMenuProvider({ children }) {
    const [menu, setMenu] = useState({
        visible: false,
        x: 0,
        y: 0,
        items: []
    });

    const openMenu = (x, y, items) => {
        setMenu({
            visible: true,
            x,
            y,
            items
        });
    };

    const closeMenu = useCallback(() => {
        setMenu(m => ({ ...m, visible: false }));
    }, []);

    return (
        <ContextMenuContext.Provider value={{ openMenu, closeMenu }}>
            {children}
            <ContextMenu {...menu} onClose={closeMenu} />
        </ContextMenuContext.Provider>
    );
}
