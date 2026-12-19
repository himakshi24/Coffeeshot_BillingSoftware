const REGISTER_ID_KEY = 'coffeeshot-pos-register-id';

function getRegisterId() {
  let registerId = window.localStorage.getItem(REGISTER_ID_KEY);
  if (!registerId) {
    registerId = window.crypto.randomUUID();
    window.localStorage.setItem(REGISTER_ID_KEY, registerId);
  }
  return registerId;
}

export default getRegisterId;
