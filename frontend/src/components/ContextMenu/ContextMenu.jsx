import { useLayoutEffect, useEffect, useRef } from 'react';
import './ContextMenu.css';

// Shared menu controlled by ContextMenuProvider.
function ContextMenu({ x, y, items, trigger, tone, onClose }) {
    const menuRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target) && !trigger?.contains(e.target)) {
                onClose();
            }
        };

        const previous = trigger || document.activeElement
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
        window.addEventListener('resize', onClose)
        window.addEventListener('scroll', handleClickOutside, true)
        const timeoutId = setTimeout(() => {
            document.addEventListener('pointerdown', handleClickOutside);
        }, 0);

        return () => {
            clearTimeout(timeoutId);
            document.removeEventListener('keydown', keys);
            document.removeEventListener('pointerdown', handleClickOutside);
            window.removeEventListener('resize', onClose);
            window.removeEventListener('scroll', handleClickOutside, true);
        };
    }, [onClose, trigger]);

    // Position the measured DOM element before painting.
    useLayoutEffect(() => {
        const menu = menuRef.current;
        const edge = 8;
        const left = Math.min(x, window.innerWidth - menu.offsetWidth - edge);
        const top = Math.min(y, window.innerHeight - menu.offsetHeight - edge);
        menu.style.left = `${Math.max(edge, left)}px`;
        menu.style.top = `${Math.max(edge, top)}px`;
    }, [x, y, items]);

    // Handle item click
    const handleItemClick = (item) => {
        if (item.disabled) return;

        trigger?.focus({ preventScroll: true });
        if (item.onClick) {
            item.onClick();
        }

        // Hide the menu after clicking
        onClose();
    };


    return (
        <div
            ref={menuRef}
            className={tone ? 'context-menu track-menu' : 'context-menu'}
            id={trigger && trigger.id + '-actions'}
            role={trigger && 'group'}
            aria-labelledby={trigger?.id}
            style={{ '--tone': tone }}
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
                        {item.icon}
                        {item.label}
                    </button>
                );
            })}
        </div>
    );
}

ContextMenu.displayName = 'ContextMenu';

export default ContextMenu;
