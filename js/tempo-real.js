/* Lançamentos em tempo real (tempo-real.html) · só diretoria (papel total) · só leitura.
   Lê ao vivo: /producaoSetores/eventos/{dia} (corte, integração, acabamento, qualidade), /producaoLideres/eventos/{dia} (fechamento),
   /producaoLideres/correcoes/{dia} (ajustes e exclusões da diretoria), /lideres e /setores (nome de quem lançou).
   Não grava nada e não toca em /entregas nem em /producao (Financeiro). Interno: não aparece no Modo TV do painel. */
(function () {
  var S = window.HGISetorCalc;
  var app = document.getElementById("app");
  var st = { dia: "", setorEv: {}, lidEv: {}, corr: {}, lideres: {}, setores: {}, off: [], upd: 0, erro: false, pronto: { s: false, l: false },
    f: { setor: "", pessoa: "", obra: "", tipo: "" }, vistos: null, novos: {}, conectado: true, seguirHoje: true, mostrarTeste: false };

  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function db(p) { return firebase.database().ref(p); }
  function z(n) { return (n < 10 ? "0" : "") + n; }
  function sp(ts) { return new Date(+ts - 3 * 3600000); }
  function hms(ts) { var d = sp(ts); return z(d.getUTCHours()) + ":" + z(d.getUTCMinutes()) + ":" + z(d.getUTCSeconds()); }
  function dataHora(ts) { var d = sp(ts); return z(d.getUTCDate()) + "/" + z(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear() + " " + hms(ts); }
  function hoje() { return S.diaSP(Date.now()); }
  function ehTeste(n) { return /^teste/i.test(String(n || "")); }
  function plural(n, a, b) { return n + " " + (n === 1 ? a : b); }
  function haQuanto(ts) {
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return "há " + s + " s";
    var m = Math.round(s / 60); if (m < 60) return "há " + m + " min";
    return "há " + Math.floor(m / 60) + " h " + z(m % 60) + " min";
  }

  function ouvirDia() {
    st.off.splice(0).forEach(function (f) { try { f(); } catch (e) {} });
    st.setorEv = {}; st.lidEv = {}; st.corr = {}; st.pronto = { s: false, l: false }; st.vistos = null; st.novos = {};
    function liga(path, cb, errCb) {
      var r = db(path), fn = r.on("value", cb, errCb || function () {});
      st.off.push(function () { r.off("value", fn); });
    }
    function ligaJanela(path, ini, cb) {
      var r = db(path).orderByKey().startAt(ini), fn = r.on("value", cb, function () {});
      st.off.push(function () { r.off("value", fn); });
    }
    liga("producaoSetores/eventos/" + st.dia, function (x) { st.setorEv = x.val() || {}; st.erro = false; st.upd = Date.now(); st.pronto.s = true; pintar(); }, function () { st.erro = true; st.pronto.s = true; pintar(); });
    liga("producaoLideres/eventos/" + st.dia, function (x) { st.lidEv = x.val() || {}; st.upd = Date.now(); st.pronto.l = true; pintar(); }, function () { st.pronto.l = true; pintar(); });
    var ini = S.diaSP(Date.now() - 90 * 86400000);
    ligaJanela("producaoSetores/eventos", ini, function (x) { st.cadSet = x.val() || {}; pintar(); });
    ligaJanela("producaoLideres/eventos", ini, function (x) { st.cadFech = x.val() || {}; pintar(); });
    liga("producaoLideres/correcoes/" + st.dia, function (x) { st.corr = x.val() || {}; pintar(); }, function () { st.corr = {}; pintar(); });
    ligaJanela("producaoSetores/ajustes", ini, function (x) { st.cadAj = x.val() || {}; pintar(); });
  }
  function ouvirFixos() {
    [["lideres", "lideres"], ["setores", "setores"]].forEach(function (r) {
      var ref = db(r[0]), fn = ref.on("value", function (x) { st[r[1]] = x.val() || {}; pintar(); }, function () {});
      (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { ref.off("value", fn); });
    });
    (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { st.off.splice(0).forEach(function (f) { try { f(); } catch (e) {} }); });
  }

  /* ---------- linhas do feed ---------- */
  function nomeSetor(id) { var d = S.setorDef(id); return d ? d.nome : id; }
  function linhas() {
    st._clHalls = S.classificarHallsAcabamento({ fechamento: st.cadFech || st.lidEv, setores: st.cadSet || { t: st.setorEv }, ajustes: st.cadAj });
    var rows = [];
    var manual = {}, apagados = [];
    Object.keys(st.corr || {}).forEach(function (k) {
      var c = st.corr[k]; if (!c) return;
      if (c.tipo === "inclusao" && c.eventoId) manual[c.eventoId] = c.porNome || "diretoria";
      if (c.tipo === "exclusao" && c.evento) apagados.push(c);
    });
    Object.keys(st.setorEv || {}).forEach(function (k) {
      var e = st.setorEv[k]; if (!e || !(+e.ts > 0)) return;
      var p = st.setores[e.uid] || {};
      var r = { id: k, ts: +e.ts, setor: e.setor, pessoa: e.nome || p.nome || "(sem nome)", obra: e.obra || "", qtd: Number(e.qtd) || 0, tipo: "", detalhe: [] };
      if (e.tipo === "inicio") { r.tipo = "início de planilha"; r.cat = "corte"; r.detalhe.push("finais " + (e.finais || "—") + " · " + plural(+e.paginas || 0, "página", "páginas")); r.qtd = 0; }
      else if (e.tipo === "pagina") { r.tipo = "página"; r.cat = "corte"; r.qtd = 1; r.detalhe.push("pág " + e.pagina + " de " + e.paginas + (e.finais ? " · finais " + e.finais : "")); }
      else if (e.tipo === "fim") { r.tipo = "fim da planilha"; r.cat = "corte"; r.qtd = 1; r.detalhe.push("pág " + e.pagina + " de " + e.paginas + (e.finais ? " · finais " + e.finais : "")); }
      else if (e.tipo === "inspecao") { r.tipo = e.unidade === "hall" ? "hall (avaliação)" : "imóvel (avaliação)"; r.cat = "avaliacao"; r.detalhe.push(e.retrabalho ? "com retrabalho" : "sem retrabalho", e.erros ? plural(e.erros, "erro", "erros") : "sem erro"); if (e.peso != null) r.detalhe.push(String(e.peso).replace(".", ",") + " kg"); }
      else {
        var acab = e.setor === "acabamento";
        var cl = st._clHalls && e.unidade === "hall" && acab ? st._clHalls.porId[k] : "";
        if (acab && e.unidade === "hall" && cl === "direto") { r.tipo = "hall direto (acabamento)"; r.cat = "hall-direto"; }
        else { r.tipo = e.unidade === "hall" ? "hall" : (acab ? "imóvel" : "laje"); r.cat = e.unidade === "hall" ? "hall" : (acab ? "imovel" : "laje"); }
        if (e.finais) r.detalhe.push("finais " + e.finais);
      }
      rows.push(r);
    });
    Object.keys(st.lidEv || {}).forEach(function (k) {
      var e = st.lidEv[k]; if (!e || !(+e.ts > 0)) return;
      var l = st.lideres[e.uid] || {};
      var r = { id: k, ts: +e.ts, setor: "fechamento", pessoa: l.nome || e.equipe || "(sem nome)", obra: e.obra || "", qtd: Number(e.qtd) || 1, tipo: e.unidade === "hall" ? "hall" : "apartamento", cat: e.unidade === "hall" ? "hall" : "apto", detalhe: [] };
      if (e.equipe && l.nome && e.equipe !== l.nome) r.detalhe.push("equipe " + e.equipe);
      if (manual[k]) { r.manual = manual[k]; r.detalhe.push("ajuste manual da diretoria (" + manual[k] + ")"); }
      rows.push(r);
    });
    apagados.forEach(function (c, i) {
      var e = c.evento;
      rows.push({ id: "apag" + i, ts: +e.ts || +c.em, setor: "fechamento", pessoa: e.equipe || "(sem nome)", obra: e.obra || "", qtd: Number(e.qtd) || 1, tipo: e.unidade === "hall" ? "hall" : "apartamento", cat: e.unidade === "hall" ? "hall" : "apto", apagado: true, detalhe: ["apagado por " + (c.porNome || "diretoria") + " às " + hms(c.em)] });
    });
    /* correções de quantidade (fechado/acabado/revisado) feitas neste dia */
    S.ajustesValidos(st.cadAj).forEach(function (a) {
      if ((a.dia || S.diaSP(a.ts)) !== st.dia) return;
      var rot = { fechado: "fechado", acabado: "acabado", revisado: "avaliado" }[a.etapa];
      rows.push({ id: "aj" + a.id, ts: +a.ts, setor: a.etapa === "fechado" ? "fechamento" : (a.etapa === "acabado" ? "acabamento" : "qualidade"), pessoa: a.nome || "(sem nome)", obra: a.obra || "",
        qtd: a.delta, tipo: "correção de quantidade (" + rot + ")", cat: "correcao", correcao: true,
        detalhe: [S.textoAjuste(a), a.motivo ? "motivo: " + a.motivo : ""].filter(Boolean) });
    });
    if (!st.mostrarTeste) rows = rows.filter(function (r) { return !ehTeste(r.pessoa); });
    rows.sort(function (a, b) { return b.ts - a.ts || (a.id < b.id ? 1 : -1); });
    return rows;
  }
  var CATS = [["", "Todos"], ["apto", "Apartamentos (fechamento)"], ["imovel", "Imóveis (acabamento)"], ["laje", "Lajes (integração)"], ["hall", "Halls (fechamento e etapa)"], ["hall-direto", "Halls direto (acabamento)"], ["corte", "Corte (páginas e planilhas)"], ["avaliacao", "Avaliações da qualidade"], ["correcao", "Correções de quantidade"]];
  function filtrar(rows) {
    var f = st.f;
    return rows.filter(function (r) {
      if (f.setor && r.setor !== f.setor) return false;
      if (f.pessoa && r.pessoa !== f.pessoa) return false;
      if (f.obra && r.obra !== f.obra) return false;
      if (f.tipo && r.cat !== f.tipo) return false;
      return true;
    });
  }
  function opcoes(rows, campo, sel) {
    var v = {}; rows.forEach(function (r) { if (r[campo]) v[r[campo]] = 1; });
    var ks = Object.keys(v).sort(function (a, b) { return a.localeCompare(b, "pt"); });
    if (sel && !v[sel]) ks.unshift(sel);
    return ks;
  }

  /* ---------- tela ---------- */
  function montar() {
    app.innerHTML =
      '<div class="tr-barra"><label>Dia<input type="date" id="tr-dia"></label>' +
      '<label>Setor<select id="tr-f-setor"></select></label><label>Pessoa<select id="tr-f-pessoa"></select></label>' +
      '<label>Obra<select id="tr-f-obra"></select></label><label>Tipo<select id="tr-f-tipo"></select></label>' +
      '<p class="tr-live" id="tr-live"></p>' +
      '<div class="tr-acoes"><button type="button" class="tr-btn" id="tr-hoje">Hoje</button><button type="button" class="tr-btn" id="tr-limpar">Limpar filtros</button><button type="button" class="tr-btn pri" id="tr-csv">Baixar CSV</button><a class="tr-btn" href="painel-setores.html">Voltar à Fábrica</a></div></div>' +
      '<section class="tr-sec" id="tr-ultimo"></section>' +
      '<section class="tr-sec"><h2>Resumo do dia <small id="tr-res-sub"></small></h2><div id="tr-resumo" class="tr-chips"></div></section>' +
      '<section class="tr-sec"><h2>Feed <small id="tr-n"></small></h2><div id="tr-feed" class="tr-tab-wrap"></div>' +
      '<p class="tr-regra">Mais recente primeiro, data e hora de Brasília. <b>Quem</b> é o nome do login que fez o toque no celular (setor ou líder); os lançamentos do fechamento sem nome gravado aparecem pelo cadastro do líder ou pela equipe. ' +
      'Produção = fechamento + hall direto (acabamento). Imóveis do acabamento e halls até o número fechado na obra são etapa e não somam. O excedente é marcado como hall direto (acabamento) e conta como produzido, sem dupla contagem. Lançamentos apagados pela diretoria ficam riscados. Este relatório é interno e não entra no Modo TV.</p></section>';
    var inp = document.getElementById("tr-dia"); inp.value = st.dia; inp.max = hoje();
    inp.onchange = function () { if (/^\d{4}-\d{2}-\d{2}$/.test(inp.value)) { st.dia = inp.value; st.seguirHoje = st.dia === hoje(); ouvirDia(); pintar(); } };
    document.getElementById("tr-hoje").onclick = function () { st.dia = hoje(); st.seguirHoje = true; inp.value = st.dia; ouvirDia(); pintar(); };
    document.getElementById("tr-limpar").onclick = function () { st.f = { setor: "", pessoa: "", obra: "", tipo: "" }; pintar(); };
    document.getElementById("tr-csv").onclick = baixarCsv;
    ["setor", "pessoa", "obra", "tipo"].forEach(function (k) { document.getElementById("tr-f-" + k).onchange = function (ev) { st.f[k] = ev.target.value; pintar(); }; });
    document.getElementById("tr-resumo").addEventListener("click", function (ev) { var b = ev.target.closest("button[data-setor]"); if (!b) return; var v = b.getAttribute("data-setor"); st.f.setor = st.f.setor === v ? "" : v; pintar(); });
  }
  function preencher(id, lista, sel, todos) {
    var el = document.getElementById(id); if (!el) return;
    var h = '<option value="">' + esc(todos) + "</option>" + lista.map(function (x) { var v = Array.isArray(x) ? x[0] : x, t = Array.isArray(x) ? x[1] : x; return '<option value="' + esc(v) + '"' + (v === sel ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("");
    if (el.getAttribute("data-h") !== h) { el.innerHTML = h; el.setAttribute("data-h", h); }
    el.value = sel || "";
  }
  function pintar() {
    if (!document.getElementById("tr-feed")) return;
    var todas = linhas(), rows = filtrar(todas), agora = Date.now();
    var pronto = st.pronto.s && st.pronto.l, ehH = st.dia === hoje();
    document.getElementById("tr-live").innerHTML = st.erro ? '<span class="tr-ponto off"></span>Sem permissão ou sem conexão para ler os lançamentos.' :
      !pronto ? "Carregando…" : '<span class="tr-ponto' + (ehH ? "" : " off") + '"></span>' + (ehH ? "Ao vivo · atualizado " + hms(st.upd || agora) : "Dia fechado (histórico)");
    preencher("tr-f-setor", S.SETORES.map(function (s) { return [s.id, s.nome]; }), st.f.setor, "Todos os setores");
    preencher("tr-f-pessoa", opcoes(todas, "pessoa", st.f.pessoa), st.f.pessoa, "Todas as pessoas");
    preencher("tr-f-obra", opcoes(todas, "obra", st.f.obra), st.f.obra, "Todas as obras");
    preencher("tr-f-tipo", CATS.slice(1), st.f.tipo, "Todos os tipos");
    /* destaque do último lançamento (do dia, com os filtros) */
    var ult = null; for (var i = 0; i < rows.length; i++) { if (!rows[i].apagado) { ult = rows[i]; break; } }
    var elU = document.getElementById("tr-ultimo");
    if (ult) {
      elU.innerHTML = '<p class="tr-ult-rot">Último lançamento' + (ehH ? ' <span class="tr-ult-ha">' + esc(haQuanto(ult.ts)) + "</span>" : "") + '</p><p class="tr-ult-txt"><time>' + esc(dataHora(ult.ts)) + "</time> <b>" + esc(ult.pessoa) + "</b> · " + esc(nomeSetor(ult.setor)) +
        " · " + esc(ult.obra || "sem obra") + " · " + (ult.qtd ? "+" + ult.qtd + " " : "") + esc(ult.tipo) + (ult.detalhe.length ? " · " + esc(ult.detalhe.join(" · ")) : "") + "</p>";
      elU.className = "tr-sec tr-ult" + (st.novos[ult.id] ? " tr-novo" : "");
    } else { elU.className = "tr-sec tr-ult"; elU.innerHTML = '<p class="tr-ult-rot">Último lançamento</p><p class="tr-ult-txt">' + (pronto ? "Nenhum lançamento " + (todas.length ? "com esses filtros." : "neste dia.") : "Carregando…") + "</p>"; }
    /* novos lançamentos desde a abertura (piscar) */
    if (pronto) {
      if (st.vistos == null) { st.vistos = {}; todas.forEach(function (r) { st.vistos[r.id] = 1; }); }
      else todas.forEach(function (r) { if (!st.vistos[r.id]) { st.vistos[r.id] = 1; st.novos[r.id] = Date.now(); } });
      Object.keys(st.novos).forEach(function (k) { if (agora - st.novos[k] > 15000) delete st.novos[k]; });
    }
    /* resumo por setor */
    var cont = {}; todas.forEach(function (r) { if (!r.apagado) cont[r.setor] = (cont[r.setor] || 0) + 1; });
    document.getElementById("tr-res-sub").textContent = todas.filter(function (r) { return !r.apagado; }).length + " lançamentos · " + opcoes(todas, "pessoa").length + " pessoas";
    document.getElementById("tr-resumo").innerHTML = S.SETORES.map(function (s) {
      var n = cont[s.id] || 0;
      return '<button type="button" class="tr-chip' + (st.f.setor === s.id ? " on" : "") + (n ? "" : " zero") + '" data-setor="' + s.id + '"><span>' + esc(s.nome) + (s.etapa ? " <i>etapa</i>" : "") + "</span><b>" + n + "</b></button>";
    }).join("");
    document.getElementById("tr-n").textContent = rows.length + (rows.length === 1 ? " lançamento" : " lançamentos") + (rows.length !== todas.length ? " (de " + todas.length + ")" : "");
    var h = '<table class="tr-tab"><thead><tr><th>Data e hora</th><th>Quem</th><th>Setor</th><th>Obra</th><th>Tipo</th><th class="n">Qtd</th><th>Detalhe</th></tr></thead><tbody>';
    if (!rows.length) h += '<tr><td colspan="7" class="tr-vazio">' + (pronto ? "Nenhum lançamento " + (todas.length ? "com esses filtros." : "neste dia.") : "Carregando…") + "</td></tr>";
    rows.slice(0, 500).forEach(function (r) {
      h += '<tr data-id="' + esc(r.id) + '" class="' + (r.apagado ? "apagado " : "") + (st.novos[r.id] ? "novo " : "") + (r === ult ? "ultimo" : "") + '"><td class="t">' + esc(dataHora(r.ts)) + "</td><td><b>" + esc(r.pessoa) + "</b></td><td>" + esc(nomeSetor(r.setor)) +
        "</td><td>" + esc(r.obra || "—") + "</td><td>" + esc(r.tipo) + '</td><td class="n">' + (r.correcao ? ((r.qtd > 0 ? "+" : "−") + Math.abs(r.qtd)) : (r.qtd ? r.qtd : "—")) + "</td><td>" + esc(r.detalhe.join(" · ")) + "</td></tr>";
    });
    h += "</tbody></table>";
    document.getElementById("tr-feed").innerHTML = h;
    st.ultimasLinhas = rows;
  }
  function csvCampo(v) { var t = String(v == null ? "" : v); return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }
  function baixarCsv() {
    var rows = st.ultimasLinhas || [];
    var linhasCsv = [["Data e hora (Brasília)", "Quem", "Setor", "Obra", "Tipo", "Qtd", "Detalhe"].join(";")];
    rows.forEach(function (r) { linhasCsv.push([dataHora(r.ts), r.pessoa, nomeSetor(r.setor), r.obra, r.tipo, r.qtd || "", (r.apagado ? "APAGADO · " : "") + r.detalhe.join(" · ")].map(csvCampo).join(";")); });
    var blob = new Blob(["\ufeff" + linhasCsv.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "lancamentos-" + st.dia + ".csv";
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") { HGI.mostrarBloqueio("tempo-real"); return; }
    if (window.HGIKitsProduzidos) window.HGIKitsProduzidos.botao(document.getElementById("kp-lugar"), "kp-abrir-dir"); /* Relatório: kits produzidos por mês/período (16/12) */
    document.body.classList.add("hgi-ok");
    HGI.montarChrome("tempo-real");
    st.dia = hoje();
    montar(); ouvirFixos(); ouvirDia(); pintar();
    var rc = db(".info/connected"), fc = rc.on("value", function (x) { st.conectado = !!x.val(); pintar(); });
    (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { rc.off("value", fc); });
    setInterval(function () {
      var inp = document.getElementById("tr-dia"); if (inp) inp.max = hoje();
      if (st.seguirHoje && st.dia !== hoje()) { st.dia = hoje(); if (inp) inp.value = st.dia; ouvirDia(); }
      pintar();
    }, 15000);
  });
})();
