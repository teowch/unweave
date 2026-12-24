import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { HeartIcon, PlusIcon, EditIcon, PackageIcon, SlidersIcon } from '../common/Icons';
import Brand from '../common/Brand';
import SupportModal from './SupportModal';
import './Sidebar.css';

export default function Sidebar() {
    const [supportOpen, setSupportOpen] = useState(false);
    const inProject = useLocation().pathname.startsWith('/library/');
    return <>
        <aside className={`sidebar ${inProject ? 'sidebar--workspace' : ''}`}>
            <div className="sidebar-header"><Brand /></div>
            <nav className="sidebar-nav" aria-label="Main navigation">
                <NavLink to="/split" title="Add song" aria-label="Add song" className={({ isActive }) => `nav-item nav-add ${isActive ? 'active' : ''}`}><PlusIcon size={18} /><span className="nav-label">Add song</span></NavLink>
                <p className="nav-group-label">WORKSPACE</p>
                <NavLink to="/library" title="Library" aria-label="Library" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><EditIcon size={18} /><span className="nav-label">Library</span></NavLink>
                <p className="nav-group-label nav-group-tools">TOOLS</p>
                <NavLink to="/models" title="Models" aria-label="Models" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><PackageIcon size={18} /><span className="nav-label">Models</span></NavLink>
                <NavLink to="/settings" title="Settings" aria-label="Settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><SlidersIcon size={18} /><span className="nav-label">Settings</span></NavLink>
            </nav>
            <div className="sidebar-footer"><p className="local-note"><span />Processed on your computer</p><button className="nav-item support-nav-item" title="Support Unweave" aria-label="Support Unweave" onClick={() => setSupportOpen(true)}><HeartIcon size={18} /><span className="nav-label">Support Unweave</span></button></div>
        </aside>
        <SupportModal isOpen={supportOpen} onClose={() => setSupportOpen(false)} />
    </>;
}
