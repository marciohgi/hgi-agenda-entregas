/* Acompanhamento geral da fábrica (painel-setores.html) · só diretoria (papel total).
   Lê ao vivo: /producaoSetores/eventos/{dia} (corte, integração, acabamento, qualidade), /producaoLideres/eventos/{dia} (fechamento),
   /producaoSetores/turnos/{dia}, /producaoSetores/rondas/{dia}, /setores e /lideres (quem é quem e o que está fazendo agora), /producaoLideres/obras (nome e quantidade cadastrada, só leitura), /producaoSetores/config (metas e tipos de erro).
   Grava só: /producaoSetores/config (metas e tipos de erro), /producaoSetores/ajustes (correção de quantidade por obra, só acrescenta) e, se a diretoria pedir, apaga um lançamento de /producaoSetores/eventos.
   Não toca em /entregas nem em /producao. Regras dos números em HGISetorCalc (js/setor-calc.js). */
(function () {
  var S = window.HGISetorCalc;
  var app = document.getElementById("app");
  var st = { dia: "", evs: {}, lid: {}, turnos: {}, rondas: {}, setores: {}, lideres: {}, obrasLid: {}, cfg: {}, off: [], upd: 0, erro: false, pronto: { s: false, l: false }, filtro: "", prev: {}, conectado: true, caiuEm: 0, ocultas: {}, aberto: "", wake: null, wakeOk: false, cadFech: {}, cadSet: {}, cadAj: {}, cadeia: null };
  var ATIVO_MS = 30 * 60000;

  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function z(n) { return (n < 10 ? "0" : "") + n; }
  function sp(ts) { return new Date(+ts - 3 * 3600000); }
  function hm(ts) { if (!ts) return "—"; var d = sp(ts); return z(d.getUTCHours()) + ":" + z(d.getUTCMinutes()); }
  function hms(ts) { var d = sp(ts); return z(d.getUTCHours()) + ":" + z(d.getUTCMinutes()) + ":" + z(d.getUTCSeconds()); }
  function dataBR(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4); }
  function hoje() { return S.diaSP(Date.now()); }
  function ehHoje() { return st.dia === hoje(); }
  function db(p) { return firebase.database().ref(p); }
  function dec(n) { return n == null ? "—" : String(Math.round(n * 100) / 100).replace(".", ","); }
  function plural(n, a, b) { return n + " " + (n === 1 ? a : b); }
  function ehTeste(nome) { return /^teste/i.test(String(nome || "")); }

  function ouvirDia() {
    st.off.splice(0).forEach(function (f) { try { f(); } catch (e) {} });
    st.evs = {}; st.lid = {}; st.turnos = {}; st.rondas = {}; st.pronto = { s: false, l: false };
    var r1 = db("producaoSetores/eventos/" + st.dia);
    var f1 = r1.on("value", function (s) { st.evs = s.val() || {}; st.erro = false; st.upd = Date.now(); st.pronto.s = true; pintar(); }, function () { st.erro = true; st.pronto.s = true; pintar(); });
    st.off.push(function () { r1.off("value", f1); });
    var r2 = db("producaoLideres/eventos/" + st.dia);
    var f2 = r2.on("value", function (s) { st.lid = s.val() || {}; st.upd = Date.now(); st.pronto.l = true; pintar(); }, function () { st.pronto.l = true; pintar(); });
    st.off.push(function () { r2.off("value", f2); });
    var r3 = db("producaoSetores/turnos/" + st.dia);
    var f3 = r3.on("value", function (s) { st.turnos = s.val() || {}; pintar(); }, function () { st.turnos = {}; pintar(); });
    st.off.push(function () { r3.off("value", f3); });
    var r4 = db("producaoSetores/rondas/" + st.dia);
    var f4 = r4.on("value", function (s) { st.rondas = s.val() || {}; pintar(); }, function () { st.rondas = {}; pintar(); });
    st.off.push(function () { r4.off("value", f4); });
  }
  /* Cadeia fechado → acabado → revisado: acumulado por obra dos últimos 90 dias (não só do dia aberto). */
  function recalcCadeia() { st.cadeia = S.cadeiaPorObra({ fechamento: st.cadFech, setores: st.cadSet, cadastro: st.obrasLid, ajustes: st.cadAj }); pintar(); }
  function ouvirCadeia() {
    var ini = S.diaSP(Date.now() - 90 * 86400000);
    var rF = db("producaoLideres/eventos").orderByKey().startAt(ini), rS = db("producaoSetores/eventos").orderByKey().startAt(ini), rA = db("producaoSetores/ajustes").orderByKey().startAt(ini);
    var fA = rA.on("value", function (x) { st.cadAj = x.val() || {}; recalcCadeia(); }, function () { st.cadAj = {}; });
    var fF = rF.on("value", function (x) { st.cadFech = x.val() || {}; recalcCadeia(); }, function () {});
    var fS = rS.on("value", function (x) { st.cadSet = x.val() || {}; recalcCadeia(); }, function () {});
    (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { rF.off("value", fF); rS.off("value", fS); rA.off("value", fA); });
  }
  function ouvirFixos() {
    ouvirCadeia();
    var refs = [["setores", "setores"], ["lideres", "lideres"], ["producaoLideres/obras", "obrasLid"], ["producaoSetores/config", "cfg"]];
    var offs = refs.map(function (r) {
      var ref = db(r[0]);
      var fn = ref.on("value", function (s) { st[r[1]] = s.val() || {}; if (r[1] === "obrasLid") recalcCadeia(); else pintar(); }, function () {});
      return function () { ref.off("value", fn); };
    });
    (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { offs.forEach(function (f) { f(); }); st.off.splice(0).forEach(function (x) { try { x(); } catch (e) {} }); });
  }

  /* Pessoas cadastradas por setor (para mostrar quem é o responsável mesmo sem lançamento). */
  function cadastro() {
    var por = {};
    S.SETORES.forEach(function (s) { por[s.id] = []; });
    Object.keys(st.setores || {}).forEach(function (uid) {
      var p = st.setores[uid] || {};
      if (p.ativo !== true || ehTeste(p.nome)) return;
      Object.keys(p.setores || {}).forEach(function (sid) { if (por[sid] && p.setores[sid] === true) por[sid].push({ uid: uid, nome: p.nome, atual: p.atual || {} }); });
    });
    Object.keys(st.lideres || {}).forEach(function (uid) {
      var p = st.lideres[uid] || {};
      if (p.ativo !== true || ehTeste(p.nome)) return;
      por.fechamento.push({ uid: uid, nome: p.nome || p.equipe, atual: p.obra ? { obra: p.obra.nome, obraId: p.obra.obraId } : {} });
    });
    Object.keys(por).forEach(function (k) { por[k].sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome), "pt"); }); });
    return por;
  }
  function agoraDe(sid, p) {
    if (!ehHoje()) return "";
    var a = p.atual || {};
    var d = S.setorDef(sid);
    if (d.tipo === "corte") {
      if (a.setor !== sid) return a.setor ? "no " + S.setorDef(a.setor).nome.toLowerCase() : "sem planilha aberta";
      if (a.planilha && a.planilha.id) { var pr = S.progressoPlanilha(a.planilha); return "pág " + pr.atual + " de " + pr.total + " · " + (a.planilha.obra || "") + (a.planilha.finais ? " · finais " + a.planilha.finais : ""); }
      return "sem planilha aberta";
    }
    if (d.tipo !== "lider" && a.setor && a.setor !== sid) return "em outro setor";
    return a.obra ? "na obra " + a.obra + (a.finais && d.id === "acabamento" ? " · finais " + a.finais : "") : "sem obra marcada";
  }

  function montar() {
    app.innerHTML =
      '<div class="ps-palco-wrap" id="ps-palco-wrap"><div class="ps-palco" id="ps-palco">' +
      '<div class="ps-tela" id="ps-tela">' +
      '<header class="ps-tvtopo"><img src="img/hgi-wordmark-on-dark.png" alt="Grupo HGI"><div class="ps-tvtit"><h2>Acompanhamento da produção</h2><p id="ps-tvsub"></p></div><div class="ps-tvdir"><p class="ps-tvlive" id="ps-tvlive"></p><p class="ps-relogio" id="ps-relogio"></p><p class="ps-wake" id="ps-wake" hidden>Tela sempre acesa</p></div></header>' +
      '<section class="ps-hero"><h2>Acompanhamento da produção</h2><p id="ps-sub"></p></section>' +
      '<div class="ps-barra"><label>Dia<input type="date" id="ps-dia"></label><p class="ps-live" id="ps-live"></p>' +
      '<div class="ps-acoes"><button type="button" class="ps-btn" id="ps-fs" data-acao="fs" title="Preenche a tela do aparelho. Funciona de novo depois de sair.">⛶ Tela cheia</button><button type="button" class="ps-btn" id="ps-tv-btn" data-acao="tv" title="Só os setores, relógio e animações, sem botões. Sai com Esc ou dois cliques; o botão volta ao mexer o mouse ou tocar na tela.">Modo TV</button><button type="button" class="ps-btn pri" id="ps-cfg-abrir">Metas e erros</button><a class="ps-btn" href="producao-painel.html">Velocímetros</a><a class="ps-btn" href="relatorio-lideres.html">Relatório</a><a class="ps-btn pri" href="tempo-real.html">Lançamentos em tempo real</a><a class="ps-btn" href="correcao.html">Correção</a></div></div>' +
      '<div id="ps-linhas" class="ps-linhas"></div>' +
      '<div id="ps-tvcar" class="ps-tvcar" hidden><div class="ps-tvcar-ind"><span id="ps-tvcar-rot"></span><div class="ps-tvcar-bolas" id="ps-tvcar-bolas"></div></div><div class="ps-tvtempo" aria-hidden="true"><i></i></div></div>' +
      '<div id="ps-qfaixa" class="ps-qfaixa"></div>' +
      '</div></div></div>' +
      '<section class="ps-sec ps-det" id="ps-cadeia-sec"><h3>Andamento por obra <small>fechado → acabado → revisado · acumulado dos últimos 90 dias</small></h3><div id="ps-cadeia"></div></section>' +
      '<section class="ps-sec ps-det"><h3>Qualidade <small>peso, retrabalho e erros do dia</small></h3><div id="ps-qual"></div></section>' +
      '<section class="ps-sec ps-det"><h3>Por pessoa <small>o que está fazendo agora, produção e tempo médio</small></h3><div id="ps-pessoas"></div></section>' +
      '<section class="ps-sec ps-det"><h3>Lançamentos do dia <small id="ps-lan-n"></small></h3><div class="ps-filtros"><label>Setor<select id="ps-f-setor"><option value="">Todos (menos fechamento)</option></select></label></div><div id="ps-lan"></div>' +
      '<p class="ps-regra">Fechamento: os lançamentos dos líderes são corrigidos na tela Correção. Aqui a diretoria pode apagar um lançamento errado dos outros setores.</p></section>' +
      '<section class="ps-sec ps-det"><h3>Como os números são calculados</h3><p class="ps-regra">' +
      '<b>Barra de 12 segmentos:</b> com meta cadastrada = realizado no dia ÷ meta (fechamento: 50 apartamentos/dia, informada pelo Márcio; as outras a diretoria cadastra em “Metas e erros”). Sem meta, a barra enche conforme a parte de cada pessoa no total do setor (uma cor por pessoa); sem lançamento fica vazia.<br>' +
      '<b>Gráfico de cada setor:</b> linha acumulada por pessoa ao longo do dia (corte: páginas; integração: lajes; acabamento: imóveis; fechamento: apartamentos; qualidade: avaliações). Passe o mouse ou toque nos pontos para ver hora e obra; toque no nome na legenda para esconder ou mostrar a linha; toque no cartão do setor para abrir o detalhe do dia.<br>' +
      '<b>Corte:</b> cada “Fim de página” ou “Fim da planilha” = 1 página. Tempo por página = do fim da página anterior (ou do começo da planilha) até o toque. Tempo por planilha = do “Começar planilha” ao “Fim da planilha”.<br>' +
      '<b>Integração, acabamento e qualidade:</b> tempo por laje/hall/avaliação = do lançamento anterior da mesma pessoa no dia (ou da escolha da obra, se foi hoje) até o toque. <b>Fechamento:</b> intervalo entre lançamentos do mesmo líder no dia.<br>' +
      '<b>Pausas e intervalos curtos:</b> intervalos acima de 2 h (almoço, parada) ou abaixo de 1 min (toques em sequência ou correção) não entram na média de tempo; a peça conta na produção normalmente. Sem intervalo confiável, o tempo médio não é exibido.<br>' +
      '<b>Qualidade:</b> retrabalho % = avaliações marcadas com retrabalho ÷ avaliações. Peso médio só das avaliações com peso informado.<br>' +
      '<b>Resumo no cartão:</b> o texto da caixa do setor é o resumo do dia. No fechamento, na integração e no acabamento a produção também aparece agrupada por obra (nome e quantidade só como estão no cadastro ou no lançamento), com o que cada pessoa fez naquela obra, finais quando houver, tempo médio e o status do turno na coluna da equipe. Obra que não foi lançada nem marcada no cadastro não é inventada.<br>' +
      '<b>Zoom da tela:</b> o acompanhamento é desenhado num palco 1920×1080 e escala inteiro (textos, números, barras, gráficos e o dock) para caber na janela, na tela cheia e no Modo TV, inclusive com o zoom do navegador. Em telas grandes (TV 4K) tudo fica proporcionalmente maior.<br>' +
      '<b>Turno:</b> cada pessoa inicia e encerra o turno no celular. No painel aparece “em turno desde HH:MM”, “turno encerrado” ou “não iniciou”, com as horas do dia e, se fizer sentido (pelo menos 10 min de turno e alguma produção), a produtividade por hora de turno. Lançar sem ter iniciado o turno continua liberado (não trava a produção).<br>' +
      '<b>Cadeia da produção:</b> o que conta como produzido é o <b>fechamento</b> (lançamentos dos líderes, meta de 50 apartamentos/dia) mais o <b>hall direto (acabamento)</b>: hall que o acabamento lança sem passar pelo fechamento. Imóveis do acabamento e halls até o número fechado naquela obra são etapa e <b>não somam</b>. A qualidade revisa o acabado, inclusive os halls diretos, e não soma. Imóvel acabado não passa do menor valor entre o fechado e o planejado; hall no acabamento é sempre liberado; revisado de hall não passa dos halls acabados. “Saldo” = o que ainda falta para a etapa seguinte.<br>' +
      '<b>Origem:</b> toques no celular, lidos ao vivo do banco. O checklist do tablet do fechamento não entra aqui (fica só no aparelho). Nada é estimado.<br>' +
      '<b>Rondas:</b> a qualidade registra uma ronda por setor (com ou sem erros). Na caixa de cada setor aparece o total de rondas do dia e os erros encontrados ali, por tipo. Na faixa da qualidade: total de rondas e o setor com mais erros (em empate, o primeiro da ordem de produção).<br>' +
      '<b>Tela sempre acesa:</b> no Modo TV e na tela cheia o painel pede ao navegador para não apagar a tela (aparece “Tela sempre acesa”). Se o navegador não aceitar, usa um vídeo mudo e minúsculo em loop. A política do Windows (domínio/TI) e as opções de energia podem prevalecer; nesse caso, em Configurações > Sistema > Energia > Tela e suspensão, escolha Nunca.<br>' +
      '<b>Modo TV:</b> abra painel-setores.html?tv=1 (ou o botão Modo TV). Mostra um setor por vez, em carrossel, na ordem do fluxo, com letras maiores; o próximo setor aparece a cada 15 s (ou ?tv=1&amp;seg=N). Indicador com a etapa e a barra de tempo. Sem botões e sem cursor; sai com Esc ou dois cliques. Reconecta sozinho se a internet cair. Fora do Modo TV o painel continua com todos os setores na mesma tela.</p></section>' +
      '<dialog id="ps-cfg" class="ps-dialog"><form method="dialog" id="ps-cfg-form"><h3>Metas diárias e tipos de erro</h3><div id="ps-cfg-metas" class="ps-cfg-metas"></div>' +
      '<label class="ps-cfg-erros">Tipos de erro da qualidade (um por linha)<textarea id="ps-cfg-erros" rows="6"></textarea></label>' +
      '<p class="ps-regra">Meta em branco = sem meta (mostra só o realizado). Os tipos de erro aparecem como botões na tela da Giselle.</p><p class="hgi-erro" id="ps-cfg-erro"></p>' +
      '<div class="ps-cfg-acoes"><button type="button" class="ps-btn" id="ps-cfg-fechar">Cancelar</button><button type="submit" class="ps-btn pri" id="ps-cfg-salvar">Salvar</button></div></form></dialog>';
    var inp = document.getElementById("ps-dia");
    inp.value = st.dia; inp.max = hoje();
    inp.onchange = function () { if (/^\d{4}-\d{2}-\d{2}$/.test(inp.value)) { st.dia = inp.value; st.seguirHoje = st.dia === hoje(); st.prev = {}; ouvirDia(); pintar(); } };
    var fs = document.getElementById("ps-f-setor");
    S.SETORES.forEach(function (s) { if (s.tipo === "lider") return; var o = document.createElement("option"); o.value = s.id; o.textContent = s.nome; fs.appendChild(o); });
    fs.onchange = function () { st.filtro = fs.value; pintar(); };
    document.getElementById("ps-cfg-abrir").onclick = abrirCfg;
    document.getElementById("ps-cfg-fechar").onclick = function () { document.getElementById("ps-cfg").close(); };
    document.getElementById("ps-cfg-form").onsubmit = salvarCfg;
    document.getElementById("ps-lan").addEventListener("click", function (ev) {
      var b = ev.target.closest && ev.target.closest("button[data-apagar]");
      if (!b) return;
      var id = b.getAttribute("data-apagar"), e = st.evs[id];
      if (!e || !confirm("Apagar este lançamento?\n" + hm(e.ts) + " · " + (e.nome || "") + " · " + descricao(e))) return;
      db("producaoSetores/eventos/" + st.dia + "/" + id).remove().catch(function () { alert("Não foi possível apagar."); });
    });
    /* linhas fixas, uma por setor, na ordem do fluxo: atualizadas no lugar (as animações só rodam quando o número muda) */
    var box = document.getElementById("ps-linhas");
    S.SETORES.forEach(function (sd, i) {
      var a = document.createElement("article");
      a.className = "ps-linha parado ps-eqlinha";
      a.setAttribute("data-id", sd.id);
      a.setAttribute("data-tipo", sd.tipo);
      a.setAttribute("tabindex", "0");
      a.setAttribute("title", "Toque para ver o detalhe do dia de cada pessoa");
      var seg = ""; for (var k = 0; k < S.SEGMENTOS; k++) seg += '<span style="--i:' + k + '"></span>';
      a.setAttribute("data-etapa", String(i + 1));
      a.innerHTML = '<div class="ps-cab-setor"><span class="ps-cab-n">' + (i + 1) + '</span><h4 class="ps-cab-nome">' + esc(sd.nome) + '</h4>' + (sd.etapa ? '<span class="ps-etapa">' + (sd.id === 'acabamento' ? 'etapa do fechado · hall direto soma' : 'etapa do ' + esc(sd.etapaDe) + ' · não soma') + '</span>' : "") + '</div>' +
        '<div class="ps-card"><div class="ps-card-txt">' +
        '<p class="ps-real"></p><p class="ps-tempo"></p><p class="ps-rondas" hidden></p></div>' +
        '<div class="ps-prog"><div class="ps-seg" aria-hidden="true">' + seg + '</div><p class="ps-meta"></p></div></div>' +
        '<div class="ps-eqs"></div>' +
        '<div class="ps-graf" data-setor="' + sd.id + '"><svg class="ps-svg" viewBox="0 0 640 200"></svg><div class="ps-legenda"></div><div class="ps-tip" hidden></div></div>' +
        '<div class="ps-pct ps-sem"><span class="ps-pct-n" data-v="0">0</span><small>' + esc(sd.unPl) + '</small></div>';
      a.addEventListener("click", function (ev) {
        if (modoTV()) return;
        if (ev.target.closest(".ps-legenda button, .ps-graf svg, .ps-tip")) return;
        st.aberto = st.aberto === sd.id ? "" : sd.id;
        pintarDetalheCorte();
        document.querySelectorAll(".ps-linha").forEach(function (x) { x.classList.toggle("ps-aberto", x.getAttribute("data-id") === st.aberto); });
      });
      box.appendChild(a);
    });
    var det = document.createElement("section");
    det.id = "ps-corte-detalhe"; det.className = "ps-sec ps-detalhe-corte"; det.hidden = true;
    var wrap = document.getElementById("ps-palco-wrap") || document.getElementById("ps-tela");
    wrap.parentNode.insertBefore(det, wrap.nextSibling);
    ajustarEscala();
  }

  /* ---------- palco 1920×1080: o acompanhamento inteiro (textos, barras, gráficos, dock) escala com a janela ---------- */
  var PALCO_W = 1920, PALCO_H = 1080;
  function ajustarEscala() {
    var wrap = document.getElementById("ps-palco-wrap");
    var palco = document.getElementById("ps-palco");
    var t = document.getElementById("ps-tela");
    if (!wrap || !palco || !t) return;
    var cabe = window.innerWidth >= 1000 && window.innerHeight >= 620;
    document.body.classList.toggle("ps-cabe", cabe);
    document.body.classList.toggle("ps-escala", cabe);
    if (!cabe) {
      document.documentElement.style.setProperty("--ps-escala", "1");
      wrap.style.width = ""; wrap.style.height = ""; wrap.style.marginTop = "";
      t.style.height = "";
      window.__psEscala = 1;
      return;
    }
    var tv = document.body.classList.contains("ps-tv");
    wrap.style.marginTop = "0px";
    wrap.style.width = "100%";
    wrap.style.height = "0px";
    var top = wrap.getBoundingClientRect().top;
    var pai = wrap.parentElement;
    var avW = tv ? window.innerWidth : Math.max(320, (pai && pai.clientWidth) || window.innerWidth);
    var avH = Math.max(240, window.innerHeight - Math.max(0, top));
    var s = Math.min(avW / PALCO_W, avH / PALCO_H);
    if (!(s > 0.05)) s = 1;
    s = Math.floor(s * 10000) / 10000;
    document.documentElement.style.setProperty("--ps-escala", String(s));
    wrap.style.width = (PALCO_W * s) + "px";
    wrap.style.height = (PALCO_H * s) + "px";
    var sobra = avH - PALCO_H * s;
    wrap.style.marginTop = (sobra > 1 ? Math.floor(sobra / 2) : 0) + "px";
    t.style.height = PALCO_H + "px";
    window.__psEscala = s;
    Array.prototype.forEach.call(document.querySelectorAll("#ps-palco canvas"), function (c) {
      if (c.__hgiFit) try { c.__hgiFit(); } catch (e) {}
    });
  }
  window.addEventListener("resize", ajustarEscala);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", ajustarEscala);
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement; }
  function telaCheia() {
    var el = document.documentElement;
    try {
      if (fsEl()) {
        var sair = document.exitFullscreen || document.webkitExitFullscreen;
        var r = sair && sair.call(document); if (r && r.catch) r.catch(function () {});
        return;
      }
      var p = el.requestFullscreen ? el.requestFullscreen() : (el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null);
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  function rotulosBotoes() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-acao=fs]"), function (b) { b.textContent = fsEl() ? "Sair da tela cheia" : "⛶ Tela cheia"; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-acao=tv]"), function (b) { b.textContent = document.body.classList.contains("ps-tv") ? "Sair do Modo TV" : "Modo TV"; });
  }
  document.addEventListener("fullscreenchange", function () { rotulosBotoes(); setTimeout(ajustarEscala, 60); atualizarWakeLock(); });
  document.addEventListener("webkitfullscreenchange", function () { rotulosBotoes(); setTimeout(ajustarEscala, 60); atualizarWakeLock(); });
  /* botões (barra e dock flutuante) funcionam sempre, quantas vezes for preciso, sem recarregar nem mudar a URL */
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-acao]");
    if (!b) return;
    var a = b.getAttribute("data-acao");
    if (a === "fs") telaCheia();
    else if (a === "tv") aplicarTV(!modoTV());
    mostrarDock();
  });
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("#ps-tvcar-bolas .ps-tvbol[data-slide]");
    if (!b || !modoTV()) return;
    ev.preventDefault();
    mostrarSlideTV(+b.getAttribute("data-slide") || 0, true);
    if (st.tvTimer) { clearInterval(st.tvTimer); st.tvTimer = 0; }
    st.tvTimer = setInterval(function () { avancarSlideTV(); }, (st.tvSeg || intervaloTVSeg()) * 1000);
  });
  /* dock flutuante: sempre visível (discreto) fora do modo TV; no modo TV aparece ao mexer o mouse ou tocar e some em 4 s */
  var timerDock = 0;
  function criarDock() {
    if (document.getElementById("ps-dock")) return;
    var d = document.createElement("div");
    d.id = "ps-dock"; d.className = "ps-dock"; d.setAttribute("role", "toolbar"); d.setAttribute("aria-label", "Modo de exibição");
    d.innerHTML = '<button type="button" data-acao="fs">⛶ Tela cheia</button><button type="button" data-acao="tv">Modo TV</button>';
    (document.getElementById("ps-palco") || document.body).appendChild(d);
    if (!document.getElementById("ps-nosleep")) {
      var v = document.createElement("video");
      v.id = "ps-nosleep"; v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("loop", "");
      v.muted = true; v.playsInline = true; v.loop = true; v.preload = "auto";
      v.setAttribute("aria-hidden", "true"); v.tabIndex = -1;
      document.body.appendChild(v);
    }
    rotulosBotoes();
  }
  function mostrarDock() {
    document.body.classList.add("ps-ativo");
    clearTimeout(timerDock);
    timerDock = setTimeout(function () { document.body.classList.remove("ps-ativo"); }, 4000);
  }
  ["mousemove", "pointerdown", "touchstart", "keydown"].forEach(function (n) {
    document.addEventListener(n, function () { if (modoTV()) mostrarDock(); }, { passive: true });
  });

  /* TV: se a tabela por obra não couber na faixa, reduz a fonte (até 16px) sem cortar nem rolar. */
  function ajustarTabelaTV(box) {
    var tab = box && box.querySelector(".ps-cadtab"); if (!tab) return;
    tab.style.fontSize = "";
    var base = parseFloat(getComputedStyle(tab).fontSize) || 30, px = base, guard = 0;
    while (guard++ < 20 && px > 16 && (tab.scrollHeight > box.clientHeight + 1 || tab.scrollWidth > box.clientWidth + 1)) {
      px -= 1; tab.style.fontSize = px + "px";
    }
  }
  function modoTV() { return document.body.classList.contains("ps-tv"); }
  var timersTV = [];
  function aplicarTV(on) {
    document.body.classList.toggle("ps-tv", !!on);
    timersTV.splice(0).forEach(clearInterval);
    clearTimeout(timerDock); document.body.classList.remove("ps-ativo");
    rotulosBotoes();
    document.querySelectorAll(".ps-linha.ps-foco").forEach(function (x) { x.classList.remove("ps-foco"); });
    if (on) {
      st.fsPorTV = !fsEl(); if (!fsEl()) telaCheia();
      iniciarCarrosselTV();
      mostrarDock();
    } else {
      pararCarrosselTV();
      if (st.fsPorTV && fsEl()) telaCheia();
      st.fsPorTV = false;
      pintar();
    }
    setTimeout(ajustarEscala, 60);
    atualizarWakeLock();
  }

  /* Mantém a tela acesa no modo TV e na tela cheia (Screen Wake Lock; reserva: vídeo mudo em loop). */
  function querTelaAcesa() { return modoTV() || !!fsEl(); }
  function pintarWake() {
    var el = document.getElementById("ps-wake");
    if (el) el.hidden = !st.wakeOk;
  }
  function pararVideoAceso() {
    var v = document.getElementById("ps-nosleep");
    if (!v) return;
    try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {}
  }
  function iniciarVideoAceso() {
    var v = document.getElementById("ps-nosleep");
    if (!v) { st.wakeOk = false; pintarWake(); return; }
    if (!v.getAttribute("src")) v.src = "media/tela-acesa.mp4";
    v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true;
    v.setAttribute("playsinline", ""); v.setAttribute("muted", "");
    var p = v.play();
    var ok = function () { if (querTelaAcesa()) { st.wakeOk = true; pintarWake(); } };
    if (p && p.then) p.then(ok).catch(function () { st.wakeOk = false; pintarWake(); });
    else ok();
  }
  function soltarWakeLock() {
    if (st.wake) { try { st.wake.release(); } catch (e) {} st.wake = null; }
    pararVideoAceso();
    st.wakeOk = false;
    pintarWake();
  }
  function pedirWakeLock() {
    if (!querTelaAcesa() || document.visibilityState === "hidden") { soltarWakeLock(); return; }
    if (st.wake) { st.wakeOk = true; pintarWake(); return; }
    if (navigator.wakeLock && navigator.wakeLock.request) {
      navigator.wakeLock.request("screen").then(function (lock) {
        if (!querTelaAcesa()) { try { lock.release(); } catch (e) {} return; }
        st.wake = lock;
        st.wakeOk = true;
        pintarWake();
        lock.addEventListener("release", function () {
          if (st.wake === lock) st.wake = null;
          if (querTelaAcesa() && document.visibilityState === "visible") setTimeout(atualizarWakeLock, 200);
        });
      }).catch(function () { iniciarVideoAceso(); });
      return;
    }
    iniciarVideoAceso();
  }
  function atualizarWakeLock() {
    if (querTelaAcesa() && document.visibilityState === "visible") pedirWakeLock();
    else soltarWakeLock();
  }
  document.addEventListener("visibilitychange", function () { atualizarWakeLock(); });
  /* destaque rotativo suave: um setor por vez */

  function intervaloTVSeg() {
    var m = /(?:\?|&)seg=(\d+)/.exec(location.search || "");
    var n = m ? parseInt(m[1], 10) : 15;
    if (!(n >= 5 && n <= 180)) n = 15;
    return n;
  }
  function iniciarCarrosselTV() {
    pararCarrosselTV(true);
    document.body.classList.add("ps-tv-carrossel");
    var seg = intervaloTVSeg();
    st.tvSeg = seg;
    document.documentElement.style.setProperty("--ps-tv-seg", seg + "s");
    if (st.tvSlide == null || st.tvSlide < 0) st.tvSlide = 0;
    montarBolasTV();
    mostrarSlideTV(st.tvSlide, false);
    st.tvTimer = setInterval(function () { avancarSlideTV(); }, seg * 1000);
    timersTV.push(st.tvTimer);
  }
  function pararCarrosselTV(manterIndice) {
    if (st.tvTimer) { clearInterval(st.tvTimer); st.tvTimer = 0; }
    document.body.classList.remove("ps-tv-carrossel");
    document.querySelectorAll(".ps-linha").forEach(function (x) {
      x.classList.remove("ps-tv-atual", "ps-tv-sai");
    });
    var car = document.getElementById("ps-tvcar");
    if (car) car.hidden = true;
    if (!manterIndice) st.tvSlide = 0;
  }
  function montarBolasTV() {
    var box = document.getElementById("ps-tvcar-bolas");
    if (!box) return;
    var ls = document.querySelectorAll("#ps-linhas > .ps-linha");
    var h = "";
    for (var i = 0; i < ls.length; i++) {
      var id = ls[i].getAttribute("data-id") || "";
      var et = ls[i].getAttribute("data-etapa") || String(i + 1);
      h += '<button type="button" class="ps-tvbol" data-slide="' + i + '" data-id="' + esc(id) + '" aria-label="Setor ' + et + ' de ' + ls.length + '"></button>';
    }
    box.innerHTML = h;
  }
  function avancarSlideTV() {
    var ls = document.querySelectorAll("#ps-linhas > .ps-linha");
    if (!ls.length) return;
    st.tvSlide = ((st.tvSlide || 0) + 1) % ls.length;
    mostrarSlideTV(st.tvSlide, true);
  }
  function mostrarSlideTV(i, anim) {
    var ls = document.querySelectorAll("#ps-linhas > .ps-linha");
    if (!ls.length) return;
    i = ((i % ls.length) + ls.length) % ls.length;
    var ant = document.querySelector("#ps-linhas > .ps-linha.ps-tv-atual");
    Array.prototype.forEach.call(ls, function (x, k) {
      if (!anim) x.style.transition = "none";
      x.classList.toggle("ps-tv-atual", k === i);
      x.classList.toggle("ps-tv-sai", !!(anim && ant && x === ant && k !== i));
    });
    if (!anim) {
      void (ls[0] && ls[0].offsetWidth);
      Array.prototype.forEach.call(ls, function (x) { x.style.transition = ""; });
    }
    st.tvSlide = i;
    var car = document.getElementById("ps-tvcar");
    if (car) car.hidden = false;
    var rot = document.getElementById("ps-tvcar-rot");
    var a = ls[i];
    var et = a ? (a.getAttribute("data-etapa") || String(i + 1)) : String(i + 1);
    var nome = "";
    if (a) {
      var h = a.querySelector(".ps-cab-nome");
      nome = h ? h.textContent : (a.getAttribute("data-id") || "");
    }
    if (rot) rot.textContent = et + " de " + ls.length + (nome ? " · " + nome : "");
    Array.prototype.forEach.call(document.querySelectorAll("#ps-tvcar-bolas .ps-tvbol"), function (b, k) {
      b.classList.toggle("on", k === i);
    });
    var bar = document.querySelector("#ps-tvcar .ps-tvtempo i");
    if (bar) {
      bar.style.animation = "none";
      void bar.offsetWidth;
      bar.style.animation = "";
    }
    /* o gráfico do slide que acabou de aparecer precisa do tamanho real */
    if (a) {
      var graf = a.querySelector(".ps-graf");
      if (graf && graf._ev) setTimeout(function () { desenharGrafico(graf, graf._ev, graf._setor || a.getAttribute("data-id")); }, 40);
    }
  }
  function focar() {
    var ls = document.querySelectorAll(".ps-linha");
    if (!ls.length) return;
    st.foco = ((st.foco == null ? -1 : st.foco) + 1) % ls.length;
    Array.prototype.forEach.call(ls, function (x, i) { x.classList.toggle("ps-foco", i === st.foco); });
  }
  /* repete a animação: barras esvaziam e enchem de novo, contadores sobem do zero */
  function replay() {
    Array.prototype.forEach.call(document.querySelectorAll(".ps-linha .ps-svg"), function (svg) {
      svg.classList.remove("ps-anima"); void svg.offsetWidth; svg.classList.add("ps-anima");
    });
    Array.prototype.forEach.call(document.querySelectorAll(".ps-linha"), function (a) {
      var segs = a.querySelectorAll(".ps-seg span");
      Array.prototype.forEach.call(segs, function (sp) { sp.classList.remove("on"); });
      setTimeout(function () { var m = +(a.getAttribute("data-seg") || 0); Array.prototype.forEach.call(segs, function (sp, i) { sp.classList.toggle("on", i < m); }); }, 500);
      var num = a.querySelector(".ps-pct-n"); num.setAttribute("data-v", "0");
      contar(num, +(num.getAttribute("data-alvo") || 0), num.getAttribute("data-suf") || "");
    });
  }
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && modoTV() && !fsEl()) aplicarTV(false); });
  document.addEventListener("dblclick", function (ev) { if (modoTV() && !(ev.target.closest && ev.target.closest("[data-acao]"))) { if (fsEl()) telaCheia(); aplicarTV(false); } });
  /* contador que sobe até o valor novo */
  function contar(el, alvo, suf) {
    var de = +(el.getAttribute("data-v") || 0), t0 = performance.now(), dur = 900;
    el.setAttribute("data-alvo", alvo); el.setAttribute("data-suf", suf);
    if (el._raf) cancelAnimationFrame(el._raf);
    if (de === alvo) { el.textContent = alvo + suf; return; }
    (function passo(t) {
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(de + (alvo - de) * e) + suf;
      if (k < 1) el._raf = requestAnimationFrame(passo); else { el.setAttribute("data-v", alvo); el._raf = 0; }
    })(t0);
  }
  function relogio() {
    var r = document.getElementById("ps-relogio"); if (r) r.textContent = hms(Date.now());
  }

  function barra(seg) {
    var h = '<div class="ps-seg" aria-hidden="true">';
    for (var i = 0; i < S.SEGMENTOS; i++) h += '<span' + (i < seg ? ' class="on"' : "") + "></span>";
    return h + "</div>";
  }
  function temposTxt(l) {
    var t = l.tempos.filter(function (x) { return x.ms != null; }).map(function (x) { return S.fmtDur(x.ms) + " " + x.rot.replace("por ", "por "); });
    return t.length ? t.join(" · ") : "sem tempo medido ainda";
  }
  function realizadoTxt(l) {
    var t = l.realizado + " " + (l.realizado === 1 ? l.un : l.unPl);
    if (l.tipo === "corte") t += " · " + plural(l.planilhasFim || 0, "planilha concluída", "planilhas concluídas");
    else if (l.tipo === "qualidade") t = plural(l.realizado, "avaliação", "avaliações") + " · " + (l.lajes || 0) + " imóveis · " + (l.halls || 0) + " halls";
    else if (l.id === "acabamento") { t += " · " + plural(l.halls, "hall", "halls"); if (l.hallsDireto) t += " (" + l.hallsEtapa + " etapa · " + l.hallsDireto + " hall direto)"; }
    else if (l.halls) t += " · " + plural(l.halls, "hall", "halls");
    return t;
  }


  /* ---------- cadeia por obra: Fechado | Acabado | Revisado | saldos ---------- */
  function ehDiaSel(ts) { return ts > 0 && S.diaSP(ts) === st.dia; }
  function celCad(n, cls) { return '<td class="ps-cad-n' + (cls ? " " + cls : "") + '">' + n + "</td>"; }
  function htmlCadeia(modo) {
    var c = st.cadeia;
    if (!c) return '<p class="ps-regra">Carregando…</p>';
    var obras = c.obras.filter(function (o) {
      var sa = o.saldoAcabar.apto + o.saldoAcabar.hall, sr = o.saldoRevisar.apto + o.saldoRevisar.hall;
      var temExc = o.excedeAcabado.apto + o.excedeRevisado.apto + o.excedeRevisado.hall > 0;
      var temDir = (o.hallDireto || 0) > 0;
      if (modo === "acabamento") return ((o.fechado.apto + o.fechado.hall) > 0 || temDir || o.acabado.hall > 0) && (sa > 0 || temDir || ehDiaSel(o.ultimoAcab) || temExc);
      if (modo === "qualidade") return (o.acabado.apto + o.acabado.hall) > 0 && (sr > 0 || ehDiaSel(o.ultimoRev) || temExc);
      return sa > 0 || sr > 0 || temDir || ehDiaSel(o.ultimoTs) || temExc;
    });
    if (!obras.length) return '<p class="ps-regra">Nenhuma obra com saldo ou lançamento neste dia.</p>';
    var cols = modo === "acabamento" ? [["Fechado", "fechado"], ["Acabado", "acabado"], ["Saldo", "saldoAcabar"]]
      : modo === "qualidade" ? [["Acabado", "acabado"], ["Revisado", "revisado"], ["Saldo", "saldoRevisar"]]
      : [["Fechado", "fechado"], ["Acabado", "acabado"], ["Saldo a acabar", "saldoAcabar"], ["Revisado", "revisado"], ["Saldo a revisar", "saldoRevisar"]];
    var tipos = [["apto", "Imóveis"], ["hall", "Halls"]];
    var temHall = obras.some(function (o) { return (o.hallDireto || 0) > 0 || cols.some(function (k) { return o[k[1]] && o[k[1]].hall > 0; }); });
    if (!temHall) tipos = [tipos[0]];
    var h = '<div class="ps-tab-wrap"><table class="ps-tab ps-cadtab"><thead><tr><th rowspan="2">Obra</th>';
    tipos.forEach(function (t) { h += '<th colspan="' + cols.length + '" class="ps-cad-grp">' + t[1] + "</th>"; });
    h += "</tr><tr>";
    tipos.forEach(function () { cols.forEach(function (k) { h += '<th class="ps-cad-n">' + k[0] + "</th>"; }); });
    h += "</tr></thead><tbody>";
    var limTot = false;
    obras.forEach(function (o) {
      var exc = o.excedeAcabado.apto + o.excedeRevisado.apto + o.excedeRevisado.hall > 0;
      h += "<tr><td><b>" + esc(o.obra) + "</b>" + (o.planejado ? ' <small class="ps-cad-plan">' + o.planejado + " planejados</small>" : "") + (o.hallDireto ? ' <small class="ps-cad-plan">' + o.hallDireto + (o.hallDireto === 1 ? " hall direto" : " halls direto") + "</small>" : "") + (exc ? ' <span class="ps-cad-alerta" title="Histórico passa da etapa anterior">⚠ passa do ' + (o.excedeAcabado.apto ? (o.excedeFechado.apto ? "fechado" : "planejado") : "acabado") + "</span>" : "") + (modo === "completo" ? ' <button type="button" class="aj-abrir ps-aj" data-chave="' + esc(o.chave) + '" aria-label="Editar quantidades de ' + esc(o.obra) + '">✎ Editar</button>' : "") + "</td>";
      tipos.forEach(function (t) {
        cols.forEach(function (k) {
          var v = o[k[1]][t[0]];
          var cls = /saldo/i.test(k[0]) ? (v > 0 ? "ps-cad-saldo" : "ps-cad-zero") : "";
          var det = "";
          if (t[0] === "hall" && k[1] === "acabado" && o.hallDireto) det = '<small class="ps-cad-det">' + o.hallEtapa + " etapa + " + o.hallDireto + " direto</small>";
          if (t[0] === "apto" && k[1] === "saldoAcabar" && o.planejado && o.planejado < o.fechado.apto) { det = '<small class="ps-cad-lim">* limite ' + o.planejado + " planejados</small>"; limTot = true; }
          h += '<td class="ps-cad-n' + (cls ? " " + cls : "") + '"><span class="ps-cad-num">' + v + "</span>" + det + "</td>";
        });
      });
      h += "</tr>";
    });
    var tot = c.totais;
    h += '<tr class="ps-cad-tot"><td>Total das obras</td>';
    tipos.forEach(function (t) { cols.forEach(function (k) {
      var detT = (limTot && t[0] === "apto" && k[1] === "saldoAcabar") ? '<small class="ps-cad-lim">* inclui limite do planejado</small>' : "";
      h += '<td class="ps-cad-n"><span class="ps-cad-num">' + tot[k[1]][t[0]] + "</span>" + detT + "</td>";
    }); });
    h += "</tr></tbody></table></div>";
    return h;
  }
  /* ---------- correções de quantidade (histórico e janela de edição) ---------- */
  function htmlAjustes() {
    var idChave = {}; ((st.cadeia && st.cadeia.obras) || []).forEach(function (o) { if (o.obraId) idChave[o.obraId] = o.chave; });
    var l = S.listaAjustes(st.cadAj, "", idChave);
    var h = '<details class="ps-aj-hist"' + (l.length ? "" : "") + '><summary>Correções de quantidade (' + l.length + ') · quem, quando, de quanto para quanto</summary>';
    if (!l.length) return h + '<p class="ps-regra">Nenhuma correção nos últimos 90 dias.</p></details>';
    h += '<div class="ps-tab-wrap"><table class="ps-tab"><thead><tr><th>Quando</th><th>Quem</th><th>Obra</th><th>O que mudou</th><th>Motivo</th></tr></thead><tbody>';
    l.slice(0, 40).forEach(function (a) {
      var d = sp(a.ts);
      h += "<tr><td>" + z(d.getUTCDate()) + "/" + z(d.getUTCMonth() + 1) + " " + hm(a.ts) + "</td><td>" + esc(a.nome) + "</td><td>" + esc(a.obra) + "</td><td><b>" + esc(S.textoAjuste(a)) + "</b></td><td>" + esc(a.motivo) + "</td></tr>";
    });
    return h + "</tbody></table></div></details>";
  }
  function abrirCorrecao(chave) {
    if (!window.HGIAjusteQtd || !st.cadeia || !st.cadeia.porChave[chave]) return;
    var sess = window.HGI && HGI.sessao || {};
    if (!sess.uid) return;
    window.HGIAjusteQtd.abrir({
      S: S,
      podeFechado: true,
      getObra: function () { return (st.cadeia && st.cadeia.porChave[chave]) || null; },
      historico: function () { var idChave = {}; ((st.cadeia && st.cadeia.obras) || []).forEach(function (o) { if (o.obraId) idChave[o.obraId] = o.chave; }); return S.listaAjustes(st.cadAj, chave, idChave); },
      quem: function () { return { uid: sess.uid, nome: String(sess.nome || "Diretoria").slice(0, 60), setor: "diretoria" }; },
      agora: function () { return Date.now(); },
      gravar: function (regs) {
        var dia = hoje(), up = {};
        regs.forEach(function (r) { up["producaoSetores/ajustes/" + dia + "/" + db("producaoSetores/ajustes/" + dia).push().key] = r; });
        return Promise.race([firebase.database().ref().update(up), new Promise(function (_, rej) { setTimeout(function () { rej(new Error("tempo")); }, 15000); })]);
      },
      onOk: function () {}
    });
  }
  function pintarCadeiaSecao() {
    var el = document.getElementById("ps-cadeia"); if (!el) return;
    el.innerHTML = htmlCadeia("completo") + '<p class="ps-regra">Produção = fechamento + hall direto (acabamento). Imóveis acabados e halls até o número fechado na obra são etapa e não somam. O excedente de hall é hall direto (acabamento) e conta como produzido, sem dupla contagem. A qualidade revisa o acabado (incluindo halls diretos) e não soma. Imóvel acabado não passa do menor entre fechado e planejado.</p>';
    el.insertAdjacentHTML("beforeend", htmlAjustes());
    Array.prototype.forEach.call(el.querySelectorAll(".ps-aj"), function (b) { b.onclick = function () { abrirCorrecao(b.getAttribute("data-chave")); }; });
    var det = el.querySelector(".ps-aj-hist"); if (det) { det.open = !!st.ajAberto; det.ontoggle = function () { st.ajAberto = det.open; }; }
  }


  function pintar() {
    if (!document.getElementById("ps-linhas")) return;
    var cad = cadastro();
    var linhas = S.linhasPainel(st.evs, st.lid, st.cfg.metas || {}, { cadeia: st.cadeia, fechamento: st.cadFech, setores: st.cadSet, dia: st.dia, ajustes: st.cadAj });
    var agora = Date.now();
    var sub = (ehHoje() ? "Hoje, " : "") + dataBR(st.dia) + " · do corte de fio à qualidade · tempo médio de produção por setor";
    var fechL = null; linhas.forEach(function (x) { if (x.id === "fechamento") fechL = x; });
    var acabL = null; linhas.forEach(function (x) { if (x.id === "acabamento") acabL = x; });
    var prodTxt = "";
    if (fechL) {
      prodTxt = " · produção do dia: " + plural(fechL.realizado, "apto", "aptos") + (fechL.halls ? " e " + plural(fechL.halls, "hall", "halls") : "") + " (fechamento)";
      if (acabL && acabL.hallsDireto) prodTxt += " + " + plural(acabL.hallsDireto, "hall direto", "halls direto") + " (acabamento)";
      var cf = fechL.corr;
      if (cf && (cf.apto || cf.hall)) prodTxt += " · " + S.textoCorrecoes(cf).replace("Correções:", "Correções no fechado:") ;
    }
    document.getElementById("ps-sub").textContent = sub + prodTxt;
    document.getElementById("ps-tvsub").textContent = (ehHoje() ? "Hoje, " : "") + dataBR(st.dia) + " · do corte de fio à qualidade" + prodTxt;
    var pronto = st.pronto.s && st.pronto.l;
    var live = st.erro ? '<span class="ps-ponto off"></span>Sem permissão ou sem conexão para ler os lançamentos.' :
      !st.conectado && pronto ? '<span class="ps-ponto off"></span>Reconectando…' :
      !pronto ? "Carregando…" : '<span class="ps-ponto' + (ehHoje() ? "" : " off") + '"></span>' + (ehHoje() ? "Ao vivo · atualizado " + hms(st.upd || agora) : "Dia fechado (histórico)");
    document.getElementById("ps-live").innerHTML = live;
    document.getElementById("ps-tvlive").innerHTML = live;
    linhas.forEach(function (l) {
      var a = document.querySelector('.ps-linha[data-id="' + l.id + '"]'); if (!a) return;
      var ativo = ehHoje() && l.ultimoTs && agora - l.ultimoTs <= ATIVO_MS;
      ["ativo", "feito", "parado"].forEach(function (c) { a.classList.remove(c); });
      a.classList.add(ativo ? "ativo" : l.realizado > 0 ? "feito" : "parado");
      pintarSetor(a, l, cad, agora);
      var prev = st.prev[l.id];
      if (prev != null && l.ultimoTs > prev) { a.classList.remove("ps-pulso"); void a.offsetWidth; a.classList.add("ps-pulso"); setTimeout(function () { a.classList.remove("ps-pulso"); }, 2600); }
      st.prev[l.id] = l.ultimoTs || 0;
    });
    pintarFaixa();
    pintarCadeiaSecao();
    pintarQualidade();
    pintarPessoas(linhas, cad);
    pintarLancamentos();
    pintarDetalheCorte();
    if (modoTV() && document.body.classList.contains("ps-tv-carrossel")) {
      if (!document.querySelector("#ps-linhas > .ps-linha.ps-tv-atual")) mostrarSlideTV(st.tvSlide || 0, false);
    }
  }
  /* Evolução por pessoa de qualquer setor: corte lê planilhas; os demais, lajes/halls/inspeções. */
  /* No tema escuro, preto/cinza-escuro da paleta original some no fundo; troca por branco, cinza-claro e laranja. */
  function corPainel(c) {
    var k = String(c || "").toLowerCase();
    var mapa = { "#111111": "#F3F3F3", "#111": "#F3F3F3", "#000000": "#F3F3F3", "#000": "#F3F3F3",
      "#5c5c5c": "#C8C8C8", "#8a8a8a": "#C0C0C0", "#b34700": "#FF9A4A" };
    return mapa[k] || c || "#E87731";
  }
  function evolucao(l, cad, agora) {
    var fim = ehHoje() ? agora : (l.ultimoTs || S.tsHoraSP(st.dia, 18));
    var ev = l.tipo === "corte" ? S.equipesCorte(st.evs, l.id, cad[l.id] || [], fim)
      : S.equipesUnidades(l.tipo === "lider" ? st.lid : st.evs, l.id, l.tipo, cad[l.id] || [], fim);
    ev.equipes = ev.equipes.filter(function (e) { return !ehTeste(e.nome); });
    ev.equipes.forEach(function (e) { e.cor = corPainel(e.cor); });
    ev.un = l.un; ev.unPl = l.unPl;
    return ev;
  }
  function seloTurno(tu) {
    if (!tu || tu.estado === "nao-iniciou") return "não iniciou";
    if (tu.estado === "em-turno") return "em turno " + S.horaSP(tu.desde);
    return "encerrado " + S.horaSP(tu.encerradoEm);
  }
  function pintarSetor(a, l, cad, agora) {
    var ev = evolucao(l, cad, agora);
    var corte = l.tipo === "corte";
    a.classList.toggle("ps-aberto", st.aberto === l.id);
    var uids = ev.equipes.map(function (e) { return e.uid; }).filter(Boolean);
    var card = S.resumoCartao({ evs: l.tipo === "lider" ? st.lid : st.evs, turnos: st.turnos, setor: l.id, tipo: l.tipo === "lider" ? "lider" : l.tipo, uids: uids, agora: agora });
    var resEl = a.querySelector(".ps-real");
    resEl.textContent = card.texto;
    /* correções de quantidade do dia (separadas dos lançamentos) */
    var corrEl = a.querySelector(".ps-corr");
    if (!corrEl) { corrEl = document.createElement("p"); corrEl.className = "ps-corr"; resEl.parentNode.insertBefore(corrEl, resEl.nextSibling); }
    var txtC = S.textoCorrecoes(l.corr);
    corrEl.textContent = txtC; corrEl.hidden = !txtC;
    resEl.classList.add("ps-resumo");
    var temEl = a.querySelector(".ps-tempo");
    if (temEl) temEl.hidden = true;
    var ronEl = a.querySelector(".ps-rondas");
    if (ronEl) {
      var txtR = (l.id !== "qualidade") ? S.textoRondaSetor(S.resumoRondas(st.rondas).porSetor[l.id], nomesErros()) : "";
      ronEl.textContent = txtR;
      ronEl.hidden = !txtR;
    }
    var porBox = a.querySelector(".ps-por-pessoa");
    if (!porBox) {
      porBox = document.createElement("div");
      porBox.className = "ps-por-pessoa";
      var hook = ronEl || resEl;
      if (hook && hook.parentNode) hook.parentNode.insertBefore(porBox, hook.nextSibling);
    }
    var pesRes = S.resumoPessoasCartao({
      evs: l.tipo === "lider" ? st.lid : st.evs,
      turnos: st.turnos,
      rondas: st.rondas,
      setor: l.id,
      tipo: l.tipo === "lider" ? "lider" : l.tipo,
      pessoas: ev.equipes.map(function (e) { return { uid: e.uid, nome: e.nome }; }),
      agora: agora
    });
    porBox.innerHTML = pesRes.map(function (p) { return "<p>" + esc(p.texto) + "</p>"; }).join("");
    porBox.hidden = !pesRes.length;
    var usaObra = l.tipo === "lider" || l.tipo === "unidade";
    var porObraBox = a.querySelector(".ps-por-obra");
    if (!porObraBox) {
      porObraBox = document.createElement("div");
      porObraBox.className = "ps-por-obra";
      if (porBox && porBox.parentNode) porBox.parentNode.insertBefore(porObraBox, porBox.nextSibling);
    }
    var poRes = usaObra ? S.resumoPorObra({
      evs: l.tipo === "lider" ? st.lid : st.evs,
      turnos: st.turnos,
      setor: l.id,
      tipo: l.tipo === "lider" ? "lider" : l.tipo,
      pessoas: ev.equipes.map(function (e) { return { uid: e.uid, nome: e.nome }; }),
      atuais: cad[l.id] || [],
      cadObras: st.obrasLid || {},
      agora: agora
    }) : { obras: [], pessoas: [] };
    var poPorUid = {};
    (poRes.pessoas || []).forEach(function (p) { if (p.uid) poPorUid[p.uid] = p; });
    if (usaObra) {
      porObraBox.innerHTML = poRes.obras.map(function (o) {
        var pes = (o.pessoasLista || []).map(function (pe) {
          var bits = [pe.nome];
          if (pe.marcado && !(pe.principal || pe.halls)) bits.push("sem lançamento hoje");
          else {
            bits.push(plural(pe.principal, l.un, l.unPl));
            if (pe.halls) bits.push(plural(pe.halls, "hall", "halls"));
            if (pe.finais && pe.finais.length) bits.push("finais " + pe.finais.join("; "));
            if (pe.tMedio != null) bits.push(S.fmtDur(pe.tMedio) + "/" + l.un);
            if (modoTV() && pe.primeiro && pe.ultimo) bits.push(S.horaSP(pe.primeiro) + "–" + S.horaSP(pe.ultimo));
          }
          return "<p>" + esc(bits.join(" · ")) + "</p>";
        }).join("");
        var tit = o.obra + " · " + plural(o.principal, l.un, l.unPl) + " hoje";
        if (o.halls) tit += " · " + plural(o.halls, "hall", "halls");
        if (o.qtd != null && !l.etapa) tit += " · " + o.principal + " de " + o.qtd + " no cadastro";
        if (o.finais && o.finais.length) tit += " · finais " + o.finais.join("; ");
        return '<div class="ps-obra-bloco"><p class="ps-obra-tit">' + esc(tit) + "</p>" + pes + "</div>";
      }).join("");
      porObraBox.hidden = !poRes.obras.length;
      porBox.hidden = true;
    } else {
      porObraBox.innerHTML = "";
      porObraBox.hidden = true;
    }
    /* equipes */
    var porUid = {}; (cad[l.id] || []).forEach(function (p) { porUid[p.uid] = p; });
    var box = a.querySelector(".ps-eqs");
    box.innerHTML = ev.equipes.map(function (e) {
      var pl = e.planilhaAtual, pr = e.progresso, agoraTxt, barra, linha;
      if (corte) {
        agoraTxt = pl && pr ? esc(pl.obra || "") + (pl.finais ? " · finais " + esc(pl.finais) : "") + " · pág " + pr.atual + " de " + pr.total : "sem planilha aberta";
        barra = pl && pr ? pr.pct : 0;
        linha = plural(e.paginas, "pág", "págs") + " · " + plural(e.planilhasFim, "planilha", "planilhas") + (e.tPagina != null ? " · " + S.fmtDur(e.tPagina) + "/pág" : "");
        var tuC = S.resumoTurno(st.turnos, e.uid, agora), prC = S.prodPorHora(e.paginas, tuC.ms);
        if (prC != null) linha += " · " + String(prC).replace(".", ",") + " pág/h";
      } else {
        var p = porUid[e.uid];
        agoraTxt = ehHoje() && p ? esc(agoraDe(l.id, p)) : (e.obra ? "obra " + esc(e.obra) : "sem lançamentos");
        if (ehHoje() && !p && e.obra) agoraTxt = "obra " + esc(e.obra);
        barra = e.share;
        linha = plural(e.paginas, l.un, l.unPl) + (e.halls && l.tipo !== "qualidade" ? " · " + plural(e.halls, "hall", "halls") : "") + (e.tPagina != null ? " · " + S.fmtDur(e.tPagina) + "/" + l.un : "") + (ev.total ? " · " + e.share + "% do setor" : "");
        var tuU = S.resumoTurno(st.turnos, e.uid, agora), prU = S.prodPorHora(e.paginas, tuU.ms);
        if (prU != null) linha += " · " + String(prU).replace(".", ",") + " " + l.un + "/h";
        var poP = poPorUid[e.uid];
        if (poP && (l.tipo === "lider" || l.tipo === "unidade")) {
          if (poP.obras && poP.obras.length) {
            linha = (poP.obras.length === 1
              ? (plural(poP.principal, l.un, l.unPl) + (poP.halls ? " · " + plural(poP.halls, "hall", "halls") : "") + " em " + poP.obras[0].obra)
              : (plural(poP.principal, l.un, l.unPl) + " · " + poP.obras.map(function (o) { return o.obra + " " + o.principal; }).join(", ")))
              + (poP.obras.length === 1 && poP.obras[0].tMedio != null ? " · " + S.fmtDur(poP.obras[0].tMedio) + "/" + l.un : "")
              + (ev.total && poP.principal ? " · " + Math.round(poP.principal * 100 / (poRes.totalPrincipal || ev.total)) + "% do setor" : "");
            agoraTxt = poP.obras.map(function (o) {
              var s = o.obra + " · " + plural(o.principal, l.un, l.unPl) + " hoje";
              if (o.halls) s += " · " + plural(o.halls, "hall", "halls");
              if (o.finais && o.finais.length) s += " · finais " + o.finais.join("; ");
              if (o.qtd != null && !l.etapa) s += " · " + o.principal + " de " + o.qtd + " no cadastro";
              return s;
            }).join(" · ");
            if (poP.obraAtual && !poP.obras.some(function (o) { return o.obra === poP.obraAtual && (o.principal || o.halls); }) ) {
              agoraTxt = (agoraTxt ? agoraTxt + " · " : "") + poP.obraAtual + " (sem lançamento hoje)";
            }
          } else if (poP.obraAtual) {
            agoraTxt = poP.obraAtual + " (sem lançamento hoje)";
          }
        }
      }
      var tu = S.resumoTurno(st.turnos, e.uid, agora);
      if (modoTV()) {
        var pri = 0, ult = 0;
        if (poPorUid[e.uid]) { pri = poPorUid[e.uid].primeiro; ult = poPorUid[e.uid].ultimo; }
        else if (typeof pesRes !== "undefined") {
          pesRes.forEach(function (r) { if (r.uid === e.uid) { pri = r.primeiro; ult = r.ultimo; } });
        }
        if (pri && ult) {
          var hx = S.horaSP(pri) + "–" + S.horaSP(ult);
          if (agoraTxt && agoraTxt.indexOf(hx) < 0) agoraTxt += " · " + hx;
          else if (!agoraTxt) agoraTxt = hx;
        }
      }
      return '<div class="ps-eq" style="--eq:' + e.cor + '">' +
        '<div class="ps-eq-topo">' +
          '<b>' + esc(e.nome) + '</b>' +
          '<span class="ps-eq-n">' + linha + '</span>' +
          '<span class="ps-eq-turno ' + tu.estado + '">' + esc(seloTurno(tu)) + '</span>' +
        '</div>' +
        '<div class="ps-mini' + (barra ? "" : " ps-mini-vazia") + '" aria-hidden="true"><i style="width:' + barra + '%"></i></div>' +
        (agoraTxt ? '<span class="ps-eq-pl">' + agoraTxt + '</span>' : '') +
        '</div>';
    }).join("") || '<p class="ps-eq-vazio">sem responsável cadastrado</p>';
    a.classList.toggle("ps-eqs-" + 1, ev.equipes.length <= 1);
    a.style.setProperty("--n", Math.max(1, ev.equipes.length));
    /* barra de 12 segmentos: com meta = progresso da meta; sem meta = quanto cada pessoa fez (uma cor por pessoa) */
    var segs = a.querySelectorAll(".ps-seg span"), cores = [], acesos;
    if (l.meta) { acesos = l.seg; for (var i = 0; i < acesos; i++) cores.push(""); }
    else {
      var idx = S.segmentosPartilha(ev.equipes.map(function (e) { return e.paginas; }), S.SEGMENTOS);
      acesos = idx.length; cores = idx.map(function (k) { return ev.equipes[k].cor; });
    }
    a.setAttribute("data-seg", acesos);
    Array.prototype.forEach.call(segs, function (sp, i) {
      sp.classList.toggle("on", i < acesos);
      if (cores[i]) sp.style.setProperty("--c", cores[i]); else sp.style.removeProperty("--c");
    });
    if (l.etapa) {
      var cadBox = a.querySelector(".ps-cadeia");
      if (!cadBox) { cadBox = document.createElement("div"); cadBox.className = "ps-cadeia"; }
      var destino = modoTV() ? a : porObraBox.parentNode;
      if (cadBox.parentNode !== destino) {
        if (destino === a) a.appendChild(cadBox);
        else porObraBox.parentNode.insertBefore(cadBox, porObraBox.nextSibling);
      }
      cadBox.innerHTML = htmlCadeia(l.id === "qualidade" ? "qualidade" : "acabamento");
      a.classList.toggle("ps-com-cadeia", modoTV());
      if (modoTV()) requestAnimationFrame(function () { ajustarTabelaTV(cadBox); });
    }
    /* TV: esconde o gráfico quando não há lançamento no dia (coluna vazia) */
    if (modoTV()) {
      var grafEl = a.querySelector(".ps-graf");
      var vazioGraf = !(ev.total > 0);
      a.classList.toggle("ps-graf-vazio", vazioGraf);
      if (grafEl) grafEl.hidden = vazioGraf;
    }
    a.querySelector(".ps-meta").textContent = l.etapa ? (ev.total ? ev.total + " " + l.etapaRot + " no dia · " + (l.id === "acabamento" ? "imóveis e halls até o fechado não somam; hall direto conta como produzido" : "etapa do " + l.etapaDe + ", não soma na produção") + " · cada cor é uma pessoa" : (l.id === "acabamento" ? "imóveis e halls até o fechado não somam; hall direto conta como produzido" : "etapa do " + l.etapaDe + " · não soma na produção") + " · aguardando lançamentos") : l.meta ? ev.total + " de " + l.meta + " " + l.unPl + " (meta do dia)" : (ev.total ? "sem meta · cada cor é uma pessoa" : "sem meta · aguardando lançamentos");
    var num = a.querySelector(".ps-pct-n"), sm = a.querySelector(".ps-pct small");
    a.querySelector(".ps-pct").classList.toggle("ps-sem", l.pct == null);
    if (l.etapa) { contar(num, l.realizado, ""); sm.textContent = l.etapaRot + " hoje"; }
    else if (l.pct != null) { contar(num, l.pct, "%"); sm.textContent = ev.total + " de " + l.meta + " " + l.unPl; }
    else { contar(num, l.realizado, ""); sm.textContent = l.realizado === 1 ? l.un : l.unPl; }
    a.querySelector(".ps-prog").setAttribute("title", a.querySelector(".ps-meta").textContent);
    desenharGrafico(a.querySelector(".ps-graf"), ev, l.id);
  }
  function pintarDetalheCorte() {
    var el = document.getElementById("ps-corte-detalhe"); if (!el) return;
    if (modoTV() || !st.aberto) { el.hidden = true; el.innerHTML = ""; return; }
    var def = S.setorDef(st.aberto);
    var linha = S.linhasPainel(st.evs, st.lid, st.cfg.metas || {}, { cadeia: st.cadeia, fechamento: st.cadFech, setores: st.cadSet, dia: st.dia, ajustes: st.cadAj }).filter(function (x) { return x.id === st.aberto; })[0];
    var ev = evolucao(linha, cadastro(), Date.now());
    var h = "<h3>" + esc(def ? def.nome : st.aberto) + ' <small>detalhe do dia · toque de novo na linha para fechar</small></h3><div class="ps-det-eqs">';
    ev.equipes.forEach(function (e) {
      if (def.tipo === "corte") {
        h += '<div class="ps-det-eq" style="--eq:' + e.cor + '"><h4>' + esc(e.nome) + "</h4><p>" + plural(e.paginas, "página", "páginas") + " · " + plural(e.planilhasFim, "planilha concluída", "planilhas concluídas") +
          (e.tPagina != null ? " · " + S.fmtDur(e.tPagina) + " por página" : "") + "</p><ul>";
        if (!e.planilhas.length) h += "<li>Nenhuma planilha neste dia.</li>";
        e.planilhas.forEach(function (pl) {
          var pr = S.progressoPlanilha(pl);
          h += "<li><b>" + esc(pl.obra || "") + "</b> · finais " + esc(pl.finais || "—") + " · " + (pl.fim ? "concluída, " + pl.feitas + " de " + pl.paginas + " págs · " + hm(pl.inicio) + "–" + hm(pl.fim) : "em andamento, pág " + pr.atual + " de " + pr.total + " · desde " + hm(pl.inicio)) + "</li>";
        });
      } else {
        h += '<div class="ps-det-eq" style="--eq:' + e.cor + '"><h4>' + esc(e.nome) + "</h4><p>" + plural(e.paginas, def.un, def.unPl) + (e.halls && def.tipo !== "qualidade" ? " · " + plural(e.halls, "hall", "halls") : "") +
          (e.tPagina != null ? " · " + S.fmtDur(e.tPagina) + " por " + def.un : "") + "</p><ul>";
        if (!e.pontos.length) h += "<li>Nenhum lançamento neste dia.</li>";
        e.pontos.slice(-12).reverse().forEach(function (p) {
          h += "<li><b>" + S.horaSP(p.ts) + "</b> · " + esc(p.obra || "sem obra") + " · " + (def.tipo === "qualidade" ? "avaliação " : "") + "nº " + p.n + (p.unidade === "hall" ? " (hall)" : "") + "</li>";
        });
      }
      h += "</ul></div>";
    });
    h += "</div>";
    el.innerHTML = h; el.hidden = false;
  }

  /* Gráfico de linhas acumuladas (páginas × hora), uma cor por equipe. Interativo só fora do modo TV. */
  function desenharGrafico(host, ev, setor) {
    if (!host) return;
    var svg = host.querySelector(".ps-svg"), leg = host.querySelector(".ps-legenda"), tip = host.querySelector(".ps-tip");
    if (!host._ligado) {
      host._ligado = true;
      host.addEventListener("mousemove", function (e) { if (!modoTV()) tipGraf(host, e.clientX, e.clientY); });
      host.addEventListener("touchstart", function (e) { if (modoTV()) return; var t = e.changedTouches[0]; if (t) tipGraf(host, t.clientX, t.clientY); }, { passive: true });
      host.addEventListener("touchmove", function (e) { if (modoTV()) return; var t = e.changedTouches[0]; if (t) tipGraf(host, t.clientX, t.clientY); }, { passive: true });
      host.addEventListener("mouseleave", function () { if (tip) tip.hidden = true; });
      leg.addEventListener("click", function (e) {
        if (modoTV()) return;
        var b = e.target.closest("button[data-uid]"); if (!b) return;
        e.stopPropagation();
        var k = setor + "|" + b.getAttribute("data-uid");
        st.ocultas[k] = !st.ocultas[k];
        desenharGrafico(host, host._ev, setor);
      });
    }
    if (!host._ro && window.ResizeObserver) {
      host._ro = new ResizeObserver(function () {
        var rr = svg.getBoundingClientRect();
        if (host._ev && host._tam !== Math.max(220, Math.round(rr.width)) + "x" + Math.max(56, Math.round(rr.height))) desenharGrafico(host, host._ev, setor);
      });
      host._ro.observe(svg);
    }
    host._ev = ev; host._setor = setor;
    leg.innerHTML = ev.equipes.map(function (e) {
      var off = !!st.ocultas[setor + "|" + e.uid];
      return '<button type="button" data-uid="' + esc(e.uid) + '" class="' + (off ? "off" : "") + '" style="--eq:' + e.cor + '" ' + (modoTV() ? "tabindex='-1'" : "") + ">" + esc(e.nome) + " <small>" + e.paginas + "</small></button>";
    }).join("");
    var rc = svg.getBoundingClientRect();
    var W = Math.max(220, Math.round(rc.width || 640)), H = Math.max(56, Math.round(rc.height || 200));
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    var pl = 26, pr = 10, pt = 8, pb = 18, iw = W - pl - pr, ih = H - pt - pb;
    var horas = ev.horas || [6, 12, 18];
    var vis = ev.equipes.filter(function (e) { return !st.ocultas[setor + "|" + e.uid]; });
    var max = 1;
    vis.forEach(function (e) { e.serieHoras.forEach(function (v) { if (v > max) max = v; }); e.pontos.forEach(function (p) { if (p.n > max) max = p.n; }); });
    var passo = max <= 5 ? 1 : max <= 10 ? 2 : max <= 20 ? 5 : max <= 50 ? 10 : 20;
    while (ih / (max / passo) < 15 && passo < 100) passo *= 2;
    max = Math.max(passo, Math.ceil(max / passo) * passo);
    function Xh(h) {
      var a0 = horas[0], a1 = horas[horas.length - 1];
      return pl + (a1 === a0 ? iw / 2 : (h - a0) / (a1 - a0) * iw);
    }
    function Xts(ts) { var p = S.partesSP(ts); return Xh(p.h + p.m / 60 + p.s / 3600); }
    function Y(v) { return pt + ih - v / max * ih; }
    var html = "";
    for (var v = 0; v <= max; v += passo) {
      html += '<line class="ps-g-grid" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>';
      html += '<text class="ps-g-rot" x="' + (pl - 4) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v + "</text>";
    }
    horas.forEach(function (h, i) {
      if (i !== 0 && i !== horas.length - 1 && h % 2) return;
      html += '<text class="ps-g-rot" x="' + Xh(h) + '" y="' + (H - 4) + '" text-anchor="middle">' + h + "h</text>";
    });
    var ptsHit = [];
    vis.forEach(function (e) {
      var d = "", prev = null;
      /* começa em 0 na primeira hora, depois cada página, e segura até a hora atual */
      var pts = [{ ts: S.tsHoraSP(ev.dia, horas[0]), n: 0 }].concat(e.pontos);
      var ultimo = e.pontos.length ? e.pontos[e.pontos.length - 1].n : 0;
      var fimX = ehHoje() && ev.dia === hoje() ? Math.min(Date.now(), S.tsHoraSP(ev.dia, horas[horas.length - 1] + 1) - 1) : S.tsHoraSP(ev.dia, horas[horas.length - 1] + 1) - 1;
      pts.push({ ts: fimX, n: ultimo, _fim: true });
      pts.forEach(function (p) {
        var x = Xts(p.ts), y = Y(p.n);
        d += (prev == null ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1) + " ";
        /* degrau: horizontal até o novo ponto, depois sobe — já é linear no tempo, ok */
        prev = p;
        if (!p._fim && p.n > 0) ptsHit.push({ x: x, y: y, e: e, p: p });
      });
      html += '<path class="ps-g-linha" data-uid="' + esc(e.uid) + '" stroke="' + e.cor + '" d="' + d + '" fill="none" pathLength="1000"/>';
      e.pontos.forEach(function (p) {
        html += '<circle class="ps-g-pt" cx="' + Xts(p.ts).toFixed(1) + '" cy="' + Y(p.n).toFixed(1) + '" r="4.5" fill="' + e.cor + '"/>';
      });
    });
    svg.innerHTML = html;
    host._hit = ptsHit;
    host._map = { W: W, H: H, svg: svg };
    host._tam = W + "x" + H;
    if (modoTV()) { svg.classList.remove("ps-anima"); void svg.offsetWidth; svg.classList.add("ps-anima"); }
    else svg.classList.remove("ps-anima");
  }
  function tipGraf(host, cx, cy) {
    var tip = host.querySelector(".ps-tip"), hits = host._hit || [];
    if (!hits.length || !tip) { if (tip) tip.hidden = true; return; }
    var r = host.querySelector(".ps-svg").getBoundingClientRect();
    var W = host._map.W, H = host._map.H;
    var x = (cx - r.left) / r.width * W, y = (cy - r.top) / r.height * H;
    var best = null, bd = 1e9;
    hits.forEach(function (h) { var d = (h.x - x) * (h.x - x) + (h.y - y) * (h.y - y); if (d < bd) { bd = d; best = h; } });
    if (!best || bd > 55 * 55) { tip.hidden = true; return; }
    var p = best.p, e = best.e;
    tip.innerHTML = "<b>" + esc(e.nome) + "</b> · " + S.horaSP(p.ts) + "<br>" + p.n + " " + (p.n === 1 ? (host._ev.un === "pág" ? "página" : host._ev.un) : (host._ev.unPl === "págs" ? "páginas" : host._ev.unPl)) +
      (p.halls ? " · " + p.halls + (p.halls === 1 ? " hall" : " halls") : "") +
      (p.obra ? " · " + esc(p.obra) : "") + (p.finais ? " · finais " + esc(p.finais) : "") +
      (p.pagina ? " · pág " + p.pagina + "/" + p.paginas : "");
    tip.hidden = false;
    var left = (best.x / W) * r.width, top = (best.y / H) * r.height;
    tip.style.left = Math.max(8, Math.min(r.width - 180, left + 12)) + "px";
    tip.style.top = Math.max(4, top - 52) + "px";
  }
  function pintarFaixa() {
    var q = S.resumoQualidade(st.evs), n = nomesErros();
    var tipos = Object.keys(q.porTipo).sort(function (a, b) { return q.porTipo[b] - q.porTipo[a]; }).slice(0, 3);
    var it = function (rot, val) { return '<div class="ps-qi"><span>' + rot + "</span><b>" + val + "</b></div>"; };
    var rn = S.resumoRondas(st.rondas);
    var mais = rn.maisErros;
    document.getElementById("ps-qfaixa").innerHTML = '<span class="ps-qrot">Qualidade</span>' +
      it("Avaliações", q.inspecoes + ' <small>' + q.lajes + " imóveis · " + q.halls + " halls</small>") +
      it("Peso", q.comPeso ? dec(q.pesoTotal) + " kg <small>médio " + dec(q.pesoMedio) + " kg</small>" : "—") +
      it("Retrabalho", q.retrabalhoPct == null ? "—" : dec(q.retrabalhoPct) + "% <small>" + q.comRetrabalho + " de " + q.inspecoes + "</small>") +
      it("Erros", q.erros + (q.errosPorInspecao == null ? "" : " <small>" + dec(q.errosPorInspecao) + " por avaliação</small>")) +
      it("Mais frequentes", tipos.length ? tipos.map(function (k) { return esc(n[k] || S.ERROS_PADRAO[k] || k) + " <small>" + q.porTipo[k] + "</small>"; }).join(" · ") : "—") +
      it("Rondas", rn.n + (mais ? " <small>mais erros: " + esc(mais.nome) + " · " + mais.erros + (mais.erros === 1 ? " erro" : " erros") + "</small>" : (rn.n ? " <small>sem erros nas rondas</small>" : "")));
  }

  function nomesErros() { var t = st.cfg.errosQualidade && Object.keys(st.cfg.errosQualidade).length ? st.cfg.errosQualidade : S.ERROS_PADRAO; return t; }
  function pintarQualidade() {
    var q = S.resumoQualidade(st.evs), nomes = nomesErros();
    var kp = function (rot, val, sub) { return '<div class="ps-kpi"><span>' + rot + "</span><b>" + val + "</b><small>" + (sub || "") + "</small></div>"; };
    var h = '<div class="ps-kpis">' +
      kp("Avaliações", q.inspecoes, q.lajes + " imóveis · " + q.halls + " halls") +
      kp("Peso total", q.comPeso ? dec(q.pesoTotal) + " kg" : "—", q.comPeso ? "médio " + dec(q.pesoMedio) + " kg (" + q.comPeso + " com peso)" : "nenhum peso informado") +
      kp("Retrabalho", q.retrabalhoPct == null ? "—" : dec(q.retrabalhoPct) + "%", q.comRetrabalho + " de " + q.inspecoes + " avaliações") +
      kp("Erros", q.erros, q.errosPorInspecao == null ? "" : dec(q.errosPorInspecao) + " por avaliação · " + q.semErro + " sem erro") + "</div>";
    var tipos = Object.keys(q.porTipo).sort(function (a, b) { return q.porTipo[b] - q.porTipo[a]; });
    if (tipos.length) {
      var max = q.porTipo[tipos[0]];
      h += '<div class="ps-erros">' + tipos.map(function (k) {
        return '<div class="ps-erro"><span>' + esc(nomes[k] || S.ERROS_PADRAO[k] || k) + '</span><div class="ps-erro-barra"><i style="width:' + Math.round(q.porTipo[k] / max * 100) + '%"></i></div><b>' + q.porTipo[k] + "</b></div>";
      }).join("") + "</div>";
    } else h += '<p class="ps-regra">' + (q.inspecoes ? "Nenhum erro marcado nas avaliações do dia." : "Nenhuma avaliação lançada neste dia.") + "</p>";
    document.getElementById("ps-qual").innerHTML = h;
  }

  function pintarPessoas(linhas, cad) {
    var rows = [];
    linhas.forEach(function (l) {
      var vistos = {};
      (cad[l.id] || []).forEach(function (p) { vistos[p.uid] = 1; rows.push({ l: l, nome: p.nome, agora: agoraDe(l.id, p), r: l.pessoas[p.uid] || l.pessoas[p.nome] }); });
      Object.keys(l.pessoas).forEach(function (u) { if (!vistos[u] && !ehTeste(l.pessoas[u].nome)) rows.push({ l: l, nome: l.pessoas[u].nome, agora: "", r: l.pessoas[u] }); });
    });
    var h = '<div class="ps-tab-wrap"><table class="ps-tab"><thead><tr><th>Setor</th><th>Pessoa</th>' + (ehHoje() ? "<th>Agora</th>" : "") + "<th>No dia</th><th>Tempo médio</th><th>Último</th></tr></thead><tbody>";
    rows.forEach(function (x) {
      var r = x.r, l = x.l, dia = "—";
      if (r) {
        if (l.tipo === "corte") dia = plural(r.itens, "página", "páginas") + (r.planilhasFim ? " · " + plural(r.planilhasFim, "planilha", "planilhas") : "");
        else if (l.tipo === "qualidade") dia = plural(r.itens, "avaliação", "avaliações");
        else dia = r.principal + " " + (r.principal === 1 ? l.un : l.unPl) + (r.halls ? " · " + plural(r.halls, "hall", "halls") : "");
      }
      h += "<tr><td>" + esc(l.nome) + "</td><td><b>" + esc(x.nome) + "</b></td>" + (ehHoje() ? "<td>" + esc(x.agora || "—") + "</td>" : "") +
        "<td>" + esc(dia) + "</td><td>" + (r ? esc(S.fmtDur(r.tItem)) + (r.tItem != null ? " por " + esc(l.un) : "") : "—") + "</td><td>" + (r ? hm(r.ultimoTs) : "—") + "</td></tr>";
    });
    h += "</tbody></table></div>";
    document.getElementById("ps-pessoas").innerHTML = rows.length ? h : '<p class="ps-regra">Ninguém cadastrado.</p>';
  }

  function descricao(e) {
    if (e.tipo === "inicio") return "começou planilha · " + (e.obra || "") + " · finais " + (e.finais || "") + " · " + plural(+e.paginas || 0, "página", "páginas");
    if (e.tipo === "pagina") return "fim da página " + e.pagina + " de " + e.paginas + " · " + (e.obra || "");
    if (e.tipo === "fim") return "fim da planilha (pág " + e.pagina + " de " + e.paginas + ") · " + (e.obra || "");
    if (e.tipo === "inspecao") {
      var n = nomesErros(), t = Object.keys(e.tiposErro || {}).map(function (k) { return (n[k] || k) + " " + e.tiposErro[k]; }).join(", ");
      return "avaliou " + (e.unidade === "hall" ? "hall" : "imóvel") + " · " + (e.obra || "") + (e.peso != null ? " · " + dec(e.peso) + " kg" : "") + " · " + (e.retrabalho ? "com retrabalho" : "sem retrabalho") + " · " + (e.erros ? plural(e.erros, "erro", "erros") + (t ? " (" + t + ")" : "") : "sem erro") + (e.obs ? " · “" + e.obs + "”" : "");
    }
    return "+1 " + (e.unidade === "hall" ? "hall" : (e.setor === "acabamento" ? "imóvel" : "laje")) + " · " + (e.obra || "");
  }
  function pintarLancamentos() {
    var arr = S.lista(st.evs).filter(function (e) { return !st.filtro || e.setor === st.filtro; }).reverse();
    document.getElementById("ps-lan-n").textContent = arr.length + (arr.length === 1 ? " lançamento" : " lançamentos") + " · mais recente primeiro";
    if (!arr.length) { document.getElementById("ps-lan").innerHTML = '<p class="ps-regra">Nenhum lançamento neste dia.</p>'; return; }
    document.getElementById("ps-lan").innerHTML = '<ul class="ps-lan">' + arr.slice(0, 300).map(function (e) {
      var d = S.setorDef(e.setor);
      return "<li><time>" + hm(e.ts) + "</time><span class=\"ps-lan-s\">" + esc(d ? d.nome : e.setor) + "</span><b>" + esc(e.nome || "") + "</b><span class=\"ps-lan-d\">" + esc(descricao(e)) + '</span><button type="button" class="ps-x" data-apagar="' + esc(e.id) + '" title="Apagar este lançamento">Apagar</button></li>';
    }).join("") + "</ul>";
  }

  /* ---------- metas e tipos de erro ---------- */
  function abrirCfg() {
    var metas = st.cfg.metas || {}, box = document.getElementById("ps-cfg-metas");
    box.innerHTML = S.SETORES.filter(function (s) { return !s.etapa; }).map(function (s) {
      var v = metas[s.id] != null ? metas[s.id] : (S.METAS_PADRAO[s.id] || "");
      return '<label>' + esc(s.nome) + ' <small>' + esc(s.metaRot) + '</small><input type="number" min="0" step="1" data-meta="' + s.id + '" value="' + esc(v) + '"></label>';
    }).join("");
    var n = nomesErros();
    document.getElementById("ps-cfg-erros").value = Object.keys(n).map(function (k) { return n[k]; }).join("\n");
    document.getElementById("ps-cfg-erro").textContent = "";
    document.getElementById("ps-cfg").showModal();
  }
  function salvarCfg(ev) {
    ev.preventDefault();
    var metas = {}, ok = true;
    Array.prototype.forEach.call(document.querySelectorAll("[data-meta]"), function (i) {
      var v = String(i.value).trim(); if (v === "") return;
      var n = Number(v); if (!(n > 0 && n <= 100000)) { ok = false; return; }
      metas[i.getAttribute("data-meta")] = Math.round(n);
    });
    var erros = {};
    document.getElementById("ps-cfg-erros").value.split(/\n/).map(function (x) { return x.trim().slice(0, 40); }).filter(Boolean).slice(0, 20).forEach(function (rot) {
      var k = S.chaveErro(rot); if (k && !erros[k]) erros[k] = rot;
    });
    if (!ok) { document.getElementById("ps-cfg-erro").textContent = "Meta precisa ser um número maior que zero (ou em branco)."; return; }
    if (!Object.keys(erros).length) { document.getElementById("ps-cfg-erro").textContent = "Deixe pelo menos um tipo de erro."; return; }
    /* fechamento sem meta digitada volta ao padrão de 50 */
    var up = { metas: Object.keys(metas).length ? metas : null, errosQualidade: erros, atualizadoEm: Date.now(), atualizadoPor: (HGI.sessao && HGI.sessao.uid) || "diretoria" };
    db("producaoSetores/config").update(up).then(function () { document.getElementById("ps-cfg").close(); }).catch(function () { document.getElementById("ps-cfg-erro").textContent = "Não foi possível salvar. Confira a conexão."; });
  }

  var querTV = /(?:\?|&)tv=1(?:&|$)/.test(location.search);
  if (querTV) document.body.classList.add("ps-tv");
  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") { HGI.mostrarBloqueio("painel-setores"); return; }
    if (window.HGIKitsProduzidos) window.HGIKitsProduzidos.botao(document.getElementById("kp-lugar"), "kp-abrir-dir"); /* Relatório: kits produzidos por mês/período (16/12) */
    document.body.classList.add("hgi-ok");
    HGI.montarChrome("painel-setores");
    st.dia = hoje(); st.seguirHoje = true;
    montar();
    criarDock();
    ouvirFixos();
    ouvirDia();
    /* reconexão: o SDK reconecta sozinho; se ficar mais de 90 s fora no modo TV, recarrega a página */
    var rc = db(".info/connected");
    var fc = rc.on("value", function (x) { st.conectado = !!x.val(); if (st.conectado) st.caiuEm = 0; else if (!st.caiuEm) st.caiuEm = Date.now(); pintar(); });
    (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { rc.off("value", fc); });
    pintar();
    window.__psTvIr = function (i) { if (modoTV()) mostrarSlideTV(i, false); };
  window.__psTvSeg = intervaloTVSeg;
  if (querTV) aplicarTV(true);
    relogio();
    setInterval(relogio, 1000);
    setInterval(function () {
      if (modoTV() && ((st.caiuEm && Date.now() - st.caiuEm > 90000) || st.erro)) location.reload();
    }, 15000);
    setInterval(function () {
      var inp = document.getElementById("ps-dia");
      if (inp) inp.max = hoje();
      /* virou o dia com a tela aberta em "hoje": segue para o novo dia */
      if (st.seguirHoje && st.dia !== hoje()) { st.dia = hoje(); if (inp) inp.value = st.dia; st.prev = {}; ouvirDia(); }
      pintar();
    }, 30000);
  });
})();
