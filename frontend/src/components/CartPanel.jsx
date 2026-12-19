import { useState } from 'react';

function CartPanel({ cart, onUpdateQuantity, onContinueOrdering }) {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const itemCount = cart.reduce((total, item) => total + item.quantity, 0);
  const total = cart.reduce((amount, item) => amount + Number(item.price) * item.quantity, 0);

  if (cart.length === 0) return null;

  return (
    <>
      <section className="cart-bar" aria-label="Current order">
        <div className="cart-bar-summary">
          <span className="cart-bar-count">{itemCount} {itemCount === 1 ? 'item' : 'items'}</span>
          <strong>₹{total.toFixed(2)}</strong>
        </div>
        <button className="cart-view-button" type="button" onClick={() => setIsCartOpen(true)}>
          View cart
          <span aria-hidden="true">→</span>
        </button>
      </section>

      {isCartOpen && (
        <div className="cart-overlay">
          <button
            className="cart-backdrop"
            type="button"
            aria-label="Close cart"
            onClick={() => setIsCartOpen(false)}
          />
          <section className="cart-dialog" role="dialog" aria-modal="true" aria-labelledby="cart-heading">
            <div className="cart-dialog-header">
              <div>
                <p className="eyebrow">YOUR ORDER</p>
                <h2 id="cart-heading">Your cart</h2>
              </div>
              <button
                className="cart-close-button"
                type="button"
                aria-label="Close cart"
                onClick={() => setIsCartOpen(false)}
              >
                ×
              </button>
            </div>

            <div className="cart-items">
              {cart.map((item) => (
                <article className="cart-item" key={item.id}>
                  <div className="cart-item-info">
                    <h3>{item.name}</h3>
                    <p>₹{Number(item.price).toFixed(2)} each</p>
                  </div>
                  <div className="cart-item-actions">
                    <div className="cart-quantity-control" aria-label={`Quantity of ${item.name}`}>
                      <button
                        type="button"
                        aria-label={`Remove one ${item.name}`}
                        onClick={() => onUpdateQuantity(item.id, item.quantity - 1)}
                      >
                        −
                      </button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        aria-label={`Add one ${item.name}`}
                        onClick={() => onUpdateQuantity(item.id, item.quantity + 1)}
                      >
                        +
                      </button>
                    </div>
                    <strong>₹{(Number(item.price) * item.quantity).toFixed(2)}</strong>
                  </div>
                </article>
              ))}
            </div>

            <div className="cart-total">
              <span>Total</span>
              <strong>₹{total.toFixed(2)}</strong>
            </div>
            <button
              className="cart-continue-button"
              type="button"
              onClick={() => {
                setIsCartOpen(false);
                onContinueOrdering();
              }}
            >
              Continue ordering
            </button>
          </section>
        </div>
      )}
    </>
  );
}

export default CartPanel;
