import Brand from './Brand';

const navigationItems = [
  { id: 'menu', label: 'Menu' },
  { id: 'orders', label: 'Orders' },
  { id: 'tables', label: 'Tables' },
];

function Header({ activePage, isSidebarOpen, onMenuToggle, onNavigate }) {
  return (
    <header className="topbar">
      <div className="topbar-main">
        <button
          className="menu-toggle"
          type="button"
          onClick={onMenuToggle}
          aria-label={isSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          aria-expanded={isSidebarOpen}
        >
          <span />
          <span />
          <span />
        </button>
        <Brand onClick={() => onNavigate('menu')} />
      </div>

      <nav className="primary-nav" aria-label="Main navigation">
        {navigationItems.map((item) => (
          <button
            className={`nav-link${activePage === item.id ? ' is-active' : ''}`}
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            aria-current={activePage === item.id ? 'page' : undefined}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <button className="online-order-button" type="button" onClick={() => onNavigate('online')}>
        Online order
        <span aria-hidden="true">↗</span>
      </button>
    </header>
  );
}

export default Header;
