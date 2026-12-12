/**
 * Opt-in Spotify player for release pages. Include the stylesheet and:
 *
 *   <div class="spotify-embed" data-spotify-track="TRACK_ID" data-release="slug">
 *     <div class="spotify-embed-box" aria-hidden="true">Spotify</div>
 *   </div>
 *
 * Keep the Spotify link as a normal .platform-btn whose .platform-name
 * text is "Spotify", so Meta Lead / PlatformClick stay unchanged.
 *
 * The compact iframe (80px, or data-spotify-height) is created after the
 * page load event, when the slot is near the viewport. A tap is Vercel
 * Analytics "spotify_embed_interact" and, only after Meta consent, the
 * custom pixel event SpotifyEmbedClick. Not a Lead.
 */
(function () {
  if (window.__serSpotifyEmbed) return;
  window.__serSpotifyEmbed = true;

  var TRACK_RE = /^[A-Za-z0-9]{10,40}$/;
  var EMBED_HEIGHT = '80';

  function trackIdFrom(value) {
    var raw = (value || '').trim();
    var fromUrl = raw.match(/track\/([A-Za-z0-9]+)/);
    var id = fromUrl ? fromUrl[1] : raw;
    return TRACK_RE.test(id) ? id : '';
  }

  function readConsent() {
    if (window.serMeta && typeof window.serMeta.readConsent === 'function') {
      return window.serMeta.readConsent();
    }
    try {
      var stored = localStorage.getItem('ser_meta_consent');
      if (stored === 'accepted' || stored === 'rejected') return stored;
    } catch (err) {}
    var match = document.cookie.match(/(?:^|; )ser_meta_consent=(accepted|rejected)(?:;|$)/);
    return match ? match[1] : '';
  }

  function contentName() {
    if (window.serMeta && typeof window.serMeta.contentName === 'function') {
      return window.serMeta.contentName() || '';
    }
    var heading = document.querySelector('.release-title');
    return heading ? heading.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function releaseSlug(el) {
    var explicit = (el.getAttribute('data-release') || '').trim();
    if (explicit) return explicit;
    var path = (location.pathname || '')
      .replace(/\/index\.html$/, '')
      .replace(/\/+$/, '');
    var parts = path.split('/').filter(Boolean);
    return parts.length ? parts[parts.length - 1] : '';
  }

  function whenIdle(fn) {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(function () { fn(); }, { timeout: 1200 });
    } else {
      window.setTimeout(fn, 200);
    }
  }

  function afterPageLoad(fn) {
    if (document.readyState === 'complete') whenIdle(fn);
    else window.addEventListener('load', function () { whenIdle(fn); }, { once: true });
  }

  function watchInteraction(iframe, release) {
    var vaSent = false;
    var pixelSent = false;
    var pixelTries = 0;
    var interacted = false;

    function sendPixel() {
      if (pixelSent || !interacted) return;
      if (readConsent() !== 'accepted') return;
      if (typeof window.fbq !== 'function') {
        if (pixelTries < 20) {
          pixelTries += 1;
          window.setTimeout(sendPixel, 250);
        }
        return;
      }
      pixelSent = true;
      window.fbq('trackCustom', 'SpotifyEmbedClick', {
        content_name: contentName(),
        platform: 'spotify'
      });
    }

    function interact() {
      interacted = true;
      if (!vaSent) {
        vaSent = true;
        if (typeof window.va === 'function') {
          window.va('event', {
            name: 'spotify_embed_interact',
            data: {
              release: release,
              platform: 'spotify'
            }
          });
        }
      }
      sendPixel();
    }

    iframe.addEventListener('focus', interact);
    iframe.addEventListener('pointerdown', interact);
    window.addEventListener('blur', function () {
      window.setTimeout(function () {
        if (document.activeElement === iframe) interact();
      }, 0);
    });
    window.addEventListener('ser-meta-consent', function (event) {
      if (!event || event.detail !== 'accepted') return;
      sendPixel();
    });
  }

  function mount(el, id) {
    if (el.getAttribute('data-spotify-ready') === '1') return;
    el.setAttribute('data-spotify-ready', '1');

    var iframe = document.createElement('iframe');
    var height = el.getAttribute('data-spotify-height') || EMBED_HEIGHT;
    if (!/^\d{2,3}$/.test(height)) height = EMBED_HEIGHT;

    iframe.className = 'spotify-embed-frame';
    iframe.title = 'Spotify Embed: ' + (contentName() || 'SER');
    iframe.width = '100%';
    iframe.height = height;
    iframe.style.height = height + 'px';
    iframe.loading = 'lazy';
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('allowfullscreen', '');
    iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
    watchInteraction(iframe, releaseSlug(el));

    var box = el.querySelector('.spotify-embed-box');
    if (box) el.replaceChild(iframe, box);
    else el.appendChild(iframe);
    iframe.src = 'https://open.spotify.com/embed/track/' + id + '?utm_source=oembed&theme=0';
  }

  function arm(el) {
    var id = trackIdFrom(el.getAttribute('data-spotify-track'));
    if (!id) return;
    var started = false;
    function start() {
      if (started) return;
      started = true;
      afterPageLoad(function () { mount(el, id); });
    }

    if (!('IntersectionObserver' in window)) {
      start();
      return;
    }

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        start();
      });
    }, { rootMargin: '160px 0px' });
    observer.observe(el);
  }

  function start() {
    var nodes = document.querySelectorAll('[data-spotify-track]');
    Array.prototype.forEach.call(nodes, arm);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
