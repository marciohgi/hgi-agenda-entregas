/* Relatório por líder (diretoria, papel total). SÓ LÊ: /producaoLideres/eventos (semana do dia escolhido, ao vivo),
   /producaoLideres/correcoes/{dia}, /lideres. Não grava nada e não toca em /entregas.
   Produtividade (regra única, repetida na tela): intervalo médio = (último − primeiro lançamento do dia) ÷ (n − 1);
   unidades por hora = 60 ÷ intervalo médio (min). Exige 2+ lançamentos e 10+ min entre o primeiro e o último; senão mostra "—".
   Média da semana = total da semana ÷ dias com lançamento (dias sem lançamento não entram). */
(function () {
  var L = window.HGILiderCalc;
  var app = document.getElementById("app");
  var NOMES = ["Fabielly", "Jhonas", "Abiner", "Abimael"];
  var DIAS_ROT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  var st = { dia: "", porDia: {}, corr: {}, lideres: {}, filtro: "todos", off: [], upd: 0, erro: false, f: { lider: "", obra: "", un: "" }, pronto: false };

  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function z(n) { return (n < 10 ? "0" : "") + n; }
  function sp(ts) { return new Date(+ts - 3 * 3600000); }
  function hms(ts) { if (!ts) return "—"; var d = sp(ts); return z(d.getUTCHours()) + ":" + z(d.getUTCMinutes()) + ":" + z(d.getUTCSeconds()); }
  function dataBR(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4); }
  function curta(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }
  function hoje() { return L.diaSP(Date.now()); }
  function db(p) { return firebase.database().ref(p); }
  function mmss(ms) { if (ms == null) return "—"; var s = Math.round(ms / 1000); return z(Math.floor(s / 60)) + ":" + z(s % 60); }
  function dec(n, c) { return n == null ? "—" : String(Math.round(n * Math.pow(10, c)) / Math.pow(10, c)).replace(".", ","); }
  function un(n, u) { return n + " " + L.rotuloUnidade(u, n); }
  function eventosDoDia() { return st.porDia[st.dia] || {}; }
  function semana() { return L.semanaDe(st.dia); }
  function ehHoje() { return st.dia === hoje(); }

  function ouvir() {
    st.off.splice(0).forEach(function (f) { try { f(); } catch (e) {} });
    var w = semana();
    st.porDia = {}; st.corr = {};
    var r1 = db("producaoLideres/eventos").orderByKey().startAt(w[0]).endAt(w[6]);
    var f1 = r1.on("value", function (s) { st.porDia = s.val() || {}; st.erro = false; st.upd = Date.now(); st.pronto = true; pintar(); },
      function () { st.erro = true; st.pronto = true; pintar(); });
    st.off.push(function () { r1.off("value", f1); });
    var r2 = db("producaoLideres/correcoes/" + st.dia);
    var f2 = r2.on("value", function (s) { st.corr = s.val() || {}; pintar(); }, function () { st.corr = {}; });
    st.off.push(function () { r2.off("value", f2); });
  }
  function ouvirLideres() {
    var r = db("lideres");
    var f = r.on("value", function (s) { st.lideres = s.val() || {}; pintar(); }, function () {});
    (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { r.off("value", f); st.off.splice(0).forEach(function (x) { try { x(); } catch (e) {} }); });
  }
  function uidDe(nome) {
    var ks = Object.keys(st.lideres || {});
    for (var i = 0; i < ks.length; i++) { var p = st.lideres[ks[i]] || {}; if (p.equipe === nome || p.nome === nome) return ks[i]; }
    return "";
  }

  /* ---------- gráfico de linhas em SVG (leve, sem biblioteca) ---------- */
  function linhas(o) {
    var W = 680, H = 270, pl = 38, pr = 26, pt = 14, pb = 30, iw = W - pl - pr, ih = H - pt - pb;
    var max = 0;
    o.series.forEach(function (s) { s.valores.forEach(function (v) { if (v > max) max = v; }); });
    var passo = max <= 5 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : max <= 100 ? 20 : 50;
    var ymax = Math.max(passo * 4, Math.ceil(max / passo) * passo);
    var n = o.labels.length;
    function X(i) { return pl + (n > 1 ? i / (n - 1) * iw : iw / 2); }
    function Y(v) { return pt + ih - v / ymax * ih; }
    var s = '<svg class="rl-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.titulo) + '">';
    for (var t = 0; t <= ymax; t += passo) {
      s += '<line class="grade" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(t) + '" y2="' + Y(t) + '"/><text x="' + (pl - 6) + '" y="' + (Y(t) + 4) + '" text-anchor="end">' + t + "</text>";
    }
    var salto = Math.ceil(n / 12);
    o.labels.forEach(function (l, i) { if (i % salto === 0 || i === n - 1) s += '<text x="' + X(i) + '" y="' + (H - 9) + '" text-anchor="middle">' + esc(l) + "</text>"; });
    s += '<line class="eixo" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>';
    o.series.forEach(function (se, k) {
      var pts = [];
      se.valores.forEach(function (v, i) { if (v != null) pts.push([X(i), Y(v), v, i]); });
      if (!pts.length) return;
      s += '<path class="rl-linha s' + (k % 5) + '" d="' + pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ") + '"/>';
      pts.forEach(function (p) { s += '<circle class="rl-pt s' + (k % 5) + '" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.4"><title>' + esc(se.nome + " · " + o.labels[p[3]] + ": " + p[2]) + "</title></circle>"; });
    });
    return s + "</svg>";
  }
  function legenda(nomes) {
    return '<div class="rl-leg">' + nomes.map(function (nm, k) {
      return '<span><svg viewBox="0 0 30 10"><line class="rl-linha s' + (k % 5) + '" x1="2" x2="28" y1="5" y2="5"/></svg>' + esc(nm) + "</span>";
    }).join("") + "</div>";
  }
  function toggle() {
    return '<div class="rl-toggle" role="group" aria-label="Unidade nos gráficos">' + [["todos", "Todos"], ["hall", "Halls"], ["apartamento", "Apartamentos"]].map(function (x) {
      return '<button type="button" class="rl-btn" data-filtro="' + x[0] + '" aria-pressed="' + (st.filtro === x[0] ? "true" : "false") + '">' + x[1] + "</button>";
    }).join("") + "</div>";
  }

  /* ---------- cálculo da tela ---------- */
  function calculo() {
    var evs = eventosDoDia();
    var rd = L.relatorioDia(evs, NOMES);
    var dias = semana();
    var sem = L.totaisSemana(st.porDia, dias, rd.map(function (x) { return x.equipe; }));
    rd.forEach(function (x) { x.sem = L.mediaSemana(sem[x.equipe] || {}, "todos"); x.semH = L.mediaSemana(sem[x.equipe] || {}, "hall").total; x.semA = L.mediaSemana(sem[x.equipe] || {}, "apartamento").total; });
    /* ranking do dia: total decrescente, empate divide a posição */
    var ord = rd.slice().sort(function (a, b) { return (b.total - a.total) || (NOMES.indexOf(a.equipe) < 0 ? 99 : NOMES.indexOf(a.equipe)) - (NOMES.indexOf(b.equipe) < 0 ? 99 : NOMES.indexOf(b.equipe)); });
    var pos = 0, ant = null;
    ord.forEach(function (x, i) { if (x.total !== ant) { pos = i + 1; ant = x.total; } x.rank = x.total > 0 ? pos : 0; });
    return { rd: ord, sem: sem, dias: dias, evs: evs };
  }
  function obraAtual(x) {
    if (ehHoje()) {
      var uid = uidDe(x.equipe), p = uid && st.lideres[uid];
      if (p && p.obra && p.obra.nome) return { nome: p.obra.nome, rot: "Obra agora" };
    }
    if (x.ultimoObra) return { nome: x.ultimoObra, rot: ehHoje() ? "Última obra lançada" : "Última obra do dia" };
    return { nome: "—", rot: ehHoje() ? "Obra agora" : "Obra" };
  }

  /* ---------- seções ---------- */
  function barra() {
    var d = semana();
    var h = '<div class="rl-barra"><div class="rl-live"><span><i class="rl-ponto' + (st.erro ? " off" : "") + '" id="rl-ponto"></i><b>' + (st.erro ? "Sem leitura" : "Ao vivo") + '</b> · atualizado <b id="rl-upd">' + (st.upd ? hms(st.upd) : "—") + '</b> · agora <span id="rl-now">' + hms(Date.now()) + "</span></span>";
    h += '<span>Semana de segunda ' + curta(d[0]) + " a domingo " + dataBR(d[6]) + "</span></div>";
    h += '<label>Dia<input type="date" id="rl-dia" value="' + esc(st.dia) + '"></label>';
    h += '<div class="rl-acoes"><button type="button" class="rl-btn" id="rl-ant">‹ Semana</button><button type="button" class="rl-btn" id="rl-hoje">Hoje</button><button type="button" class="rl-btn" id="rl-prox">Semana ›</button></div>';
    h += '<div class="rl-acoes"><button type="button" class="rl-btn pri" id="rl-csv">Baixar CSV</button><button type="button" class="rl-btn" id="rl-print">Imprimir / PDF</button><a class="rl-btn" href="correcao.html">Correção</a><a class="rl-btn" href="producao-painel.html">Velocímetros</a><a class="rl-btn" href="painel-setores.html">Fábrica</a></div></div>';
    return h;
  }
  function cartoes(c) {
    var h = '<section class="rl-sec"><h2>Por líder <small>' + (ehHoje() ? "hoje" : dataBR(st.dia)) + " · ranking pelo total do dia</small></h2><div class=\"rl-cards\">";
    c.rd.forEach(function (x) {
      var o = obraAtual(x);
      h += '<article class="rl-card"><h3>' + esc(x.equipe) + '</h3><span class="rl-pos' + (x.rank ? "" : " sem") + '">' + (x.rank ? x.rank + "º" : "—") + "</span>";
      h += '<p class="rl-obra">' + esc(o.rot) + ": <b>" + esc(o.nome) + "</b></p>";
      h += '<div class="rl-grande"><div class="rl-num"><b>' + x.total + "</b><span>unidades no dia</span></div><div class=\"rl-num\"><b>" + x.halls + "</b><span>" + L.rotuloUnidade("hall", x.halls) + '</span></div><div class="rl-num"><b>' + x.aptos + "</b><span>" + L.rotuloUnidade("apartamento", x.aptos) + "</span></div></div>";
      if (!x.total) { h += '<p class="rl-vazio">Nenhum lançamento neste dia.</p>'; }
      else {
        h += "<dl><dt>Primeiro lançamento</dt><dd>" + hms(x.primeiro) + "</dd><dt>Último lançamento</dt><dd>" + hms(x.ultimo) + "</dd>";
        h += "<dt>Intervalo médio</dt><dd>" + (x.intervaloMs != null ? mmss(x.intervaloMs) + " min" : "—") + "</dd>";
        h += "<dt>Unidades por hora</dt><dd>" + (x.porHora != null ? dec(x.porHora, 1) : "—") + "</dd></dl>";
        if (x.porHora == null) h += '<p class="rl-regra">Produtividade precisa de 2+ lançamentos e 10+ min entre o primeiro e o último.</p>';
      }
      h += '<dl style="margin-top:8px;border-top:1px solid #2a2a2a;padding-top:8px"><dt>Semana (total)</dt><dd>' + x.sem.total + " (" + x.semH + " h · " + x.semA + " a)</dd><dt>Dias com lançamento</dt><dd>" + x.sem.dias + "</dd><dt>Média por dia</dt><dd>" + dec(x.sem.media, 1) + "</dd></dl></article>";
    });
    return h + "</div></section>";
  }
  function grafDia(c) {
    var h = '<section class="rl-sec"><div class="rl-graf-cab"><h2 style="flex:1;margin:0">Acumulado no dia, por hora <small>' + dataBR(st.dia) + "</small></h2>" + toggle() + "</div>";
    var total = c.rd.reduce(function (a, x) { return a + x.total; }, 0);
    if (!total) return h + '<p class="rl-vazio">Nenhum lançamento neste dia.</p></section>';
    var primeiros = [], ultimos = [];
    c.rd.forEach(function (x) { if (x.primeiro) { primeiros.push(L.horaDecimalSP(x.primeiro)); ultimos.push(L.horaDecimalSP(x.ultimo)); } });
    var h0 = Math.min(6, Math.floor(Math.min.apply(null, primeiros))), h1 = Math.max(18, Math.ceil(Math.max.apply(null, ultimos)));
    var agora = ehHoje() ? L.horaDecimalSP(Date.now()) : null;
    var nomes = c.rd.map(function (x) { return x.equipe; }).filter(function (n, i) { return c.rd[i].total > 0 || NOMES.indexOf(n) >= 0; });
    var porL = {};
    Object.keys(c.evs).forEach(function (k) { var e = c.evs[k]; if (!e || !(Number(e.qtd) > 0)) return; (porL[e.equipe] = porL[e.equipe] || []).push({ ts: +e.ts, unidade: e.unidade, qtd: Number(e.qtd) }); });
    var series = nomes.map(function (nm) { var a = L.acumuladoPorHora(porL[nm] || [], h0, h1, st.filtro, agora); return { nome: nm, valores: a.valores, horas: a.horas }; });
    var labels = []; for (var i = h0; i <= h1; i++) labels.push(i + "h");
    series.forEach(function (s) { while (s.valores.length < labels.length) s.valores.push(null); });
    return h + linhas({ titulo: "Acumulado por hora", labels: labels, series: series }) + legenda(nomes) + '<p class="rl-regra">Cada ponto é o total acumulado até o fim da hora indicada (horário de Brasília).' + (agora != null ? " O gráfico para na hora atual." : "") + "</p></section>";
  }
  function grafSemana(c) {
    var h = '<section class="rl-sec"><div class="rl-graf-cab"><h2 style="flex:1;margin:0">Total por dia na semana <small>' + curta(c.dias[0]) + " a " + dataBR(c.dias[6]) + "</small></h2>" + toggle() + "</div>";
    var nomes = c.rd.map(function (x) { return x.equipe; });
    var limite = c.dias[6] >= hoje() && c.dias[0] <= hoje() ? hoje() : c.dias[6];
    var tem = false;
    var series = nomes.map(function (nm) {
      var v = c.dias.map(function (d) {
        if (d > limite) return null;
        var x = (c.sem[nm] || {})[d]; var q = x ? (st.filtro === "hall" ? x.halls : st.filtro === "apartamento" ? x.aptos : x.total) : 0;
        if (q) tem = true; return q;
      });
      return { nome: nm, valores: v };
    });
    if (!tem) return h + '<p class="rl-vazio">Nenhum lançamento nesta semana' + (st.filtro !== "todos" ? " para esta unidade" : "") + ".</p></section>";
    var labels = c.dias.map(function (d, i) { return DIAS_ROT[i] + " " + curta(d); });
    return h + linhas({ titulo: "Total por dia", labels: labels, series: series }) + legenda(nomes) + '<p class="rl-regra">Dias sem lançamento aparecem como 0; dias futuros ficam em branco. A média por dia só conta dias com lançamento.</p></section>';
  }
  function marcas() {
    var m = {}, ex = [];
    Object.keys(st.corr || {}).forEach(function (k) {
      var c = st.corr[k] || {};
      if (c.tipo === "inclusao" && c.eventoId) m[c.eventoId] = "ajuste manual · " + (c.porNome || "diretoria") + " " + hms(c.em);
      if (c.tipo === "exclusao" && c.evento) ex.push({ id: "x" + k, ts: +c.evento.ts || 0, equipe: String(c.evento.equipe || "?"), obra: c.evento.obra || c.evento.obraId || "?", unidade: c.evento.unidade === "hall" ? "hall" : "apartamento", apagado: true, marca: "apagado · " + (c.porNome || "diretoria") + " " + hms(c.em) });
    });
    return { m: m, ex: ex };
  }
  function linhasTabela(c) {
    var mk = marcas();
    var lista = L.listaLancamentos(c.evs, mk.m).concat(mk.ex).sort(function (a, b) { return b.ts - a.ts; });
    return lista;
  }
  function opcoes(sel, valores, atual, rot) {
    var h = '<option value="">' + rot + "</option>";
    valores.forEach(function (v) { h += '<option value="' + esc(v) + '"' + (v === atual ? " selected" : "") + ">" + esc(v) + "</option>"; });
    sel.innerHTML = h;
  }
  function tabela(c) {
    var lista = linhasTabela(c);
    var lids = [], obs = [];
    lista.forEach(function (x) { if (lids.indexOf(x.equipe) < 0) lids.push(x.equipe); if (obs.indexOf(x.obra) < 0) obs.push(x.obra); });
    lids.sort(function (a, b) { return a.localeCompare(b, "pt"); }); obs.sort(function (a, b) { return a.localeCompare(b, "pt"); });
    var sl = document.getElementById("rl-f-lider"), so = document.getElementById("rl-f-obra");
    if (lids.indexOf(st.f.lider) < 0) st.f.lider = ""; if (obs.indexOf(st.f.obra) < 0) st.f.obra = "";
    opcoes(sl, lids, st.f.lider, "Todos"); opcoes(so, obs, st.f.obra, "Todas");
    var f = lista.filter(function (x) { return (!st.f.lider || x.equipe === st.f.lider) && (!st.f.obra || x.obra === st.f.obra) && (!st.f.un || x.unidade === st.f.un); });
    var h;
    if (!lista.length) h = '<p class="rl-vazio">Nenhum lançamento neste dia.</p>';
    else if (!f.length) h = '<p class="rl-vazio">Nenhum lançamento com este filtro.</p>';
    else {
      h = '<div class="rl-rolagem"><table class="rl-tab"><thead><tr><th>Hora</th><th>Líder</th><th>Obra</th><th>Unidade</th><th>Observação</th></tr></thead><tbody>';
      f.slice(0, 600).forEach(function (x) {
        h += '<tr' + (x.apagado ? ' class="apagado"' : "") + "><td>" + hms(x.ts) + "</td><td>" + esc(x.equipe) + "</td><td>" + esc(x.obra) + '</td><td class="' + (x.unidade === "hall" ? "rl-un-hall" : "") + '">' + x.unidade + '</td><td class="tag">' + (x.marca ? '<span class="rl-tag">' + esc(x.marca) + "</span>" : "") + "</td></tr>";
      });
      h += "</tbody></table></div>" + (f.length > 600 ? '<p class="rl-regra">Mostrando os 600 mais recentes. O CSV leva todos.</p>' : "");
    }
    document.getElementById("rl-tab").innerHTML = h;
    document.getElementById("rl-tab-n").textContent = lista.length ? "(" + f.length + " de " + lista.length + ")" : "";
  }
  function porObra(c) {
    var obras = {}, nomes = c.rd.filter(function (x) { return x.total > 0; }).map(function (x) { return x.equipe; });
    c.rd.forEach(function (x) { Object.keys(x.obras).forEach(function (o) { (obras[o] = obras[o] || {})[x.equipe] = x.obras[o]; }); });
    var ks = Object.keys(obras).sort(function (a, b) { return a.localeCompare(b, "pt"); });
    if (!ks.length) return '<p class="rl-vazio">Nenhum lançamento neste dia.</p>';
    var h = '<div class="rl-rolagem"><table class="rl-tab"><thead><tr><th>Obra</th>' + nomes.map(function (n) { return '<th class="n">' + esc(n) + "</th>"; }).join("") + '<th class="n">Total</th></tr></thead><tbody>';
    ks.forEach(function (o) {
      var tot = 0;
      h += "<tr><td>" + esc(o) + "</td>";
      nomes.forEach(function (n) { var x = obras[o][n]; if (x) { tot += x.halls + x.aptos; h += '<td class="n">' + x.halls + " h · " + x.aptos + " a</td>"; } else h += '<td class="n">—</td>'; });
      h += '<td class="n"><b>' + tot + "</b></td></tr>";
    });
    return h + "</tbody></table></div><p class=\"rl-regra\">h = halls · a = apartamentos.</p>";
  }

  function pintar() {
    if (!st.montado) return;
    var c = calculo();
    var ae = document.activeElement;
    if (ae && ae.id === "rl-dia") { var u = document.getElementById("rl-upd"); if (u) u.textContent = st.upd ? hms(st.upd) : "—"; }
    else { document.getElementById("rl-barra").innerHTML = barra(); ligarBarra(); }
    document.getElementById("rl-cards").innerHTML = cartoes(c);
    document.getElementById("rl-g-dia").innerHTML = grafDia(c);
    document.getElementById("rl-g-sem").innerHTML = grafSemana(c);
    tabela(c);
    document.getElementById("rl-obras").innerHTML = porObra(c);
    ligarToggles();
  }
  function ligarToggles() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-filtro]"), function (b) {
      b.onclick = function () { st.filtro = b.getAttribute("data-filtro"); pintar(); };
    });
  }
  function trocarDia(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    var mudouSemana = semana()[0] !== L.semanaDe(iso)[0];
    st.dia = iso;
    if (mudouSemana || true) ouvir();
    pintar();
  }
  function ligarBarra() {
    var d = document.getElementById("rl-dia");
    d.onchange = function () { trocarDia(d.value); };
    document.getElementById("rl-ant").onclick = function () { trocarDia(L.somarDiasIso(st.dia, -7)); };
    document.getElementById("rl-prox").onclick = function () { trocarDia(L.somarDiasIso(st.dia, 7)); };
    document.getElementById("rl-hoje").onclick = function () { trocarDia(hoje()); };
    document.getElementById("rl-csv").onclick = baixarCsv;
    document.getElementById("rl-print").onclick = function () { window.print(); };
  }

  function baixarCsv() {
    var c = calculo(), q = L.csvLinha, out = [];
    out.push(q(["Relatório por líder", "Dia", dataBR(st.dia), "Semana", dataBR(c.dias[0]) + " a " + dataBR(c.dias[6])]));
    out.push(q(["Regra", "Intervalo médio = (último − primeiro) ÷ (n − 1); unidades/hora = 60 ÷ intervalo médio em min; exige 2+ lançamentos e 10+ min; média da semana = total ÷ dias com lançamento"]));
    out.push("");
    out.push(q(["Líder", "Posição", "Halls", "Apartamentos", "Total", "Primeiro", "Último", "Intervalo médio (min:seg)", "Unidades por hora", "Total da semana", "Dias com lançamento", "Média por dia"]));
    c.rd.forEach(function (x) { out.push(q([x.equipe, x.rank || "", x.halls, x.aptos, x.total, x.primeiro ? hms(x.primeiro) : "", x.ultimo ? hms(x.ultimo) : "", x.intervaloMs != null ? mmss(x.intervaloMs) : "", x.porHora != null ? dec(x.porHora, 1) : "", x.sem.total, x.sem.dias, x.sem.media != null ? dec(x.sem.media, 1) : ""])); });
    out.push("");
    out.push(q(["Total por dia da semana", "Líder"].concat(c.dias.map(dataBR))));
    c.rd.forEach(function (x) { out.push(q(["Total", x.equipe].concat(c.dias.map(function (d) { var v = (c.sem[x.equipe] || {})[d]; return v ? v.total : 0; })))); });
    out.push("");
    out.push(q(["Data", "Hora", "Líder", "Obra", "Unidade", "Observação"]));
    linhasTabela(c).forEach(function (x) { out.push(q([dataBR(st.dia), hms(x.ts), x.equipe, x.obra, x.unidade, x.marca])); });
    var blob = new Blob(["\ufeff" + out.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "relatorio-lideres-" + st.dia + ".csv";
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function montar() {
    app.innerHTML = '<div id="rl-barra"></div><div id="rl-cards"></div><div id="rl-g-dia"></div><div id="rl-g-sem"></div>' +
      '<section class="rl-sec"><h2>Lançamentos do dia <small id="rl-tab-n"></small></h2><div class="rl-filtros"><label>Líder<select id="rl-f-lider"></select></label><label>Obra<select id="rl-f-obra"></select></label><label>Unidade<select id="rl-f-un"><option value="">Todas</option><option value="hall">Hall</option><option value="apartamento">Apartamento</option></select></label></div><div id="rl-tab"></div>' +
      '<p class="rl-regra">Mais recente primeiro. Lançamentos feitos pela diretoria aparecem como “ajuste manual”; os apagados aparecem riscados (vêm de /producaoLideres/correcoes).</p></section>' +
      '<section class="rl-sec"><h2>Resumo por obra <small>unidades por líder no dia</small></h2><div id="rl-obras"></div></section>' +
      '<section class="rl-sec"><h2>Como os números são calculados</h2><p class="rl-regra" style="font-size:14px"><b>Produtividade:</b> intervalo médio entre lançamentos = (último − primeiro lançamento do dia) ÷ (n − 1); unidades por hora = 60 ÷ intervalo médio em minutos. Só aparece com 2 ou mais lançamentos e pelo menos 10 minutos entre o primeiro e o último, para um toque seguido não virar “taxa” falsa. Pausas (almoço) entram no intervalo.<br><b>Semana:</b> segunda a domingo. Média por dia = total da semana ÷ dias com lançamento (dia sem lançamento não entra).<br><b>Ranking:</b> pelo total de unidades (halls + apartamentos) do dia escolhido; empate divide a posição.<br><b>Origem:</b> toques dos líderes no celular, lidos ao vivo do banco. Nada é estimado; sem lançamento aparece vazio.</p></section>';
    document.getElementById("rl-f-lider").onchange = function (e) { st.f.lider = e.target.value; pintar(); };
    document.getElementById("rl-f-obra").onchange = function (e) { st.f.obra = e.target.value; pintar(); };
    document.getElementById("rl-f-un").onchange = function (e) { st.f.un = e.target.value; pintar(); };
    st.montado = true;
  }

  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") { HGI.mostrarBloqueio("relatorio-lideres"); return; }
    if (window.HGIKitsProduzidos) window.HGIKitsProduzidos.botao(document.getElementById("kp-lugar"), "kp-abrir-dir"); /* Relatório: kits produzidos por mês/período (16/12) */
    document.body.classList.add("hgi-ok");
    HGI.montarChrome("relatorio-lideres");
    st.dia = hoje();
    montar();
    ouvirLideres();
    ouvir();
    pintar();
    setInterval(function () {
      var n = document.getElementById("rl-now"); if (n) n.textContent = hms(Date.now());
    }, 1000);
    setInterval(function () { if (ehHoje()) { if (st.dia !== hoje()) st.dia = hoje(); pintar(); } }, 60000);
  });
})();
