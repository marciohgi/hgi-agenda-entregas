/* Velocímetros da produção da semana. Só LÊ /entregas (obras e planejado).
   Equivalentes vêm do localStorage hgi-checklist-dia-v2 deste aparelho — não inventa número.
   Toque no copo abre o checklist da obra. */
(function () {
  var calc = window.HGICalc, C = window.HGIChecklistCalc, listar = window.HGIChecklistObrasPainel || window.HGIChecklistObras;
  var CH = "hgi-checklist-dia-v2";
  var app = document.getElementById("app");
  var uid = 0, obras = [], timer = 0;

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
      var plan = o.qtd > 0 ? o.qtd : 0;
      var eq = s.eq || 0;
      var concluida = !!o.concluidaAgenda || (plan > 0 && eq + 1e-9 >= plan);
      var eqMostra = concluida && plan ? plan : eq;
      var pct = concluida && plan ? 100 : C.pct(eq, plan);
      var tom;
      if (concluida) tom = "verde";
      else if (o.atrasada) tom = "vermelho";
      else if (pct !== null && pct >= 85) tom = "verde";
      else tom = "laranja";
      /* Situação no topo segue a agenda da semana, não o localStorage:
         concluída na agenda nesta semana; em produção = hoje ou atrasada; planejada = resto da semana. */
      var emProducao = !concluida && (o.grupo === "Hoje e atrasadas" || o.hoje || !!(o.dataPrevista && o.dataPrevista <= hoje) || !!(o.data && o.data <= hoje));
      return {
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

  function copo(o) {
    var id = "vp" + (++uid), Htop = 12, Hbot = 160, alt = Hbot - Htop;
    var fr = o.plan > 0 ? Math.min(1, o.eq / o.plan) : (o.concluida ? 1 : 0);
    var vazio = !(o.eq > 0) && !o.concluida;
    var y85 = Htop + alt * (1 - 0.85);
    var glass = "M8," + Htop + " L112," + Htop + " L98," + Hbot + " Q97," + (Hbot + 6) + " 90," + (Hbot + 6) + " L30," + (Hbot + 6) + " Q23," + (Hbot + 6) + " 22," + Hbot + " Z";
    var c1 = "#ff9a52", c2 = "#c85d1c", glow = "#E87731";
    if (o.tom === "verde") { c1 = "#86efac"; c2 = "#15803d"; glow = "#22c55e"; }
    if (o.tom === "vermelho") { c1 = "#fca5a5"; c2 = "#b91c1c"; glow = "#ef4444"; }
    var s = '<svg class="vp-svg" viewBox="0 0 120 172" role="img" aria-hidden="true">';
    s += '<defs><clipPath id="' + id + 'c"><path d="' + glass + '"/></clipPath>';
    s += '<linearGradient id="' + id + 'g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient>';
    s += '<filter id="' + id + 'f"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
    s += '<path d="' + glass + '" class="vp-vidro"/>';
    s += '<g clip-path="url(#' + id + 'c)">';
    s += '<g class="vp-liq" data-f="' + fr + '" style="transform:translateY(175px)" filter="url(#' + id + 'f)"><rect x="0" y="' + Htop + '" width="120" height="' + (alt + 10) + '" fill="url(#' + id + 'g)"/>';
    s += '<g class="vp-onda"><path d="M-120,' + (Htop + 3) + ' q15,-6 30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 V' + (Htop + 8) + ' H-120 Z" fill="' + c1 + '"/></g></g></g>';
    s += '<line x1="4" x2="116" y1="' + Htop + '" y2="' + Htop + '" class="vp-l100"/>';
    s += '<line x1="12" x2="108" y1="' + y85 + '" y2="' + y85 + '" class="vp-l85"/>';
    s += '<path d="' + glass + '" class="vp-borda"/>';
    s += '<text x="60" y="' + (Htop + alt * 0.58) + '" text-anchor="middle" class="vp-pc' + (vazio ? " vz" : "") + '">' + (vazio ? "0%" : fmtPct(o.pct)) + "</text></svg>";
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
    var aria = o.nome + ": " + fmtEq(o.eq) + " de " + (o.plan || "—") + " aptos, " + fmtPct(o.pct);
    return '<a class="vp-copo ' + o.tom + '" href="' + esc(qsObra(o.id)) + '" aria-label="' + esc(aria) + '">' +
      '<p class="vp-copo-nome">' + esc(o.nome) + "</p>" +
      '<p class="vp-copo-meta">' + esc(statusTxt(o)) + " · prevista " + esc(dataTxt(o.dataPrevista)) + "</p>" +
      copo(o) +
      '<div class="vp-nums"><b>' + fmtEq(o.eq) + "</b> / " + (o.plan || "—") + "</div>" +
      '<div class="vp-copo-meta">' + det + "</div>" + selo(o) + "</a>";
  }
  function animar() {
    var liq = app.querySelectorAll(".vp-liq");
    function aplicar() {
      Array.prototype.forEach.call(liq, function (g) {
        var f = +g.getAttribute("data-f");
        g.style.transform = "translateY(" + (f > 0 ? 148 * (1 - f) : 175) + "px)";
      });
    }
    requestAnimationFrame(function () { requestAnimationFrame(aplicar); });
  }

  function render(lista, hoje, info) {
    uid = 0;
    var linhas = montarLinhas(lista, hoje), t = totz(linhas);
    var fx = faixa(hoje);
    var alerta = t.atrasadas.length
      ? '<article class="vp-kpi verm"><div class="vp-kpi-rot">Atrasadas</div><div class="vp-kpi-val">' + t.atrasadas.length + '</div><div class="vp-kpi-sub">' + esc(t.atrasadas.join(" · ")) + "</div></article>"
      : "";
    var h = '<section class="vp-hero' + (t.atrasadas.length ? " alerta" : "") + '">';
    h += '<div class="vp-geral"><div class="vp-geral-rot">Semana ' + esc(fx) + '</div><div class="vp-geral-pct">' + fmtPct(t.pct) + '</div><div class="vp-geral-sub">' + fmtEq(t.eqCap) + " de " + t.plan + " aptos equivalentes</div></div>";
    h += '<article class="vp-kpi lar"><div class="vp-kpi-rot">Obras / planejados</div><div class="vp-kpi-val">' + t.obras + " / " + t.plan + '</div><div class="vp-kpi-sub">obras da agenda da semana e soma dos aptos planejados</div></article>';
    h += '<article class="vp-kpi lar"><div class="vp-kpi-rot">Equivalentes neste aparelho</div><div class="vp-kpi-val">' + fmtEq(t.eq) + '</div><div class="vp-kpi-sub">concluído = 1 · parcial = a fração informada no checklist</div></article>';
    h += '<article class="vp-kpi verde"><div class="vp-kpi-rot">Situação das obras</div><div class="vp-kpi-val">' + t.concluidas + " · " + t.producao + " · " + t.planejadas + '</div><div class="vp-kpi-sub">concluídas · em produção · planejadas</div></article>';
    h += alerta + "</section>";
    h += '<p class="vp-aviso"><b>Progresso deste aparelho.</b> As obras, as datas e o planejado vêm da agenda (somente leitura). Os equivalentes concluídos vêm dos registros do checklist salvos neste aparelho (chave do dia inalterada) e zeram a cada novo dia. Não há progresso compartilhado entre tablets. Toque no copo para abrir o checklist da obra.</p>';
    h += '<div class="vp-grid-cab"><h2>Um copo por obra da semana</h2><span class="vp-tag">Verde: concluída, 100% ou ≥ 85% · Laranja: no meio · Vermelho: atrasada · 100% = aptos planejados</span></div>';
    if (!linhas.length) h += '<p class="vp-vazio">' + esc(info || "Nenhuma obra na agenda desta semana.") + "</p>";
    else h += '<div class="vp-grid">' + linhas.map(card).join("") + "</div>";
    app.innerHTML = h;
    animar();
  }

  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") { HGI.mostrarBloqueio("producao-painel"); return; }
    document.body.classList.add("hgi-ok");
    HGI.montarChrome("producao-painel");
    var hoje = calc.hojeSP();
    var listaAtual = [];
    function pintar(lista, info) { listaAtual = lista || []; render(listaAtual, calc.hojeSP(), info); }
    var negou = function () { pintar([], "Sem permissão para ler a agenda."); };
    HGIDados.escutar("entregas", function (v) {
      var l = listar(v || {}, calc.hojeSP());
      var n = l.length, fx = faixa(calc.hojeSP());
      pintar(l, n ? "" : "Nenhuma obra programada na agenda para a semana " + fx + ".");
    }, negou);
    timer = setInterval(function () { if (listaAtual.length) render(listaAtual, calc.hojeSP()); }, 4000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && listaAtual.length) render(listaAtual, calc.hojeSP());
    });
  });
})();
