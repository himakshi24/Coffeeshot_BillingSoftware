import { useCallback, useEffect, useMemo, useState } from 'react';
import getRegisterId from '../utils/registerId';

const API_URL = process.env.NODE_ENV === 'development'
  ? '/api'
  : 'https://coffee-shot-production.up.railway.app/api';
const tabs = [
  { id: 'active', label: 'Active Orders' },
  { id: 'past', label: 'Past Orders' },
  { id: 'held', label: 'Hold Orders' },
];

const readApiResult = async (response, routeNotFoundMessage) => {
  const result = await response.json();
  if (!response.ok || !result.success) {
    if (response.status === 404 && result.message === 'Route not found.' && routeNotFoundMessage) {
      throw new Error(routeNotFoundMessage);
    }
    throw new Error(result.message || 'Could not complete the order request.');
  }
  return result;
};

const formatOrderStatus = (status) => {
  if (status === 'ready') return 'Ready to Pick-Up';
  if (status === 'completed') return 'Picked-Up';
  return 'Cooking';
};

const formatPaymentMethod = (method) => (
  method === 'upi' ? 'UPI' : method === 'split' ? 'Split' : 'Cash'
);
const formatPaymentSummary = (order) => (
  order.paymentSplits?.length
    ? order.paymentSplits.map((split) => formatPaymentMethod(split.paymentMethod)).join(' + ')
    : formatPaymentMethod(order.paymentMethod)
);

const formatOrderDate = (dateValue) => {
  const date = new Date(dateValue);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
};

