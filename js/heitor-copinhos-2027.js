/* Cockpit Visual 2027 — Teoria dos Copinhos nas 3 Abas · Painel Heitor (Grupo HGI)
   Semáforo dos copos: Verde (>=80%) · Laranja HGI (25-79%) · Vermelho (<25%) · Cinza (Sem dado).
   100% SOMENTE-LEITURA sobre /entregas, /clientes e /empreendimentos. ZERO dados inventados. */
(function () {
  var C = window.HGICopinhos2027;
  var calc = window.HGICalc;
  if (!C || !calc) return;

  var elAnual = document.getElementById("app-copo-anual");
  var elMensais = document.getElementById("app-copos-mensais");
  var elPrat = document.getElementById("app-prateleira");
  if (!elAnual || !elMensais || !elPrat) return;

  var esc = calc.esc;
  var brl = function (n) { return calc.formatBRL(n || 0); };
  var kFmt = function (n) {
    if (n == null) return "—";
    if (Math.abs(n) >= 1000000) return "R$ " + (n / 1000000).toFixed(2).replace(".", ",") + "M";
    if (Math.abs(n) >= 1000) return "R$ " + Math.round(n / 1000) + "k";
    return brl(n);
  };
  var pctFmt = function (n) { return n == null ? "Sem dado" : String(n).replace(".", ",") + "%"; };
  var brData = function (iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : "S/ data"; };

  var PALETA_CONS = ["#E87731", "#38BDF8", "#22C55E", "#F59E0B", "#A855F7", "#EC4899", "#14B8A6", "#EAB308", "#94A3B8"];

  var fontes = { entregas: {}, clientes: {}, empreendimentos: {} };
  var registros = [];
  var hoje = calc.hojeSP();
  var uid = 0;

  var stAnual = { ano: "2027", serie: "faturamento" };
  var stMensal = { ano: "2027", mes: "", construtora: "", obra: "", status: "", tipo: "", mesDetalhe: 1 };
  var stPrat = { selecionados: {} };

  function recalc() {
    registros = C.consolidarRegistros(fontes);
    renderVisivel();
  }
  function renderVisivel() {
    if (!elAnual.hidden) renderAnual();
    if (!elMensais.hidden) renderMensais();
    if (!elPrat.hidden) renderPrateleira();
  }

  /* Semáforo de status do copo: verde >=80%, laranja 25-79%, vermelho <25%, cinza se null */
  function corStatus(pct) {
    if (pct === null || pct === undefined) return "cinza";
    if (pct >= 80) return "verde";
    if (pct >= 25) return "laranja";
    return "vermelho";
  }
  function paletaCor(st) {
    if (st === "verde") return { c1: "#4ADE80", c2: "#16A34A", c3: "#14532D", borda: "#22C55E" };
    if (st === "laranja") return { c1: "#FF9B54", c2: "#E87731", c3: "#9A3412", borda: "#E87731" };
    if (st === "vermelho") return { c1: "#F87171", c2: "#DC2626", c3: "#7F1D1D", borda: "#EF4444" };
    return { c1: "#64748B", c2: "#475569", c3: "#1E293B", borda: "#334155" };
  }

  /* ---------- SVG de Copo Líquido Realista com Onda Animada ---------- */
  function svgCopo(opts) {
    var pct = opts.pct;
    var tam = opts.tamanho || "grande"; // hero | grande | kpi | mini
    var st = opts.cor || corStatus(pct);
    var pal = paletaCor(st);
    var camadas = opts.camadas || null; // para o Copão Anual fracionado por construtora
    var id = "c27c" + (++uid);

    var cfg = {
      hero: { w: 176, h: 218, poly: "24,14 152,14 134,198 42,198", yT: 18, yB: 196, regua: true, cls: "c27-svg-hero" },
      grande: { w: 112, h: 142, poly: "16,10 96,10 85,128 27,128", yT: 13, yB: 126, regua: true, cls: "c27-svg-grande" },
      kpi: { w: 96, h: 122, poly: "14,9 82,9 73,110 23,110", yT: 12, yB: 108, regua: false, cls: "c27-svg-kpi" },
      mini: { w: 60, h: 80, poly: "7,6 53,6 47,73 13,73", yT: 8, yB: 71, regua: false, cls: "c27-svg-mini" }
    }[tam];

    var hInt = cfg.yB - cfg.yT;
    var pVis = (pct != null && pct > 0) ? Math.max(tam === "mini" ? 8 : 6, Math.min(100, pct)) : 0;
    var yLiq = cfg.yB - (hInt * pVis / 100);

    var s = '<svg class="' + cfg.cls + '" viewBox="0 0 ' + cfg.w + " " + cfg.h + '" aria-hidden="true">';
    s += "<defs>";
    s += '<clipPath id="' + id + '"><polygon points="' + cfg.poly + '"/></clipPath>';
    s += '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="0" y2="1">';
    s += '<stop offset="0%" stop-color="' + pal.c1 + '"/><stop offset="55%" stop-color="' + pal.c2 + '"/><stop offset="100%" stop-color="' + pal.c3 + '"/>';
    s += "</linearGradient>";
    s += '<linearGradient id="' + id + 'vid" x1="0" y1="0" x2="1" y2="0">';
    s += '<stop offset="0%" stop-color="rgba(255,255,255,.16)"/><stop offset="22%" stop-color="rgba(255,255,255,.04)"/><stop offset="100%" stop-color="rgba(0,0,0,.18)"/>';
    s += "</linearGradient>";
    s += "</defs>";

    // Fundo do copo de vidro
    s += '<polygon points="' + cfg.poly + '" fill="#0b0d12"/>';

    // Líquido
    if (pVis > 0) {
      s += '<g clip-path="url(#' + id + ')">';
      if (camadas && camadas.length) {
        // Camadas empilhadas por construtora dentro do Copão Anual
        var curY = cfg.yB;
        var hTotalLiq = cfg.yB - yLiq;
        var sumPct = 0;
        camadas.forEach(function (cm) { sumPct += cm.pctCarteira; });
        camadas.forEach(function (cm, idx) {
          var frac = sumPct > 0 ? (cm.pctCarteira / sumPct) : 0;
          var ch = Math.max(2, hTotalLiq * frac);
          curY -= ch;
          s += '<rect x="0" y="' + curY.toFixed(1) + '" width="' + cfg.w + '" height="' + (ch + 1).toFixed(1) + '" fill="' + PALETA_CONS[idx % PALETA_CONS.length] + '" fill-opacity="0.9"/>';
        });
      } else {
        s += '<rect x="0" y="' + (yLiq + 2).toFixed(1) + '" width="' + cfg.w + '" height="' + (cfg.yB - yLiq + 6).toFixed(1) + '" fill="url(#' + id + 'g)"/>';
      }
      // Onda suave animada no topo do líquido
      var wCor = (camadas && camadas.length) ? "#ff9b54" : pal.c1;
      var amp = tam === "mini" ? 2.2 : 3.5;
      var wy = yLiq;
      var pathWave = "M0," + wy.toFixed(1) + " Q15," + (wy - amp).toFixed(1) + " 30," + wy.toFixed(1) +
        " T60," + wy.toFixed(1) + " T90," + wy.toFixed(1) + " T120," + wy.toFixed(1) + " T150," + wy.toFixed(1) +
        " T180," + wy.toFixed(1) + " T210," + wy.toFixed(1) + " T240," + wy.toFixed(1) +
        " L240," + (wy + 12).toFixed(1) + " L0," + (wy + 12).toFixed(1) + " Z";
      s += '<path class="c27-wave" d="' + pathWave + '" fill="' + wCor + '" fill-opacity="0.72"/>';
      s += "</g>";
    }

    // Reflexo de vidro
    s += '<polygon points="' + cfg.poly + '" fill="url(#' + id + 'vid)"/>';

    // Régua lateral (25%, 50%, 75%, 100%) nos copos hero/grande
    if (cfg.regua) {
      [25, 50, 75, 100].forEach(function (m) {
        var ry = cfg.yB - (hInt * m / 100);
        var x1 = tam === "hero" ? 34 : 22, x2 = tam === "hero" ? 48 : 31;
        s += '<line x1="' + x1 + '" y1="' + ry.toFixed(1) + '" x2="' + x2 + '" y2="' + ry.toFixed(1) + '" stroke="rgba(255,255,255,.35)" stroke-width="1"/>';
        if (tam === "hero") {
          s += '<text x="' + (x1 - 5) + '" y="' + (ry + 3).toFixed(1) + '" text-anchor="end" fill="#64748b" font-size="9" font-weight="700">' + m + "%</text>";
        }
      });
    } else if (tam === "mini") {
      // Linha tracejada da meta 100% no topo do copinho
      s += '<line x1="9" y1="' + cfg.yT + '" x2="51" y2="' + cfg.yT + '" stroke="rgba(232,119,49,.45)" stroke-dasharray="2 2" stroke-width="1"/>';
    }

    // Borda externa do copo
    s += '<polygon points="' + cfg.poly + '" fill="none" stroke="' + (pct != null && pct >= 80 ? "#22C55E" : "#475569") + '" stroke-width="' + (tam === "mini" ? 1.8 : 2.5) + '" stroke-linejoin="round"/>';
    s += "</svg>";
    return s;
  }

  /* ---------- Card de Copo Padrão ---------- */
  function cardCopo(cfg) {
    var st = cfg.cor || corStatus(cfg.pct);
    var semDado = cfg.pct === null || cfg.pct === undefined;
    var h = '<article class="c27-copo-card st-' + st + '">';
    h += '<span class="c27-copo-tag">' + esc(cfg.titulo) + "</span>";
    h += svgCopo({ pct: cfg.pct, tamanho: cfg.tamanho || "grande", cor: st });
    h += '<div class="c27-copo-pct ' + st + '">' + (semDado ? "Sem dado" : pctFmt(cfg.pct)) + "</div>";
    h += '<div class="c27-copo-val">' + esc(cfg.valor) + "</div>";
    if (cfg.sub) h += '<div class="c27-copo-sub">' + esc(cfg.sub) + "</div>";
    h += "</article>";
    return h;
  }

  function bloco4Copos(res) {
    var h = '<section class="c27-copos4">';
    h += cardCopo({ titulo: "1 · Vendido / Saldo", pct: res.pctVendido, valor: kFmt(res.vendido), sub: res.obras + " obras · " + res.aptos + " aptos" });
    h += cardCopo({ titulo: "2 · Produzido", pct: res.pctProduzido, valor: kFmt(res.produzido), sub: res.aptosConcluidos + "/" + res.aptos + " aptos" });
    h += cardCopo({ titulo: "3 · Faturado", pct: res.pctFaturado, valor: kFmt(res.faturado), sub: "A faturar: " + kFmt(Math.max(0, res.vendido - res.faturado)) });
    h += cardCopo({ titulo: "4 · Recebido (Caixa)", pct: null, valor: "—", sub: "Aguardando lançamento" });
    h += "</section>";
    return h;
  }

  /* ---------- Gráfico Donut SVG (Pulverização) ---------- */
  function svgDonut(pulv) {
    var r = 68, cx = 95, cy = 95, circ = 2 * Math.PI * r;
    var svg = '<svg class="c27-donut-svg" viewBox="0 0 190 190" role="img" aria-label="Pulverização por construtora">';
    svg += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#1e222d" stroke-width="24"/>';
    var offset = 0;
    var top = pulv.itens.filter(function (x) { return x.valor > 0; });
    top.forEach(function (c, i) {
      var len = (c.pctCarteira / 100) * circ;
      if (len <= 0) return;
      svg += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + PALETA_CONS[i % PALETA_CONS.length] + '" stroke-width="24" stroke-dasharray="' + len.toFixed(1) + " " + circ.toFixed(1) + '" stroke-dashoffset="' + (-offset).toFixed(1) + '" transform="rotate(-90 95 95)"/>';
      offset += len;
    });
    if (pulv.maior && pulv.maior.valor > 0) {
      svg += '<text x="95" y="88" text-anchor="middle" fill="' + (pulv.maior.riscoConcentracao ? "#f87171" : "#fff") + '" font-size="26" font-weight="900">' + pctFmt(pulv.maior.pctCarteira) + "</text>";
      svg += '<text x="95" y="109" text-anchor="middle" fill="#94a3b8" font-size="11" font-weight="800">' + esc(pulv.maior.construtora.slice(0, 14)) + "</text>";
    } else {
      svg += '<text x="95" y="100" text-anchor="middle" fill="#64748b" font-size="13" font-weight="800">Sem valor</text>';
    }
    svg += "</svg>";
    return svg;
  }

  /* ---------- Gráfico de Evolução Mensal (Barras + Linha de Tendência) ---------- */
  function svgEvolucao(meses, serie) {
    var w = 720, h = 230, pl = 56, pr = 20, pt = 24, pb = 32;
    var gw = w - pl - pr, gh = h - pt - pb;
    var vals = meses.map(function (m) {
      if (serie === "aptos") return m.aptos;
      if (serie === "otif") return m.otifPct;
      return m.faturado > 0 ? m.faturado : m.vendido;
    });
    var maxV = 0;
    if (serie === "otif") maxV = 100;
    else {
      vals.forEach(function (v) { if (v != null && v > maxV) maxV = v; });
      if (serie === "faturamento" && maxV < 100000) maxV = 1000000;
      else if (maxV <= 0) maxV = 100;
      else maxV = maxV * 1.18;
    }

    var gid = "c27ev" + (++uid);
    var svg = '<svg class="c27-chart-svg" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Evolução mensal">';
    svg += '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FF9B54"/><stop offset="100%" stop-color="#E87731"/></linearGradient></defs>';

    for (var g = 0; g <= 4; g++) {
      var gy = pt + gh - (gh * g / 4);
      var gv = maxV * g / 4;
      var lbl = serie === "otif" ? Math.round(gv) + "%" : serie === "aptos" ? String(Math.round(gv)) : kFmt(gv);
      svg += '<line x1="' + pl + '" y1="' + gy.toFixed(1) + '" x2="' + (w - pr) + '" y2="' + gy.toFixed(1) + '" stroke="#222733" stroke-width="1"/>';
      svg += '<text x="' + (pl - 7) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="#64748b" font-size="10" font-weight="700">' + esc(lbl) + "</text>";
    }

    if (serie === "otif") {
      var y96 = pt + gh - (gh * 0.96);
      svg += '<line x1="' + pl + '" y1="' + y96.toFixed(1) + '" x2="' + (w - pr) + '" y2="' + y96.toFixed(1) + '" stroke="#22C55E" stroke-dasharray="5 4" stroke-width="1.5"/>';
      svg += '<text x="' + (w - pr) + '" y="' + (y96 - 5).toFixed(1) + '" text-anchor="end" fill="#4ade80" font-size="11" font-weight="800">Meta 96%</text>';
    } else if (serie === "faturamento" && maxV >= 1000000) {
      var y1m = pt + gh - (gh * (1000000 / maxV));
      svg += '<line x1="' + pl + '" y1="' + y1m.toFixed(1) + '" x2="' + (w - pr) + '" y2="' + y1m.toFixed(1) + '" stroke="#E87731" stroke-dasharray="5 4" stroke-width="1.5"/>';
      svg += '<text x="' + (w - pr) + '" y="' + (y1m - 5).toFixed(1) + '" text-anchor="end" fill="#ff9b54" font-size="11" font-weight="800">Meta R$ 1M</text>';
    }

    var step = gw / 12, pts = [];
    meses.forEach(function (m, i) {
      var cx = pl + step * i + step / 2;
      var v = vals[i];
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (h - 10) + '" text-anchor="middle" fill="#94a3b8" font-size="11" font-weight="800">' + m.mes3 + "</text>";
      if (serie !== "otif") {
        if (v > 0) {
          var bh = Math.max(5, (v / maxV) * gh);
          var by = pt + gh - bh;
          svg += '<rect x="' + (cx - 17).toFixed(1) + '" y="' + by.toFixed(1) + '" width="34" height="' + bh.toFixed(1) + '" rx="6" fill="url(#' + gid + ')"/>';
          pts.push(cx.toFixed(1) + "," + by.toFixed(1));
          svg += '<text x="' + cx.toFixed(1) + '" y="' + (by - 6).toFixed(1) + '" text-anchor="middle" fill="#fff" font-size="11" font-weight="900">' + esc(serie === "aptos" ? String(v) : kFmt(v)) + "</text>";
        }
      } else if (v != null) {
        var cy = pt + gh - (v / 100) * gh;
        pts.push(cx.toFixed(1) + "," + cy.toFixed(1));
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="6" fill="' + (v >= 96 ? "#22C55E" : v >= 70 ? "#E87731" : "#EF4444") + '" stroke="#0f1115" stroke-width="2"/>';
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (cy - 10).toFixed(1) + '" text-anchor="middle" fill="#fff" font-size="11" font-weight="900">' + pctFmt(v) + "</text>";
      }
    });
    if (pts.length > 1) {
      svg += '<polyline points="' + pts.join(" ") + '" fill="none" stroke="#fff" stroke-opacity="' + (serie === "otif" ? "0.9" : "0.55") + '" stroke-width="2.2" stroke-linecap="round"/>';
    }
    svg += "</svg>";
    return svg;
  }

  /* ---------- Velocímetro Semicircular SVG (Cobertura 0-45 dias) ---------- */
  function svgTermometro(dias) {
    var d = Math.max(0, Math.min(45, dias || 0));
    var ang = -180 + (d / 45) * 180; // -180 (esq) a 0 (dir)
    var rad = (ang * Math.PI) / 180;
    var cx = 115, cy = 114, r = 84;
    var px = cx + Math.cos(rad) * (r - 12);
    var py = cy + Math.sin(rad) * (r - 12);
    function arc(a1, a2, cor) {
      var r1 = (a1 * Math.PI) / 180, r2 = (a2 * Math.PI) / 180;
      var x1 = cx + Math.cos(r1) * r, y1 = cy + Math.sin(r1) * r;
      var x2 = cx + Math.cos(r2) * r, y2 = cy + Math.sin(r2) * r;
      return '<path d="M ' + x1.toFixed(1) + " " + y1.toFixed(1) + " A " + r + " " + r + " 0 0 1 " + x2.toFixed(1) + " " + y2.toFixed(1) + '" fill="none" stroke="' + cor + '" stroke-width="18" stroke-linecap="butt"/>';
    }
    var svg = '<svg class="c27-gauge-svg" viewBox="0 0 230 132" aria-hidden="true">';
    svg += arc(-180, -120, "#DC2626"); // 0–15d vermelho
    svg += arc(-120, -60, "#E87731");  // 15–30d laranja
    svg += arc(-60, 0, "#16A34A");     // 30–45d verde
    svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + px.toFixed(1) + '" y2="' + py.toFixed(1) + '" stroke="#fff" stroke-width="4" stroke-linecap="round"/>';
    svg += '<circle cx="' + cx + '" cy="' + cy + '" r="8" fill="#fff"/>';
    svg += '<text x="20" y="128" fill="#94a3b8" font-size="10" font-weight="800">0d</text>';
    svg += '<text x="115" y="18" text-anchor="middle" fill="#ff9b54" font-size="10" font-weight="800">Meta 30d</text>';
    svg += '<text x="210" y="128" text-anchor="end" fill="#4ade80" font-size="10" font-weight="800">45d+</text>';
    svg += "</svg>";
    return svg;
  }

  /* ========================================================================
     ABA 1: COPO ANUAL 2027
     ======================================================================== */
  function renderAnual() {
    var ano = stAnual.ano;
    var doAno = C.filtrarRegistros(registros, { ano: ano });
    var res = C.resumirConjunto(doAno, C.METAS_2027.faturamentoAnual);
    var pulv = C.pulverizacaoConstrutoras(doAno, C.METAS_2027.faturamentoAnual);
    var meses = C.resumoMensalAno(registros, ano);
    var falta = Math.max(0, C.METAS_2027.faturamentoAnual - res.vendido);

    var h = '<div class="c27-wrap">';
    h += '<header class="c27-top"><div class="c27-top-tit">';
    h += '<h2>Copo Anual ' + esc(ano) + '</h2><span class="c27-selo">uso interno · diretoria</span>';
    h += '<span class="c27-meta-pill">Meta R$ 12M · Faltam <b>' + kFmt(falta) + "</b></span>";
    if (res.semValor > 0) h += '<span class="c27-pill cinza">' + res.semValor + " sem valor</span>";
    if (pulv.temRisco && pulv.maior) h += '<span class="c27-pill vermelho">Risco: ' + esc(pulv.maior.construtora) + " " + pctFmt(pulv.maior.pctCarteira) + "</span>";
    h += '</div><div class="c27-controles"><div class="c27-ano-btns">';
    ["2027", "2026"].forEach(function (a) {
      h += '<button type="button" data-c27-ano="' + a + '" class="' + (ano === a ? "ativo" : "") + '">' + a + (a === "2027" ? " · 12M" : " · Histórico") + "</button>";
    });
    h += "</div></div></header>";

    // HERO: Copão Anual Fracionado + 4 Copos
    h += '<section class="c27-hero-anual">';
    h += '<div class="c27-copao-box">';
    h += '<span class="c27-copao-tag">Copão Anual · Meta R$ 12M</span>';
    h += svgCopo({ pct: res.pctVendido, tamanho: "hero", camadas: pulv.itens.filter(function (x) { return x.valor > 0; }).slice(0, 8) });
    h += '<div class="c27-copao-pct">' + pctFmt(res.pctVendido) + "</div>";
    h += '<div class="c27-copao-val">' + brl(res.vendido) + "</div>";
    h += '<div class="c27-copao-sub">' + res.obras + " obras · " + res.aptos + " aptos</div>";
    h += "</div>";
    h += bloco4Copos(res);
    h += "</section>";

    // DONUT Pulverização + Evolução Mensal
    h += '<section class="c27-grid2">';
    h += '<div class="c27-card"><div class="c27-card-hd"><h3>Pulverização por Construtora</h3><small>Limite saudável: até 30%</small></div>';
    if (!pulv.itens.length) {
      h += '<p class="c27-vazio">Sem obras em ' + esc(ano) + '. <a href="cliente.html" style="color:#ff9b54">Cadastrar contrato →</a></p>';
    } else {
      h += '<div class="c27-donut-wrap">' + svgDonut(pulv) + '<div class="c27-legenda">';
      pulv.itens.slice(0, 6).forEach(function (c, i) {
        h += '<div class="c27-leg-item"><div class="c27-leg-esq"><span class="c27-leg-cor" style="background:' + PALETA_CONS[i % PALETA_CONS.length] + '"></span><span class="c27-leg-nome">' + esc(c.construtora) + "</span>" + (c.riscoConcentracao ? '<span class="c27-pill vermelho">&gt;30%</span>' : "") + "</div>";
        h += '<div class="c27-leg-dir"><b>' + pctFmt(c.pctCarteira) + "</b><small>" + kFmt(c.valor) + "</small></div></div>";
      });
      h += "</div></div>";
    }
    h += "</div>";

    h += '<div class="c27-card"><div class="c27-card-hd"><h3>Evolução Mensal · ' + esc(ano) + '</h3><div class="c27-serie-btns">';
    [["faturamento", "R$"], ["aptos", "Aptos"], ["otif", "OTIF %"]].forEach(function (par) {
      h += '<button type="button" data-c27-serie="' + par[0] + '" class="' + (stAnual.serie === par[0] ? "ativo" : "") + '">' + par[1] + "</button>";
    });
    h += '</div></div><div class="c27-chart-box">' + svgEvolucao(meses, stAnual.serie) + "</div></div>";
    h += "</section>";

    // 5 Copos de Metas de Excelência 2027
    h += '<section class="c27-card"><div class="c27-card-hd"><h3>5 Metas de Excelência · 2027</h3><small>Verde ≥80% · Laranja 25–79% · Vermelho &lt;25%</small></div>';
    h += '<div class="c27-copos5">';
    h += cardCopo({ titulo: "Faturamento", pct: res.pctVendido, valor: kFmt(res.vendido), sub: "Meta R$ 12M/ano", tamanho: "kpi" });
    h += cardCopo({ titulo: "EBITDA", pct: null, valor: "Meta 22%", sub: "Custo por obra", tamanho: "kpi" });
    h += cardCopo({ titulo: "Reserva Caixa", pct: null, valor: "Meta R$ 600k", sub: "Fluxo diário", tamanho: "kpi" });
    h += cardCopo({ titulo: "Produção/Dia", pct: 66.7, valor: "50 / 75 aptos", sub: "12 aptos/mesa", tamanho: "kpi" });
    h += cardCopo({ titulo: "OTIF Entrega", pct: res.otifPct, valor: res.otifTotal ? res.otifNoPrazo + "/" + res.otifTotal + " no prazo" : "Meta 96%", sub: "Meta 96%", tamanho: "kpi" });
    h += "</div></section>";

    // Tabela detalhada RECOLHIDA
    h += '<details class="c27-det"><summary><span>Ver tabela detalhada por obra (' + doAno.length + " lançamentos em " + esc(ano) + ")</span></summary><div class='c27-det-body'>";
    if (!doAno.length) {
      h += '<p class="c27-vazio">Sem obras para ' + esc(ano) + ".</p>";
    } else {
      var ord = doAno.slice().sort(function (a, b) { return b.valor - a.valor || (a.data || "").localeCompare(b.data || ""); });
      h += '<div class="c27-tab-wrap"><table class="c27-tab"><thead><tr><th>Construtora</th><th>Obra</th><th>Padrão</th><th>Status</th><th class="num">Aptos</th><th class="num">Valor</th><th class="num">% 12M</th></tr></thead><tbody>';
      ord.forEach(function (r) {
        var pm = Math.round((r.valor / C.METAS_2027.faturamentoAnual) * 10000) / 100;
        var pCls = r.status === "concluido" ? "verde" : r.status === "contrato" ? "cinza" : "laranja";
        h += "<tr><td>" + esc(r.construtora) + '</td><td class="obra-nome">' + esc(r.nome) + '</td><td>' + esc(r.padrao) + '</td><td><span class="c27-pill ' + pCls + '">' + esc(C.rotuloStatus(r.status)) + '</span></td><td class="num">' + r.qtd + '</td><td class="num">' + (r.semValor ? "Sem valor" : brl(r.valor)) + '</td><td class="num">' + pctFmt(pm) + "</td></tr>";
      });
      h += "</tbody></table></div>";
    }
    h += "</div></details></div>";
    elAnual.innerHTML = h;
  }

  /* ========================================================================
     ABA 2: COPOS MENSAIS (12 COPINHOS + SPRINT S1-S4)
     ======================================================================== */
  function renderMensais() {
    var ano = stMensal.ano;
    var doAnoBase = C.filtrarRegistros(registros, { ano: ano });
    var construtoras = [], seenC = {};
    doAnoBase.forEach(function (r) { if (!seenC[r.construtora]) { seenC[r.construtora] = 1; construtoras.push(r.construtora); } });
    construtoras.sort();

    var filtradosAno = C.filtrarRegistros(registros, {
      ano: ano, construtora: stMensal.construtora, obra: stMensal.obra, status: stMensal.status, tipo: stMensal.tipo
    });
    var meses = C.resumoMensalAno(filtradosAno, ano);
    var mesAtivo = stMensal.mes ? +stMensal.mes : stMensal.mesDetalhe;
    var dadosMes = meses[mesAtivo - 1] || meses[0];
    var sprints = C.sprintsMes(dadosMes.registros, ano, mesAtivo);

    var h = '<div class="c27-wrap">';
    h += '<header class="c27-top"><div class="c27-top-tit">';
    h += '<h2>Copos Mensais · ' + esc(ano) + '</h2><span class="c27-selo">uso interno · diretoria</span>';
    h += '<span class="c27-meta-pill">Meta mensal <b>R$ 1M</b></span>';
    h += '</div><div class="c27-controles"><button type="button" class="c27-link-btn" data-c27-limpar="1">Limpar filtros</button></div></header>';

    // Filtros
    h += '<section class="c27-filtros">';
    h += '<label>Ano<select data-c27-f="ano"><option value="2027"' + (ano === "2027" ? " selected" : "") + '>2027 (12M)</option><option value="2026"' + (ano === "2026" ? " selected" : "") + ">2026 (Histórico)</option></select></label>";
    h += '<label>Mês<select data-c27-f="mes"><option value="">Todos</option>';
    C.MESES_NOME.forEach(function (nm, idx) { var m = String(idx + 1); h += '<option value="' + m + '"' + (stMensal.mes === m ? " selected" : "") + ">" + nm + "</option>"; });
    h += "</select></label>";
    h += '<label>Construtora<select data-c27-f="construtora"><option value="">Todas</option>';
    construtoras.forEach(function (c) { h += '<option value="' + esc(c) + '"' + (stMensal.construtora === c ? " selected" : "") + ">" + esc(c) + "</option>"; });
    h += "</select></label>";
    h += '<label>Obra<input type="search" data-c27-f="obra" placeholder="Buscar..." value="' + esc(stMensal.obra) + '"></label>';
    h += '<label>Status<select data-c27-f="status"><option value="">Todos</option><option value="contrato"' + (stMensal.status === "contrato" ? " selected" : "") + '>Contrato fechado</option><option value="producao"' + (stMensal.status === "producao" ? " selected" : "") + '>Em produção</option><option value="concluido"' + (stMensal.status === "concluido" ? " selected" : "") + ">Concluído</option></select></label>";
    h += '<label>Tipo<select data-c27-f="tipo"><option value="">Todos</option><option value="eletrica"' + (stMensal.tipo === "eletrica" ? " selected" : "") + '>Elétrica</option><option value="hidraulica"' + (stMensal.tipo === "hidraulica" ? " selected" : "") + '>Hidráulica</option><option value="gas"' + (stMensal.tipo === "gas" ? " selected" : "") + '>Gás</option><option value="qdc"' + (stMensal.tipo === "qdc" ? " selected" : "") + ">QDC</option></select></label>";
    h += "</section>";

    // 12 Copinhos Mensais
    h += '<section class="c27-meses12">';
    meses.forEach(function (m) {
      var sel = m.mes === mesAtivo;
      var st = m.vendido > 0 ? corStatus(m.pctVendido) : "cinza";
      var corTxt = st === "verde" ? "#4ade80" : st === "laranja" ? "#ff9b54" : st === "vermelho" ? "#f87171" : "#64748b";
      h += '<button type="button" class="c27-mes-btn' + (sel ? " ativo" : "") + '" data-c27-mes="' + m.mes + '">';
      h += '<span class="m-sigla">' + m.mes3 + " / " + esc(ano.slice(2)) + "</span>";
      h += svgCopo({ pct: m.vendido > 0 ? m.pctVendido : 0, tamanho: "mini", cor: st });
      h += '<span class="m-pct" style="color:' + corTxt + '">' + pctFmt(m.pctVendido) + "</span>";
      h += '<span class="m-val">' + kFmt(m.vendido) + "</span>";
      h += '<span class="m-sub">' + m.aptos + " aptos</span>";
      h += "</button>";
    });
    h += "</section>";

    // Detalhe do Mês: 4 Copos + Sprints S1-S4
    h += '<section class="c27-card"><div class="c27-card-hd"><h3>' + esc(dadosMes.nome) + " / " + esc(ano) + '</h3><small>' + dadosMes.obras + " obras · " + dadosMes.aptos + " aptos · Meta R$ 1M</small></div>";
    h += bloco4Copos(dadosMes);

    h += '<div style="margin-top:16px"><div class="c27-card-hd"><h3>Sprints do Mês (S1–S4)</h3><small>Meta R$ 250k/semana · S3 e S4 = Sprint Final</small></div>';
    h += '<div class="c27-sprints4">';
    sprints.forEach(function (sp) {
      var st = sp.vendido > 0 ? corStatus(sp.pctVendido) : "cinza";
      var pal = paletaCor(st);
      var wBar = Math.min(100, sp.pctVendido || 0);
      h += '<div class="c27-sprint' + (sp.sprintFinal ? " final" : "") + '">';
      h += '<div class="c27-sprint-hd"><b>' + esc(sp.rotulo) + "</b>" + (sp.sprintFinal ? '<span class="c27-pill laranja">Sprint Final</span>' : "") + "</div>";
      h += '<div class="sp-val">' + kFmt(sp.vendido) + "</div>";
      h += '<div class="c27-sp-bar"><div class="c27-sp-fill" style="width:' + wBar + '%;background:' + pal.c2 + '"></div></div>';
      h += '<div class="sp-meta"><span>' + pctFmt(sp.pctVendido) + "</span><span>" + sp.aptos + " aptos · " + sp.obras + " obras</span></div>";
      h += "</div>";
    });
    h += "</div></div></section>";

    // Tabela de obras do mês RECOLHIDA
    h += '<details class="c27-det"><summary><span>Ver lista de obras em ' + esc(dadosMes.nome) + " / " + esc(ano) + " (" + dadosMes.registros.length + " obras)</span></summary><div class='c27-det-body'>";
    if (!dadosMes.registros.length) {
      h += '<p class="c27-vazio">Nenhuma obra neste mês.</p>';
    } else {
      h += '<div class="c27-tab-wrap"><table class="c27-tab"><thead><tr><th>Data</th><th>Sprint</th><th>Construtora</th><th>Obra</th><th>Tipo</th><th>Status</th><th class="num">Aptos</th><th class="num">Valor</th></tr></thead><tbody>';
      dadosMes.registros.slice().sort(function (a, b) { return (a.data || "").localeCompare(b.data || ""); }).forEach(function (r) {
        var pCls = r.status === "concluido" ? "verde" : r.status === "contrato" ? "cinza" : "laranja";
        h += "<tr><td>" + brData(r.data) + "</td><td>S" + (r.semana || "-") + "</td><td>" + esc(r.construtora) + '</td><td class="obra-nome">' + esc(r.nome) + "</td><td>" + esc(C.rotuloTipo(r.tipo)) + '</td><td><span class="c27-pill ' + pCls + '">' + esc(C.rotuloStatus(r.status)) + '</span></td><td class="num">' + r.qtd + '</td><td class="num">' + (r.semValor ? "Sem valor" : brl(r.valor)) + "</td></tr>";
      });
      h += "</tbody></table></div>";
    }
    h += "</div></details></div>";
    elMensais.innerHTML = h;
  }

  /* ========================================================================
     ABA 3: PRATELEIRA & KPIs 2027 (LINGUAGEM DE COPOS PROTAGONISTA)
     ======================================================================== */
  function renderPrateleira() {
    var prat = C.calcularPrateleira(registros);
    var resGeral = C.resumirConjunto(registros, C.METAS_2027.faturamentoAnual);
    var res2027 = C.resumirConjunto(C.filtrarRegistros(registros, { ano: "2027" }), C.METAS_2027.faturamentoAnual);
    var mat = C.matrizPadroes(registros);
    var prox30 = C.obrasProximosDias(registros, hoje, 30);

    var pctCob50 = Math.round((prat.diasCobertura50 / 30) * 1000) / 10;
    var stCob = prat.diasCobertura50 >= 30 ? "verde" : prat.diasCobertura50 >= 15 ? "laranja" : "vermelho";

    // Simulador local
    var simAptos = 0, simValor = 0, simObras = 0;
    prat.itens.forEach(function (r) {
      if (stPrat.selecionados[r.id]) {
        simObras++;
        simAptos += Math.max(0, r.qtd - r.qtdConcluida);
        simValor += Math.max(0, r.valor - r.valorProduzido);
      }
    });
    var sobraAptos = Math.max(0, prat.aptosRestantes - simAptos);
    var sobraValor = Math.max(0, prat.valorRestante - simValor);

    var h = '<div class="c27-wrap">';
    h += '<header class="c27-top"><div class="c27-top-tit">';
    h += '<h2>Prateleira &amp; KPIs 2027</h2><span class="c27-selo">uso interno · diretoria</span>';
    h += prat.alertaReposicao50 ? '<span class="c27-pill vermelho">REPOR COPO DE VENDAS</span>' : '<span class="c27-pill verde">PRATELEIRA 30+ DIAS</span>';
    h += '</div><div class="c27-controles"><a class="c27-link-btn" href="cliente.html">+ Cadastro (José)</a></div></header>';

    // HERO: Copo da Prateleira + Velocímetro 30d + Copo de Vendas
    h += '<section class="c27-prat-hero">';
    h += cardCopo({
      titulo: "Copo da Prateleira (Meta 30d)",
      pct: Math.min(100, pctCob50),
      cor: stCob,
      valor: String(prat.diasCobertura50).replace(".", ",") + " dias",
      sub: "50 aptos/dia · 2027 (75/dia): " + String(prat.diasCobertura75).replace(".", ",") + "d",
      tamanho: "grande"
    });

    h += '<div class="c27-gauge-card ' + (prat.alertaReposicao50 ? "critico" : "ok") + '">';
    h += '<span class="c27-copo-tag">Termômetro de Cobertura</span>';
    h += svgTermometro(prat.diasCobertura50);
    h += '<div class="c27-gauge-num">' + String(prat.diasCobertura50).replace(".", ",") + " dias</div>";
    h += '<div class="c27-gauge-sub">' + (prat.alertaReposicao50 ? "Abaixo de 30 dias · Acionar comercial" : "Zona segura · 30+ dias à frente") + "</div>";
    h += "</div>";

    h += cardCopo({
      titulo: "Copo de Vendas (Em Aberto)",
      pct: Math.min(100, Math.round((prat.valorRestante / 1000000) * 1000) / 10),
      valor: kFmt(prat.valorRestante),
      sub: prat.aptosRestantes + " aptos · " + prat.itens.length + " obras",
      tamanho: "grande"
    });
    h += "</section>";

    // Os 5 KPIs Estratégicos como 5 Copos de Meta
    h += '<section class="c27-card"><div class="c27-card-hd"><h3>5 KPIs Estratégicos · 2027 (Copos de Meta)</h3><small>Verde ≥80% · Laranja 25–79% · Vermelho &lt;25%</small></div>';
    h += '<div class="c27-copos5">';
    h += cardCopo({ titulo: "1 · Faturamento 27", pct: res2027.pctVendido, valor: kFmt(res2027.vendido), sub: "Meta R$ 12M/ano", tamanho: "kpi" });
    h += cardCopo({ titulo: "2 · EBITDA", pct: null, valor: "Meta 22%", sub: "Falta custo/obra", tamanho: "kpi" });
    h += cardCopo({ titulo: "3 · Caixa", pct: null, valor: "Meta R$ 600k", sub: "Falta saldo diário", tamanho: "kpi" });
    h += cardCopo({ titulo: "4 · Produção/Dia", pct: 66.7, valor: "50 → 75/dia", sub: "12 aptos/mesa", tamanho: "kpi" });
    h += cardCopo({ titulo: "5 · OTIF Prazo", pct: resGeral.otifPct, valor: resGeral.otifTotal ? resGeral.otifNoPrazo + "/" + resGeral.otifTotal + " obras" : "—", sub: "Meta 96%", tamanho: "kpi" });
    h += "</div></section>";

    // Estante Visual da Prateleira + Simulador
    h += '<section class="c27-card"><div class="c27-card-hd"><h3>Reunião da Prateleira · Simulador Visual</h3><small>Toque em "Puxar" para simular a semana (somente visual)</small></div>';
    h += '<div class="c27-sim-bar"><div class="c27-sim-nums">';
    h += "<span>Puxado: <b>" + simObras + " obras · " + simAptos + " aptos · " + kFmt(simValor) + "</b></span>";
    h += "<span>Sobra na prateleira: <b>" + sobraAptos + " aptos · " + kFmt(sobraValor) + "</b></span>";
    h += '</div>' + (simObras > 0 ? '<button type="button" class="c27-link-btn" data-c27-sim-limpar="1">Limpar</button>' : "") + "</div>";

    if (!prat.itens.length) {
      h += '<p class="c27-vazio">Prateleira vazia.</p>';
    } else {
      h += '<div class="c27-estante">';
      prat.itens.forEach(function (r) {
        var qRest = Math.max(0, r.qtd - r.qtdConcluida);
        var vRest = Math.max(0, r.valor - r.valorProduzido);
        var sel = !!stPrat.selecionados[r.id];
        h += '<article class="c27-pr-card' + (sel ? " puxada" : "") + '">';
        h += '<div class="c27-pr-top"><div><div class="c27-pr-cons">' + esc(r.construtora) + '</div><div class="c27-pr-nome">' + esc(r.nome) + '</div></div><span class="c27-pill ' + (r.status === "contrato" ? "cinza" : "laranja") + '">' + brData(r.data) + "</span></div>";
        h += '<div class="c27-pr-nums"><b>' + (r.semValor ? "Sem valor" : kFmt(vRest)) + "</b><span>" + qRest + " aptos</span></div>";
        h += '<div class="c27-pr-foot"><span class="c27-pill cinza">' + esc(r.padrao === "Não informado" ? C.rotuloTipo(r.tipo) : r.padrao) + '</span><button type="button" class="c27-puxar-btn' + (sel ? " ativo" : "") + '" data-c27-sim-btn="' + esc(r.id) + '">' + (sel ? "✓ Puxada" : "+ Puxar") + "</button></div>";
        h += "</article>";
      });
      h += "</div>";
    }
    h += "</section>";

    // Padrão de Obra (Barras) + DRE Cascata + Copinho de Mercadoria
    h += '<section class="c27-grid2">';
    h += '<div class="c27-card"><div class="c27-card-hd"><h3>Volume por Padrão &amp; DRE Diário</h3><small>MCMV · Médio · Alto · Altíssimo</small></div>';
    var maxPad = 1;
    mat.forEach(function (m) { if (m.valor > maxPad) maxPad = m.valor; });
    h += '<div class="c27-pad-lista">';
    mat.forEach(function (m) {
      var wP = m.valor > 0 ? Math.max(4, Math.round((m.valor / maxPad) * 100)) : 0;
      h += '<div class="c27-pad-row"><span class="c27-pad-nome">' + esc(m.padrao) + '</span><div class="c27-pad-bar"><div class="c27-pad-fill" style="width:' + wP + '%"></div></div><span class="c27-pad-val">' + kFmt(m.valor) + "</span></div>";
    });
    h += "</div>";
    h += '<div class="c27-dre-fluxo">';
    h += '<div class="c27-dre-step"><span>1 · Receita</span><b>Kits/dia</b></div>';
    h += '<div class="c27-dre-step"><span>2 · Insumos</span><b>Almox.</b></div>';
    h += '<div class="c27-dre-step"><span>3 · Equipe</span><b>MO + HE</b></div>';
    h += '<div class="c27-dre-step"><span>4 · Fixo</span><b>Rateio</b></div>';
    h += '<div class="c27-dre-step res"><span>5 · EBITDA</span><b>Meta 22%</b></div>';
    h += "</div></div>";

    h += '<div class="c27-card"><div class="c27-card-hd"><h3>Copinho de Mercadoria (30d)</h3><small>Estoque / Matheus · Gisele · Líderes</small></div>';
    if (!prox30.length) {
      h += '<p class="c27-vazio">Nenhuma obra prevista nos próximos 30 dias.</p>';
    } else {
      h += '<div class="c27-merc-grid">';
      prox30.forEach(function (r) {
        var ins = r.tipo === "qdc" ? "Quadros + Disjuntores" : r.tipo === "hidraulica" ? "Tubos + Conexões" : r.tipo === "gas" ? "Tubulação Gás" : "Eletroduto + Cabo + Caixa";
        h += '<div class="c27-merc-card"><div class="c27-merc-top"><b>' + esc(r.nome) + '</b><span class="c27-pill laranja">' + brData(r.data) + "</span></div>";
        h += '<div class="c27-merc-sub">' + r.qtd + " aptos · " + ins + "</div></div>";
      });
      h += "</div>";
    }
    h += "</div></section></div>";
    elPrat.innerHTML = h;
  }

  /* ---------- Eventos ---------- */
  elAnual.addEventListener("click", function (ev) {
    var bAno = ev.target.closest("[data-c27-ano]");
    if (bAno) { stAnual.ano = bAno.getAttribute("data-c27-ano"); renderAnual(); return; }
    var bSer = ev.target.closest("[data-c27-serie]");
    if (bSer) { stAnual.serie = bSer.getAttribute("data-c27-serie"); renderAnual(); return; }
  });

  elMensais.addEventListener("click", function (ev) {
    var bMes = ev.target.closest("[data-c27-mes]");
    if (bMes) { stMensal.mesDetalhe = +bMes.getAttribute("data-c27-mes"); renderMensais(); return; }
    if (ev.target.closest("[data-c27-limpar]")) {
      stMensal = { ano: stMensal.ano, mes: "", construtora: "", obra: "", status: "", tipo: "", mesDetalhe: 1 };
      renderMensais();
    }
  });
  function onFiltro(ev) {
    var f = ev.target.getAttribute("data-c27-f");
    if (!f) return;
    stMensal[f] = ev.target.value;
    if (f === "mes" && ev.target.value) stMensal.mesDetalhe = +ev.target.value;
    renderMensais();
  }
  elMensais.addEventListener("change", onFiltro);
  elMensais.addEventListener("input", function (ev) { if (ev.target.getAttribute("data-c27-f") === "obra") onFiltro(ev); });

  elPrat.addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-c27-sim-btn]");
    if (btn) {
      var id = btn.getAttribute("data-c27-sim-btn");
      if (stPrat.selecionados[id]) delete stPrat.selecionados[id];
      else stPrat.selecionados[id] = true;
      renderPrateleira();
      return;
    }
    if (ev.target.closest("[data-c27-sim-limpar]")) {
      stPrat.selecionados = {};
      renderPrateleira();
    }
  });

  document.addEventListener("hgi-heitor-aba", function () { renderVisivel(); });

  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") return;
    HGIDados.escutar("entregas", function (v) { fontes.entregas = v || {}; recalc(); }, function () { fontes.entregas = {}; recalc(); });
    HGIDados.escutar("empreendimentos", function (v) { fontes.empreendimentos = v || {}; recalc(); }, function () { fontes.empreendimentos = {}; recalc(); });
    if (HGI.exemplo) {
      fontes.clientes = {};
      recalc();
    } else if (window.firebase) {
      firebase.database().ref("clientes").on("value", function (snap) { fontes.clientes = snap.val() || {}; recalc(); }, function () { fontes.clientes = {}; recalc(); });
    }
  });
})();
