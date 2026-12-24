import { useLayoutEffect, useEffect, useRef } from 'react';
import './ContextMenu.css';

// Shared menu controlled by ContextMenuProvider.
function ContextMenu({ visible, x, y, items, onClose }) {
    const menuRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) {
                onClose();
            }
        };

        if (!visible) return
        const previous = document.activeElement
        const keys = e => {
            const buttons = [...menuRef.current.querySelectorAll('button:enabled')]
            if (e.key === 'Escape' || e.key === 'Tab') {
                onClose()
                previous?.focus({ preventScroll: true })
            } else if (buttons.length && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                e.preventDefault()
                buttons[(buttons.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus()
            }
        }
        menuRef.current.querySelector('button:enabled')?.focus({ preventScroll: true })
        document.addEventListener('keydown', keys)
        const timeoutId = setTimeout(() => {
            document.addEventListener('pointerdown', handleClickOutside);
        }, 0);

        return () => {
            clearTimeout(timeoutId);
            document.removeEventListener('keydown', keys);
            document.removeEventListener('pointerdown', handleClickOutside);
        };
    }, [onClose, visible]);

    // Position the measured DOM element before painting.
    useLayoutEffect(() => {
        if (!visible || !menuRef.current) return;

        const menu = menuRef.current;
        const menuRect = menu.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        let adjustedX = x;
        let adjustedY = y;

        // Adjust horizontal position if menu overflows right edge
        if (x + menuRect.width > viewportWidth) {
            adjustedX = viewportWidth - menuRect.width - 10;
        }

        // Adjust vertical position if menu overflows bottom edge
        if (y + menuRect.height > viewportHeight) {
            adjustedY = viewportHeight - menuRect.height - 10;
        }

        menu.style.left = `${Math.max(0, adjustedX)}px`;
        menu.style.top = `${Math.max(0, adjustedY)}px`;
    }, [visible, x, y, items]);

    if (!visible) return null;

    // Handle item click
    const handleItemClick = (item) => {
        if (item.disabled) return;

        // Call the item's onClick handler
        if (item.onClick) {
            item.onClick();
        }

        // Hide the menu after clicking
        onClose();
    };


    return (
        <div
            ref={menuRef}
            className="context-menu"
            style={{
                left: `${x}px`,
                top: `${y}px`
            }}
        >
            {items.map((item, index) => {
                // Render separator
                if (item.separator) {
                    return <div key={`separator-${index}`} className="context-menu-separator" />;
                }

                // Render menu item
                return (
                    <button
                        key={index}
                        className={`context-menu-item ${item.danger ? 'danger' : ''} ${item.disabled ? 'disabled' : ''}`}
                        onClick={() => handleItemClick(item)}
                        disabled={item.disabled}
                    >
                        {item.label}
                    </button>
                );
            })}
        </div>
    );
}

ContextMenu.displayName = 'ContextMenu';

export default ContextMenu;
