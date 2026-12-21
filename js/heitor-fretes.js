/* Aba Fretes no botão Heitor (pedido do Márcio, 07/12/2026).
   Lançamento de cada frete contratado, extrato tipo bancário, edição e exclusão com registro.
   Banco: /fretes/lancamentos/{id} e /fretes/auditoria/{id}. Só papel total. /entregas e romaneios só leitura. */
(function () {
  var F = window.HGIFretes, calc = window.HGICalc;
  if (!F) return;
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var EXEMPLO = !!(window.HGI && HGI.exemplo);
  var app = document.getElementById("app-fretes");
  var nav = document.getElementById("hz-modabas");
  var appDash = document.getElementById("app");
  if (!app) return;

  var lancs = {};
  var ents = {};
  var fila = {};
  var roms = {};
  var meuNome = "";
  var montado = false;
  var limite = 200;
  var filtro = { busca: "", obra: "", transportadora: "", de: "", ate: "" };
  var aba = lerAba();
  var folha = null;
  var relFolha = null;
  var mesDash = "";
  var toastEl = null, toastT = 0;

  function abaValida(id) { return ["acompanhamento", "fretes", "copo-anual", "copos-mensais", "prateleira"].indexOf(id) >= 0; }
  function lerAba() {
    var q = /(?:\?|&)aba=([a-z0-9-]+)(?:&|$)/.exec(location.search);
    if (q && abaValida(q[1])) return q[1];
    var h = (location.hash || "").replace("#", "");
    if (abaValida(h)) return h;
    try { var s = sessionStorage.getItem("hgi-heitor-aba"); if (abaValida(s)) return s; } catch (e) {}
    return "acompanhamento";
  }
  function gravarAba(id) {
    aba = abaValida(id) ? id : "acompanhamento";
    try { sessionStorage.setItem("hgi-heitor-aba", aba); } catch (e) {}
    var hash = "#" + aba;
    if (location.hash !== hash) {
      try { history.replaceState(null, "", location.pathname + location.search + hash); } catch (e) { location.hash = hash; }
    }
  }
  function mostrarAba(id) {
    if (!abaValida(id)) id = "acompanhamento";
    gravarAba(id);
    document.body.classList.toggle("hz-aba-fretes", id === "fretes");
    if (nav) {
      nav.querySelectorAll("[data-hz-aba]").forEach(function (b) {
        var bid = b.getAttribute("data-hz-aba");
        var ativo = bid === id;
        b.setAttribute("aria-selected", ativo ? "true" : "false");
        var alvo = b.getAttribute("aria-controls");
        if (alvo) {
          var painel = document.getElementById(alvo);
          if (painel) painel.hidden = !ativo;
        }
      });
    } else {
      if (appDash) appDash.hidden = id !== "acompanhamento";
      app.hidden = id !== "fretes";
    }
    if (id === "fretes") pintar();
    try { document.dispatchEvent(new CustomEvent("hgi-heitor-aba", { detail: id })); } catch (e) {}
  }

  function quem() {
    var s = HGI.sessao || {};
    return { uid: EXEMPLO ? "exemplo" : s.uid, nome: meuNome || s.nome || s.email || "Usuário" };
  }
  var MESES_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  function mesHoje() { return ((calc && calc.hojeSP) ? calc.hojeSP() : F.diaSP(Date.now())).slice(0, 7); }
  function nomeMes(ym) { return MESES_PT[+ym.slice(5, 7) - 1] + "/" + ym.slice(0, 4); }
  function somarMes(ym, n) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + "-" + (m < 9 ? "0" : "") + (m + 1);
  }
  function linDoMes(ym) {
    var p = F.periodoMes(ym);
    return F.filtrar(F.lista(lancs), { de: p.de, ate: p.ate });
  }
  function alvoBarra() {
    var m = /(?:\?|&)ftbarra=(\d+(?:[.,]\d+)?)(?:&|$)/.exec(location.search);
    return m ? F.moeda(m[1]) : null;
  }
  function agora() { return EXEMPLO ? Date.now() : firebase.database.ServerValue.TIMESTAMP; }
  function novaChave(path) {
    if (EXEMPLO) return "ex" + Date.now() + Math.floor(Math.random() * 1e6);
    return firebase.database().ref(path).push().key;
  }
  function avisarDash() {
    try { document.dispatchEvent(new CustomEvent("hgi-fretes-mudou", { detail: lancs })); } catch (e) {}
  }
  function gravar(obj) {
    if (EXEMPLO) {
      Object.keys(obj).forEach(function (k) {
        var p = k.split("/"), cur = { fretes: { lancamentos: lancs, auditoria: (gravar._aud || (gravar._aud = {})) } };
        if (p[0] === "fretes" && p[1] === "lancamentos") {
          if (obj[k] === null) delete lancs[p[2]];
          else lancs[p[2]] = obj[k];
        }
      });
      avisarDash();
      pintar();
      return Promise.resolve();
    }
    return firebase.database().ref().update(obj);
  }

  /* ---------- combobox ---------- */
  var comboAberto = null, fontes = {};
  function comboHtml(campo, rotulo, ph, extra) {
    extra = extra || {};
    return '<div class="ft-cb' + (extra.cls ? " " + extra.cls : "") + '" data-campo="' + campo + '">' +
      '<label for="ft-cb-' + campo + '">' + esc(rotulo) + (extra.obrig ? ' <i class="obrig">*</i>' : "") + "</label>" +
      '<div class="ft-cb-caixa"><input id="ft-cb-' + campo + '" autocomplete="off" autocapitalize="sentences" spellcheck="false" maxlength="' + (extra.max || 120) + '" placeholder="' + esc(ph || "") + '"' + (extra.mode ? ' inputmode="' + extra.mode + '"' : "") + ">" +
      '<button type="button" class="ft-cb-seta" tabindex="-1" aria-label="Abrir lista">▾</button></div>' +
      '<ul class="ft-cb-lista" role="listbox" hidden></ul></div>';
  }
  function abrirCombo(div, mostrarTudo) {
    if (comboAberto && comboAberto !== div) fecharCombo(comboAberto);
    comboAberto = div;
    var inp = div.querySelector("input");
    if (!inp || inp.disabled) return;
    var f = fontes[div.getAttribute("data-campo")] || { opts: function () { return []; }, novo: true };
    var todos = f.opts();
    var q = mostrarTudo ? "" : F.norm(inp.value);
    var lst = todos.filter(function (o) { return !q || F.norm(o.v + " " + (o.rot || "") + " " + (o.sub || "")).indexOf(q) >= 0; });
    var ul = div.querySelector(".ft-cb-lista");
    var h = "";
    lst.slice(0, 80).forEach(function (o, i) {
      h += '<li role="option" data-i="' + i + '"' + (F.norm(o.v) === F.norm(inp.value) ? ' class="sel"' : "") + "><b>" + esc(o.rot || o.v) + "</b>" + (o.sub ? "<small>" + esc(o.sub) + "</small>" : "") + "</li>";
    });
    if (!lst.length) h += '<li class="vazio">' + (todos.length ? "Nada encontrado com esse texto" : "Ainda não há nada lançado nesta coluna") + "</li>";
    var txt = F.limpar(inp.value);
    var existe = todos.some(function (o) { return F.norm(o.v) === F.norm(txt); });
    if (f.novo !== false) h += '<li class="novo" data-novo="1">' + (txt && !existe ? "+ lançar novo: <b>" + esc(txt) + "</b>" : "+ lançar novo (digite o nome)") + "</li>";
    ul.innerHTML = h;
    ul._lst = lst;
    ul.hidden = false;
    div.classList.add("aberto");
  }
  function fecharCombo(div) {
    if (!div) return;
    var ul = div.querySelector(".ft-cb-lista");
    if (ul) ul.hidden = true;
    div.classList.remove("aberto");
    if (comboAberto === div) comboAberto = null;
  }
  function clicarLi(div, li) {
    var inp = div.querySelector("input");
    if (li.hasAttribute("data-novo")) {
      fecharCombo(div);
      inp.focus();
      if (!F.limpar(inp.value)) inp.placeholder = "Digite o novo nome";
      setTimeout(function () { fecharCombo(div); }, 0);
      return;
    }
    if (li.hasAttribute("data-i")) {
      var o = div.querySelector(".ft-cb-lista")._lst[+li.getAttribute("data-i")];
      if (o) { inp.value = o.v; fecharCombo(div); inp.dispatchEvent(new Event("change", { bubbles: true })); }
    }
  }
  function ligarCombos(raiz) {
    raiz.querySelectorAll(".ft-cb").forEach(function (div) {
      var inp = div.querySelector("input");
      inp.addEventListener("focus", function () { abrirCombo(div, true); });
      inp.addEventListener("input", function () { abrirCombo(div, false); });
      inp.addEventListener("keydown", function (e) {
        var ul = div.querySelector(".ft-cb-lista");
        var lis = Array.prototype.slice.call(ul.querySelectorAll("li[data-i],li.novo"));
        var at = lis.findIndex(function (l) { return l.classList.contains("foco"); });
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          if (ul.hidden) { abrirCombo(div, true); return; }
          if (at >= 0) lis[at].classList.remove("foco");
          at = e.key === "ArrowDown" ? Math.min(lis.length - 1, at + 1) : Math.max(0, at - 1);
          if (lis[at]) { lis[at].classList.add("foco"); lis[at].scrollIntoView({ block: "nearest" }); }
        } else if (e.key === "Enter") {
          if (!ul.hidden && at >= 0) { e.preventDefault(); clicarLi(div, lis[at]); }
          else if (!ul.hidden) { e.preventDefault(); fecharCombo(div); }
        } else if (e.key === "Escape") { if (!ul.hidden) { e.stopPropagation(); fecharCombo(div); } }
        else if (e.key === "Tab") { fecharCombo(div); }
      });
      div.querySelector(".ft-cb-seta").addEventListener("mousedown", function (e) {
        e.preventDefault();
        if (div.classList.contains("aberto")) fecharCombo(div); else { inp.focus(); abrirCombo(div, true); }
      });
      div.querySelector(".ft-cb-lista").addEventListener("mousedown", function (e) {
        e.preventDefault();
        var li = e.target.closest("li");
        if (li) clicarLi(div, li);
      });
    });
  }
  document.addEventListener("mousedown", function (e) {
    if (comboAberto && !comboAberto.contains(e.target)) fecharCombo(comboAberto);
  });
  document.addEventListener("focusin", function (e) {
    if (comboAberto && !comboAberto.contains(e.target)) fecharCombo(comboAberto);
  });

  function opcoesMap(arr) { return arr.map(function (v) { return { v: v }; }); }
  function fontesForm() {
    fontes = {
      obra: { novo: true, opts: function () { return opcoesMap(F.obrasDe(ents, fila, roms, lancs)); } },
      transportadora: { novo: true, opts: function () { return opcoesMap(F.opcoes(lancs, "transportadora")); } },
      placa: { novo: true, opts: function () { return opcoesMap(F.opcoes(lancs, "placa")); } },
      romaneio: { novo: true, opts: function () { return opcoesMap(F.romaneiosDe(roms, lancs)); } },
      nf: { novo: true, opts: function () { return opcoesMap(F.opcoes(lancs, "nf")); } },
      observacao: { novo: true, opts: function () { return opcoesMap(F.opcoes(lancs, "observacao")); } }
    };
  }

  /* ---------- toast / form ---------- */
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "ft-toast";
      toastEl.setAttribute("role", "status");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove("on"); }, 3200);
  }
  function fecharFolha() {
    if (!folha) return;
    folha.remove();
    folha = null;
    if (!relFolha) document.body.classList.remove("ft-travado");
  }
  function abrirForm(id) {
    fecharFolha();
    var edit = id ? (lancs[id] || null) : null;
    if (id && !edit) { toast("Este lançamento não foi encontrado."); return; }
    fontesForm();
    folha = document.createElement("div");
    folha.className = "ft-folha";
    folha.setAttribute("role", "dialog");
    folha.setAttribute("aria-modal", "true");
    var h = '<form class="ft-form" novalidate>';
    h += '<div class="ft-form-cab"><h2>' + (edit ? "Editar frete <span>o original fica no registro de quem alterou</span>" : "Lançar frete <span>valor de cada frete contratado</span>") + '</h2><button type="button" class="ft-x" data-fechar aria-label="Fechar">×</button></div>';
    h += '<div class="ft-form-corpo">';
    h += '<label class="meio"><span>Data do frete <i class="obrig">*</i></span><input id="ft-data" type="date" required></label>';
    h += '<label class="meio"><span>Valor do frete (R$) <i class="obrig">*</i></span><input id="ft-valor" inputmode="decimal" autocomplete="off" placeholder="0,00"></label>';
    h += comboHtml("obra", "Obra / destino", "Obra da Agenda ou um destino novo", { obrig: true });
    h += comboHtml("transportadora", "Transportadora / motorista", "Quem fez o frete", { obrig: true });
    h += comboHtml("placa", "Placa", "Opcional", { cls: "meio", max: 12 });
    h += comboHtml("romaneio", "Romaneio vinculado", "Opcional · número do romaneio", { cls: "meio", max: 20 });
    h += comboHtml("nf", "NF vinculada", "Opcional · número da nota", { cls: "meio", max: 20 });
    h += comboHtml("observacao", "Observação", "Opcional", { max: 300 });
    h += '<p class="ft-resp">Lançado por: <b>' + esc(edit ? (edit.lancadoPorNome || "—") : quem().nome) + "</b>" +
      (edit && edit.em ? " em " + esc(F.dataHoraSP(edit.em)) : " · data e hora gravadas na hora de salvar (horário de Brasília)") +
      (edit && edit.atualizadoEm ? "<br>Última alteração: <b>" + esc(edit.atualizadoPorNome || "—") + "</b> em " + esc(F.dataHoraSP(edit.atualizadoEm)) : "") +
      "</p>";
    h += "</div>";
    h += '<div class="ft-form-pe"><p class="ft-erro" id="ft-erro" role="alert"></p><button type="button" class="btn sec" data-fechar>Cancelar</button><button type="submit" class="btn ok">' + (edit ? "Salvar alteração" : "Salvar frete") + "</button></div>";
    h += "</form>";
    folha.innerHTML = h;
    document.body.appendChild(folha);
    document.body.classList.add("ft-travado");
    var form = folha.querySelector("form");
    var val = function (c) { var i = folha.querySelector('.ft-cb[data-campo="' + c + '"] input'); return i ? F.limpar(i.value) : ""; };
    var setv = function (c, v) { var i = folha.querySelector('.ft-cb[data-campo="' + c + '"] input'); if (i) i.value = v || ""; };
    var hoje = (calc && calc.hojeSP) ? calc.hojeSP() : F.diaSP(Date.now());
    form.querySelector("#ft-data").value = edit ? (edit.data || hoje) : hoje;
    if (edit) {
      setv("obra", edit.obra);
      setv("transportadora", edit.transportadora);
      setv("placa", edit.placa);
      setv("romaneio", edit.romaneio);
      setv("nf", edit.nf);
      setv("observacao", edit.observacao);
      form.querySelector("#ft-valor").value = edit.valor != null ? String(edit.valor).replace(".", ",") : "";
    }
    ligarCombos(folha);
    folha.addEventListener("click", function (e) { if (e.target === folha || e.target.closest("[data-fechar]")) { e.preventDefault(); fecharFolha(); } });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var err = folha.querySelector("#ft-erro");
      err.textContent = "";
      var data = form.querySelector("#ft-data").value;
      var obra = val("obra");
      var trans = val("transportadora");
      var placa = F.limparPlaca(val("placa"));
      var romaneio = val("romaneio");
      var nf = val("nf");
      var obs = val("observacao");
      var valor = F.moeda(form.querySelector("#ft-valor").value);
      if (!F.dataOk(data)) { err.textContent = "Informe a data do frete."; return; }
      if (!obra) { err.textContent = "Informe a obra ou o destino."; return; }
      if (obra.length > 120) { err.textContent = "A obra pode ter no máximo 120 caracteres."; return; }
      if (!trans) { err.textContent = "Informe a transportadora ou o motorista."; return; }
      if (trans.length > 120) { err.textContent = "A transportadora pode ter no máximo 120 caracteres."; return; }
      if (placa.length > 12) { err.textContent = "A placa pode ter no máximo 12 caracteres."; return; }
      if (romaneio.length > 20) { err.textContent = "O romaneio pode ter no máximo 20 caracteres."; return; }
      if (nf.length > 20) { err.textContent = "A NF pode ter no máximo 20 caracteres."; return; }
      if (obs.length > 300) { err.textContent = "A observação pode ter no máximo 300 caracteres."; return; }
      if (valor == null || valor <= 0) { err.textContent = "Informe o valor do frete, maior que zero."; return; }
      if (valor > 100000000) { err.textContent = "O valor do frete está acima do limite."; return; }
      var q = quem();
      var rec = {
        data: data,
        obra: obra,
        transportadora: trans,
        placa: placa,
        romaneio: romaneio,
        nf: nf,
        valor: valor,
        observacao: obs,
        em: edit ? (edit.em || agora()) : agora(),
        lancadoPorUid: edit ? (edit.lancadoPorUid || q.uid) : q.uid,
        lancadoPorNome: edit ? (edit.lancadoPorNome || q.nome) : q.nome
      };
      if (edit) {
        rec.atualizadoEm = agora();
        rec.atualizadoPorUid = q.uid;
        rec.atualizadoPorNome = q.nome;
        if (edit.excluido) rec.excluido = false;
      }
      var kid = edit ? id : novaChave("fretes/lancamentos");
      var aid = novaChave("fretes/auditoria");
      var o = {};
      o["fretes/lancamentos/" + kid] = rec;
      o["fretes/auditoria/" + aid] = {
        tipo: edit ? "editar" : "criar",
        lancamentoId: kid,
        em: agora(),
        porUid: q.uid,
        porNome: q.nome,
        antes: edit ? JSON.stringify(F.snapshot(edit)) : "",
        depois: JSON.stringify(F.snapshot(rec))
      };
      var btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      gravar(o).then(function () {
        fecharFolha();
        toast(edit ? "Frete alterado · " + F.fmtMoeda(valor) : "Frete lançado · " + F.fmtMoeda(valor) + " · " + obra);
      }).catch(function (er) {
        btn.disabled = false;
        var c = er && (er.code || er.message) || "";
        err.textContent = String(c).indexOf("PERMISSION_DENIED") >= 0 ? "Sem permissão para gravar este frete." : "Não foi possível gravar. Confira a conexão.";
      });
    });
    setTimeout(function () { var i = form.querySelector("#ft-valor"); if (i) i.focus(); }, 50);
  }
  function confirmarExcluir(id) {
    var l = lancs[id];
    if (!l) return;
    fecharFolha();
    folha = document.createElement("div");
    folha.className = "ft-folha";
    folha.setAttribute("role", "dialog");
    folha.setAttribute("aria-modal", "true");
    var h = '<form class="ft-form ft-confirm">';
    h += '<div class="ft-form-cab"><h2>Excluir frete <span>o registro de quem excluiu fica gravado</span></h2><button type="button" class="ft-x" data-fechar aria-label="Fechar">×</button></div>';
    h += '<div class="ft-form-corpo"><p>Excluir o frete de <b>' + esc(F.fmtMoeda(l.valor)) + "</b> para <b>" + esc(l.obra) + "</b> em <b>" + esc(F.formatDataBR(l.data)) + "</b>" + (l.transportadora ? " (" + esc(l.transportadora) + ")" : "") + '?</p><p class="ft-resp">Isso tira o lançamento do extrato. A exclusão fica registrada com o seu nome e o horário.</p></div>';
    h += '<div class="ft-form-pe"><p class="ft-erro" id="ft-erro" role="alert"></p><button type="button" class="btn sec" data-fechar>Cancelar</button><button type="submit" class="btn perigo">Excluir lançamento</button></div></form>';
    folha.innerHTML = h;
    document.body.appendChild(folha);
    document.body.classList.add("ft-travado");
    folha.addEventListener("click", function (e) { if (e.target === folha || e.target.closest("[data-fechar]")) { e.preventDefault(); fecharFolha(); } });
    folha.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var err = folha.querySelector("#ft-erro");
      var q = quem();
      var rec = Object.assign({}, l);
      delete rec.id;
      rec.excluido = true;
      rec.excluidoEm = agora();
      rec.excluidoPorUid = q.uid;
      rec.excluidoPorNome = q.nome;
      rec.atualizadoEm = agora();
      rec.atualizadoPorUid = q.uid;
      rec.atualizadoPorNome = q.nome;
      var aid = novaChave("fretes/auditoria");
      var o = {};
      o["fretes/lancamentos/" + id] = rec;
      o["fretes/auditoria/" + aid] = {
        tipo: "excluir",
        lancamentoId: id,
        em: agora(),
        porUid: q.uid,
        porNome: q.nome,
        antes: JSON.stringify(F.snapshot(l)),
        depois: JSON.stringify(F.snapshot(rec))
      };
      var btn = folha.querySelector('[type="submit"]');
      btn.disabled = true;
      gravar(o).then(function () {
        fecharFolha();
        toast("Frete excluído · " + F.fmtMoeda(l.valor) + " · " + (l.obra || ""));
      }).catch(function (er) {
        btn.disabled = false;
        var c = er && (er.code || er.message) || "";
        err.textContent = String(c).indexOf("PERMISSION_DENIED") >= 0 ? "Sem permissão para excluir este frete." : "Não foi possível excluir. Confira a conexão.";
      });
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && folha) { e.preventDefault(); fecharFolha(); }
    else if (e.key === "Escape" && relFolha) { e.preventDefault(); fecharRelatorio(); }
  });

  /* ---------- página ---------- */
  function preencherSelect(id, vals) {
    var el = document.getElementById(id);
    if (!el) return;
    var atual = el.value;
    var h = '<option value="">Todos</option>';
    vals.forEach(function (v) { h += '<option value="' + esc(v) + '"' + (v === atual ? " selected" : "") + ">" + esc(v) + "</option>"; });
    el.innerHTML = h;
    if (atual && vals.indexOf(atual) < 0) { el.value = ""; filtro[id.replace("ft-f-", "")] = ""; }
    else el.value = atual;
  }
  function montar() {
    montado = true;
    if (!mesDash) mesDash = mesHoje();
    var h = "";
    if (EXEMPLO) h += '<p class="ft-aviso">Exemplo visual: os lançamentos ficam só nesta tela e nada é gravado no banco.</p>';
    h += '<div class="ft-dash">';
    h += '<div class="ft-dash-cab"><div class="ft-dash-tit"><h2>Fretes</h2><p id="ft-dash-sub">Valor de cada frete contratado</p></div>';
    h += '<div class="ft-mes"><button type="button" data-ft-mes="-1" aria-label="Mês anterior">◀</button><div class="mes-nome" id="ft-mes-nome"></div><button type="button" data-ft-mes="1" aria-label="Próximo mês">▶</button><button type="button" data-ft-mes="0" id="ft-mes-hoje">Mês atual</button></div></div>';
    h += '<section class="ft-acoes">';
    h += '<button type="button" class="ft-btn" data-ft="novo"><span>+</span><span>Lançar frete<small>obra, valor, transportadora e NF</small></span></button>';
    h += '<button type="button" class="ft-btn rel" data-ft="relatorio"><span>☰</span><span>Relatório<small>extrato, filtros, totais e CSV</small></span></button>';
    h += "</section>";
    h += '<section id="ft-gauge"></section>';
    h += '<section class="ft-kpis" id="ft-kpis"></section>';
    h += '<section class="ft-graficos"><div class="ft-graf"><h3>Evolução diária do mês</h3><div id="ft-evo"></div></div>';
    h += '<div class="ft-graf-col"><div class="ft-graf"><h3>Por obra</h3><div id="ft-por-obra"></div></div>';
    h += '<div class="ft-graf" style="margin-top:12px"><h3>Por transportadora</h3><div id="ft-por-trans"></div></div></div></section>';
    h += '<section class="ft-ultimos" id="ft-ultimos"></section>';
    h += "</div>";
    app.innerHTML = h;
    app.addEventListener("click", function (e) {
      if (e.target.closest("[data-ft='novo']")) { abrirForm(null); return; }
      if (e.target.closest("[data-ft='relatorio']") || e.target.closest("[data-ft='abrir-rel']")) { abrirRelatorio(); return; }
      var ed = e.target.closest("[data-ft-editar]");
      if (ed) { abrirForm(ed.getAttribute("data-ft-editar")); return; }
      var ex = e.target.closest("[data-ft-excluir]");
      if (ex) { confirmarExcluir(ex.getAttribute("data-ft-excluir")); return; }
      var mb = e.target.closest("[data-ft-mes]");
      if (mb) {
        var n = +mb.getAttribute("data-ft-mes");
        mesDash = n === 0 ? mesHoje() : somarMes(mesDash, n);
        pintar();
      }
    });
  }
  function svgEvolucao(dias) {
    if (!dias || !dias.length) return '<p class="vazio">Sem lançamentos neste mês.</p>';
    var hojeIso = (calc && calc.hojeSP) ? calc.hojeSP() : F.diaSP(Date.now());
    if (mesDash === hojeIso.slice(0, 7)) {
      var dh = +hojeIso.slice(8, 10);
      dias = dias.filter(function (d) { return d.dia <= dh; });
    }
    var w = 520, h = 180, pl = 40, pr = 8, pt = 12, pb = 22;
    var max = 0;
    dias.forEach(function (d) { if (d.acum > max) max = d.acum; if (d.valor > max) max = d.valor; });
    if (max < 1) max = F.LIMITES.FAIXA;
    max *= 1.08;
    var n = dias.length;
    var x = function (i) { return pl + (n <= 1 ? 0 : i * (w - pl - pr) / (n - 1)); };
    var y = function (v) { return pt + (h - pt - pb) * (1 - v / max); };
    var bw = Math.max(1.5, (w - pl - pr) / n * 0.55);
    var bars = "", pts = [], i, d, xi;
    for (i = 0; i < n; i++) {
      d = dias[i];
      xi = x(i);
      if (d.valor > 0) {
        bars += '<rect x="' + (xi - bw / 2).toFixed(1) + '" y="' + y(d.valor).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0, y(0) - y(d.valor)).toFixed(1) + '" rx="1" fill="#E87731" opacity=".55"/>';
      }
      pts.push(xi.toFixed(1) + "," + y(d.acum).toFixed(1));
    }
    var line = pts.join(" ");
    var area = pts[0].split(",")[0] + "," + y(0).toFixed(1) + " " + line + " " + pts[pts.length - 1].split(",")[0] + "," + y(0).toFixed(1);
    var grid = "", g;
    for (g = 0; g <= max; g += F.LIMITES.FAIXA) {
      grid += '<line x1="' + pl + '" x2="' + (w - pr) + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '" stroke="#2c2c30" stroke-width="1"/>';
      grid += '<text x="' + (pl - 4) + '" y="' + (y(g) + 3).toFixed(1) + '" text-anchor="end" fill="#888" font-size="9">' + esc(F.fmtMil(g)) + "</text>";
    }
    var labs = [1, 7, 15, 22, n], seen = {}, xlbl = "";
    labs.forEach(function (dia) {
      if (dia < 1 || dia > n || seen[dia]) return;
      seen[dia] = 1;
      xlbl += '<text x="' + x(dia - 1).toFixed(1) + '" y="' + (h - 6) + '" text-anchor="middle" fill="#888" font-size="9">' + dia + "</text>";
    });
    return '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Evolução diária do mês">' + grid + bars +
      '<polygon points="' + area + '" fill="#E87731" opacity=".18"/>' +
      '<polyline points="' + line + '" fill="none" stroke="#ff9a52" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' +
      xlbl + "</svg>";
  }
  function htmlHbars(arr, maxN) {
    if (!arr.length) return '<p class="vazio">Nenhum lançamento neste mês.</p>';
    var top = arr.slice(0, maxN || 6);
    var max = top[0] && top[0].valor ? top[0].valor : 1;
    var h = '<div class="ft-hbars">';
    top.forEach(function (g) {
      var p = Math.max(2, Math.round((g.valor / max) * 100));
      h += '<div class="ft-hbar"><span class="nm" title="' + esc(g.nome) + '">' + esc(g.nome) + '</span><span class="tr"><i style="width:' + p + '%"></i></span><span class="vl">' + esc(F.fmtMoeda(g.valor)) + "</span></div>";
    });
    if (arr.length > top.length) h += '<p class="vazio">' + (arr.length - top.length) + " outra(s) no relatório</p>";
    return h + "</div>";
  }
  function htmlUltimos(todas) {
    var rev = todas.slice().reverse().slice(0, 5);
    var h = '<h3>Últimos lançamentos <button type="button" data-ft="abrir-rel">Ver relatório</button></h3>';
    if (!rev.length) return h + '<p class="vazio">Nenhum frete neste mês. Use <b>Lançar frete</b> para registrar o primeiro.</p>';
    h += '<table><thead><tr><th>Data</th><th>Obra</th><th>Transportadora</th><th class="n">Valor</th><th></th></tr></thead><tbody>';
    rev.forEach(function (l) {
      h += "<tr><td>" + esc(F.formatDataBR(l.data)) + "</td><td><b>" + esc(l.obra) + "</b></td><td>" + esc(l.transportadora) + '</td><td class="n">' + esc(F.fmtMoeda(l.valor)) + '</td><td class="ft-acoes-lin"><button type="button" class="mini ed" data-ft-editar="' + esc(l.id) + '">Editar</button><button type="button" class="mini ex" data-ft-excluir="' + esc(l.id) + '">Excluir</button></td></tr>';
    });
    return h + "</tbody></table>";
  }
  function pintar() {
    if (app.hidden) {
      if (relFolha) pintarRelatorio();
      return;
    }
    if (!montado) montar();
    if (!mesDash) mesDash = mesHoje();
    var lin = linDoMes(mesDash);
    var k = F.kpisMes(lin);
    var bar = F.barraMes(k.valor);
    var nomeEl = document.getElementById("ft-mes-nome");
    if (nomeEl) nomeEl.textContent = nomeMes(mesDash);
    var hojeBtn = document.getElementById("ft-mes-hoje");
    if (hojeBtn) hojeBtn.hidden = mesDash === mesHoje();
    var sub = document.getElementById("ft-dash-sub");
    if (sub) sub.textContent = "Acumulado de " + nomeMes(mesDash) + " · " + k.n + " frete" + (k.n === 1 ? "" : "s");
    document.getElementById("ft-gauge").innerHTML = F.htmlBarra(bar, { compact: false });
    var maior = k.maiorObra;
    var kpis = "";
    kpis += '<article class="ft-kpi lar"><span>Total do mês</span><b>' + esc(F.fmtMoeda(k.valor)) + "</b><small>" + esc(bar.nomeFaixa) + "</small></article>";
    kpis += '<article class="ft-kpi"><span>Nº de fretes</span><b>' + k.n + "</b><small>no mês selecionado</small></article>";
    kpis += '<article class="ft-kpi"><span>Média por frete</span><b>' + esc(k.n ? F.fmtMoeda(k.media) : "—") + "</b><small>total dividido pelos lançamentos</small></article>";
    kpis += '<article class="ft-kpi"><span>Maior obra</span><b>' + esc(maior ? F.fmtMoeda(maior.valor) : "—") + "</b><small>" + esc(maior ? maior.nome + " · " + maior.n + " frete" + (maior.n === 1 ? "" : "s") : "sem lançamentos") + "</small></article>";
    document.getElementById("ft-kpis").innerHTML = kpis;
    document.getElementById("ft-evo").innerHTML = svgEvolucao(F.evolucaoDiaria(lin, mesDash));
    document.getElementById("ft-por-obra").innerHTML = htmlHbars(k.porObra);
    document.getElementById("ft-por-trans").innerHTML = htmlHbars(k.porTransportadora);
    document.getElementById("ft-ultimos").innerHTML = htmlUltimos(lin);
    if (relFolha) pintarRelatorio();
  }
  function abrirRelatorio() {
    if (relFolha) { pintarRelatorio(); return; }
    relFolha = document.createElement("div");
    relFolha.className = "ft-folha ft-folha-rel";
    relFolha.setAttribute("role", "dialog");
    relFolha.setAttribute("aria-modal", "true");
    var per = F.periodoMes(mesDash || mesHoje());
    if (!filtro.de && !filtro.ate) { filtro.de = per.de; filtro.ate = per.ate; }
    var h = '<div class="ft-form"><div class="ft-form-cab"><h2>Relatório de fretes <span>extrato, filtros e totais</span></h2><button type="button" class="ft-x no-print" data-fechar-rel aria-label="Fechar">×</button></div>';
    h += '<div class="ft-form-corpo">';
    h += '<section class="ft-filtros"><details open><summary>Filtros <span id="ft-nf"></span></summary><div class="ft-fgrid">';
    h += '<label class="ft-busca">Busca livre<input id="ft-f-busca" type="search" placeholder="Obra, transportadora, placa, NF, romaneio…" autocomplete="off"></label>';
    h += '<label>Obra<select id="ft-f-obra"><option value="">Todas</option></select></label>';
    h += '<label>Transportadora<select id="ft-f-transportadora"><option value="">Todas</option></select></label>';
    h += '<label>De<input id="ft-f-de" type="date"></label><label>Até<input id="ft-f-ate" type="date"></label>';
    h += '<div class="ft-fbot"><button type="button" class="btn no-print" id="ft-limpar">Limpar filtros</button><button type="button" class="btn no-print" id="ft-csv">Exportar CSV</button><button type="button" class="btn no-print" id="ft-imprimir">Imprimir</button></div>';
    h += "</div></details></section>";
    h += '<section class="ft-rel-totais" id="ft-rel-totais"></section>';
    h += '<section class="ft-grupos" id="ft-rel-grupos"></section>';
    h += '<section id="ft-conteudo"></section>';
    h += "</div></div>";
    relFolha.innerHTML = h;
    document.body.appendChild(relFolha);
    document.body.classList.add("ft-travado");
    relFolha.addEventListener("click", function (e) {
      if (e.target === relFolha || e.target.closest("[data-fechar-rel]")) { e.preventDefault(); fecharRelatorio(); return; }
      if (e.target.id === "ft-limpar") {
        Object.keys(filtro).forEach(function (k) { filtro[k] = ""; var el = document.getElementById("ft-f-" + k); if (el) el.value = ""; });
        pintarRelatorio(); return;
      }
      if (e.target.id === "ft-csv") baixarCsv();
      if (e.target.id === "ft-imprimir") {
        document.body.classList.add("ft-imprimindo");
        window.print();
        setTimeout(function () { document.body.classList.remove("ft-imprimindo"); }, 400);
        return;
      }
      var ed = e.target.closest("[data-ft-editar]");
      if (ed) { abrirForm(ed.getAttribute("data-ft-editar")); return; }
      var ex = e.target.closest("[data-ft-excluir]");
      if (ex) { confirmarExcluir(ex.getAttribute("data-ft-excluir")); return; }
      if (e.target.id === "ft-mais") { limite += 300; pintarRelatorio(); }
    });
    ["busca", "obra", "transportadora", "de", "ate"].forEach(function (k) {
      var el = document.getElementById("ft-f-" + k);
      if (!el) return;
      if (filtro[k]) el.value = filtro[k];
      el.addEventListener("input", function () { filtro[k] = el.value; pintarRelatorio(); });
      el.addEventListener("change", function () { filtro[k] = el.value; pintarRelatorio(); });
    });
    pintarRelatorio();
  }
  function fecharRelatorio() {
    if (!relFolha) return;
    relFolha.remove();
    relFolha = null;
    if (!folha) document.body.classList.remove("ft-travado");
  }
  function htmlGrupo(titulo, arr) {
    var h = '<div class="ft-grupo"><h3>' + esc(titulo) + "</h3>";
    if (!arr.length) return h + '<p class="vazio">Nenhum lançamento neste recorte.</p></div>';
    h += '<table><thead><tr><th>Nome</th><th class="n">Fretes</th><th class="n">Total</th></tr></thead><tbody>';
    arr.forEach(function (g) {
      h += "<tr><td>" + esc(g.nome) + '</td><td class="n">' + g.n + '</td><td class="n">' + esc(F.fmtMoeda(g.valor)) + "</td></tr>";
    });
    return h + "</tbody></table></div>";
  }
  function diaLongo(iso) {
    if (!F.dataOk(iso)) return iso || "";
    var t = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso + "T12:00:00-03:00"));
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function htmlExtrato(lin, total) {
    if (!lin.length) {
      if (!total) return '<div class="ft-vazio"><b>Nenhum frete lançado.</b><p>Use <b>Lançar frete</b> para registrar o valor de cada frete contratado. A obra pode vir da Agenda ou ser um destino novo.</p></div>';
      return '<div class="ft-vazio"><b>Nada com esses filtros.</b><p>Mude ou limpe os filtros para ver os lançamentos.</p></div>';
    }
    var rev = lin.slice().reverse();
    var h = '<div class="ft-extrato"><table><thead><tr><th>Lançado</th><th>Obra / destino</th><th>Transportadora</th><th>Placa</th><th>Romaneio</th><th>NF</th><th class="n">Valor</th><th>Responsável</th><th class="no-print"></th></tr></thead><tbody>';
    var diaAt = "";
    rev.slice(0, limite).forEach(function (l) {
      if (l.data !== diaAt) {
        diaAt = l.data;
        var doDia = rev.filter(function (x) { return x.data === l.data; });
        var tt = F.totais(doDia);
        h += '<tr class="ft-dia"><td colspan="9"><b>' + esc(diaLongo(l.data)) + "</b><span>" + tt.n + " frete" + (tt.n === 1 ? "" : "s") + " · " + esc(F.fmtMoeda(tt.valor)) + "</span></td></tr>";
      }
      h += '<tr class="ft-linha">';
      h += '<td class="hora" data-l="Lançado">' + esc(l.em ? F.horaSP(l.em) : "—") + (l.atualizadoEm ? "<small>alt. " + esc(F.dataHoraSP(l.atualizadoEm)) + "</small>" : "") + "</td>";
      h += '<td class="obra" data-l="Obra"><b>' + esc(l.obra) + "</b>" + (l.observacao ? '<small class="obs">' + esc(l.observacao) + "</small>" : "") + "</td>";
      h += '<td data-l="Transportadora">' + esc(l.transportadora || "—") + "</td>";
      h += '<td data-l="Placa">' + esc(l.placa || "—") + "</td>";
      h += '<td data-l="Romaneio">' + esc(l.romaneio || "—") + "</td>";
      h += '<td data-l="NF">' + esc(l.nf || "—") + "</td>";
      h += '<td class="n valor" data-l="Valor">' + esc(F.fmtMoeda(l.valor)) + "</td>";
      h += '<td data-l="Responsável">' + esc(l.lancadoPorNome || "—") + "</td>";
      h += '<td class="acoes ft-acoes-lin no-print"><button type="button" class="mini ed" data-ft-editar="' + esc(l.id) + '">Editar</button><button type="button" class="mini ex" data-ft-excluir="' + esc(l.id) + '">Excluir</button></td>';
      h += "</tr>";
    });
    h += "</tbody></table></div>";
    if (rev.length > limite) h += '<p class="ft-mais no-print"><button type="button" class="btn" id="ft-mais">Mostrar mais (' + (rev.length - limite) + " restantes)</button></p>";
    return h;
  }
  function pintarRelatorio() {
    if (!relFolha) return;
    var todas = F.lista(lancs);
    var lin = F.filtrar(todas, filtro);
    var t = F.totais(lin);
    var tGeral = F.totais(todas);
    var nfAtivos = Object.keys(filtro).filter(function (k) { return filtro[k]; }).length;
    var recorte = nfAtivos ? " no filtro" : "";
    preencherSelect("ft-f-obra", F.opcoes(lancs, "obra"));
    preencherSelect("ft-f-transportadora", F.opcoes(lancs, "transportadora"));
    ["busca", "obra", "transportadora", "de", "ate"].forEach(function (k) {
      var el = document.getElementById("ft-f-" + k);
      if (el && document.activeElement !== el) el.value = filtro[k] || "";
    });
    var nf = document.getElementById("ft-nf");
    if (nf) nf.textContent = nfAtivos ? "(" + nfAtivos + " ativo" + (nfAtivos > 1 ? "s" : "") + ")" : "";
    var c = "";
    c += '<div class="ft-cartao lar"><span>Total em fretes' + recorte + "</span><b>" + esc(F.fmtMoeda(t.valor)) + "</b></div>";
    c += '<div class="ft-cartao"><span>Quantidade' + recorte + "</span><b>" + t.n + "</b></div>";
    c += '<div class="ft-cartao"><span>Média' + recorte + "</span><b>" + esc(t.n ? F.fmtMoeda(F.arred2(t.valor / t.n)) : "—") + "</b></div>";
    c += '<div class="ft-cartao"><span>Geral (sem filtro)</span><b>' + esc(F.fmtMoeda(tGeral.valor)) + "</b></div>";
    document.getElementById("ft-rel-totais").innerHTML = c;
    document.getElementById("ft-rel-grupos").innerHTML = htmlGrupo("Total por obra", t.porObra) + htmlGrupo("Total por transportadora", t.porTransportadora);
    document.getElementById("ft-conteudo").innerHTML = htmlExtrato(lin, todas.length);
  }

  function baixarCsv() {
    var lin = F.filtrar(F.lista(lancs), filtro).slice().reverse();
    var blob = new Blob([F.csvExtrato(lin)], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "fretes-" + F.diaSP(Date.now()) + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function escutar(path, cb, onErro) {
    if (EXEMPLO && window.HGIDados && HGIDados.escutar && path !== "fretes/lancamentos") {
      return HGIDados.escutar(path, cb, onErro);
    }
    if (EXEMPLO) { cb(path === "fretes/lancamentos" ? lancs : {}); return function () {}; }
    var ref = firebase.database().ref(path);
    var fn = ref.on("value", function (s) { cb(s.val()); }, function () { if (onErro) onErro(); });
    return function () { ref.off("value", fn); };
  }

  if (nav) {
    nav.addEventListener("click", function (e) {
      var b = e.target.closest("[data-hz-aba]");
      if (!b) return;
      mostrarAba(b.getAttribute("data-hz-aba"));
    });
  }
  window.addEventListener("hashchange", function () {
    var h = (location.hash || "").replace("#", "");
    if (abaValida(h)) mostrarAba(h);
  });

  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") return;
    meuNome = s.nome || s.email || "";
    if (nav) nav.hidden = false;
    if (EXEMPLO) {
      lancs = F.semearDemo((calc && calc.hojeSP) ? calc.hojeSP() : "2026-12-07", alvoBarra());
      avisarDash();
    }
    var chegou = { e: false, f: false, r: false, l: EXEMPLO };
    var ok = function () { if (chegou.e && chegou.f && chegou.r && chegou.l) { if (aba === "fretes") pintar(); } };
    if (window.HGIDados && HGIDados.escutar) {
      HGIDados.escutar("entregas", function (v) { ents = v || {}; chegou.e = true; ok(); if (montado && !app.hidden) pintar(); }, function () { ents = {}; chegou.e = true; ok(); });
      HGIDados.escutar("filaRomaneio", function (v) { fila = v || {}; chegou.f = true; ok(); if (montado && !app.hidden) pintar(); }, function () { fila = {}; chegou.f = true; ok(); });
      HGIDados.escutar("romaneios", function (v) { roms = v || {}; chegou.r = true; ok(); if (montado && !app.hidden) pintar(); }, function () { roms = {}; chegou.r = true; ok(); });
    } else {
      chegou.e = chegou.f = chegou.r = true;
    }
    if (!EXEMPLO) {
      escutar("fretes/lancamentos", function (v) { lancs = v || {}; chegou.l = true; avisarDash(); ok(); if (montado && !app.hidden) pintar(); }, function () { lancs = {}; chegou.l = true; avisarDash(); ok(); });
    }
    mostrarAba(aba);
  });
})();
