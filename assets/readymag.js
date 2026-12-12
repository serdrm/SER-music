/* Tipo vivo, objetos que se arrastran y revelado de CICLOS al hacer scroll. */
(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function partir(el) {
    if (!el || el.dataset.vivo === '1') return;
    var texto = el.textContent;
    el.dataset.vivo = '1';
    el.textContent = '';
    Array.from(texto).forEach(function (ch) {
      var s = document.createElement('span');
      s.className = 'rm-letter';
      s.textContent = ch === ' ' ? '\u00a0' : ch;
      el.appendChild(s);
    });
  }

  partir(document.getElementById('rm-ser'));
  partir(document.getElementById('rm-ciclos'));

  var titulo = document.querySelector('.release-title');
  if (titulo && !document.getElementById('rm-ser')) {
    partir(titulo);
    titulo.classList.add('rm-live');
  }

  if (!document.getElementById('rm-ser') && !document.querySelector('.rm-marca-pill')) {
    var pill = document.createElement('a');
    pill.className = 'rm-marca-pill';
    pill.href = '/muro';
    pill.textContent = 'deja tu marca';
    document.body.appendChild(pill);
  }

  document.querySelectorAll('.rm-marca, .rm-marca-pill').forEach(function (a) {
    a.addEventListener('click', function () {
      if (window.va) window.va('event', { name: 'muro_entrada', data: { from: document.getElementById('rm-ser') ? 'home' : 'ficha' } });
    });
  });

  document.querySelectorAll('.rm-obj').forEach(function (el) {
    var ox = 0, oy = 0, sx = 0, sy = 0;
    var hero = document.querySelector('.rm-hero') || document.body;
    function colocar(x, y) {
      var caja = hero.getBoundingClientRect();
      var nx = Math.max(8, Math.min(hero.clientWidth - el.offsetWidth - 8, x - caja.left));
      var ny = Math.max(8, Math.min(hero.clientHeight - el.offsetHeight - 8, y - caja.top));
      el.style.position = 'absolute';
      el.style.left = nx + 'px';
      el.style.top = ny + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.margin = '0';
    }
    el.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var r = el.getBoundingClientRect();
      sx = e.clientX;
      sy = e.clientY;
      ox = r.left;
      oy = r.top;
      el.classList.add('dragging');
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', function (e) {
      if (!el.classList.contains('dragging')) return;
      colocar(ox + (e.clientX - sx), oy + (e.clientY - sy));
    });
    function soltar() { el.classList.remove('dragging'); }
    el.addEventListener('pointerup', soltar);
    el.addEventListener('pointercancel', soltar);
    el.addEventListener('keydown', function (e) {
      var paso = e.shiftKey ? 32 : 12;
      var mapa = { ArrowLeft: [-paso, 0], ArrowRight: [paso, 0], ArrowUp: [0, -paso], ArrowDown: [0, paso] };
      var d = mapa[e.key];
      if (!d) return;
      e.preventDefault();
      var r = el.getBoundingClientRect();
      colocar(r.left + d[0], r.top + d[1]);
    });
  });

  var canciones = document.querySelectorAll('.rm-song');
  if (canciones.length && !reduce && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        en.target.classList.toggle('visto', en.isIntersecting);
      });
    }, { threshold: 0.2 });
    canciones.forEach(function (nodo) { io.observe(nodo); });
  } else {
    canciones.forEach(function (nodo) { nodo.classList.add('visto'); });
  }
})();
