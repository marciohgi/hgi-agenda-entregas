/* Apresentação executiva (apresentacao.html) · só diretoria (papel total) · SOMENTE LEITURA.
   Lê ao vivo (nunca grava): /almoxarifado/itens e /movimentos, /entregas, /producaoLideres/eventos (fechamento),
   /producaoSetores/eventos, /producaoSetores/ajustes e /producaoSetores/config/metas. Não toca em /producao (Financeiro).
   Mostra só totais por dia, etapa, obra e item; nenhum ranking nem dado individual de colaborador. */
(function () {
  var P = window.HGIApres, G = window.HGIGraf, C = G.COR;
  var CHAVE = "hgi-apresentacao-prefs";
  var SLIDES = [{ id: "geral", rot: "Visão Geral" }, { id: "estoque", rot: "Estoque" }, { id: "fabrica", rot: "Fábrica" }, { id: "agenda", rot: "Agenda" }];
  var TV_MS = 20000; /* tempo de cada painel no Modo TV; ?seg=30 muda (3 a 300 s) */
  (function () { var m = /[?&]seg=(\d{1,3})(?:&|$)/.exec(location.search); if (m && +m[1] >= 3 && +m[1] <= 300) TV_MS = +m[1] * 1000; })();
  var st = { slide: 0, periodo: "mes", tipo: "linhas", tv: false, pausa: false, d: { itens: null, movs: null, entregas: null, lid: null, set: null, aj: null, metas: null }, erro: {}, conectado: true, hoje: "", sig: "", anim: true, restante: TV_MS, ultimaVolta: 0, atual: 0, pronto: false };
  var $ = function (id) { return document.getElementById(id); };
  var esc = G.esc;
  var offs = [];

  /* ---------- formatos ---------- */
  var nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
  var nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  var nf2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function int(n) { return n == null || !isFinite(n) ? "—" : nf0.format(Math.round(n)); }
  function dec1(n) { return n == null || !isFinite(n) ? "—" : nf1.format(n); }
  function brl(n) { return n == null || !isFinite(n) ? "—" : (n < 0 ? "−R$ " : "R$ ") + nf2.format(Math.abs(n)); }
  function compacto(n, comRS) {
    if (n == null || !isFinite(n)) return "—";
    var a = Math.abs(n), s = n < 0 ? "−" : "", p = comRS ? "R$ " : "", v;
    if (a >= 1e6) { v = a / 1e6; return s + p + (v >= 100 ? nf0.format(v) : nf2.format(v).replace(/,?0$/, "")) + " mi"; }
    if (a >= 1e3) { v = a / 1e3; return s + p + (v >= 100 ? nf0.format(v) : nf1.format(v).replace(/,0$/, "")) + " mil"; }
    return s + p + nf0.format(a);
  }
  function pct(n, d) { return n == null || !isFinite(n) ? "—" : (d == null ? nf0 : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: d })).format(n) + "%"; }
  function sinal(n) { return n > 0 ? "▲" : n < 0 ? "▼" : "●"; }
  function plural(n, a, b) { return int(n) + " " + (n === 1 ? a : b); }

  /* ---------- preferências e URL ---------- */
  function lerPrefs() {
    try { var p = JSON.parse(localStorage.getItem(CHAVE) || "{}"); if (/^(7|15|30|mes)$/.test(p.periodo)) st.periodo = p.periodo; if (p.tipo === "linhas" || p.tipo === "candles") st.tipo = p.tipo; } catch (e) {}
    var q = location.search, m;
    if ((m = /[?&]p=(7|15|30|mes)(?:&|$)/.exec(q))) st.periodo = m[1];
    if ((m = /[?&]t=(linhas|candles)(?:&|$)/.exec(q))) st.tipo = m[1];
    var h = (location.hash || "").replace("#", "");
    SLIDES.forEach(function (s, i) { if (s.id === h) st.slide = i; });
    if ((m = /[?&]slide=([1-4])(?:&|$)/.exec(q))) st.slide = +m[1] - 1;
    st.querTV = /[?&]tv=1(?:&|$)/.test(q);
  }
  function gravarPrefs() { try { localStorage.setItem(CHAVE, JSON.stringify({ periodo: st.periodo, tipo: st.tipo })); } catch (e) {} }

  /* ---------- leitura (somente .on("value")) ---------- */
  function ouvir(caminho, chave, consulta) {
    var ref = firebase.database().ref(caminho);
    if (consulta) ref = consulta(ref);
    var fn = ref.on("value", function (s) { st.d[chave] = s.val() || {}; st.erro[chave] = false; st.atual = Date.now(); agendar(false); }, function () { st.erro[chave] = true; if (st.d[chave] == null) st.d[chave] = {}; agendar(false); });
    offs.push(function () { ref.off("value", fn); });
  }
  function iniciarLeitura() {
    var ini = P.somar(P.hojeSP(), -45);
    ouvir("almoxarifado/itens", "itens");
    ouvir("almoxarifado/movimentos", "movs");
    ouvir("entregas", "entregas");
    ouvir("producaoLideres/eventos", "lid", function (r) { return r.orderByKey().startAt(ini); });
    ouvir("producaoSetores/eventos", "set", function (r) { return r.orderByKey().startAt(ini); });
    ouvir("producaoSetores/ajustes", "aj", function (r) { return r.orderByKey().startAt(ini); });
    ouvir("producaoSetores/config/metas", "metas");
    var c = firebase.database().ref(".info/connected");
    var f = c.on("value", function (s) { st.conectado = s.val() === true; vivo(); });
    offs.push(function () { c.off("value", f); });
    (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { offs.splice(0).forEach(function (o) { try { o(); } catch (e) {} }); });
  }
  function vivo() {
    var el = $("ap-vivo"); if (!el) return;
    var fresco = st.conectado && st.atual > 0;
    el.classList.toggle("off", !fresco);
    el.querySelector("b").textContent = fresco ? "AO VIVO" : (st.conectado ? "CARREGANDO" : "SEM CONEXÃO");
  }

  /* ---------- modelos ---------- */
  function modelos() {
    var hoje = P.hojeSP(), per = P.periodo(st.periodo, hoje), d = st.d, m = { hoje: hoje, per: per };
    var okEst = d.itens != null && d.movs != null, okFab = d.lid != null && d.set != null, okAg = d.entregas != null;
    try { m.est = okEst ? P.estoque(d.itens, d.movs, per, hoje) : null; } catch (e) { m.est = null; m.errEst = e; }
    try { m.fab = okFab ? P.fabrica(d.lid, d.set, d.aj || {}, per, hoje, d.metas || {}) : null; } catch (e2) { m.fab = null; m.errFab = e2; }
    try { m.ag = okAg ? P.agenda(d.entregas, per, hoje) : null; } catch (e3) { m.ag = null; m.errAg = e3; }
    if (m.fab && m.ag) m.ger = P.geral(m.fab, m.ag, m.est, per, hoje);
    return m;
  }

  /* ---------- peças ---------- */
  function kpi(rot, valor, un, sub, extra, cls) {
    return '<div class="kpi' + (cls ? " " + cls : "") + '"><small>' + esc(rot) + "</small><b>" + valor + (un ? "<u>" + esc(un) + "</u>" : "") + "</b>" + (sub ? "<em>" + sub + "</em>" : "") + (extra || "") + "</div>";
  }
  function delta(n, txt, bom) {
    if (n == null || !isFinite(n)) return "";
    return '<span class="dl ' + (n === 0 ? "ok" : (bom === false ? (n > 0 ? "al" : "up") : (n > 0 ? "up" : "dn"))) + '">' + sinal(n) + " " + esc(txt) + "</span>";
  }
  function semDados(rot) { return '<div class="cartao"><h3>' + esc(rot) + '</h3><div class="sem-dados">Sem dados no momento. A leitura do banco não respondeu; assim que voltar, a tela atualiza sozinha.</div></div>'; }
  function cartaoGraf(id, titulo, nota, leg) {
    return '<section class="cartao"><h3>' + esc(titulo) + "</h3>" + (nota ? '<p class="nota">' + nota + "</p>" : "") + (leg ? '<div class="leg">' + leg + "</div>" : "") + '<div class="graf" id="' + id + '"></div></section>';
  }
  function chip(cor, rot, cls) { return '<span><i class="' + (cls || "") + '" style="background:' + cor + '"></i>' + esc(rot) + "</span>"; }
  var notaCandle = {
    estoque: "Cada candle é um dia: abre com o valor do começo do dia, fecha com o do fim; o pavio mostra o menor e o maior valor do dia. Laranja = alta, cinza = queda.",
    fabrica: "Candle de variação: abre na produção do dia de trabalho anterior e fecha na produção do dia. Laranja = subiu, cinza = caiu.",
    agenda: "Candle da carteira: abre com o saldo em aberto da agenda no começo do dia, sobe com o que foi programado e desce com o que foi concluído."
  };
  /* O dia de hoje ainda está em andamento até o fim do expediente (18h de São Paulo): aparece tracejado, sem puxar a linha para baixo. */
  var fmtH = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false });
  function hojeParcial() { var h = parseInt(fmtH.format(new Date()), 10); return !(h >= 18 && h <= 23); }
  /* valores do dia sem o dia em andamento + trecho tracejado do último dia fechado até hoje */
  function semHoje(serie, k) {
    var par = hojeParcial(), vals = serie.map(function (s) { return par && s.hoje ? null : s[k]; });
    var pontes = serie.map(function () { return null; }), ix = -1, ih = -1;
    serie.forEach(function (s, i) { if (s.hoje && par && typeof s[k] === "number") ih = i; });
    if (ih > 0) { for (var i = ih - 1; i >= 0; i--) if (typeof vals[i] === "number") { ix = i; break; } if (ix >= 0) { pontes[ix] = serie[ix][k]; pontes[ih] = serie[ih][k]; } else pontes[ih] = serie[ih][k]; }
    else if (ih === 0) pontes[0] = serie[0][k];
    return { vals: vals, ponte: pontes, tem: ih >= 0 };
  }
  function cats(serie, hoje) { return serie.map(function (s) { return { rot: P.rotDia(s.dia), rotLongo: P.rotDiaSem(s.dia), futuro: !!s.futuro, hoje: s.dia === hoje }; }); }
  function col(a, k) { return a.map(function (x) { return x[k]; }); }
  var axBRL = function (v) { return compacto(v, false); };
  var tipBRL = function (v) { return brl(v); };
  var axInt = function (v) { return int(v); };

  /* ---------- slide 1: visão geral ---------- */
  function htmlGeral(m) {
    var e = m.est, f = m.fab, a = m.ag, h = "";
    h += '<div class="trio">';
    if (e) {
      h += '<article class="cartao pilar" tabindex="0" data-ir="1"><div class="topo-p"><span class="tag">ESTOQUE</span><span class="tag" style="color:#9A9AA5">' + int(e.kpi.itens) + " itens</span></div><div class=\"corpo\"><div class=\"gr\">" + esc(compacto(e.kpi.valor, true)) + '</div><div class="sub">Valor em estoque · ' + esc(plural(e.kpi.itensComSaldo, "item com saldo", "itens com saldo")) + " · " + (e.kpi.negativos + e.kpi.zerados ? esc(plural(e.kpi.negativos + e.kpi.zerados, "alerta", "alertas")) : "sem alertas") + '</div><div class="spark" id="sp-est"></div></div></article>';
    } else h += '<article class="cartao pilar" data-ir="1"><div class="topo-p"><span class="tag">ESTOQUE</span></div><div class="sem-dados">Sem dados no momento</div></article>';
    if (f) {
      h += '<article class="cartao pilar" tabindex="0" data-ir="2"><div class="topo-p"><span class="tag">FÁBRICA</span><span class="tag" style="color:#9A9AA5">meta ' + int(f.meta) + " aptos/dia</span></div><div class=\"corpo\"><div class=\"gr\">" + int(f.kpi.hoje) + '<u>aptos hoje</u></div><div class="sub">' + int(f.kpi.fechMes) + " no mês · média " + dec1(f.kpi.media) + "/dia · " + pct(f.kpi.pctMeta, 0) + ' da meta até hoje</div><div class="spark" id="sp-fab"></div></div></article>';
    } else h += '<article class="cartao pilar" data-ir="2"><div class="topo-p"><span class="tag">FÁBRICA</span></div><div class="sem-dados">Sem dados no momento</div></article>';
    if (a) {
      h += '<article class="cartao pilar" tabindex="0" data-ir="3"><div class="topo-p"><span class="tag">AGENDA</span><span class="tag" style="color:#9A9AA5">' + esc(P.mesNome(m.hoje)) + "</span></div><div class=\"corpo\"><div class=\"gr\">" + int(a.kpi.concluidosMes) + '<u>aptos concluídos</u></div><div class="sub">' + int(a.kpi.emAberto) + " em aberto · " + (a.kpi.atrasados ? int(a.kpi.atrasados) + " atrasados" : "nada atrasado") + " · projeção do mês " + int(a.kpi.projecao) + '</div><div class="spark" id="sp-ag"></div></div></article>';
    } else h += '<article class="cartao pilar" data-ir="3"><div class="topo-p"><span class="tag">AGENDA</span></div><div class="sem-dados">Sem dados no momento</div></article>';
    h += "</div>";
    var leg = chip(C.laranja, "Fábrica · aptos fechados (eixo esquerdo)") + chip("#E8E8EE", "Agenda · aptos concluídos (eixo direito)", "bq") + chip("#fff", "Meta " + int(m.fab ? m.fab.meta : P.META_PADRAO) + " aptos/dia", "tr");
    h += '<div class="geral-baixo">' + (f ? cartaoGraf("g-geral", "Ritmo diário · Fábrica × Agenda", st.tipo === "candles" ? notaCandle.fabrica : "Aptos por dia de trabalho no período, com a linha pontilhada da meta.", leg) : semDados("Ritmo diário"));
    h += '<section class="cartao metas"><h3>Metas do mês</h3><div class="metas-l">';
    h += metaLinha("mt-fab", "Fábrica", f ? f.kpi.pctMeta : null, f ? int(f.kpi.fechMes) + " de " + int(f.kpi.metaAteHoje) + " aptos da meta até hoje · projeção " + int(f.kpi.projecao) + " de " + int(f.kpi.metaMes) : "sem dados");
    h += metaLinha("mt-ag", "Agenda", a ? a.kpi.pctMes : null, a ? int(a.kpi.concluidosMes) + " de " + int(a.kpi.programadosMes) + " aptos programados no mês" : "sem dados");
    h += metaLinha("mt-est", "Estoque", e && e.kpi.itens ? e.kpi.itensComSaldo / e.kpi.itens * 100 : null, e ? int(e.kpi.itensComSaldo) + " de " + int(e.kpi.itens) + " itens com saldo · entradas " + compacto(e.kpi.entradas, true) + " · saídas " + compacto(e.kpi.saidas, true) : "sem dados");
    h += "</div></section></div>";
    return h;
  }
  function metaLinha(id, rot, p, txt) {
    return '<div class="meta-l"><div class="an" id="' + id + '"></div><div><h4>' + esc(rot) + "</h4><p>" + esc(txt) + "</p></div></div>";
  }

  /* ---------- slide 2: estoque ---------- */
  function htmlEstoque(m) {
    var e = m.est; if (!e) return semDados("Estoque");
    var k = e.kpi, al = k.negativos + k.zerados;
    var h = '<div class="kpis">';
    h += kpi("Valor em estoque", esc(compacto(k.valor, true)), "", "Total " + esc(k.valorTxt) + (k.valorComIpi - k.valor > 0.005 ? " · com IPI " + esc(brl(k.valorComIpi)) : ""), k.variacaoPct != null ? delta(k.variacao, (k.variacao > 0 ? "+" : "−") + compacto(Math.abs(k.variacao), true) + " no período · " + pct(Math.abs(k.variacaoPct), 1)) : delta(k.variacao, (k.variacao >= 0 ? "+" : "−") + compacto(Math.abs(k.variacao), true) + " no período"), "dest");
    h += kpi("Itens cadastrados", int(k.itens), "", plural(k.itensComSaldo, "item com saldo", "itens com saldo"), "");
    h += kpi("Entradas no período", esc(compacto(k.entradas, true)), "", plural(k.nEntradas, "lançamento", "lançamentos"), "");
    h += kpi("Saídas no período", esc(compacto(k.saidas, true)), "", plural(k.nSaidas, "lançamento", "lançamentos"), "");
    h += kpi("Alertas de estoque", al ? int(al) : "0", "", al ? esc((k.negativos ? plural(k.negativos, "item crítico", "itens críticos") + " (saldo negativo)" : "") + (k.negativos && k.zerados ? " · " : "") + (k.zerados ? plural(k.zerados, "item zerado", "itens zerados") : "")) : "Nenhum item zerado ou crítico", "", al ? "al" : "");
    h += "</div>";
    var leg = (st.tipo === "candles" ? chip(C.laranjaClaro, "Alta no dia", "bq") + chip(C.cinza, "Queda no dia", "bq") : chip(C.laranja, "Valor em estoque")) + chip(C.laranjaClaro, "Entradas (R$)", "bq") + chip("#E8E8EE", "Saídas (R$)", "bq");
    h += '<div class="est-corpo">' + cartaoGraf("g-est", st.tipo === "candles" ? "Valor em estoque · candles diários" : "Evolução do valor em estoque", st.tipo === "candles" ? notaCandle.estoque : "Valor do saldo do almoxarifado (sem IPI), dia a dia, e movimentação de entradas e saídas.", leg);
    h += '<div class="lateral"><section class="cartao"><h3>Maiores itens por valor</h3><div class="rank">';
    var max = e.ranking.length ? e.ranking[0].valor : 1;
    if (!e.ranking.length) h += '<div class="sem-dados">Nenhum item com valor em estoque</div>';
    e.ranking.slice(0, 6).forEach(function (x, i) {
      h += '<div class="rk"><span class="n">' + (i + 1) + '</span><span class="nm" title="' + esc(x.nome + (x.marca ? " · " + x.marca : "")) + '">' + esc(x.nome) + '</span><span class="vl">' + esc(compacto(x.valor, true)) + '</span><div class="br"><i style="width:' + Math.max(2, x.valor / max * 100).toFixed(1) + '%"></i></div></div>';
    });
    h += '</div></section><section class="cartao"><h3>Alertas e categorias</h3><div class="alertas">';
    if (!al) h += '<div class="ok">✔ Nenhum item zerado ou com saldo negativo.</div>';
    e.alertas.negativos.forEach(function (x) { h += '<div class="it"><span>' + esc(x.nome) + "</span><b>" + esc(int(x.saldo) + " " + x.un) + "</b></div>"; });
    e.alertas.zerados.slice(0, 3).forEach(function (x) { h += '<div class="it"><span>' + esc(x.nome) + "</span><b>zerado</b></div>"; });
    h += '</div><div class="cats">';
    e.categorias.forEach(function (c) { h += "<span>" + esc(c.nome) + "<b>" + esc(compacto(c.valor, true)) + "</b></span>"; });
    h += "</div></section></div></div>";
    return h;
  }

  /* ---------- slide 3: fábrica ---------- */
  function htmlFabrica(m) {
    var f = m.fab; if (!f) return semDados("Fábrica");
    var k = f.kpi, h = '<div class="kpis">';
    h += kpi("Produção de hoje", int(k.hoje), "aptos", k.hojePct != null ? pct(k.hojePct, 0) + " da meta de " + int(f.meta) + " · dia em andamento" : "", "", "dest");
    h += kpi("Média diária do mês", dec1(k.media), "aptos", k.diasFechados ? "em " + plural(k.diasFechados, "dia fechado", "dias fechados") : "dia em andamento", delta(k.media - f.meta, (k.media >= f.meta ? "+" : "−") + dec1(Math.abs(k.media - f.meta)) + " vs meta"));
    h += kpi("Meta diária", int(f.meta), "aptos", "fechamento de apartamentos por dia útil", "");
    h += kpi("Fechados no mês", int(k.fechMes), "", pct(k.pctMeta, 0) + " da meta até hoje (" + int(k.metaAteHoje) + ")" + (k.hallsMes ? " · " + plural(k.hallsMes, "hall", "halls") + " à parte" : ""), "");
    h += kpi("Acabados no mês", int(k.acabMes), "", "etapa do acabamento (inclui correções)", "");
    h += kpi("Avaliados no mês", int(k.avalMes), "", "etapa da qualidade (inclui correções)", "");
    h += "</div>";
    var leg1 = (st.tipo === "candles" ? chip(C.laranjaClaro, "Subiu vs dia anterior", "bq") + chip(C.cinza, "Caiu vs dia anterior", "bq") : chip(C.laranja, "Aptos fechados por dia")) + chip("#fff", "Meta " + int(f.meta) + "/dia", "tr");
    var leg2 = chip(C.laranja, "Acumulado real") + chip("#fff", "Meta acumulada", "tr") + chip(C.laranjaPalido, "Projeção no ritmo atual", "tr");
    h += '<div class="fab-graf">' + cartaoGraf("g-fab", st.tipo === "candles" ? "Produção diária · candles de variação" : "Produção diária × meta", st.tipo === "candles" ? notaCandle.fabrica : "Apartamentos fechados por dia de trabalho, comparados com a linha pontilhada da meta.", leg1) + cartaoGraf("g-fab2", "Curva acumulada no mês", "Acumulado de " + esc(P.mesNome(m.hoje)) + " contra a meta dos dias úteis.", leg2) + "</div>";
    var tot = Math.max(1, k.fechMes, k.acabMes, k.avalMes);
    h += '<div class="fab-base"><section class="cartao"><h3>Etapas no mês</h3><div class="funil">';
    [["Fechados", k.fechMes, "meta " + int(k.metaAteHoje) + " até hoje"], ["Acabados", k.acabMes, k.fechMes ? pct(k.acabMes / k.fechMes * 100, 0) + " dos fechados" : "—"], ["Avaliados", k.avalMes, k.acabMes ? pct(k.avalMes / k.acabMes * 100, 0) + " dos acabados" : "—"]].forEach(function (x) {
      h += '<div class="fn"><small>' + x[0] + "</small><b>" + int(x[1]) + '</b><div class="br"><i style="width:' + Math.max(2, x[1] / tot * 100).toFixed(1) + '%"></i></div><em>' + esc(x[2]) + "</em></div>";
    });
    h += '</div></section><section class="cartao"><h3>Fechados por obra no mês</h3><div class="obras">';
    var mx = f.obras.length ? f.obras[0].qtd : 1;
    if (!f.obras.length) h += '<div class="sem-dados">Sem fechamento no mês</div>';
    f.obras.slice(0, 4).forEach(function (o) { h += '<div class="rk"><span class="n">●</span><span class="nm">' + esc(o.obra) + '</span><span class="vl">' + int(o.qtd) + '</span><div class="br"><i style="width:' + Math.max(2, o.qtd / mx * 100).toFixed(1) + '%"></i></div></div>'; });
    h += "</div></section></div>";
    return h;
  }

  /* ---------- slide 4: agenda ---------- */
  function htmlAgenda(m) {
    var a = m.ag; if (!a) return semDados("Agenda");
    var k = a.kpi, h = '<div class="kpis">';
    h += kpi("Concluídos no mês", int(k.concluidosMes), "aptos", (k.programadosMes ? pct(k.pctMes, 0) + " dos " + int(k.programadosMes) + " programados no mês · " : "") + plural(k.obrasConcluidasMes, "obra entregue", "obras entregues"), "", "dest");
    h += kpi("Em aberto", int(k.emAberto), "aptos", plural(k.obrasAbertas, "obra em andamento", "obras em andamento"), "");
    h += kpi("Atrasados", int(k.atrasados), "aptos", k.atrasados ? plural(k.obrasAtrasadas, "obra passou", "obras passaram") + " da data prevista" : "Nenhuma obra além da data prevista", "", k.atrasados ? "al" : "");
    h += kpi("Projeção do mês", int(k.projecao), "aptos", "concluídos + o que está em aberto dentro do mês", k.programadosMes ? delta(k.projecao - k.programadosMes, (k.projecao >= k.programadosMes ? "+" : "−") + int(Math.abs(k.projecao - k.programadosMes)) + " vs programado") : "");
    h += "</div>";
    var leg1 = st.tipo === "candles" ? chip(C.laranjaClaro, "Carteira subiu", "bq") + chip(C.cinza, "Carteira caiu", "bq") : chip(C.laranja, "Concluídos (acumulado)") + chip("#fff", "Programados (acumulado)", "tr");
    var leg2 = chip(C.laranjaClaro, "Programados no dia", "bq") + chip("#E8E8EE", "Concluídos no dia", "bq");
    h += '<div class="ag-graf">' + cartaoGraf("g-ag", st.tipo === "candles" ? "Carteira da agenda · candles" : "Concluídos × programados", st.tipo === "candles" ? notaCandle.agenda : "Apartamentos acumulados no período: o que a agenda programou e o que já foi concluído.", leg1) + cartaoGraf("g-ag2", "Aptos por dia de entrega", "Programado para o dia e concluído no dia (apartamentos).", leg2) + "</div>";
    h += '<section class="cartao"><h3>Próximas entregas da semana</h3><div class="prox">';
    if (!a.proximas.length) h += '<div class="sem-dados" style="grid-column:1/-1">Nenhuma entrega marcada para os próximos 7 dias.</div>';
    a.proximas.slice(0, 6).forEach(function (p) {
      h += '<div class="pc' + (p.atrasada ? " at" : p.hoje ? " hj" : "") + '"><span class="st">' + (p.atrasada ? "Atrasada · " + esc(P.rotDia(p.dia)) : p.hoje ? "Hoje" : esc(P.rotDiaSem(p.dia))) + "</span><b>" + esc(p.nome) + "</b><span><strong>" + int(p.qtd) + "</strong> aptos" + (p.tipo ? " · " + esc(p.tipo === "qdc" ? "QDC" : p.tipo === "eletrica" ? "elétrica" : p.tipo === "hidraulica" ? "hidráulica" : p.tipo) : "") + "</span></div>";
    });
    h += "</div></section>";
    return h;
  }

  /* ---------- desenho dos gráficos ---------- */
  function graf(id, cfg) { var el = $(id); if (el) G.render(el, cfg); }
  function metaLine(f) { return { t: "hline", v: f.meta, cor: "#FFFFFF", label: "Meta " + int(f.meta) + "/dia", nome: "Meta" }; }
  function desenharGraficos(m) {
    var anim = st.anim, id = SLIDES[st.slide].id, hoje = m.hoje;
    if (id === "geral") {
      if (m.est) graf("sp-est", { mini: true, anim: anim, cats: cats(m.est.serie, hoje), panels: [{ h: 1, layers: [{ t: "area", vals: col(m.est.serie, "c"), cor: C.laranja }] }] });
      if (m.fab) graf("sp-fab", { mini: true, anim: anim, cats: cats(m.fab.serie, hoje), panels: [{ h: 1, layers: [{ t: "area", vals: semHoje(m.fab.serie, "fech").vals, cor: C.laranja, fim: false }, { t: "line", vals: semHoje(m.fab.serie, "fech").ponte, cor: C.laranjaPalido, dash: "3 4", glow: false, w: 1.8 }, { t: "hline", v: m.fab.meta, cor: "#fff" }] }] });
      if (m.ag) graf("sp-ag", { mini: true, anim: anim, cats: cats(m.ag.serie, hoje), panels: [{ h: 1, layers: [{ t: "area", vals: col(m.ag.serie, "acEnt"), cor: C.laranja }, { t: "line", vals: col(m.ag.serie, "acProg"), cor: "#fff", dash: "5 6", glow: false, w: 1.6, fim: false }] }] });
      if (m.ger) {
        var s = m.ger.serie, shg = semHoje(s, "fech"), parg = [];
        s.forEach(function (x, i) { if (x.dia === hoje && hojeParcial()) parg.push(i); });
        var L1 = st.tipo === "candles" ? { t: "candle", o: col(s, "o"), h: col(s, "h"), l: col(s, "l"), c: col(s, "c"), nome: "Fábrica · aptos fechados", fmt: int, rotO: "Dia anterior", rotC: "Dia", parcial: parg } : { t: "area", vals: shg.vals, cor: C.laranja, nome: "Fábrica · aptos fechados", fmt: int, dots: s.length <= 16, fim: !shg.tem };
        var pg_ = st.tipo === "candles" || !shg.tem ? [] : [{ t: "line", vals: shg.ponte, cor: C.laranjaPalido, dash: "4 5", w: 2, glow: false, nome: "Fábrica hoje (dia em andamento)", fmt: int }];
        graf("g-geral", { anim: anim, cats: cats(s, hoje), titulo: "Ritmo diário", panels: [{ h: 1, fmt: axInt, fmt2: axInt, layers: [{ t: "bars", eixo2: true, series: [{ nome: "Agenda · aptos concluídos", vals: col(s, "ent"), cor: "#E8E8EE", grad: "b2", op: 0.55 }], fmt: int }, L1].concat(pg_, [metaLine(m.fab)]) }] });
      }
      var f = m.fab, a = m.ag, e = m.est;
      G.anel($("mt-fab"), { pct: f ? f.kpi.pctMeta : 0, anim: anim, rot: "Fábrica", centro: f && f.kpi.pctMeta != null ? pct(f.kpi.pctMeta, 0) : "—" });
      G.anel($("mt-ag"), { pct: a ? a.kpi.pctMes : 0, anim: anim, rot: "Agenda", centro: a && a.kpi.pctMes != null ? pct(a.kpi.pctMes, 0) : "—" });
      G.anel($("mt-est"), { pct: e && e.kpi.itens ? e.kpi.itensComSaldo / e.kpi.itens * 100 : 0, anim: anim, rot: "Estoque", centro: e && e.kpi.itens ? pct(e.kpi.itensComSaldo / e.kpi.itens * 100, 0) : "—" });
    } else if (id === "estoque" && m.est) {
      var se = m.est.serie, ct = cats(se, hoje);
      var main = st.tipo === "candles" ? { t: "candle", o: col(se, "o"), h: col(se, "h"), l: col(se, "l"), c: col(se, "c"), nome: "Valor em estoque", fmt: tipBRL, rotO: "Abertura", rotC: "Fechamento" } : { t: "area", vals: col(se, "c"), cor: C.laranja, nome: "Valor em estoque", fmt: tipBRL, dots: se.length <= 16 };
      graf("g-est", { anim: anim, cats: ct, panels: [{ h: 2.1, fmt: axBRL, livre: st.tipo === "candles", layers: [main] }, { h: 1, fmt: axBRL, titulo: "Entradas × saídas", layers: [{ t: "bars", series: [{ nome: "Entradas", vals: col(se, "ent"), grad: "b1", cor: C.laranjaClaro }, { nome: "Saídas", vals: col(se, "sai"), grad: "b2", cor: "#E8E8EE" }], fmt: tipBRL }] }] });
    } else if (id === "fabrica" && m.fab) {
      var sf = m.fab.serie, cf = cats(sf, hoje);
      var sh = semHoje(sf, "fech"), parc = [];
      sf.forEach(function (s, i) { if (s.hoje && hojeParcial()) parc.push(i); });
      var mf = st.tipo === "candles" ? { t: "candle", o: col(sf, "o"), h: col(sf, "h"), l: col(sf, "l"), c: col(sf, "c"), nome: "Aptos fechados", fmt: int, rotO: "Dia anterior", rotC: "Dia", parcial: parc } : { t: "area", vals: sh.vals, cor: C.laranja, nome: "Aptos fechados", fmt: int, dots: sf.length <= 16, fim: !sh.tem };
      var ponte = st.tipo === "candles" || !sh.tem ? [] : [{ t: "line", vals: sh.ponte, cor: C.laranjaPalido, dash: "4 5", w: 2, glow: false, nome: "Hoje (dia em andamento)", fmt: int }];
      graf("g-fab", { anim: anim, cats: cf, panels: [{ h: 1, fmt: axInt, layers: [mf].concat(ponte, [metaLine(m.fab)]) }] });
      var cu = m.fab.curva, ix = -1; cu.forEach(function (x, i) { if (x.real != null) ix = i; });
      var proj = cu.map(function (x, i) { if (i < ix) return null; if (i === ix) return x.real; var dias = 0; for (var j = ix + 1; j <= i; j++) if (P.ehUtil(cu[j].dia)) dias++; return Math.round(cu[ix].real + m.fab.kpi.media * dias); });
      graf("g-fab2", { anim: anim, cats: cats(cu, hoje), panels: [{ h: 1, fmt: axInt, layers: [{ t: "line", vals: col(cu, "meta"), cor: "#FFFFFF", dash: "7 6", w: 1.8, glow: false, nome: "Meta acumulada", fmt: int, fim: false }, ix >= 0 ? { t: "line", vals: proj, cor: C.laranjaPalido, dash: "3 6", w: 2, glow: false, nome: "Projeção", fmt: int, fim: false } : { t: "line", vals: [], cor: "#fff" }, { t: "area", vals: col(cu, "real"), cor: C.laranja, nome: "Acumulado real", fmt: int }] }] });
    } else if (id === "agenda" && m.ag) {
      var sa = m.ag.serie, ca = cats(sa, hoje);
      var ma = st.tipo === "candles" ? { t: "candle", o: col(sa, "o"), h: col(sa, "h"), l: col(sa, "l"), c: col(sa, "c"), nome: "Saldo em aberto", fmt: int, rotO: "Abertura", rotC: "Fechamento" } : null;
      graf("g-ag", { anim: anim, cats: ca, panels: [{ h: 1, fmt: axInt, livre: st.tipo === "candles", layers: ma ? [ma] : [{ t: "line", vals: col(sa, "acProg"), cor: "#FFFFFF", dash: "7 6", w: 1.8, glow: false, nome: "Programados (acum.)", fmt: int, fim: false }, { t: "area", vals: col(sa, "acEnt"), cor: C.laranja, nome: "Concluídos (acum.)", fmt: int, dots: sa.length <= 16 }] }] });
      graf("g-ag2", { anim: anim, cats: ca, panels: [{ h: 1, fmt: axInt, layers: [{ t: "bars", series: [{ nome: "Programados", vals: col(sa, "prog"), grad: "b1", cor: C.laranjaClaro }, { nome: "Concluídos", vals: col(sa, "ent"), grad: "b2", cor: "#E8E8EE" }], fmt: int }] }] });
    }
  }

  /* ---------- ciclo de desenho ---------- */
  var timerDes = 0;
  function agendar(forcar) {
    if (forcar) st.sig = "";
    if (timerDes) return;
    timerDes = setTimeout(function () { timerDes = 0; desenhar(); }, 60);
  }
  function conteudo(m, id) { return id === "geral" ? htmlGeral(m) : id === "estoque" ? htmlEstoque(m) : id === "fabrica" ? htmlFabrica(m) : htmlAgenda(m); }
  function desenhar() {
    if (!st.pronto) return;
    var m = modelos(), id = SLIDES[st.slide].id, el = $("sl-" + id);
    var w = el.clientWidth + "x" + el.clientHeight;
    var sig = JSON.stringify([id, st.periodo, st.tipo, m.hoje, w, st.erro, id === "geral" ? [m.est && m.est.kpi, m.fab && m.fab.kpi, m.ag && m.ag.kpi, m.est && m.est.serie, m.fab && m.fab.serie, m.ag && m.ag.serie] : id === "estoque" ? m.est : id === "fabrica" ? m.fab : m.ag]);
    if (sig === st.sig) return;
    st.sig = sig;
    el.innerHTML = conteudo(m, id);
    desenharGraficos(m);
    st.anim = false;
    document.body.setAttribute("data-ready", id);
    $("ap-atual").textContent = "Atualizado às " + horaSP() + (Object.keys(st.erro).some(function (k) { return st.erro[k]; }) ? " · parte dos dados sem resposta" : "");
    vivo();
    ligarPilares(el);
  }
  function ligarPilares(el) {
    Array.prototype.forEach.call(el.querySelectorAll("[data-ir]"), function (p) {
      p.onclick = function () { ir(+p.getAttribute("data-ir")); };
      p.onkeydown = function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ir(+p.getAttribute("data-ir")); } };
    });
  }

  /* ---------- navegação ---------- */
  function ir(i, manual) {
    i = (i + SLIDES.length) % SLIDES.length;
    var mudou = i !== st.slide;
    st.slide = i; st.anim = true; st.sig = "";
    Array.prototype.forEach.call(document.querySelectorAll(".ap-slide"), function (s, k) { s.classList.toggle("on", k === i); });
    Array.prototype.forEach.call(document.querySelectorAll("#ap-abas button"), function (b, k) { b.setAttribute("aria-selected", k === i ? "true" : "false"); });
    try { history.replaceState(null, "", location.pathname + location.search + "#" + SLIDES[i].id); } catch (e) {}
    st.restante = TV_MS; st.ultimaVolta = Date.now();
    agendar(true);
    if (manual) mostrarBarra();
  }
  function marcarSeg(grupo, attr, val) {
    Array.prototype.forEach.call(document.querySelectorAll("#" + grupo + " button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute(attr) === val ? "true" : "false"); });
  }
  function setPeriodo(p) { st.periodo = p; st.anim = true; marcarSeg("ap-periodo", "data-p", p); gravarPrefs(); agendar(true); }
  function setTipo(t) { st.tipo = t; st.anim = true; marcarSeg("ap-tipo", "data-t", t); gravarPrefs(); agendar(true); }
  function alternarTipo() { setTipo(st.tipo === "linhas" ? "candles" : "linhas"); }

  /* ---------- Tela cheia ---------- */
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function emCheia() { return !!(fsEl() || document.body.classList.contains("ap-quase-cheia")); }
  function atualizarFS() {
    var b = $("ap-fs"), on = emCheia();
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.textContent = on ? "⛶ Sair da tela cheia" : "⛶ Tela cheia";
    setTimeout(function () { agendar(true); }, 120);
  }
  function entrarFS() {
    var el = document.documentElement, p = el.requestFullscreen ? el.requestFullscreen() : (el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null);
    if (!p) document.body.classList.add("ap-quase-cheia");
    else if (p.catch) p.catch(function () { document.body.classList.add("ap-quase-cheia"); atualizarFS(); });
    atualizarFS();
  }
  function sairFS() {
    var s = document.exitFullscreen || document.webkitExitFullscreen;
    if (fsEl() && s) { var p = s.call(document); if (p && p.catch) p.catch(function () {}); }
    document.body.classList.remove("ap-quase-cheia");
    atualizarFS();
  }
  function alternarFS() { if (emCheia()) sairFS(); else entrarFS(); }

  /* ---------- Modo TV ---------- */
  var timerTV = 0, tHideBarra = 0, tIdle = 0;
  function mostrarBarra() {
    if (!st.tv) return;
    document.body.classList.add("ap-mostra"); document.body.classList.remove("ociosa");
    clearTimeout(tHideBarra); clearTimeout(tIdle);
    tHideBarra = setTimeout(function () { if (!document.activeElement || !$("ap-barra").contains(document.activeElement)) document.body.classList.remove("ap-mostra"); }, 3200);
    tIdle = setTimeout(function () { document.body.classList.add("ociosa"); }, 4500);
  }
  function aplicarTV(on) {
    st.tv = !!on;
    document.body.classList.toggle("tv", st.tv); document.documentElement.classList.toggle("tv", st.tv);
    var b = $("ap-tv"); b.setAttribute("aria-pressed", st.tv ? "true" : "false"); b.textContent = st.tv ? "▣ Sair do Modo TV" : "▣ Modo TV";
    $("ap-play").hidden = !st.tv;
    clearInterval(timerTV);
    st.pausa = false; atualizarPlay();
    st.restante = TV_MS; st.ultimaVolta = Date.now();
    if (st.tv) {
      timerTV = setInterval(tiquetaqueTV, 100);
      mostrarBarra();
    } else { document.body.classList.remove("ap-mostra", "ociosa"); barra(0); }
    setTimeout(function () { agendar(true); }, 120);
  }
  function barra(p) { var i = document.querySelector("#ap-prog i"); if (i) i.style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(1) + "%"; }
  function tiquetaqueTV() {
    if (st.pausa) { st.ultimaVolta = Date.now(); return; }
    var agora = Date.now(); st.restante -= agora - st.ultimaVolta; st.ultimaVolta = agora;
    barra(1 - st.restante / TV_MS);
    if (st.restante <= 0) { ir(st.slide + 1); }
  }
  function atualizarPlay() { var b = $("ap-play"); b.textContent = st.pausa ? "▶" : "❚❚"; b.setAttribute("aria-label", st.pausa ? "Continuar rotação" : "Pausar rotação"); b.setAttribute("aria-pressed", st.pausa ? "true" : "false"); }
  function alternarPausa() { if (!st.tv) return; st.pausa = !st.pausa; st.ultimaVolta = Date.now(); atualizarPlay(); }

  /* ---------- relógio ---------- */
  var fmtHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  var fmtHM = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  var fmtData = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  function horaSP() { return fmtHM.format(new Date()); }
  function relogio() {
    var d = new Date();
    var dt = fmtData.format(d); $("ap-hora").textContent = fmtHora.format(d); $("ap-data").textContent = dt.charAt(0).toUpperCase() + dt.slice(1);
    var h = P.hojeSP(d);
    if (st.hoje && h !== st.hoje) { st.sig = ""; agendar(true); }
    st.hoje = h;
  }

  /* ---------- eventos ---------- */
  function ligar() {
    $("ap-abas").addEventListener("click", function (ev) { var b = ev.target.closest("button[data-slide]"); if (b) ir(+b.getAttribute("data-slide"), true); });
    $("ap-periodo").addEventListener("click", function (ev) { var b = ev.target.closest("button[data-p]"); if (b) setPeriodo(b.getAttribute("data-p")); });
    $("ap-tipo").addEventListener("click", function (ev) { var b = ev.target.closest("button[data-t]"); if (b) setTipo(b.getAttribute("data-t")); });
    $("ap-tv").addEventListener("click", function () { aplicarTV(!st.tv); });
    $("ap-fs").addEventListener("click", alternarFS);
    $("ap-play").addEventListener("click", alternarPausa);
    $("ap-voltar").addEventListener("click", function () { ir(st.slide - 1, true); });
    $("ap-avancar").addEventListener("click", function () { ir(st.slide + 1, true); });
    document.addEventListener("fullscreenchange", atualizarFS); document.addEventListener("webkitfullscreenchange", atualizarFS);
    document.addEventListener("mousemove", mostrarBarra); document.addEventListener("touchstart", mostrarBarra, { passive: true });
    document.addEventListener("keydown", function (ev) {
      var t = ev.target && ev.target.tagName; if (/^(INPUT|TEXTAREA|SELECT)$/.test(t) || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var k = ev.key;
      if (k === "ArrowRight" || k === "PageDown") { ir(st.slide + 1, true); ev.preventDefault(); }
      else if (k === "ArrowLeft" || k === "PageUp") { ir(st.slide - 1, true); ev.preventDefault(); }
      else if (/^[1-4]$/.test(k)) ir(+k - 1, true);
      else if (k === "f" || k === "F") { alternarFS(); }
      else if (k === "t" || k === "T") { aplicarTV(!st.tv); }
      else if (k === "c" || k === "C") { alternarTipo(); }
      else if (k === " " && st.tv) { alternarPausa(); ev.preventDefault(); }
      else if (k === "Escape") { if (document.body.classList.contains("ap-quase-cheia") || fsEl()) sairFS(); else if (st.tv) aplicarTV(false); }
    });
    var rz = 0;
    function reajustar() { clearTimeout(rz); rz = setTimeout(function () { agendar(true); }, 140); }
    window.addEventListener("resize", reajustar);
    if (window.ResizeObserver) new ResizeObserver(reajustar).observe($("app"));
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") agendar(true); });
    setInterval(relogio, 1000); relogio();
    setInterval(function () { agendar(true); }, 5 * 60000); // refaz o dia e o "hoje" mesmo sem mudança nos dados
  }

  /* ---------- início ---------- */
  function iniciar() {
    document.documentElement.classList.add("ap");
    lerPrefs();
    marcarSeg("ap-periodo", "data-p", st.periodo); marcarSeg("ap-tipo", "data-t", st.tipo);
    ligar();
    HGI.aoEntrar(function (sessao) {
      if (sessao.papel !== "total") { HGI.mostrarBloqueio("apresentacao"); return; }
      document.body.classList.add("hgi-ok");
      HGI.montarChrome("apresentacao");
      st.pronto = true;
      ir(st.slide);
      if (st.querTV) aplicarTV(true);
      iniciarLeitura();
      agendar(true);
    });
  }
  iniciar();
})();
