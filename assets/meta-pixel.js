/**
 * Meta Pixel (ser-music.com).
 *
 * The pixel is not requested until the visitor accepts. Release pages
 * (/falta-poco, /ciclos, and the other link pages) then send ViewContent.
 * A streaming-platform click sends Lead — the standard event to optimize
 * as a conversion in Meta Ads — and a custom PlatformClick with the same
 * content_name and platform. Lead is the click, not the page view, so
 * delivery can optimize for people who actually continue to Spotify,
 * Apple Music, and the other platforms. PlatformClick keeps a per-platform
 * breakdown in Events Manager.
 *
 * Platform buttons already open in a new tab, so the page stays alive and
 * the pixel can finish the request. If a button ever navigates this tab,
 * the click is held briefly so the hit is not cancelled.
 *
 * A tap on an embedded Spotify player is not a platform-button click.
 * /assets/spotify-embed.js sends the custom event SpotifyEmbedClick
 * (same content_name and platform) only after consent. It does not send
 * Lead, so delivery keeps optimizing for people who continue to a platform.
 */
(function () {
  if (window.__serMetaPixel) return;
  window.__serMetaPixel = true;

  var PIXEL_ID = '1298550281877599';
  var CONSENT_KEY = 'ser_meta_consent';
  var CONSENT_MAX_AGE = 60 * 60 * 24 * 180;
  var NAV_DELAY_MS = 300;

  var pixelReady = false;
  var clicksBound = false;

  function readConsent() {
    try {
      var stored = localStorage.getItem(CONSENT_KEY);
      if (stored === 'accepted' || stored === 'rejected') return stored;
    } catch (err) {}
    var match = document.cookie.match(/(?:^|; )ser_meta_consent=(accepted|rejected)(?:;|$)/);
    return match ? match[1] : '';
  }

  function writeConsent(value) {
    try {
      localStorage.setItem(CONSENT_KEY, value);
    } catch (err) {}
    var secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie =
      CONSENT_KEY + '=' + value +
      '; Path=/; Max-Age=' + CONSENT_MAX_AGE +
      '; SameSite=Lax' + secure;
  }

  function releaseTitle() {
    var title = (document.title || '').split(/\s[—–]\s/)[0].trim();
    if (title && title.toLowerCase() !== 'ser') return title;
    var heading = document.querySelector('.release-title');
    return heading ? heading.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function isReleasePage() {
    return !!document.querySelector('.release-title');
  }

  function contentName() {
    if (isReleasePage()) return releaseTitle();
    var track = document.getElementById('platformTrackName');
    return track ? track.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function platformSlug(anchor) {
    var nameEl = anchor.querySelector('.platform-name');
    var label = (nameEl ? nameEl.textContent : anchor.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    var known = {
      spotify: 'spotify',
      'apple music': 'apple',
      'amazon music': 'amazon',
      'youtube music': 'youtube',
      tidal: 'tidal',
      deezer: 'deezer'
    };
    if (known[label]) return known[label];

    var href = (anchor.getAttribute('href') || '').toLowerCase();
    if (href.indexOf('spotify') !== -1) return 'spotify';
    if (href.indexOf('apple') !== -1) return 'apple';
    if (href.indexOf('amazon') !== -1) return 'amazon';
    if (href.indexOf('youtu') !== -1) return 'youtube';
    if (href.indexOf('tidal') !== -1) return 'tidal';
    if (href.indexOf('deezer') !== -1) return 'deezer';
    return label.replace(/[^a-z0-9]+/g, '') || 'unknown';
  }

  function loadPixel() {
    if (pixelReady || readConsent() !== 'accepted') return;
    pixelReady = true;

    !(function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = !0;
      n.version = '2.0';
      n.queue = [];
      t = b.createElement(e);
      t.async = !0;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');

    // The visitor already accepted. Grant before any hit so Meta does not
    // hold events for EU consent (the pixel stays unloaded until this point).
    window.fbq('consent', 'grant');
    window.fbq('init', PIXEL_ID);
    window.fbq('track', 'PageView');

    if (isReleasePage()) {
      var song = releaseTitle();
      if (song) {
        window.fbq('track', 'ViewContent', { content_name: song });
      }
    }

    bindPlatformClicks();
  }

  function staysOnPage(event, anchor) {
    if (event.defaultPrevented) return true;
    if (event.button !== 0) return true;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return true;
    var target = (anchor.getAttribute('target') || '').toLowerCase();
    return target === '_blank';
  }

  function onPlatformClick(event) {
    if (!pixelReady || typeof window.fbq !== 'function') return;
    var anchor = event.target && event.target.closest
      ? event.target.closest('a.platform-btn')
      : null;
    if (!anchor) return;

    var href = anchor.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#') return;

    var params = {
      content_name: contentName(),
      platform: platformSlug(anchor)
    };
    window.fbq('track', 'Lead', params);
    window.fbq('trackCustom', 'PlatformClick', params);

    // New-tab links keep this page open, so the pixel can send after the click.
    if (staysOnPage(event, anchor)) return;

    // Same-tab links would cancel an in-flight hit. Hold navigation until the
    // pixel script can send, then a short beat so the request leaves.
    event.preventDefault();
    var started = Date.now();
    (function leave() {
      var scriptReady = window.fbq && typeof window.fbq.callMethod === 'function';
      if (scriptReady || Date.now() - started > 1500) {
        window.setTimeout(function () {
          window.location.assign(anchor.href);
        }, NAV_DELAY_MS);
        return;
      }
      window.setTimeout(leave, 50);
    })();
  }

  function bindPlatformClicks() {
    if (clicksBound) return;
    clicksBound = true;
    document.addEventListener('click', onPlatformClick, true);
  }

  var consentObserver = null;

  function measuredBarHeight() {
    var banner = document.getElementById('ser-consent');
    if (!banner) return 0;
    return Math.ceil(banner.getBoundingClientRect().height);
  }

  // The bar is fixed, so it does not take space in the page. While it is
  // open, add its height (which already includes the iOS safe area) to the
  // body's existing bottom padding. Content can then scroll clear of it.
  function applyPageOffset() {
    var height = measuredBarHeight();
    if (!height) return;
    document.documentElement.style.setProperty('--ser-consent-h', height + 'px');
    document.documentElement.classList.add('ser-consent-open');
    if (!document.body.hasAttribute('data-ser-consent-pad')) {
      var basePx = parseFloat(window.getComputedStyle(document.body).paddingBottom);
      if (isNaN(basePx)) basePx = 0;
      document.body.setAttribute('data-ser-consent-pad', String(basePx));
    }
    var basePad = parseFloat(document.body.getAttribute('data-ser-consent-pad')) || 0;
    document.body.style.paddingBottom = (basePad + height) + 'px';
  }

  function clearPageOffset() {
    document.documentElement.classList.remove('ser-consent-open');
    document.documentElement.style.removeProperty('--ser-consent-h');
    if (document.body.hasAttribute('data-ser-consent-pad')) {
      document.body.style.paddingBottom = '';
      document.body.removeAttribute('data-ser-consent-pad');
    }
    if (consentObserver) {
      consentObserver.disconnect();
      consentObserver = null;
    }
    window.removeEventListener('resize', applyPageOffset);
  }

  function hideBanner() {
    var banner = document.getElementById('ser-consent');
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    clearPageOffset();
  }

  function notifyConsent(value) {
    try {
      window.dispatchEvent(new CustomEvent('ser-meta-consent', { detail: value }));
    } catch (err) {}
  }

  function choose(value) {
    writeConsent(value);
    hideBanner();
    if (value === 'accepted') loadPixel();
    notifyConsent(value);
  }

  function showBanner() {
    if (document.getElementById('ser-consent')) return;

    var style = document.createElement('style');
    style.id = 'ser-consent-style';
    style.textContent = [
      'html.ser-consent-open{scroll-padding-bottom:var(--ser-consent-h,48px);}',
      '#ser-consent{',
      'position:fixed;z-index:5000;left:0;right:0;bottom:0;',
      'display:flex;align-items:center;justify-content:center;flex-wrap:wrap;',
      'gap:8px 14px;box-sizing:border-box;margin:0;',
      'padding:8px 16px calc(8px + env(safe-area-inset-bottom,0px));',
      'color:#fff;font-family:\'DM Sans\',system-ui,sans-serif;',
      'background:rgba(8,10,14,0.96);',
      'border-top:1px solid rgba(255,255,255,0.16);',
      '}',
      '#ser-consent p{margin:0;font-size:13px;line-height:1.35;font-weight:400;',
      'color:rgba(255,255,255,0.92);text-align:center;}',
      '#ser-consent .ser-consent-actions{display:flex;align-items:stretch;gap:8px;flex:0 0 auto;}',
      '#ser-consent button{',
      'flex:1 1 0;appearance:none;-webkit-appearance:none;cursor:pointer;',
      'font-family:inherit;font-size:12px;font-weight:600;letter-spacing:0.02em;line-height:1;',
      'color:#fff;background:transparent;',
      'border:1px solid rgba(255,255,255,0.45);border-radius:999px;',
      'min-width:104px;width:104px;min-height:32px;padding:7px 12px;box-sizing:border-box;',
      '}',
      '#ser-consent button:hover{background:rgba(255,255,255,0.08);border-color:rgba(255,255,255,0.72);}',
      '#ser-consent button:focus-visible{outline:2px solid #fff;outline-offset:2px;}',
      '#ser-consent button:active{transform:scale(0.98);}',
      'html.ser-consent-open .chat-fab,',
      'html.ser-consent-open .player-reopen-btn,',
      'html.ser-consent-open .sticky-player{',
      'bottom:calc(12px + var(--ser-consent-h,44px));}',
      'html.ser-consent-open .chat-window{',
      'bottom:calc(76px + var(--ser-consent-h,44px));}',
      '@media (max-width:720px){',
      '#ser-consent{gap:6px 8px;padding:6px 12px calc(6px + env(safe-area-inset-bottom,0px));}',
      '#ser-consent p{flex:1 1 100%;font-size:12px;}',
      '#ser-consent .ser-consent-actions{justify-content:center;}',
      '#ser-consent button{font-size:12px;min-height:30px;padding:6px 12px;}',
      '}',
      '@media (prefers-reduced-motion:reduce){#ser-consent button:active{transform:none;}}'
    ].join('');
    document.head.appendChild(style);

    var banner = document.createElement('div');
    banner.id = 'ser-consent';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Aviso de cookies');
    banner.innerHTML =
      '<p>Usamos cookies de Meta para medir visitas.</p>' +
      '<div class="ser-consent-actions">' +
      '<button type="button" data-choice="rejected">Rechazar</button>' +
      '<button type="button" data-choice="accepted">Aceptar</button>' +
      '</div>';
    banner.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-choice]');
      if (!button) return;
      choose(button.getAttribute('data-choice'));
    });
    document.body.appendChild(banner);
    applyPageOffset();
    if (window.ResizeObserver) {
      consentObserver = new ResizeObserver(applyPageOffset);
      consentObserver.observe(banner);
    }
    window.addEventListener('resize', applyPageOffset);
  }

  window.serMeta = {
    readConsent: readConsent,
    contentName: contentName
  };

  function boot() {
    var choice = readConsent();
    if (choice === 'accepted') loadPixel();
    else if (choice !== 'rejected') showBanner();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
