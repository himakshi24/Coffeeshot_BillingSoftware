import { useEffect, useMemo, useState } from 'react';
import MenuCategoryFilter from '../components/MenuCategoryFilter';
import MenuItemCard from '../components/MenuItemCard';
import MenuSearch from '../components/MenuSearch';

const API_URL = process.env.NODE_ENV === 'development'
  ? '/api'
  : 'https://coffee-shot-production.up.railway.app/api';

function MenuPage({ cart, onAddToCart, tableOrder }) {
  const [menuItems, setMenuItems] = useState([]);
  const [activeCategory, setActiveCategory] = useState('All items');
  const [searchValue, setSearchValue] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const loadMenu = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await fetch(`${API_URL}/menu`);
        const result = await response.json();
        if (!response.ok || !result.success || !Array.isArray(result.data)) {
          throw new Error(result.message || 'Could not load menu items.');
        }
        if (!cancelled) {
          setMenuItems(result.data.filter((item) => item.isAvailable !== false));
        }
      } catch (loadError) {
        console.error('Failed to load POS menu:', loadError);
        if (!cancelled) {
          setError(loadError.message || 'Could not load menu items.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadMenu();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const categories = useMemo(
    () => ['All items', ...new Set(menuItems.map((item) => item.category).filter(Boolean))],
    [menuItems]
  );

  const filteredItems = useMemo(() => {
    const normalizedSearch = searchValue.trim().toLowerCase();
    return menuItems.filter((item) => {
      const matchesCategory = activeCategory === 'All items' || item.category === activeCategory;
      const matchesSearch = !normalizedSearch
        || `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(normalizedSearch);
      return matchesCategory && matchesSearch;
    });
  }, [activeCategory, menuItems, searchValue]);

  return (
    <div className="menu-page">
      {tableOrder && (
        <p className="table-order-banner" role="status">
          Ordering for Table {tableOrder.tableNumber}
          <span>{tableOrder.guestCount} {tableOrder.guestCount === 1 ? 'guest' : 'guests'}</span>
        </p>
      )}
      <section className="menu-intro">
        <div>
          <p className="eyebrow">YOUR COUNTER, YOUR CRAFT</p>
          <h1>Good coffee, <span>good day.</span></h1>
          <p className="intro-copy">A little something lovely, made just for you.</p>
        </div>
        <div className="today-note">
          <span className="today-note-icon" aria-hidden="true">✦</span>
          <span><strong>Today’s pick</strong><br />Honey oat latte</span>
        </div>
      </section>

      <section className="menu-section" aria-labelledby="menu-heading">
        <div className="menu-section-heading">
          <div>
            <p className="eyebrow">MADE FRESH, EVERY DAY</p>
            <h2 id="menu-heading">Our menu</h2>
          </div>
          <MenuSearch value={searchValue} onChange={setSearchValue} />
        </div>

        <MenuCategoryFilter
          categories={categories}
          activeCategory={activeCategory}
          onSelect={setActiveCategory}
        />

        {loading ? (
          <div className="empty-menu" role="status">
            <h3>Loading menu items...</h3>
          </div>
        ) : error ? (
          <div className="empty-menu" role="alert">
            <h3>Could not load menu items</h3>
            <p>{error}</p>
            <button className="category-button" type="button" onClick={() => setReloadKey((key) => key + 1)}>
              Try again
            </button>
          </div>
        ) : filteredItems.length > 0 ? (
          <div className="menu-grid">
            {filteredItems.map((item) => (
              <MenuItemCard
                item={item}
                key={item._id || item.name}
                quantity={cart.find((cartItem) => cartItem.id === (item._id || item.name))?.quantity || 0}
                onAdd={() => onAddToCart(item)}
              />
            ))}
          </div>
        ) : menuItems.length === 0 ? (
          <div className="empty-menu">
            <span aria-hidden="true">⌕</span>
            <h3>No menu items available</h3>
            <p>Available items added in AdminPanel will appear here.</p>
          </div>
        ) : (
          <div className="empty-menu">
            <span aria-hidden="true">⌕</span>
            <h3>No menu items found</h3>
            <p>Try a different search or choose another category.</p>
          </div>
        )}
      </section>
    </div>
  );
}

export default MenuPage;