const getLocalDate = (dateValue) => {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

function PastOrderCard({ order, onChangePayment }) {
  return (
    <article className="past-order-card">
      <div className="past-order-details">
        <p><span>Order ID:</span><strong>{order._id}</strong></p>
        <p><span>Customer:</span><strong>{order.customerName || 'Guest'}</strong></p>
        <p><span>Email:</span><strong>{order.customerEmail || 'Not provided'}</strong></p>
        <p><span>Mobile:</span><strong>{order.contactNumber || 'Not provided'}</strong></p>
        <p><span>Date:</span><strong>{formatOrderDate(order.createdAt)}</strong></p>
        <p><span>Total Amount:</span><strong>₹{Number(order.totalAmount).toFixed(2)}</strong></p>
      </div>
      <button className="past-order-payment-button" type="button" onClick={onChangePayment}>
        {formatPaymentSummary(order)}
      </button>
    </article>
  );
}

function HeldOrderCard({ order, onRecall, onDelete, busy }) {
  return (
    <article className="held-order-card">
      <p className="held-order-date">{formatOrderDate(order.createdAt)}</p>
      <div className="held-order-details">
        <p><span>Customer:</span><strong>{order.customerName || 'Guest'}</strong></p>
        <p><span>Customer email:</span><strong>{order.customerEmail || 'Not provided'}</strong></p>
        <p><span>Customer mobile:</span><strong>{order.contactNumber || 'Not provided'}</strong></p>
        {order.tableNumber && <p><span>Table:</span><strong>{order.tableNumber}</strong></p>}
        {order.guestCount && <p><span>Guests:</span><strong>{order.guestCount}</strong></p>}
      </div>
      <strong className="held-order-total">₹{Number(order.totalAmount).toFixed(2)}</strong>
      <div className="held-order-actions">
        <button type="button" onClick={onRecall} disabled={busy}>Recall</button>
        <button type="button" onClick={onDelete} disabled={busy}>Delete</button>
      </div>
    </article>
  );
}

function OrdersPage({ onResumeHeldOrder, initialTab = 'active' }) {
  const [registerId, setRegisterId] = useState('');
  const [orders, setOrders] = useState([]);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [searchValue, setSearchValue] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [dateValue, setDateValue] = useState('');
  const [appliedDate, setAppliedDate] = useState('');
  const [paymentMethodChoice, setPaymentMethodChoice] = useState('cash');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);

  const loadOrders = useCallback(async () => {
    if (!registerId) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_URL}/orders/pos?registerId=${encodeURIComponent(registerId)}`);
      const result = await readApiResult(
        response,
        'The POS orders API is not deployed yet. Deploy the latest CoffeeShot backend to display orders.'
      );
      if (!Array.isArray(result.data)) throw new Error('The orders response was invalid.');
      setOrders(result.data);
    } catch (loadError) {
      console.error('Could not load POS orders:', loadError);
      setError(loadError.message || 'Could not load orders.');
    } finally {
      setLoading(false);
    }
  }, [registerId]);

  useEffect(() => {
    try {
      setRegisterId(getRegisterId());
    } catch (registerError) {
      console.error('Could not initialize this POS register:', registerError);
      setError('Could not initialize this register. Check browser storage permissions and reload.');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (registerId) loadOrders();
  }, [loadOrders, registerId]);

  const visibleOrders = useMemo(() => {
    const query = ['active', 'past'].includes(activeTab) ? appliedSearch.trim().toLowerCase() : '';
    return orders.filter((order) => {
      const matchesTab = activeTab === 'active'
        ? ['placed', 'preparing', 'ready'].includes(order.status)
        : activeTab === 'past'
          ? order.status === 'completed'
          : order.status === 'held';
      const matchesSearch = !query
        || String(order._id).toLowerCase().includes(query)
        || String(order.customerName || 'Guest').toLowerCase().includes(query);
      const matchesDate = activeTab !== 'past'
        || !appliedDate
        || getLocalDate(order.createdAt) === appliedDate;
      return matchesTab && matchesSearch && matchesDate;
    });
  }, [activeTab, appliedDate, appliedSearch, orders]);

  const runOrderAction = async (url, options, onSuccess, shouldReload = true) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${API_URL}${url}`, options);
      const result = await readApiResult(response);
      onSuccess(result.data);
      setModal(null);
      if (shouldReload) await loadOrders();
    } catch (actionError) {
      console.error('Could not update POS order:', actionError);
      setError(actionError.message || 'Could not update the order.');
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = (order, status) => runOrderAction(
    `/orders/pos/${encodeURIComponent(order._id)}/status`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registerId, status }),
    },
    () => {}
  );

  const updatePaymentMethod = (order) => runOrderAction(
    `/orders/pos/${encodeURIComponent(order._id)}/payment-method`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registerId, paymentMethod: paymentMethodChoice }),
    },
    (updatedOrder) => {
      setOrders((currentOrders) => currentOrders.map((currentOrder) => (
        currentOrder._id === updatedOrder._id ? updatedOrder : currentOrder
      )));
    }
  );

  const deleteOrder = () => {
    const order = modal?.order;
    if (!order) return;
    runOrderAction(
      `/orders/pos/${encodeURIComponent(order._id)}`,
      {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registerId }),
      },
      () => {}
    );
  };

  const deleteOrderItem = () => {
    const { order, item } = modal || {};
    if (!order || !item) return;
    runOrderAction(
      `/orders/pos/${encodeURIComponent(order._id)}/items/${encodeURIComponent(item.itemId)}`,
      {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registerId }),
      },
      () => {}
    );
  };

  const resumeHeldOrder = (order) => runOrderAction(
    `/orders/held/${encodeURIComponent(order._id)}/resume`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registerId }),
    },
    (resumedOrder) => {
      onResumeHeldOrder(resumedOrder);
    },
    false
  );

  const submitSearch = (event) => {
    event.preventDefault();
    setAppliedSearch(searchValue);
    setAppliedDate(dateValue);
  };

  return (
    <section className="orders-page">
      <header className="orders-page-heading">
        <div>
          <p className="eyebrow">POINT OF SALE</p>
          <h1>Orders</h1>
        </div>
      </header>

      <div className="orders-tabs" role="tablist" aria-label="Order categories">
        {tabs.map((tab) => (
          <button
            className={`orders-tab${activeTab === tab.id ? ' is-active' : ''}`}
            key={tab.id}
            id={`orders-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {['active', 'past'].includes(activeTab) && (
        <div className="orders-toolbar">
          <form className="orders-search" onSubmit={submitSearch}>
            <input
              type="search"
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder="Search order ID or name"
              aria-label="Search order ID or customer name"
            />
            {activeTab === 'past' && (
              <label className="orders-date-filter">
                <span>Date</span>
                <input
                  type="date"
                  value={dateValue}
                  onChange={(event) => setDateValue(event.target.value)}
                  aria-label="Filter past orders by date"
                />
              </label>
            )}
            <button type="submit">Search</button>
          </form>
          <button className="orders-refresh-button" type="button" onClick={loadOrders} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      )}

      {error && <p className="orders-error" role="alert">{error}</p>}
      {loading ? (
        <div className="orders-empty" role="status">Loading orders...</div>
      ) : visibleOrders.length > 0 ? (
        <div className="orders-list">
          {visibleOrders.map((order) => (
            activeTab === 'past' ? (
              <PastOrderCard
                key={order._id}
                order={order}
                onChangePayment={() => {
                  setPaymentMethodChoice(order.paymentMethod === 'upi' ? 'upi' : 'cash');
                  setModal({ type: 'payment-method', order });
                }}
              />
            ) : activeTab === 'held' ? (
              <HeldOrderCard
                key={order._id}
                order={order}
                onRecall={() => resumeHeldOrder(order)}
                onDelete={() => setModal({ type: 'delete-order', order })}
                busy={busy}
              />
            ) : (
            <article className="order-card" key={order._id}>
              <header className="order-card-header">
                <div>
                  <h2>{order.customerName || 'Guest'}</h2>
                  <p>
                    {order.tableNumber ? `Table ${order.tableNumber}` : 'No table assigned'}
                    <span aria-hidden="true"> · </span>
                    {new Date(order.createdAt).toLocaleString()}
                  </p>
                  <div className="order-card-contact">
                    <p><span>Email:</span><strong>{order.customerEmail || 'Not provided'}</strong></p>
                    <p><span>Mobile:</span><strong>{order.contactNumber || 'Not provided'}</strong></p>
                    {order.guestCount && <p><span>Guests:</span><strong>{order.guestCount}</strong></p>}
                  </div>
                </div>
                <div className="order-card-customer-status">
                  <span className={`order-payment-status${order.paymentStatus === 'paid' ? ' is-paid' : ''}`}>
                    {order.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                  </span>
                  {activeTab === 'active' && (
                    <button
                      className="order-delete-button"
                      type="button"
                      onClick={() => setModal({ type: 'delete-order', order })}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </header>

              <p className="order-card-id">Order ID: {order._id}</p>

              <div className="order-items-table-wrap">
                <table className="order-items-table">
                  <thead>
                    <tr>
                      <th scope="col">QTY</th>
                      <th scope="col">Item</th>
                      <th scope="col">{activeTab === 'active' ? 'Delete Item' : 'Amount'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((item) => (
                      <tr key={item.itemId}>
                        <td>{item.quantity}</td>
                        <td>{item.name}</td>
                        {activeTab === 'active' && (
                          <td>
                            <button
                              className="order-item-delete-button"
                              type="button"
                              onClick={() => setModal({ type: 'delete-item', order, item })}
                            >
                              Delete
                            </button>
                          </td>
                        )}
                        {activeTab !== 'active' && (
                          <td>₹{(Number(item.price) * item.quantity).toFixed(2)}</td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th colSpan="2" scope="row">Order total</th>
                      <td>₹{Number(order.totalAmount).toFixed(2)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {activeTab === 'active' && (
                <button
                  className={`order-cooking-button${order.status === 'ready' ? ' is-ready' : ''}`}
                  type="button"
                  onClick={() => setModal({ type: 'cooking-status', order })}
                >
                  {formatOrderStatus(order.status)}
                </button>
              )}
              {activeTab === 'past' && <span className="order-picked-up-status">Picked-Up</span>}
              {activeTab === 'held' && (
                <button
                  className="order-cooking-button"
                  type="button"
                  onClick={() => resumeHeldOrder(order)}
                  disabled={busy}
                >
                  Resume Held Order
                </button>
              )}
            </article>
            )
          ))}
        </div>
      ) : !error ? (
        <div className="orders-empty">
          {['active', 'past'].includes(activeTab) && (appliedSearch || (activeTab === 'past' && appliedDate))
            ? 'No orders match your search or date.'
            : `No ${tabs.find((tab) => tab.id === activeTab)?.label.toLowerCase()} found.`}
        </div>
      ) : null}

      {modal && (
        <div className="order-modal-layer">
          <button className="order-modal-backdrop" type="button" aria-label="Close dialog" onClick={() => setModal(null)} />
          <section className="order-modal" role="dialog" aria-modal="true">
            {error && <p className="orders-error" role="alert">{error}</p>}
            {modal.type === 'payment-method' ? (
              <>
                <header className="order-modal-heading">
                  <h2>Change Payment Method</h2>
                  <button type="button" aria-label="Close" onClick={() => setModal(null)}>×</button>
                </header>
                <p>Payment Method</p>
                <div className="payment-method-options">
                  <label>
                    <input
                      type="radio"
                      name="payment-method"
                      value="cash"
                      checked={paymentMethodChoice === 'cash'}
                      onChange={() => setPaymentMethodChoice('cash')}
                    />
                    Cash
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="payment-method"
                      value="upi"
                      checked={paymentMethodChoice === 'upi'}
                      onChange={() => setPaymentMethodChoice('upi')}
                    />
                    UPI
                  </label>
                </div>
                <div className="order-modal-actions">
                  <button type="button" onClick={() => updatePaymentMethod(modal.order)} disabled={busy}>
                    {busy ? 'Updating...' : 'Update'}
                  </button>
                </div>
              </>
            ) : modal.type === 'cooking-status' ? (
              <>
                <header className="order-modal-heading">
                  <h2>Cooking</h2>
                  <button type="button" aria-label="Close" onClick={() => setModal(null)}>×</button>
                </header>
                <p>Update the order pickup status.</p>
                <div className="order-modal-actions">
                  <button type="button" onClick={() => updateStatus(modal.order, 'ready')} disabled={busy}>
                    Ready to Pick-Up
                  </button>
                  <button type="button" onClick={() => updateStatus(modal.order, 'completed')} disabled={busy}>
                    Picked-Up
                  </button>
                </div>
              </>
            ) : (
              <>
                <header className="order-modal-heading">
                  <h2>{modal.type === 'delete-item' ? 'Delete Item' : 'Delete Order'}</h2>
                  <button type="button" aria-label="Close" onClick={() => setModal(null)}>×</button>
                </header>
                <p>
                  {modal.type === 'delete-item'
                    ? 'Are you sure you want to delete this item?'
                    : 'Are you sure you want to delete this order?'}
                </p>
                <div className="order-modal-actions">
                  <button className="is-secondary" type="button" onClick={() => setModal(null)} disabled={busy}>
                    Cancel
                  </button>
                  <button
                    className="is-danger"
                    type="button"
                    onClick={modal.type === 'delete-item' ? deleteOrderItem : deleteOrder}
                    disabled={busy}
                  >
                    {busy ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

export default OrdersPage;
