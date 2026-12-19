import { useCallback, useState } from 'react';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import MenuPage from './pages/MenuPage';
import OrdersPage from './pages/OrdersPage';
import TablesPage from './pages/TablesPage';
import OnlineOrdersPage from './pages/OnlineOrdersPage';
import CartPanel from './components/CartPanel';
import AddToCartPage from './pages/AddToCartPage';
import ExpensesPage from './pages/ExpensesPage';
import EndOfDayPage from './pages/EndOfDayPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';

const API_URL = process.env.NODE_ENV === 'development'
  ? '/api'
  : 'https://coffee-shot-production.up.railway.app/api';

const pages = {
  menu: MenuPage,
  orders: OrdersPage,
  tables: TablesPage,
  online: OnlineOrdersPage,
  expenses: ExpensesPage,
  'end-of-day': EndOfDayPage,
  reports: ReportsPage,
};

function SignInPage({ onSignedIn }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const signIn = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');

    try {
      const response = await fetch(`${API_URL}/users/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Could not sign in.');
      }
      if (result.user?.role !== 'admin' || !result.token) {
        throw new Error('This page is available to administrators only.');
      }

      window.localStorage.setItem('token', result.token);
      window.localStorage.setItem('user', JSON.stringify(result.user));
      onSignedIn();
    } catch (signInError) {
      console.error('Could not sign in to CoffeeShot:', signInError);
      setError(signInError.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="pos-signin">
      <p className="eyebrow">ADMIN ACCESS</p>
      <h1>Sign in</h1>
      <p>Sign in with your CoffeeShot administrator account to manage store reports and settings.</p>
      {error && <p className="orders-error" role="alert">{error}</p>}
      <form onSubmit={signIn}>
        <label>
          Email
          <input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        <button type="submit" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
      </form>
    </section>
  );
}

function App() {
  const [activePage, setActivePage] = useState('menu');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [cart, setCart] = useState([]);
  const [ordersInitialTab, setOrdersInitialTab] = useState('active');
  const [tableOrder, setTableOrder] = useState(null);
  const [cartCustomerDetails, setCartCustomerDetails] = useState(null);
  const Page = pages[activePage];
  const isSignInPage = activePage === 'signin';

  const navigateTo = useCallback((page) => {
    setActivePage(page);
    setIsSidebarOpen(false);
  }, []);

  const navigateToOrders = useCallback((tab) => {
    setTableOrder(null);
    setCartCustomerDetails(null);
    setOrdersInitialTab(tab);
    navigateTo('orders');
  }, [navigateTo]);

  const startTableOrder = useCallback((tableNumber, guestCount) => {
    setTableOrder({ tableNumber, guestCount });
    setCartCustomerDetails(null);
    setCart([]);
    navigateTo('menu');
  }, [navigateTo]);

  const addToCart = (item) => {
    const id = item._id || item.name;
    setCart((currentCart) => {
      const existingItem = currentCart.find((cartItem) => cartItem.id === id);
      if (existingItem) {
        return currentCart.map((cartItem) => (
          cartItem.id === id
            ? { ...cartItem, quantity: cartItem.quantity + 1 }
            : cartItem
        ));
      }
      return [...currentCart, { ...item, id, quantity: 1 }];
    });
  };

  const resumeHeldOrder = useCallback((heldOrder) => {
    const items = Array.isArray(heldOrder) ? heldOrder : heldOrder.items;
    setCart(items.map((item) => ({
      ...item,
      id: item.itemId || item._id || item.id,
      _id: item.itemId || item._id || item.id,
      quantity: item.quantity || 1,
    })));
    if (!Array.isArray(heldOrder)) {
      setTableOrder(heldOrder.tableNumber
        ? {
          tableNumber: heldOrder.tableNumber,
          guestCount: heldOrder.guestCount || null,
        }
        : null);
      setCartCustomerDetails({
        customerName: heldOrder.customerName || '',
        customerEmail: heldOrder.customerEmail || '',
        contactNumber: heldOrder.contactNumber || '',
        tableNumber: heldOrder.tableNumber || '',
        guestCount: heldOrder.guestCount || null,
      });
    } else {
      setTableOrder(null);
      setCartCustomerDetails(null);
    }
    navigateTo('cart');
  }, [navigateTo]);

  const viewOnlineOrder = (order) => {
    setTableOrder({
      tableNumber: order.tableNumber || '',
      guestCount: order.guestCount || null,
    });
    setCartCustomerDetails({
      customerName: order.customerName || '',
      customerEmail: order.customerEmail || '',
      contactNumber: order.contactNumber || '',
      tableNumber: order.tableNumber || '',
      guestCount: order.guestCount || null,
      sourceOrderId: order._id,
    });
    setCart((order.items || []).map((item) => {
      const id = item.itemId || item._id || item.id;
      return {
        ...item,
        id,
        _id: id,
        price: Number(item.price),
        quantity: Number(item.quantity) || 1,
      };
    }));
    navigateTo('cart');
  };

  const clearCart = useCallback(() => setCart([]), []);

  const updateCartQuantity = (id, quantity) => {
    setCart((currentCart) => (
      quantity > 0
        ? currentCart.map((item) => (item.id === id ? { ...item, quantity } : item))
        : currentCart.filter((item) => item.id !== id)
    ));
  };

  return (
    <div className="app-shell">
      {activePage !== 'cart' && !isSignInPage && (
        <Header
          activePage={activePage}
          isSidebarOpen={isSidebarOpen}
          onMenuToggle={() => setIsSidebarOpen((isOpen) => !isOpen)}
          onNavigate={navigateTo}
        />
      )}
      {!isSignInPage && (
        <Sidebar
          activePage={activePage}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          onNavigate={navigateTo}
        />
      )}
      <main className="page-content">
        {activePage === 'menu'
          ? <MenuPage cart={cart} onAddToCart={addToCart} tableOrder={tableOrder} />
          : activePage === 'cart'
            ? (
              <AddToCartPage
                cart={cart}
                onUpdateQuantity={updateCartQuantity}
                onClearCart={clearCart}
                onAddItems={() => navigateTo('menu')}
                onOrderPlaced={() => navigateToOrders('active')}
                onQuickSettle={() => navigateToOrders('past')}
                onOrderHeld={() => navigateToOrders('held')}
                onSettlementDone={() => navigateToOrders('active')}
                initialTableNumber={cartCustomerDetails?.tableNumber || tableOrder?.tableNumber || ''}
                guestCount={cartCustomerDetails?.guestCount || tableOrder?.guestCount || null}
                initialCustomerDetails={cartCustomerDetails}
                sourceOrderId={cartCustomerDetails?.sourceOrderId || ''}
              />
            )
            : activePage === 'orders'
              ? (
                <OrdersPage
                  initialTab={ordersInitialTab}
                  onResumeHeldOrder={resumeHeldOrder}
                  hasCurrentCart={cart.length > 0}
                />
              )
              : activePage === 'tables'
                ? <TablesPage onStartOrder={startTableOrder} onNavigate={navigateTo} />
                : activePage === 'settings'
                  ? <SettingsPage />
                  : activePage === 'expenses'
                    ? <ExpensesPage />
                    : activePage === 'end-of-day'
                      ? <EndOfDayPage />
                      : activePage === 'reports'
                        ? <ReportsPage />
                  : activePage === 'signin'
                    ? <SignInPage onSignedIn={() => navigateTo('online')} />
                  : <Page onNavigate={navigateTo} onViewCart={viewOnlineOrder} />}
      </main>
      {activePage !== 'cart' && !isSignInPage && (
        <CartPanel
          cart={cart}
          onUpdateQuantity={updateCartQuantity}
          onContinueOrdering={() => navigateTo('cart')}
        />
      )}
    </div>
  );
}

export default App;