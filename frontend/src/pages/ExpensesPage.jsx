import { useCallback, useEffect, useMemo, useState } from 'react';
import { API_URL, money } from '../utils/reportData';

const getLocalDateTime = () => {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

function ExpensesPage() {
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [dateTime, setDateTime] = useState(getLocalDateTime);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [reason, setReason] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [includeInClosing, setIncludeInClosing] = useState(true);
  const [newCategory, setNewCategory] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const request = useCallback(async (path, options = {}) => {
    const token = window.localStorage.getItem('token');
    if (!token) throw new Error('Sign in as an administrator to manage expenses.');
    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      if (response.status === 404) {
        throw new Error('Expense routes are missing from the connected backend. Deploy the latest CoffeeShot backend to manage expenses.');
      }
      throw new Error(result.message || 'The expense request could not be completed.');
    }
    return result;
  }, []);

  const loadData = useCallback(async () => {
    const [expenseResult, categoryResult] = await Promise.all([
      request('/expenses'),
      request('/expenses/categories'),
    ]);
    setExpenses(expenseResult.data);
    setCategories(categoryResult.data);
    setCategory((current) => current || categoryResult.data[0]?.name || '');
  }, [request]);

  useEffect(() => {
    loadData().catch((loadError) => {
      console.error('Could not load expenses:', loadError);
      setError(loadError.message);
    });
  }, [loadData]);

  const sortedExpenses = useMemo(
    () => [...expenses].sort((first, second) => (
      new Date(second.occurredAt) - new Date(first.occurredAt)
    )),
    [expenses],
  );

  const addExpense = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await request('/expenses', {
        method: 'POST',
        body: JSON.stringify({
          occurredAt: new Date(dateTime).toISOString(),
          amount,
          category,
          reason,
          paymentMethod,
          includeInClosing,
        }),
      });
      setAmount('');
      setReason('');
      setDateTime(getLocalDateTime());
      await loadData();
      setNotice('Expense added.');
    } catch (saveError) {
      console.error('Could not save expense:', saveError);
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteExpense = async (expense) => {
    if (!window.confirm(`Delete the ${money(expense.amount)} ${expense.category} expense?`)) return;
    setError('');
    setNotice('');
    try {
      await request(`/expenses/${expense._id}`, { method: 'DELETE' });
      await loadData();
      setNotice('Expense deleted.');
    } catch (deleteError) {
      console.error('Could not delete expense:', deleteError);
      setError(deleteError.message);
    }
  };

  const addCategory = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await request('/expenses/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCategory }),
      });
      setNewCategory('');
      await loadData();
      setNotice('Expense category added.');
    } catch (categoryError) {
      console.error('Could not add expense category:', categoryError);
      setError(categoryError.message);
    }
  };

  const removeCategory = async (item) => {
    setError('');
    try {
      await request(`/expenses/categories/${item.id}`, { method: 'DELETE' });
      await loadData();
      setNotice('Expense category deleted.');
    } catch (categoryError) {
      console.error('Could not delete expense category:', categoryError);
      setError(categoryError.message);
    }
  };

  const total = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);

  return (
    <section className="management-page">
      <header className="management-heading">
        <div>
          <p className="eyebrow">STORE OPERATIONS</p>
          <h1>Expenses</h1>
          <p>Record and review store expenses. Cash expenses marked for closing are deducted from expected cash.</p>
        </div>
        <div className="management-total">
          <span>All recorded expenses</span>
          <strong>{money(total)}</strong>
        </div>
      </header>

      {error && <p className="management-message is-error" role="alert">{error}</p>}
      {notice && <p className="management-message is-success" role="status">{notice}</p>}

      <div className="management-grid">
        <section className="management-card">
          <h2>Add expense</h2>
          <form className="management-form" onSubmit={addExpense}>
            <label>
              Date and time
              <input type="datetime-local" value={dateTime} onChange={(event) => setDateTime(event.target.value)} required />
            </label>
            <label>
              Amount
              <input type="number" min="0.01" step="0.01" placeholder="Enter amount" value={amount} onChange={(event) => setAmount(event.target.value)} required />
            </label>
            <label>
              Category
              <select value={category} onChange={(event) => setCategory(event.target.value)} required>
                {categories.map((item) => <option key={item.id || item.name} value={item.name}>{item.name}</option>)}
              </select>
            </label>
            <label>
              Reason
              <input type="text" maxLength="300" placeholder="What was this expense for?" value={reason} onChange={(event) => setReason(event.target.value)} required />
            </label>
            <label>
              Payment method
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
              </select>
            </label>
            <label className="management-checkbox">
              <input type="checkbox" checked={includeInClosing} onChange={(event) => setIncludeInClosing(event.target.checked)} />
              Merge this expense into end-of-day closing
            </label>
            <button type="submit" className="management-primary" disabled={busy}>
              {busy ? 'Saving...' : 'Add expense'}
            </button>
          </form>
        </section>

        <section className="management-card">
          <h2>Manage expense categories</h2>
          <form className="management-inline-form" onSubmit={addCategory}>
            <input type="text" maxLength="60" placeholder="New category name" value={newCategory} onChange={(event) => setNewCategory(event.target.value)} required />
            <button type="submit" className="management-secondary">Add</button>
          </form>
          <ul className="category-management-list">
            {categories.map((item) => (
              <li key={item.id || item.name}>
                <span>{item.name}</span>
                {item.isDefault
                  ? <small>Default</small>
                  : <button type="button" className="text-button is-danger" onClick={() => removeCategory(item)}>Remove</button>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="management-card management-table-card">
        <div className="management-section-heading">
          <div>
            <h2>Expense list</h2>
            <p>{expenses.length} recorded</p>
          </div>
        </div>
        {sortedExpenses.length === 0 ? (
          <p className="management-empty">No expenses recorded yet.</p>
        ) : (
          <div className="management-table-scroll">
            <table className="management-table">
              <thead>
                <tr><th>Date and time</th><th>Category / reason</th><th>Payment</th><th>Closing</th><th className="align-right">Amount</th><th /></tr>
              </thead>
              <tbody>
                {sortedExpenses.map((expense) => (
                  <tr key={expense._id}>
                    <td>{new Date(expense.occurredAt).toLocaleString()}</td>
                    <td><strong>{expense.category}</strong><small>{expense.reason}</small></td>
                    <td>{expense.paymentMethod.toUpperCase()}</td>
                    <td>{expense.includeInClosing ? 'Included' : 'Not included'}</td>
                    <td className="align-right">{money(expense.amount)}</td>
                    <td><button type="button" className="text-button is-danger" onClick={() => deleteExpense(expense)}>Delete</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}

export default ExpensesPage;
