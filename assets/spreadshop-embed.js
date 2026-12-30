/**
 * Spreadshop JavaScript embed for /merch.
 * Documented EU script, verified to load:
 * https://sermusic.myspreadshop.net/js/shopclient.nocache.js
 * Embed the shop once per page.
 */
(function () {
  var BASE_ID = 'ser-spreadshop';
  var SCRIPT_SRC = 'https://sermusic.myspreadshop.net/js/shopclient.nocache.js';
  var LOAD_TIMEOUT_MS = 16000;

  var shopEl = document.getElementById(BASE_ID);
  var fallbackEl = document.getElementById('merch-shop-fallback');
  var settled = false;
  var timeoutId = 0;

  function startTokenFromLocation() {
    var hash = location.hash || '';
    if (hash.indexOf('#!') === 0) {
      return hash.slice(2).replace(/^\//, '');
    }
    try {
      return new URLSearchParams(location.search).get('p') || '';
    } catch (err) {
      return '';
    }
  }

  function shopLooksReady() {
    if (!shopEl) return false;
    if (shopEl.querySelector('iframe')) return true;
    var text = (shopEl.textContent || '').replace(/\s+/g, ' ').trim();
    return text.length > 0 && text !== 'Cargando la tienda…';
  }

  function showFallback() {
    if (fallbackEl) fallbackEl.hidden = false;
    if (shopEl && !shopEl.querySelector('iframe')) {
      shopEl.textContent = 'La tienda no se ha cargado en esta página.';
    }
  }

  function markReady() {
    if (settled) return;
    settled = true;
    if (timeoutId) window.clearTimeout(timeoutId);
    if (fallbackEl) fallbackEl.hidden = true;
    document.documentElement.setAttribute('data-spreadshop', 'ready');
  }

  function fail() {
    if (settled) return;
    settled = true;
    if (timeoutId) window.clearTimeout(timeoutId);
    document.documentElement.setAttribute('data-spreadshop', 'failed');
    showFallback();
  }

  if (!shopEl) return;

  var startToken = startTokenFromLocation();
  window.spread_shop_config = {
    shopName: 'sermusic',
    prefix: 'https://sermusic.myspreadshop.es',
    baseId: BASE_ID,
    locale: 'es_ES',
    updateMetadata: false,
    usePushState: false
  };
  if (startToken) window.spread_shop_config.startToken = startToken;

  var observer = new MutationObserver(function () {
    if (shopLooksReady()) markReady();
  });
  observer.observe(shopEl, { childList: true, subtree: true });

  var script = document.createElement('script');
  script.src = SCRIPT_SRC;
  script.async = false;
  script.onload = function () {
    document.documentElement.setAttribute('data-spreadshop-script', SCRIPT_SRC);
    window.setTimeout(function () {
      if (shopLooksReady()) markReady();
    }, 1500);
  };
  script.onerror = fail;
  document.body.appendChild(script);

  timeoutId = window.setTimeout(function () {
    if (shopLooksReady()) markReady();
    else fail();
  }, LOAD_TIMEOUT_MS);
})();
