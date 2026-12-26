import { useCallback, useLayoutEffect, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../common/Icon';
import './ContextMenu.css';

// The same picker can sit beside a context menu or below a toolbar button.
export function MenuButton({ item, onSelect, onOpenChange, disabled, className = 'context-menu-item' }) {
    const dropdown = !!onOpenChange;
    const [open, setOpen] = useState(false);
    const id = useId();
    const button = useRef(null);
    const panel = useRef(null);
    const leave = useRef(null);
    const focusFirst = useRef(false);

    useEffect(() => () => clearTimeout(leave.current), []);

    function show(keyboard = false) {
        if (disabled) return;
        clearTimeout(leave.current);
        if (open && keyboard) panel.current.querySelector('button:enabled')?.focus();
        focusFirst.current = keyboard && !open;
        if (!open) onOpenChange?.(true);
        setOpen(true);
    }

    const hide = useCallback(() => {
        clearTimeout(leave.current);
        if (panel.current?.contains(document.activeElement)) button.current.focus({ preventScroll: true });
        onOpenChange?.(false);
        setOpen(false);
    }, [onOpenChange]);

    useEffect(() => {
        // The parent context menu already handles dismissal for nested menus.
        if (!dropdown || !open) return;
        function outside(e) {
            if (!button.current?.contains(e.target) && !panel.current?.contains(e.target)) hide();
        }
        function escape(e) {
            if (e.key === 'Escape') hide();
        }
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('wheel', outside, true);
        document.addEventListener('keydown', escape);
        window.addEventListener('resize', hide);
        return () => {
            document.removeEventListener('pointerdown', outside, true);
            document.removeEventListener('wheel', outside, true);
            document.removeEventListener('keydown', escape);
            window.removeEventListener('resize', hide);
        };
    }, [dropdown, open, hide]);

    useLayoutEffect(() => {
        if (!open) return;
        const anchor = button.current.getBoundingClientRect();
        const flyout = panel.current;
        const edge = 8;
        let x, y;
        if (dropdown) {
            const below = window.innerHeight - anchor.bottom - edge;
            const above = anchor.top - edge;
            const up = below < flyout.offsetHeight && above > below;
            flyout.dataset.side = up ? 'top' : 'bottom';
            flyout.style.setProperty('--room', (up ? above : below) - 4 + 'px');
            x = anchor.right - flyout.offsetWidth;
            y = up ? anchor.top - flyout.offsetHeight : anchor.bottom;
        } else {
            const right = window.innerWidth - anchor.right - edge;
            const left = anchor.left - edge;
            const flip = right < flyout.offsetWidth && left > right;
            flyout.dataset.side = flip ? 'left' : 'right';
            flyout.style.maxWidth = Math.max(188, flip ? left : right) + 'px';
            x = flip ? anchor.left - flyout.offsetWidth : anchor.right;
            y = Math.min(anchor.top - 6, window.innerHeight - flyout.offsetHeight - edge);
        }
        flyout.style.left = Math.max(edge, Math.min(x, window.innerWidth - flyout.offsetWidth - edge)) + 'px';
        flyout.style.top = Math.max(edge, y) + 'px';
        if (focusFirst.current) {
            focusFirst.current = false;
            flyout.querySelector('button:enabled')?.focus({ preventScroll: true });
        }
        // A membership change can shrink the list and shift its sticky toolbar.
    }, [open, dropdown, item]);

    function handleKey(e) {
        if (e.target === button.current && e.key === (dropdown ? 'ArrowDown' : 'ArrowRight')) show(true);
        else if (dropdown && open && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
            stepFocus(panel.current.firstElementChild, e.key);
        } else if (open && (e.key === 'ArrowLeft' || e.key === 'Escape')) hide();
        else return;
        e.preventDefault();
        e.stopPropagation();
    }

    function select(entry) {
        if (entry.checked !== undefined) return entry.onClick();
        if (onSelect) return onSelect(entry);
        hide();
        entry.onClick();
    }

    const flyout = open && (
        <div className="context-flyout" ref={panel}>
            <div id={id} className="context-menu icon-menu" role="menu" aria-label={item.label}>
                {item.submenu.map((entry, i) => {
                    if (entry.separator) return <div key={'separator-' + i} className="context-menu-separator" />;
                    return (
                        <button key={entry.id ?? entry.label} type="button" className="context-menu-item"
                            role={entry.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                            aria-checked={entry.checked} title={entry.hint} onClick={() => select(entry)}>
                            {entry.icon}
                            <span className="context-label">{entry.label}</span>
                            {entry.checked && <Icon name={entry.checked === 'mixed' ? 'minus' : 'check'} size={16} />}
                        </button>
                    );
                })}
            </div>
        </div>
    );
    return (
        <div className="context-submenu" onKeyDown={handleKey}
            onBlur={e => {
                if (open && e.relatedTarget && !button.current.contains(e.relatedTarget)
                    && !panel.current?.contains(e.relatedTarget)) hide();
            }}
            onPointerEnter={e => { if (e.pointerType !== 'touch' && !e.buttons) show(); }}
            onPointerLeave={e => {
                if (open && e.pointerType !== 'touch') leave.current = setTimeout(hide, 140);
            }}>
            <button type="button" ref={button} className={className}
                disabled={disabled} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
                onClick={e => show(e.detail === 0)}>
                {item.icon}{item.label}<Icon name={dropdown ? 'down' : 'right'} size={14} />
            </button>
            {dropdown && open ? createPortal(flyout, document.body) : flyout}
        </div>
    );
}

function stepFocus(root, key) {
    const buttons = [...root.querySelectorAll('button:enabled')].filter(b => b.closest('.context-menu') === root);
    if (!buttons.length) return;
    const offset = key === 'ArrowDown' ? 1 : -1;
    buttons[(buttons.indexOf(document.activeElement) + offset + buttons.length) % buttons.length].focus();
}

// Shared by the global menu provider and the live song menu.
function ContextMenu({ x, y, items, trigger, tone, onClose }) {
    const menuRef = useRef(null);
    const hasSubmenu = items.some(item => item.submenu);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target) && !trigger?.contains(e.target)) {
                onClose();
            }
        };

        const previous = trigger || document.activeElement
        const keys = e => {
            const root = e.target.closest?.('.context-menu') || menuRef.current
            if (e.key === 'Escape' || e.key === 'Tab') {
                onClose()
                previous?.focus({ preventScroll: true })
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault()
                stepFocus(root, e.key)
            }
        }
        menuRef.current.querySelector('button:enabled')?.focus({ preventScroll: true })
        document.addEventListener('keydown', keys)
        window.addEventListener('resize', onClose)
        // Unchecking a song can shorten the list and scroll it automatically.
        // Only user scrolling outside the flyout should dismiss a multi-select menu.
        const scrollEvent = hasSubmenu ? 'wheel' : 'scroll'
        window.addEventListener(scrollEvent, handleClickOutside, true)
        const timeoutId = setTimeout(() => {
            document.addEventListener('pointerdown', handleClickOutside);
        }, 0);

        return () => {
            clearTimeout(timeoutId);
            document.removeEventListener('keydown', keys);
            document.removeEventListener('pointerdown', handleClickOutside);
            window.removeEventListener('resize', onClose);
            window.removeEventListener(scrollEvent, handleClickOutside, true);
        };
    }, [onClose, trigger, hasSubmenu]);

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
            className={tone ? 'context-menu icon-menu track-menu' : items.some(item => item.icon) ? 'context-menu icon-menu' : 'context-menu'}
            id={trigger && trigger.id + '-actions'}
            role={trigger && 'group'}
            aria-labelledby={trigger?.id}
            style={{ '--tone': tone || 'var(--primary)' }}
        >
            {items.map((item, index) => {
                // Render separator
                if (item.separator) {
                    return <div key={`separator-${index}`} className="context-menu-separator" />;
                }
                if (item.submenu) return <MenuButton key={index} item={item} onSelect={handleItemClick} />;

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
