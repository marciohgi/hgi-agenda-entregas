/* Checklist de Produção · tela. Usada pela aba do painel (checklist.html) e pelo arquivo avulso
   (checklist-producao.html, gerado por test/gerar-checklist-standalone.js). Só lê a agenda, nunca grava nela.
   Registros: localStorage deste aparelho, zeram a cada novo dia. Regras de tempo em js/checklist-calc.js. */
(function (raiz) {
  var C = raiz.HGIChecklistCalc;
  var EQUIPES = ["Fabi", "Jonas", "Adler", "Abimael"];
  var REGIOES_PADRAO = ["Região 1", "Região 2", "Região 3", "Região 4", "Outra"];
  var MANUAL = "__manual__";

  function esc(t) { return String(t === null || t === undefined ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  function lerJSON(k, pad) { try { var v = JSON.parse(localStorage.getItem(k)); return v === null || v === undefined ? pad : v; } catch (e) { return pad; } }
  function gravarJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function montar(app, opts) {
    opts = opts || {};
    var CH = opts.chave || "hgi-checklist-dia-v2";
    var CH_REG = "hgi-checklist-regioes";
    var CH_OBRAS = "hgi-checklist-obras-digitadas";
    var obrasAgenda = [], infoAgenda = "", agendaPronta = false;
    var regioes = lerJSON(CH_REG, null);
    if (!Array.isArray(regioes) || !regioes.length) regioes = REGIOES_PADRAO.slice();
    var obrasSalvas = lerJSON(CH_OBRAS, []);
    if (!Array.isArray(obrasSalvas)) obrasSalvas = [];
    var CH_PLAN = "hgi-checklist-planejado";
    var planLocal = lerJSON(CH_PLAN, {});
    if (!planLocal || typeof planLocal !== "object" || Array.isArray(planLocal)) planLocal = {};
    var dados = novoDia();
    var salvo = lerJSON(CH, null);
    if (salvo && salvo.dia === C.diaLocal(Date.now()) && Array.isArray(salvo.eventos)) { dados = salvo; if (!dados.incluir) dados.incluir = {}; }
    var sel = { obra: dados.sel && dados.sel.obra || "", equipe: dados.sel && dados.sel.equipe || "" };

    function novoDia() { return { dia: C.diaLocal(Date.now()), eventos: [], fechadoEm: null, sel: {}, incluir: {} }; }
    function salvar() { dados.sel = { obra: sel.obra, equipe: sel.equipe }; gravarJSON(CH, dados); }
    function idNovo() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

    app.classList.add("ck");
    app.innerHTML =
      '<section class="ck-topo"><div><h2>Checklist de <span>Produção</span></h2><p id="ck-data"></p></div>' +
      '<div class="ck-contador"><div class="num" id="ck-total">0</div><div class="lbl">aptos concluídos hoje</div></div>' +
      '<button type="button" class="ck-btn ck-fechar" id="ck-fechar-dia">Fechar o dia</button></section>' +
      '<div id="ck-faixa-fechado" class="ck-faixa" hidden></div>' +
      '<div class="ck-abas" role="tablist"><button type="button" role="tab" class="ck-aba ativa" id="ck-aba-check" data-aba="check">Checklist</button>' +
      '<button type="button" role="tab" class="ck-aba" id="ck-aba-media" data-aba="media">Média do dia <span id="ck-aba-pct"></span></button></div>' +
      '<div id="ck-pg-check">' +
      '<section class="ck-card"><h3>1. Obra</h3><div class="ck-linha"><select id="ck-obra" aria-label="Obra"></select></div>' +
      '<div class="ck-linha" id="ck-manual-linha" hidden><input type="text" id="ck-obra-manual" placeholder="Digite o nome da obra" autocomplete="off" maxlength="120"></div>' +
      '<p class="ck-nota" id="ck-obra-nota"></p>' +
      '<div class="ck-prog" id="ck-prog" hidden><div class="ck-prog-cab"><b id="ck-prog-nome"></b><span id="ck-prog-txt"></span></div>' +
      '<div class="ck-barra"><i id="ck-prog-barra"></i></div>' +
      '<div class="ck-linha ck-plan"><label for="ck-plan">Aptos planejados</label><input type="number" id="ck-plan" min="1" max="9999" inputmode="numeric" placeholder="digite o planejado">' +
      '<span class="ck-nota" id="ck-plan-fonte"></span></div></div></section>' +
      '<section class="ck-card"><h3>2. Equipe</h3><div class="ck-equipes" id="ck-equipes">' +
      EQUIPES.map(function (n) { return '<button type="button" data-equipe="' + n + '">' + n + "</button>"; }).join("") + "</div></section>" +
      '<section class="ck-card"><h3>3. Produção</h3>' +
      '<div class="ck-linha"><select id="ck-regiao" aria-label="Região (opcional)"></select>' +
      '<input type="text" id="ck-nova-regiao" placeholder="Nova região (opcional)" autocomplete="off" maxlength="40">' +
      '<button type="button" class="ck-btn ck-add" id="ck-add-regiao">+ Região</button></div>' +
      '<div class="ck-linha"><button type="button" class="ck-btn ck-iniciar" id="ck-iniciar">▶ Iniciar produção</button>' +
      '<button type="button" class="ck-btn ck-concluir" id="ck-concluir">✔ Concluído (+1 apto / +1 pavimento)</button>' +
      '<button type="button" class="ck-btn ck-limpar" id="ck-limpar">Nova obra / limpar</button></div>' +
      '<div class="ck-aviso" id="ck-aviso" role="status"></div><p class="ck-nota" id="ck-situacao"></p></section>' +
      '<section class="ck-card"><h3>Em andamento agora</h3><div id="ck-andamento" class="ck-chips"></div></section>' +
      '<section class="ck-card"><h3>Resumo do dia por obra</h3><div id="ck-resumo"></div>' +
      '<p class="ck-nota">Tempo do apto = intervalo desde o <b>Iniciar produção</b> (1º apto) ou desde o <b>Concluído</b> anterior da mesma obra e equipe. ' +
      'Apto sem início marcado conta no total, mas fica sem tempo e fora da média. Depois de uma pausa, marque Iniciar produção de novo.</p></section>' +
      '<section class="ck-card"><h3>Registros do dia</h3><div class="ck-rolagem"><table class="ck-tab"><thead><tr><th>Empresa / obra</th><th class="c-reg">Região</th><th>Equipe</th><th>Tempo do apto</th><th>Horário</th><th>Status</th><th></th></tr></thead>' +
      '<tbody id="ck-corpo"></tbody></table></div></section></div>' +
      '<div id="ck-pg-media" hidden><section class="ck-card"><h3>Média do dia</h3><div id="ck-media"></div></section></div>' +
      '<div class="ck-ov" id="ck-ov" hidden role="dialog" aria-modal="true" aria-labelledby="ck-ov-tit"><div class="ck-modal"><div class="ck-modal-cab"><h3 id="ck-ov-tit">Resumo final do dia</h3>' +
      '<button type="button" class="ck-x-fechar" id="ck-ov-x" aria-label="Fechar">×</button></div><div class="ck-modal-corpo" id="ck-ov-corpo"></div>' +
      '<div class="ck-modal-pe"><button type="button" class="ck-btn ck-iniciar" id="ck-csv">⬇ Baixar CSV</button>' +
      '<button type="button" class="ck-btn ck-limpar" id="ck-imprimir">Imprimir</button>' +
      '<button type="button" class="ck-btn ck-limpar" id="ck-ov-fechar">Voltar ao checklist</button></div></div></div>';

    function $(id) { return document.getElementById(id); }
    var elObra = $("ck-obra"), elManual = $("ck-obra-manual"), elReg = $("ck-regiao"), elAviso = $("ck-aviso");

    /* ---- obra ---- */
    function opcoesObra() {
      var h = '<option value="">Selecione a obra</option>';
      var grupos = {}, ordem = [];
      obrasAgenda.forEach(function (o) { if (!grupos[o.grupo]) { grupos[o.grupo] = []; ordem.push(o.grupo); } grupos[o.grupo].push(o); });
      ordem.forEach(function (g) {
        h += '<optgroup label="' + esc(g) + '">' + grupos[g].map(function (o) { return '<option value="a:' + esc(o.id) + '">' + esc(o.rotulo) + "</option>"; }).join("") + "</optgroup>";
      });
      var nomesAgenda = {}; obrasAgenda.forEach(function (o) { nomesAgenda[norm(o.nome)] = 1; });
      var extra = obrasSalvas.filter(function (n) { return !nomesAgenda[norm(n)]; });
      if (extra.length) h += '<optgroup label="Digitadas neste aparelho">' + extra.map(function (n) { return '<option value="m:' + esc(norm(n)) + '" data-nome="' + esc(n) + '">' + esc(n) + "</option>"; }).join("") + "</optgroup>";
      h += '<option value="' + MANUAL + '">✎ Outra obra (digitar)</option>';
      return h;
    }
    function desenharObras() {
      elObra.innerHTML = opcoesObra();
      if (sel.obra && Array.prototype.some.call(elObra.options, function (o) { return o.value === sel.obra; })) elObra.value = sel.obra;
      else { if (sel.obra !== MANUAL && (agendaPronta || sel.obra.indexOf("a:") !== 0)) sel.obra = ""; elObra.value = sel.obra === MANUAL ? MANUAL : ""; }
      $("ck-manual-linha").hidden = sel.obra !== MANUAL;
      $("ck-obra-nota").textContent = opts.origem === "agenda"
        ? (agendaPronta ? infoAgenda : "Carregando a agenda de entregas…")
        : "Lista deste aparelho: escolha “Outra obra (digitar)” para incluir uma obra nova.";
    }
    function obraAtual() {
      if (!sel.obra) return null;
      if (sel.obra === MANUAL) {
        var n = elManual.value.replace(/\s+/g, " ").trim();
        return n ? { key: "m:" + norm(n), nome: n, novo: true } : null;
      }
      var op = elObra.options[elObra.selectedIndex];
      if (!op || op.value !== sel.obra) return null;
      if (sel.obra.indexOf("a:") === 0) {
        var o = obrasAgenda.filter(function (x) { return "a:" + x.id === sel.obra; })[0];
        return { key: sel.obra, nome: o ? o.nome : op.textContent };
      }
      return { key: sel.obra, nome: op.getAttribute("data-nome") || op.textContent };
    }
    elObra.addEventListener("change", function () { sel.obra = elObra.value; $("ck-manual-linha").hidden = sel.obra !== MANUAL; if (sel.obra === MANUAL) elManual.focus(); aviso(""); salvar(); situacao(); desenharProgresso(); });
    elManual.addEventListener("input", function () { situacao(); desenharProgresso(); });

    /* ---- planejado e progresso ---- */
    function agendaItem(key) { return obrasAgenda.filter(function (x) { return "a:" + x.id === key; })[0] || null; }
    function planOf(key) {
      var n = planLocal[key];
      if (n > 0) return { n: n, fonte: "digitado neste aparelho" };
      var a = agendaItem(key);
      if (a && a.qtd > 0) return { n: a.qtd, fonte: "quantidade da agenda" };
      return { n: 0, fonte: "" };
    }
    function feitosDe(key) { return dados.eventos.filter(function (e) { return e.tipo === "concluido" && e.obraKey === key; }).length; }
    function barra(p) { return '<div class="ck-barra"><i style="width:' + Math.min(100, p || 0) + '%"' + (p >= 100 ? ' class="cheia"' : "") + "></i></div>"; }
    function fmtPct(p) { return p === null ? "—" : String(p).replace(".", ",") + "%"; }
    function desenharProgresso() {
      var o = obraAtual(), box = $("ck-prog");
      if (!o) { box.hidden = true; return; }
      box.hidden = false;
      var pl = planOf(o.key), f = feitosDe(o.key), p = C.pct(f, pl.n);
      $("ck-prog-nome").textContent = o.nome;
      $("ck-prog-txt").textContent = pl.n ? f + " de " + pl.n + " aptos · " + fmtPct(p) : f + " aptos concluídos · sem planejado";
      var b = $("ck-prog-barra"); b.style.width = Math.min(100, p || 0) + "%"; b.classList.toggle("cheia", p >= 100);
      var inp = $("ck-plan");
      if (document.activeElement !== inp) inp.value = planLocal[o.key] > 0 ? planLocal[o.key] : (pl.n || "");
      $("ck-plan-fonte").textContent = pl.n ? "Fonte: " + pl.fonte + ". Pode corrigir aqui." : "A agenda não tem a quantidade desta obra: digite o planejado.";
    }
    $("ck-plan").addEventListener("input", function () {
      var o = obraAtual(); if (!o) return;
      var n = parseInt(this.value, 10);
      if (n > 0) planLocal[o.key] = Math.min(n, 9999); else delete planLocal[o.key];
      gravarJSON(CH_PLAN, planLocal); desenharResumoEMedia();
      var pl = planOf(o.key), f = feitosDe(o.key), p = C.pct(f, pl.n);
      $("ck-prog-txt").textContent = pl.n ? f + " de " + pl.n + " aptos · " + fmtPct(p) : f + " aptos concluídos · sem planejado";
      var b = $("ck-prog-barra"); b.style.width = Math.min(100, p || 0) + "%"; b.classList.toggle("cheia", p >= 100);
    });
    function desenharResumoEMedia() { desenharMedia(); $("ck-resumo").innerHTML = tabelaResumo(C.calcular(dados.eventos), true); }

    /* ---- média do dia ---- */
    function incluidaPadrao(key) {
      var a = agendaItem(key);
      return !!(a && a.hoje) || dados.eventos.some(function (e) { return e.obraKey === key; });
    }
    function obrasDoDia() {
      var mapa = {}, ordem = [];
      function add(key, nome) { if (!mapa[key]) { mapa[key] = { key: key, nome: nome }; ordem.push(key); } }
      obrasAgenda.forEach(function (a) { add("a:" + a.id, a.nome); });
      dados.eventos.forEach(function (e) { add(e.obraKey, e.obra); });
      return ordem.map(function (k) {
        var o = mapa[k], inc = dados.incluir[k];
        o.incluir = inc === undefined ? incluidaPadrao(k) : !!inc;
        o.plan = planOf(k).n; o.feitos = feitosDe(k);
        return o;
      });
    }
    function desenharMedia() {
      var L = obrasDoDia(), m = C.mediaDia(L);
      $("ck-aba-pct").textContent = m.pct === null ? "" : "· " + fmtPct(m.pct);
      var h = '<div class="ck-media-topo"><div class="ck-media-pct">' + fmtPct(m.pct) + '</div><div class="ck-media-info"><b>' + m.feitos + " de " + m.plan + " aptos planejados no dia</b><span>" +
        m.obras + (m.obras === 1 ? " obra" : " obras") + " na conta" + (m.alem ? " · +" + m.alem + " além do planejado" : "") + "</span></div></div>" + barra(m.pct);
      if (m.semPlano) h += '<p class="ck-nota alerta">' + m.semPlano + (m.semPlano === 1 ? " obra marcada está" : " obras marcadas estão") + " sem planejado e ficou fora da conta. Digite o planejado na aba Checklist, em “Aptos planejados”.</p>";
      h += '<p class="ck-nota">100% = soma do planejado do dia das obras marcadas abaixo. O percentual sobe a cada apto concluído (cada obra conta no máximo o próprio planejado). ' +
        "Marcadas por padrão: obras da agenda com entrega hoje e obras com registro hoje. Marque ou desmarque para ajustar o dia.</p>";
      if (!L.length) return ($("ck-media").innerHTML = h + '<p class="ck-vazio">Nenhuma obra na lista ainda.</p>');
      h += '<div class="ck-rolagem"><table class="ck-tab ck-tab-res"><thead><tr><th>No dia</th><th>Empresa / obra</th><th class="n">Planejado</th><th class="n">Concluídos</th><th>Progresso</th></tr></thead><tbody>';
      L.forEach(function (o) {
        var p = C.pct(o.feitos, o.plan);
        h += '<tr class="' + (o.incluir ? "" : "fora") + '"><td><input type="checkbox" class="ck-inc" data-k="' + esc(o.key) + '"' + (o.incluir ? " checked" : "") + ' aria-label="Incluir ' + esc(o.nome) + ' no dia"></td><td>' + esc(o.nome) +
          '</td><td class="n">' + (o.plan || '<span class="ck-sem">sem planejado</span>') + '</td><td class="n">' + o.feitos + "</td><td>" + (o.plan ? barra(p) + '<small class="ck-pct">' + fmtPct(p) + "</small>" : "—") + "</td></tr>";
      });
      $("ck-media").innerHTML = h + "</tbody></table></div>";
    }
    $("ck-media").addEventListener("change", function (ev) {
      var c = ev.target.closest(".ck-inc"); if (!c) return;
      dados.incluir[c.getAttribute("data-k")] = c.checked; salvar(); desenharMedia();
    });
    function abrirAba(nome) {
      $("ck-pg-check").hidden = nome !== "check"; $("ck-pg-media").hidden = nome !== "media";
      Array.prototype.forEach.call(document.querySelectorAll(".ck-aba"), function (b) { var on = b.getAttribute("data-aba") === nome; b.classList.toggle("ativa", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
      if (nome === "media") desenharMedia();
    }
    document.querySelector(".ck-abas").addEventListener("click", function (ev) { var b = ev.target.closest(".ck-aba"); if (b) abrirAba(b.getAttribute("data-aba")); });

    /* ---- equipe e região ---- */
    function pintarEquipe() {
      Array.prototype.forEach.call(document.querySelectorAll("#ck-equipes button"), function (b) {
        var on = b.getAttribute("data-equipe") === sel.equipe;
        b.classList.toggle("ativa", on); b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    $("ck-equipes").addEventListener("click", function (ev) {
      var b = ev.target.closest("button"); if (!b) return;
      sel.equipe = b.getAttribute("data-equipe"); pintarEquipe(); aviso(""); salvar(); situacao();
    });
    function desenharRegioes(manter) {
      var atual = manter || elReg.value;
      elReg.innerHTML = '<option value="">Região (opcional)</option>' + regioes.map(function (r) { return "<option>" + esc(r) + "</option>"; }).join("");
      if (atual && regioes.indexOf(atual) >= 0) elReg.value = atual;
    }
    $("ck-add-regiao").addEventListener("click", function () {
      var campo = $("ck-nova-regiao"), nome = campo.value.replace(/\s+/g, " ").trim();
      if (!nome) { aviso("Digite o nome da nova região."); campo.focus(); return; }
      if (regioes.indexOf(nome) < 0) { regioes.push(nome); gravarJSON(CH_REG, regioes); }
      campo.value = ""; aviso(""); desenharRegioes(nome);
    });

    /* ---- ações ---- */
    function aviso(t, ok) { elAviso.textContent = t || ""; elAviso.classList.toggle("ok", !!ok); }
    function conferir() {
      var o = obraAtual();
      if (!o) { aviso(sel.obra === MANUAL ? "Digite o nome da obra." : "Escolha a obra antes."); (sel.obra === MANUAL ? elManual : elObra).focus(); return null; }
      if (!sel.equipe) { aviso("Escolha a equipe antes."); return null; }
      return o;
    }
    function lembrarObra(o) {
      if (!o.novo) return;
      var existe = obrasSalvas.some(function (n) { return norm(n) === norm(o.nome); }) || obrasAgenda.some(function (x) { return norm(x.nome) === norm(o.nome); });
      if (!existe) { obrasSalvas.push(o.nome); gravarJSON(CH_OBRAS, obrasSalvas); }
    }
    function ultimoDoPar(key, eq) {
      var l = C.ordenar(dados.eventos).filter(function (e) { return e.obraKey === key && e.equipe === eq; });
      return l.length ? l[l.length - 1] : null;
    }
    function registrar(tipo, o) {
      var agora = Date.now();
      dados.eventos.push({ id: idNovo(), tipo: tipo, obraKey: o.key, obra: o.nome, equipe: sel.equipe, regiao: tipo === "concluido" ? elReg.value : "", ts: agora });
      lembrarObra(o);
      if (o.novo) { sel.obra = o.key; elManual.value = ""; desenharObras(); }
      dados.fechadoEm = null;
      salvar(); desenharTudo();
      return C.horaLocal(agora);
    }
    $("ck-iniciar").addEventListener("click", function () {
      var o = conferir(); if (!o) return;
      var u = ultimoDoPar(o.key, sel.equipe);
      if (u && u.tipo === "inicio" && !window.confirm("Já existe um início às " + C.horaLocal(u.ts) + " sem apto concluído depois. Marcar um novo início agora?")) return;
      var h = registrar("inicio", o);
      aviso("Início marcado às " + h + " · " + o.nome + " · " + sel.equipe + ".", true);
    });
    $("ck-concluir").addEventListener("click", function () {
      var o = conferir(); if (!o) return;
      var u = ultimoDoPar(o.key, sel.equipe);
      var h = registrar("concluido", o);
      aviso(u ? "Apto concluído às " + h + "." : "Apto concluído às " + h + ", mas sem início marcado: entra na contagem, sem tempo.", !!u);
    });
    $("ck-limpar").addEventListener("click", function () {
      sel.obra = ""; sel.equipe = ""; elManual.value = ""; elReg.value = ""; elObra.value = "";
      $("ck-manual-linha").hidden = true; pintarEquipe(); aviso(""); salvar(); situacao(); desenharProgresso(); elObra.focus();
    });
    $("ck-corpo").addEventListener("click", function (ev) {
      var b = ev.target.closest(".ck-x"); if (!b) return;
      var id = b.getAttribute("data-id");
      if (window.confirm("Remover este registro? Os tempos do dia são recalculados.")) {
        dados.eventos = dados.eventos.filter(function (e) { return e.id !== id; });
        salvar(); desenharTudo();
      }
    });

    /* ---- desenho ---- */
    function tabelaResumo(res, comEquipes) {
      if (!res.obras.length) return '<p class="ck-vazio">Nenhum apartamento concluído ainda hoje.</p>';
      var h = '<div class="ck-rolagem"><table class="ck-tab ck-tab-res"><thead><tr><th>Obra</th><th class="n">Aptos</th><th class="n">Com tempo</th><th class="n">Sem tempo</th><th class="n">Tempo total</th><th class="n">Média por apto</th><th>Progresso</th></tr></thead><tbody>';
      res.obras.forEach(function (o) {
        var pl = planOf(o.obraKey).n, pr = C.pct(o.aptos, pl);
        h += '<tr class="obra"><td>' + esc(o.obra) + '</td><td class="n">' + o.aptos + '</td><td class="n">' + o.comTempo + '</td><td class="n' + (o.semTempo ? " alerta" : "") + '">' + o.semTempo + '</td><td class="n">' + (o.comTempo ? C.fmtDur(o.ms) : "—") + '</td><td class="n"><b>' + C.fmtDur(o.media) + "</b></td><td>" + (pl ? barra(pr) + '<small class="ck-pct">' + o.aptos + "/" + pl + " · " + fmtPct(pr) + "</small>" : '<small class="ck-pct">sem planejado</small>') + "</td></tr>";
        if (comEquipes) o.equipes.forEach(function (q) {
          h += '<tr class="eq"><td>↳ ' + esc(q.equipe) + '</td><td class="n">' + q.aptos + '</td><td class="n">' + q.comTempo + '</td><td class="n">' + q.semTempo + '</td><td class="n">' + (q.comTempo ? C.fmtDur(q.ms) : "—") + '</td><td class="n">' + C.fmtDur(q.media) + "</td><td></td></tr>";
        });
      });
      var t = res.total;
      h += '<tr class="tot"><td>Total do dia</td><td class="n">' + t.aptos + '</td><td class="n">' + t.comTempo + '</td><td class="n">' + t.semTempo + '</td><td class="n">' + C.fmtDur(t.ms) + '</td><td class="n">' + C.fmtDur(t.media) + "</td><td></td></tr></tbody></table></div>";
      if (t.semTempo) h += '<p class="ck-nota alerta">' + t.semTempo + (t.semTempo === 1 ? " apto está" : " aptos estão") + " sem tempo porque não havia início marcado para a obra e equipe. Eles contam no total, mas não entram no tempo nem na média.</p>";
      return h;
    }
    function desenharTudo() {
      var res = C.calcular(dados.eventos);
      var aptos = dados.eventos.filter(function (e) { return e.tipo === "concluido"; }).length;
      $("ck-total").textContent = aptos;
      $("ck-data").textContent = C.dataBR(dados.dia) + " · registros salvos neste aparelho; zeram a cada novo dia";
      $("ck-resumo").innerHTML = tabelaResumo(res, true);
      var f = $("ck-faixa-fechado");
      f.hidden = !dados.fechadoEm;
      if (dados.fechadoEm) f.innerHTML = "Dia fechado às " + C.horaLocal(dados.fechadoEm) + ". Novos registros reabrem o dia. <button type=\"button\" class=\"ck-link\" id=\"ck-ver-final\">Ver resumo final</button>";
      // registros
      var h = "";
      C.ordenar(dados.eventos).reverse().forEach(function (e) {
        var r = res.porId[e.id], tempo = "—";
        if (e.tipo === "concluido") tempo = r && r.ms !== null ? C.fmtDur(r.ms) : '<span class="ck-sem">sem início marcado</span>';
        h += "<tr><td>" + esc(e.obra) + '</td><td class="c-reg">' + esc(e.regiao || "—") + "</td><td>" + esc(e.equipe) + "</td><td>" + tempo + "</td><td>" + C.horaLocal(e.ts) + "</td><td>" +
          (e.tipo === "inicio" ? '<span class="ck-st ini">Início</span>' : '<span class="ck-st">Concluído</span>') +
          '</td><td><button type="button" class="ck-x" data-id="' + esc(e.id) + '" aria-label="Remover registro">✕</button></td></tr>';
      });
      $("ck-corpo").innerHTML = h || '<tr><td colspan="7" class="ck-vazio">Nenhum registro ainda hoje.</td></tr>';
      andamento(); situacao(); desenharProgresso(); desenharMedia();
    }
    function andamento() {
      var pares = {}, agora = Date.now();
      C.ordenar(dados.eventos).forEach(function (e) {
        var k = e.obraKey + "\u0001" + e.equipe, p = pares[k] || (pares[k] = { obra: e.obra, equipe: e.equipe, aptos: 0 });
        if (e.tipo === "concluido") p.aptos++;
        p.ultimo = e;
      });
      var h = Object.keys(pares).map(function (k) {
        var p = pares[k], u = p.ultimo;
        return '<div class="ck-chip"><b>' + esc(p.obra) + " · " + esc(p.equipe) + "</b><span>último marco: " + (u.tipo === "inicio" ? "início" : "concluído") + " às " + C.horaLocal(u.ts) +
          '</span><span>há <b data-desde="' + u.ts + '">' + C.fmtDur(agora - u.ts) + "</b> · " + p.aptos + (p.aptos === 1 ? " apto" : " aptos") + "</span></div>";
      }).join("");
      $("ck-andamento").innerHTML = h || '<p class="ck-vazio">Nada em andamento. Escolha obra e equipe e toque em “Iniciar produção”.</p>';
    }
    function situacao() {
      var o = obraAtual(), el = $("ck-situacao");
      if (!o || !sel.equipe) { el.textContent = "Escolha a obra e a equipe para ver o último marco."; return; }
      var u = ultimoDoPar(o.key, sel.equipe);
      el.textContent = u ? o.nome + " · " + sel.equipe + ": último marco " + (u.tipo === "inicio" ? "(início)" : "(concluído)") + " às " + C.horaLocal(u.ts) + ". O próximo Concluído conta o tempo a partir daí."
        : o.nome + " · " + sel.equipe + ": ainda sem início marcado. Toque em “Iniciar produção” para o 1º apto ter tempo.";
    }

    /* ---- fechar o dia ---- */
    function resumoFinal() {
      var res = C.calcular(dados.eventos);
      $("ck-ov-tit").textContent = "Resumo final do dia " + C.dataBR(dados.dia);
      $("ck-ov-corpo").innerHTML = '<p class="ck-nota">Gerado às ' + C.horaLocal(dados.fechadoEm || Date.now()) + ". " + res.total.aptos + (res.total.aptos === 1 ? " apto concluído" : " aptos concluídos") +
        " · tempo total " + C.fmtDur(res.total.ms) + " · média " + C.fmtDur(res.total.media) + " por apto com tempo.</p>" + tabelaResumo(res, true) +
        '<p class="ck-nota">Como o tempo é calculado: intervalo desde o Iniciar produção (1º apto) ou desde o Concluído anterior da mesma obra e equipe. Apto sem início marcado fica sem tempo e fora da média.</p>';
      $("ck-ov").hidden = false; $("ck-ov-fechar").focus();
    }
    $("ck-fechar-dia").addEventListener("click", function () {
      if (!dados.fechadoEm) dados.fechadoEm = Date.now();
      salvar(); desenharTudo(); resumoFinal();
    });
    app.addEventListener("click", function (ev) { if (ev.target.id === "ck-ver-final") resumoFinal(); });
    function fecharOv() { $("ck-ov").hidden = true; }
    $("ck-ov-x").addEventListener("click", fecharOv);
    $("ck-ov-fechar").addEventListener("click", fecharOv);
    $("ck-imprimir").addEventListener("click", function () { window.print(); });
    $("ck-csv").addEventListener("click", function () {
      var res = C.calcular(dados.eventos);
      var texto = "\ufeff" + C.csv(dados.dia, dados.eventos, res);
      var blob = new Blob([texto], { type: "text/csv;charset=utf-8" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "checklist-producao-" + dados.dia + ".csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") fecharOv(); });

    /* ---- relógio: cronômetros e virada do dia ---- */
    setInterval(function () {
      if (C.diaLocal(Date.now()) !== dados.dia) {
        dados = novoDia(); sel = { obra: sel.obra, equipe: sel.equipe }; salvar(); fecharOv(); desenharTudo(); return;
      }
      var agora = Date.now();
      Array.prototype.forEach.call(document.querySelectorAll("[data-desde]"), function (b) { b.textContent = C.fmtDur(agora - (+b.getAttribute("data-desde"))); });
    }, 1000);

    desenharObras(); desenharRegioes(); pintarEquipe(); desenharTudo();
    if (opts.obra && opts.origem !== "agenda") { var ach = obrasSalvas.filter(function (n) { return norm(n) === norm(opts.obra); })[0]; if (ach) { sel.obra = "m:" + norm(ach); desenharObras(); desenharProgresso(); } opts.obra = null; }
    return {
      definirObras: function (lista, info) {
        obrasAgenda = lista || []; infoAgenda = info || ""; agendaPronta = true;
        if (opts.obra) {
          var alvo = String(opts.obra), alvoN = norm(alvo), achou = null;
          obrasAgenda.forEach(function (a) { if (a.id === alvo || (!achou && norm(a.nome) === alvoN)) achou = a; });
          if (achou) { sel.obra = "a:" + achou.id; salvar(); }
          opts.obra = null;
        }
        desenharObras(); situacao(); desenharProgresso(); desenharMedia();
      },
      _estado: function () { return { dados: dados, sel: sel }; }
    };
  }
  raiz.HGIChecklistUI = { montar: montar, EQUIPES: EQUIPES };
})(window);
