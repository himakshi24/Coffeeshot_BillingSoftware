const navigationItems = [
  { id: 'settings', label: 'Settings', icon: '⚙' },
  { id: 'reports', label: 'Reports', icon: '▤' },
  { id: 'expenses', label: 'Expenses', icon: '−' },
  { id: 'end-of-day', label: 'End of day', icon: '✓' },
  { id: 'signin', label: 'Sign In', icon: '⇥' },
];

function Sidebar({ activePage, isOpen, onClose, onNavigate }) {
  if (!isOpen) return null;

  return (
    <div className="sidebar-layer">
      <button className="sidebar-backdrop" type="button" onClick={onClose} aria-label="Close sidebar" />
      <aside id="sidebar-panel" className="sidebar-panel" aria-label="Sidebar navigation">
        <div className="sidebar-heading">
          <span>Workspace</span>
          <button className="sidebar-close" type="button" onClick={onClose} aria-label="Close sidebar">
            ×
          </button>
        </div>
        <p className="sidebar-caption">POINT OF SALE</p>
        <nav className="sidebar-nav" aria-label="Sidebar">
          {navigationItems.map((item) => (
            <button
              className={`sidebar-link${activePage === item.id ? ' is-active' : ''}`}
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
            >
              <span className="sidebar-link-icon" aria-hidden="true">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="status-dot" />
          <span>Store is open</span>
        </div>
      </aside>
    </div>
  );
}

export default Sidebar;
