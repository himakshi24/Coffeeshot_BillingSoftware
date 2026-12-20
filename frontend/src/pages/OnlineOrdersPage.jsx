import { useCallback, useEffect, useState } from 'react';

const API_URL = process.env.NODE_ENV === 'development'
  ? '/api'
  : 'https://coffee-shot-production.up.railway.app/api';
const TABLE_AVAILABILITY_KEY = 'coffeeshot-pos-table-availability';
const TABLE_LAYOUT_KEY = 'coffeeshot-pos-table-merges';
const ADDED_ONLINE_ORDERS_KEY = 'coffeeshot-pos-added-online-orders';
const TABLE_COUNT = 20;
const MAX_GUESTS_PER_TABLE = 4;
const TABLE_RESERVATION_STATUSES = new Set(['placed', 'preparing', 'ready', 'completed']);
const tableNumbers = Array.from({ length: TABLE_COUNT }, (_, index) => index + 1);

const getAddedOnlineOrderIds = () => {
  try {
    const savedIds = JSON.parse(window.localStorage.getItem(ADDED_ONLINE_ORDERS_KEY) || '[]');
    return Array.isArray(savedIds)
      ? savedIds.filter((orderId) => typeof orderId === 'string')
      : [];
  } catch (error) {
    console.error('Could not load added online order states:', error);
    return [];
  }
};

const getTableNumbers = (tableNumber) => (
  [...new Set((String(tableNumber || '').match(/\d+/g) || [])
    .map(Number)
    .filter((number) => tableNumbers.includes(number)))]
);

const getTableUnits = (mergeGroups) => {
  if (!Array.isArray(mergeGroups)) throw new Error('The saved table layout is invalid.');

  const assignedTables = new Set();
  const units = mergeGroups.map((group) => {
    if (
      !Array.isArray(group)
      || group.length < 2
      || group.some((number) => !tableNumbers.includes(number))
      || new Set(group).size !== group.length
      || group.some((number) => assignedTables.has(number))
    ) {
      throw new Error('The saved table layout is invalid.');
    }
    group.forEach((number) => assignedTables.add(number));
    return group.slice().sort((first, second) => first - second);
  });

  tableNumbers.forEach((number) => {
    if (!assignedTables.has(number)) units.push([number]);
  });
  return units.sort((first, second) => first[0] - second[0]);
};

const getOccupiedTables = (orders, currentOrderId, availabilityOverrides, tableUnits) => {
  const occupiedTables = new Set();
  orders.forEach((order) => {
    if (order._id === currentOrderId || !TABLE_RESERVATION_STATUSES.has(order.status)) return;

    getTableNumbers(order.tableNumber).forEach((tableNumber) => {
      const releasedAt = new Date(availabilityOverrides[tableNumber]).getTime();
      const reservationUpdatedAt = new Date(
        order.tableReservationUpdatedAt || order.createdAt
      ).getTime();
      const serverReleasedAt = new Date(order.tableReservationReleasedAt).getTime();
      if (
        (Number.isFinite(releasedAt) && releasedAt >= reservationUpdatedAt)
        || (Number.isFinite(serverReleasedAt) && serverReleasedAt >= reservationUpdatedAt)
      ) return;
      occupiedTables.add(tableNumber);
    });
  });

  tableUnits.forEach((unit) => {
    if (unit.some((tableNumber) => occupiedTables.has(tableNumber))) {
      unit.forEach((tableNumber) => occupiedTables.add(tableNumber));
    }
  });
  return occupiedTables;
};

const formatOrderDate = (dateValue) => {
  const date = new Date(dateValue);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
};

const formatStatus = (status) => (
  status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Placed'
);

const getItemPriceDetails = (item) => {
  const price = Number(item.price);
  const quantity = Number(item.quantity);
  const originalPrice = Number(item.originalPrice);
  const discountPercent = Number(item.discountPercent);
  const hasDiscount = Number.isFinite(originalPrice)
    && Number.isFinite(price)
    && Number.isFinite(quantity)
    && quantity > 0
    && originalPrice > price
    && discountPercent >= 1
    && discountPercent <= 100;

  return {
    amount: (Number.isFinite(price) ? price : 0) * (Number.isFinite(quantity) ? quantity : 0),
    originalAmount: hasDiscount ? originalPrice * quantity : 0,
    discountPercent,
    hasDiscount,
  };
};

