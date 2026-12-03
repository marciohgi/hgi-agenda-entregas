/* Acompanhamento geral da fábrica (painel-setores.html) · só diretoria (papel total).
   Lê ao vivo: /producaoSetores/eventos/{dia} (corte, integração, acabamento, qualidade), /producaoLideres/eventos/{dia} (fechamento),
   /setores e /lideres (quem é quem e o que está fazendo agora), /producaoSetores/config (metas e tipos de erro).
   Grava só: /producaoSetores/config (metas e tipos de erro) e, se a diretoria pedir, apaga um lançamento de /producaoSetores/eventos.
   Não toca em /entregas nem em /producao. Regras dos números em HGISetorCalc (js/setor-calc.js). */
(function () {
  var S = window.HGISetorCalc;
  var app = document.getElementById("app");
  var st = { dia: "", evs: {}, lid: {}, setores: {}, lideres: {}, cfg: {}, off: [], upd: 0, erro: false, pronto: { s: false, l: false }, filtro: "", prev: {}, conectado: true, caiuEm: 0 };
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
    st.evs = {}; st.lid = {}; st.pronto = { s: false, l: false };
    var r1 = db("producaoSetores/eventos/" + st.dia);
    var f1 = r1.on("value", function (s) { st.evs = s.val() || {}; st.erro = false; st.upd = Date.now(); st.pronto.s = true; pintar(); }, function () { st.erro = true; st.pronto.s = true; pintar(); });
    st.off.push(function () { r1.off("value", f1); });
    var r2 = db("producaoLideres/eventos/" + st.dia);
    var f2 = r2.on("value", function (s) { st.lid = s.val() || {}; st.upd = Date.now(); st.pronto.l = true; pintar(); }, function () { st.pronto.l = true; pintar(); });
    st.off.push(function () { r2.off("value", f2); });
  }
  function ouvirFixos() {
    var refs = [["setores", "setores"], ["lideres", "lideres"], ["producaoSetores/config", "cfg"]];
    var offs = refs.map(function (r) {
      var ref = db(r[0]);
      var fn = ref.on("value", function (s) { st[r[1]] = s.val() || {}; pintar(); }, function () {});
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
    return a.obra ? "na obra " + a.obra : "sem obra marcada";
  }

  function montar() {
    app.innerHTML =
      '<div class="ps-tela" id="ps-tela">' +
      '<header class="ps-tvtopo"><img src="img/hgi-wordmark-light.png" alt="Grupo HGI"><div class="ps-tvtit"><h2>Acompanhamento da produção</h2><p id="ps-tvsub"></p></div><div class="ps-tvdir"><p class="ps-tvlive" id="ps-tvlive"></p><p class="ps-relogio" id="ps-relogio"></p></div></header>' +
      '<section class="ps-hero"><h2>Acompanhamento da produção</h2><p id="ps-sub"></p></section>' +
      '<div class="ps-barra"><label>Dia<input type="date" id="ps-dia"></label><p class="ps-live" id="ps-live"></p>' +
      '<div class="ps-acoes"><button type="button" class="ps-btn" id="ps-fs" title="Preenche a tela do aparelho">⛶ Tela cheia</button><button type="button" class="ps-btn" id="ps-tv-btn" title="Só os setores, relógio e animações, sem botões. Sai com Esc.">Modo TV</button><button type="button" class="ps-btn pri" id="ps-cfg-abrir">Metas e erros</button><a class="ps-btn" href="producao-painel.html">Velocímetros</a><a class="ps-btn" href="relatorio-lideres.html">Relatório</a><a class="ps-btn" href="correcao.html">Correção</a></div></div>' +
      '<div id="ps-linhas" class="ps-linhas"></div>' +
      '<div id="ps-qfaixa" class="ps-qfaixa"></div>' +
      '</div>' +
      '<section class="ps-sec ps-det"><h3>Qualidade <small>peso, retrabalho e erros do dia</small></h3><div id="ps-qual"></div></section>' +
      '<section class="ps-sec ps-det"><h3>Por pessoa <small>o que está fazendo agora, produção e tempo médio</small></h3><div id="ps-pessoas"></div></section>' +
      '<section class="ps-sec ps-det"><h3>Lançamentos do dia <small id="ps-lan-n"></small></h3><div class="ps-filtros"><label>Setor<select id="ps-f-setor"><option value="">Todos (menos fechamento)</option></select></label></div><div id="ps-lan"></div>' +
      '<p class="ps-regra">Fechamento: os lançamentos dos líderes são corrigidos na tela Correção. Aqui a diretoria pode apagar um lançamento errado dos outros setores.</p></section>' +
      '<section class="ps-sec ps-det"><h3>Como os números são calculados</h3><p class="ps-regra">' +
      '<b>Barra:</b> 12 segmentos = realizado no dia ÷ meta diária do setor. Sem meta cadastrada, mostra só o realizado (meta do fechamento: 50 apartamentos/dia, informada pelo Márcio; as outras a diretoria cadastra em “Metas e erros”).<br>' +
      '<b>Corte:</b> cada “Fim de página” ou “Fim da planilha” = 1 página. Tempo por página = do fim da página anterior (ou do começo da planilha) até o toque. Tempo por planilha = do “Começar planilha” ao “Fim da planilha”.<br>' +
      '<b>Integração, acabamento e qualidade:</b> tempo por laje/hall/avaliação = do lançamento anterior da mesma pessoa no dia (ou da escolha da obra, se foi hoje) até o toque. <b>Fechamento:</b> intervalo entre lançamentos do mesmo líder no dia.<br>' +
      '<b>Pausas:</b> intervalos acima de 2 h não entram na média de tempo (almoço, parada); a peça conta na produção normalmente.<br>' +
      '<b>Qualidade:</b> retrabalho % = avaliações marcadas com retrabalho ÷ avaliações. Peso médio só das avaliações com peso informado.<br>' +
      '<b>Origem:</b> toques no celular, lidos ao vivo do banco. O checklist do tablet do fechamento não entra aqui (fica só no aparelho). Nada é estimado.<br>' +
      '<b>Modo TV:</b> abra painel-setores.html?tv=1 (ou o botão Modo TV). Sem botões e sem cursor; sai com Esc ou dois cliques. Reconecta sozinho se a internet cair.</p></section>' +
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
    document.getElementById("ps-fs").onclick = telaCheia;
    document.getElementById("ps-tv-btn").onclick = function () { aplicarTV(true); };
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
      a.className = "ps-linha parado"; a.setAttribute("data-id", sd.id);
      var seg = ""; for (var k = 0; k < S.SEGMENTOS; k++) seg += '<span style="--i:' + k + '"></span>';
      a.innerHTML = '<div class="ps-card"><span class="ps-bola">' + (i + 1) + '</span><div class="ps-card-txt"><h4>' + esc(sd.nome) + ' <small class="ps-quem"></small></h4>' +
        '<p class="ps-real"></p><p class="ps-agora"></p></div></div>' +
        '<div class="ps-prog"><div class="ps-seg" aria-hidden="true">' + seg + '</div><p class="ps-meta"></p></div>' +
        '<div class="ps-pct"><span class="ps-pct-n" data-v="0">0</span><small></small></div>';
      box.appendChild(a);
    });
    ajustarAltura();
  }

  /* ---------- tela única (1920×1080 sem rolagem), tela cheia e modo TV ---------- */
  function ajustarAltura() {
    var t = document.getElementById("ps-tela"); if (!t) return;
    var cabe = window.innerWidth >= 1000 && window.innerHeight >= 620;
    document.body.classList.toggle("ps-cabe", cabe);
    if (!cabe) { t.style.height = ""; return; }
    var topo = t.getBoundingClientRect().top + window.scrollY;
    t.style.height = Math.max(520, window.innerHeight - topo - (document.body.classList.contains("ps-tv") ? 14 : 6)) + "px";
  }
  window.addEventListener("resize", ajustarAltura);
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement; }
  function telaCheia() {
    var el = document.documentElement;
    if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    var p = el.requestFullscreen ? el.requestFullscreen() : (el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null);
    if (p && p.catch) p.catch(function () {});
  }
  document.addEventListener("fullscreenchange", function () { var b = document.getElementById("ps-fs"); if (b) b.textContent = fsEl() ? "Sair da tela cheia" : "⛶ Tela cheia"; setTimeout(ajustarAltura, 60); });
  function modoTV() { return document.body.classList.contains("ps-tv"); }
  var timersTV = [];
  function aplicarTV(on) {
    document.body.classList.toggle("ps-tv", !!on);
    try { var u = new URL(location.href); if (on) u.searchParams.set("tv", "1"); else u.searchParams.delete("tv"); history.replaceState(null, "", u.toString()); } catch (e) {}
    timersTV.splice(0).forEach(clearInterval);
    document.querySelectorAll(".ps-linha.ps-foco").forEach(function (x) { x.classList.remove("ps-foco"); });
    if (on) {
      if (!fsEl()) telaCheia();
      st.foco = -1; focar();
      timersTV.push(setInterval(focar, 7000));
      timersTV.push(setInterval(replay, 45000));
      replay();
    }
    setTimeout(ajustarAltura, 60);
  }
  /* destaque rotativo suave: um setor por vez */
  function focar() {
    var ls = document.querySelectorAll(".ps-linha");
    if (!ls.length) return;
    st.foco = ((st.foco == null ? -1 : st.foco) + 1) % ls.length;
    Array.prototype.forEach.call(ls, function (x, i) { x.classList.toggle("ps-foco", i === st.foco); });
  }
  /* repete a animação: barras esvaziam e enchem de novo, contadores sobem do zero */
  function replay() {
    Array.prototype.forEach.call(document.querySelectorAll(".ps-linha"), function (a) {
      var segs = a.querySelectorAll(".ps-seg span");
      Array.prototype.forEach.call(segs, function (sp) { sp.classList.remove("on"); });
      setTimeout(function () { var m = +(a.getAttribute("data-seg") || 0); Array.prototype.forEach.call(segs, function (sp, i) { sp.classList.toggle("on", i < m); }); }, 500);
      var num = a.querySelector(".ps-pct-n"); num.setAttribute("data-v", "0");
      contar(num, +(num.getAttribute("data-alvo") || 0), num.getAttribute("data-suf") || "");
    });
  }
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && modoTV() && !fsEl()) aplicarTV(false); });
  document.addEventListener("dblclick", function () { if (modoTV()) { if (fsEl()) telaCheia(); aplicarTV(false); } });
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
    var t = l.tempos.filter(function (x) { return x.ms != null; }).map(function (x) { return S.fmtDur(x.ms) + " " + x.rot; });
    return t.length ? t.join(" · ") : "sem tempo medido ainda";
  }
  function realizadoTxt(l) {
    var t = l.realizado + " " + (l.realizado === 1 ? l.un : l.unPl);
    if (l.tipo === "corte") t += " · " + plural(l.planilhasFim || 0, "planilha concluída", "planilhas concluídas");
    else if (l.tipo === "qualidade") t = plural(l.realizado, "avaliação", "avaliações") + " (" + (l.lajes || 0) + " lajes · " + (l.halls || 0) + " halls)";
    else if (l.halls) t += " · " + plural(l.halls, "hall", "halls");
    return t;
  }

  function pintar() {
    if (!document.getElementById("ps-linhas")) return;
    var cad = cadastro();
    var linhas = S.linhasPainel(st.evs, st.lid, st.cfg.metas || {});
    var agora = Date.now();
    var sub = (ehHoje() ? "Hoje, " : "") + dataBR(st.dia) + " · do corte de fio à qualidade · tempo médio de produção por setor";
    document.getElementById("ps-sub").textContent = sub;
    document.getElementById("ps-tvsub").textContent = (ehHoje() ? "Hoje, " : "") + dataBR(st.dia) + " · do corte de fio à qualidade";
    var pronto = st.pronto.s && st.pronto.l;
    var live = st.erro ? '<span class="ps-ponto off"></span>Sem permissão ou sem conexão para ler os lançamentos.' :
      !st.conectado && pronto ? '<span class="ps-ponto off"></span>Reconectando…' :
      !pronto ? "Carregando…" : '<span class="ps-ponto' + (ehHoje() ? "" : " off") + '"></span>' + (ehHoje() ? "Ao vivo · atualizado " + hms(st.upd || agora) : "Dia fechado (histórico)");
    document.getElementById("ps-live").innerHTML = live;
    document.getElementById("ps-tvlive").innerHTML = live;
    linhas.forEach(function (l) {
      var a = document.querySelector('.ps-linha[data-id="' + l.id + '"]'); if (!a) return;
      var pessoas = cad[l.id] || [];
      var ativo = ehHoje() && l.ultimoTs && agora - l.ultimoTs <= ATIVO_MS;
      ["ativo", "feito", "parado"].forEach(function (c) { a.classList.remove(c); });
      a.classList.add(ativo ? "ativo" : l.realizado > 0 ? "feito" : "parado");
      var nomes = pessoas.map(function (p) { return p.nome; });
      Object.keys(l.pessoas).forEach(function (u) { var n = l.pessoas[u].nome; if (nomes.indexOf(n) < 0 && !pessoas.some(function (p) { return p.uid === u; }) && !ehTeste(n)) nomes.push(n); });
      var status = pessoas.map(function (p) { var x = agoraDe(l.id, p); return x ? "<b>" + esc(p.nome) + "</b>: " + esc(x) : ""; }).filter(Boolean).join(" · ");
      a.querySelector(".ps-quem").textContent = nomes.length ? nomes.join(" · ") : "sem responsável cadastrado";
      a.querySelector(".ps-real").innerHTML = esc(realizadoTxt(l) + (l.ultimoTs ? " · último " + hm(l.ultimoTs) : "")) + ' · <b class="ps-tempo">⏱ ' + esc(temposTxt(l)) + "</b>";
      var ag = a.querySelector(".ps-agora"); ag.innerHTML = status; ag.hidden = !status;
      a.querySelector(".ps-meta").textContent = l.meta ? l.realizado + " de " + l.meta + " " + l.unPl + " (meta do dia)" : "sem meta · realizado no dia";
      /* barra: acende segmento a segmento (transição com atraso por segmento) */
      a.setAttribute("data-seg", l.seg);
      Array.prototype.forEach.call(a.querySelectorAll(".ps-seg span"), function (sp, i) { sp.classList.toggle("on", i < l.seg); });
      var num = a.querySelector(".ps-pct-n"), sm = a.querySelector(".ps-pct small");
      a.querySelector(".ps-pct").classList.toggle("ps-sem", l.pct == null);
      if (l.pct != null) { contar(num, l.pct, "%"); sm.textContent = ""; }
      else { contar(num, l.realizado, ""); sm.textContent = l.realizado === 1 ? l.un : l.unPl; }
      /* pulso discreto quando chega lançamento novo */
      var prev = st.prev[l.id];
      if (prev != null && l.ultimoTs > prev) { a.classList.remove("ps-pulso"); void a.offsetWidth; a.classList.add("ps-pulso"); setTimeout(function () { a.classList.remove("ps-pulso"); }, 2600); }
      st.prev[l.id] = l.ultimoTs || 0;
    });
    pintarFaixa();
    pintarQualidade();
    pintarPessoas(linhas, cad);
    pintarLancamentos();
  }
  function pintarFaixa() {
    var q = S.resumoQualidade(st.evs), n = nomesErros();
    var tipos = Object.keys(q.porTipo).sort(function (a, b) { return q.porTipo[b] - q.porTipo[a]; }).slice(0, 3);
    var it = function (rot, val) { return '<div class="ps-qi"><span>' + rot + "</span><b>" + val + "</b></div>"; };
    document.getElementById("ps-qfaixa").innerHTML = '<span class="ps-qrot">Qualidade</span>' +
      it("Avaliações", q.inspecoes + ' <small>' + q.lajes + " lajes · " + q.halls + " halls</small>") +
      it("Peso", q.comPeso ? dec(q.pesoTotal) + " kg <small>médio " + dec(q.pesoMedio) + " kg</small>" : "—") +
      it("Retrabalho", q.retrabalhoPct == null ? "—" : dec(q.retrabalhoPct) + "% <small>" + q.comRetrabalho + " de " + q.inspecoes + "</small>") +
      it("Erros", q.erros + (q.errosPorInspecao == null ? "" : " <small>" + dec(q.errosPorInspecao) + " por avaliação</small>")) +
      it("Mais frequentes", tipos.length ? tipos.map(function (k) { return esc(n[k] || S.ERROS_PADRAO[k] || k) + " <small>" + q.porTipo[k] + "</small>"; }).join(" · ") : "—");
  }

  function nomesErros() { var t = st.cfg.errosQualidade && Object.keys(st.cfg.errosQualidade).length ? st.cfg.errosQualidade : S.ERROS_PADRAO; return t; }
  function pintarQualidade() {
    var q = S.resumoQualidade(st.evs), nomes = nomesErros();
    var kp = function (rot, val, sub) { return '<div class="ps-kpi"><span>' + rot + "</span><b>" + val + "</b><small>" + (sub || "") + "</small></div>"; };
    var h = '<div class="ps-kpis">' +
      kp("Avaliações", q.inspecoes, q.lajes + " lajes · " + q.halls + " halls") +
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
      return "avaliou " + (e.unidade === "hall" ? "hall" : "laje") + " · " + (e.obra || "") + (e.peso != null ? " · " + dec(e.peso) + " kg" : "") + " · " + (e.retrabalho ? "com retrabalho" : "sem retrabalho") + " · " + (e.erros ? plural(e.erros, "erro", "erros") + (t ? " (" + t + ")" : "") : "sem erro") + (e.obs ? " · “" + e.obs + "”" : "");
    }
    return "+1 " + (e.unidade === "hall" ? "hall" : "laje") + " · " + (e.obra || "");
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
    box.innerHTML = S.SETORES.map(function (s) {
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
    document.body.classList.add("hgi-ok");
    HGI.montarChrome("painel-setores");
    st.dia = hoje(); st.seguirHoje = true;
    montar();
    ouvirFixos();
    ouvirDia();
    /* reconexão: o SDK reconecta sozinho; se ficar mais de 90 s fora no modo TV, recarrega a página */
    var rc = db(".info/connected");
    var fc = rc.on("value", function (x) { st.conectado = !!x.val(); if (st.conectado) st.caiuEm = 0; else if (!st.caiuEm) st.caiuEm = Date.now(); pintar(); });
    (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { rc.off("value", fc); });
    pintar();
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
