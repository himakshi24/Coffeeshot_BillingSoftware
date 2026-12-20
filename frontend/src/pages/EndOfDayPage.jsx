import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  API_URL,
  fetchStoreData,
  getOrderSaleDate,
  getPaidOrders,
  getPaymentAmounts,
  localDateKey,
  money,
  orderItemsByCategory,
} from '../utils/reportData';

const isSameBusinessDate = (date, key) => (
  Number.isFinite(date.getTime()) && localDateKey(date) === key
);

function EndOfDayPage() {
  const [businessDate, setBusinessDate] = useState(localDateKey());
  const [storeData, setStoreData] = useState({ orders: [], expenses: [], menuItems: [] });
  const [openingBalance, setOpeningBalance] = useState('0');
  const [actualCash, setActualCash] = useState('');
  const [editingOpening, setEditingOpening] = useState(false);
  const [closing, setClosing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refreshInProgress = useRef(false);

  const loadData = useCallback(async (silent = false) => {
    if (refreshInProgress.current) return;
    refreshInProgress.current = true;
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await fetchStoreData();
      setStoreData(data);
    } catch (loadError) {
      console.error('Could not load end-of-day data:', loadError);
      setError(loadError.message);
    } finally {
      if (!silent) setLoading(false);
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

  useEffect(() => {
    let active = true;
    const token = window.localStorage.getItem('token');
    if (!token) {
      setError('Sign in as an administrator to view end-of-day settlement.');
      return () => { active = false; };
    }
    fetch(`${API_URL}/day-closings/${businessDate}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Could not load the saved closing.');
        }
        return result.data;
      })
      .then((record) => {
        if (!active) return;
        setClosing(record);
        setOpeningBalance(record ? String(record.openingBalance) : '0');
        setActualCash(record ? String(record.actualCash) : '');
      })
      .catch((loadError) => {
        console.error('Could not load saved closing:', loadError);
        if (active) setError(loadError.message);
      });
    return () => { active = false; };
  }, [businessDate]);

  const dayOrders = useMemo(() => getPaidOrders(storeData.orders).filter((order) => (
    isSameBusinessDate(getOrderSaleDate(order), businessDate)
  )), [storeData.orders, businessDate]);
  const dayExpenses = useMemo(() => storeData.expenses.filter((expense) => (
    isSameBusinessDate(new Date(expense.occurredAt), businessDate)
  )), [storeData.expenses, businessDate]);
  const paymentTotals = useMemo(() => dayOrders.reduce((totals, order) => {
    const amount = getPaymentAmounts(order);
    totals.cash += amount.cash;
    totals.upi += amount.upi;
    return totals;
  }, { cash: 0, upi: 0 }), [dayOrders]);
  const includedCashExpenses = dayExpenses.reduce((total, expense) => (
    expense.paymentMethod === 'cash' && expense.includeInClosing
      ? total + Number(expense.amount || 0)
      : total
  ), 0);
  const expectedCash = (Number(openingBalance) || 0) + paymentTotals.cash - includedCashExpenses;
  const actual = Number(actualCash) || 0;
  const difference = actual - expectedCash;
  const totalSales = useMemo(() => dayOrders.reduce((total, order) => (
    total + (Number(order.totalAmount) || 0)
  ), 0), [dayOrders]);
  const { categories } = useMemo(
    () => orderItemsByCategory(dayOrders, storeData.menuItems),
    [dayOrders, storeData.menuItems],
  );

  const saveClosing = async () => {
    const values = [openingBalance, actualCash, paymentTotals.cash, paymentTotals.upi, includedCashExpenses];
    if (values.some((value) => value === '' || !Number.isFinite(Number(value)) || Number(value) < 0)) {
      setError('Opening balance and actual cash must be valid non-negative amounts.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const token = window.localStorage.getItem('token');
      const response = await fetch(`${API_URL}/day-closings/${businessDate}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          openingBalance: Number(openingBalance),
          actualCash: Number(actualCash),
          cashSales: paymentTotals.cash,
          upiSales: paymentTotals.upi,
          includedCashExpenses,
          orderCount: dayOrders.length,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Could not save end-of-day closing.');
      }
      setClosing(result.data);
      setEditingOpening(false);
      setNotice('End-of-day closing saved.');
    } catch (saveError) {
      console.error('Could not save end-of-day closing:', saveError);
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  const printSummary = () => {
    const cleanup = () => document.body.classList.remove('print-end-of-day');
    document.body.classList.add('print-end-of-day');
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
  };

  return (
    <section className="management-page">
      <header className="management-heading">
        <div>
          <p className="eyebrow">STORE OPERATIONS</p>
          <h1>End-of-day settlement</h1>
          <p>All registers and online orders are included. Only paid orders count as sales; totals refresh automatically every 30 seconds.</p>
        </div>
        <div className="management-heading-actions">
          <label className="date-filter-control">Business date
            <input type="date" value={businessDate} onChange={(event) => setBusinessDate(event.target.value)} />
          </label>
          <button type="button" className="management-secondary no-print" onClick={printSummary}>Print summary</button>
        </div>
      </header>

      {error && <p className="management-message is-error" role="alert">{error}</p>}
      {notice && <p className="management-message is-success" role="status">{notice}</p>}
      {loading ? <p className="management-empty">Loading store sales...</p> : (
        <>
          <section className="management-card">
            <div className="closing-balance-row">
              <div>
                <span>Opening balance</span>
                {editingOpening
                  ? <input aria-label="Opening balance" type="number" min="0" step="0.01" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} />
                  : <strong>{money(openingBalance)}</strong>}
              </div>
              <button type="button" className="text-button no-print" onClick={() => setEditingOpening((current) => !current)}>
                {editingOpening ? 'Done' : 'Change'}
              </button>
            </div>
            <div className="closing-summary-grid">
              <div><span>Cash sales</span><strong>{money(paymentTotals.cash)}</strong></div>
              <div><span>UPI sales</span><strong>{money(paymentTotals.upi)}</strong></div>
              <div><span>Included cash expenses</span><strong>- {money(includedCashExpenses)}</strong></div>
              <div><span>Expected cash</span><strong>{money(expectedCash)}</strong></div>
              <label><span>Actual cash</span><input type="number" min="0" step="0.01" placeholder="Enter counted cash" value={actualCash} onChange={(event) => setActualCash(event.target.value)} /></label>
              <div><span>Difference</span><strong className={difference < 0 ? 'is-negative' : ''}>{money(difference)}</strong></div>
              <div><span>Paid orders</span><strong>{dayOrders.length}</strong></div>
              <div><span>Total sales</span><strong>{money(totalSales)}</strong></div>
            </div>
            <div className="closing-action-row no-print">
              <span>{closing ? `Closing last saved ${new Date(closing.closedAt).toLocaleString()}` : 'Closing has not been saved for this date.'}</span>
              <button type="button" className="management-primary" disabled={saving} onClick={saveClosing}>
                {saving ? 'Saving...' : 'End the day'}
              </button>
            </div>
          </section>

          <div className="management-grid">
            <section className="management-card">
              <h2>Orders</h2>
              {dayOrders.length === 0 ? <p className="management-empty">No paid orders for this date.</p> : (
                <div className="management-table-scroll">
                  <table className="management-table">
                    <thead><tr><th>Order ID</th><th>Time</th><th>Customer</th><th>Payment</th><th className="align-right">Amount</th></tr></thead>
                    <tbody>{dayOrders.map((order) => {
                      const payments = getPaymentAmounts(order);
                      const method = payments.cash && payments.upi ? 'Cash + UPI' : payments.cash ? 'Cash' : payments.upi ? 'UPI' : 'Unrecorded';
                      return <tr key={order._id}>
                        <td>{String(order._id).slice(-7).toUpperCase()}</td>
                        <td>{getOrderSaleDate(order).toLocaleTimeString()}</td>
                        <td>{order.customerName || 'Walk-in'}</td>
                        <td>{method}</td>
                        <td className="align-right">{money(order.totalAmount)}</td>
                      </tr>;
                    })}</tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="management-card">
              <h2>Category-wise sales</h2>
              {categories.length === 0 ? <p className="management-empty">No item sales recorded for this date.</p> : (
                <div className="management-table-scroll">
                  <table className="management-table">
                    <thead><tr><th>Category</th><th>Qty</th><th>Discount</th><th className="align-right">Sales</th></tr></thead>
                    <tbody>{categories.map((entry) => (
                      <tr key={entry.category}>
                        <td>{entry.category}</td><td>{entry.quantity}</td><td>Not recorded</td>
                        <td className="align-right">{money(entry.sales)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <section className="management-card tax-unavailable">
            <h2>Tax and fiscal summary</h2>
            <p>Unavailable: no tax rates or tax amounts are configured in this POS.</p>
          </section>
        </>
      )}
    </section>
  );
}

export default EndOfDayPage;
