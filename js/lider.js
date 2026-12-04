/* Página do líder de produção (lider.html). Independente do resto do sistema: não usa sessao.js nem a barra de módulos.
   Lê:   /usuarios/{uid}/papel (precisa ser "lider"), /lideres/{uid} (nome, equipe, equipeChecklist, setor, obra atual),
         /producaoLideres/obras (lista da semana publicada pelo painel da diretoria),
         /producaoLideres/eventos/{hoje} filtrado pelo próprio uid.
   Grava: /lideres/{uid}/obra (obra atual), /producaoLideres/eventos/{hoje}/{pushId} e /producaoSetores/turnos/{hoje}/{pushId} (só início/fim de turno). O resto do fechamento permanece igual. Nunca grava em /entregas. */
(function () {
  var cfg = window.HGI_FIREBASE || {}, L = window.HGILiderCalc, S = window.HGISetorCalc;
  var VERSAO = "20261203-1310";
  var JANELA_DESFAZER = 30000;
  var st = { uid: "", perfil: null, obras: {}, obra: null, evs: {}, turnos: {}, offset: 0, online: true, trocando: false, ultimoLocal: null };
  var fechar = [];
  function $(id) { return document.getElementById(id); }
  function mostrar(id) {
    ["ld-login", "ld-carregando", "ld-escolher", "ld-principal", "ld-sem-acesso"].forEach(function (t) { $(t).hidden = t !== id; });
    $("ld-sair").hidden = id === "ld-login" || id === "ld-carregando";
    if ($("ld-turno")) $("ld-turno").hidden = !st.perfil || id === "ld-login" || id === "ld-carregando" || id === "ld-sem-acesso";
    if (st.perfil && id !== "ld-login" && id !== "ld-carregando" && id !== "ld-sem-acesso") pintarTurno();
  }
  function status(t, cls) { var el = $("ld-status"); el.textContent = t || ""; el.className = "ld-status" + (cls ? " " + cls : ""); }
  function agora() { return Date.now() + (st.offset || 0); }
  function hoje() { return L.diaSP(agora()); }
  function norm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "").replace(/[^a-z0-9]/g, ""); }
  function dataBR(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : ""; }
  function hora(ts) { var d = new Date(ts); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }

  /* versão nova publicada: recarrega uma vez */
  try {
    fetch("versao.json?cb=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.versao || j.versao === VERSAO) return;
      var k = "hgi-lider-recarregou-" + j.versao;
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, "1"); location.reload();
    }).catch(function () {});
  } catch (e) {}

  function carregarSdk() {
    return new Promise(function (resolve, reject) {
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
  function db(p) { return firebase.database().ref(p); }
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
  $("ld-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var u = norm($("ld-usuario").value), s = $("ld-senha").value;
    $("ld-erro").textContent = "";
    if (!u || !s) { $("ld-erro").textContent = "Informe usuário e senha."; return; }
    $("ld-entrar").disabled = true;
    carregarSdk().then(function () {
      return firebase.auth().signInWithEmailAndPassword(u + "@setor.grupohgi.com.br", s);
    }).catch(function (e) { $("ld-erro").textContent = msgAuth(e); }).then(function () { $("ld-entrar").disabled = false; });
  });
  $("ld-sair").addEventListener("click", function () {
    fecharTudo();
    firebase.auth().signOut().then(function () { location.reload(); });
  });

  /* ---------- sessão ---------- */
  function aoUsuario(user) {
    fecharTudo();
    st.uid = ""; st.perfil = null; st.obra = null; st.evs = {}; st.turnos = {};
    if (!user) { $("ld-quem").innerHTML = ""; mostrar("ld-login"); status(""); return; }
    mostrar("ld-carregando");
    st.uid = user.uid;
    db("usuarios/" + user.uid + "/papel").once("value").then(function (s) {
      if (s.val() === "setor") { location.replace("setor.html"); return; }
      if (s.val() === "almoxarife") { location.replace("almoxarifado.html"); return; }
      if (s.val() !== "lider") {
        $("ld-sem-acesso-txt").textContent = "Este usuário não é de líder de produção. A diretoria usa o painel normal.";
        mostrar("ld-sem-acesso"); return;
      }
      ligar(user.uid);
    }).catch(function () {
      $("ld-sem-acesso-txt").textContent = "Não foi possível ler o seu acesso. Peça ao Márcio para liberar este usuário.";
      mostrar("ld-sem-acesso");
    });
  }
  function ligar(uid) {
    ouvir(db(".info/serverTimeOffset"), "value", function (s) { st.offset = +s.val() || 0; });
    ouvir(db(".info/connected"), "value", function (s) {
      st.online = !!s.val();
      if (!st.online) status("Sem internet: os toques ficam guardados e sobem quando o sinal voltar.", "off");
      else status("Conectado · aparece no velocímetro na hora", "ok");
    });
    ouvir(db("lideres/" + uid), "value", function (s) {
      var p = s.val();
      if (!p || p.ativo !== true) {
        $("ld-sem-acesso-txt").textContent = "Seu acesso de líder ainda não foi ativado. Fale com o Márcio.";
        mostrar("ld-sem-acesso"); return;
      }
      st.perfil = p;
      st.obra = p.obra && p.obra.obraId ? p.obra : null;
      $("ld-quem").innerHTML = "";
      $("ld-quem").appendChild(document.createTextNode(p.nome || p.equipe || ""));
      var sm = document.createElement("small"); sm.textContent = p.setor || "Produção"; $("ld-quem").appendChild(sm);
      pintar();
    }, function () { $("ld-sem-acesso-txt").textContent = "Sem permissão para ler o seu cadastro de líder."; mostrar("ld-sem-acesso"); });
    ouvir(db("producaoLideres/obras"), "value", function (s) { st.obras = s.val() || {}; if (!$("ld-escolher").hidden) pintarObras(); else if (!$("ld-principal").hidden) pintar(); }, function () { st.obras = {}; });
    ouvirDia();
    setInterval(function () { if (st.dia !== hoje()) ouvirDia(); atualizarDesfazer(); }, 5000);
  }
  var offDia = null;
  function ouvirDia() {
    if (offDia) offDia();
    st.dia = hoje(); st.evs = {}; st.turnos = {};
    var ref = db("producaoLideres/eventos/" + st.dia).orderByChild("uid").equalTo(st.uid);
    var fn = ref.on("value", function (s) { st.evs = s.val() || {}; pintarContagem(); }, function () {});
    var refT = db("producaoSetores/turnos/" + st.dia).orderByChild("uid").equalTo(st.uid);
    var fnT = refT.on("value", function (s) { st.turnos = s.val() || {}; pintarTurno(); }, function () { st.turnos = {}; pintarTurno(); });
    offDia = function () { ref.off("value", fn); refT.off("value", fnT); };
    fechar.push(function () { if (offDia) offDia(); offDia = null; });
  }

  /* ---------- telas ---------- */
  function pintar() {
    if (!st.perfil) return;
    pintarTurno();
    if (!st.obra || st.trocando) { pintarObras(); mostrar("ld-escolher"); return; }
    $("ld-obra-nome").textContent = st.obra.nome;
    var o = st.obras[st.obra.obraId], info = [];
    if (o && o.qtd) info.push(o.qtd + " aptos planejados");
    if (o && o.dataPrevista) info.push((o.atrasada ? "atrasada desde " : "entrega ") + dataBR(o.dataPrevista));
    info.push("desde " + dataBR(L.diaSP(st.obra.desde)) + " " + hora(st.obra.desde));
    $("ld-obra-info").textContent = info.join(" · ");
    mostrar("ld-principal");
    pintarContagem();
  }
  function pintarObras() {
    var box = $("ld-obras"); box.innerHTML = "";
    var ids = Object.keys(st.obras || {}).sort(function (a, b) {
      var x = st.obras[a], y = st.obras[b];
      return (x.dataPrevista || "9").localeCompare(y.dataPrevista || "9") || String(x.nome).localeCompare(String(y.nome), "pt");
    });
    if (!ids.length) { var p = document.createElement("p"); p.className = "vazio"; p.textContent = "A lista da semana ainda não chegou. Use “Obra não está na lista”."; box.appendChild(p); }
    ids.forEach(function (id) {
      var o = st.obras[id], b = document.createElement("button");
      b.type = "button";
      if (st.obra && st.obra.obraId === id) b.className = "atual";
      b.appendChild(document.createTextNode(o.nome));
      var sm = document.createElement("small");
      sm.textContent = [o.qtd ? o.qtd + " aptos" : "", o.dataPrevista ? (o.atrasada ? "atrasada desde " : "entrega ") + dataBR(o.dataPrevista) : "sem data"].filter(Boolean).join(" · ");
      b.appendChild(sm);
      b.onclick = function () { escolher(id, o.nome); };
      box.appendChild(b);
    });
    $("ld-cancelar-troca").hidden = !st.obra;
  }
  function escolher(id, nome) {
    var v = { obraId: String(id).slice(0, 120), nome: String(nome).slice(0, 120), desde: agora() };
    st.trocando = false;
    st.obra = v; pintar();
    db("lideres/" + st.uid + "/obra").set(v).catch(function () { status("Não foi possível salvar a obra. Tente de novo.", "off"); });
  }
  $("ld-form-outra").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var n = $("ld-outra-nome").value.trim();
    if (!n) return;
    escolher("digitada-" + norm(n).slice(0, 60), n);
    $("ld-outra-nome").value = "";
  });
  $("ld-obra").addEventListener("click", function () { st.trocando = true; pintar(); });
  $("ld-cancelar-troca").addEventListener("click", function () { st.trocando = false; pintar(); });
  $("ld-finalizar").addEventListener("click", function () {
    if (!st.obra) return;
    if (!confirm("Finalizar a obra " + st.obra.nome + "?\nDepois você escolhe a próxima.")) return;
    db("lideres/" + st.uid + "/obra").remove();
    st.obra = null; st.ultimoLocal = null; pintar();
  });

  function pintarContagem() {
    if (!st.obra) return;
    var r = L.resumoDia(st.evs, st.obra.obraId);
    var txt = L.fmtHojeObra(r);
    /* destaca os números */
    txt = txt.replace(/(\d+)/g, "<b>$1</b>");
    if (r.total !== r.naObra) txt += " · " + r.total + " no dia";
    if (r.ultimo) txt += " · último " + hora(r.ultimo.ts);
    $("ld-hoje").innerHTML = txt;
    atualizarDesfazer();
  }
  function ultimoDesfazivel() {
    var u = st.ultimoLocal;
    if (u && u.ramo === "turnos") {
      if (!st.turnos[u.id] && !u.pendente) return null;
      return agora() - u.ts <= JANELA_DESFAZER && agora() - u.ts >= -5000 ? u : null;
    }
    var r = L.resumoDia(st.evs, st.obra && st.obra.obraId);
    u = st.ultimoLocal && st.evs[st.ultimoLocal.id] ? st.ultimoLocal : null;
    if (!u && st.ultimoLocal && st.ultimoLocal.pendente) u = st.ultimoLocal;
    if (!u) u = r.ultimo;
    return L.podeDesfazer(u, agora(), JANELA_DESFAZER) ? u : null;
  }
  function atualizarDesfazer() {
    var u = ultimoDesfazivel();
    if ($("ld-desfazer")) $("ld-desfazer").hidden = !(u && u.ramo !== "turnos");
    if ($("ld-desfazer-turno")) $("ld-desfazer-turno").hidden = !(u && u.ramo === "turnos");
  }

  var travado = false;
  function lancar(unidade, botao) {
    if (travado || !st.obra || !st.perfil) return;
    if (unidade !== "hall" && unidade !== "apartamento") return;
    travado = true; setTimeout(function () { travado = false; }, 700);
    if (botao) { botao.classList.add("toque"); setTimeout(function () { botao.classList.remove("toque"); }, 150); }
    try { if (navigator.vibrate) navigator.vibrate(40); } catch (e) {}
    var dia = hoje(), ts = agora();
    var ref = db("producaoLideres/eventos/" + dia).push();
    var ev = { uid: st.uid, equipe: String(st.perfil.equipe || st.perfil.nome).slice(0, 40), setor: String(st.perfil.setor || "Produção").slice(0, 40),
      obraId: st.obra.obraId, obra: st.obra.nome, ts: ts, qtd: 1, unidade: unidade };
    st.ultimoLocal = { id: ref.key, ts: ts, dia: dia, pendente: true };
    ref.set(ev).then(function () {
      if (st.ultimoLocal && st.ultimoLocal.id === ref.key) st.ultimoLocal.pendente = false;
      if (st.online) status("Registrado " + hora(ts) + " · " + L.rotuloUnidade(unidade, 1) + " · já está no velocímetro", "ok");
    }).catch(function () { status("Não foi aceito. Confira a obra e tente de novo.", "off"); });
    if (!st.online) status("Sem internet: guardado no celular, sobe quando o sinal voltar.", "off");
    atualizarDesfazer();
  }
  ["ld-mais-hall", "ld-mais-apto"].forEach(function (id) {
    var b = $(id);
    if (b) b.addEventListener("click", function () { lancar(b.getAttribute("data-unidade"), b); });
  });
  $("ld-desfazer").addEventListener("click", desfazerLider);
  function desfazerLider() {
    var u = ultimoDesfazivel();
    if (!u) { atualizarDesfazer(); return; }
    var dia = u.dia || st.dia;
    var p = u.ramo === "turnos" ? ("producaoSetores/turnos/" + dia + "/" + u.id) : ("producaoLideres/eventos/" + dia + "/" + u.id);
    if (u.ramo === "turnos") delete st.turnos[u.id];
    db(p).remove().then(function () {
      status("Último toque desfeito.", "ok");
    }).catch(function () { status("Não deu para desfazer (passou do tempo).", "off"); });
    st.ultimoLocal = null;
    atualizarDesfazer();
    pintarTurno();
  }

  function estadoTurno() { return S.resumoTurno(st.turnos, st.uid, agora()); }
  function pintarTurno() {
    var bar = $("ld-turno"); if (!bar || !S) return;
    if (!st.perfil || !st.uid) { bar.hidden = true; return; }
    var t = estadoTurno(), est = $("ld-turno-estado");
    $("ld-iniciar-turno").hidden = t.estado === "em-turno";
    $("ld-encerrar-turno").hidden = t.estado !== "em-turno";
    if (t.estado === "em-turno") est.textContent = "Em turno desde " + S.horaSP(t.desde) + (t.ms ? " · " + S.fmtHoras(t.ms) : "");
    else if (t.estado === "encerrado") est.textContent = "Turno encerrado às " + S.horaSP(t.encerradoEm) + (t.ms ? " · " + S.fmtHoras(t.ms) + " no dia" : "");
    else est.innerHTML = 'Você ainda não iniciou o turno.<span class="aviso">Os lançamentos continuam liberados.</span>';
    atualizarDesfazer();
  }
  function gravarTurno(tipo) {
    if (tipo === "inicio" && estadoTurno().estado === "em-turno") return;
    if (tipo === "fim" && estadoTurno().estado !== "em-turno") return;
    var ts = agora(), dia = hoje(), ref = db("producaoSetores/turnos/" + dia).push();
    var ev = { uid: st.uid, nome: String(st.perfil.nome || st.perfil.equipe || "").slice(0, 60), setor: "fechamento", tipo: tipo, ts: ts };
    if (tipo === "fim") ev.inicio = estadoTurno().desde;
    st.ultimoLocal = { id: ref.key, ts: ts, dia: dia, pendente: true, ramo: "turnos" };
    st.turnos[ref.key] = ev;
    ref.set(ev).then(function () {
      if (st.ultimoLocal && st.ultimoLocal.id === ref.key) st.ultimoLocal.pendente = false;
      if (st.online) status(tipo === "inicio" ? ("Turno iniciado às " + S.horaSP(ts)) : ("Turno encerrado às " + S.horaSP(ts)), "ok");
    }).catch(function () { status("Não foi aceito. Confira e tente de novo.", "off"); });
    if (!st.online) status("Sem internet: guardado no celular, sobe quando o sinal voltar.", "off");
    pintarTurno(); atualizarDesfazer();
  }
  function abrirEncerrar() {
    if (estadoTurno().estado !== "em-turno") return;
    var t = estadoTurno();
    var r = S.resumoCartao({ evs: st.evs, turnos: st.turnos, setor: "fechamento", tipo: "lider", uids: [st.uid], agora: agora() });
    var txt = "Em turno desde " + S.horaSP(t.desde) + " · " + S.fmtHoras(t.ms) + " até agora.\n" + r.texto;
    var dlg = $("ld-turno-dlg"), res = $("ld-turno-resumo"), av = $("ld-turno-aviso");
    res.textContent = txt;
    if (av) av.hidden = true;
    if (dlg && dlg.showModal) { try { dlg.showModal(); } catch (e) { dlg.show(); } }
    else if (confirm(txt + "\n\nEncerrar o turno?")) gravarTurno("fim");
  }
  function fecharEncerrar() { var dlg = $("ld-turno-dlg"); if (dlg && dlg.open) dlg.close(); }
  $("ld-iniciar-turno").addEventListener("click", function () { gravarTurno("inicio"); });
  $("ld-encerrar-turno").addEventListener("click", abrirEncerrar);
  $("ld-turno-ok").addEventListener("click", function () { fecharEncerrar(); gravarTurno("fim"); });
  $("ld-turno-cancelar").addEventListener("click", fecharEncerrar);
  $("ld-desfazer-turno").addEventListener("click", desfazerLider);

  mostrar("ld-carregando");
  carregarSdk().then(function () {
    firebase.auth().onAuthStateChanged(aoUsuario);
  }).catch(function () { mostrar("ld-login"); $("ld-erro").textContent = "Sem internet para carregar a página. Tente de novo."; });
})();
