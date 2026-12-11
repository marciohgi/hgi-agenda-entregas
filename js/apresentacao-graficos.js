/* Gráficos da apresentação (apresentacao.html) · SVG próprio, nítido em qualquer tela (DPI), sem biblioteca externa.
   Camadas: área, linha suave, candles (OHLC), barras, linha de meta tracejada. Painéis empilhados com eixo X comum, dica ao passar o mouse/dedo e animação de entrada.
   Só desenha: não lê nem grava nada no banco. */
(function (root) {
  var NS = "http://www.w3.org/2000/svg";
  var COR = { laranja: "#E87731", laranjaClaro: "#FF9A52", laranjaPalido: "#FFC08A", laranjaEscuro: "#B34700", branco: "#FFFFFF", cinza: "#8A8A94", cinzaClaro: "#B8B8C2", grade: "rgba(255,255,255,.08)", eixo: "rgba(255,255,255,.14)", texto: "#9A9AA5", vermelho: "#D9534F" };
  var uid = 0;
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v) { return typeof v === "number" && isFinite(v); }
  function rem() { var f = parseFloat(getComputedStyle(document.documentElement).fontSize); return f > 4 ? f : 16; }

  /* ---------- escala ---------- */
  function bonito(x, arred) {
    var e = Math.floor(Math.log(x) / Math.LN10), f = x / Math.pow(10, e), n;
    if (arred) n = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10; else n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    return n * Math.pow(10, e);
  }
  function escala(min, max, ticks, zero) {
    if (!num(min) || !num(max)) { min = 0; max = 1; }
    if (zero) { if (min > 0) min = 0; if (max < 0) max = 0; }
    if (max === min) { var b = Math.abs(max) || 1; max += b * 0.5; min = zero ? Math.min(min, 0) : min - b * 0.5; }
    var passo = bonito((max - min) / Math.max(2, ticks - 1), true);
    var lo = Math.floor(min / passo) * passo, hi = Math.ceil(max / passo) * passo;
    var t = []; for (var v = lo, i = 0; v <= hi + passo / 2 && i < 20; v += passo, i++) t.push(Math.round(v / passo) * passo);
    return { min: lo, max: hi, ticks: t, passo: passo };
  }
  /* curva suave monótona (não ultrapassa os pontos) */
  function curva(p) {
    var n = p.length; if (!n) return "";
    var d = "M" + p[0].x.toFixed(2) + " " + p[0].y.toFixed(2);
    if (n === 1) return d;
    if (n === 2) return d + "L" + p[1].x.toFixed(2) + " " + p[1].y.toFixed(2);
    var dx = [], m = [], t = [], i;
    for (i = 0; i < n - 1; i++) { dx[i] = p[i + 1].x - p[i].x; m[i] = dx[i] ? (p[i + 1].y - p[i].y) / dx[i] : 0; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] <= 0) t[i] = 0;
      else { var w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1]; t[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]); }
    }
    for (i = 0; i < n - 1; i++) {
      var h = dx[i] / 3;
      d += "C" + (p[i].x + h).toFixed(2) + " " + (p[i].y + t[i] * h).toFixed(2) + " " + (p[i + 1].x - h).toFixed(2) + " " + (p[i + 1].y - t[i + 1] * h).toFixed(2) + " " + p[i + 1].x.toFixed(2) + " " + p[i + 1].y.toFixed(2);
    }
    return d;
  }
  function reta(p) { return p.map(function (q, i) { return (i ? "L" : "M") + q.x.toFixed(2) + " " + q.y.toFixed(2); }).join(""); }
  /* separa a série em trechos contínuos (null = buraco) */
  function trechos(vals, X, Y) {
    var out = [], cur = [];
    vals.forEach(function (v, i) { if (num(v)) cur.push({ x: X(i), y: Y(v), i: i, v: v }); else { if (cur.length) out.push(cur); cur = []; } });
    if (cur.length) out.push(cur);
    return out;
  }

  function limites(layers, eixo2) {
    layers = layers.filter(function (L) { return !!L.eixo2 === !!eixo2; });
    var mn = Infinity, mx = -Infinity;
    function pega(v) { if (num(v)) { if (v < mn) mn = v; if (v > mx) mx = v; } }
    layers.forEach(function (L) {
      if (L.t === "area" || L.t === "line") (L.vals || []).forEach(pega);
      else if (L.t === "candle") { (L.h || []).forEach(pega); (L.l || []).forEach(pega); (L.o || []).forEach(pega); (L.c || []).forEach(pega); }
      else if (L.t === "bars") {
        var n = ((L.series[0] || {}).vals || []).length;
        if (L.stack) { for (var i = 0; i < n; i++) { var s = 0; L.series.forEach(function (S) { if (num(S.vals[i])) s += S.vals[i]; }); pega(s); } pega(0); }
        else { L.series.forEach(function (S) { (S.vals || []).forEach(pega); }); pega(0); }
      } else if (L.t === "hline") pega(L.v);
    });
    return { min: mn, max: mx };
  }

  /* ---------- gráfico principal ---------- */
  function render(el, cfg) {
    if (!el) return;
    var W = el.clientWidth, H = el.clientHeight;
    el.classList.add("g-host");
    if (!(W > 40 && H > 40)) { el.innerHTML = ""; return; }
    var fs = rem(), mini = !!cfg.mini, cats = cfg.cats || [], n = cats.length;
    var fonte = fs * (mini ? 0.7 : 0.8), id = "g" + (++uid);
    var painel = cfg.panels || [];
    var semDados = !n || painel.every(function (p) { return !(p.layers || []).some(function (L) { return layerTemDados(L); }); });
    if (semDados) {
      el.innerHTML = '<div class="g-vazio"><span>' + esc(cfg.vazio || "Sem movimento no período") + "</span></div>";
      return;
    }
    // altura de cada painel
    var topo = mini ? fs * 0.3 : fs * 0.7, baixo = mini ? fs * 0.3 : fs * 2.1, gap = fs * 0.55;
    var total = painel.reduce(function (s, p) { return s + (p.h || 1); }, 0);
    var extraTit = painel.reduce(function (t, p) { return t + (p.titulo && !mini ? fs * 0.5 : 0); }, 0);
    var util = H - topo - baixo - gap * (painel.length - 1) - extraTit;
    var y0 = topo, geo = [];
    painel.forEach(function (p) {
      var h = util * (p.h || 1) / total;
      var lim = limites(p.layers || [], false), esc_ = escala(p.min != null ? p.min : lim.min, p.max != null ? p.max : lim.max, p.ticks || (h > fs * 9 ? 5 : 3), p.zero !== false && !p.livre);
      if (p.livre) {
        var pad = (lim.max - lim.min) * 0.12 || Math.abs(lim.max) * 0.05 || 1;
        esc_ = escala(lim.min >= 0 ? Math.max(0, lim.min - pad) : lim.min - pad, lim.max + pad, p.ticks || 5, false);
      }
      var g0 = { p: p, y: y0, h: h, e: esc_ };
      if ((p.layers || []).some(function (L) { return L.eixo2; })) {
        var l2 = limites(p.layers || [], true), k = esc_.ticks.length, mx2 = Math.max(l2.max, 0);
        g0.e2 = { min: 0, max: bonito(mx2 / Math.max(1, k - 1), false) * Math.max(1, k - 1), ticks: [] };
        for (var q = 0; q < k; q++) g0.e2.ticks.push(g0.e2.max / Math.max(1, k - 1) * q);
      }
      geo.push(g0); y0 += h + gap + (p.titulo && !mini ? fs * 0.5 : 0);
    });
    // margem esquerda conforme o rótulo mais largo
    var maxLab = 0;
    if (!mini) geo.forEach(function (g) { g.e.ticks.forEach(function (t) { var s = (g.p.fmt || String)(t); if (s.length > maxLab) maxLab = s.length; }); });
    var maxLab2 = 0;
    if (!mini) geo.forEach(function (g) { if (g.e2) g.e2.ticks.forEach(function (t) { var s2 = (g.p.fmt2 || g.p.fmt || String)(t); if (s2.length > maxLab2) maxLab2 = s2.length; }); });
    var esq = mini ? fs * 0.3 : Math.max(fs * 2.4, maxLab * fonte * 0.58 + fs * 0.9), dir = mini ? fs * 0.3 : (maxLab2 ? maxLab2 * fonte * 0.58 + fs * 1.2 : fs * 1.0);
    var pw = W - esq - dir, passo = pw / n;
    function X(i) { return esq + (i + 0.5) * passo; }
    var s = '<svg xmlns="' + NS + '" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" class="g-svg' + (cfg.anim ? " g-anim" : "") + '" role="img" aria-label="' + esc(cfg.titulo || "Gráfico") + '">';
    s += "<defs>";
    function grad(nome, cor, a0, a1) { return '<linearGradient id="' + id + nome + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + cor + '" stop-opacity="' + a0 + '"/><stop offset="1" stop-color="' + cor + '" stop-opacity="' + a1 + '"/></linearGradient>'; }
    s += grad("la", COR.laranja, 0.55, 0.02) + grad("br", COR.branco, 0.22, 0.01) + grad("up", COR.laranjaClaro, 1, 0.78) + grad("dn", "#4A4A54", 1, 0.8) + grad("b1", COR.laranjaClaro, 1, 0.75) + grad("b2", "#E8E8EE", 0.95, 0.55);
    s += "</defs>";
    // fundo dos dias futuros e do dia atual
    if (!mini) {
      var yTop = geo[0].y, yBot = geo[geo.length - 1].y + geo[geo.length - 1].h;
      cats.forEach(function (c, i) {
        if (c.futuro) s += '<rect x="' + (X(i) - passo / 2).toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + passo.toFixed(1) + '" height="' + (yBot - yTop).toFixed(1) + '" fill="rgba(255,255,255,.022)"/>';
        if (c.hoje) s += '<rect x="' + (X(i) - passo / 2).toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + passo.toFixed(1) + '" height="' + (yBot - yTop).toFixed(1) + '" fill="rgba(232,119,49,.09)"/>';
      });
    }
    // grade e eixo Y
    geo.forEach(function (g) {
      g.Y = function (v) { return g.y + g.h - (v - g.e.min) / (g.e.max - g.e.min || 1) * g.h; };
      if (g.e2) g.Y2 = function (v) { return g.y + g.h - (v - g.e2.min) / (g.e2.max - g.e2.min || 1) * g.h; };
      if (mini) return;
      if (g.e2) g.e2.ticks.forEach(function (t) { s += '<text x="' + (W - dir + fs * 0.5) + '" y="' + (g.Y2(t) + fonte * 0.35).toFixed(1) + '" text-anchor="start" class="g-t g-t2" font-size="' + fonte.toFixed(1) + '">' + esc((g.p.fmt2 || g.p.fmt || String)(t)) + "</text>"; });
      g.e.ticks.forEach(function (t) {
        var yy = g.Y(t);
        s += '<line x1="' + esq + '" x2="' + (W - dir) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="' + (t === 0 ? COR.eixo : COR.grade) + '" stroke-width="1"' + (t === 0 ? "" : ' stroke-dasharray="2 5"') + "/>";
        s += '<text x="' + (esq - fs * 0.5) + '" y="' + (yy + fonte * 0.35).toFixed(1) + '" text-anchor="end" class="g-t" font-size="' + fonte.toFixed(1) + '">' + esc((g.p.fmt || String)(t)) + "</text>";
      });
      if (g.p.titulo) s += '<text x="' + (esq + fs * 0.2) + '" y="' + (g.y + fonte * 0.9).toFixed(1) + '" class="g-t g-pt" font-size="' + (fonte * 0.9).toFixed(1) + '">' + esc(g.p.titulo) + "</text>";
    });
    // eixo X
    if (!mini) {
      var gb = geo[geo.length - 1], yb = gb.y + gb.h;
      var maxW = 0; cats.forEach(function (c) { if ((c.rot || "").length > maxW) maxW = (c.rot || "").length; });
      var cada = Math.max(1, Math.ceil((maxW * fonte * 0.62 + fs * 0.6) / passo));
      cats.forEach(function (c, i) {
        var mostra = i % cada === 0 || c.hoje;
        if (c.hoje) { mostra = true; }
        else if (cada > 1 && cats.some(function (k, j) { return k.hoje && Math.abs(j - i) < cada; })) mostra = false;
        if (!mostra) return;
        s += '<text x="' + X(i).toFixed(1) + '" y="' + (yb + fs * 1.35).toFixed(1) + '" text-anchor="middle" class="g-t' + (c.hoje ? " g-hoje" : "") + (c.futuro ? " g-fut" : "") + '" font-size="' + fonte.toFixed(1) + '">' + esc(c.rot || "") + "</text>";
        if (c.hoje) s += '<text x="' + X(i).toFixed(1) + '" y="' + (yb + fs * 2.25).toFixed(1) + '" text-anchor="middle" class="g-t g-hoje" font-size="' + (fonte * 0.78).toFixed(1) + '">HOJE</text>';
      });
    }
    // camadas
    var refs = []; // para tooltip: por painel/camada
    geo.forEach(function (g, gi) {
      s += '<g clip-path="none">';
      (g.p.layers || []).forEach(function (L, li) {
        var Y = L.eixo2 && g.Y2 ? g.Y2 : g.Y;
        if (L.t === "hline") {
          var yy = Y(L.v);
          s += '<line class="g-meta" x1="' + esq + '" x2="' + (W - dir) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="' + (L.cor || COR.branco) + '" stroke-width="1.6" stroke-dasharray="7 6" opacity=".85"/>';
          if (L.label && !mini) s += '<text x="' + (W - dir - 4) + '" y="' + (yy - fs * 0.35).toFixed(1) + '" text-anchor="end" class="g-t g-ml" fill="' + (L.cor || COR.branco) + '" font-size="' + (fonte * 0.95).toFixed(1) + '">' + esc(L.label) + "</text>";
        } else if (L.t === "area" || L.t === "line") {
          var tr = trechos(L.vals || [], X, Y), cor = L.cor || COR.laranja, suave = L.smooth !== false;
          tr.forEach(function (seg) {
            var d = suave ? curva(seg) : reta(seg);
            if (L.t === "area" && seg.length > 1) {
              var base = Y(Math.max(g.e.min, Math.min(0, g.e.max)));
              s += '<path class="g-area" d="' + d + "L" + seg[seg.length - 1].x.toFixed(1) + " " + base.toFixed(1) + "L" + seg[0].x.toFixed(1) + " " + base.toFixed(1) + 'Z" fill="url(#' + id + (L.cor === COR.branco ? "br" : "la") + ')"/>';
            }
            s += '<path class="g-linha' + (L.dash ? " g-tr" : "") + '"' + (L.dash ? "" : ' pathLength="1"') + ' d="' + d + '" fill="none" stroke="' + cor + '" stroke-width="' + ((L.w || 2.6) * (fs / 16)).toFixed(2) + '" stroke-linecap="round" stroke-linejoin="round"' + (L.dash ? ' stroke-dasharray="' + L.dash + '"' : "") + (L.glow === false ? "" : ' style="filter:drop-shadow(0 0 ' + (fs * 0.4).toFixed(1) + "px " + cor + '88)"') + "/>";
          });
          if (L.dots && !mini) (L.vals || []).forEach(function (v, i) { if (num(v)) s += '<circle class="g-ponto" cx="' + X(i).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="' + (fs * 0.2).toFixed(1) + '" fill="#0B0B0D" stroke="' + cor + '" stroke-width="' + (fs * 0.1).toFixed(1) + '"/>'; });
          // ponto final pulsante
          var last = -1; (L.vals || []).forEach(function (v, i) { if (num(v)) last = i; });
          if (last >= 0 && L.fim !== false) s += '<circle class="g-fim" cx="' + X(last).toFixed(1) + '" cy="' + Y(L.vals[last]).toFixed(1) + '" r="' + (fs * (mini ? 0.22 : 0.3)).toFixed(1) + '" fill="' + cor + '"/><circle class="g-fim-anel" cx="' + X(last).toFixed(1) + '" cy="' + Y(L.vals[last]).toFixed(1) + '" r="' + (fs * 0.3).toFixed(1) + '" fill="none" stroke="' + cor + '" stroke-width="1.5"/>';
        } else if (L.t === "bars") {
          var ns = L.series.length, grupo = Math.min(passo * 0.74, fs * 3.2), bw = L.stack ? grupo : Math.max(2, grupo / ns - 2);
          L.series.forEach(function (S, si) {
            (S.vals || []).forEach(function (v, i) {
              if (!num(v) || v === 0) return;
              var cx = X(i), x0 = L.stack ? cx - bw / 2 : cx - grupo / 2 + si * (bw + 2) + 1;
              var base0 = Y(0), acima = 0;
              if (L.stack) for (var k = 0; k < si; k++) { var pv = L.series[k].vals[i]; if (num(pv)) acima += pv; }
              var yTopo = Y(acima + v), yBase = Y(acima), hh = Math.abs(yBase - yTopo), yy = Math.min(yBase, yTopo);
              if (!L.stack) { yTopo = Y(v); yBase = base0; hh = Math.abs(yBase - yTopo); yy = Math.min(yBase, yTopo); }
              if (hh < 1) hh = 1;
              s += '<rect class="g-barra" x="' + x0.toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="' + Math.min(bw / 2.2, fs * 0.28).toFixed(1) + '" fill="' + (S.grad ? "url(#" + id + S.grad + ")" : (S.cor || COR.laranja)) + '" style="transform-origin:' + (x0 + bw / 2).toFixed(1) + "px " + (v >= 0 ? yy + hh : yy).toFixed(1) + 'px;animation-delay:' + (i * 18) + 'ms"' + (S.op ? ' opacity="' + S.op + '"' : "") + "/>";
            });
          });
        } else if (L.t === "candle") {
          var cw = Math.max(3, Math.min(passo * 0.58, fs * 2.2));
          for (var i = 0; i < n; i++) {
            if (!num(L.o[i]) || !num(L.c[i])) continue;
            var o = L.o[i], c = L.c[i], h = num(L.h[i]) ? L.h[i] : Math.max(o, c), l = num(L.l[i]) ? L.l[i] : Math.min(o, c), up = c >= o;
            var cx2 = X(i), yo = Y(o), yc = Y(c), yh = Y(h), yl = Y(l), top = Math.min(yo, yc), hh2 = Math.max(Math.abs(yo - yc), 2);
            var corV = up ? (L.up || COR.laranjaClaro) : (L.down || COR.cinza);
            var parc = L.parcial && L.parcial.indexOf(i) >= 0;
            s += '<g class="g-candle' + (parc ? " g-parcial" : "") + '" style="animation-delay:' + (i * 20) + 'ms;transform-origin:' + cx2.toFixed(1) + "px " + yc.toFixed(1) + 'px"' + (parc ? ' opacity=".6"' : "") + ">";
            s += '<line x1="' + cx2.toFixed(1) + '" x2="' + cx2.toFixed(1) + '" y1="' + yh.toFixed(1) + '" y2="' + yl.toFixed(1) + '" stroke="' + corV + '" stroke-width="' + Math.max(1.4, fs * 0.1).toFixed(1) + '" stroke-linecap="round"/>';
            s += '<rect x="' + (cx2 - cw / 2).toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + cw.toFixed(1) + '" height="' + hh2.toFixed(1) + '" rx="' + Math.min(cw * 0.18, fs * 0.25).toFixed(1) + '" fill="' + (up ? "url(#" + id + "up)" : "url(#" + id + "dn)") + '" stroke="' + corV + '" stroke-width="1.4"' + (parc ? ' stroke-dasharray="4 3"' : "") + (up ? ' style="filter:drop-shadow(0 0 ' + (fs * 0.35).toFixed(1) + 'px rgba(232,119,49,.45))"' : "") + "/>";
            s += "</g>";
          }
        }
      });
      s += "</g>";
    });
    // cursor e área de interação
    s += '<line class="g-cursor" y1="' + geo[0].y.toFixed(1) + '" y2="' + (geo[geo.length - 1].y + geo[geo.length - 1].h).toFixed(1) + '" x1="0" x2="0" stroke="rgba(255,255,255,.35)" stroke-width="1" stroke-dasharray="3 4" style="display:none"/>';
    s += '<rect class="g-hit" x="' + esq + '" y="0" width="' + pw + '" height="' + H + '" fill="transparent"/>';
    s += "</svg>";
    el.innerHTML = s + '<div class="g-dica" role="status" hidden></div>';
    if (cfg.mini) return;
    var svg = el.querySelector("svg"), hit = el.querySelector(".g-hit"), cur = el.querySelector(".g-cursor"), dica = el.querySelector(".g-dica");
    function achar(ev) {
      var r = svg.getBoundingClientRect(), px = (ev.touches && ev.touches[0] ? ev.touches[0].clientX : ev.clientX) - r.left;
      var i = Math.floor((px - esq) / passo); return Math.max(0, Math.min(n - 1, i));
    }
    function mostrar(ev) {
      var i = achar(ev), c = cats[i]; if (!c) return;
      var cx = X(i), linhas = [];
      geo.forEach(function (g) {
        (g.p.layers || []).forEach(function (L) {
          var f = L.fmt || g.p.fmt || String;
          if (L.t === "hline" || L.sem) return;
          if (L.t === "area" || L.t === "line") { if (num(L.vals[i])) linhas.push({ cor: L.cor || COR.laranja, nome: L.nome, val: f(L.vals[i]) }); }
          else if (L.t === "bars") L.series.forEach(function (S) { if (num(S.vals[i])) linhas.push({ cor: S.cor || COR.laranja, nome: S.nome, val: (S.fmt || f)(S.vals[i]) }); });
          else if (L.t === "candle" && num(L.c[i])) {
            var o = L.o[i], cc = L.c[i], var_ = cc - o, pc = o ? var_ / Math.abs(o) * 100 : null;
            linhas.push({ cor: cc >= o ? COR.laranjaClaro : COR.cinza, nome: (L.nome || "Candle") + (L.parcial && L.parcial.indexOf(i) >= 0 ? " (dia em andamento)" : ""), val: "" });
            linhas.push({ nome: L.rotO || "Abertura", val: f(o), sub: 1 }); linhas.push({ nome: "Máxima", val: f(L.h[i]), sub: 1 }); linhas.push({ nome: "Mínima", val: f(L.l[i]), sub: 1 }); linhas.push({ nome: L.rotC || "Fechamento", val: f(cc), sub: 1 });
            if (pc != null && isFinite(pc) && o !== cc) linhas.push({ nome: "Variação", val: (var_ > 0 ? "+" : "−") + Math.abs(pc).toFixed(1).replace(".", ",") + "%", sub: 1, cor: var_ > 0 ? COR.laranjaPalido : COR.cinzaClaro });
          }
        });
      });
      (cfg.extraDica ? cfg.extraDica(i) || [] : []).forEach(function (x) { linhas.push(x); });
      var h = '<b>' + esc(c.rotLongo || c.rot || "") + (c.futuro ? ' <i>previsto</i>' : "") + "</b>";
      linhas.forEach(function (l) { h += '<div class="g-dl' + (l.sub ? " sub" : "") + '">' + (l.cor && !l.sub ? '<span class="g-dot" style="background:' + l.cor + '"></span>' : "") + "<span>" + esc(l.nome) + "</span><em" + (l.cor && l.sub ? ' style="color:' + l.cor + '"' : "") + ">" + esc(l.val) + "</em></div>"; });
      dica.innerHTML = h; dica.hidden = false;
      cur.setAttribute("x1", cx); cur.setAttribute("x2", cx); cur.style.display = "";
      var dw = dica.offsetWidth, dh = dica.offsetHeight, px = cx + fs * 0.9;
      if (px + dw > W - 4) px = cx - dw - fs * 0.9;
      dica.style.left = Math.max(4, px) + "px"; dica.style.top = Math.max(4, Math.min(H - dh - 4, geo[0].y + fs * 0.4)) + "px";
      el.setAttribute("data-i", i);
    }
    var toque = 0;
    function ocultar() { dica.hidden = true; cur.style.display = "none"; el.removeAttribute("data-i"); }
    hit.addEventListener("mousemove", mostrar); hit.addEventListener("mouseleave", function () { if (Date.now() - toque > 2500) ocultar(); });
    hit.addEventListener("touchstart", function (ev) { toque = Date.now(); mostrar(ev); }, { passive: true }); hit.addEventListener("touchmove", mostrar, { passive: true });
    hit.addEventListener("touchend", function () { toque = Date.now(); setTimeout(ocultar, 1800); });
    el._g = { mostrarEm: function (i) { var r = svg.getBoundingClientRect(); mostrar({ clientX: r.left + X(i) }); } };
  }
  function layerTemDados(L) {
    if (L.t === "hline") return false;
    if (L.t === "area" || L.t === "line") return (L.vals || []).some(num) && (L.t !== "line" || !L.soMeta);
    if (L.t === "bars") return L.series.some(function (S) { return (S.vals || []).some(function (v) { return num(v) && v !== 0; }); });
    if (L.t === "candle") return (L.c || []).some(num);
    return false;
  }

  /* anel de progresso */
  function anel(el, o) {
    if (!el) return;
    var p = num(o.pct) ? Math.max(0, Math.min(100, o.pct)) : 0, r = 42, c = 2 * Math.PI * r, id = "a" + (++uid);
    el.innerHTML = '<svg viewBox="0 0 100 100" class="g-anel' + (o.anim ? " g-anim" : "") + '" role="img" aria-label="' + esc(o.rot || "Progresso") + '"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + COR.laranjaPalido + '"/><stop offset="1" stop-color="' + COR.laranja + '"/></linearGradient></defs>' +
      '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="9"/>' +
      '<circle class="g-anel-arco" cx="50" cy="50" r="' + r + '" fill="none" stroke="url(#' + id + ')" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + (c * p / 100).toFixed(2) + " " + c.toFixed(2) + '" transform="rotate(-90 50 50)" style="filter:drop-shadow(0 0 4px rgba(232,119,49,.6))"/></svg>' +
      '<div class="g-anel-c"><b>' + esc(o.centro != null ? o.centro : Math.round(p) + "%") + "</b>" + (o.sub ? "<small>" + esc(o.sub) + "</small>" : "") + "</div>";
  }
  root.HGIGraf = { render: render, anel: anel, COR: COR, esc: esc };
})(typeof window !== "undefined" ? window : this);
