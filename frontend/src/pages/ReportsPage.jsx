import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchStoreData,
  getOrderSaleDate,
  getPaidOrders,
  getPaymentAmounts,
  money,
  orderItemsByCategory,
} from '../utils/reportData';

const reportTabs = [
  { id: 'sales', label: 'Sales' },
  { id: 'customers', label: 'Customers' },
  { id: 'operations', label: 'Operations' },
  { id: 'reservations', label: 'Reservations' },
];

const startOfPeriod = (date, period, offset = 0) => {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (period === 'week') {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + offset * 7);
  } else if (period === 'month') {
    start.setDate(1);
    start.setMonth(start.getMonth() + offset);
  } else {
    start.setMonth(0, 1);
    start.setFullYear(start.getFullYear() + offset);
  }
  start.setHours(0, 0, 0, 0);
  return start;
};

const endOfPeriod = (date, period, offset = 0) => {
  const start = startOfPeriod(date, period, offset);
  const end = new Date(start);
  if (period === 'week') end.setDate(end.getDate() + 7);
  else if (period === 'month') end.setMonth(end.getMonth() + 1);
  else end.setFullYear(end.getFullYear() + 1);
  return end;
};

const getRevenue = (orders) => orders.reduce((total, order) => (
  total + Number(order.totalAmount || 0)
), 0);

