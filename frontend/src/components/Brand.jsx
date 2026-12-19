import coffeeShotLogo from '../assets/coffeeshot-logo.png';

function Brand({ onClick }) {
  return (
    <button className="brand" type="button" onClick={onClick} aria-label="Coffeeshot home">
      <span className="brand-mark" aria-hidden="true">
        <img src={coffeeShotLogo} alt="" />
      </span>
      <span className="brand-name">Coffeeshot</span>
    </button>
  );
}

export default Brand;
