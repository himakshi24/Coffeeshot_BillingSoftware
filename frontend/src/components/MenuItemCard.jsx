function MenuItemCard({ item, quantity, onAdd }) {
  return (
    <article className="menu-item-card">
      <div className={`menu-item-art${item.image ? ' has-image' : ''}`}>
        {item.image ? (
          <img src={item.image} alt={item.name} />
        ) : (
          <span aria-hidden="true">☕</span>
        )}
      </div>
      <div className="menu-item-details">
        <div>
          <p className="menu-item-category">{item.category}</p>
          <h3>{item.name}</h3>
          <p className="menu-item-description">{item.description || 'Freshly prepared for you.'}</p>
        </div>
        <div className="menu-item-bottom">
          <span className="menu-item-price">₹{Number(item.price).toFixed(2)}</span>
          <button className="menu-item-add" type="button" onClick={onAdd}>
            {quantity > 0 ? `Add more · ${quantity} in order` : 'Add to order'}
          </button>
        </div>
      </div>
    </article>
  );
}

export default MenuItemCard;
