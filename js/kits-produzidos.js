/* Kits produzidos por mês/ano ou por período (pedido do Márcio, 16/12/2026) · SOMENTE LEITURA.
   Usado pela Agenda (index.html, janela do relatório) e pelo botão "Relatório" das telas de setor
   (setor.html · Qualidade/Acabamento), da Fábrica (painel-setores.html), do Tempo real e do Relatório por líder.
   Regra da produção da fábrica (HGISetorCalc): produzido = fechamento dos líderes (imóveis/apartamentos + halls,
   /producaoLideres/eventos) + hall direto do acabamento (/producaoSetores/eventos), sem dupla contagem.
   Imóveis do acabamento e halls até o número fechado na obra são etapa e não somam; a qualidade não soma.
   Dia de cada lançamento = dia (horário de Brasília) em que foi lançado = chave do dia no banco.
   Tipo do kit = tipo da obra na Agenda (/entregas), mesma regra de tipo do relatório da Agenda (obra sem tipo = Elétrico).
   Correções de quantidade do FECHADO feitas pela diretoria entram pelo dia da correção. Nada é gravado. */
(function (raiz) {
  "use strict";
  var KP = { dados: null, promessa: null, agenda: null, agendaProm: null };
  function S() { return raiz.HGISetorCalc; }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function kpDia(e) { var d = e && e.dia; if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d; return S().diaSP(+e.ts); }
  function ehIso(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function curto(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }
  function hojeSP() { return S().diaSP(Date.now()); }
  function ler(p) { return firebase.database().ref(p).once("value").then(function (s) { return s.val() || {}; }); }

  function lerDados() {
    if (KP.dados) return Promise.resolve(KP.dados);
    if (KP.promessa) return KP.promessa;
    KP.promessa = Promise.all([ler("producaoLideres/eventos"), ler("producaoSetores/eventos"), ler("producaoSetores/ajustes"), ler("producaoLideres/obras")]).then(function (r) {
      KP.dados = { fech: r[0], sets: r[1], aj: r[2], cad: r[3] }; KP.promessa = null; return KP.dados;
    }, function (e) { KP.promessa = null; throw e; });
    return KP.promessa;
  }
  function lerAgenda() {
    if (KP.agenda) return Promise.resolve(KP.agenda);
    if (KP.agendaProm) return KP.agendaProm;
    KP.agendaProm = ler("entregas").then(function (v) { KP.agenda = v; KP.agendaProm = null; return v; }, function () { KP.agendaProm = null; return {}; });
    return KP.agendaProm;
  }
  /* mesma regra de tipoDe() da Agenda */
  function normTxt(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); }
  var TIPO_IDS = { eletrica: 1, qdc: 1, hidraulica: 1, gas: 1 };
  function tipoDe(o) {
    var t = normTxt(o && o.tipo);
    if (TIPO_IDS[t]) return t;
    if (t.indexOf("qdc") >= 0) return "qdc";
    if (t.indexOf("hidr") >= 0) return "hidraulica";
    if (t === "gas" || t.indexOf("gas") >= 0) return "gas";
    return "eletrica";
  }
  function tipoObra(o, agenda) {
    var a = null;
    if (o.obraId && agenda[o.obraId]) a = agenda[o.obraId];
    if (!a) { for (var id in agenda) { if (Object.prototype.hasOwnProperty.call(agenda, id) && agenda[id] && S().chaveObra(agenda[id].nome) === o.chave) { a = agenda[id]; break; } } }
    if (!a) return "sem-tipo";
    var t = tipoDe(a);
    return t === "hidraulica" ? "hidraulica" : t === "gas" ? "gas" : t === "qdc" ? "qdc" : "eletrica";
  }
  /* Halls do acabamento classificados em etapa/direto, guardando a obra de cada um (mesma ordem e regra de classificarHallsAcabamento). */
  function hallsDiretos(dados, cadeia) {
    var s = S(), sets = s.achatar(dados.sets || {}), idChave = {};
    (cadeia.obras || []).forEach(function (o) { if (o.obraId) idChave[o.obraId] = o.chave; });
    function chEv(e) { return (e.obraId && idChave[e.obraId]) || s.chaveObra(e.obra) || s.chaveObra(e.obraId); }
    var grupos = {};
    sets.forEach(function (e) {
      if (!(+e.ts > 0) || !(Number(e.qtd) > 0) || /^teste/i.test(String(e.nome || e.equipe || "")) || e.setor !== "acabamento" || e.tipo !== "unidade" || e.unidade !== "hall") return;
      var ch = chEv(e); if (!ch) return;
      (grupos[ch] = grupos[ch] || []).push({ ts: +e.ts, id: String(e.id), q: Math.max(1, Math.round(Number(e.qtd) || 1)), dia: kpDia(e) });
    });
    s.ajustesValidos(dados.aj || {}).forEach(function (a) {
      if (a.etapa !== "acabado" || a.unidade !== "hall") return;
      var ch = chEv(a); if (!ch) return;
      (grupos[ch] = grupos[ch] || []).push({ ts: +a.ts, id: "~" + String(a.id), q: a.delta, dia: kpDia(a) });
    });
    var out = [];
    Object.keys(grupos).forEach(function (ch) {
      var o = cadeia.porChave[ch], limite = o ? o.fechado.hall : 0;
      grupos[ch].sort(function (a, b) { return a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
      var pilha = [];
      grupos[ch].forEach(function (it) {
        if (it.q > 0) { for (var i = 0; i < it.q; i++) pilha.push(it.dia); }
        else { for (var k = 0; k < -it.q && pilha.length; k++) pilha.pop(); }
      });
      pilha.forEach(function (dia, idx) { if (idx + 1 > limite) out.push({ chave: ch, dia: dia }); });
    });
    return out;
  }
  function calcular(dados, agenda, ini, fim) {
    var s = S();
    var cadeia = s.cadeiaPorObra({ fechamento: dados.fech, setores: dados.sets, ajustes: dados.aj, cadastro: dados.cad, agenda: agenda });
    var idChave = {}; (cadeia.obras || []).forEach(function (o) { if (o.obraId) idChave[o.obraId] = o.chave; });
    function chEv(e) { return (e.obraId && idChave[e.obraId]) || s.chaveObra(e.obra) || s.chaveObra(e.obraId); }
    var porObra = {};
    function slot(ch) { return porObra[ch] || (porObra[ch] = { imoveis: 0, halls: 0, hallDireto: 0, correcoes: 0 }); }
    function dentro(d) { return !!d && d >= ini && d <= fim; }
    s.achatar(dados.fech || {}).forEach(function (e) {
      if (!(+e.ts > 0) || /^teste/i.test(String(e.nome || e.equipe || ""))) return;
      var q = e.qtd == null ? 1 : Number(e.qtd); if (!(q > 0)) return;
      if (!dentro(kpDia(e))) return;
      var ch = chEv(e); if (!ch) return;
      if (e.unidade === "hall") slot(ch).halls += q; else slot(ch).imoveis += q;
    });
    s.ajustesValidos(dados.aj || {}).forEach(function (a) {
      if (a.etapa !== "fechado" || !dentro(kpDia(a))) return;
      var ch = chEv(a); if (!ch) return;
      if (a.unidade === "hall") slot(ch).halls += a.delta; else slot(ch).imoveis += a.delta;
      slot(ch).correcoes++;
    });
    hallsDiretos(dados, cadeia).forEach(function (h) { if (dentro(h.dia)) { slot(h.chave).hallDireto++; slot(h.chave).halls++; } });
    function z() { return { eletrica: 0, qdc: 0, hidraulica: 0, gas: 0, "sem-tipo": 0 }; }
    var tipos = z(), det = { eletrica: { imoveis: 0, halls: 0 }, qdc: { imoveis: 0, halls: 0 }, hidraulica: { imoveis: 0, halls: 0 }, gas: { imoveis: 0, halls: 0 }, "sem-tipo": { imoveis: 0, halls: 0 } };
    var obras = [];
    Object.keys(porObra).forEach(function (ch) {
      var p = porObra[ch], o = cadeia.porChave[ch] || { chave: ch, obra: ch, obraId: "" };
      var t = tipoObra(o, agenda), tot = p.imoveis + p.halls;
      tipos[t] += tot; det[t].imoveis += p.imoveis; det[t].halls += p.halls;
      if (tot || p.correcoes) obras.push({ obra: o.obra || ch, tipo: t, imoveis: p.imoveis, halls: p.halls, hallDireto: p.hallDireto, total: tot });
    });
    obras.sort(function (a, b) { return (a.obra || "").localeCompare(b.obra || "", "pt-BR", { sensitivity: "base" }); });
    var geral = 0; Object.keys(tipos).forEach(function (k) { geral += tipos[k]; });
    return { tipos: tipos, det: det, geral: geral, obras: obras };
  }
  var ROT = { eletrica: "Elétrico", qdc: "QDC", hidraulica: "Hidráulico", gas: "Gás", "sem-tipo": "Sem tipo na Agenda" };
  function num(n) { n = Number(n) || 0; return String(n).replace(".", ","); }
  function html(ini, fim, rotulo, r) {
    var hojeTxt; try { hojeTxt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date()) + " (horário de Brasília)"; } catch (e) { hojeTxt = ""; }
    var h = '<div class="rel-topo"><img src="logo-grupo-hgi.png" alt="Grupo HGI"><div><h1>Kits produzidos · ' + esc(rotulo) + '</h1><p>Grupo HGI · Kits elétricos, hidráulicos e gás</p><p>Período: ' + esc(curto(ini)) + " a " + esc(curto(fim)) + (hojeTxt ? " · Gerado em " + esc(hojeTxt) : "") + "</p></div></div>";
    var linhas = ["eletrica", "hidraulica", "gas"];
    if (r.tipos.qdc) linhas.splice(1, 0, "qdc");
    if (r.tipos["sem-tipo"]) linhas.push("sem-tipo");
    function soma(c) { return linhas.reduce(function (s, t) { return s + r.det[t][c]; }, 0); }
    h += '<div class="rel-dia rel-kp"><h3>Total por tipo</h3><table><thead><tr><th>Tipo</th><th class="n">Imóveis</th><th class="n">Halls</th><th class="n">Kits produzidos</th></tr></thead><tbody>';
    linhas.forEach(function (t) { h += "<tr><td>" + esc(ROT[t]) + "</td><td class=\"n\">" + num(r.det[t].imoveis) + "</td><td class=\"n\">" + num(r.det[t].halls) + "</td><td class=\"n\"><b>" + num(r.tipos[t]) + "</b></td></tr>"; });
    h += '</tbody><tfoot><tr><td class="tot-dia">Total geral</td><td class="n tot-dia">' + num(soma("imoveis")) + '</td><td class="n tot-dia">' + num(soma("halls")) + '</td><td class="n tot-dia">' + num(r.geral) + "</td></tr></tfoot></table></div>";
    if (r.obras.length) {
      h += '<div class="rel-dia rel-kp"><h3>Por obra</h3><table><thead><tr><th>Obra</th><th>Tipo</th><th class="n">Imóveis</th><th class="n">Halls</th><th class="n">Total</th></tr></thead><tbody>';
      r.obras.forEach(function (o) { h += "<tr><td>" + esc(o.obra) + "</td><td>" + esc(ROT[o.tipo]) + "</td><td class=\"n\">" + num(o.imoveis) + "</td><td class=\"n\">" + num(o.halls) + (o.hallDireto ? " <small>(" + num(o.hallDireto) + " direto)</small>" : "") + "</td><td class=\"n\">" + num(o.total) + "</td></tr>"; });
      h += "</tbody></table></div>";
    } else h += '<p class="rel-vazio">Nenhum kit produzido lançado neste período.</p>';
    h += '<div class="rel-geral">Total geral de kits produzidos: ' + num(r.geral) + "</div>";
    h += '<p class="rel-kp-regra">Produzido = fechamento (imóveis + halls) + hall direto do acabamento, sem dupla contagem, pela data do lançamento (horário de Brasília). Tipo do kit = tipo da obra na Agenda. Valores exatos, sem arredondar.</p>';
    return h;
  }
  /* Lê (só leitura) e devolve o HTML do resultado. agendaOpc: agenda já carregada pela página (Agenda). */
  function gerar(ini, fim, rotulo, agendaOpc) {
    if (!S()) return Promise.resolve('<p class="rel-vazio">Não foi possível carregar as regras de produção.</p>');
    return Promise.all([lerDados(), agendaOpc ? Promise.resolve(agendaOpc) : lerAgenda()]).then(function (x) {
      return html(ini, fim, rotulo, calcular(x[0], x[1] || {}, ini, fim));
    }, function () { return '<p class="rel-vazio">Não foi possível ler a produção (sem conexão ou sem permissão).</p>'; });
  }
  function faixaMes(m, a) {
    var mm = (m < 10 ? "0" : "") + m, ult = new Date(Date.UTC(a, m, 0)).getUTCDate();
    return { ini: a + "-" + mm + "-01", fim: a + "-" + mm + "-" + (ult < 10 ? "0" : "") + ult };
  }
  var MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

  /* ---------- janela "Relatório" das telas de produção (setor, Fábrica, Tempo real, Relatório por líder) ---------- */
  var CSS = ''
    + '.kp-abrir{display:inline-flex;align-items:center;justify-content:center;gap:6px;font:inherit;font-weight:700;cursor:pointer;border-radius:8px;padding:10px 16px;background:#E87731;color:#111;border:2px solid #E87731;text-decoration:none;line-height:1.2}'
    + '.kp-abrir:hover{filter:brightness(1.06)}'
    + '.kp-lugar-topo{display:flex;justify-content:flex-start;align-items:center;padding:10px 16px 0;box-sizing:border-box}'
    + '.kp-lugar-topo[hidden]{display:none}'
    + '.kp-abrir-setor,.kp-abrir-dir{display:inline-flex;width:auto;margin:0;padding:10px 18px;font-size:15px}'
    + '.kp-abrir-dir{display:flex;width:calc(100% - 24px);max-width:420px;margin:12px auto 4px}'
    + '.kp-ov{position:fixed;inset:0;background:rgba(0,0,0,.72);z-index:9000;display:none;align-items:flex-start;justify-content:center;padding:16px;overflow:auto;box-sizing:border-box}'
    + '.kp-ov.on{display:flex}'
    + '.kp-modal{background:#fff;color:#1f2a37;width:100%;max-width:860px;border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.5);overflow:hidden;margin:auto 0;box-sizing:border-box}'
    + '.kp-cab{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#1f2a37;color:#fff;padding:12px 16px;border-bottom:3px solid #E87731}'
    + '.kp-cab h2{margin:0;font-size:18px;color:#fff}'
    + '.kp-x{background:transparent;border:0;color:#fff;font-size:26px;line-height:1;cursor:pointer;padding:0 4px}'
    + '.kp-corpo{padding:14px 16px 18px}'
    + '.kp-filtros{display:grid;grid-template-columns:1fr 1fr;gap:12px 14px}'
    + '.kp-grupo{border:1px solid #d5dce5;border-left:4px solid #E87731;border-radius:8px;padding:10px 12px;background:#fafafa;min-width:0}'
    + '.kp-grupo h3{margin:0 0 8px;font-size:14px;color:#1f2a37}'
    + '.kp-campos{display:grid;grid-template-columns:1fr 1fr;gap:8px 10px}'
    + '.kp-campos label{display:block;font-size:12px;font-weight:700;color:#3b4a5a;text-transform:uppercase;letter-spacing:.3px;min-width:0}'
    + '.kp-campos input,.kp-campos select{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:15px;padding:8px 10px;border:1px solid #b8c4d2;border-radius:6px;margin-top:4px;background:#fff;color:#1f2a37;min-width:0}'
    + '.kp-btn{display:block;width:100%;margin-top:10px;font:inherit;font-weight:700;font-size:15px;padding:10px 12px;border-radius:8px;cursor:pointer;background:#1f4e79;color:#fff;border:2px solid #1f4e79;box-sizing:border-box}'
    + '.kp-btn.sec{background:#fff;color:#1f2a37;border-color:#b8c4d2}'
    + '.kp-dica{font-size:12px;color:#5b6b7d;margin:8px 0 0}'
    + '.kp-acoes{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}'
    + '.kp-acoes .kp-btn{width:auto;margin-top:0;flex:0 0 auto}'
    + '.kp-folha{background:#fff;color:#1f2a37;padding:14px;border:1px solid #d5dce5;border-radius:8px;margin-top:12px;overflow-x:auto}'
    + '.kp-folha .rel-topo{display:flex;align-items:center;gap:16px;border-bottom:3px solid #E87731;padding-bottom:12px;margin-bottom:16px}'
    + '.kp-folha .rel-topo img{height:56px;width:auto;display:block}'
    + '.kp-folha .rel-topo h1{margin:0;font-size:20px;color:#1f2a37}'
    + '.kp-folha .rel-topo p{margin:4px 0 0;color:#5b6b7d;font-size:13px}'
    + '.kp-folha .rel-dia{margin:0 0 18px}'
    + '.kp-folha .rel-dia h3{margin:0 0 8px;background:#1f2a37;color:#fff;padding:7px 10px;font-size:13px;letter-spacing:.3px;border-left:4px solid #E87731}'
    + '.kp-folha table{border-collapse:collapse;width:100%;margin:0}'
    + '.kp-folha th,.kp-folha td{border:1px solid #d0d5dc;padding:6px 8px;background:#fff;font-size:13px;color:#1f2a37;text-align:left;vertical-align:middle}'
    + '.kp-folha th{background:#2C2C2C;color:#fff;font-weight:700}'
    + '.kp-folha td.n,.kp-folha th.n{text-align:right;white-space:nowrap}'
    + '.kp-folha tfoot td,.kp-folha .tot-dia{font-weight:700;background:#f4f4f4}'
    + '.kp-folha .rel-geral{margin-top:8px;background:#1f2a37;color:#fff;padding:10px 12px;font-weight:700;border-left:4px solid #E87731}'
    + '.kp-folha .rel-vazio{color:#5b6b7d;font-style:italic}'
    + '.kp-folha .rel-kp-regra{font-size:12px;color:#5b6b7d;margin:8px 0 0}'
    + '.kp-folha table{display:table!important;background:#fff!important;color:#1f2a37!important}'+ '.kp-folha thead{display:table-header-group!important}.kp-folha tbody{display:table-row-group!important}.kp-folha tfoot{display:table-footer-group!important}.kp-folha tr{display:table-row!important}'+ '.kp-folha th,.kp-folha td{display:table-cell!important;color:#1f2a37!important;background:#fff!important}'+ '.kp-folha th{background:#2C2C2C!important;color:#fff!important}'+ '.kp-folha tfoot td,.kp-folha .tot-dia{background:#f4f4f4!important;color:#1f2a37!important}'+ '.kp-folha .rel-dia h3{color:#fff!important;background:#1f2a37!important}.kp-folha .rel-geral{color:#fff!important;background:#1f2a37!important}.kp-folha .rel-topo h1{color:#1f2a37!important}'+ '.kp-folha b,.kp-folha small{color:inherit!important}'+ 'body.ps-tv #kp-lugar,body.ps-tv #kp-ov{display:none!important}'
+ '@media (max-width:700px){.kp-ov{padding:8px}.kp-filtros{grid-template-columns:1fr}.kp-folha{padding:10px}.kp-folha .rel-topo{gap:10px}.kp-folha .rel-topo img{height:42px}.kp-folha .rel-topo h1{font-size:17px}.kp-folha th,.kp-folha td{padding:5px 6px;font-size:12px}.kp-acoes .kp-btn{flex:1 1 100%}}'
    + '@media print{body.kp-imprimindo *{visibility:hidden!important}body.kp-imprimindo .kp-folha,body.kp-imprimindo .kp-folha *{visibility:visible!important}body.kp-imprimindo .kp-folha{position:absolute;left:0;top:0;width:100%;border:0;margin:0;padding:0;overflow:visible}body.kp-imprimindo .kp-ov{position:static;background:none;padding:0;overflow:visible}}';
  function estilo() { if (document.getElementById("kp-css")) return; var s = document.createElement("style"); s.id = "kp-css"; s.textContent = CSS; document.head.appendChild(s); }

  var modal = null;
  function montarModal() {
    if (modal) return modal;
    estilo();
    modal = document.createElement("div");
    modal.className = "kp-ov"; modal.id = "kp-ov";
    var hoje = hojeSP(), ano = +hoje.slice(0, 4), mes = +hoje.slice(5, 7), ops = "", anos = "";
    MESES.forEach(function (n, i) { ops += '<option value="' + (i + 1) + '"' + (i + 1 === mes ? " selected" : "") + ">" + n + "</option>"; });
    for (var y = ano + 1; y >= 2025; y--) anos += '<option value="' + y + '"' + (y === ano ? " selected" : "") + ">" + y + "</option>";
    modal.innerHTML = '<div class="kp-modal" role="dialog" aria-modal="true" aria-labelledby="kp-tit">'
      + '<div class="kp-cab"><h2 id="kp-tit">Relatório · Kits produzidos</h2><button type="button" class="kp-x" id="kp-fechar" aria-label="Fechar">×</button></div>'
      + '<div class="kp-corpo">'
      + '<div class="kp-filtros">'
      + '<div class="kp-grupo"><h3>Por mês</h3><div class="kp-campos"><label>Mês<select id="kp-mes">' + ops + '</select></label><label>Ano<select id="kp-ano">' + anos + '</select></label></div><button type="button" class="kp-btn" id="kp-mes-btn">Ver kits produzidos no mês</button></div>'
      + '<div class="kp-grupo"><h3>Por período</h3><div class="kp-campos"><label>Data inicial<input type="date" id="kp-ini"></label><label>Data final<input type="date" id="kp-fim"></label></div><button type="button" class="kp-btn" id="kp-per-btn">Ver kits produzidos no período</button></div>'
      + '</div>'
      + '<p class="kp-dica">O período vai da data inicial até a data final, com as duas datas incluídas. Só leitura: nada é alterado.</p>'
      + '<div class="kp-acoes"><button type="button" class="kp-btn sec" id="kp-print">Imprimir / PDF</button><button type="button" class="kp-btn sec" id="kp-fechar2">Fechar</button></div>'
      + '<div class="kp-folha folha-rel" id="kp-folha" hidden></div>'
      + '</div></div>';
    document.body.appendChild(modal);
    var f = faixaMes(mes, ano);
    modal.querySelector("#kp-ini").value = f.ini;
    modal.querySelector("#kp-fim").value = hoje;
    modal.querySelector("#kp-fechar").onclick = fechar;
    modal.querySelector("#kp-fechar2").onclick = fechar;
    modal.addEventListener("click", function (e) { if (e.target === modal) fechar(); });
    modal.querySelector("#kp-mes-btn").onclick = function () {
      var m = +modal.querySelector("#kp-mes").value, a = +modal.querySelector("#kp-ano").value;
      if (!(m >= 1 && m <= 12) || !(a >= 2000)) return;
      var fx = faixaMes(m, a);
      mostrar(fx.ini, fx.fim, MESES[m - 1] + "/" + a);
    };
    modal.querySelector("#kp-per-btn").onclick = function () {
      var i = modal.querySelector("#kp-ini"), f2 = modal.querySelector("#kp-fim"), folha = modal.querySelector("#kp-folha");
      if (!ehIso(i.value) || !ehIso(f2.value)) { folha.hidden = false; folha.innerHTML = '<p class="rel-vazio">Informe a data inicial e a data final.</p>'; return; }
      var a = i.value, b = f2.value; if (a > b) { var x = a; a = b; b = x; i.value = a; f2.value = b; }
      mostrar(a, b, curto(a) + " a " + curto(b));
    };
    modal.querySelector("#kp-print").onclick = function () {
      var folha = modal.querySelector("#kp-folha");
      if (folha.hidden) { modal.querySelector("#kp-mes-btn").click(); setTimeout(imprimir, 1200); } else imprimir();
    };
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && modal.classList.contains("on")) { e.stopPropagation(); fechar(); } }, true);
    return modal;
  }
  function imprimir() { document.body.classList.add("kp-imprimindo"); try { raiz.print(); } finally { setTimeout(function () { document.body.classList.remove("kp-imprimindo"); }, 500); } }
  function mostrar(ini, fim, rotulo) {
    var folha = modal.querySelector("#kp-folha");
    folha.hidden = false; folha.innerHTML = '<p class="rel-vazio">Lendo a produção…</p>';
    KP.dados = null; KP.agenda = null; /* sempre lê o estado atual do banco */
    gerar(ini, fim, rotulo).then(function (h) { folha.innerHTML = h; });
  }
  function abrir() { var m = montarModal(); m.classList.add("on"); document.body.style.overflow = "hidden"; m.scrollTop = 0; }
  function fechar() { if (modal) modal.classList.remove("on"); document.body.style.overflow = ""; }

  /* Coloca o botão "Relatório" (uma vez) no lugar indicado. lugar: elemento; classe extra opcional. */
  function botao(lugar, classe) {
    if (!lugar || document.getElementById("kp-abrir")) return document.getElementById("kp-abrir");
    estilo();
    var b = document.createElement("button");
    b.type = "button"; b.id = "kp-abrir"; b.className = "kp-abrir" + (classe ? " " + classe : "");
    b.textContent = "Relatório filtrado";
    b.title = "Kits produzidos por mês ou por período (elétrico, hidráulico e gás)";
    b.onclick = abrir;
    lugar.appendChild(b);
    return b;
  }

  raiz.HGIKitsProduzidos = { calcular: calcular, html: html, gerar: gerar, abrir: abrir, fechar: fechar, botao: botao, faixaMes: faixaMes, MESES: MESES, tipoDe: tipoDe };
})(typeof window !== "undefined" ? window : globalThis);