function ReportsPage() {
  const [data, setData] = useState({
    orders: [],
    expenses: [],
    menuItems: [],
    dayClosings: [],
    availability: { expenses: true, dayClosings: true },
  });
  const [tab, setTab] = useState('sales');
  const [period, setPeriod] = useState('week');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const refreshInProgress = useRef(false);

  const loadData = useCallback(async (silent = false) => {
    if (refreshInProgress.current) return;
    refreshInProgress.current = true;
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      setData(await fetchStoreData({ allowMissingManagementRoutes: true }));
      setLastUpdated(new Date());
    } catch (loadError) {
      console.error('Could not load reports:', loadError);
      setError(loadError.message);
    } finally {
      if (silent) setRefreshing(false);
      else setLoading(false);
      refreshInProgress.current = false;
    }
  }, []);

  useEffect(() => {
    loadData();
    const refreshTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadData(true);
    }, 30000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') loadData(true);
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(refreshTimer);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [loadData]);

  const paidOrders = useMemo(() => getPaidOrders(data.orders), [data.orders]);
  const periodData = useMemo(() => {
    const now = new Date();
    const currentStart = startOfPeriod(now, period);
    const currentEnd = endOfPeriod(now, period);
    const previousStart = startOfPeriod(now, period, -1);
    const previousEnd = endOfPeriod(now, period, -1);
    const currentOrders = paidOrders.filter((order) => {
      const date = getOrderSaleDate(order);
      return date >= currentStart && date < currentEnd;
    });
    const previousOrders = paidOrders.filter((order) => {
      const date = getOrderSaleDate(order);
      return date >= previousStart && date < previousEnd;
    });
    return {
      currentOrders,
      previousOrders,
      currentSales: getRevenue(currentOrders),
      previousSales: getRevenue(previousOrders),
    };
  }, [paidOrders, period]);

  const itemTotals = useMemo(
    () => orderItemsByCategory(periodData.currentOrders, data.menuItems),
    [periodData.currentOrders, data.menuItems],
  );
  const customerTotals = useMemo(() => {
    const customers = new Map();
    periodData.currentOrders.forEach((order) => {
      const name = order.customerName || 'Walk-in customer';
      const key = order.contactNumber || order.customerEmail || name;
      const entry = customers.get(key) || {
        name,
        contact: order.contactNumber || order.customerEmail || '—',
        orders: 0,
        revenue: 0,
      };
      entry.orders += 1;
      entry.revenue += Number(order.totalAmount || 0);
      customers.set(key, entry);
    });
    return [...customers.values()].sort((first, second) => second.revenue - first.revenue);
  }, [periodData.currentOrders]);
  const cashAndUpi = useMemo(() => periodData.currentOrders.reduce((totals, order) => {
    const values = getPaymentAmounts(order);
    totals.cash += values.cash;
    totals.upi += values.upi;
    return totals;
  }, { cash: 0, upi: 0 }), [periodData.currentOrders]);
  const comparisonPercent = periodData.previousSales === 0
    ? null
    : ((periodData.currentSales - periodData.previousSales) / periodData.previousSales) * 100;
  const activeReservations = data.orders.filter((order) => (
    order.tableNumber
    && ['placed', 'preparing', 'ready'].includes(order.status)
  ));
  const heldOrders = data.orders.filter((order) => order.status === 'held');

  return (
    <section className="management-page">
      <header className="management-heading">
        <div>
          <p className="eyebrow">STORE INSIGHTS</p>
          <h1>Reports</h1>
          <p>Sales reporting includes all registers and online orders across the store.</p>
        </div>
        <label className="date-filter-control">Compare by
          <select value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="week">Week</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </select>
        </label>
      </header>

      {error && <p className="management-message is-error" role="alert">{error}</p>}
      {!loading && (!data.availability.expenses || !data.availability.dayClosings) && (
        <p className="management-message is-error" role="status">
          Expense and end-of-day reports require the latest backend routes. Sales, customer, and reservation reports are still available; deploy the CoffeeShot backend update to enable expenses and saved closings.
        </p>
      )}
      <nav className="report-tabs" aria-label="Report sections">
        {reportTabs.map((item) => (
          <button key={item.id} type="button" className={tab === item.id ? 'is-active' : ''} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
      </nav>

      {loading ? <p className="management-empty">Loading reports...</p> : (
        <>
          {tab === 'sales' && (
            <>
              <div className="closing-summary-grid report-summary">
                <div><span>Sales this {period}</span><strong>{money(periodData.currentSales)}</strong></div>
                <div><span>Previous {period}</span><strong>{money(periodData.previousSales)}</strong></div>
                <div>
                  <span>Change</span>
                  <strong className={comparisonPercent !== null && comparisonPercent < 0 ? 'is-negative' : ''}>
                    {comparisonPercent === null ? 'No previous sales' : `${comparisonPercent >= 0 ? '+' : ''}${comparisonPercent.toFixed(1)}%`}
                  </strong>
                </div>
                <div><span>Paid orders</span><strong>{periodData.currentOrders.length}</strong></div>
                <div><span>Cash</span><strong>{money(cashAndUpi.cash)}</strong></div>
                <div><span>UPI</span><strong>{money(cashAndUpi.upi)}</strong></div>
              </div>
              <div className="management-grid">
                <section className="management-card">
                  <h2>Sales by category</h2>
                  <ReportRows rows={itemTotals.categories} nameKey="category" />
                </section>
                <section className="management-card">
                  <h2>Sales by product</h2>
                  <ReportRows rows={itemTotals.products} nameKey="name" />
                </section>
              </div>
            </>
          )}

          {tab === 'customers' && (
            <section className="management-card management-table-card">
              <h2>Customer list by revenue</h2>
              <p>Revenue is based on paid orders in the selected comparison period.</p>
              {customerTotals.length === 0 ? <p className="management-empty">No customer sales recorded in this period.</p> : (
                <div className="management-table-scroll"><table className="management-table">
                  <thead><tr><th>Customer</th><th>Phone / email</th><th>Orders</th><th className="align-right">Revenue</th></tr></thead>
                  <tbody>{customerTotals.map((customer) => (
                    <tr key={`${customer.contact}-${customer.name}`}>
                      <td>{customer.name}</td><td>{customer.contact}</td><td>{customer.orders}</td>
                      <td className="align-right">{money(customer.revenue)}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
            </section>
          )}

          {tab === 'operations' && (
            <>
              <div className="closing-summary-grid report-summary">
                <div><span>Paid orders</span><strong>{paidOrders.length}</strong></div>
                <div><span>Held orders</span><strong>{heldOrders.length}</strong></div>
                <div><span>Recorded expenses</span><strong>{data.availability.expenses ? money(data.expenses.reduce((total, item) => total + Number(item.amount || 0), 0)) : 'Unavailable'}</strong></div>
                <div><span>Daily closings saved</span><strong>{data.availability.dayClosings ? data.dayClosings.length : 'Unavailable'}</strong></div>
              </div>
              <section className="management-card management-table-card">
                <div className="management-section-heading"><div><h2>Daily closing reports</h2><p>All saved store closing summaries</p></div></div>
                {!data.availability.dayClosings ? <p className="management-empty">The end-of-day closing API is not deployed to the connected backend.</p> : data.dayClosings.length === 0 ? <p className="management-empty">No end-of-day closings saved.</p> : (
                  <div className="management-table-scroll"><table className="management-table">
                    <thead><tr><th>Business date</th><th>Orders</th><th>Cash sales</th><th>UPI sales</th><th>Expected cash</th><th>Actual cash</th><th className="align-right">Difference</th></tr></thead>
                    <tbody>{data.dayClosings.map((closing) => (
                      <tr key={closing._id}>
                        <td>{closing.businessDate}</td><td>{closing.orderCount}</td>
                        <td>{money(closing.cashSales)}</td><td>{money(closing.upiSales)}</td>
                        <td>{money(closing.expectedCash)}</td><td>{money(closing.actualCash)}</td>
                        <td className="align-right">{money(closing.difference)}</td>
                      </tr>
                    ))}</tbody>
                  </table></div>
                )}
              </section>
              <div className="management-unavailable-grid">
                <UnavailableCard title="Refund details" text="Refunds are not recorded by the current POS." />
                <UnavailableCard title="Void order reports" text="Voided orders are not recorded by the current POS." />
                <UnavailableCard title="Payout report" text="Payout transactions are not recorded by the current POS." />
              </div>
            </>
          )}

          {tab === 'reservations' && (
            <section className="management-card management-table-card">
              <div className="management-section-heading">
                <div>
                  <h2>Active reservations</h2>
                  <p>
                    Updates automatically every 30 seconds.
                    {lastUpdated && ` Last updated ${lastUpdated.toLocaleTimeString('en-IN')}.`}
                  </p>
                </div>
                <button
                  type="button"
                  className="management-secondary"
                  onClick={() => loadData(true)}
                  disabled={refreshing}
                >
                  {refreshing ? 'Refreshing...' : 'Refresh'}
                </button>
              </div>
              {activeReservations.length === 0 ? <p className="management-empty">No active table reservations.</p> : (
                <div className="management-table-scroll"><table className="management-table">
                  <thead><tr><th>Order</th><th>Table</th><th>Guests</th><th>Customer</th><th>Status</th></tr></thead>
                  <tbody>{activeReservations.map((order) => (
                    <tr key={order._id}><td>{String(order._id).slice(-7).toUpperCase()}</td>
                      <td>{order.tableNumber}</td><td>{order.guestCount || '—'}</td>
                      <td>{order.customerName || '—'}</td><td>{order.status}</td></tr>
                  ))}</tbody>
                </table></div>
              )}
            </section>
          )}
        </>
      )}
    </section>
  );
}

function ReportRows({ rows, nameKey }) {
  if (!rows.length) return <p className="management-empty">No item sales recorded in this period.</p>;
  return (
    <div className="management-table-scroll">
      <table className="management-table">
        <thead><tr><th>{nameKey === 'category' ? 'Category' : 'Product'}</th><th>Qty</th><th className="align-right">Sales</th></tr></thead>
        <tbody>{rows.map((row) => (
          <tr key={row[nameKey]}><td>{row[nameKey]}</td><td>{row.quantity}</td><td className="align-right">{money(row.sales)}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function UnavailableCard({ title, text }) {
  return <section className="management-card tax-unavailable"><h2>{title}</h2><p>{text}</p></section>;
}

export default ReportsPage;
