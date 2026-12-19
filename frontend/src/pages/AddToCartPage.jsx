import { useEffect, useMemo, useState } from 'react';
import getRegisterId from '../utils/registerId';

const API_URL = process.env.NODE_ENV === 'development'
  ? '/api'
  : 'https://coffee-shot-production.up.railway.app/api';
const phoneCountryCodes = ['+91', '+1', '+44', '+61', '+971', '+65'];

const getInitialPhoneDetails = (phone) => {
  const savedPhone = String(phone || '').trim();
  const countryCode = phoneCountryCodes.find((code) => savedPhone.startsWith(code)) || '+91';
  const savedDigits = savedPhone.replace(/\D/g, '');
  const countryDigits = countryCode.replace(/\D/g, '');
  return {
    countryCode,
    contactNumber: savedPhone.startsWith(countryCode)
      ? savedDigits.slice(countryDigits.length)
      : savedDigits,
  };
};

const getApiResult = async (response, routeNotFoundMessage) => {
  const result = await response.json();
  if (!response.ok || !result.success) {
    if (response.status === 404 && result.message === 'Route not found.' && routeNotFoundMessage) {
      throw new Error(routeNotFoundMessage);
    }
    throw new Error(result.message || 'The order could not be completed.');
  }
  return result;
};

function AddToCartPage({
  cart,
  onUpdateQuantity,
  onClearCart,
  onAddItems,
  onOrderPlaced,
  onQuickSettle,
  onOrderHeld,
  onSettlementDone,
  initialTableNumber = '',
  guestCount,
  initialCustomerDetails,
  sourceOrderId = '',
}) {
  const [registerId, setRegisterId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [isPlaceOrderOpen, setIsPlaceOrderOpen] = useState(false);
  const [isHoldOrderOpen, setIsHoldOrderOpen] = useState(false);
  const [isSettleOrderOpen, setIsSettleOrderOpen] = useState(false);
  const [isSettlementReceiptOpen, setIsSettlementReceiptOpen] = useState(false);
  const [settlementCompletionTab, setSettlementCompletionTab] = useState('active');
  const [isSplitPayment, setIsSplitPayment] = useState(false);
  const [splitPayments, setSplitPayments] = useState([
    { amount: '', paymentMethod: 'cash' },
    { amount: '', paymentMethod: 'upi' },
  ]);
  const initialPhoneDetails = getInitialPhoneDetails(initialCustomerDetails?.contactNumber);
  const [customerName, setCustomerName] = useState(initialCustomerDetails?.customerName || '');
  const [customerEmail, setCustomerEmail] = useState(initialCustomerDetails?.customerEmail || '');
  const [tableNumber, setTableNumber] = useState(initialCustomerDetails?.tableNumber || initialTableNumber);
  const [countryCode, setCountryCode] = useState(initialPhoneDetails.countryCode);
  const [contactNumber, setContactNumber] = useState(initialPhoneDetails.contactNumber);
  const [guestCountValue, setGuestCountValue] = useState(
    String(initialCustomerDetails?.guestCount || guestCount || '')
  );
  const [busyAction, setBusyAction] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [printReceipt, setPrintReceipt] = useState(null);
  const [printMode, setPrintMode] = useState('');

  const itemCount = cart.reduce((total, item) => total + item.quantity, 0);
  const total = useMemo(
    () => cart.reduce((amount, item) => amount + Number(item.price) * item.quantity, 0),
    [cart]
  );
  const paymentTwoAmount = splitPayments[0].amount === ''
    ? ''
    : (
      Math.max(
        0,
        Math.round(total * 100) - Math.round(Number(splitPayments[0].amount) * 100)
      ) / 100
    ).toFixed(2);
  const receiptPayments = printReceipt
    ? (printReceipt.paymentSplits?.length
      ? printReceipt.paymentSplits
      : [{ paymentMethod: printReceipt.paymentMethod, amount: printReceipt.totalAmount }])
    : [];

  useEffect(() => {
    try {
      setRegisterId(getRegisterId());
    } catch (registerError) {
      console.error('Could not initialize this POS register:', registerError);
      setError('Could not initialize this register. Check browser storage permissions and reload.');
    }
  }, []);

  const serializedItems = () => cart.map((item) => ({
    itemId: item._id || item.id,
    name: item.name,
    price: Number(item.price),
    quantity: item.quantity,
    image: item.image || '',
  }));

  const getOrderPayload = (updates = {}) => ({
    items: serializedItems(),
    customerName: customerName.trim() || 'Guest',
    customerEmail: customerEmail.trim(),
    contactNumber: contactNumber
      ? `${countryCode}${contactNumber.replace(/\D/g, '')}`
      : '',
    tableNumber: tableNumber.trim(),
    guestCount: guestCountValue ? Number(guestCountValue) : null,
    registerId,
    ...updates,
  });

  const updateOnlineOrder = async (updates) => {
    const token = window.localStorage.getItem('token');
    if (!token) throw new Error('Sign in as an administrator to update this online order.');
    const response = await fetch(
      `${API_URL}/orders/${encodeURIComponent(sourceOrderId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(getOrderPayload(updates)),
      }
    );
    const result = await getApiResult(response);
    if (
      result.data?.registerId !== registerId
      || (updates.status && result.data?.status !== updates.status)
    ) {
      throw new Error(
        'The backend did not transfer this order to the POS register. Deploy the latest CoffeeShot backend, then retry.'
      );
    }
    return result;
  };

  const placeOrder = async (event) => {
    event.preventDefault();
    if (cart.length === 0 || busyAction) return;
    setBusyAction('place');
    setError('');
    setNotice('');
    try {
      const result = sourceOrderId
        ? await updateOnlineOrder({ status: 'placed' })
        : await getApiResult(await fetch(`${API_URL}/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(getOrderPayload()),
        }));
      if (!result.data || !result.data._id) {
        throw new Error('The server did not return a valid order confirmation.');
      }
      onClearCart();
      setIsPlaceOrderOpen(false);
      onOrderPlaced();
    } catch (orderError) {
      console.error('Could not submit POS order:', orderError);
      setError(orderError.message || 'The order could not be completed.');
    } finally {
      setBusyAction('');
    }
  };

  const quickSettle = async () => {
    if (cart.length === 0 || busyAction) return;
    setBusyAction('quick-settle');
    setError('');
    setNotice('');
    try {
      const result = sourceOrderId
        ? await updateOnlineOrder({
          status: 'completed',
          paymentStatus: 'paid',
          paymentMethod,
          paymentSplits: [],
        })
        : await getApiResult(
          await fetch(`${API_URL}/orders/settle`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(getOrderPayload({ paymentMethod })),
          }),
          'The settlement API is not deployed yet. Deploy the latest CoffeeShot backend to Railway, then retry. Your cart has been kept.'
        );
      if (!result.data || !result.data._id) {
        throw new Error('The server did not return a valid order confirmation.');
      }
      setPrintReceipt(result.data);
      setSettlementCompletionTab('past');
      setIsSettlementReceiptOpen(true);
      onClearCart();
    } catch (orderError) {
      console.error('Could not submit POS order:', orderError);
      setError(orderError.message || 'The order could not be completed.');
    } finally {
      setBusyAction('');
    }
  };

  const settleAndPrint = async (event) => {
    event.preventDefault();
    if (cart.length === 0 || busyAction || !registerId) return;

    let normalizedSplits = [];
    if (isSplitPayment) {
      normalizedSplits = [
        {
          paymentMethod: splitPayments[0].paymentMethod,
          amount: Number(splitPayments[0].amount),
        },
        {
          paymentMethod: splitPayments[1].paymentMethod,
          amount: Number(paymentTwoAmount),
        },
      ];
      if (normalizedSplits.some((split) => !Number.isFinite(split.amount) || split.amount <= 0)) {
        setError('Payment 1 must be less than the grand total so Payment 2 has a positive balance.');
        return;
      }
      const splitTotalCents = normalizedSplits.reduce(
        (sum, split) => sum + Math.round(split.amount * 100),
        0
      );
      if (splitTotalCents !== Math.round(total * 100)) {
        setError(`The two payment amounts must add up to ₹${total.toFixed(2)}.`);
        return;
      }
    }

    setBusyAction('settle-print');
    setError('');
    setNotice('');
    try {
      const finalPaymentMethod = isSplitPayment ? 'split' : paymentMethod;
      const finalPaymentSplits = isSplitPayment ? normalizedSplits : [];
      const result = sourceOrderId
        ? await updateOnlineOrder({
          status: 'completed',
          paymentStatus: 'paid',
          paymentMethod: finalPaymentMethod,
          paymentSplits: finalPaymentSplits,
        })
        : await getApiResult(
          await fetch(`${API_URL}/orders/settle`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(getOrderPayload({
              paymentMethod: finalPaymentMethod,
              ...(isSplitPayment ? { paymentSplits: finalPaymentSplits } : {}),
            })),
          }),
          'The settlement API is not deployed yet. Deploy the latest CoffeeShot backend to Railway, then retry. Your cart has been kept.'
        );
      if (!result.data || !result.data._id) {
        throw new Error('The server did not return a valid order confirmation.');
      }
      setPrintReceipt(result.data);
      setSettlementCompletionTab('past');
      setIsSettleOrderOpen(false);
      setIsSettlementReceiptOpen(true);
      onClearCart();
    } catch (orderError) {
      console.error('Could not settle POS order:', orderError);
      setError(orderError.message || 'The order could not be completed.');
    } finally {
      setBusyAction('');
    }
  };

  const printSettlement = (mode) => {
    setPrintMode(mode);
    window.setTimeout(() => {
      window.print();
      setPrintMode('');
    }, 100);
  };

  const closeSettlementReceipt = () => {
    setIsSettlementReceiptOpen(false);
    setPrintReceipt(null);
    setPrintMode('');
    if (printReceipt) setNotice(`Order ${printReceipt._id} settled successfully.`);
  };

  const finishSettlement = () => {
    setIsSettlementReceiptOpen(false);
    setPrintReceipt(null);
    setPrintMode('');
    if (settlementCompletionTab === 'past') {
      onQuickSettle();
    } else {
      onSettlementDone();
    }
  };

  const updateSplitPayment = (index, key, value) => {
    setSplitPayments((currentPayments) => currentPayments.map((split, splitIndex) => (
      splitIndex === index ? { ...split, [key]: value } : split
    )));
  };

  const holdOrder = async (event) => {
    event.preventDefault();
    if (cart.length === 0 || busyAction || !registerId) return;
    setBusyAction('hold');
    setError('');
    setNotice('');
    try {
      const result = sourceOrderId
        ? await updateOnlineOrder({ status: 'held' })
        : await getApiResult(await fetch(`${API_URL}/orders/held`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(getOrderPayload()),
        }));
      if (!result.data || !result.data._id) {
        throw new Error('The server did not return a valid held order.');
      }
      onClearCart();
      setIsHoldOrderOpen(false);
      onOrderHeld();
    } catch (holdError) {
      console.error('Could not hold POS order:', holdError);
      setError(holdError.message || 'The order could not be held.');
    } finally {
      setBusyAction('');
    }
  };

  const clearCart = () => {
    if (!cart.length || busyAction) return;
    if (window.confirm('Clear all items from this cart?')) {
      onClearCart();
      setNotice('Cart cleared.');
      setError('');
    }
  };

  return (
    <section className="add-to-cart-page">
      {printReceipt && (
        <article className="print-receipt">
          <section className="print-document print-bill">
            <h1>Coffeeshot</h1>
            <h2>Bill / Receipt</h2>
            <p>Order: {printReceipt._id}</p>
            <p>{new Date(printReceipt.settledAt || Date.now()).toLocaleString()}</p>
            <p>Customer: {printReceipt.customerName || 'Guest'}</p>
            {printReceipt.customerEmail && <p>Email: {printReceipt.customerEmail}</p>}
            {printReceipt.contactNumber && <p>Contact: {printReceipt.contactNumber}</p>}
            <table>
              <thead>
                <tr><th>Item</th><th>Qty</th><th>Amount</th></tr>
              </thead>
              <tbody>
                {printReceipt.items.map((item) => (
                  <tr key={item.itemId}>
                    <td>{item.name}</td>
                    <td>{item.quantity}</td>
                    <td>₹{(Number(item.price) * item.quantity).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>Subtotal: ₹{Number(printReceipt.totalAmount).toFixed(2)}</p>
            <strong>Grand total: ₹{Number(printReceipt.totalAmount).toFixed(2)}</strong>
            <p>Payment: {receiptPayments.map((split) => split.paymentMethod.toUpperCase()).join(' + ')}</p>
          </section>
          {printMode === 'both' && receiptPayments.map((split, index) => (
            <section className="print-document print-payment-slip" key={`${split.paymentMethod}-${index}`}>
              <h1>Coffeeshot</h1>
              <h2>Payment Slip</h2>
              <p>Order: {printReceipt._id}</p>
              <p>Customer: {printReceipt.customerName || 'Guest'}</p>
              <p>Payment method: {split.paymentMethod.toUpperCase()}</p>
              <strong>Amount: ₹{Number(split.amount).toFixed(2)}</strong>
            </section>
          ))}
        </article>
      )}

      {isPlaceOrderOpen ? (
        <section className="place-order-panel" aria-labelledby="place-order-heading">
          <header className="place-order-heading">
            <div>
              <p className="eyebrow">CHECKOUT</p>
              <h1 id="place-order-heading">Place Order</h1>
            </div>
            <button
              className="cart-close-button"
              type="button"
              aria-label="Go back to cart"
              onClick={() => setIsPlaceOrderOpen(false)}
            >
              ×
            </button>
          </header>
          {error && <p className="cart-page-error" role="alert">{error}</p>}
          <form className="place-order-form" onSubmit={placeOrder}>
            <label>
              <span>Name</span>
              <input
                type="text"
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="Guest"
                maxLength={100}
              />
            </label>
            <label>
              <span>Table number <small>(optional)</small></span>
              <input
                type="text"
                value={tableNumber}
                onChange={(event) => setTableNumber(event.target.value)}
                placeholder="e.g. 4"
                maxLength={30}
              />
            </label>
            <label>
              <span>Email ID <small>(optional)</small></span>
              <input
                type="email"
                value={customerEmail}
                onChange={(event) => setCustomerEmail(event.target.value)}
                placeholder="guest@example.com"
                maxLength={254}
              />
            </label>
            <label>
              <span>Contact number</span>
              <div className="place-order-phone">
                <select
                  aria-label="Country calling code"
                  value={countryCode}
                  onChange={(event) => setCountryCode(event.target.value)}
                >
                  <option value="+91">India (+91)</option>
                  <option value="+1">United States (+1)</option>
                  <option value="+44">United Kingdom (+44)</option>
                  <option value="+61">Australia (+61)</option>
                  <option value="+971">UAE (+971)</option>
                  <option value="+65">Singapore (+65)</option>
                </select>
                <input
                  type="tel"
                  value={contactNumber}
                  onChange={(event) => setContactNumber(event.target.value)}
                  placeholder="Mobile number"
                  inputMode="numeric"
                  pattern="[0-9]{6,14}"
                  title="Enter 6 to 14 digits, without the country code."
                  required
                />
              </div>
            </label>
            <div className="place-order-amount">
              <span>To be Paid</span>
              <strong>₹{total.toFixed(2)}</strong>
            </div>
            <button
              className="place-order-submit"
              type="submit"
              disabled={!cart.length || Boolean(busyAction) || !registerId}
            >
              {busyAction === 'place' ? 'Placing order...' : 'Place Order'}
            </button>
          </form>
        </section>
      ) : isHoldOrderOpen ? (
        <section className="place-order-panel" aria-labelledby="hold-order-heading">
          <header className="place-order-heading">
            <div>
              <p className="eyebrow">SAVE FOR LATER</p>
              <h1 id="hold-order-heading">Hold Order</h1>
            </div>
            <button
              className="cart-close-button"
              type="button"
              aria-label="Go back to cart"
              onClick={() => setIsHoldOrderOpen(false)}
            >
              ×
            </button>
          </header>
          {error && <p className="cart-page-error" role="alert">{error}</p>}
          <form className="place-order-form" onSubmit={holdOrder}>
            <label>
              <span>Name</span>
              <input
                type="text"
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="Guest"
                maxLength={100}
              />
            </label>
            <label>
              <span>Email ID <small>(optional)</small></span>
              <input
                type="email"
                value={customerEmail}
                onChange={(event) => setCustomerEmail(event.target.value)}
                placeholder="guest@example.com"
                maxLength={254}
              />
            </label>
            <label>
              <span>Contact number</span>
              <div className="place-order-phone">
                <select
                  aria-label="Country calling code"
                  value={countryCode}
                  onChange={(event) => setCountryCode(event.target.value)}
                >
                  <option value="+91">India (+91)</option>
                  <option value="+1">United States (+1)</option>
                  <option value="+44">United Kingdom (+44)</option>
                  <option value="+61">Australia (+61)</option>
                  <option value="+971">UAE (+971)</option>
                  <option value="+65">Singapore (+65)</option>
                </select>
                <input
                  type="tel"
                  value={contactNumber}
                  onChange={(event) => setContactNumber(event.target.value)}
                  placeholder="Mobile number"
                  inputMode="numeric"
                  pattern="[0-9]{6,14}"
                  title="Enter 6 to 14 digits, without the country code."
                  required
                />
              </div>
            </label>
            <div className="place-order-amount">
              <span>To be Paid</span>
              <strong>₹{total.toFixed(2)}</strong>
            </div>
            <button
              className="place-order-submit"
              type="submit"
              disabled={!cart.length || Boolean(busyAction) || !registerId}
            >
              {busyAction === 'hold' ? 'Holding order...' : 'Hold Order'}
            </button>
          </form>
        </section>
      ) : isSettleOrderOpen ? (
        <section className="place-order-panel settle-order-panel" aria-labelledby="settle-order-heading">
          <header className="place-order-heading">
            <div>
              <p className="eyebrow">PAYMENT</p>
              <h1 id="settle-order-heading">Settle Order</h1>
            </div>
            <button
              className="cart-close-button"
              type="button"
              aria-label="Go back to cart"
              onClick={() => setIsSettleOrderOpen(false)}
            >
              ×
            </button>
          </header>
          {error && <p className="cart-page-error" role="alert">{error}</p>}
          <form className="place-order-form" onSubmit={settleAndPrint}>
            <label>
              <span>Customer name</span>
              <input
                type="text"
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="Guest"
                maxLength={100}
              />
            </label>
            <label>
              <span>Email address <small>(optional)</small></span>
              <input
                type="email"
                value={customerEmail}
                onChange={(event) => setCustomerEmail(event.target.value)}
                placeholder="guest@example.com"
                maxLength={254}
              />
            </label>
            <label>
              <span>Contact number</span>
              <div className="place-order-phone">
                <select
                  aria-label="Country calling code"
                  value={countryCode}
                  onChange={(event) => setCountryCode(event.target.value)}
                >
                  <option value="+91">India (+91)</option>
                  <option value="+1">United States (+1)</option>
                  <option value="+44">United Kingdom (+44)</option>
                  <option value="+61">Australia (+61)</option>
                  <option value="+971">UAE (+971)</option>
                  <option value="+65">Singapore (+65)</option>
                </select>
                <input
                  type="tel"
                  value={contactNumber}
                  onChange={(event) => setContactNumber(event.target.value)}
                  placeholder="Mobile number"
                  inputMode="numeric"
                  pattern="[0-9]{6,14}"
                  title="Enter 6 to 14 digits, without the country code."
                  required
                />
              </div>
            </label>

            {isSplitPayment ? (
              <section className="split-payment-fields" aria-label="Split payment details">
                {splitPayments.map((split, index) => (
                  <fieldset className="split-payment-group" key={index}>
                    <legend>Payment {index + 1}</legend>
                    <label>
                      <span>Amount (₹)</span>
                      <input
                        type={index === 0 ? 'number' : 'text'}
                        min="0.01"
                        max={total.toFixed(2)}
                        step="0.01"
                        value={index === 0 ? split.amount : paymentTwoAmount}
                        onChange={index === 0
                          ? (event) => updateSplitPayment(index, 'amount', event.target.value)
                          : undefined}
                        placeholder="0.00"
                        readOnly={index === 1}
                        required={index === 0}
                      />
                    </label>
                    <label>
                      <span>Payment method</span>
                      <select
                        value={split.paymentMethod}
                        onChange={(event) => updateSplitPayment(index, 'paymentMethod', event.target.value)}
                      >
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                      </select>
                    </label>
                  </fieldset>
                ))}
              </section>
            ) : (
              <section className="settle-payment-section" aria-label="Payment method">
                <span className="settle-payment-label">Payment method</span>
                <div className="settle-payment-options">
                  <label>
                    <input
                      type="radio"
                      name="settlement-payment-method"
                      value="cash"
                      checked={paymentMethod === 'cash'}
                      onChange={() => setPaymentMethod('cash')}
                    />
                    Cash
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="settlement-payment-method"
                      value="upi"
                      checked={paymentMethod === 'upi'}
                      onChange={() => setPaymentMethod('upi')}
                    />
                    UPI
                  </label>
                </div>
              </section>
            )}

            <div className="settlement-totals">
              <p><span>Sub total</span><strong>₹{total.toFixed(2)}</strong></p>
              <p><span>Grand total</span><strong>₹{total.toFixed(2)}</strong></p>
            </div>
            <button
              className="place-order-submit"
              type="submit"
              disabled={!cart.length || Boolean(busyAction) || !registerId}
            >
              {busyAction === 'settle-print' ? 'Processing...' : 'Proceed'}
            </button>
            {!isSplitPayment && (
              <button
                className="split-payment-toggle"
                type="button"
                onClick={() => setIsSplitPayment(true)}
              >
                Split Payment
              </button>
            )}
          </form>
        </section>
      ) : isSettlementReceiptOpen ? (
        <section className="place-order-panel settlement-complete-panel" aria-labelledby="settlement-complete-heading">
          <header className="place-order-heading">
            <div>
              <p className="eyebrow">PAYMENT COMPLETE</p>
              <h1 id="settlement-complete-heading">Settle Order</h1>
            </div>
            <button
              className="cart-close-button"
              type="button"
              aria-label="Go back to cart"
              onClick={closeSettlementReceipt}
            >
              ×
            </button>
          </header>
          <div className="settlement-receipt-preview">
            <p className="settlement-receipt-date">
              {new Date(printReceipt.settledAt || Date.now()).toLocaleString()}
            </p>
            <p><span>Order ID:</span><strong>{printReceipt._id}</strong></p>
            <p><span>Customer:</span><strong>{printReceipt.customerName || 'Guest'}</strong></p>
            {printReceipt.customerEmail && (
              <p><span>Email:</span><strong>{printReceipt.customerEmail}</strong></p>
            )}
            {printReceipt.contactNumber && (
              <p><span>Contact:</span><strong>{printReceipt.contactNumber}</strong></p>
            )}
            <div className="settlement-receipt-items">
              {printReceipt.items.map((item) => (
                <p key={item.itemId}>
                  <span>{item.name} × {item.quantity}</span>
                  <strong>₹{(Number(item.price) * item.quantity).toFixed(2)}</strong>
                </p>
              ))}
            </div>
            <p><span>Payment:</span><strong>{receiptPayments.map((split) => split.paymentMethod.toUpperCase()).join(' + ')}</strong></p>
            <p><span>Sub total:</span><strong>₹{Number(printReceipt.totalAmount).toFixed(2)}</strong></p>
            <p className="settlement-receipt-grand-total">
              <span>Grand total:</span>
              <strong>₹{Number(printReceipt.totalAmount).toFixed(2)}</strong>
            </p>
          </div>
          <div className="settlement-print-actions">
            <button type="button" onClick={() => printSettlement('bill')}>Print Bill</button>
            {settlementCompletionTab !== 'past' && (
              <button type="button" onClick={() => printSettlement('both')}>Print Both</button>
            )}
          </div>
          <button className="place-order-submit" type="button" onClick={finishSettlement}>
            Done
          </button>
        </section>
      ) : (
        <>
          <header className="cart-page-heading">
            <div>
              <p className="eyebrow">POINT OF SALE</p>
              <h1>Add to Cart</h1>
            </div>
            <div className="cart-page-heading-actions">
              <button className="cart-back-button" type="button" onClick={onAddItems}>
                <span aria-hidden="true">←</span>
                Back
              </button>
              <button
                className="cart-clear-button"
                type="button"
                onClick={clearCart}
                disabled={cart.length === 0 || Boolean(busyAction)}
              >
                Clear cart
              </button>
            </div>
          </header>

          {notice && <p className="cart-page-notice" role="status">{notice}</p>}
          {error && <p className="cart-page-error" role="alert">{error}</p>}

          {initialCustomerDetails && (
            <section className="cart-customer-summary" aria-labelledby="cart-customer-heading">
              <h2 id="cart-customer-heading">Customer details</h2>
              <div>
                <p><span>Name</span><strong>{customerName || 'Not provided'}</strong></p>
                <p><span>Email</span><strong>{customerEmail || 'Not provided'}</strong></p>
                <p><span>Mobile</span><strong>{initialCustomerDetails.contactNumber || 'Not provided'}</strong></p>
                <p><span>Table</span><strong>{tableNumber || 'Not provided'}</strong></p>
                <p><span>Guests</span><strong>{guestCountValue || 'Not provided'}</strong></p>
              </div>
            </section>
          )}

          <div className="cart-table-wrap">
            <table className="cart-page-table">
              <thead>
                <tr>
                  <th scope="col">Items</th>
                  <th scope="col">QTY</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {cart.length > 0 ? cart.map((item) => (
                  <tr key={item.id || item._id}>
                    <td>
                      <strong>{item.name}</strong>
                      <span>₹{Number(item.price).toFixed(2)} each</span>
                    </td>
                    <td>
                      <div className="cart-quantity-control" aria-label={`Quantity of ${item.name}`}>
                        <button
                          type="button"
                          aria-label={`Remove one ${item.name}`}
                          onClick={() => onUpdateQuantity(item.id || item._id, item.quantity - 1)}
                        >
                          −
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          type="button"
                          aria-label={`Add one ${item.name}`}
                          onClick={() => onUpdateQuantity(item.id || item._id, item.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td>₹{(Number(item.price) * item.quantity).toFixed(2)}</td>
                  </tr>
                )) : (
                  <tr>
                    <td className="cart-table-empty" colSpan="3">Your cart is empty. Add items to get started.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <button className="cart-add-item-button" type="button" onClick={onAddItems}>
            + Add item
          </button>

          <section className="cart-checkout-summary" aria-label="Order summary">
            <p><span>Total Items</span><strong>{itemCount}</strong></p>
            <p><span>Cart Total</span><strong>₹{total.toFixed(2)}</strong></p>
            <label className="cart-payment-method">
              <span>Payment method</span>
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
              </select>
            </label>
            <p className="cart-grand-total"><span>Total Amount</span><strong>₹{total.toFixed(2)}</strong></p>
          </section>

          <div className="cart-checkout-actions">
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setIsPlaceOrderOpen(true);
              }}
              disabled={!cart.length || Boolean(busyAction) || !registerId}
            >
              Place Order
            </button>
            <button type="button" onClick={quickSettle} disabled={!cart.length || Boolean(busyAction) || !registerId}>
              {busyAction === 'quick-settle' ? 'Settling...' : 'Quick Settle'}
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setIsSplitPayment(false);
                setSplitPayments([
                  { amount: '', paymentMethod: 'cash' },
                  { amount: '', paymentMethod: 'upi' },
                ]);
                setIsSettleOrderOpen(true);
              }}
              disabled={!cart.length || Boolean(busyAction) || !registerId}
            >
              Settle & Print Bill
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setIsHoldOrderOpen(true);
              }}
              disabled={!cart.length || Boolean(busyAction) || !registerId}
            >
              Hold Order
            </button>
          </div>
        </>
      )}

    </section>
  );
}

export default AddToCartPage;
