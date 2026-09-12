import { createContext, useContext } from 'react';

export const ContextMenuContext = createContext(null);

// Custom hook to use the context menu
export function useContextMenu() {
    const context = useContext(ContextMenuContext);
    if (!context) {
        throw new Error('useContextMenu must be used within a ContextMenuProvider');
    }
    return context;
}