import coffeeShotLogo from './assets/coffeeshot-logo.png';
import './main';

let favicon = document.querySelector('link[rel="icon"]');
if (!favicon) {
  favicon = document.createElement('link');
  favicon.rel = 'icon';
  favicon.type = 'image/png';
  document.head.appendChild(favicon);
}
favicon.href = coffeeShotLogo;