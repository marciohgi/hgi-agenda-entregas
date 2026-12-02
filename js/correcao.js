/* Correção dos lançamentos dos líderes. Só papel total (diretoria).
   Lê /producaoLideres/eventos/{dia} e /lideres, /producaoLideres/obras, /producaoLideres/correcoes/{dia}.
   Apaga um evento (com confirmação) ou lança +1 hall/apartamento. Grava o registro em /producaoLideres/correcoes. Não toca em /entregas. */
(function () {
  var L = window.HGILiderCalc, calc = window.HGICalc;
  var app = document.getElementById("app");
  var st = { dia: "", evs: {}, lideres: {}, obras: {}, logs: {}, off: [] };

  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function hora(ts) {
    var d = new Date(ts);
    function z(n) { return (n < 10 ? "0" : "") + n; }
    return z(d.getHours()) + ":" + z(d.getMinutes()) + ":" + z(d.getSeconds());
  }
  function hoje() { return (L && L.diaSP) ? L.diaSP(Date.now()) : calc.hojeSP(); }
  function db(p) { return firebase.database().ref(p); }
  function quem() {
    var s = window.HGI && HGI.sessao || {};
    return { uid: s.uid || "", nome: s.nome || s.setor || s.email || "Diretoria" };
  }
  function msg(t, cls) {
    var el = document.getElementById("cr-msg");
    if (el) { el.textContent = t || ""; el.className = "cr-msg" + (cls ? " " + cls : ""); }
  }
  function fechar() { st.off.splice(0).forEach(function (f) { try { f(); } catch (e) {} }); }

  function ouvirDia() {
    fechar();
    if (HGI.exemplo) return;
    var d = st.dia;
    var r1 = db("producaoLideres/eventos/" + d);
    var f1 = r1.on("value", function (s) { st.evs = s.val() || {}; pintar(); }, function () { st.evs = {}; pintar(); });
    st.off.push(function () { r1.off("value", f1); });
    var r2 = db("producaoLideres/correcoes/" + d);
    var f2 = r2.on("value", function (s) { st.logs = s.val() || {}; pintar(); }, function () { st.logs = {}; });
    st.off.push(function () { r2.off("value", f2); });
  }

  function listaLideres() {
    var Lids = Object.keys(st.lideres || {}).map(function (uid) {
      var p = st.lideres[uid] || {};
      return { uid: uid, nome: p.nome || p.equipe || uid, equipe: p.equipe || p.nome || "", ativo: p.ativo !== false };
    }).filter(function (x) { return x.ativo && x.equipe !== "Teste"; }).sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt"); });
    /* no exemplo ou se só houver Teste, mostra todos */
    if (!Lids.length) {
      Lids = Object.keys(st.lideres || {}).map(function (uid) {
        var p = st.lideres[uid] || {};
        return { uid: uid, nome: p.nome || p.equipe || uid, equipe: p.equipe || p.nome || "", ativo: true };
      }).sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt"); });
    }
    return Lids;
  }
  function listaObras() {
    return Object.keys(st.obras || {}).map(function (id) {
      return { id: id, nome: (st.obras[id] && st.obras[id].nome) || id };
    }).sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt"); });
  }

  function registrar(tipo, eventoId, evento, observacao) {
    var q = quem();
    var body = { tipo: tipo, dia: st.dia, porUid: q.uid, porNome: q.nome, em: Date.now() };
    if (eventoId) body.eventoId = String(eventoId).slice(0, 128);
    if (evento) body.evento = evento;
    if (observacao) body.observacao = String(observacao).slice(0, 200);
    if (HGI.exemplo) {
      var id = "ex-" + Date.now();
      st.logs[id] = body;
      return Promise.resolve();
    }
    return db("producaoLideres/correcoes/" + st.dia).push(body);
  }

  function remover(ev) {
    var rot = hora(ev.ts) + " · " + (ev.unidade === "hall" ? "hall" : "apartamento") + " · " + ev.equipe + " · " + ev.obra;
    if (!confirm("Apagar este lançamento?\n" + rot + "\n\nO velocímetro atualiza na hora. A exclusão fica registrada no nome de quem está logado.")) return;
    var evCopy = { uid: ev.uid, equipe: ev.equipe, obraId: ev.obraId, obra: ev.obra, ts: ev.ts, qtd: ev.qtd, unidade: ev.unidade };
    var p = HGI.exemplo ? Promise.resolve() : registrar("exclusao", ev.id, evCopy).then(function () {
      return db("producaoLideres/eventos/" + st.dia + "/" + ev.id).remove();
    });
    if (HGI.exemplo) {
      registrar("exclusao", ev.id, evCopy);
      delete st.evs[ev.id];
      pintar();
      msg("Lançamento apagado (exemplo visual).", "ok");
      return;
    }
    p.then(function () { msg("Lançamento apagado: " + rot, "ok"); }).catch(function () { msg("Não foi possível apagar. Tente de novo.", "erro"); });
  }

  function incluir(uid, equipe, obraId, obra, unidade) {
    if (unidade !== "hall" && unidade !== "apartamento") return;
    var rot = equipe + " · " + obra + " · +1 " + (unidade === "hall" ? "hall" : "apartamento");
    if (!confirm("Lançar correção?\n" + rot + "\n\nEntra no velocímetro na hora e fica registrado no seu nome.")) return;
    var ts = L.tsDoDia(st.dia, Date.now());
    var ev = { uid: uid, equipe: equipe, obraId: obraId, obra: obra, ts: ts, qtd: 1, unidade: unidade, setor: "Produção" };
    if (HGI.exemplo) {
      var id = "exinc-" + Date.now();
      st.evs[id] = ev;
      registrar("inclusao", id, ev, "ajuste manual");
      pintar();
      msg("Correção lançada (exemplo visual): " + rot, "ok");
      return;
    }
    var ref = db("producaoLideres/eventos/" + st.dia).push();
    ref.set(ev).then(function () {
      return registrar("inclusao", ref.key, ev, "ajuste manual");
    }).then(function () { msg("Correção lançada: " + rot, "ok"); }).catch(function () { msg("Não foi possível lançar. Tente de novo.", "erro"); });
  }

  function pintar() {
    if (!app) return;
    var grupos = L.agruparEventos(st.evs);
    var n = Object.keys(st.evs || {}).length;
    var halls = 0, aptos = 0;
    Object.keys(st.evs || {}).forEach(function (k) {
      var e = st.evs[k];
      if (e && e.unidade === "hall") halls++; else if (e) aptos++;
    });
    var h = '<div class="cr-barra">';
    h += '<label>Dia<input type="date" id="cr-dia" value="' + esc(st.dia) + '"></label>';
    h += '<p class="cr-resumo"><b>' + n + "</b> lançamento" + (n === 1 ? "" : "s") + " neste dia · " + halls + " hall" + (halls === 1 ? "" : "s") + " · " + aptos + " apto" + (aptos === 1 ? "" : "s") + "</p>";
    h += '<a class="cr-btn mais" href="relatorio-lideres.html" style="text-decoration:none">Relatório</a>';
    h += '<p class="cr-msg" id="cr-msg"></p></div>';
    h += '<p class="cr-aviso">Toque em <b>Apagar</b> para tirar um lançamento feito por engano. Use <b>+1 hall</b> ou <b>+1 apartamento</b> para um ajuste. Só a diretoria faz isso; o líder não vê esta tela.</p>';

    if (!grupos.length) h += '<p class="cr-vazio">Nenhum lançamento de líder neste dia.</p>';
    grupos.forEach(function (g) {
      h += '<section class="cr-grupo"><h2>' + esc(g.equipe) + "</h2>";
      g.itens.forEach(function (o) {
        var lid = (listaLideres().filter(function (x) { return x.equipe === g.equipe || x.nome === g.equipe; })[0] || {});
        h += '<div class="cr-obra"><h3>' + esc(o.obra) + ' <span>' + o.halls.length + " hall" + (o.halls.length === 1 ? "" : "s") + " · " + o.aptos.length + " apto" + (o.aptos.length === 1 ? "" : "s") + "</span></h3>";
        h += '<ul class="cr-lista">';
        o.halls.concat(o.aptos).sort(function (a, b) { return a.ts - b.ts; }).forEach(function (e) {
          h += '<li data-id="' + esc(e.id) + '"><span class="cr-hora">' + esc(hora(e.ts)) + '</span><span class="cr-un' + (e.unidade === "hall" ? "" : " apto") + '">' + (e.unidade === "hall" ? "hall" : "apartamento") + '</span>';
          h += '<button type="button" class="cr-btn" data-apagar="' + esc(e.id) + '">Apagar</button></li>';
        });
        h += "</ul>";
        if (lid.uid) {
          h += '<div class="cr-acoes">';
          h += '<button type="button" class="cr-btn mais" data-mais="hall" data-uid="' + esc(lid.uid) + '" data-equipe="' + esc(g.equipe) + '" data-obraid="' + esc(o.obraId) + '" data-obra="' + esc(o.obra) + '">+1 hall</button>';
          h += '<button type="button" class="cr-btn mais" data-mais="apartamento" data-uid="' + esc(lid.uid) + '" data-equipe="' + esc(g.equipe) + '" data-obraid="' + esc(o.obraId) + '" data-obra="' + esc(o.obra) + '">+1 apartamento</button>';
          h += "</div>";
        }
        h += "</div>";
      });
      h += "</section>";
    });

    h += '<form class="cr-form" id="cr-form-novo"><h2>Lançar correção em outra obra</h2><div class="linha">';
    h += '<label>Líder<select id="cr-novo-lider" required><option value="">Escolha</option>';
    listaLideres().forEach(function (x) { h += '<option value="' + esc(x.uid) + '" data-equipe="' + esc(x.equipe) + '">' + esc(x.nome) + "</option>"; });
    h += '</select></label><label>Obra<select id="cr-novo-obra" required><option value="">Escolha</option>';
    listaObras().forEach(function (o) { h += '<option value="' + esc(o.id) + '">' + esc(o.nome) + "</option>"; });
    h += '</select></label><label>Unidade<select id="cr-novo-un"><option value="hall">Hall</option><option value="apartamento">Apartamento</option></select></label>';
    h += '<button type="submit" class="cr-btn mais">Lançar +1</button></div></form>';

    var logs = Object.keys(st.logs || {}).map(function (k) { return Object.assign({ id: k }, st.logs[k]); }).sort(function (a, b) { return (b.em || 0) - (a.em || 0); });
    if (logs.length) {
      h += '<section class="cr-hist"><h2>Registro das correções deste dia</h2><ul>';
      logs.forEach(function (l) {
        var ev = l.evento || {};
        var acao = l.tipo === "exclusao" ? "apagou" : "lançou";
        h += "<li>" + esc(hora(l.em)) + " · " + esc(l.porNome || "") + " " + acao + " " + (ev.unidade === "hall" ? "hall" : ev.unidade === "apartamento" ? "apartamento" : "") +
          (ev.equipe ? " de " + esc(ev.equipe) : "") + (ev.obra ? " em " + esc(ev.obra) : "") +
          (ev.ts ? " (lançamento das " + esc(hora(ev.ts)) + ")" : "") + "</li>";
      });
      h += "</ul></section>";
    }
    app.innerHTML = h;
    var di = document.getElementById("cr-dia");
    if (di) di.addEventListener("change", function () {
      if (/^\d{4}-\d{2}-\d{2}$/.test(di.value)) { st.dia = di.value; ouvirDia(); pintar(); }
    });
    app.querySelectorAll("[data-apagar]").forEach(function (b) {
      b.addEventListener("click", function () {
        var evs = st.evs || {}, id = b.getAttribute("data-apagar"), e = evs[id];
        if (e) remover({ id: id, ts: e.ts, unidade: e.unidade, equipe: e.equipe, obra: e.obra, obraId: e.obraId, uid: e.uid, qtd: e.qtd });
      });
    });
    app.querySelectorAll("[data-mais]").forEach(function (b) {
      b.addEventListener("click", function () {
        incluir(b.getAttribute("data-uid"), b.getAttribute("data-equipe"), b.getAttribute("data-obraid"), b.getAttribute("data-obra"), b.getAttribute("data-mais"));
      });
    });
    var form = document.getElementById("cr-form-novo");
    if (form) form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var sel = document.getElementById("cr-novo-lider");
      var sob = document.getElementById("cr-novo-obra");
      var un = document.getElementById("cr-novo-un").value;
      var opt = sel.options[sel.selectedIndex];
      if (!sel.value || !sob.value) return;
      var onome = (st.obras[sob.value] && st.obras[sob.value].nome) || sob.value;
      incluir(sel.value, opt.getAttribute("data-equipe") || opt.text, sob.value, onome, un);
    });
  }

  function dadosExemplo() {
    st.dia = "2026-12-02";
    st.lideres = {
      "u-abiner": { nome: "Abiner", equipe: "Abiner", ativo: true },
      "u-teste": { nome: "Teste", equipe: "Teste", ativo: true }
    };
    st.obras = { "smart-36-torre-a-b-til3pr": { nome: "SMART 36 TORRE A B" }, "aorb-bossa-home-i4ojae": { nome: "AORB" } };
    st.evs = {
      a: { uid: "u-abiner", equipe: "Abiner", obraId: "smart-36-torre-a-b-til3pr", obra: "SMART 36 TORRE A B", ts: Date.parse("2026-12-02T14:13:42-03:00"), qtd: 1, unidade: "apartamento" },
      b: { uid: "u-abiner", equipe: "Abiner", obraId: "smart-36-torre-a-b-til3pr", obra: "SMART 36 TORRE A B", ts: Date.parse("2026-12-02T14:13:44-03:00"), qtd: 1, unidade: "apartamento" },
      c: { uid: "u-abiner", equipe: "Abiner", obraId: "smart-36-torre-a-b-til3pr", obra: "SMART 36 TORRE A B", ts: Date.parse("2026-12-02T14:13:44-03:00") + 200, qtd: 1, unidade: "apartamento" },
      d: { uid: "u-teste", equipe: "Teste", obraId: "aorb-bossa-home-i4ojae", obra: "AORB", ts: Date.parse("2026-12-02T11:36:00-03:00"), qtd: 1, unidade: "hall" }
    };
    st.logs = {};
  }

  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") { HGI.mostrarBloqueio("correcao"); return; }
    document.body.classList.add("hgi-ok");
    HGI.montarChrome("correcao");
    st.dia = hoje();
    if (HGI.exemplo) { dadosExemplo(); pintar(); return; }
    var nL = db("lideres").on("value", function (v) { st.lideres = v.val() || {}; pintar(); }, function () {});
    var nO = db("producaoLideres/obras").on("value", function (v) { st.obras = v.val() || {}; pintar(); }, function () {});
    (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { db("lideres").off("value", nL); db("producaoLideres/obras").off("value", nO); fechar(); });
    ouvirDia();
    pintar();
  });
})();
