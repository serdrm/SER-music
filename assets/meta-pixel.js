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

  function hideBanner() {
    var banner = document.getElementById('ser-consent');
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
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
    style.textContent = [
      '#ser-consent{',
      'position:fixed;z-index:5000;left:50%;transform:translateX(-50%);',
      'bottom:calc(14px + env(safe-area-inset-bottom,0px));',
      'width:min(420px,calc(100% - 24px));',
      'display:flex;flex-direction:column;gap:12px;',
      'padding:14px 14px 12px;border-radius:16px;color:#fff;',
      "font-family:'DM Sans',sans-serif;",
      'background-color:rgba(9,11,16,0.78);',
      'background-image:linear-gradient(180deg,rgba(255,255,255,0.42) 0%,rgba(255,255,255,0.1) 38%,rgba(255,255,255,0.02) 100%);',
      'border:1px solid rgba(255,255,255,0.34);border-top-color:rgba(255,255,255,0.78);',
      'box-shadow:inset 0 1px 0 rgba(255,255,255,0.65),inset 0 -1px 0 rgba(255,255,255,0.08),0 8px 22px rgba(0,0,0,0.35);',
      '-webkit-backdrop-filter:blur(18px) saturate(1.65);backdrop-filter:blur(18px) saturate(1.65);',
      '}',
      '#ser-consent p{margin:0;font-size:13px;line-height:1.45;font-weight:500;color:#fff;',
      'text-shadow:0 1px 1px rgba(0,0,0,0.78);}',
      '#ser-consent .ser-consent-actions{display:flex;gap:8px;}',
      '#ser-consent button{',
      'flex:1;appearance:none;cursor:pointer;font:inherit;font-size:13px;font-weight:600;',
      'letter-spacing:0.02em;color:#fff;padding:10px 12px;border-radius:12px;',
      'background-color:rgba(9,11,16,0.58);',
      'background-image:linear-gradient(180deg,rgba(255,255,255,0.28) 0%,rgba(255,255,255,0.06) 42%,rgba(255,255,255,0.02) 100%);',
      'border:1px solid rgba(255,255,255,0.34);border-top-color:rgba(255,255,255,0.72);',
      'box-shadow:inset 0 1px 0 rgba(255,255,255,0.45),0 6px 16px rgba(0,0,0,0.28);',
      '}',
      '#ser-consent button:hover{border-color:rgba(255,255,255,0.6);}',
      '#ser-consent button:focus-visible{outline:2px solid #fff;outline-offset:2px;}',
      '#ser-consent button:active{transform:scale(0.98);}',
      'body:has(.chat-fab) #ser-consent,body:has(.sticky-player) #ser-consent{',
      'bottom:calc(128px + env(safe-area-inset-bottom,0px));}',
      '@media (prefers-reduced-motion:reduce){#ser-consent button:active{transform:none;}}',
      '@supports not ((-webkit-backdrop-filter:blur(1px)) or (backdrop-filter:blur(1px))){',
      '#ser-consent{background-color:rgba(16,18,24,0.96);}}'
    ].join('');
    document.head.appendChild(style);

    var banner = document.createElement('div');
    banner.id = 'ser-consent';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', 'Cookies');
    banner.innerHTML =
      '<p>Usamos una cookie de Meta para medir las visitas y optimizar los anuncios. No se carga nada hasta que aceptes.</p>' +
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
