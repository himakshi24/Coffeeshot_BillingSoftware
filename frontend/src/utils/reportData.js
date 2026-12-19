export const API_URL = process.env.NODE_ENV === 'development'
  ? '/api'
  : 'https://coffee-shot-production.up.railway.app/api';

export const money = (value) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
}).format(Number(value) || 0);

export const localDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getPaidOrders = (orders) => orders.filter((order) => (
  order.status === 'completed' && order.paymentStatus === 'paid'
));

export const getOrderSaleDate = (order) => (
  new Date(order.settledAt || order.updatedAt || order.createdAt)
);

export const getPaymentAmounts = (order) => {
  if (order.paymentStatus !== 'paid') return { cash: 0, upi: 0 };
  if (order.paymentMethod === 'split') {
    return (order.paymentSplits || []).reduce((amounts, split) => {
      if (split.paymentMethod === 'cash' || split.paymentMethod === 'upi') {
        amounts[split.paymentMethod] += Number(split.amount) || 0;
      }
      return amounts;
    }, { cash: 0, upi: 0 });
  }
  return {
    cash: order.paymentMethod === 'cash' ? Number(order.totalAmount) || 0 : 0,
    upi: order.paymentMethod === 'upi' ? Number(order.totalAmount) || 0 : 0,
  };
};

export const orderItemsByCategory = (orders, menuItems) => {
  const menuById = new Map(menuItems.map((item) => [String(item._id), item]));
  const categoryTotals = new Map();
  const productTotals = new Map();

  orders.forEach((order) => {
    (order.items || []).forEach((line) => {
      const item = menuById.get(String(line.itemId));
      const category = item?.category || 'Uncategorized';
      const quantity = Number(line.quantity) || 0;
      const amount = (Number(line.price) || 0) * quantity;
      const categoryEntry = categoryTotals.get(category) || { category, quantity: 0, sales: 0 };
      categoryEntry.quantity += quantity;
      categoryEntry.sales += amount;
      categoryTotals.set(category, categoryEntry);

      const name = item?.name || line.name || 'Unknown product';
      const productEntry = productTotals.get(name) || { name, category, quantity: 0, sales: 0 };
      productEntry.quantity += quantity;
      productEntry.sales += amount;
      productTotals.set(name, productEntry);
    });
  });

  return {
    categories: [...categoryTotals.values()].sort((first, second) => second.sales - first.sales),
    products: [...productTotals.values()].sort((first, second) => second.sales - first.sales),
  };
};

const parseApiResponse = async (response, resource) => {
  try {
    return await response.json();
  } catch {
    return {
      success: false,
      message: `${resource} returned an invalid response (HTTP ${response.status}).`,
    };
  }
};

export const fetchStoreData = async ({ allowMissingManagementRoutes = false } = {}) => {
  const token = window.localStorage.getItem('token');
  if (!token) throw new Error('Sign in as an administrator to view store reports.');

  const headers = { Authorization: `Bearer ${token}` };
  const [ordersResponse, expensesResponse, menuResponse, closingsResponse] = await Promise.all([
    fetch(`${API_URL}/orders`, { headers }),
    fetch(`${API_URL}/expenses`, { headers }),
    fetch(`${API_URL}/menu`),
    fetch(`${API_URL}/day-closings`, { headers }),
  ]);
  const [ordersResult, expensesResult, menuResult, closingsResult] = await Promise.all([
    parseApiResponse(ordersResponse, 'Orders'),
    parseApiResponse(expensesResponse, 'Expenses'),
    parseApiResponse(menuResponse, 'Menu'),
    parseApiResponse(closingsResponse, 'End-of-day closing'),
  ]);

  if (!ordersResponse.ok || !ordersResult.success || !Array.isArray(ordersResult.data)) {
    throw new Error(ordersResult.message || 'Could not load store orders.');
  }
  if (!menuResponse.ok || !menuResult.success || !Array.isArray(menuResult.data)) {
    throw new Error(menuResult.message || 'Could not load menu categories.');
  }

  const getManagementData = (response, result, resource) => {
    if (response.status === 404 && allowMissingManagementRoutes) {
      return { data: [], available: false };
    }
    if (!response.ok || !result.success || !Array.isArray(result.data)) {
      if (response.status === 404) {
        throw new Error(`${resource} API is missing from the connected backend. Deploy the latest CoffeeShot backend to enable it.`);
      }
      throw new Error(result.message || `Could not load ${resource.toLowerCase()}.`);
    }
    return { data: result.data, available: true };
  };

  const expenses = getManagementData(expensesResponse, expensesResult, 'Expenses');
  const dayClosings = getManagementData(closingsResponse, closingsResult, 'End-of-day closing');

  return {
    orders: ordersResult.data,
    expenses: expenses.data,
    menuItems: menuResult.data,
    dayClosings: dayClosings.data,
    availability: {
      expenses: expenses.available,
      dayClosings: dayClosings.available,
    },
  };
};
