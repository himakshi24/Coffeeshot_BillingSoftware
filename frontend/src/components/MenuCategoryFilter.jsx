function MenuCategoryFilter({ categories, activeCategory, onSelect }) {
  return (
    <div className="category-list" role="group" aria-label="Filter menu by category">
      {categories.map((category) => (
        <button
          className={`category-button${activeCategory === category ? ' is-active' : ''}`}
          key={category}
          type="button"
          onClick={() => onSelect(category)}
          aria-pressed={activeCategory === category}
        >
          {category}
        </button>
      ))}
    </div>
  );
}

export default MenuCategoryFilter;
