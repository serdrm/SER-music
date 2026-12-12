/* Paleta y pintado compartidos por /muro y el panel. Coordenadas 0–1. */
(function (global) {
  var COLORES = ['#F5E8C8', '#111111', '#00B4D8', '#F59E0B', '#EC4899'];
  var GROSORES = [
    { id: 'fino', w: 0.006, label: 'Fino' },
    { id: 'medio', w: 0.014, label: 'Medio' },
    { id: 'grueso', w: 0.028, label: 'Grueso' },
  ];

  function preparar(canvas) {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    var w = Math.max(1, rect.width);
    var h = Math.max(1, rect.height);
    var bw = Math.round(w * dpr);
    var bh = Math.round(h * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    return { w: w, h: h, dpr: dpr };
  }

  function dibujar(canvas, trazos) {
    var ctx = canvas.getContext('2d');
    var m = preparar(canvas);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var min = Math.min(m.w, m.h);
    (trazos || []).forEach(function (tr) {
      if (!tr || !tr.p || tr.p.length < 2) return;
      ctx.beginPath();
      ctx.strokeStyle = tr.c;
      ctx.lineWidth = Math.max(1, tr.w * min * m.dpr);
      for (var i = 0; i < tr.p.length; i++) {
        var x = tr.p[i][0] * m.w * m.dpr;
        var y = tr.p[i][1] * m.h * m.dpr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
  }

  function punto(canvas, ev) {
    var r = canvas.getBoundingClientRect();
    var src = ev.touches && ev.touches[0] ? ev.touches[0] : ev;
    var x = (src.clientX - r.left) / r.width;
    var y = (src.clientY - r.top) / r.height;
    return [
      Math.min(1, Math.max(0, x)),
      Math.min(1, Math.max(0, y)),
    ];
  }

  global.MuroDibujo = { COLORES: COLORES, GROSORES: GROSORES, dibujar: dibujar, punto: punto };
})(window);