function OnlineOrderCard({ order, onViewCart, reserving, disabled, added }) {
  const orderItems = Array.isArray(order.items) ? order.items : [];
  const orderSavings = orderItems.reduce((total, item) => {
    const priceDetails = getItemPriceDetails(item);
    return total + (priceDetails.hasDiscount
      ? priceDetails.originalAmount - priceDetails.amount
      : 0);
  }, 0);

  return (
    <article className="order-card">
      <header className="order-card-header">
        <div>
          <h2>{order.customerName || 'Guest'}</h2>
          <p>{formatOrderDate(order.createdAt)}</p>
          <div className="order-card-contact">
            <p><span>Email:</span><strong>{order.customerEmail || 'Not provided'}</strong></p>
            <p><span>Mobile:</span><strong>{order.contactNumber || 'Not provided'}</strong></p>
            <p><span>Table:</span><strong>{order.tableNumber || 'Not provided'}</strong></p>
            <p><span>Guests:</span><strong>{order.guestCount || 'Not provided'}</strong></p>
          </div>
        </div>
        <div className="order-card-customer-status">
          <span>{formatStatus(order.status)}</span>
        </div>
      </header>

      <p className="order-card-id">Order ID: {order._id}</p>

      <div className="order-items-table-wrap">
        <table className="order-items-table">
          <thead>
            <tr>
              <th scope="col">QTY</th>
              <th scope="col">Item</th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            {orderItems.map((item) => {
              const priceDetails = getItemPriceDetails(item);
              return (
                <tr key={item.itemId || item.name}>
                  <td>{item.quantity}</td>
                  <td>{item.name}</td>
                  <td>
                    {priceDetails.hasDiscount && (
                      <div className="online-order-discount">
                        <del>₹{priceDetails.originalAmount.toFixed(2)}</del>
                        <span>{priceDetails.discountPercent}% OFF</span>
                      </div>
                    )}
                    <strong>₹{priceDetails.amount.toFixed(2)}</strong>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            {orderSavings > 0 && (
              <tr className="online-order-savings">
                <th colSpan="2" scope="row">Offer savings</th>
                <td>-₹{orderSavings.toFixed(2)}</td>
              </tr>
            )}
            <tr>
              <th colSpan="2" scope="row">Order total</th>
              <td>₹{Number(order.totalAmount || 0).toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="online-order-actions">
        <button
          className="online-order-view-button"
          type="button"
          onClick={() => onViewCart(order)}
          disabled={disabled}
        >
          {reserving ? 'Reserving tables...' : added ? 'Added' : 'View cart'}
        </button>
      </div>
    </article>
  );
}

function OnlineOrdersPage({ onNavigate, onViewCart }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [requiresSignIn, setRequiresSignIn] = useState(false);
  const [reservingOrderId, setReservingOrderId] = useState('');
  const [addedOnlineOrderIds, setAddedOnlineOrderIds] = useState(getAddedOnlineOrderIds);

  const loadOrders = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    setRequiresSignIn(false);

    try {
      const token = window.localStorage.getItem('token');
      const requestOptions = {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      };
      let response = await fetch(`${API_URL}/orders/online`, requestOptions);
      setRequiresSignIn(response.status === 401 || response.status === 403);
      let result = await response.json();

      if (response.status === 404 && result.message === 'Route not found.') {
        response = await fetch(`${API_URL}/orders`, requestOptions);
        setRequiresSignIn(response.status === 401 || response.status === 403);
        result = await response.json();

        if (!response.ok || !result.success || !Array.isArray(result.data)) {
          throw new Error(result.message || 'Could not load online orders.');
        }

        setOrders(result.data.filter((order) => (
          order.registerId === null || order.registerId === undefined
        )));
        return;
      }

      if (!response.ok || !result.success || !Array.isArray(result.data)) {
        throw new Error(result.message || 'Could not load online orders.');
      }
      setOrders(result.data);
    } catch (loadError) {
      console.error('Could not load online orders:', loadError);
      setError(loadError.message || 'Could not load online orders.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const reserveTablesAndViewCart = async (order) => {
    if (
      order.tableReservationAssignedAt
      || addedOnlineOrderIds.includes(order._id)
    ) {
      onViewCart(order);
      return;
    }

    if (!['placed', 'preparing', 'ready'].includes(order.status)) {
      onViewCart(order);
      return;
    }

    setError('');
    setRequiresSignIn(false);
    setReservingOrderId(order._id);
    let previousLayoutValue = null;
    let layoutUpdated = false;

    try {
      const guestCount = Number(order.guestCount);
      if (!Number.isInteger(guestCount) || guestCount < 1) {
        throw new Error('This order has no valid guest count, so a table cannot be reserved.');
      }

      const token = window.localStorage.getItem('token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const ordersResponse = await fetch(`${API_URL}/orders`, { headers });
      setRequiresSignIn(ordersResponse.status === 401 || ordersResponse.status === 403);
      const ordersResult = await ordersResponse.json();
      if (!ordersResponse.ok || !ordersResult.success || !Array.isArray(ordersResult.data)) {
        throw new Error(ordersResult.message || 'Could not check table availability.');
      }

      const availabilityOverrides = JSON.parse(
        window.localStorage.getItem(TABLE_AVAILABILITY_KEY) || '{}'
      );
      const savedLayout = JSON.parse(window.localStorage.getItem(TABLE_LAYOUT_KEY) || '[]');
      const tableUnits = getTableUnits(savedLayout);
      const occupiedTables = getOccupiedTables(
        ordersResult.data,
        order._id,
        availabilityOverrides,
        tableUnits
      );
      const availableUnits = tableUnits.filter((unit) => (
        unit.every((tableNumber) => !occupiedTables.has(tableNumber))
      ));
      const preferredUnits = [...new Map(getTableNumbers(order.tableNumber)
        .map((tableNumber) => tableUnits.find((unit) => unit.includes(tableNumber)))
        .filter(Boolean)
        .map((unit) => [unit.join(','), unit])).values()];
      const assignedUnits = [];
      let assignedCapacity = 0;
      const addTableUnit = (unit) => {
        const isAvailable = availableUnits.some((availableUnit) => availableUnit.join(',') === unit.join(','));
        const alreadyAssigned = assignedUnits.some((assignedUnit) => assignedUnit.join(',') === unit.join(','));
        if (isAvailable && !alreadyAssigned && assignedCapacity < guestCount) {
          assignedUnits.push(unit);
          assignedCapacity += unit.length * MAX_GUESTS_PER_TABLE;
        }
      };

      preferredUnits.forEach(addTableUnit);
      while (assignedCapacity < guestCount) {
        const assignedTablesSoFar = assignedUnits.flat();
        const nearestAvailableUnit = availableUnits
          .filter((unit) => !assignedUnits.some((assignedUnit) => assignedUnit.join(',') === unit.join(',')))
          .sort((first, second) => {
            if (assignedTablesSoFar.length === 0) return first[0] - second[0];
            const getDistance = (unit) => Math.min(...unit.flatMap((tableNumber) => (
              assignedTablesSoFar.map((assignedTable) => Math.abs(tableNumber - assignedTable))
            )));
            const distanceDifference = getDistance(first) - getDistance(second);
            if (distanceDifference !== 0) return distanceDifference;

            const assignedMax = Math.max(...assignedTablesSoFar);
            const firstIsAfter = first[0] > assignedMax;
            const secondIsAfter = second[0] > assignedMax;
            if (firstIsAfter !== secondIsAfter) return firstIsAfter ? -1 : 1;
            return first[0] - second[0];
          })[0];
        if (!nearestAvailableUnit) break;
        addTableUnit(nearestAvailableUnit);
      }

      if (assignedCapacity < guestCount) {
        throw new Error(`Not enough available tables for ${guestCount} guests.`);
      }

      const assignedTables = assignedUnits.flat();
      const tableNumber = assignedTables.join(', ');
      if (assignedTables.length > 1) {
        previousLayoutValue = window.localStorage.getItem(TABLE_LAYOUT_KEY);
        const assignedTableSet = new Set(assignedTables);
        const nextLayout = savedLayout.filter((group) => (
          !group.some((tableNumber) => assignedTableSet.has(tableNumber))
        ));
        nextLayout.push(assignedTables.slice().sort((first, second) => first - second));
        nextLayout.sort((first, second) => first[0] - second[0]);
        window.localStorage.setItem(TABLE_LAYOUT_KEY, JSON.stringify(nextLayout));
        layoutUpdated = true;
      }

      const updateResponse = await fetch(`${API_URL}/orders/${encodeURIComponent(order._id)}`, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableNumber, guestCount }),
      });
      setRequiresSignIn(updateResponse.status === 401 || updateResponse.status === 403);
      const updateResult = await updateResponse.json();
      if (!updateResponse.ok || !updateResult.success || updateResult.data?.tableNumber !== tableNumber) {
        throw new Error(updateResult.message || 'Could not save the table reservation. Deploy the latest CoffeeShot backend and try again.');
      }

      layoutUpdated = false;
      setOrders((currentOrders) => currentOrders.map((currentOrder) => (
        currentOrder._id === order._id ? updateResult.data : currentOrder
      )));
      const nextAddedOrderIds = [...new Set([...addedOnlineOrderIds, order._id])];
      try {
        window.localStorage.setItem(
          ADDED_ONLINE_ORDERS_KEY,
          JSON.stringify(nextAddedOrderIds)
        );
      } catch (storageError) {
        console.error('Could not save added online order state:', storageError);
        setError('The table was reserved, but this browser could not save the Added button state.');
      }
      setAddedOnlineOrderIds(nextAddedOrderIds);
      onViewCart(updateResult.data);
    } catch (reservationError) {
      if (layoutUpdated) {
        try {
          if (previousLayoutValue === null) window.localStorage.removeItem(TABLE_LAYOUT_KEY);
          else window.localStorage.setItem(TABLE_LAYOUT_KEY, previousLayoutValue);
        } catch (restoreError) {
          console.error('Could not restore the previous table layout:', restoreError);
        }
      }
      console.error('Could not reserve tables for online order:', reservationError);
      setError(reservationError.message || 'Could not reserve tables for this order.');
    } finally {
      setReservingOrderId('');
    }
  };

  useEffect(() => {
    loadOrders();
    const refreshTimer = window.setInterval(() => loadOrders(true), 30000);
    return () => window.clearInterval(refreshTimer);
  }, [loadOrders]);

  return (
    <section className="orders-page online-orders-page">
      <header className="orders-page-heading">
        <div>
          <p className="eyebrow">ORDER FROM ANYWHERE</p>
          <h1>Online Orders</h1>
        </div>
        <button
          className="orders-refresh-button"
          type="button"
          onClick={() => loadOrders(true)}
          disabled={loading || refreshing}
        >
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </header>

      {error && <p className="orders-error" role="alert">{error}</p>}
      {requiresSignIn && (
        <button className="orders-refresh-button" type="button" onClick={() => onNavigate('signin')}>
          Sign in as admin
        </button>
      )}
      {loading ? (
        <div className="orders-empty" role="status">Loading online orders...</div>
      ) : orders.length > 0 ? (
        <div className="orders-list">
          {orders.map((order) => (
            <OnlineOrderCard
              key={order._id}
              order={order}
              onViewCart={reserveTablesAndViewCart}
              reserving={reservingOrderId === order._id}
              disabled={Boolean(reservingOrderId)}
              added={
                Boolean(order.tableReservationAssignedAt)
                || addedOnlineOrderIds.includes(order._id)
              }
            />
          ))}
        </div>
      ) : !error ? (
        <div className="orders-empty">No online orders yet.</div>
      ) : null}
    </section>
  );
}

export default OnlineOrdersPage;
