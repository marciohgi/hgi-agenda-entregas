/* Velocímetros da produção da semana. Só LÊ /entregas (obras e planejado).
   Equivalentes vêm do localStorage hgi-checklist-dia-v2 deste aparelho — não inventa número.
   Toque no copo abre o checklist da obra.
   Copos: mesmo SVG/CSS do Heitor (classes hz-*); 100% = aptos planejados (não R$ 200 mil). */
(function () {
  var calc = window.HGICalc, C = window.HGIChecklistCalc, listar = window.HGIChecklistObrasPainel || window.HGIChecklistObras;
  var CH = "hgi-checklist-dia-v2";
  var K3G = "hgi-velocimetros-modo-3g";
  var KTV = "hgi-velocimetros-modo-tv";
  var app = document.getElementById("app");
  var uid = 0, listaAtual = [], infoAtual = "", timer = 0, timerTV = 0, hideTvCmd = 0, lastSig = "", entregasAtual = null;
  var MIN_SVG = 88;
  /* Produção lançada pelos líderes no celular (lider.html), ao vivo de /producaoLideres/eventos (semana atual). */
  var LC = window.HGILiderCalc, lideresAtual = {}, lideresSig = "";

  function esc(t) { return String(t === null || t === undefined ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function qsObra(id) {
    var q = [];
    if (window.HGI && HGI.exemplo) q.push("exemplo=1");
    q.push("obra=" + encodeURIComponent(id));
    return "checklist.html?" + q.join("&");
  }
  function faixa(hoje) {
    var dias = calc.diasDaSemana(calc.segundaDe(hoje));
    return calc.formatDataBR(dias[0]).slice(0, 5) + " a " + calc.formatDataBR(dias[6]);
  }
  function lerEventos() {
    try {
      var v = JSON.parse(localStorage.getItem(CH));
      if (v && v.dia === C.diaLocal(Date.now()) && Array.isArray(v.eventos)) return v.eventos;
    } catch (e) {}
    return [];
  }
  function saldoPorObra(eventos) {
    var res = C.calcular(eventos || []), mapa = {};
    res.obras.forEach(function (o) { mapa[o.obraKey] = o; });
    return mapa;
  }
  function statusTxt(o) {
    var s = String(o.status || o.statusCodigo || "").trim();
    if (!s) return "na agenda";
    return s;
  }
  function montarLinhas(lista, hoje) {
    var ev = lerEventos(), saldos = saldoPorObra(ev);
    return (lista || []).map(function (o) {
      var s = saldos["a:" + o.id] || { eq: 0, concluidos: 0, parciais: 0, aptos: 0 };
      var lid = lideresAtual[o.id] || { aptos: 0, halls: 0, porEquipe: {} };
      var plan = o.qtd > 0 ? o.qtd : 0;
      /* checklist deste aparelho + toques dos líderes (fontes separadas, somadas uma vez cada) */
      var eq = (s.eq || 0) + (lid.aptos || 0);
      var concluida = !!o.concluidaAgenda || (plan > 0 && eq + 1e-9 >= plan);
      var eqMostra = concluida && plan ? plan : eq;
      var pct = concluida && plan ? 100 : C.pct(eq, plan);
      var tom;
      if (concluida) tom = "verde";
      else if (o.atrasada) tom = "vermelho";
      else if (pct !== null && pct >= 85) tom = "verde";
      else tom = "laranja";
      var emProducao = !concluida && (o.grupo === "Hoje e atrasadas" || o.hoje || !!(o.dataPrevista && o.dataPrevista <= hoje) || !!(o.data && o.data <= hoje));
      return {
        lidAptos: lid.aptos || 0, lidHalls: lid.halls || 0, lidEquipes: Object.keys(lid.porEquipe || {}),
        id: o.id, nome: o.nome, plan: plan, eq: eqMostra, concluidos: concluida && plan ? plan : (s.concluidos || 0), parciais: s.parciais || 0,
        pct: pct, tom: tom, atrasada: !!o.atrasada && !concluida, concluida: concluida,
        emProducao: emProducao, planejada: !concluida && !emProducao,
        dataPrevista: o.dataPrevista || o.data || "", status: statusTxt(o), grupo: o.grupo
      };
    });
  }
  function totz(linhas) {
    var t = { obras: linhas.length, plan: 0, eq: 0, eqCap: 0, concluidas: 0, producao: 0, planejadas: 0, atrasadas: [], pct: null };
    linhas.forEach(function (o) {
      if (o.plan > 0) { t.plan += o.plan; t.eqCap += Math.min(o.eq, o.plan); }
      t.eq += o.eq;
      if (o.concluida) t.concluidas++;
      else if (o.emProducao) t.producao++;
      else t.planejadas++;
      if (o.atrasada) t.atrasadas.push(o.nome);
    });
    t.eq = Math.round(t.eq * 100) / 100;
    t.eqCap = Math.round(t.eqCap * 100) / 100;
    t.pct = C.pct(t.eqCap, t.plan);
    return t;
  }
  function fmtPct(p) { return p === null || p === undefined ? "—" : String(p).replace(".", ",") + "%"; }
  function fmtEq(n) { return C.fmtEq(n); }
  function dataTxt(iso) { return iso ? calc.formatDataBR(iso) : "sem data"; }
  function horaAgora() {
    var d = new Date();
    function z(n) { return (n < 10 ? "0" : "") + n; }
    return z(d.getHours()) + ":" + z(d.getMinutes()) + ":" + z(d.getSeconds());
  }
  function movimentoReduzido() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  /* Mesmo copo do Heitor (formato, onda, vidro, tipografia). 100% = aptos planejados; linha 85% = limiar verde. */
  function onda(cor, y) {
    return '<g class="hz-onda"><path d="M-120,' + (y + 3) + ' q15,-6 30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 V' + (y + 8) + ' H-120 Z" fill="' + cor + '"/></g>';
  }
  function copo(o) {
    var id = "vp" + (++uid), T = 12, B = 160, alt = B - T;
    var fr = o.plan > 0 ? Math.min(1, o.eq / o.plan) : (o.concluida ? 1 : 0);
    var vazio = !(o.eq > 0) && !o.concluida;
    var y85 = T + alt * (1 - 0.85);
    var glass = "M8," + T + " L112," + T + " L98," + B + " Q97," + (B + 6) + " 90," + (B + 6) + " L30," + (B + 6) + " Q23," + (B + 6) + " 22," + B + " Z";
    var c1 = "#ff9a52", c2 = "#c85d1c";
    if (o.tom === "verde") { c1 = "#86efac"; c2 = "#15803d"; }
    if (o.tom === "vermelho") { c1 = "#fca5a5"; c2 = "#b91c1c"; }
    var aria = o.nome + ": " + fmtEq(o.eq) + " de " + (o.plan || "—") + " aptos, " + fmtPct(o.pct);
    var s = '<svg class="hz-copo-svg" viewBox="0 0 120 172" role="img" aria-label="' + esc(aria) + '">';
    s += '<defs><clipPath id="' + id + 'c"><path d="' + glass + '"/></clipPath>';
    s += '<linearGradient id="' + id + 'g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>';
    s += '<path d="' + glass + '" class="hz-vidro"/>';
    s += '<g clip-path="url(#' + id + 'c)">';
    s += '<g class="hz-liq" data-f="' + fr + '" style="transform:translateY(175px)"><rect x="0" y="' + T + '" width="120" height="' + (alt + 10) + '" fill="url(#' + id + 'g)"/>' + onda(c1, T) + "</g>";
    s += "</g>";
    s += '<line x1="4" x2="116" y1="' + T + '" y2="' + T + '" class="hz-l200"/>';
    s += '<line x1="12" x2="108" y1="' + y85 + '" y2="' + y85 + '" class="vp-l85"/>';
    s += '<text x="116" y="' + (T - 3) + '" class="hz-tm" text-anchor="end">100%</text>';
    s += '<text x="106" y="' + (y85 - 3) + '" class="hz-tm vp-tm85" text-anchor="end">85%</text>';
    s += '<path d="' + glass + '" class="hz-borda"/>';
    s += '<text x="60" y="' + (T + alt * 0.58) + '" text-anchor="middle" class="hz-pc' + (vazio ? " vz" : "") + '">' + (vazio ? "0%" : fmtPct(o.pct)) + "</text></svg>";
    if (o.plan > 0 && o.eq > o.plan) s += '<span class="hz-over">+' + Math.round((o.eq / o.plan) * 100 - 100) + "% acima</span>";
    return s;
  }
  function selo(o) {
    if (o.concluida) return '<span class="vp-st concluida">Concluída</span>';
    if (o.atrasada) return '<span class="vp-st atrasada">Atrasada</span>';
    if (o.emProducao) return '<span class="vp-st producao">Em produção</span>';
    return '<span class="vp-st">Planejada</span>';
  }
  function card(o) {
    var det = o.concluidos + " concl." + (o.parciais ? " + " + o.parciais + " parc." : "");
    if (o.lidAptos || o.lidHalls) det += " · líderes " + (o.lidAptos ? o.lidAptos + " apto" + (o.lidAptos === 1 ? "" : "s") : "") + (o.lidHalls ? (o.lidAptos ? " + " : "") + o.lidHalls + " hall" + (o.lidHalls === 1 ? "" : "s") : "");
    var aria = o.nome + ": " + fmtEq(o.eq) + " de " + (o.plan || "—") + " aptos, " + fmtPct(o.pct);
    return '<a class="vp-copo ' + o.tom + '" href="' + esc(qsObra(o.id)) + '" aria-label="' + esc(aria) + '">' +
      '<p class="vp-copo-nome">' + esc(o.nome) + "</p>" +
      '<p class="vp-copo-meta">' + esc(o.status) + " · prevista " + esc(dataTxt(o.dataPrevista)) + "</p>" +
      copo(o) +
      '<div class="vp-nums"><b>' + fmtEq(o.eq) + "</b> / " + (o.plan || "—") + "</div>" +
      '<div class="vp-copo-meta">' + det + "</div>" + selo(o) + "</a>";
  }
  function animar() {
    var liq = app.querySelectorAll(".hz-liq");
    function aplicar() {
      Array.prototype.forEach.call(liq, function (g) {
        var f = +g.getAttribute("data-f");
        g.style.transform = "translateY(" + (f > 0 ? 148 * (1 - f) : 175) + "px)";
      });
    }
    requestAnimationFrame(function () { requestAnimationFrame(aplicar); });
  }

  function escolherGrade(n, W, H) {
    var best = { cols: Math.max(1, n), rows: 1, svg: 0, gap: 8, score: -1, cabem: false };
    if (n <= 0 || W < 40 || H < 40) return best;
    var c, gaps = [6, 8, 10, 12];
    for (var gi = 0; gi < gaps.length; gi++) {
      var gap = gaps[gi];
      for (c = 1; c <= n; c++) {
        var rows = Math.ceil(n / c);
        var cw = (W - gap * (c - 1)) / c;
        var ch = (H - gap * (rows - 1)) / rows;
        if (cw < 40 || ch < 80) continue;
        var chrome = Math.max(52, Math.min(96, ch * 0.30));
        var svgH = ch - chrome, svgW = cw - 12;
        var svg = Math.max(0, Math.min(svgW, svgH * 120 / 172));
        var desperdicio = (c * rows - n) / (c * rows);
        var score = svg - desperdicio * 10;
        var cabem = svg >= MIN_SVG;
        if ((cabem && (!best.cabem || score > best.score)) || (!best.cabem && score > best.score)) {
          best = { cols: c, rows: rows, svg: svg, gap: gap, score: score, cabem: cabem };
        }
      }
    }
    return best;
  }
  function ajustarGrade() {
    document.documentElement.classList.add("vp-fit");
    var vh = window.innerHeight || 800, vw = window.innerWidth || 1200;
    document.body.classList.toggle("vp-compacto", vh < 900 && !document.body.classList.contains("vp-tv"));
    document.body.classList.toggle("vp-muito-compacto", vh < 780 && !document.body.classList.contains("vp-tv"));
    var grade = app && app.querySelector(".vp-grade");
    var grid = app && app.querySelector(".vp-grid");
    if (!grid || !grade) return;
    var n = grid.children.length;
    var W = grade.clientWidth, H = grade.clientHeight;
    var g = escolherGrade(n, W, H);
    grid.style.setProperty("--vp-cols", String(g.cols || 1));
    grid.style.setProperty("--vp-gap", (g.gap || 8) + "px");
    var svg = Math.max(64, Math.min(280, Math.round(g.svg || 80)));
    grid.style.setProperty("--vp-svg", svg + "px");
    var fs = Math.max(11, Math.min(20, Math.round(svg * 0.09)));
    grid.style.setProperty("--vp-fs", fs + "px");
    var retrato = vw < 1024 && vh > vw;
    if (retrato && !g.cabem) document.documentElement.classList.add("vp-retrato-rola");
    else document.documentElement.classList.remove("vp-retrato-rola");
  }

  function atualizarBarraTV(t, hoje) {
    var el = document.getElementById("vp-tv-total");
    if (!el) return;
    var fx = faixa(hoje);
    el.innerHTML = "<b>Semana " + esc(fx) + "</b> · " + fmtPct(t.pct) + " · " + fmtEq(t.eqCap) + " / " + t.plan + " aptos · " + t.concluidas + " · " + t.producao + " · " + t.planejadas + ' <span class="vp-tv-hora">atualizado ' + horaAgora() + "</span>";
  }

  function render(lista, hoje, info, forcar) {
    uid = 0;
    var linhas = montarLinhas(lista, hoje), t = totz(linhas);
    var sig = JSON.stringify({ ids: (lista || []).map(function (o) { return o.id; }), ev: lerEventos(), lid: lideresSig, tv: document.body.classList.contains("vp-tv") });
    if (!forcar && sig === lastSig && app.querySelector(".vp-grid")) {
      atualizarBarraTV(t, hoje);
      return;
    }
    lastSig = sig;
    var fx = faixa(hoje);
    var alerta = t.atrasadas.length
      ? '<article class="vp-kpi verm"><div class="vp-kpi-rot">Atrasadas</div><div class="vp-kpi-val">' + t.atrasadas.length + '</div><div class="vp-kpi-sub">' + esc(t.atrasadas.join(" · ")) + "</div></article>"
      : "";
    var h = '<section class="vp-hero' + (t.atrasadas.length ? " alerta" : "") + '">';
    h += '<div class="vp-geral"><div class="vp-geral-rot">Semana ' + esc(fx) + '</div><div class="vp-geral-pct">' + fmtPct(t.pct) + '</div><div class="vp-geral-sub">' + fmtEq(t.eqCap) + " de " + t.plan + " aptos equivalentes</div></div>";
    h += '<article class="vp-kpi lar"><div class="vp-kpi-rot">Obras / planejados</div><div class="vp-kpi-val">' + t.obras + " / " + t.plan + '</div><div class="vp-kpi-sub">obras da agenda da semana e soma dos aptos planejados</div></article>';
    h += '<article class="vp-kpi lar"><div class="vp-kpi-rot">Equivalentes</div><div class="vp-kpi-val">' + fmtEq(t.eq) + '</div><div class="vp-kpi-sub">checklist deste aparelho + celular dos líderes (ao vivo)</div></article>';
    h += '<article class="vp-kpi verde"><div class="vp-kpi-rot">Situação das obras</div><div class="vp-kpi-val">' + t.concluidas + " · " + t.producao + " · " + t.planejadas + '</div><div class="vp-kpi-sub">concluídas · em produção · planejadas</div></article>';
    h += alerta + "</section>";
    h += '<p class="vp-aviso"><b>Progresso ao vivo.</b> As obras, as datas e o planejado vêm da agenda (somente leitura). O copo soma os apartamentos lançados pelos líderes no celular na semana (página do líder, compartilhado entre aparelhos e atualizado na hora) e os equivalentes do checklist salvos neste aparelho (zeram a cada novo dia). Halls aparecem à parte e não enchem o copo de apartamentos. Toque no copo para abrir o checklist da obra.</p>';
    h += '<div class="vp-grid-cab"><h2>Um copo por obra da semana</h2><div class="vp-leg vp-tag"><span><i class="lg-verde"></i> concluída, 100% ou ≥ 85%</span><span><i class="lg-laranja"></i> no meio</span><span><i class="lg-verm"></i> atrasada</span><span><i class="lg-100"></i> 100% = aptos planejados</span><span><i class="lg-85"></i> 85%</span></div></div>';
    if (!linhas.length) h += '<p class="vp-vazio">' + esc(info || "Nenhuma obra na agenda desta semana.") + "</p>";
    else h += '<div class="vp-grade"><div class="vp-grid">' + linhas.map(card).join("") + "</div></div>";
    app.innerHTML = h;
    atualizarBarraTV(t, hoje);
    animar();
    requestAnimationFrame(function () { requestAnimationFrame(ajustarGrade); });
  }

  function pintar(lista, info, forcar) {
    listaAtual = lista || [];
    infoAtual = info || "";
    render(listaAtual, calc.hojeSP(), infoAtual, forcar);
  }
  function relistar() {
    if (entregasAtual) {
      var l = listar(entregasAtual, calc.hojeSP());
      var n = l.length, fx = faixa(calc.hojeSP());
      pintar(l, n ? "" : "Nenhuma obra programada na agenda para a semana " + fx + ".", true);
    } else if (listaAtual.length) {
      render(listaAtual, calc.hojeSP(), infoAtual, true);
    }
  }

  /* ----- Tela cheia ----- */
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function podeFS() {
    var el = document.documentElement;
    return !!(el.requestFullscreen || el.webkitRequestFullscreen);
  }
  function emTelaCheia() { return !!(fsEl() || document.body.classList.contains("vp-quase-cheia")); }
  function atualizarBtnFS() {
    var b = document.getElementById("vp-btn-fs");
    if (!b) return;
    var on = emTelaCheia();
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.textContent = on ? "⛶ Sair da tela cheia" : "⛶ Tela cheia";
    if (!podeFS() && !on) b.title = "Este navegador não oferece tela cheia; o painel ocupa a janela inteira.";
  }
  function entrarFS() {
    var el = document.documentElement;
    var p = el.requestFullscreen ? el.requestFullscreen() : (el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null);
    if (!p) document.body.classList.add("vp-quase-cheia");
    else if (p && p.catch) p.catch(function () { document.body.classList.add("vp-quase-cheia"); });
    atualizarBtnFS();
    setTimeout(ajustarGrade, 80);
  }
  function sairFS() {
    var s = document.exitFullscreen || document.webkitExitFullscreen;
    if (fsEl() && s) {
      var p = s.call(document);
      if (p && p.catch) p.catch(function () {});
    }
    document.body.classList.remove("vp-quase-cheia");
    atualizarBtnFS();
    setTimeout(ajustarGrade, 80);
  }
  function toggleFS() { if (emTelaCheia()) sairFS(); else entrarFS(); }

  /* ----- Modo 3G ----- */
  function modo3G() { return document.body.classList.contains("vp-modo-3g"); }
  function aplicar3G(on) {
    if (on && movimentoReduzido()) on = false;
    document.body.classList.toggle("vp-modo-3g", !!on);
    try { localStorage.setItem(K3G, on ? "1" : "0"); } catch (e) {}
    var b = document.getElementById("vp-btn-3g");
    if (b) {
      b.setAttribute("aria-pressed", on ? "true" : "false");
      if (movimentoReduzido()) {
        b.disabled = true;
        b.title = "O aparelho pediu menos movimento; o Modo 3G fica desligado.";
      }
    }
  }
  function toggle3G() { if (!movimentoReduzido()) aplicar3G(!modo3G()); }

  /* ----- Modo TV ----- */
  function modoTV() { return document.body.classList.contains("vp-tv"); }
  function mostrarSaidaTV() {
    document.body.classList.add("vp-tv-mostra");
    clearTimeout(hideTvCmd);
    hideTvCmd = setTimeout(function () { document.body.classList.remove("vp-tv-mostra"); }, 2800);
  }
  function aplicarTV(on, gravar) {
    document.body.classList.toggle("vp-tv", !!on);
    var barra = document.getElementById("vp-tv-barra");
    if (barra) barra.hidden = !on;
    var b = document.getElementById("vp-btn-tv");
    if (b) b.setAttribute("aria-pressed", on ? "true" : "false");
    if (gravar !== false) {
      try { localStorage.setItem(KTV, on ? "1" : "0"); } catch (e) {}
    }
    clearInterval(timerTV);
    if (on) {
      mostrarSaidaTV();
      timerTV = setInterval(function () { relistar(); }, 60000);
    }
    if (listaAtual.length || entregasAtual) render(listaAtual, calc.hojeSP(), infoAtual, true);
    else ajustarGrade();
  }
  function toggleTV() { aplicarTV(!modoTV(), true); }

  function querTVInicial() {
    var q = "";
    try { q = new URLSearchParams(location.search).get("tv"); } catch (e) {}
    if (q === "1") { try { localStorage.setItem(KTV, "1"); } catch (e) {} return true; }
    if (q === "0") { try { localStorage.setItem(KTV, "0"); } catch (e) {} return false; }
    try { return localStorage.getItem(KTV) === "1"; } catch (e) { return false; }
  }
  function quer3GInicial() {
    if (movimentoReduzido()) return false;
    try { return localStorage.getItem(K3G) === "1"; } catch (e) { return false; }
  }

  document.documentElement.classList.add("vp-fit");
  if (querTVInicial()) {
    document.body.classList.add("vp-tv");
    var barra0 = document.getElementById("vp-tv-barra");
    if (barra0) barra0.hidden = false;
  }
  if (quer3GInicial()) document.body.classList.add("vp-modo-3g");

  function ligarControles() {
    var bfs = document.getElementById("vp-btn-fs");
    var b3 = document.getElementById("vp-btn-3g");
    var btv = document.getElementById("vp-btn-tv");
    var sair = document.getElementById("vp-btn-tv-sair");
    if (bfs) bfs.addEventListener("click", toggleFS);
    if (b3) b3.addEventListener("click", toggle3G);
    if (btv) btv.addEventListener("click", toggleTV);
    if (sair) sair.addEventListener("click", function () { aplicarTV(false, true); });
    document.addEventListener("fullscreenchange", function () {
      if (!fsEl()) document.body.classList.remove("vp-quase-cheia");
      atualizarBtnFS();
      ajustarGrade();
    });
    document.addEventListener("webkitfullscreenchange", function () {
      if (!fsEl()) document.body.classList.remove("vp-quase-cheia");
      atualizarBtnFS();
      ajustarGrade();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && modoTV() && !fsEl()) {
        aplicarTV(false, true);
      }
    });
    document.addEventListener("mousemove", function () { if (modoTV()) mostrarSaidaTV(); });
    document.addEventListener("touchstart", function () { if (modoTV()) mostrarSaidaTV(); }, { passive: true });
    window.addEventListener("resize", ajustarGrade);
    window.addEventListener("orientationchange", function () { setTimeout(ajustarGrade, 120); });
    aplicar3G(quer3GInicial());
    atualizarBtnFS();
    var btv2 = document.getElementById("vp-btn-tv");
    if (btv2) btv2.setAttribute("aria-pressed", modoTV() ? "true" : "false");
    if (modoTV()) timerTV = setInterval(function () { relistar(); }, 60000);
  }

  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") { HGI.mostrarBloqueio("producao-painel"); return; }
    document.body.classList.add("hgi-ok");
    HGI.montarChrome("producao-painel");
    ligarControles();
    var bc = document.getElementById("vp-btn-correcao");
    if (bc && HGI.exemplo) bc.href = "correcao.html?exemplo=1";
    var negou = function () { pintar([], "Sem permissão para ler a agenda."); };
    HGIDados.escutar("entregas", function (v) {
      entregasAtual = v || {};
      var l = listar(entregasAtual, calc.hojeSP());
      var n = l.length, fx = faixa(calc.hojeSP());
      pintar(l, n ? "" : "Nenhuma obra programada na agenda para a semana " + fx + ".");
    }, negou);
    if (LC && window.firebase && !HGI.exemplo) {
      var hj = calc.hojeSP(), dsem = calc.diasDaSemana(calc.segundaDe(hj));
      var refL = firebase.database().ref("producaoLideres/eventos").orderByKey().startAt(dsem[0]).endAt(dsem[6]);
      var fnL = refL.on("value", function (v) {
        var bruto = v.val() || {};
        lideresAtual = LC.somar(bruto, dsem[0], dsem[6]);
        lideresSig = JSON.stringify(lideresAtual);
        if (listaAtual.length) render(listaAtual, calc.hojeSP(), infoAtual, false);
      }, function () { lideresAtual = {}; lideresSig = ""; });
      (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { refL.off("value", fnL); });
    }
    timer = setInterval(function () {
      if (listaAtual.length) render(listaAtual, calc.hojeSP(), infoAtual, false);
    }, 4000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") relistar();
    });
  });

  /* gancho só para testes (4 / 14 obras, tela cheia simulada) */
  window.HGIProducaoPainel = {
    ajustar: ajustarGrade,
    telaCheiaSimulada: function (on) {
      document.body.classList.toggle("vp-quase-cheia", !!on);
      atualizarBtnFS();
      ajustarGrade();
    },
    modo3G: aplicar3G,
    modoTV: function (on) { aplicarTV(!!on, false); }
  };
})();
