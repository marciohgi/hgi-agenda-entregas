/* Checklist de Produção · tela. Usada pela aba do painel (checklist.html) e pelo arquivo avulso
   (checklist-producao.html, gerado por test/gerar-checklist-standalone.js). Só lê a agenda, nunca grava nela.
   Registros: localStorage deste aparelho (chave do dia inalterada), zeram a cada novo dia. Regras de tempo em js/checklist-calc.js.
   Registro antigo sem status = Concluído. Campo "regiao" antigo é ignorado e permanece no registro. */
(function (raiz) {
  var C = raiz.HGIChecklistCalc;
  /* Botões do checklist no tablet (nomes curtos, inalterados).
     No celular os líderes entram como Fabielly, Jhonas, Abiner e Abimael.
     Mapa líder → este botão: HGILiderCalc.equipeChecklist (js/lider-calc.js). */
  var EQUIPES = ["Fabi", "Jonas", "Abner", "Abimael"];
  var MANUAL = "__manual__";

  function esc(t) { return String(t === null || t === undefined ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  function lerJSON(k, pad) { try { var v = JSON.parse(localStorage.getItem(k)); return v === null || v === undefined ? pad : v; } catch (e) { return pad; } }
  function gravarJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function montar(app, opts) {
    opts = opts || {};
    var CH = opts.chave || "hgi-checklist-dia-v2";
    var CH_OBRAS = "hgi-checklist-obras-digitadas";
    try { localStorage.removeItem("hgi-checklist-regioes"); } catch (e) {}
    var obrasAgenda = [], infoAgenda = "", agendaPronta = false;
    var obrasSalvas = lerJSON(CH_OBRAS, []);
    if (!Array.isArray(obrasSalvas)) obrasSalvas = [];
    var CH_PLAN = "hgi-checklist-planejado";
    var planLocal = lerJSON(CH_PLAN, {});
    if (!planLocal || typeof planLocal !== "object" || Array.isArray(planLocal)) planLocal = {};
    var dados = novoDia();
    var salvo = lerJSON(CH, null);
    if (salvo && salvo.dia === C.diaLocal(Date.now()) && Array.isArray(salvo.eventos)) { dados = salvo; if (!dados.incluir) dados.incluir = {}; }
    var sel = { obra: dados.sel && dados.sel.obra || "", equipe: dados.sel && dados.sel.equipe || "" };
    var statusEd = { id: null, status: "concluido", pct: 50 };

    function novoDia() { return { dia: C.diaLocal(Date.now()), eventos: [], fechadoEm: null, sel: {}, incluir: {} }; }
    function salvar() { dados.sel = { obra: sel.obra, equipe: sel.equipe }; gravarJSON(CH, dados); }
    function idNovo() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

    app.classList.add("ck");
    app.innerHTML =
      '<section class="ck-topo"><div><h2>Checklist de <span>Produção</span></h2><p id="ck-data"></p></div>' +
      '<div class="ck-contador"><div class="num" id="ck-total">0</div><div class="lbl" id="ck-total-lbl">aptos concluídos hoje</div></div>' +
      '<div class="ck-topo-acoes"><a class="ck-btn ck-fechar" id="ck-ir-vel" href="producao-painel.html">Velocímetros</a>' +
      '<button type="button" class="ck-btn ck-fechar" id="ck-fechar-dia">Fechar o dia</button></div></section>' +
      '<div id="ck-faixa-fechado" class="ck-faixa" hidden></div>' +
      '<div class="ck-abas" role="tablist"><button type="button" role="tab" class="ck-aba ativa" id="ck-aba-check" data-aba="check">Checklist</button>' +
      '<button type="button" role="tab" class="ck-aba" id="ck-aba-media" data-aba="media">Média do dia <span id="ck-aba-pct"></span></button></div>' +
      '<div id="ck-pg-check">' +
      '<section class="ck-card ck-rapido" id="ck-rapido"><div class="ck-rapido-cab"><h3>Painel rápido</h3>' +
      '<p class="ck-nota" id="ck-rapido-nota"></p></div>' +
      '<div class="ck-obras-btns" id="ck-obras-btns" role="group" aria-label="Obras da semana"></div>' +
      '<div class="ck-equipes" id="ck-equipes-topo">' +
      EQUIPES.map(function (n) { return '<button type="button" data-equipe="' + n + '">' + n + "</button>"; }).join("") + "</div>" +
      '<div class="ck-linha ck-maisum-linha"><button type="button" class="ck-btn ck-maisum" id="ck-mais-um">+ Mais um</button>' +
      '<span class="ck-nota">Registra +1 apto concluído na obra e equipe selecionadas, com data e hora exatas.</span></div></section>' +
      '<section class="ck-card"><h3>1. Obra</h3><div class="ck-linha"><select id="ck-obra" aria-label="Obra"></select></div>' +
      '<div class="ck-linha" id="ck-manual-linha" hidden><input type="text" id="ck-obra-manual" placeholder="Digite o nome da obra" autocomplete="off" maxlength="120"></div>' +
      '<p class="ck-nota" id="ck-obra-nota"></p>' +
      '<div class="ck-prog" id="ck-prog" hidden><div class="ck-prog-cab"><b id="ck-prog-nome"></b><span id="ck-prog-txt"></span></div>' +
      '<div class="ck-barra"><i id="ck-prog-barra"></i></div>' +
      '<div class="ck-linha ck-plan"><label for="ck-plan">Aptos planejados</label><input type="number" id="ck-plan" min="1" max="9999" inputmode="numeric" placeholder="digite o planejado">' +
      '<span class="ck-nota" id="ck-plan-fonte"></span></div></div>' +
      '<div id="ck-marcas-obra" class="ck-marcas"></div></section>' +
      '<section class="ck-card"><h3>2. Equipe</h3><div class="ck-equipes" id="ck-equipes">' +
      EQUIPES.map(function (n) { return '<button type="button" data-equipe="' + n + '">' + n + "</button>"; }).join("") + "</div></section>" +
      '<section class="ck-card"><h3>3. Produção</h3>' +
      '<div class="ck-linha"><button type="button" class="ck-btn ck-iniciar" id="ck-iniciar">▶ Iniciar produção</button>' +
      '<button type="button" class="ck-btn ck-concluir" id="ck-concluir">✔ Concluído (+1 apto / +1 pavimento)</button>' +
      '<button type="button" class="ck-btn ck-limpar" id="ck-limpar">Nova obra / limpar</button></div>' +
      '<div class="ck-aviso" id="ck-aviso" role="status"></div><p class="ck-nota" id="ck-situacao"></p></section>' +
      '<section class="ck-card"><h3>Em andamento agora</h3><div id="ck-andamento" class="ck-chips"></div></section>' +
      '<section class="ck-card"><h3>Resumo do dia por obra</h3><div id="ck-resumo"></div>' +
      '<p class="ck-nota">Tempo do apto = intervalo desde o <b>Iniciar produção</b> (1º apto) ou desde o registro anterior da mesma obra e equipe. ' +
      'Apto <b>parcial</b> entra no tempo com o intervalo normal; no progresso e na média vale a fração informada (ex.: 50% = 0,5). ' +
      'Apto sem início marcado conta no total, mas fica sem tempo e fora da média. Depois de uma pausa, marque Iniciar produção de novo. ' +
      'Toque no status da linha para alternar entre Concluído e Parcial.</p></section>' +
      '<section class="ck-card"><h3>Registros do dia</h3><div class="ck-rolagem"><table class="ck-tab"><thead><tr><th>Empresa / obra</th><th>Equipe</th><th>Tempo do apto</th><th>Data e hora</th><th>Status</th><th></th></tr></thead>' +
      '<tbody id="ck-corpo"></tbody></table></div></section></div>' +
      '<div id="ck-pg-media" hidden><section class="ck-card"><h3>Média do dia</h3><div id="ck-media"></div></section></div>' +
      '<div class="ck-ov" id="ck-ov" hidden role="dialog" aria-modal="true" aria-labelledby="ck-ov-tit"><div class="ck-modal"><div class="ck-modal-cab"><h3 id="ck-ov-tit">Resumo final do dia</h3>' +
      '<button type="button" class="ck-x-fechar" id="ck-ov-x" aria-label="Fechar">×</button></div><div class="ck-modal-corpo" id="ck-ov-corpo"></div>' +
      '<div class="ck-modal-pe"><button type="button" class="ck-btn ck-iniciar" id="ck-csv">⬇ Baixar CSV</button>' +
      '<button type="button" class="ck-btn ck-limpar" id="ck-imprimir">Imprimir</button>' +
      '<button type="button" class="ck-btn ck-limpar" id="ck-ov-fechar">Voltar ao checklist</button></div></div></div>' +
      '<div class="ck-ov" id="ck-ov-status" hidden role="dialog" aria-modal="true" aria-labelledby="ck-st-tit"><div class="ck-modal ck-modal-status"><div class="ck-modal-cab"><h3 id="ck-st-tit">Status do apartamento</h3>' +
      '<button type="button" class="ck-x-fechar" id="ck-st-x" aria-label="Fechar">×</button></div><div class="ck-modal-corpo">' +
      '<p class="ck-st-info" id="ck-st-info"></p>' +
      '<div class="ck-linha ck-st-escolha"><button type="button" class="ck-btn-st ok" id="ck-st-concluido">Concluído</button>' +
      '<button type="button" class="ck-btn-st parcial" id="ck-st-parcial">Parcial</button></div>' +
      '<div id="ck-st-pct-box" hidden><p class="ck-nota" style="margin-top:0">Quanto está feito deste apto?</p>' +
      '<div class="ck-pct-ops" id="ck-st-pct-ops"><button type="button" data-pct="25">25%</button><button type="button" data-pct="50">50%</button><button type="button" data-pct="75">75%</button></div>' +
      '<div class="ck-linha ck-plan"><label for="ck-st-pct">Outro %</label><input type="number" id="ck-st-pct" min="1" max="99" inputmode="numeric"></div></div>' +
      '</div><div class="ck-modal-pe"><button type="button" class="ck-btn ck-concluir" id="ck-st-ok">Confirmar</button>' +
      '<button type="button" class="ck-btn ck-limpar" id="ck-st-cancelar">Cancelar</button></div></div></div>';

    function $(id) { return document.getElementById(id); }
    var elObra = $("ck-obra"), elManual = $("ck-obra-manual"), elAviso = $("ck-aviso");
    function dataHora(ts) { return C.dataHoraLocal(ts, dados.dia); }
    function faixaSemana() {
      var now = new Date(), d = (now.getDay() + 6) % 7, seg = new Date(now);
      seg.setHours(12, 0, 0, 0); seg.setDate(now.getDate() - d);
      var dom = new Date(seg); dom.setDate(seg.getDate() + 6);
      function br(x) { return C.dataBR(C.diaLocal(x.getTime())).slice(0, 5); }
      return br(seg) + " a " + C.dataBR(C.diaLocal(dom.getTime()));
    }
    (function ajustarLinkVel() {
      var a = $("ck-ir-vel"); if (!a) return;
      a.href = "producao-painel.html" + (/(?:\?|&)exemplo=1(?:&|$)/.test(location.search) ? "?exemplo=1" : "");
    })();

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
      desenharBotoesObras();
    }
    function desenharBotoesObras() {
      var box = $("ck-obras-btns"), nota = $("ck-rapido-nota"), h = "";
      if (opts.origem === "agenda") {
        nota.textContent = agendaPronta
          ? "Obras da agenda da semana " + faixaSemana() + ". Toque na obra, na equipe e em “Mais um”."
          : "Carregando as obras da semana…";
      } else {
        nota.textContent = "Versão avulsa: as obras vêm da lista deste aparelho. Toque na obra, na equipe e em “Mais um”.";
      }
      obrasAgenda.forEach(function (o) {
        var key = "a:" + o.id, on = sel.obra === key;
        h += '<button type="button" class="ck-obra-btn' + (on ? " ativa" : "") + (o.atrasada ? " atrasada" : "") + '" data-key="' + esc(key) + '"><b>' + esc(o.nome) + "</b><span>" +
          (o.qtd ? o.qtd + " aptos" : "") + (o.atrasada ? " · atrasada" : "") + "</span></button>";
      });
      var nomesAgenda = {}; obrasAgenda.forEach(function (o) { nomesAgenda[norm(o.nome)] = 1; });
      obrasSalvas.forEach(function (n) {
        if (nomesAgenda[norm(n)]) return;
        var key = "m:" + norm(n), on = sel.obra === key;
        h += '<button type="button" class="ck-obra-btn' + (on ? " ativa" : "") + '" data-key="' + esc(key) + '" data-nome="' + esc(n) + '"><b>' + esc(n) + "</b><span>deste aparelho</span></button>";
      });
      h += '<button type="button" class="ck-obra-btn' + (sel.obra === MANUAL ? " ativa" : "") + '" data-key="' + MANUAL + '"><b>✎ Outra obra</b><span>digitar</span></button>';
      box.innerHTML = h;
    }
    function escolherObra(key) {
      sel.obra = key || "";
      if (sel.obra && Array.prototype.some.call(elObra.options, function (o) { return o.value === sel.obra; })) elObra.value = sel.obra;
      else elObra.value = sel.obra === MANUAL ? MANUAL : "";
      $("ck-manual-linha").hidden = sel.obra !== MANUAL;
      if (sel.obra === MANUAL) elManual.focus();
      aviso(""); salvar(); situacao(); desenharBotoesObras(); desenharProgresso();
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
    elObra.addEventListener("change", function () { escolherObra(elObra.value); });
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
    function saldoDe(key) {
      var s = { aptos: 0, concluidos: 0, parciais: 0, eqCent: 0, eq: 0 };
      dados.eventos.forEach(function (e) {
        if (e.tipo !== "concluido" || e.obraKey !== key) return;
        s.aptos++;
        if (C.statusDe(e) === "parcial") s.parciais++; else s.concluidos++;
        s.eqCent += Math.round(C.fracDe(e) * 100);
      });
      s.eq = s.eqCent / 100;
      return s;
    }
    function barra(p) { return '<div class="ck-barra"><i style="width:' + Math.min(100, p || 0) + '%"' + (p >= 100 ? ' class="cheia"' : "") + "></i></div>"; }
    function fmtPct(p) { return p === null ? "—" : String(p).replace(".", ",") + "%"; }
    function txtSaldo(s, plan) {
      var t = s.concluidos + (s.concluidos === 1 ? " concluído" : " concluídos");
      if (s.parciais) t += " + " + s.parciais + (s.parciais === 1 ? " parcial" : " parciais") + " (" + C.fmtEq(s.eq) + " eq.)";
      if (plan) return t + " de " + plan + " aptos · " + fmtPct(C.pct(s.eq, plan));
      return t + (s.aptos ? " · sem planejado" : "");
    }
    function aplicarBarra(s, plan) {
      var p = C.pct(s.eq, plan);
      $("ck-prog-txt").textContent = plan || s.aptos ? txtSaldo(s, plan) : "sem lançamento";
      var b = $("ck-prog-barra"); b.style.width = Math.min(100, p || 0) + "%"; b.classList.toggle("cheia", p >= 100);
    }
    function desenharProgresso() {
      var o = obraAtual(), box = $("ck-prog");
      if (!o) { box.hidden = true; desenharMarcas(null); return; }
      box.hidden = false;
      var pl = planOf(o.key), s = saldoDe(o.key);
      $("ck-prog-nome").textContent = o.nome;
      aplicarBarra(s, pl.n);
      var inp = $("ck-plan");
      if (document.activeElement !== inp) inp.value = planLocal[o.key] > 0 ? planLocal[o.key] : (pl.n || "");
      $("ck-plan-fonte").textContent = pl.n ? "Fonte: " + pl.fonte + ". Pode corrigir aqui." : "A agenda não tem a quantidade desta obra: digite o planejado.";
      desenharMarcas(o);
    }
    function desenharMarcas(o) {
      var box = $("ck-marcas-obra");
      if (!o) { box.innerHTML = ""; return; }
      var res = C.calcular(dados.eventos);
      var evs = C.ordenar(dados.eventos.filter(function (e) { return e.obraKey === o.key; })).reverse();
      var h = '<h4>Marcações de ' + esc(o.nome) + '</h4>';
      if (!evs.length) { box.innerHTML = h + '<p class="ck-vazio">Nenhuma marcação desta obra hoje. Toque em “Mais um” ou em “Iniciar produção”.</p>'; return; }
      h += '<div class="ck-rolagem"><table class="ck-tab"><thead><tr><th>Data e hora</th><th>Equipe</th><th>Tempo do apto</th><th>Status</th><th></th></tr></thead><tbody>';
      evs.forEach(function (e) {
        var r = res.porId[e.id], tempo = "—";
        if (e.tipo === "concluido") tempo = r && r.ms !== null ? C.fmtDur(r.ms) : '<span class="ck-sem">sem início marcado</span>';
        h += "<tr><td>" + esc(dataHora(e.ts)) + "</td><td>" + esc(C.equipeDe(e)) + "</td><td>" + tempo + "</td><td>" + rotuloStatus(e, r) +
          '</td><td><button type="button" class="ck-x" data-id="' + esc(e.id) + '" aria-label="Remover registro">✕</button></td></tr>';
      });
      box.innerHTML = h + "</tbody></table></div>";
    }
    $("ck-plan").addEventListener("input", function () {
      var o = obraAtual(); if (!o) return;
      var n = parseInt(this.value, 10);
      if (n > 0) planLocal[o.key] = Math.min(n, 9999); else delete planLocal[o.key];
      gravarJSON(CH_PLAN, planLocal); desenharResumoEMedia();
      aplicarBarra(saldoDe(o.key), planOf(o.key).n);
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
        var o = mapa[k], inc = dados.incluir[k], s = saldoDe(k);
        o.incluir = inc === undefined ? incluidaPadrao(k) : !!inc;
        o.plan = planOf(k).n; o.feitos = s.eq; o.concluidos = s.concluidos; o.parciais = s.parciais;
        return o;
      });
    }
    function desenharMedia() {
      var L = obrasDoDia(), m = C.mediaDia(L);
      $("ck-aba-pct").textContent = m.pct === null ? "" : "· " + fmtPct(m.pct);
      var det = m.concluidos + (m.concluidos === 1 ? " concluído" : " concluídos");
      if (m.parciais) det += " + " + m.parciais + (m.parciais === 1 ? " parcial" : " parciais") + " · " + C.fmtEq(m.eq) + " eq.";
      var h = '<div class="ck-media-topo"><div class="ck-media-pct">' + fmtPct(m.pct) + '</div><div class="ck-media-info"><b>' + C.fmtEq(m.feitos) + " de " + m.plan + " aptos equivalentes no dia</b><span>" +
        det + " · " + m.obras + (m.obras === 1 ? " obra" : " obras") + " na conta" + (m.alem ? " · +" + C.fmtEq(m.alem) + " além do planejado" : "") + "</span></div></div>" + barra(m.pct);
      if (m.semPlano) h += '<p class="ck-nota alerta">' + m.semPlano + (m.semPlano === 1 ? " obra marcada está" : " obras marcadas estão") + " sem planejado e ficou fora da conta. Digite o planejado na aba Checklist, em “Aptos planejados”.</p>";
      h += '<p class="ck-nota">100% = soma do planejado do dia das obras marcadas abaixo. Concluído conta 1; parcial conta a fração (ex.: 50% = 0,5). Cada obra conta no máximo o próprio planejado. ' +
        "Marcadas por padrão: obras da agenda com entrega hoje e obras com registro hoje. Marque ou desmarque para ajustar o dia.</p>";
      if (!L.length) return ($("ck-media").innerHTML = h + '<p class="ck-vazio">Nenhuma obra na lista ainda.</p>');
      h += '<div class="ck-rolagem"><table class="ck-tab ck-tab-res"><thead><tr><th>No dia</th><th>Empresa / obra</th><th class="n">Planejado</th><th class="n">Concluídos</th><th class="n">Parciais</th><th class="n">Equivalente</th><th>Progresso</th></tr></thead><tbody>';
      L.forEach(function (o) {
        var p = C.pct(o.feitos, o.plan);
        h += '<tr class="' + (o.incluir ? "" : "fora") + '"><td><input type="checkbox" class="ck-inc" data-k="' + esc(o.key) + '"' + (o.incluir ? " checked" : "") + ' aria-label="Incluir ' + esc(o.nome) + ' no dia"></td><td>' + esc(o.nome) +
          '</td><td class="n">' + (o.plan || '<span class="ck-sem">sem planejado</span>') + '</td><td class="n">' + o.concluidos + '</td><td class="n">' + o.parciais + '</td><td class="n">' + C.fmtEq(o.feitos) + "</td><td>" + (o.plan ? barra(p) + '<small class="ck-pct">' + fmtPct(p) + "</small>" : "—") + "</td></tr>";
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

    /* ---- equipe ---- */
    function pintarEquipe() {
      Array.prototype.forEach.call(document.querySelectorAll(".ck-equipes button"), function (b) {
        var on = b.getAttribute("data-equipe") === sel.equipe;
        b.classList.toggle("ativa", on); b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    function aoClicarEquipe(ev) {
      var b = ev.target.closest("button"); if (!b) return;
      sel.equipe = b.getAttribute("data-equipe"); pintarEquipe(); aviso(""); salvar(); situacao();
    }
    $("ck-equipes").addEventListener("click", aoClicarEquipe);
    $("ck-equipes-topo").addEventListener("click", aoClicarEquipe);
    $("ck-obras-btns").addEventListener("click", function (ev) {
      var b = ev.target.closest(".ck-obra-btn"); if (!b) return;
      escolherObra(b.getAttribute("data-key"));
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
      var l = C.ordenar(dados.eventos).filter(function (e) { return e.obraKey === key && C.equipeDe(e) === eq; });
      return l.length ? l[l.length - 1] : null;
    }
    function registrar(tipo, o, ts) {
      var agora = ts || Date.now();
      dados.eventos.push({ id: idNovo(), tipo: tipo, obraKey: o.key, obra: o.nome, equipe: sel.equipe, ts: agora });
      lembrarObra(o);
      if (o.novo) { sel.obra = o.key; elManual.value = ""; desenharObras(); }
      dados.fechadoEm = null;
      salvar(); desenharTudo();
      return agora;
    }
    $("ck-iniciar").addEventListener("click", function () {
      var o = conferir(); if (!o) return;
      var u = ultimoDoPar(o.key, sel.equipe);
      if (u && u.tipo === "inicio" && !window.confirm("Já existe um início em " + dataHora(u.ts) + " sem apto concluído depois. Marcar um novo início agora?")) return;
      var ts = Date.now();
      registrar("inicio", o, ts);
      aviso("Início marcado em " + dataHora(ts) + " · " + o.nome + " · " + sel.equipe + ".", true);
    });
    function concluirApto() {
      var o = conferir(); if (!o) return;
      var u = ultimoDoPar(o.key, sel.equipe);
      var ts = Date.now();
      registrar("concluido", o, ts);
      aviso(u ? "Apto concluído em " + dataHora(ts) + "." : "Apto concluído em " + dataHora(ts) + ", mas sem início marcado: entra na contagem, sem tempo.", !!u);
    }
    $("ck-concluir").addEventListener("click", concluirApto);
    $("ck-mais-um").addEventListener("click", concluirApto);
    $("ck-limpar").addEventListener("click", function () {
      sel.obra = ""; sel.equipe = ""; elManual.value = ""; elObra.value = "";
      $("ck-manual-linha").hidden = true; pintarEquipe(); aviso(""); salvar(); situacao(); desenharProgresso(); elObra.focus();
    });
    function aoClicarRegistro(ev) {
      var st = ev.target.closest(".ck-btn-st");
      if (st) { abrirStatus(st.getAttribute("data-id")); return; }
      var b = ev.target.closest(".ck-x"); if (!b) return;
      var id = b.getAttribute("data-id");
      if (window.confirm("Remover este registro? Os tempos do dia são recalculados.")) {
        dados.eventos = dados.eventos.filter(function (e) { return e.id !== id; });
        salvar(); desenharTudo();
      }
    }
    $("ck-corpo").addEventListener("click", aoClicarRegistro);
    $("ck-marcas-obra").addEventListener("click", aoClicarRegistro);

    /* ---- status Concluído / Parcial (não reescreve o registro; não apaga campos antigos, ex.: regiao) ---- */
    function pintarStatusModal() {
      $("ck-st-concluido").classList.toggle("ativa", statusEd.status === "concluido");
      $("ck-st-parcial").classList.toggle("ativa", statusEd.status === "parcial");
      $("ck-st-pct-box").hidden = statusEd.status !== "parcial";
      $("ck-st-pct").value = statusEd.pct;
      Array.prototype.forEach.call(document.querySelectorAll("#ck-st-pct-ops button"), function (b) {
        b.classList.toggle("ativa", +b.getAttribute("data-pct") === +statusEd.pct);
      });
    }
    function abrirStatus(id) {
      var e = dados.eventos.filter(function (x) { return x.id === id; })[0];
      if (!e || e.tipo !== "concluido") return;
      statusEd = { id: id, status: C.statusDe(e), pct: C.statusDe(e) === "parcial" ? C.pctDe(e) : 50 };
      $("ck-st-info").textContent = e.obra + " · " + C.equipeDe(e) + " · " + dataHora(e.ts);
      pintarStatusModal();
      $("ck-ov-status").hidden = false;
      $(statusEd.status === "parcial" ? "ck-st-parcial" : "ck-st-concluido").focus();
    }
    function fecharStatus() { $("ck-ov-status").hidden = true; statusEd.id = null; }
    function aplicarPct(n) {
      n = parseInt(n, 10);
      if (!isFinite(n)) n = 50;
      if (n < 1) n = 1;
      if (n > 99) n = 99;
      statusEd.pct = n;
      pintarStatusModal();
    }
    $("ck-st-concluido").addEventListener("click", function () { statusEd.status = "concluido"; pintarStatusModal(); });
    $("ck-st-parcial").addEventListener("click", function () { statusEd.status = "parcial"; if (!statusEd.pct) statusEd.pct = 50; pintarStatusModal(); $("ck-st-pct").focus(); });
    $("ck-st-pct-ops").addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (b) aplicarPct(b.getAttribute("data-pct")); });
    $("ck-st-pct").addEventListener("input", function () { aplicarPct(this.value); });
    $("ck-st-ok").addEventListener("click", function () {
      if (!statusEd.id) return;
      if (statusEd.status === "parcial") {
        var n = parseInt($("ck-st-pct").value, 10);
        if (!isFinite(n) || n < 1 || n > 99) { $("ck-st-pct").focus(); return; }
        statusEd.pct = n;
      }
      dados.eventos.forEach(function (e) {
        if (e.id !== statusEd.id) return;
        if (statusEd.status === "parcial") { e.status = "parcial"; e.pct = statusEd.pct; }
        else { e.status = "concluido"; delete e.pct; }
      });
      salvar(); fecharStatus(); desenharTudo();
    });
    $("ck-st-x").addEventListener("click", fecharStatus);
    $("ck-st-cancelar").addEventListener("click", fecharStatus);

    /* ---- desenho ---- */
    function tabelaResumo(res, comEquipes) {
      if (!res.obras.length) return '<p class="ck-vazio">Nenhum apartamento concluído ainda hoje.</p>';
      var h = '<div class="ck-rolagem"><table class="ck-tab ck-tab-res"><thead><tr><th>Obra</th><th class="n">Concluídos</th><th class="n">Parciais</th><th class="n">Equivalente</th><th class="n">Com tempo</th><th class="n">Sem tempo</th><th class="n">Tempo total</th><th class="n">Média / eq.</th><th>Progresso</th></tr></thead><tbody>';
      res.obras.forEach(function (o) {
        var pl = planOf(o.obraKey).n, pr = C.pct(o.eq, pl);
        h += '<tr class="obra"><td>' + esc(o.obra) + '</td><td class="n">' + o.concluidos + '</td><td class="n">' + o.parciais + '</td><td class="n">' + C.fmtEq(o.eq) + '</td><td class="n">' + o.comTempo + '</td><td class="n' + (o.semTempo ? " alerta" : "") + '">' + o.semTempo + '</td><td class="n">' + (o.comTempo ? C.fmtDur(o.ms) : "—") + '</td><td class="n"><b>' + C.fmtDur(o.media) + "</b></td><td>" + (pl ? barra(pr) + '<small class="ck-pct">' + C.fmtEq(o.eq) + "/" + pl + " · " + fmtPct(pr) + "</small>" : '<small class="ck-pct">sem planejado</small>') + "</td></tr>";
        if (comEquipes) o.equipes.forEach(function (q) {
          h += '<tr class="eq"><td>↳ ' + esc(q.equipe) + '</td><td class="n">' + q.concluidos + '</td><td class="n">' + q.parciais + '</td><td class="n">' + C.fmtEq(q.eq) + '</td><td class="n">' + q.comTempo + '</td><td class="n">' + q.semTempo + '</td><td class="n">' + (q.comTempo ? C.fmtDur(q.ms) : "—") + '</td><td class="n">' + C.fmtDur(q.media) + "</td><td></td></tr>";
        });
      });
      var t = res.total;
      h += '<tr class="tot"><td>Total do dia</td><td class="n">' + t.concluidos + '</td><td class="n">' + t.parciais + '</td><td class="n">' + C.fmtEq(t.eq) + '</td><td class="n">' + t.comTempo + '</td><td class="n">' + t.semTempo + '</td><td class="n">' + C.fmtDur(t.ms) + '</td><td class="n">' + C.fmtDur(t.media) + "</td><td></td></tr></tbody></table></div>";
      if (t.parciais) h += '<p class="ck-nota">Média = tempo total ÷ equivalente com tempo (' + C.fmtEq(t.eqComTempo) + " eq." + (t.parciais === 1 ? " · 1 parcial" : " · " + t.parciais + " parciais") + ").</p>";
      if (t.semTempo) h += '<p class="ck-nota alerta">' + t.semTempo + (t.semTempo === 1 ? " apto está" : " aptos estão") + " sem tempo porque não havia início marcado para a obra e equipe. Eles contam no total, mas não entram no tempo nem na média.</p>";
      return h;
    }
    function rotuloStatus(e, r) {
      if (e.tipo === "inicio") return '<span class="ck-st ini">Início</span>';
      var st = r && r.status ? r.status : C.statusDe(e);
      if (st === "parcial") {
        return '<button type="button" class="ck-btn-st parcial" data-id="' + esc(e.id) + '" aria-label="Alterar status, parcial ' + C.pctDe(e) + '%">Parcial ' + C.pctDe(e) + "%</button>";
      }
      return '<button type="button" class="ck-btn-st ok" data-id="' + esc(e.id) + '" aria-label="Alterar status, concluído">Concluído</button>';
    }
    function desenharTudo() {
      var res = C.calcular(dados.eventos);
      var t = res.total;
      $("ck-total").textContent = t.aptos;
      $("ck-total-lbl").textContent = t.parciais
        ? t.concluidos + " concl. + " + t.parciais + " parc. · " + C.fmtEq(t.eq) + " eq."
        : "aptos concluídos hoje";
      $("ck-data").textContent = C.dataBR(dados.dia) + " · registros salvos neste aparelho; zeram a cada novo dia";
      $("ck-resumo").innerHTML = tabelaResumo(res, true);
      var f = $("ck-faixa-fechado");
      f.hidden = !dados.fechadoEm;
      if (dados.fechadoEm) f.innerHTML = "Dia fechado em " + dataHora(dados.fechadoEm) + ". Novos registros reabrem o dia. <button type=\"button\" class=\"ck-link\" id=\"ck-ver-final\">Ver resumo final</button>";
      var h = "";
      C.ordenar(dados.eventos).reverse().forEach(function (e) {
        var r = res.porId[e.id], tempo = "—";
        if (e.tipo === "concluido") tempo = r && r.ms !== null ? C.fmtDur(r.ms) : '<span class="ck-sem">sem início marcado</span>';
        h += "<tr><td>" + esc(e.obra) + "</td><td>" + esc(C.equipeDe(e)) + "</td><td>" + tempo + "</td><td>" + esc(dataHora(e.ts)) + "</td><td>" +
          rotuloStatus(e, r) +
          '</td><td><button type="button" class="ck-x" data-id="' + esc(e.id) + '" aria-label="Remover registro">✕</button></td></tr>';
      });
      $("ck-corpo").innerHTML = h || '<tr><td colspan="6" class="ck-vazio">Nenhum registro ainda hoje.</td></tr>';
      andamento(); situacao(); desenharProgresso(); desenharMedia();
    }
    function andamento() {
      var pares = {}, agora = Date.now();
      C.ordenar(dados.eventos).forEach(function (e) {
        var k = e.obraKey + "\u0001" + C.equipeDe(e), p = pares[k] || (pares[k] = { obra: e.obra, equipe: C.equipeDe(e), aptos: 0 });
        if (e.tipo === "concluido") p.aptos++;
        p.ultimo = e;
      });
      var h = Object.keys(pares).map(function (k) {
        var p = pares[k], u = p.ultimo, marco = "início";
        if (u.tipo !== "inicio") marco = C.statusDe(u) === "parcial" ? "parcial " + C.pctDe(u) + "%" : "concluído";
        return '<div class="ck-chip"><b>' + esc(p.obra) + " · " + esc(p.equipe) + "</b><span>último marco: " + marco + " em " + dataHora(u.ts) +
          '</span><span>há <b data-desde="' + u.ts + '">' + C.fmtDur(agora - u.ts) + "</b> · " + p.aptos + (p.aptos === 1 ? " apto" : " aptos") + "</span></div>";
      }).join("");
      $("ck-andamento").innerHTML = h || '<p class="ck-vazio">Nada em andamento. Escolha obra e equipe e toque em “Iniciar produção”.</p>';
    }
    function situacao() {
      var o = obraAtual(), el = $("ck-situacao");
      if (!o || !sel.equipe) { el.textContent = "Escolha a obra e a equipe para ver o último marco."; return; }
      var u = ultimoDoPar(o.key, sel.equipe);
      var marco = u ? (u.tipo === "inicio" ? "(início)" : (C.statusDe(u) === "parcial" ? "(parcial " + C.pctDe(u) + "%)" : "(concluído)")) : "";
      el.textContent = u ? o.nome + " · " + sel.equipe + ": último marco " + marco + " em " + dataHora(u.ts) + ". O próximo Concluído conta o tempo a partir daí."
        : o.nome + " · " + sel.equipe + ": ainda sem início marcado. Toque em “Iniciar produção” para o 1º apto ter tempo.";
    }

    /* ---- fechar o dia ---- */
    function resumoFinal() {
      var res = C.calcular(dados.eventos), t = res.total;
      var det = t.concluidos + (t.concluidos === 1 ? " concluído" : " concluídos");
      if (t.parciais) det += " + " + t.parciais + (t.parciais === 1 ? " parcial" : " parciais") + " · " + C.fmtEq(t.eq) + " eq.";
      $("ck-ov-tit").textContent = "Resumo final do dia " + C.dataBR(dados.dia);
      $("ck-ov-corpo").innerHTML = '<p class="ck-nota">Gerado em ' + dataHora(dados.fechadoEm || Date.now()) + ". " + t.aptos + (t.aptos === 1 ? " apto" : " aptos") +
        " (" + det + ") · tempo total " + C.fmtDur(t.ms) + " · média " + C.fmtDur(t.media) + " por apto equivalente.</p>" + tabelaResumo(res, true) +
        '<p class="ck-nota">Como o tempo é calculado: intervalo desde o Iniciar produção (1º apto) ou desde o registro anterior da mesma obra e equipe. Apto parcial entra no somatório com o intervalo normal; a média divide pelo equivalente com tempo. Apto sem início marcado fica sem tempo e fora da média.</p>';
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
    document.addEventListener("keydown", function (ev) {
      if (ev.key !== "Escape") return;
      if (!$("ck-ov-status").hidden) { fecharStatus(); ev.preventDefault(); return; }
      fecharOv();
    });

    /* ---- relógio: cronômetros e virada do dia ---- */
    setInterval(function () {
      if (C.diaLocal(Date.now()) !== dados.dia) {
        dados = novoDia(); sel = { obra: sel.obra, equipe: sel.equipe }; salvar(); fecharOv(); fecharStatus(); desenharTudo(); return;
      }
      var agora = Date.now();
      Array.prototype.forEach.call(document.querySelectorAll("[data-desde]"), function (b) { b.textContent = C.fmtDur(agora - (+b.getAttribute("data-desde"))); });
    }, 1000);

    desenharObras(); pintarEquipe(); desenharTudo();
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
