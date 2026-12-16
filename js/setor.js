/* Página dos setores (setor.html): corte de fio, corte de mangueira, integração, acabamento e qualidade.
   Independente do resto do sistema (não usa sessao.js). Cada pessoa só vê e lança o próprio setor.
   Lê:   /usuarios/{uid}/papel (precisa ser "setor"), /setores/{uid} (nome, setores liberados, estado atual),
         /producaoLideres/obras (lista da semana), /producaoSetores/config/errosQualidade,
         /producaoSetores/eventos/{hoje} e /producaoSetores/rondas/{hoje} filtrados pelo próprio uid.
   Grava: /setores/{uid}/atual (setor, obra e planilha em andamento), /producaoSetores/eventos, /producaoSetores/turnos e /producaoSetores/rondas (só a qualidade)
          e /producaoSetores/ajustes (só a qualidade: correção de quantidade de imóveis/halls por obra, com quem, quando, valor antigo e novo; só acrescenta).
   Nunca grava em /entregas, /producao (Financeiro) nem em /producaoLideres. */
(function () {
  var cfg = window.HGI_FIREBASE || {}, S = window.HGISetorCalc;
  var VERSAO = "20261216-0830";
  var JANELA_DESFAZER = 30000;
  var TELAS = ["sx-login", "sx-carregando", "sx-setor", "sx-escolher", "sx-nova", "sx-corte", "sx-unidade", "sx-inspecao", "sx-ronda", "sx-ronda-form", "sx-separar-tela", "sx-sem-acesso"];
  var st = { uid: "", perfil: null, atual: {}, obras: {}, evs: {}, offset: 0, online: true, trocandoObra: false, escolhendoSetor: false,
    ultimo: null, erros: null, inspecao: null, turnos: {}, rondas: {}, cadSetores: {}, cadLideres: {}, ronda: null, ouveRondas: false };
  var fechar = [];
  function $(id) { return document.getElementById(id); }
  function mostrar(id) {
    TELAS.forEach(function (t) { $(t).hidden = t !== id; });
    $("sx-sair").hidden = id === "sx-login" || id === "sx-carregando";
    $("sx-trocar-setor").hidden = !(st.perfil && setoresDe(st.perfil).length > 1) || id === "sx-setor" || id === "sx-login" || id === "sx-carregando";
    if ($("sx-turno")) $("sx-turno").hidden = !st.perfil || st.diretoria || id === "sx-login" || id === "sx-carregando" || id === "sx-sem-acesso";
    if (st.perfil && id !== "sx-login" && id !== "sx-carregando" && id !== "sx-sem-acesso") pintarTurno();
    kpBotaoRelatorio(id);
  }
  /* Botão "Relatório" (kits produzidos por mês ou por período) na Qualidade e no Acabamento, e para a diretoria (pedido do Márcio, 16/12). Só leitura. */
  function kpBotaoRelatorio(id) {
    var box = $("kp-lugar-setor"); if (!box) return;
    var set = st.perfil ? setorAtual() : "";
    var pode = !!st.perfil && (st.diretoria || set === "qualidade" || set === "acabamento") && id !== "sx-login" && id !== "sx-carregando" && id !== "sx-sem-acesso" && id !== "sx-setor";
    box.hidden = !pode;
    if (pode && window.HGIKitsProduzidos) window.HGIKitsProduzidos.botao(box, "kp-abrir-setor");
  }
  function status(t, cls) { var el = $("sx-status"); el.textContent = t || ""; el.className = "ld-status" + (cls ? " " + cls : ""); }
  function agora() { return Date.now() + (st.offset || 0); }
  function hoje() { return S.diaSP(agora()); }
  function norm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "").replace(/[^a-z0-9]/g, ""); }
  function dataBR(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : ""; }
  function hora(ts) { var d = new Date(ts); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  function setoresDe(p) { return S.SETORES.map(function (s) { return s.id; }).filter(function (id) { return p && p.setores && p.setores[id] === true && id !== "fechamento"; }); }
  function temQualidade(p) { return !!(p && p.setores && p.setores.qualidade === true); }
  function ehTesteNome(n) { return /^teste/i.test(String(n || "")); }
  function setorAtual() {
    var ids = setoresDe(st.perfil);
    if (st.atual && st.atual.setor && ids.indexOf(st.atual.setor) >= 0) return st.atual.setor;
    return ids.length === 1 ? ids[0] : "";
  }
  function def() { return S.setorDef(setorAtual()); }

  /* versão nova publicada: recarrega uma vez por versão. Confere ao abrir, ao voltar para o app e a cada 2 min (aba aberta o dia todo não fica com o código velho).
     Não recarrega no meio de uma avaliação da qualidade ou de uma ronda. */
  function conferirVersao() {
    try {
      fetch("versao.json?cb=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j || !j.versao || j.versao === VERSAO) return;
        if (st.inspecao || st.ronda) return;
        var k = "hgi-setor-recarregou-" + j.versao;
        if (sessionStorage.getItem(k)) return;
        sessionStorage.setItem(k, "1"); kpRecarregarSemCache(j.versao);
      }).catch(function () {});
    } catch (e) {}
  }
  /* Recarrega buscando o HTML de novo no servidor (no GitHub Pages o navegador guarda a página por até 10 min). */
  function kpRecarregarSemCache(v) {
    try {
      var u = new URL(location.href); u.searchParams.set("nv", v);
      fetch(u.toString(), { cache: "reload" }).catch(function () {}).then(function () { location.replace(u.toString()); });
    } catch (e) { location.reload(); }
  }
  conferirVersao();
  setInterval(conferirVersao, 120000);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") conferirVersao(); });

  function carregarSdk() {
    return new Promise(function (resolve, reject) {
      if (window.firebase && firebase.apps) { if (!firebase.apps.length) firebase.initializeApp(cfg); resolve(); return; }
      var f = ["https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js",
        "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js",
        "https://www.gstatic.com/firebasejs/10.14.1/firebase-database-compat.js"];
      (function prox(i) {
        if (i >= f.length) { if (!firebase.apps.length) firebase.initializeApp(cfg); resolve(); return; }
        var s = document.createElement("script"); s.src = f[i];
        s.onload = function () { prox(i + 1); }; s.onerror = function () { reject(new Error("sdk")); };
        document.head.appendChild(s);
      })(0);
    });
  }
  function db(p) { return p ? firebase.database().ref(p) : firebase.database().ref(); }
  function ouvir(ref, ev, cb, err) { var fn = ref.on(ev, cb, err); fechar.push(function () { ref.off(ev, fn); }); }
  function fecharTudo() { fechar.splice(0).forEach(function (f) { try { f(); } catch (e) {} }); }

  /* ---------- login ---------- */
  function msgAuth(e) {
    var c = e && e.code || "";
    if (/invalid-email|user-not-found|wrong-password|invalid-credential|invalid-login-credentials/.test(c)) return "Usuário ou senha incorretos.";
    if (c === "auth/too-many-requests") return "Muitas tentativas. Espere um pouco e tente de novo.";
    if (c === "auth/network-request-failed" || (e && e.message === "sdk")) return "Sem internet. Confira o sinal e tente de novo.";
    return "Não foi possível entrar. Tente de novo.";
  }
  $("sx-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var u = norm($("sx-usuario").value), s = $("sx-senha").value;
    $("sx-erro").textContent = "";
    if (!u || !s) { $("sx-erro").textContent = "Informe usuário e senha."; return; }
    $("sx-entrar").disabled = true;
    carregarSdk().then(function () {
      return firebase.auth().signInWithEmailAndPassword(u + "@setor.grupohgi.com.br", s);
    }).catch(function (e) { $("sx-erro").textContent = msgAuth(e); }).then(function () { $("sx-entrar").disabled = false; });
  });
  $("sx-sair").addEventListener("click", function () {
    fecharTudo();
    firebase.auth().signOut().then(function () { location.reload(); });
  });

  /* ---------- sessão ---------- */
  function aoUsuario(user) {
    fecharTudo();
    st.uid = ""; st.perfil = null; st.atual = {}; st.evs = {}; st.turnos = {}; st.ultimo = null;
    if (!user) { $("sx-quem").innerHTML = ""; mostrar("sx-login"); status(""); return; }
    mostrar("sx-carregando");
    st.uid = user.uid;
    db("usuarios/" + user.uid + "/papel").once("value").then(function (s) {
      var p = s.val();
      if (p === "lider") { location.replace("lider.html"); return; }
      if (p === "almoxarife") { location.replace("almoxarifado.html"); return; }
      if (p === "total") { st.diretoria = true; ligarDiretoria(user); return; }
      if (p !== "setor") {
        $("sx-sem-acesso-txt").textContent = "Este usuário não é de um setor da produção. A diretoria usa o painel normal.";
        mostrar("sx-sem-acesso"); return;
      }
      ligar(user.uid);
    }).catch(function () {
      $("sx-sem-acesso-txt").textContent = "Não foi possível ler o seu acesso. Peça ao Márcio para liberar este usuário.";
      mostrar("sx-sem-acesso");
    });
  }
  /* Diretoria (papel total) nesta página: só a tela da Qualidade, só para corrigir quantidades (inclusive o fechado). Não lança avaliação nem turno. */
  function ligarDiretoria(user) {
    var em = String(user.email || "").split("@")[0];
    st.perfil = { nome: "Diretoria", ativo: true, setores: { qualidade: true }, atual: {} };
    st.atual = {};
    ligar(user.uid, true);
    ligarCadeia(st.perfil); ligarPesos();
    pintarQuem(); pintar();
  }
  function ligar(uid, soDiretoria) {
    if (!soDiretoria) {
    ouvir(db(".info/serverTimeOffset"), "value", function (s) { st.offset = +s.val() || 0; });
    ouvir(db(".info/connected"), "value", function (s) {
      st.online = !!s.val();
      if (!st.online) status("Sem internet: os toques ficam guardados e sobem quando o sinal voltar.", "off");
      else status("Conectado · aparece no painel da diretoria na hora", "ok");
    });
    ouvir(db("setores/" + uid), "value", function (s) {
      var p = s.val();
      if (!p || p.ativo !== true || !setoresDe(p).length) {
        $("sx-sem-acesso-txt").textContent = "Seu acesso ainda não foi ativado. Fale com o Márcio.";
        mostrar("sx-sem-acesso"); return;
      }
      st.perfil = p; st.atual = p.atual || {};
      ligarCadeia(p); ligarPesos();
      if (temQualidade(p) && !st.cadLigado) {
        st.cadLigado = true;
        ouvir(db("setores"), "value", function (s) { st.cadSetores = s.val() || {}; if (st.ronda) pintar(); }, function () { st.cadSetores = {}; });
        ouvir(db("lideres"), "value", function (s) { st.cadLideres = s.val() || {}; if (st.ronda) pintar(); }, function () { st.cadLideres = {}; });
      }
      if (temQualidade(p) && !st.ouveRondas) { st.ouveRondas = true; ouvirDia(); }
      pintarQuem();
      pintar();
    }, function () { $("sx-sem-acesso-txt").textContent = "Sem permissão para ler o seu cadastro."; mostrar("sx-sem-acesso"); });
    }
    ouvir(db("producaoLideres/obras"), "value", function (s) { st.obras = s.val() || {}; if (st.cadeiaLigada) recalcCadeia(); if (st.perfil) pintar(); }, function () { st.obras = {}; });
    ouvir(db("entregas"), "value", function (s) { st.agenda = s.val() || {}; if (st.cadeiaLigada) recalcCadeia(); if (st.perfil) pintar(); }, function () { st.agenda = st.agenda || {}; if (st.cadeiaLigada) recalcCadeia(); });
    ouvir(db("producaoSetores/config/errosQualidade"), "value", function (s) { st.erros = s.val() || null; }, function () {});
    ouvirDia();
    setInterval(function () { if (st.dia !== hoje()) ouvirDia(); atualizarDesfazer(); if (st.cadeiaLigada) { pintarCadeia(); } }, 5000);
  }
  var offDia = null;
  function ouvirDia() {
    if (offDia) offDia();
    st.dia = hoje(); st.evs = {}; st.turnos = {}; st.rondas = {};
    var ref = db("producaoSetores/eventos/" + st.dia).orderByChild("uid").equalTo(st.uid);
    var fn = ref.on("value", function (s) { st.evs = s.val() || {}; pintarContagem(); pintarTurno(); }, function () {});
    var refT = db("producaoSetores/turnos/" + st.dia).orderByChild("uid").equalTo(st.uid);
    var fnT = refT.on("value", function (s) { st.turnos = s.val() || {}; pintarTurno(); }, function () { st.turnos = {}; pintarTurno(); });
    var offR = null;
    if (temQualidade(st.perfil)) {
      var refR = db("producaoSetores/rondas/" + st.dia).orderByChild("uid").equalTo(st.uid);
      var fnR = refR.on("value", function (s) { st.rondas = s.val() || {}; atualizarDesfazer(); }, function () { st.rondas = {}; });
      offR = function () { refR.off("value", fnR); };
    }
    offDia = function () { ref.off("value", fn); refT.off("value", fnT); if (offR) offR(); };
    fechar.push(function () { if (offDia) offDia(); offDia = null; });
  }
  function pintarQuem() {
    var q = $("sx-quem"); q.innerHTML = "";
    q.appendChild(document.createTextNode(st.perfil.nome || ""));
    var sm = document.createElement("small"); var d = def(); sm.textContent = d ? d.nome : "Produção"; q.appendChild(sm);
  }

  /* ---------- telas ---------- */
  function pintar() {
    if (!st.perfil) return;
    pintarTurno();
    pintarQuem();
    var d = def();
    if (!d || st.escolhendoSetor) { pintarSetores(); mostrar("sx-setor"); return; }
    if (st.inspecao) { mostrar("sx-inspecao"); return; }
    if (st.sep) { mostrar("sx-separar-tela"); return; }
    if (st.ronda && st.ronda.passo === "setores") { pintarRondaSetores(); mostrar("sx-ronda"); return; }
    if (st.ronda && st.ronda.passo === "form") { pintarRondaForm(); mostrar("sx-ronda-form"); return; }
    if (d.tipo === "corte") {
      if (st.atual.planilha && st.atual.planilha.id) { pintarPlanilha(); mostrar("sx-corte"); }
      else if ($("sx-nova").hidden) { prepararNova(); mostrar("sx-nova"); }
      pintarContagem(); return;
    }
    if (!st.atual.obraId || st.trocandoObra) { pintarObras(); mostrar("sx-escolher"); return; }
    pintarUnidade(); mostrar("sx-unidade"); pintarContagem();
  }
  function pintarSetores() {
    var box = $("sx-setores"); box.innerHTML = "";
    setoresDe(st.perfil).forEach(function (id) {
      var b = document.createElement("button"); b.type = "button";
      b.textContent = S.setorDef(id).nome;
      if (st.atual.setor === id) b.className = "atual";
      b.onclick = function () { escolherSetor(id); };
      box.appendChild(b);
    });
  }
  function escolherSetor(id) {
    st.escolhendoSetor = false;
    if (st.atual.setor === id) { pintar(); return; }
    var novo = { setor: id };
    st.atual = novo; st.ultimo = null;
    $("sx-nova").hidden = true;
    pintar();
    db("setores/" + st.uid + "/atual").set(novo).catch(function () { status("Não foi possível salvar o setor. Tente de novo.", "off"); });
  }
  $("sx-trocar-setor").addEventListener("click", function () {
    if (st.atual.planilha && st.atual.planilha.id) { alert("Termine a planilha em andamento (Fim da planilha) antes de trocar de setor."); return; }
    st.escolhendoSetor = true; pintar();
  });

  function listaObras() {
    return Object.keys(st.obras || {}).sort(function (a, b) {
      var x = st.obras[a], y = st.obras[b];
      return (x.dataPrevista || "9").localeCompare(y.dataPrevista || "9") || String(x.nome).localeCompare(String(y.nome), "pt");
    });
  }
  function pintarObras() {
    if (etapaAtual()) { pintarObrasGuiadas(); return; }
    $("sx-esc-titulo").textContent = "Em qual obra você está?"; $("sx-esc-sub").textContent = "Toque na obra. Ela fica marcada até você finalizar ou trocar."; $("sx-outra-box").hidden = false;
    var box = $("sx-obras"); box.innerHTML = "";
    var ids = listaObras();
    if (!ids.length) { var p = document.createElement("p"); p.className = "vazio"; p.textContent = "A lista da semana ainda não chegou. Use “Obra não está na lista”."; box.appendChild(p); }
    ids.forEach(function (id) {
      var o = st.obras[id], b = document.createElement("button");
      b.type = "button";
      if (st.atual.obraId === id) b.className = "atual";
      b.appendChild(document.createTextNode(o.nome));
      var sm = document.createElement("small");
      sm.textContent = [o.qtd ? o.qtd + " aptos" : "", o.dataPrevista ? (o.atrasada ? "atrasada desde " : "entrega ") + dataBR(o.dataPrevista) : "sem data"].filter(Boolean).join(" · ");
      b.appendChild(sm);
      b.onclick = function () { escolherObra(id, o.nome); };
      box.appendChild(b);
    });
    $("sx-cancelar-troca").hidden = !st.atual.obraId;
    if ($("sx-ronda-obras")) $("sx-ronda-obras").hidden = !(def() && def().id === "qualidade");
    var acab = def() && def().id === "acabamento";
    $("sx-finais-obra-box").hidden = !acab;
    if (acab) {
      if (!$("sx-finais-obra").value) $("sx-finais-obra").value = st.atual.finais || "";
      $("sx-erro-finais").textContent = "";
    }
  }
  function escolherObra(id, nome) {
    var v = { setor: setorAtual(), obraId: String(id).slice(0, 120), obra: String(nome).slice(0, 120), desde: agora() };
    if (def() && def().id === "acabamento") {
      var fin = ($("sx-finais-obra").value || "").trim().replace(/\s+/g, " ").slice(0, 120);
      if (!fin) { $("sx-erro-finais").textContent = "Informe o final ou os finais."; $("sx-finais-obra").focus(); return; }
      v.finais = fin;
    }
    st.trocandoObra = false; st.atual = v; limparBloqueio(); pintar();
    if (!st.diretoria) db("setores/" + st.uid + "/atual").set(v).catch(function () { status("Não foi possível salvar a obra. Tente de novo.", "off"); });
  }
  $("sx-form-outra").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var n = $("sx-outra-nome").value.trim();
    if (!n) return;
    escolherObra("digitada-" + norm(n).slice(0, 60), n);
    $("sx-outra-nome").value = "";
  });
  $("sx-obra").addEventListener("click", function () { st.trocandoObra = true; pintar(); });
  $("sx-cancelar-troca").addEventListener("click", function () { st.trocandoObra = false; pintar(); });
  $("sx-finalizar").addEventListener("click", function () {
    if (!st.atual.obraId) return;
    if (!confirm("Finalizar a obra " + st.atual.obra + "?\nDepois você escolhe a próxima.")) return;
    var v = { setor: setorAtual() };
    st.atual = v; st.ultimo = null;
    db("setores/" + st.uid + "/atual").set(v);
    pintar();
  });


  /* ---------- cadeia fechado → acabado → revisado ----------
     Imóvel no acabamento: ≤ min(fechado, planejado). Hall no acabamento: sempre liberado (pode ser direto, sem passar pelo fechamento).
     Halls até o fechado da obra são etapa (não somam); o excedente é hall direto (acabamento) e conta como produzido.
     Qualidade: revisado ≤ acabado (halls incluem os diretos). Janela de 90 dias. Sem leitura do fechado, imóvel bloqueia; hall direto permanece liberado. */
  var JANELA_CADEIA_DIAS = 90;
  function ligarCadeia(p) {
    if (st.cadeiaLigada || !(p && p.setores && (p.setores.acabamento === true || p.setores.qualidade === true))) return;
    st.cadeiaLigada = true; st.cadFech = {}; st.cadSet = {}; st.cadAj = {}; st.cadOk = { f: false, s: false }; st.cadErro = false; st.cadeia = null; st.cadInicio = Date.now();
    st.novoFech = null; st.obraNova = {}; st.idsVistos = null;
    var ini = S.diaSP(Date.now() - JANELA_CADEIA_DIAS * 86400000);
    ouvir(db("producaoLideres/eventos").orderByKey().startAt(ini), "value", function (s) { st.cadFech = s.val() || {}; st.cadOk.f = true; recalcCadeia(); }, function () { st.cadErro = true; recalcCadeia(); });
    ouvir(db("producaoSetores/eventos").orderByKey().startAt(ini), "value", function (s) { st.cadSet = s.val() || {}; st.cadOk.s = true; recalcCadeia(); }, function () { st.cadErro = true; recalcCadeia(); });
    /* correções de quantidade da qualidade: entram na cadeia (acabado/revisado). Se não der para ler, a cadeia segue só com os lançamentos. */
    ouvir(db("producaoSetores/ajustes").orderByKey().startAt(ini), "value", function (s) { st.cadAj = s.val() || {}; recalcCadeia(); }, function () { st.cadAj = {}; });
  }
  function falhaLeitura() { return !!(st.cadeiaLigada && !st.cadeia && (st.cadErro || Date.now() - st.cadInicio > 15000)); }
  function etapaAtual() { var d = def(); return d && d.etapa ? (d.id === "qualidade" ? "qualidade" : "acabamento") : ""; }
  /* O que a etapa anterior lançou de novo (fechamento para o acabamento; acabamento para a qualidade) aparece na hora, com destaque. */
  function eventosAnteriores() {
    var et = etapaAtual();
    if (et === "acabamento") return S.achatar(st.cadFech);
    if (et === "qualidade") return S.achatar(st.cadSet).filter(function (e) { return e.setor === "acabamento" && e.tipo === "unidade"; });
    return [];
  }
  function detectarNovos() {
    var evs = eventosAnteriores(), et = etapaAtual();
    if (!et || !(st.cadOk.f && st.cadOk.s)) return;
    if (st.idsVistos == null) { st.idsVistos = {}; evs.forEach(function (e) { st.idsVistos[e.id] = 1; }); return; }
    evs.forEach(function (e) {
      if (st.idsVistos[e.id]) return;
      st.idsVistos[e.id] = 1;
      if (!(e.ts > agora() - 10 * 60000) || /^teste/i.test(String(e.nome || e.equipe || ""))) return;
      var qtd = Number(e.qtd) || 1, quem = e.nome || e.equipe || (et === "acabamento" ? "o fechamento" : "o acabamento");
      var un = e.unidade === "hall" ? (qtd === 1 ? "hall" : "halls") : (qtd === 1 ? "imóvel" : "imóveis");
      st.novoFech = { ts: Date.now(), txt: "NOVO " + (et === "acabamento" ? "no fechamento" : "no acabamento") + ": " + quem + " " + (et === "acabamento" ? "fechou " : "acabou ") + qtd + " " + un + " em " + (e.obra || "obra") + " · " + hora(e.ts) };
      st.obraNova[S.chaveObra(e.obra)] = Date.now();
      try { if (navigator.vibrate) navigator.vibrate([60, 40, 60]); } catch (x) {}
    });
  }
  function recalcCadeia() {
    if (st.cadOk.f && st.cadOk.s) { st.cadeia = S.cadeiaPorObra({ fechamento: st.cadFech, setores: st.cadSet, cadastro: st.obras, agenda: st.agenda, ajustes: st.cadAj }); detectarNovos(); }
    pintarCadeia();
    if (etapaAtual() && !$("sx-escolher").hidden) pintarObras();
  }
  function checarCadeia(unidade) {
    var et = etapaAtual();
    if (!et) return { ok: true };
    if (et === "acabamento" && unidade === "hall") {
      if (!st.cadeia) return { ok: true, livre: true, hallDiretoPrev: true };
      return S.validarEtapa(st.cadeia, et, st.atual.obra, unidade, 1, st.atual.obraId);
    }
    if (!st.cadeia) return { ok: false, msg: "Não consegui ler o " + (et === "qualidade" ? "acabado" : "fechamento") + " agora (sem sinal ou sem permissão). Lançamento BLOQUEADO. Confira o sinal e tente de novo; se continuar, avise o Márcio." };
    return S.validarEtapa(st.cadeia, et, st.atual.obra, unidade, 1, st.atual.obraId);
  }
  function limparBloqueio() { var e = $("sx-cadeia-erro"); if (e) { e.hidden = true; e.textContent = ""; } }
  function bloquear(msg) {
    var e = $("sx-cadeia-erro");
    if (e) { e.textContent = msg; e.hidden = false; }
    status(msg, "off");
    try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (x) {}
    try { e.scrollIntoView({ block: "center" }); } catch (x2) {}
  }
  function pintarFaixaAviso() {
    var et = etapaAtual();
    var falha = et && falhaLeitura();
    var msgF = et === "qualidade"
      ? "Não consegui ler o acabado (sem sinal ou sem permissão). Os lançamentos estão BLOQUEADOS até voltar. Feche e abra o app; se continuar, avise o Márcio."
      : "Não consegui ler o fechamento (sem sinal ou sem permissão). Lançamentos de imóvel estão BLOQUEADOS até voltar. Hall direto continua liberado. Feche e abra o app; se continuar, avise o Márcio.";
    ["sx-falha-leitura", "sx-falha-leitura-2"].forEach(function (id) { var el = $(id); if (!el) return; el.hidden = !falha; el.textContent = falha ? msgF : ""; });
    var nv = st.novoFech && Date.now() - st.novoFech.ts < 60000 ? st.novoFech.txt : "";
    ["sx-novo-fech-1", "sx-novo-fech-2"].forEach(function (id) { var el = $(id); if (!el) return; el.hidden = !(et && nv); el.textContent = et && nv ? nv : ""; });
  }
  function pintarCadeia() {
    pintarFaixaAviso();
    pintarSepLista();
    var box = $("sx-cadeia"); if (!box) return;
    var et = etapaAtual();
    var bEd = $("sx-editar-qtd"); if (bEd) { bEd.hidden = et !== "qualidade"; bEd.disabled = !st.cadeia; }
    var regra = $("sx-hall-regra");
    if (regra) regra.hidden = et !== "acabamento";
    if (!et || !st.atual || !st.atual.obraId) { box.hidden = true; return; }
    var qual = et === "qualidade";
    var botoes = [["laje", "sx-mais-laje"], ["hall", "sx-mais-hall"]];
    if (!st.cadeia) {
      box.hidden = false; $("sx-cadeia-tit").textContent = falhaLeitura() ? "Sem leitura do " + (qual ? "acabado" : "fechamento") : "Conferindo o " + (qual ? "acabado" : "fechamento") + " da obra…"; $("sx-cadeia-grade").innerHTML = "";
      $("sx-mais-laje").disabled = true; $("sx-mais-laje").classList.add("esgotado");
      if (qual) { $("sx-mais-hall").disabled = true; $("sx-mais-hall").classList.add("esgotado"); }
      else { $("sx-mais-hall").disabled = false; $("sx-mais-hall").classList.remove("esgotado"); var avh = $("sx-mais-hall-aviso"); if (avh) { avh.hidden = false; avh.textContent = "Hall direto liberado"; } }
      return;
    }
    var a = S.validarEtapa(st.cadeia, et, st.atual.obra, "laje", 1, st.atual.obraId), h = S.validarEtapa(st.cadeia, et, st.atual.obra, "hall", 1, st.atual.obraId);
    $("sx-cadeia-tit").textContent = qual ? "Acabado → avaliado nesta obra" : "Fechado → acabado nesta obra" + (a.planejado ? " · " + a.planejado + " planejados" : "");
    var cab = qual ? ["Acabados", "Avaliados", "Falta"] : ["Fechados", "Acabados", "Falta / direto"];
    function lin(rot, c1, c2, c3, zero) { return "<b>" + rot + "</b><b>" + c1 + "</b><b>" + c2 + "</b><b class=\"disp" + (zero ? " zero" : "") + "\">" + c3 + "</b>"; }
    var linIm = lin("Imóveis", a.limite, a.usado, a.disponivel, a.disponivel === 0);
    var linH;
    if (qual) linH = lin("Halls", h.limite, h.usado, h.disponivel, h.disponivel === 0);
    else linH = lin("Halls", h.fechado, h.usado, (h.hallDireto ? h.hallDireto + " direto" + (h.hallDireto === 1 ? "" : "s") : "livre"), false);
    $("sx-cadeia-grade").innerHTML = "<span></span><span>" + cab.join("</span><span>") + "</span>" + linIm + linH;
    box.hidden = false;
    var btnA = $("sx-mais-laje"), avA = $("sx-mais-laje-aviso");
    btnA.disabled = a.disponivel === 0; btnA.classList.toggle("esgotado", a.disponivel === 0);
    if (avA) {
      avA.hidden = a.disponivel !== 0;
      avA.textContent = a.disponivel === 0 ? (qual ? "Obra completa na qualidade" : (a.limite === 0 ? "Sem imóvel fechado" : "Obra completa no acabamento")) + ((!qual && a.limite > 0 && a.planejado && a.usado < a.planejado) ? " · aguardando novo fechamento" : (qual && a.planejado && a.limite < a.planejado ? " · aguardando novo acabamento" : "")) : "";
    }
    var btnH = $("sx-mais-hall"), avH = $("sx-mais-hall-aviso");
    if (qual) {
      btnH.disabled = h.disponivel === 0; btnH.classList.toggle("esgotado", h.disponivel === 0);
      if (avH) { avH.hidden = h.disponivel !== 0; avH.textContent = h.disponivel === 0 ? (h.limite === 0 ? "Sem hall acabado" : "Halls completos") : ""; }
    } else {
      btnH.disabled = false; btnH.classList.remove("esgotado");
      if (avH) { avH.hidden = false; avH.textContent = h.hallDireto || (h.fechado === 0) ? "Hall direto (não passa pelo fechamento)" : "Hall liberado"; }
    }
  }
  function pintarObrasGuiadas() {
    var et = etapaAtual(), qual = et === "qualidade", box = $("sx-obras"); box.innerHTML = "";
    $("sx-esc-titulo").textContent = qual ? "O que o acabamento já acabou" : "O que o fechamento já fechou";
    $("sx-esc-sub").textContent = qual ? "Toque na obra para avaliar. Atualiza sozinho quando o acabamento lança mais." : "Toque na obra para dar baixa nos imóveis ou lançar hall direto. A lista inclui obras ativas da Agenda, mesmo sem fechamento.";
    $("sx-outra-box").hidden = true;
    var rl = $("sx-hall-regra-lista"); if (rl) rl.hidden = !!qual;
    pintarFaixaAviso();
    var cadeiaLista = st.cadeia || (!qual ? S.cadeiaPorObra({ fechamento: {}, setores: {}, cadastro: st.obras, agenda: st.agenda }) : null);
    if (!cadeiaLista) { var p0 = document.createElement("p"); p0.className = "vazio"; p0.textContent = falhaLeitura() ? "Sem leitura do acabado. Veja o aviso vermelho acima." : "Carregando o acabado…"; box.appendChild(p0); }
    else {
      var lst = S.listaGuiada(cadeiaLista, et), pend = lst.filter(function (x) { return !x.completo && !x.semFechamento; }), soHall = lst.filter(function (x) { return !x.completo && x.semFechamento; }), feitas = lst.filter(function (x) { return x.completo; });
      if (!lst.length) { var p1 = document.createElement("p"); p1.className = "vazio"; p1.textContent = qual ? "O acabamento ainda não lançou nada nos últimos 90 dias." : "Nenhuma obra na Agenda/cadastro nem no fechamento."; box.appendChild(p1); }
      var item = function (x) {
        var b = document.createElement("button"); b.type = "button";
        var novo = st.obraNova && st.obraNova[x.chave] && Date.now() - st.obraNova[x.chave] < 60000;
        b.className = "sx-guia" + (x.completo ? " completo" : "") + (x.semFechamento ? " so-hall" : "") + (novo ? " novo" : "") + (st.atual.obraId && S.chaveObra(st.atual.obra) === x.chave ? " atual" : "");
        var nome = document.createElement("b"); nome.className = "sx-guia-nome"; nome.textContent = x.obra;
        if (novo) { var tg = document.createElement("span"); tg.className = "sx-guia-tag"; tg.textContent = "NOVO"; nome.appendChild(tg); }
        if (!qual && x.semFechamento) { var td = document.createElement("span"); td.className = "sx-guia-tag sx-guia-tag-dir"; td.textContent = "HALL DIRETO"; nome.appendChild(td); }
        b.appendChild(nome);
        var n1 = document.createElement("span"); n1.className = "sx-guia-num";
        var fe = qual ? "Avaliados " : "Acabados ";
        var hallsTxt = "";
        if (qual) hallsTxt = (x.bruto.hall || x.usado.hall) ? " · halls " + x.usado.hall + " de " + x.base.hall + " (falta " + x.saldo.hall + ")" : "";
        else if (x.usado.hall || x.bruto.hall) hallsTxt = " · halls " + x.usado.hall + (x.bruto.hall ? " (fechados " + x.bruto.hall + (x.hallDireto ? ", " + x.hallDireto + " direto" + (x.hallDireto === 1 ? "" : "s") : "") + ")" : " direto" + (x.usado.hall === 1 ? "" : "s"));
        else if (x.semFechamento) hallsTxt = " · sem fechamento · hall direto liberado";
        if (!qual && x.semFechamento && !x.usado.apto && !x.base.apto) n1.textContent = "Sem imóveis fechados · hall direto liberado";
        else n1.innerHTML = fe + "<em>" + x.usado.apto + "</em> de " + x.base.apto + " imóveis · falta <em>" + x.saldo.apto + "</em>" + hallsTxt;
        b.appendChild(n1);
        var sm = document.createElement("small");
        var bits = [];
        if (x.planejado) bits.push(x.planejado + " planejados");
        if (!qual && x.bruto.apto !== x.base.apto && x.bruto.apto) bits.push("fechados " + x.bruto.apto + " (acima do planejado)");
        if (x.ultimoPorTs) bits.push((qual ? "último acabado: " : "último fechamento: ") + (x.ultimoPor || "equipe") + " " + hora(x.ultimoPorTs));
        if (x.completo) bits.unshift(qual ? "obra completa na qualidade" : "imóveis completos · hall direto liberado");
        sm.textContent = bits.join(" · ");
        b.appendChild(sm);
        if (x.clicavel !== false) b.onclick = function () { escolherObra(x.obraId || ("digitada-" + x.chave), x.obra); };
        else b.disabled = true;
        if (qual) {
          var lin = document.createElement("div"); lin.className = "sx-guia-linha";
          lin.appendChild(b);
          var be = document.createElement("button"); be.type = "button"; be.className = "aj-abrir sx-guia-edit"; be.textContent = "✎ Editar";
          be.setAttribute("aria-label", "Editar quantidades de " + x.obra);
          be.onclick = function () { abrirCorrecao(x.chave); };
          lin.appendChild(be);
          if (st.diretoria) {
            var bp = document.createElement("button"); bp.type = "button"; bp.className = "aj-abrir sx-guia-edit sp-guia-pesos"; bp.textContent = "⚖ Pesos";
            bp.setAttribute("aria-label", "Pesos por apartamento de " + x.obra);
            bp.onclick = function () { abrirPesosDaObra(x.obraId || ("digitada-" + x.chave), x.obra); };
            lin.appendChild(bp);
          }
          box.appendChild(lin);
        } else box.appendChild(b);
      };
      pend.forEach(item);
      if (soHall.length) { var sepH = document.createElement("p"); sepH.className = "sx-guia-sep"; sepH.textContent = "Obras ativas (hall direto)"; box.appendChild(sepH); soHall.forEach(item); }
      if (feitas.length) { var sep = document.createElement("p"); sep.className = "sx-guia-sep"; sep.textContent = qual ? "Completas" : "Imóveis completos (hall direto liberado)"; box.appendChild(sep); feitas.forEach(item); }
    }
    $("sx-cancelar-troca").hidden = !st.atual.obraId;
    if ($("sx-ronda-obras")) $("sx-ronda-obras").hidden = !qual || !!st.diretoria;
    var acab = et === "acabamento";
    $("sx-finais-obra-box").hidden = !acab;
    if (acab) { if (!$("sx-finais-obra").value) $("sx-finais-obra").value = st.atual.finais || ""; $("sx-erro-finais").textContent = ""; }
  }

  function pintarUnidade() {
    var d = def(), q = d.tipo === "qualidade", acab = d && d.id === "acabamento";
    $("sx-obra-nome").textContent = st.atual.obra || "";
    var o = st.obras[st.atual.obraId], info = [];
    if (o && o.qtd) info.push(o.qtd + (d.etapa ? " imóveis planejados" : " aptos planejados"));
    if (o && o.dataPrevista) info.push((o.atrasada ? "atrasada desde " : "entrega ") + dataBR(o.dataPrevista));
    if (st.atual.desde) info.push("desde " + dataBR(S.diaSP(st.atual.desde)) + " " + hora(st.atual.desde));
    $("sx-obra-info").textContent = info.join(" · ");
    $("sx-finais-atual").hidden = !acab;
    if (acab) {
      $("sx-finais-txt").textContent = st.atual.finais || "ainda não informados";
      $("sx-finais-edit").value = st.atual.finais || "";
    }
    $("sx-mais-hall-mais").textContent = q ? "✓" : "+1";
    $("sx-mais-laje-mais").textContent = q ? "✓" : "+1";
    $("sx-mais-hall-txt").textContent = q ? "Avaliar hall" : "Mais um hall";
    $("sx-mais-laje-txt").textContent = q ? "Avaliar imóvel" : (acab ? "Mais um imóvel" : "Mais uma laje");
    if (!q && !acab) { ["sx-mais-laje", "sx-mais-hall"].forEach(function (id) { $(id).disabled = false; $(id).classList.remove("esgotado"); $(id + "-aviso").hidden = true; }); }
    if ($("sx-ronda-un")) $("sx-ronda-un").hidden = !q || !!st.diretoria;
    if (st.diretoria) ["sx-mais-hall", "sx-mais-laje", "sx-desfazer-un", "sx-finalizar"].forEach(function (id) { if ($(id)) $(id).hidden = true; });
    pintarCadeia();
  }
  function guardarFinais(txt) {
    var fin = String(txt || "").trim().replace(/\s+/g, " ").slice(0, 120);
    if (!fin) { status("Informe o final ou os finais.", "off"); return false; }
    var v = {}; Object.keys(st.atual || {}).forEach(function (k) { v[k] = st.atual[k]; });
    v.finais = fin;
    st.atual = v;
    db("setores/" + st.uid + "/atual").set(v).catch(function () { status("Não foi possível guardar os finais.", "off"); });
    $("sx-form-finais").hidden = true;
    $("sx-trocar-finais").hidden = false;
    pintarUnidade();
    return true;
  }
  $("sx-trocar-finais").addEventListener("click", function () {
    $("sx-form-finais").hidden = false;
    $("sx-trocar-finais").hidden = true;
    $("sx-finais-edit").focus();
  });
  $("sx-form-finais").addEventListener("submit", function (ev) { ev.preventDefault(); guardarFinais($("sx-finais-edit").value); });

  /* ---------- corte: planilha ---------- */
  function prepararNova() {
    var sel = $("sx-cliente"), atual = st.atual.obraId || "";
    sel.innerHTML = "";
    var o0 = document.createElement("option"); o0.value = ""; o0.textContent = "Escolha o cliente / obra"; sel.appendChild(o0);
    var ids = listaObras(), achou = false;
    ids.forEach(function (id) {
      var o = document.createElement("option"); o.value = id; o.textContent = st.obras[id].nome; if (id === atual) { o.selected = true; achou = true; } sel.appendChild(o);
    });
    if (atual && !achou && st.atual.obra) { var oa = document.createElement("option"); oa.value = atual; oa.textContent = st.atual.obra; oa.selected = true; sel.appendChild(oa); }
    var ou = document.createElement("option"); ou.value = "__outro"; ou.textContent = "Outro cliente (digitar)…"; sel.appendChild(ou);
    $("sx-cliente-outro-rot").hidden = true;
    $("sx-erro-planilha").textContent = "";
  }
  $("sx-cliente").addEventListener("change", function () { $("sx-cliente-outro-rot").hidden = this.value !== "__outro"; if (this.value === "__outro") $("sx-cliente-outro").focus(); });
  Array.prototype.forEach.call(document.querySelectorAll(".sx-num-btn"), function (b) {
    b.addEventListener("click", function () {
      var i = $("sx-paginas"), v = Math.round(+i.value || 1) + (+b.getAttribute("data-passo"));
      i.value = Math.max(1, Math.min(500, v));
    });
  });
  $("sx-form-planilha").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var sel = $("sx-cliente").value, obraId, obra;
    if (sel === "__outro") { obra = $("sx-cliente-outro").value.trim(); obraId = obra ? "digitada-" + norm(obra).slice(0, 60) : ""; }
    else if (sel) { obraId = sel; obra = (st.obras[sel] && st.obras[sel].nome) || (sel === st.atual.obraId ? st.atual.obra : sel); }
    var finais = $("sx-finais").value.trim().replace(/\s+/g, " ");
    var pags = Math.round(+$("sx-paginas").value);
    var err = !obraId ? "Escolha o cliente." : !finais ? "Informe o final ou os finais." : !(pags >= 1 && pags <= 500) ? "Páginas: de 1 a 500." : "";
    $("sx-erro-planilha").textContent = err;
    if (err) return;
    var ts = agora(), dia = hoje();
    var ref = db("producaoSetores/eventos/" + dia).push();
    var pl = { id: ref.key, obraId: String(obraId).slice(0, 120), obra: String(obra).slice(0, 120), finais: finais.slice(0, 120), paginas: pags, feitas: 0, inicio: ts, ultimoTs: ts };
    var ev0 = base(ts, pl.obraId, pl.obra);
    ev0.tipo = "inicio"; ev0.planilhaId = pl.id; ev0.finais = pl.finais; ev0.paginas = pags; ev0.pagina = 0; ev0.inicioPlanilha = ts;
    var antes = copia(st.atual);
    var novoAtual = { setor: setorAtual(), obraId: pl.obraId, obra: pl.obra, desde: ts, planilha: pl };
    gravar(dia, ref.key, ev0, novoAtual, antes, "Planilha começada · " + pags + " " + (pags === 1 ? "página" : "páginas"));
    $("sx-finais").value = ""; $("sx-paginas").value = 1;
  });
  function pintarPlanilha() {
    var pl = st.atual.planilha, pr = S.progressoPlanilha(pl);
    $("sx-pl-cliente").textContent = pl.obra || "";
    $("sx-pl-finais").textContent = "Finais: " + (pl.finais || "—") + " · começou " + hora(pl.inicio);
    $("sx-pl-atual").textContent = pr.atual;
    $("sx-pl-total").textContent = pr.total;
    $("sx-pl-barra").style.width = pr.pct + "%";
    /* última página: um botão só, "Fim da planilha" */
    $("sx-fim-pagina").hidden = pr.ultimaPagina;
    $("sx-fim-pagina-sub").textContent = "conclui a página " + pr.atual;
    $("sx-fim-planilha").classList.toggle("sx-unico", pr.ultimaPagina);
  }
  function copia(o) { return o == null ? null : JSON.parse(JSON.stringify(o)); }
  function base(ts, obraId, obra) {
    return { uid: st.uid, nome: String(st.perfil.nome || "").slice(0, 60), setor: setorAtual(), obraId: String(obraId).slice(0, 120), obra: String(obra).slice(0, 120), ts: ts };
  }
  var travado = false;
  function trava(botao) {
    if (travado) return false;
    travado = true; setTimeout(function () { travado = false; }, 700);
    if (botao) { botao.classList.add("toque"); setTimeout(function () { botao.classList.remove("toque"); }, 150); }
    try { if (navigator.vibrate) navigator.vibrate(40); } catch (e) {}
    return true;
  }
  /* Grava evento + estado atual numa atualização só (offline: fica na fila do aparelho). */
  function gravar(dia, id, ev, novoAtual, atualAntes, msg) {
    var up = {};
    up["producaoSetores/eventos/" + dia + "/" + id] = ev;
    if (novoAtual !== undefined) { up["setores/" + st.uid + "/atual"] = novoAtual; st.atual = copia(novoAtual) || {}; }
    st.ultimo = { id: id, ts: ev.ts, dia: dia, pendente: true, atualAntes: atualAntes, mexeuAtual: novoAtual !== undefined };
    st.evs[id] = ev;
    db().update(up).then(function () {
      if (st.ultimo && st.ultimo.id === id) st.ultimo.pendente = false;
      if (st.online) status("Registrado " + hora(ev.ts) + " · " + msg, "ok");
    }).catch(function () { status("Não foi aceito. Confira e tente de novo.", "off"); });
    if (!st.online) status("Sem internet: guardado no celular, sobe quando o sinal voltar.", "off");
    pintar(); atualizarDesfazer();
  }
  function fimPagina(fecha, botao) {
    var pl = st.atual.planilha;
    if (!pl || !pl.id || !trava(botao)) return;
    var pr = S.progressoPlanilha(pl);
    if (fecha && !pr.ultimaPagina && !confirm("Fim da planilha na página " + pr.atual + " de " + pr.total + "?")) return;
    if (pr.ultimaPagina) fecha = true;
    var ts = agora(), dia = hoje(), ref = db("producaoSetores/eventos/" + dia).push();
    var ev = base(ts, pl.obraId, pl.obra);
    ev.tipo = fecha ? "fim" : "pagina"; ev.planilhaId = pl.id; ev.finais = pl.finais; ev.paginas = pr.total; ev.pagina = pr.atual;
    ev.inicio = +pl.ultimoTs || +pl.inicio; ev.inicioPlanilha = +pl.inicio;
    var antes = copia(st.atual), novo = copia(st.atual);
    if (fecha) delete novo.planilha;
    else { novo.planilha.feitas = pr.atual; novo.planilha.ultimoTs = ts; }
    if (fecha) $("sx-nova").hidden = true;
    gravar(dia, ref.key, ev, novo, antes, fecha ? "planilha concluída (" + pr.atual + " de " + pr.total + ")" : "página " + pr.atual + " de " + pr.total);
  }
  $("sx-fim-pagina").addEventListener("click", function () { fimPagina(false, this); });
  $("sx-fim-planilha").addEventListener("click", function () { fimPagina(true, this); });

  /* ---------- integração / acabamento: +1 laje ou hall ---------- */
  function inicioItem(ts) {
    var ini = 0, dia = S.diaSP(ts);
    S.lista(st.evs).forEach(function (e) { if (e.setor === setorAtual() && Number(e.qtd) > 0 && e.ts < ts && e.ts > ini) ini = e.ts; });
    if (st.atual.desde && S.diaSP(st.atual.desde) === dia && st.atual.desde > ini && st.atual.desde < ts) ini = st.atual.desde;
    return ini || 0;
  }
  function lancarUnidade(unidade, botao) {
    var d = def();
    if (!st.atual.obraId || !d) return;
    var vc = null;
    if (d.etapa) { vc = checarCadeia(unidade); if (!vc.ok) { bloquear(vc.msg); return; } limparBloqueio(); }
    if (d.tipo === "qualidade") { abrirInspecao(unidade); return; }
    if (d.id === "acabamento" && !String(st.atual.finais || "").trim()) {
      status("Informe o final ou os finais antes de lançar.", "off");
      $("sx-form-finais").hidden = false; $("sx-trocar-finais").hidden = true;
      $("sx-finais-edit").focus();
      return;
    }
    if (!trava(botao)) return;
    var ts = agora(), dia = hoje(), ref = db("producaoSetores/eventos/" + dia).push();
    var ev = base(ts, st.atual.obraId, st.atual.obra);
    ev.tipo = "unidade"; ev.unidade = unidade; ev.qtd = 1;
    var ini = inicioItem(ts); if (ini) ev.inicio = ini;
    if (d.id === "acabamento") ev.finais = String(st.atual.finais).trim().replace(/\s+/g, " ").slice(0, 120);
    var rotLanc = unidade === "hall" ? (d.id === "acabamento" && vc && vc.hallDiretoPrev ? "1 hall direto (acabamento)" : "1 hall") : (d.etapa ? "1 imóvel" : "1 laje");
    gravar(dia, ref.key, ev, undefined, null, rotLanc + (ev.finais ? " · finais " + ev.finais : ""));
  }
  ["sx-mais-hall", "sx-mais-laje"].forEach(function (id) {
    var b = $(id);
    b.addEventListener("click", function () { lancarUnidade(b.getAttribute("data-unidade"), b); });
  });

  /* ---------- qualidade: corrigir quantidades (imóveis e halls) ---------- */
  function obraCadeia(chave) { return (st.cadeia && st.cadeia.porChave && st.cadeia.porChave[chave]) || null; }
  function abrirCorrecao(chave) {
    if (!temQualidade(st.perfil) || !window.HGIAjusteQtd) return;
    if (!st.cadeia || !obraCadeia(chave)) { status("Ainda não consegui ler as quantidades. Aguarde o sinal e tente de novo.", "off"); return; }
    window.HGIAjusteQtd.abrir({
      S: S,
      getObra: function () { return obraCadeia(chave); },
      historico: function () { var idChave = {}; ((st.cadeia && st.cadeia.obras) || []).forEach(function (o) { if (o.obraId) idChave[o.obraId] = o.chave; }); return S.listaAjustes(st.cadAj, chave, idChave); },
      podeFechado: !!st.diretoria,
      quem: function () { return { uid: st.uid, nome: String(st.perfil.nome || "").slice(0, 60), setor: st.diretoria ? "diretoria" : "qualidade" }; },
      agora: agora,
      gravar: function (regs) {
        if (!st.online) return Promise.reject(new Error("offline"));
        var dia = hoje(), up = {};
        regs.forEach(function (r) { up["producaoSetores/ajustes/" + dia + "/" + db("producaoSetores/ajustes/" + dia).push().key] = r; });
        return Promise.race([db().update(up), new Promise(function (_, rej) { setTimeout(function () { rej(new Error("tempo")); }, 15000); })]);
      },
      onOk: function (m, falha) { status(m, falha ? "off" : "ok"); limparBloqueio(); pintarCadeia(); }
    });
  }
  if ($("sx-editar-qtd")) $("sx-editar-qtd").addEventListener("click", function () { if (st.atual && st.atual.obra) abrirCorrecao(S.chaveObra(st.atual.obra)); });

  /* ---------- qualidade: avaliação ---------- */
  function tiposErro() {
    var t = st.erros && typeof st.erros === "object" && Object.keys(st.erros).length ? st.erros : S.ERROS_PADRAO;
    return Object.keys(t).map(function (k) { return { k: k, rot: String(t[k]) }; });
  }
  function abrirInspecao(unidade) {
    st.inspecao = { unidade: unidade, retrabalho: false, tipos: {}, abertoEm: agora() };
    $("sx-in-titulo").textContent = unidade === "hall" ? "Avaliar hall" : "Avaliar imóvel";
    $("sx-in-obra").textContent = st.atual.obra || "";
    $("sx-in-peso").value = ""; $("sx-in-obs").value = "";
    marcarRetrabalho(false); pintarChips();
    mostrar("sx-inspecao");
    window.scrollTo(0, 0);
  }
  function marcarRetrabalho(v) {
    if (st.inspecao) st.inspecao.retrabalho = v;
    $("sx-in-rt-sim").classList.toggle("sel", v); $("sx-in-rt-sim").setAttribute("aria-pressed", v ? "true" : "false");
    $("sx-in-rt-nao").classList.toggle("sel", !v); $("sx-in-rt-nao").setAttribute("aria-pressed", v ? "false" : "true");
  }
  $("sx-in-rt-sim").addEventListener("click", function () { marcarRetrabalho(true); });
  $("sx-in-rt-nao").addEventListener("click", function () { marcarRetrabalho(false); });
  function totalErros() { var n = 0; Object.keys(st.inspecao.tipos).forEach(function (k) { n += st.inspecao.tipos[k]; }); return n; }
  function pintarChips() {
    var box = $("sx-in-chips"); box.innerHTML = "";
    tiposErro().forEach(function (t) {
      var n = st.inspecao.tipos[t.k] || 0;
      var w = document.createElement("div"); w.className = "sx-chip" + (n ? " tem" : "");
      var a = document.createElement("button"); a.type = "button"; a.className = "sx-chip-add";
      a.appendChild(document.createTextNode(t.rot));
      var b = document.createElement("b"); b.textContent = n; a.appendChild(b);
      a.onclick = function () { st.inspecao.tipos[t.k] = Math.min(99, (st.inspecao.tipos[t.k] || 0) + 1); pintarChips(); };
      w.appendChild(a);
      if (n) {
        var m = document.createElement("button"); m.type = "button"; m.className = "sx-chip-menos"; m.textContent = "−"; m.setAttribute("aria-label", "Tirar 1 erro de " + t.rot);
        m.onclick = function () { st.inspecao.tipos[t.k] = Math.max(0, (st.inspecao.tipos[t.k] || 0) - 1); if (!st.inspecao.tipos[t.k]) delete st.inspecao.tipos[t.k]; pintarChips(); };
        w.appendChild(m);
      }
      box.appendChild(w);
    });
    $("sx-in-total").textContent = totalErros();
  }
  $("sx-in-cancelar").addEventListener("click", function () { st.inspecao = null; pintar(); });
  $("sx-form-inspecao").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (!st.inspecao) return;
    var vi = checarCadeia(st.inspecao.unidade);
    if (!vi.ok) { st.inspecao = null; pintar(); bloquear(vi.msg); return; }
    if (!trava($("sx-in-registrar"))) return;
    var pesoTxt = String($("sx-in-peso").value || "").replace(",", ".").trim();
    var peso = pesoTxt === "" ? null : Number(pesoTxt);
    if (peso != null && !(isFinite(peso) && peso >= 0 && peso <= 100000)) { status("Peso inválido.", "off"); return; }
    var ts = agora(), dia = hoje(), ref = db("producaoSetores/eventos/" + dia).push();
    var e = base(ts, st.atual.obraId, st.atual.obra);
    e.tipo = "inspecao"; e.unidade = st.inspecao.unidade; e.qtd = 1;
    var ini = inicioItem(ts); if (ini) e.inicio = ini;
    if (peso != null) e.peso = Math.round(peso * 100) / 100;
    e.retrabalho = !!st.inspecao.retrabalho;
    e.erros = totalErros();
    if (e.erros) { e.tiposErro = {}; Object.keys(st.inspecao.tipos).forEach(function (k) { if (st.inspecao.tipos[k] > 0) e.tiposErro[k] = st.inspecao.tipos[k]; }); }
    var obs = $("sx-in-obs").value.trim(); if (obs) e.obs = obs.slice(0, 200);
    var un = st.inspecao.unidade;
    st.inspecao = null;
    gravar(dia, ref.key, e, undefined, null, (un === "hall" ? "hall avaliado" : "imóvel avaliado") + " · " + (e.erros ? e.erros + (e.erros === 1 ? " erro" : " erros") : "sem erro"));
  });


  /* ---------- qualidade: separar por apartamento (peso em kg do kit de cada apartamento) · pedido do Márcio 10/12/2026 16h10 ----------
     Grava em /producaoSetores/pesosAptos/{dia}/{id} (registro original, só acrescenta). Edições vão para
     /producaoSetores/pesosAptosEdicoes/{dia}/{id} (quem, quando, antes, depois, motivo, e o estado novo completo), só acrescenta.
     Não mexe em /producaoSetores/eventos nem em /producaoSetores/ajustes: não altera a contagem de imóveis avaliados. */
  var D = window.HGIAlmox ? window.HGIAlmox.D : null;
  var FORA_PCT = 10; // alerta visual: peso que se afasta 10% ou mais da média dos outros apartamentos
  st.pesos = {}; st.pesosEd = {}; st.sep = null; st.pesosLigados = false;
  function ligarPesos() {
    if (st.pesosLigados || !temQualidade(st.perfil)) return;
    st.pesosLigados = true;
    var ini = S.diaSP(Date.now() - 90 * 86400000);
    ouvir(db("producaoSetores/pesosAptos").orderByKey().startAt(ini), "value", function (s) { st.pesos = s.val() || {}; pintarSepLista(); }, function () { st.pesos = {}; });
    ouvir(db("producaoSetores/pesosAptosEdicoes").orderByKey().startAt(ini), "value", function (s) { st.pesosEd = s.val() || {}; pintarSepLista(); }, function () { st.pesosEd = {}; });
  }
  function achatarDias(obj) {
    var out = [];
    Object.keys(obj || {}).forEach(function (dia) { Object.keys(obj[dia] || {}).forEach(function (id) { if (obj[dia][id]) out.push(Object.assign({ _dia: dia, _id: id }, obj[dia][id])); }); });
    return out;
  }
  /* Separações com o estado atual (última versão) e o histórico. */
  function separacoes() {
    var eds = achatarDias(st.pesosEd);
    return achatarDias(st.pesos).map(function (o) {
      var h = eds.filter(function (e) { return e.sepId === o._id && e.sepDia === o._dia; }).sort(function (a, b) { return (a.versao || 0) - (b.versao || 0) || (a.ts || 0) - (b.ts || 0); });
      var ult = h.length ? h[h.length - 1] : null;
      return { dia: o._dia, id: o._id, orig: o, hist: h, versao: ult ? ult.versao : 1, n: ult ? ult.n : o.n, aptos: (ult ? ult.aptos : o.aptos) || {} };
    }).sort(function (a, b) { return (b.orig.ts || 0) - (a.orig.ts || 0); });
  }
  function mesmaObra(o, obraId, obra) {
    if (o.obraId && obraId && o.obraId === obraId) return true;
    return S.chaveObra ? S.chaveObra(o.obra) === S.chaveObra(obra) : norm(o.obra) === norm(obra);
  }
  function sepDaObra() {
    return separacoes().filter(function (s) { return mesmaObra(s.orig, st.atual.obraId, st.atual.obra); });
  }
  /* Lê um peso digitado. Vírgula (ou ponto) decimal; o texto guardado usa vírgula e mantém os zeros à direita. */
  function lerPeso(txt) {
    var t = String(txt == null ? "" : txt).trim();
    if (!t || !D) return null;
    var r = D.ler(t);
    if (!r || r.f.n <= 0n) return null;
    if (D.cmp(r.f, D.parse(100000)) > 0) return null;
    return r;
  }
  function kg(f) { return f == null ? "—" : D.fmt(f, 0, true, 3) + " kg"; }
  /* Estatística dos pesos preenchidos: total, média, menor, maior e quais estão fora da média. */
  function estatPesos(txts) {
    var vals = [], soma = D ? D.zero() : null;
    txts.forEach(function (t, i) { var r = lerPeso(t); if (r) { vals.push({ i: i + 1, f: r.f, txt: r.txt }); soma = D.add(soma, r.f); } });
    var res = { n: vals.length, total: soma, media: null, menor: null, maior: null, fora: {} };
    if (!vals.length) return res;
    res.media = D.div(soma, D.parse(vals.length));
    vals.forEach(function (v) {
      if (!res.menor || D.cmp(v.f, res.menor.f) < 0) res.menor = v;
      if (!res.maior || D.cmp(v.f, res.maior.f) > 0) res.maior = v;
    });
    if (vals.length >= 3) {
      vals.forEach(function (v) {
        var outros = D.div(D.sub(soma, v.f), D.parse(vals.length - 1));
        if (D.cmp(outros, D.zero()) <= 0) return;
        var dif = D.div(D.sub(v.f, outros), outros); // fração
        var pct = D.num(dif) * 100;
        if (Math.abs(pct) >= FORA_PCT) res.fora[v.i] = Math.round(pct);
      });
    }
    return res;
  }
  function aptoTxt(aptos, i) { return aptos && aptos[String(i)] != null ? String(aptos[String(i)]) : ""; }
  function resumoSepTxt(n, aptos) {
    var t = []; for (var i = 1; i <= n; i++) t.push(aptoTxt(aptos, i));
    var e = estatPesos(t);
    return e.n + " de " + n + " com peso · total " + kg(e.total) + " · média " + kg(e.media);
  }
  function pintarSepLista() {
    var b = $("sx-separar"), box = $("sx-sep-lista");
    if (!b || !box) return;
    var qual = etapaAtual() === "qualidade" && st.atual && st.atual.obraId;
    b.hidden = !qual;
    if (!qual) { box.hidden = true; return; }
    var lst = sepDaObra();
    if (!lst.length) { box.hidden = true; box.innerHTML = ""; return; }
    var h = '<p class="sp-lista-tit">Pesos separados por apartamento nesta obra</p>';
    lst.forEach(function (s) {
      h += '<div class="sp-item"><div class="sp-item-txt"><b>' + s.n + (s.n === 1 ? " apartamento" : " apartamentos") + '</b> · ' + esc2(dataBR(s.dia)) + " " + esc2(hora(s.orig.ts)) + " · " + esc2(s.orig.nome || "") +
        "<small>" + esc2(resumoSepTxt(s.n, s.aptos)) + (s.hist.length ? " · editado " + s.hist.length + (s.hist.length === 1 ? " vez" : " vezes") : "") + "</small></div>" +
        '<button type="button" class="sp-item-ed" data-sep="' + esc2(s.dia + "|" + s.id) + '">Ver / editar</button></div>';
    });
    box.innerHTML = h; box.hidden = false;
  }
  function esc2(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function avaliadosImoveisObra() {
    try {
      if (!st.cadeia) return null;
      var a = S.validarEtapa(st.cadeia, "qualidade", st.atual.obra, "laje", 1, st.atual.obraId);
      return a && typeof a.usado === "number" ? a.usado : null;
    } catch (e) { return null; }
  }
  /* Diretoria (fica na lista de obras): abre a separação da obra (a mais recente) ou uma nova, só na memória, sem gravar a obra atual. */
  function abrirPesosDaObra(obraId, obra) {
    st.sepVoltaLista = true;
    st.atual = { setor: "qualidade", obraId: String(obraId).slice(0, 120), obra: String(obra).slice(0, 120) };
    var lst = sepDaObra();
    abrirSeparar(lst.length ? lst[0] : null);
  }
  function abrirSeparar(sep) {
    st.sep = sep ? { modo: "editar", sep: sep, n: sep.n, vals: [] } : { modo: "novo", sep: null, n: 0, vals: [] };
    if (sep) for (var i = 1; i <= sep.n; i++) st.sep.vals.push(aptoTxt(sep.aptos, i));
    $("sp-titulo").textContent = sep ? "Editar pesos por apartamento" : "Separar por apartamento";
    $("sp-obra").textContent = (st.atual.obra || "") + (sep ? " · separado em " + dataBR(sep.dia) + " " + hora(sep.orig.ts) + " por " + (sep.orig.nome || "") : "");
    $("sp-qtd").value = sep ? String(sep.n) : "";
    $("sp-motivo").value = "";
    $("sp-motivo-box").hidden = !sep;
    $("sp-erro").hidden = true;
    $("sp-salvar").textContent = sep ? "Salvar edição" : "Salvar pesos";
    montarCampos();
    pintarHistSep();
    pintarOutrasSep();
    mostrar("sx-separar-tela");
    window.scrollTo(0, 0);
    if (!sep) setTimeout(function () { $("sp-qtd").focus(); }, 50);
  }
  function montarCampos() {
    var n = parseInt($("sp-qtd").value, 10);
    if (!(n >= 1)) n = 0;
    if (n > 200) { n = 200; $("sp-qtd").value = "200"; }
    var s = st.sep; if (!s) return;
    // guarda o que já foi digitado
    var atuais = Array.prototype.map.call($("sp-campos").querySelectorAll("input.sp-peso"), function (i) { return i.value; });
    if (atuais.length) s.vals = atuais;
    s.n = n;
    while (s.vals.length < n) s.vals.push("");
    s.vals = s.vals.slice(0, n);
    var h = "";
    for (var i = 1; i <= n; i++) {
      h += '<label class="sp-apto" data-apto="' + i + '"><span>Apto ' + i + '</span><input class="sp-peso" data-i="' + i + '" inputmode="decimal" autocomplete="off" enterkeyhint="' + (i < n ? "next" : "done") + '" placeholder="kg" value="' + esc2(s.vals[i - 1]) + '"><small class="sp-fora" hidden></small></label>';
    }
    $("sp-campos").innerHTML = h;
    $("sp-atalho").hidden = n < 2;
    atualizarResumo();
  }
  function valoresCampos() { return Array.prototype.map.call($("sp-campos").querySelectorAll("input.sp-peso"), function (i) { return String(i.value || "").trim(); }); }
  function atualizarResumo() {
    var s = st.sep; if (!s) return;
    var vals = valoresCampos(); s.vals = vals;
    var e = estatPesos(vals), box = $("sp-resumo");
    $("sp-campos").querySelectorAll(".sp-apto").forEach(function (l) {
      var i = +l.getAttribute("data-apto"), f = l.querySelector(".sp-fora"), inp = l.querySelector("input");
      var fora = e.fora[i];
      l.classList.toggle("fora", fora != null);
      f.hidden = fora == null;
      if (fora != null) f.textContent = "⚠ " + (fora > 0 ? "+" : "−") + Math.abs(fora) + "% da média dos outros · possível falta ou sobra de peça";
      var t = String(inp.value || "").trim();
      inp.classList.toggle("ruim", !!t && !lerPeso(t));
    });
    if (!s.n) { box.hidden = true; $("sp-alerta").hidden = true; $("sp-compara").hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<div><span>Apartamentos com peso</span><b>' + e.n + " de " + s.n + '</b></div>' +
      '<div><span>Total</span><b>' + esc2(kg(e.total)) + '</b></div>' +
      '<div><span>Média</span><b>' + esc2(kg(e.media)) + '</b></div>' +
      '<div><span>Menor</span><b>' + esc2(e.menor ? e.menor.txt + " kg" : "—") + (e.menor ? "<small>Apto " + e.menor.i + "</small>" : "") + '</b></div>' +
      '<div><span>Maior</span><b>' + esc2(e.maior ? e.maior.txt + " kg" : "—") + (e.maior ? "<small>Apto " + e.maior.i + "</small>" : "") + '</b></div>';
    var nf = Object.keys(e.fora).length, al = $("sp-alerta");
    al.hidden = !nf;
    if (nf) al.textContent = nf + (nf === 1 ? " peso está" : " pesos estão") + " a " + FORA_PCT + "% ou mais da média dos outros apartamentos (destacado" + (nf === 1 ? "" : "s") + " em vermelho). Pode ser falta de peça. Dá para salvar assim mesmo.";
    var cp = $("sp-compara"), av = avaliadosImoveisObra();
    var sepTot = 0; sepDaObra().forEach(function (x) { if (!(s.sep && x.id === s.sep.id)) sepTot += x.n; });
    sepTot += s.n;
    cp.hidden = false;
    cp.textContent = "Separados com peso nesta obra (todas as separações): " + sepTot + " apartamento" + (sepTot === 1 ? "" : "s") + (av == null ? "" : " · imóveis avaliados na qualidade (contagem da obra): " + av) + ". Os pesos não mudam a contagem de avaliados.";
  }
  function pintarOutrasSep() {
    var box = $("sp-outras"), s = st.sep; if (!box) return;
    if (!s || !st.sepVoltaLista) { box.hidden = true; return; }
    var lst = sepDaObra();
    if (lst.length < 2 && !(s.modo === "editar" && lst.length)) { box.hidden = true; return; }
    var h = '<p class="sp-lista-tit">Separações desta obra</p>';
    lst.forEach(function (x) {
      var atual = s.sep && x.id === s.sep.id;
      h += '<div class="sp-item' + (atual ? " atual" : "") + '"><div class="sp-item-txt"><b>' + x.n + (x.n === 1 ? " apartamento" : " apartamentos") + '</b> · ' + esc2(dataBR(x.dia)) + " " + esc2(hora(x.orig.ts)) + " · " + esc2(x.orig.nome || "") + "<small>" + esc2(resumoSepTxt(x.n, x.aptos)) + "</small></div>" +
        (atual ? '<span class="sp-item-atual">aberta</span>' : '<button type="button" class="sp-item-ed" data-sep="' + esc2(x.dia + "|" + x.id) + '">Ver / editar</button>') + "</div>";
    });
    if (s.modo === "editar") h += '<button type="button" class="sp-item-ed" id="sp-nova-sep">+ Nova separação nesta obra</button>';
    box.innerHTML = h; box.hidden = false;
  }
  function erroSep(m) { var e = $("sp-erro"); e.textContent = m; e.hidden = !m; }
  function salvarSeparar() {
    var s = st.sep; if (!s) return;
    var vals = valoresCampos();
    if (!s.n) return erroSep("Informe a quantidade de apartamentos.");
    var aptos = {}, ruins = [];
    vals.forEach(function (t, i) { var r = lerPeso(t); if (!r) ruins.push(i + 1); else aptos[String(i + 1)] = r.txt; });
    if (ruins.length) return erroSep("Peso inválido ou em branco: Apto " + ruins.join(", Apto ") + ". Use só números, com vírgula para os decimais (ex.: 12,5).");
    var ts = agora(), quem = { uid: st.uid, nome: String(st.perfil.nome || "").slice(0, 60), setor: st.diretoria ? "diretoria" : "qualidade" };
    var up = {};
    if (s.modo === "novo") {
      var dia = hoje(), id = db("producaoSetores/pesosAptos/" + dia).push().key;
      up["producaoSetores/pesosAptos/" + dia + "/" + id] = Object.assign({}, quem, { obraId: String(st.atual.obraId).slice(0, 120), obra: String(st.atual.obra).slice(0, 120), ts: ts, unidade: "apto", n: s.n, aptos: aptos });
    } else {
      var sep = s.sep, motivo = $("sp-motivo").value.trim().replace(/\s+/g, " ");
      if (motivo.length < 3) return erroSep("Escreva o motivo da edição (mínimo 3 letras).");
      var antes = {}, depois = {};
      var maxN = Math.max(sep.n, s.n);
      for (var i = 1; i <= maxN; i++) {
        var a = aptoTxt(sep.aptos, i), d = aptos[String(i)] || "";
        if (a !== d) { antes[String(i)] = a; depois[String(i)] = d; }
      }
      if (sep.n !== s.n) { antes._qtd = String(sep.n); depois._qtd = String(s.n); }
      if (!Object.keys(depois).length) return erroSep("Nada foi alterado.");
      var diaE = hoje(), idE = db("producaoSetores/pesosAptosEdicoes/" + diaE).push().key;
      up["producaoSetores/pesosAptosEdicoes/" + diaE + "/" + idE] = Object.assign({}, quem, { obraId: String(sep.orig.obraId).slice(0, 120), obra: String(sep.orig.obra).slice(0, 120), ts: ts,
        sepId: sep.id, sepDia: sep.dia, versao: sep.versao + 1, antes: antes, depois: depois, n: s.n, aptos: aptos, motivo: motivo.slice(0, 200) });
    }
    var modo = s.modo, btn = $("sp-salvar");
    btn.disabled = true;
    erroSep("");
    Promise.race([db().update(up), new Promise(function (_, rej) { setTimeout(function () { rej(new Error("tempo")); }, 15000); })]).then(function () {
      btn.disabled = false; st.sep = null; if (st.sepVoltaLista) { st.sepVoltaLista = false; st.atual = {}; } pintar();
      status(modo === "novo" ? "Pesos de " + s.n + (s.n === 1 ? " apartamento" : " apartamentos") + " salvos." : "Pesos editados · edição registrada.", "ok");
    }).catch(function () {
      btn.disabled = false;
      erroSep("Não foi possível salvar (sem sinal ou sem permissão). Nada foi gravado. Tente de novo.");
    });
  }
  function pintarHistSep() {
    var box = $("sp-hist"), s = st.sep;
    if (!s || s.modo !== "editar") { box.hidden = true; return; }
    var sep = s.sep;
    var h = '<p class="sp-lista-tit">Histórico</p><div class="sp-hist-item"><b>' + esc2(dataBR(sep.dia)) + " " + esc2(hora(sep.orig.ts)) + "</b> · " + esc2(sep.orig.nome || "") + " · separação original (" + sep.orig.n + (sep.orig.n === 1 ? " apartamento)" : " apartamentos)") + "</div>";
    sep.hist.forEach(function (e) {
      h += '<div class="sp-hist-item"><b>' + esc2(dataBR(e._dia)) + " " + esc2(hora(e.ts)) + "</b> · " + esc2(e.nome || "") + (e.setor === "diretoria" ? " (diretoria)" : "");
      Object.keys(e.depois || {}).sort(function (a, b) { return a === "_qtd" ? -1 : b === "_qtd" ? 1 : (+a) - (+b); }).forEach(function (k) {
        var rot = k === "_qtd" ? "Quantidade" : "Apto " + k, un = k === "_qtd" ? "" : " kg";
        h += '<div class="sp-hist-lin"><span>' + rot + "</span><s>" + esc2((e.antes || {})[k] ? (e.antes || {})[k] + un : "—") + "</s> → <b>" + esc2(e.depois[k] ? e.depois[k] + un : "—") + "</b></div>";
      });
      h += '<div class="sp-hist-mot">Motivo: ' + esc2(e.motivo || "") + "</div></div>";
    });
    box.innerHTML = h; box.hidden = false;
  }
  if ($("sx-separar")) {
    $("sx-separar").addEventListener("click", function () { if (st.atual && st.atual.obraId) abrirSeparar(null); });
    $("sp-outras").addEventListener("click", function (ev) {
      if (ev.target.closest("#sp-nova-sep")) { abrirSeparar(null); return; }
      var b = ev.target.closest("[data-sep]"); if (!b) return;
      var p = b.getAttribute("data-sep").split("|");
      var s = separacoes().filter(function (x) { return x.dia === p[0] && x.id === p[1]; })[0];
      if (s) abrirSeparar(s);
    });
    $("sx-sep-lista").addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-sep]"); if (!b) return;
      var p = b.getAttribute("data-sep").split("|");
      var s = separacoes().filter(function (x) { return x.dia === p[0] && x.id === p[1]; })[0];
      if (s) abrirSeparar(s);
    });
    $("sp-qtd").addEventListener("input", montarCampos);
    $("sp-menos").addEventListener("click", function () { var n = parseInt($("sp-qtd").value, 10) || 0; $("sp-qtd").value = String(Math.max(1, n - 1)); montarCampos(); });
    $("sp-mais").addEventListener("click", function () { var n = parseInt($("sp-qtd").value, 10) || 0; $("sp-qtd").value = String(Math.min(200, n + 1)); montarCampos(); });
    $("sp-campos").addEventListener("input", atualizarResumo);
    $("sp-campos").addEventListener("keydown", function (ev) {
      if (ev.key !== "Enter") return;
      var inp = ev.target.closest("input.sp-peso"); if (!inp) return;
      ev.preventDefault();
      var todos = Array.prototype.slice.call($("sp-campos").querySelectorAll("input.sp-peso"));
      var prox = todos[todos.indexOf(inp) + 1];
      if (prox) { prox.focus(); try { prox.select(); } catch (e) {} }
      else { inp.blur(); $("sp-salvar").focus(); }
    });
    $("sp-qtd").addEventListener("keydown", function (ev) {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      var p = $("sp-campos").querySelector("input.sp-peso"); if (p) p.focus();
    });
    $("sp-motivo").addEventListener("input", function () { erroSep(""); });
    $("sp-cancelar").addEventListener("click", function () { st.sep = null; if (st.sepVoltaLista) { st.sepVoltaLista = false; st.atual = {}; } pintar(); });
    $("sp-salvar").addEventListener("click", salvarSeparar);
  }
  /* ---------- qualidade: ronda por setor ---------- */
  function abrirRonda() {
    if (!def() || def().id !== "qualidade") return;
    st.inspecao = null;
    st.ronda = { passo: "setores", alvo: "", pessoa: null, tipos: {} };
    pintar();
  }
  function pessoasDoSetor(sid) {
    var r = [];
    if (sid === "fechamento") {
      Object.keys(st.cadLideres || {}).forEach(function (uid) {
        var p = st.cadLideres[uid] || {};
        if (p.ativo !== true || ehTesteNome(p.nome || p.equipe)) return;
        r.push({ uid: uid, nome: p.nome || p.equipe || "Líder" });
      });
    } else {
      Object.keys(st.cadSetores || {}).forEach(function (uid) {
        var p = st.cadSetores[uid] || {};
        if (p.ativo !== true || ehTesteNome(p.nome) || !p.setores || p.setores[sid] !== true) return;
        r.push({ uid: uid, nome: p.nome || "Setor" });
      });
    }
    r.sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome), "pt"); });
    return r;
  }
  function pintarRondaSetores() {
    var box = $("sx-ronda-setores"); box.innerHTML = "";
    S.SETORES_RONDA.forEach(function (id) {
      var b = document.createElement("button"); b.type = "button";
      b.textContent = S.setorDef(id).nome;
      if (st.ronda && st.ronda.alvo === id) b.className = "atual";
      b.onclick = function () {
        st.ronda = { passo: "form", alvo: id, pessoa: null, tipos: {} };
        $("sx-ronda-obra").value = (st.atual && st.atual.obra) || "";
        $("sx-ronda-finais").value = "";
        $("sx-ronda-obs").value = "";
        pintar();
      };
      box.appendChild(b);
    });
  }
  function totalErrosRonda() {
    var n = 0; Object.keys((st.ronda && st.ronda.tipos) || {}).forEach(function (k) { n += st.ronda.tipos[k]; }); return n;
  }
  function pintarChipsRonda() {
    var box = $("sx-ronda-chips"); box.innerHTML = "";
    tiposErro().forEach(function (t) {
      var n = st.ronda.tipos[t.k] || 0;
      var w = document.createElement("div"); w.className = "sx-chip" + (n ? " tem" : "");
      var a = document.createElement("button"); a.type = "button"; a.className = "sx-chip-add";
      a.appendChild(document.createTextNode(t.rot));
      var b = document.createElement("b"); b.textContent = n; a.appendChild(b);
      a.onclick = function () { st.ronda.tipos[t.k] = Math.min(99, (st.ronda.tipos[t.k] || 0) + 1); pintarChipsRonda(); };
      w.appendChild(a);
      if (n) {
        var m = document.createElement("button"); m.type = "button"; m.className = "sx-chip-menos"; m.textContent = "−"; m.setAttribute("aria-label", "Tirar 1 erro de " + t.rot);
        m.onclick = function () { st.ronda.tipos[t.k] = Math.max(0, (st.ronda.tipos[t.k] || 0) - 1); if (!st.ronda.tipos[t.k]) delete st.ronda.tipos[t.k]; pintarChipsRonda(); };
        w.appendChild(m);
      }
      box.appendChild(w);
    });
    $("sx-ronda-total").textContent = totalErrosRonda();
  }
  function pintarRondaForm() {
    var def = S.setorDef(st.ronda.alvo);
    $("sx-ronda-titulo").textContent = "Ronda · " + (def ? def.nome : "");
    var box = $("sx-ronda-pessoas"); box.innerHTML = "";
    var pes = pessoasDoSetor(st.ronda.alvo);
    function chip(rot, chave, sel) {
      var b = document.createElement("button"); b.type = "button"; b.className = "sx-pessoa" + (sel ? " sel" : ""); b.textContent = rot;
      b.onclick = function () { st.ronda.pessoa = (st.ronda.pessoa && st.ronda.pessoa.chave === chave) ? null : { chave: chave, rot: rot }; pintarRondaForm(); };
      return b;
    }
    box.appendChild(chip("Equipe", "equipe", st.ronda.pessoa && st.ronda.pessoa.chave === "equipe"));
    pes.forEach(function (p) {
      box.appendChild(chip(p.nome, p.uid, st.ronda.pessoa && st.ronda.pessoa.chave === p.uid));
    });
    $("sx-ronda-pessoas-box").hidden = false;
    pintarChipsRonda();
    atualizarDesfazer();
  }
  function gravarRonda(forcarOk, botao) {
    if (!st.ronda || st.ronda.passo !== "form" || !st.ronda.alvo) return;
    if (!trava(botao)) return;
    var n = totalErrosRonda();
    if (forcarOk) n = 0;
    var ts = agora(), dia = hoje(), ref = db("producaoSetores/rondas/" + dia).push();
    var ev = { uid: st.uid, nome: String(st.perfil.nome || "").slice(0, 60), setor: "qualidade", tipo: n ? "erros" : "ok", ts: ts, setorAlvo: st.ronda.alvo, erros: n };
    if (n) {
      ev.tiposErro = {};
      Object.keys(st.ronda.tipos).forEach(function (k) { if (st.ronda.tipos[k] > 0) ev.tiposErro[k] = st.ronda.tipos[k]; });
    }
    if (st.ronda.pessoa) {
      if (st.ronda.pessoa.chave === "equipe") { ev.equipe = true; ev.pessoaNome = "Equipe"; }
      else { ev.pessoaUid = st.ronda.pessoa.chave; ev.pessoaNome = String(st.ronda.pessoa.rot || "").slice(0, 60); }
    }
    var obra = String($("sx-ronda-obra").value || "").trim().replace(/\s+/g, " ").slice(0, 120); if (obra) ev.obra = obra;
    var fin = String($("sx-ronda-finais").value || "").trim().replace(/\s+/g, " ").slice(0, 120); if (fin) ev.finais = fin;
    var obs = String($("sx-ronda-obs").value || "").trim().slice(0, 200); if (obs) ev.obs = obs;
    st.ultimo = { id: ref.key, ts: ts, dia: dia, pendente: true, ramo: "rondas" };
    st.rondas[ref.key] = ev;
    var up = {}; up["producaoSetores/rondas/" + dia + "/" + ref.key] = ev;
    var def = S.setorDef(st.ronda.alvo);
    var msg = "ronda no " + (def ? def.nome.toLowerCase() : st.ronda.alvo) + " · " + (n ? n + (n === 1 ? " erro" : " erros") : "sem erros");
    st.ronda = null;
    db().update(up).then(function () {
      if (st.ultimo && st.ultimo.id === ref.key) st.ultimo.pendente = false;
      if (st.online) status("Registrado " + hora(ts) + " · " + msg, "ok");
    }).catch(function () { status("Não foi aceito. Confira e tente de novo.", "off"); });
    if (!st.online) status("Sem internet: guardado no celular, sobe quando o sinal voltar.", "off");
    pintar(); atualizarDesfazer();
  }
  if ($("sx-ronda-un")) $("sx-ronda-un").addEventListener("click", abrirRonda);
  if ($("sx-ronda-obras")) $("sx-ronda-obras").addEventListener("click", abrirRonda);
  if ($("sx-ronda-voltar")) $("sx-ronda-voltar").addEventListener("click", function () { st.ronda = null; pintar(); });
  if ($("sx-ronda-cancelar")) $("sx-ronda-cancelar").addEventListener("click", function () { if (st.ronda) st.ronda = { passo: "setores", alvo: "", pessoa: null, tipos: {} }; pintar(); });
  if ($("sx-ronda-ok")) $("sx-ronda-ok").addEventListener("click", function () { gravarRonda(true, this); });
  if ($("sx-form-ronda")) $("sx-form-ronda").addEventListener("submit", function (ev) { ev.preventDefault(); gravarRonda(false, $("sx-ronda-salvar")); });

  /* ---------- contagem do dia e desfazer ---------- */
  function pintarContagem() {
    var d = def(); if (!d || !st.perfil) return;
    var meus = {}; Object.keys(st.evs).forEach(function (k) { var e = st.evs[k]; if (e && e.setor === d.id) meus[k] = e; });
    var txt = "";
    if (d.tipo === "corte") {
      var c = S.resumoCorte(meus, d.id);
      txt = "Hoje: " + c.paginas + (c.paginas === 1 ? " página" : " páginas") + " · " + c.planilhasFim + (c.planilhasFim === 1 ? " planilha concluída" : " planilhas concluídas");
      $("sx-hoje-nova").innerHTML = destacar(txt); $("sx-hoje-corte").innerHTML = destacar(txt);
    } else if (d.tipo === "qualidade") {
      var q = S.resumoQualidade(meus);
      var nr = S.resumoRondas(st.rondas).n;
      txt = "Avaliados hoje: " + q.inspecoes + (q.inspecoes === 1 ? " avaliação" : " avaliações") + " · " + q.erros + (q.erros === 1 ? " erro" : " erros") + " · " + q.comRetrabalho + " com retrabalho" + (nr ? " · " + nr + (nr === 1 ? " ronda" : " rondas") : "");
      $("sx-hoje-un").innerHTML = destacar(txt);
    } else {
      var u = S.resumoUnidades(meus, d.id), naObra = 0;
      Object.keys(meus).forEach(function (k) { if (meus[k].obraId === st.atual.obraId) naObra++; });
      if (d.etapa) {
        var hd = S.hallsDiretoNoDia({ cadeia: st.cadeia, fechamento: st.cadFech, setores: st.cadSet, ajustes: st.cadAj }, hoje());
        txt = "Acabados hoje: " + u.principal + (u.principal === 1 ? " imóvel" : " imóveis");
        if (hd.etapa) txt += " · " + hd.etapa + (hd.etapa === 1 ? " hall (etapa)" : " halls (etapa)");
        if (hd.direto) txt += " · " + hd.direto + (hd.direto === 1 ? " hall direto" : " halls direto");
        if (!hd.etapa && !hd.direto) txt += " · " + u.halls + (u.halls === 1 ? " hall" : " halls");
      }
      else txt = "Hoje: " + u.principal + (u.principal === 1 ? " laje" : " lajes") + " · " + u.halls + (u.halls === 1 ? " hall" : " halls");
      if (naObra !== u.total) txt += " · " + naObra + " nesta obra";
      $("sx-hoje-un").innerHTML = destacar(txt);
    }
    atualizarDesfazer();
  }
  function destacar(t) { return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/(\d+)/g, "<b>$1</b>"); }
  function ultimoDesfazivel() {
    var u = st.ultimo;
    if (!u) return null;
    var ainda = u.ramo === "turnos" ? (st.turnos[u.id] || u.pendente) : (u.ramo === "rondas" ? (st.rondas[u.id] || u.pendente) : (st.evs[u.id] || u.pendente));
    if (!ainda) return null;
    return agora() - u.ts <= JANELA_DESFAZER && agora() - u.ts >= -5000 ? u : null;
  }
  function atualizarDesfazer() {
    var u = ultimoDesfazivel();
    var prod = !!(u && !u.ramo);
    var tur = !!(u && u.ramo === "turnos");
    var ron = !!(u && u.ramo === "rondas");
    ["sx-desfazer-nova", "sx-desfazer-corte", "sx-desfazer-un"].forEach(function (id) { if ($(id)) $(id).hidden = !(prod || ron); });
    if ($("sx-desfazer-escolher")) $("sx-desfazer-escolher").hidden = !ron;
    if ($("sx-desfazer-ronda")) $("sx-desfazer-ronda").hidden = !ron;
    if ($("sx-desfazer-turno")) $("sx-desfazer-turno").hidden = !tur;
  }
  function desfazer() {
    var u = ultimoDesfazivel();
    if (!u) { atualizarDesfazer(); return; }
    var up = {};
    if (u.ramo === "turnos") {
      up["producaoSetores/turnos/" + u.dia + "/" + u.id] = null;
      delete st.turnos[u.id];
    } else if (u.ramo === "rondas") {
      up["producaoSetores/rondas/" + u.dia + "/" + u.id] = null;
      delete st.rondas[u.id];
    } else {
      up["producaoSetores/eventos/" + u.dia + "/" + u.id] = null;
      if (u.mexeuAtual) { var a = u.atualAntes && u.atualAntes.setor ? u.atualAntes : { setor: setorAtual() }; up["setores/" + st.uid + "/atual"] = a; st.atual = copia(a); }
      delete st.evs[u.id];
      $("sx-nova").hidden = true;
    }
    st.ultimo = null;
    db().update(up).then(function () { status("Último toque desfeito.", "ok"); }).catch(function () { status("Não deu para desfazer (passou do tempo).", "off"); });
    pintar(); atualizarDesfazer();
  }
  ["sx-desfazer-nova", "sx-desfazer-corte", "sx-desfazer-un", "sx-desfazer-escolher", "sx-desfazer-ronda"].forEach(function (id) { if ($(id)) $(id).addEventListener("click", desfazer); });

  /* ---------- turno: só o botão que faz sentido; lançamentos NÃO são bloqueados (aviso, para não travar a produção) ---------- */
  function estadoTurno() { return S.resumoTurno(st.turnos, st.uid, agora()); }
  function pintarTurno() {
    var bar = $("sx-turno"); if (!bar) return;
    if (!st.perfil || !st.uid) { bar.hidden = true; return; }
    var t = estadoTurno(), est = $("sx-turno-estado");
    $("sx-iniciar-turno").hidden = t.estado === "em-turno";
    $("sx-encerrar-turno").hidden = t.estado !== "em-turno";
    if (t.estado === "em-turno") est.textContent = "Em turno desde " + S.horaSP(t.desde) + (t.ms ? " · " + S.fmtHoras(t.ms) : "");
    else if (t.estado === "encerrado") est.textContent = "Turno encerrado às " + S.horaSP(t.encerradoEm) + (t.ms ? " · " + S.fmtHoras(t.ms) + " no dia" : "");
    else est.innerHTML = 'Você ainda não iniciou o turno.<span class="aviso">Os lançamentos continuam liberados.</span>';
    atualizarDesfazer();
  }
  function gravarTurno(tipo) {
    var sid = setorAtual() || (setoresDe(st.perfil)[0] || "");
    if (!sid) { status("Escolha o setor antes de iniciar o turno.", "off"); return; }
    if (tipo === "inicio" && estadoTurno().estado === "em-turno") return;
    if (tipo === "fim" && estadoTurno().estado !== "em-turno") return;
    if (!trava($("sx-" + (tipo === "inicio" ? "iniciar" : "encerrar") + "-turno"))) return;
    var ts = agora(), dia = hoje(), ref = db("producaoSetores/turnos/" + dia).push();
    var ev = { uid: st.uid, nome: String(st.perfil.nome || "").slice(0, 60), setor: sid, tipo: tipo, ts: ts };
    if (tipo === "fim") ev.inicio = estadoTurno().desde;
    st.ultimo = { id: ref.key, ts: ts, dia: dia, pendente: true, ramo: "turnos" };
    st.turnos[ref.key] = ev;
    var up = {}; up["producaoSetores/turnos/" + dia + "/" + ref.key] = ev;
    db().update(up).then(function () {
      if (st.ultimo && st.ultimo.id === ref.key) st.ultimo.pendente = false;
      if (st.online) status(tipo === "inicio" ? ("Turno iniciado às " + S.horaSP(ts)) : ("Turno encerrado às " + S.horaSP(ts)), "ok");
    }).catch(function () { status("Não foi aceito. Confira e tente de novo.", "off"); });
    if (!st.online) status("Sem internet: guardado no celular, sobe quando o sinal voltar.", "off");
    pintarTurno(); atualizarDesfazer();
  }
  function avisoPlanilhaAberta() {
    var pl = st.atual && st.atual.planilha, d = def();
    if (!pl || !pl.id || !d || d.tipo !== "corte") return "";
    var pr = S.progressoPlanilha(pl);
    return "Há uma planilha em andamento: " + (pl.obra || "") + (pl.finais ? ", finais " + pl.finais : "") + (pr ? ", pág " + pr.atual + " de " + pr.total : "") + ". Ela não será fechada.";
  }
  function abrirEncerrar() {
    if (estadoTurno().estado !== "em-turno") return;
    var d = def(), t = estadoTurno();
    var r = S.resumoCartao({ evs: st.evs, turnos: st.turnos, setor: setorAtual(), tipo: d && d.tipo, uids: [st.uid], agora: agora() });
    var txt = "Em turno desde " + S.horaSP(t.desde) + " · " + S.fmtHoras(t.ms) + " até agora.\n" + r.texto;
    var aviso = avisoPlanilhaAberta();
    var dlg = $("sx-turno-dlg"), res = $("sx-turno-resumo"), av = $("sx-turno-aviso");
    res.textContent = txt;
    av.textContent = aviso; av.hidden = !aviso;
    if (dlg && dlg.showModal) { try { dlg.showModal(); } catch (e) { dlg.show(); } }
    else if (confirm(txt + (aviso ? "\n\n" + aviso : "") + "\n\nEncerrar o turno?")) gravarTurno("fim");
  }
  function fecharEncerrar() { var dlg = $("sx-turno-dlg"); if (dlg && dlg.open) dlg.close(); }
  $("sx-iniciar-turno").addEventListener("click", function () { gravarTurno("inicio"); });
  $("sx-encerrar-turno").addEventListener("click", abrirEncerrar);
  $("sx-turno-ok").addEventListener("click", function () { fecharEncerrar(); gravarTurno("fim"); });
  $("sx-turno-cancelar").addEventListener("click", fecharEncerrar);
  $("sx-desfazer-turno").addEventListener("click", desfazer);

  mostrar("sx-carregando");
  carregarSdk().then(function () {
    firebase.auth().onAuthStateChanged(aoUsuario);
  }).catch(function () { mostrar("sx-login"); $("sx-erro").textContent = "Sem internet para carregar a página. Tente de novo."; });
})();
