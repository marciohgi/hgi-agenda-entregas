/* Almoxarifado novo (pedido do Márcio, 04/12/2026).
   - Incluir item (entrada) e Excluir item (retirada/saída).
   - Código automático de 8 dígitos por item (produto + marca + unidade), reaproveitado nos próximos lançamentos.
   - Extrato no modelo de extrato bancário (data e hora de São Paulo, saldo após cada movimento) e saldo por item.
   - Toda coluna de texto tem menu suspenso com o que já foi lançado e a opção "+ lançar novo".
   - Modo caixa (câmera do celular) e etiquetas: js/almox-caixa.js e js/almox-etiquetas.js usam HGIAlmoxInterno, exposto no fim deste arquivo.
   Banco: /almoxarifado/itens/{codigo}, /almoxarifado/movimentos/{id} e /almoxarifado/eans/{ean} -> {codigo} (EAN de fábrica ligado ao código de 8 dígitos).
   Só acrescenta; quem lançou fica gravado. */
(function () {
  var A = window.HGIAlmox;
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var app = document.getElementById("app");
  var itens = null;
  var movs = null;
  var eans = {};
  var meuNome = "";
  var aba = "extrato";
  var limite = 200;
  var filtro = { busca: "", produto: "", marca: "", obra: "", categoria: "", tipo: "", tipoDoc: "", responsavelNome: "", nf: "", de: "", ate: "", chegadaDe: "", chegadaAte: "" };
  var montado = false;
  var EXEMPLO = !!(window.HGI && HGI.exemplo);
  var DEMO = EXEMPLO && /[?&]demo=1(?:&|$)/.test(location.search);
  var mem = { itens: {}, movimentos: {}, eans: {}, edicoes: {} };
  var meuPapel = "";
  var edicoes = null; // registro de auditoria: só é carregado na tela de edição e na aba da diretoria
  var vv = document.getElementById("ax-versao");
  if (vv) vv.textContent = "v" + (document.querySelector('script[src*="almoxarifado.js"]').src.split("v=")[1] || "");

  /* ---------- dados ---------- */
  function semearDemo() {
    // Exemplo visual: só na memória do navegador (?exemplo=1&demo=1). Nada vai para o banco.
    var base = Date.now() - 3 * 864e5;
    var it = [
      ["10482733", "Fio flexível 2,5 mm", "Marca A", "Elétrico", "m"],
      ["27716054", "Disjuntor 20 A", "Marca B", "QDC", "un"],
      ["39025518", "Tubo PEX 16 mm", "Marca C", "Hidráulico", "m"],
      ["58801240", "Registro de gás 1/2\"", "Marca D", "Gás", "un"]
    ];
    it.forEach(function (x, i) { mem.itens[x[0]] = { codigo: x[0], produto: x[1], marca: x[2], categoria: x[3], unidade: x[4], criadoEm: base + i * 6e4, criadoPorNome: "Exemplo" }; });
    [["7891000100103", 0], ["7891000200209", 1], ["7891000300305", 2]].forEach(function (x, i) {
      mem.eans[x[0]] = { codigo: it[x[1]][0], em: base + i * 6e4, porNome: "Exemplo" };
    });
    var mv = [
      ["entrada", 0, 500, "", 0, 1.80, "45100", "1", "2026-11-28"],
      ["entrada", 1, 40, "", 0.2, 18.90, "45100", "1", "2026-11-28"],
      ["entrada", 2, 300, "", 0.3, 3.40, "45210", "1", "2026-11-30"],
      ["saida", 0, 120, "Obra Exemplo 1", 1.1, null, "", "", ""],
      ["entrada", 3, 12, "", 1.2, 47.00, "45210", "1", "2026-11-30"],
      ["saida", 1, 16, "Obra Exemplo 1", 1.5, null, "ROM-01", "", ""],
      ["saida", 2, 80, "Obra Exemplo 2", 2.1, null, "", "", ""],
      ["saida", 0, 60.5, "Obra Exemplo 2", 2.4, null, "", "", ""],
      ["saida", 3, 4, "Obra Exemplo 1", 2.9, null, "ROM-01", "", ""]
    ];
    mv.forEach(function (m, i) {
      var x = it[m[1]];
      mem.movimentos["demo" + i] = { tipo: m[0], codigo: x[0], produto: x[1], marca: x[2], categoria: x[3], unidade: x[4], qtd: m[2], obra: m[3], observacao: "", em: base + m[4] * 864e5, responsavelNome: "Exemplo", valorUnitario: m[5], nf: m[6], nfSerie: m[7], nfEmissao: m[8] };
    });
  }
  function escutar(path, cb, onErro) {
    if (EXEMPLO) { cb(mem[path.split("/")[1]]); return; }
    firebase.database().ref(path).on("value", function (s) { cb(s.val()); }, function () { if (onErro) onErro(); });
  }
  function agora() { return EXEMPLO ? Date.now() : firebase.database.ServerValue.TIMESTAMP; }
  function novaChave() {
    if (EXEMPLO) return "ex" + Date.now() + Math.floor(Math.random() * 1e6);
    return firebase.database().ref("almoxarifado/movimentos").push().key;
  }
  function gravar(obj) {
    if (EXEMPLO) {
      Object.keys(obj).forEach(function (k) {
        var p = k.split("/").slice(1), o = mem;
        for (var i = 0; i < p.length - 1; i++) { if (o[p[i]] == null || typeof o[p[i]] !== "object") o[p[i]] = {}; o = o[p[i]]; }
        if (obj[k] === null) delete o[p[p.length - 1]]; else o[p[p.length - 1]] = obj[k];
      });
      itens = mem.itens; movs = mem.movimentos; pintar();
      return Promise.resolve();
    }
    return firebase.database().ref().update(obj);
  }
  function quem() {
    var s = HGI.sessao || {};
    return { uid: EXEMPLO ? "exemplo" : s.uid, nome: meuNome || s.nome || s.email || "Usuário" };
  }

  /* ---------- combobox com busca ---------- */
  var comboAberto = null;
  function comboHtml(campo, rotulo, ph, extra) {
    extra = extra || {};
    var idc = "cb-" + campo + (extra.sufixo ? "-" + extra.sufixo : "");
    return '<div class="cb' + (extra.cls ? " " + extra.cls : "") + '" data-campo="' + campo + '">' +
      '<label for="' + idc + '">' + esc(rotulo) + (extra.obrig ? ' <i class="obrig">*</i>' : "") + "</label>" +
      '<div class="cb-caixa"><input id="' + idc + '" autocomplete="off" autocapitalize="sentences" spellcheck="false" maxlength="' + (extra.max || 120) + '" placeholder="' + esc(ph || "") + '"' + (extra.mode ? ' inputmode="' + extra.mode + '"' : "") + ">" +
      '<button type="button" class="cb-seta" tabindex="-1" aria-label="Abrir lista">▾</button></div>' +
      '<ul class="cb-lista" role="listbox" hidden></ul></div>';
  }
  /* fonte(campo) devolve [{v, rot, sub}] e se aceita novo */
  var fontes = {};
  function abrirCombo(div, mostrarTudo) {
    if (comboAberto && comboAberto !== div) fecharCombo(comboAberto);
    comboAberto = div;
    var inp = div.querySelector("input");
    if (inp.disabled) return;
    var f = fontes[div.getAttribute("data-campo")] || { opts: function () { return []; }, novo: true };
    var todos = f.opts();
    var q = mostrarTudo ? "" : A.norm(inp.value);
    var lst = todos.filter(function (o) { return !q || A.norm(o.v + " " + (o.rot || "") + " " + (o.sub || "")).indexOf(q) >= 0; });
    var ul = div.querySelector(".cb-lista");
    var h = "";
    lst.slice(0, 80).forEach(function (o, i) {
      h += '<li role="option" data-i="' + i + '"' + (A.norm(o.v) === A.norm(inp.value) ? ' class="sel"' : "") + "><b>" + esc(o.rot || o.v) + "</b>" + (o.sub ? "<small>" + esc(o.sub) + "</small>" : "") + "</li>";
    });
    if (!lst.length) h += '<li class="vazio">' + (todos.length ? "Nada encontrado com esse texto" : "Ainda não há nada lançado nesta coluna") + "</li>";
    var txt = A.limpar(inp.value);
    var existe = todos.some(function (o) { return A.norm(o.v) === A.norm(txt); });
    if (f.novo) {
      h += '<li class="novo" data-novo="1">' + (txt && !existe ? "+ lançar novo: <b>" + esc(txt) + "</b>" : "+ lançar novo (digite o nome)") + "</li>";
    }
    ul.innerHTML = h;
    ul._lst = lst;
    ul.hidden = false;
    div.classList.add("aberto");
    var corpo = div.closest(".ax-form-corpo");
    if (corpo) {
      var lr = ul.getBoundingClientRect();
      var cr = corpo.getBoundingClientRect();
      if (lr.bottom > cr.bottom - 8) corpo.scrollTop += (lr.bottom - cr.bottom + 16);
    }
  }
  function fecharCombo(div) {
    if (!div) return;
    var ul = div.querySelector(".cb-lista");
    ul.hidden = true;
    div.classList.remove("aberto");
    if (comboAberto === div) comboAberto = null;
  }
  function escolher(div, o) {
    var inp = div.querySelector("input");
    inp.value = o.v;
    fecharCombo(div);
    var f = fontes[div.getAttribute("data-campo")];
    if (f && f.aoEscolher) f.aoEscolher(o, div);
    inp.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function ligarCombos(raiz) {
    raiz.querySelectorAll(".cb").forEach(function (div) {
      var inp = div.querySelector("input");
      inp.addEventListener("focus", function () { abrirCombo(div, true); });
      inp.addEventListener("input", function () { abrirCombo(div, false); });
      inp.addEventListener("keydown", function (e) {
        var ul = div.querySelector(".cb-lista");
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
      div.querySelector(".cb-seta").addEventListener("mousedown", function (e) {
        e.preventDefault();
        if (div.classList.contains("aberto")) fecharCombo(div); else { inp.focus(); abrirCombo(div, true); }
      });
      div.querySelector(".cb-lista").addEventListener("mousedown", function (e) {
        e.preventDefault();
        var li = e.target.closest("li");
        if (li) clicarLi(div, li);
      });
    });
  }
  function clicarLi(div, li) {
    var inp = div.querySelector("input");
    if (li.hasAttribute("data-novo")) {
      var f = fontes[div.getAttribute("data-campo")];
      fecharCombo(div);
      if (f && f.aoNovo) f.aoNovo();
      inp.focus();
      if (!A.limpar(inp.value)) { inp.placeholder = "Digite o novo nome"; }
      setTimeout(function () { fecharCombo(div); }, 0);
      return;
    }
    if (li.hasAttribute("data-i")) escolher(div, div.querySelector(".cb-lista")._lst[+li.getAttribute("data-i")]);
  }
  document.addEventListener("mousedown", function (e) {
    if (comboAberto && !comboAberto.contains(e.target)) fecharCombo(comboAberto);
  });
  document.addEventListener("focusin", function (e) {
    if (comboAberto && !comboAberto.contains(e.target)) fecharCombo(comboAberto);
  });

  function opcoesCampo(campo, base) {
    return A.opcoes(itens, movs, campo, base).map(function (v) { return { v: v }; });
  }
  function opcoesItens(soComSaldo) {
    var s = A.saldos(itens, movs);
    return Object.keys(s).map(function (c) { return s[c]; })
      .filter(function (o) { return !soComSaldo || o.saldo > 0; })
      .sort(function (a, b) { return A.norm(a.produto) < A.norm(b.produto) ? -1 : 1; })
      .map(function (o) {
        return { v: o.codigo, rot: o.codigo + " · " + o.produto + (o.marca ? " · " + o.marca : ""), sub: "Saldo " + A.fmtQtd(o.saldo) + " " + (o.unidade || "") + (o.categoria ? " · " + o.categoria : ""), item: o };
      });
  }

  /* Lê quantidade, unitário, IPI e alíquota digitados, sem arredondar. Resolve o ponto ambíguo ("1.500") pela vírgula das outras colunas. */
  function lerNumerosForm(form) {
    var g = function (sel) { var i = form.querySelector(sel); return i ? String(i.value || "").trim() : ""; };
    var brutos = { q: g("#ax-qtd"), u: g("#ax-vu"), ipi: g("#ax-ipi"), aliq: g("#ax-ipi-aliq") };
    var virg = Object.keys(brutos).some(function (k) { return A.D.virgulaDecimal(brutos[k]); });
    var out = { virg: virg };
    Object.keys(brutos).forEach(function (k) {
      var b = brutos[k];
      if (!b) { out[k] = null; out[k + "Invalido"] = false; return; }
      var r = A.D.ler(b, { virgulaDecimal: virg });
      out[k] = r ? Object.assign({ bruto: b }, r) : null;
      out[k + "Invalido"] = !r;
    });
    return out;
  }
  function hojeSP() { return A.diaSP(Date.now()); }
  /* Mesma leitura, mas numa linha de item da nota (seletores por classe). */
  function lerNumerosLinha(li) {
    var g = function (sel) { var i = li.querySelector(sel); return i ? String(i.value || "").trim() : ""; };
    var brutos = { q: g(".ni-qtd"), u: g(".ni-vu"), ipi: g(".ni-ipi"), aliq: g(".ni-aliq") };
    var virg = Object.keys(brutos).some(function (k) { return A.D.virgulaDecimal(brutos[k]); });
    var out = { virg: virg };
    Object.keys(brutos).forEach(function (k) {
      var b = brutos[k];
      if (!b) { out[k] = null; out[k + "Invalido"] = false; return; }
      var r = A.D.ler(b, { virgulaDecimal: virg });
      out[k] = r ? Object.assign({ bruto: b }, r) : null;
      out[k + "Invalido"] = !r;
    });
    return out;
  }
  function cbLinha(li, campo) { var i = li.querySelector('.cb[data-campo="' + campo + '"] input'); return i ? A.limpar(i.value) : ""; }

  /* ---------- tipo de documento: nota fiscal, cupom fiscal ou recibo (pedido do Márcio, 10/12/2026 14h22) ---------- */
  function tiposDocOpcoes(sel) {
    return Object.keys(A.TIPOS_DOC).map(function (k) { return '<option value="' + k + '"' + (k === sel ? " selected" : "") + ">" + esc(A.TIPOS_DOC[k].nome) + "</option>"; }).join("");
  }
  var RODAPE_DOC = { nota: "Total da nota", cupom: "Total do cupom", recibo: "Total do recibo" };
  /* Ajusta rótulos e campos do cabeçalho ao tipo escolhido (série só para NF; recibo com número opcional). */
  function aplicarTipoDoc(raiz) {
    var sel = raiz.querySelector("#ax-tipodoc");
    var td = A.tipoDocDe(sel ? sel.value : "nota");
    var nfc = raiz.querySelector('.cb[data-campo="nf"]');
    if (nfc) {
      nfc.querySelector("label").innerHTML = esc(td.numero) + (td.obrigNumero ? ' <i class="obrig">*</i>' : ' <small class="opc">(opcional)</small>');
      nfc.querySelector("input").placeholder = td.numero.replace("Nº", "Número") + (td.obrigNumero ? "" : ", se tiver");
    }
    var sc = raiz.querySelector('.cb[data-campo="nfSerie"]');
    if (sc) { sc.hidden = !td.serie; if (!td.serie) sc.querySelector("input").value = ""; }
    var er = raiz.querySelector("#ax-emissao-rot"); if (er) er.textContent = td.emissao;
    var tt = raiz.querySelector("#ax-doc-tit"); if (tt) tt.textContent = "Dados do " + (td.id === "nota" ? "documento · nota fiscal" : td.id === "cupom" ? "documento · cupom fiscal" : "documento · recibo");
    var n = raiz.querySelector("#ax-nota-total .ax-nota-tit"); if (n) n.firstChild.textContent = RODAPE_DOC[td.id] + " · ";
    return td;
  }

  /* ---------- lançamento por nota (pedido do Márcio, 10/12/2026 10h44): cabeçalho da NF + vários itens ---------- */
  var notaSeq = 0;
  function linhaNotaHtml(n) {
    var sx = "n" + n;
    var h = '<div class="ax-nitem" data-n="' + n + '">';
    h += '<div class="ax-nitem-cab"><b class="ni-tit">Item ' + n + '</b><button type="button" class="ni-rm" data-rm-item aria-label="Remover item">× Remover item</button></div>';
    h += '<div class="ax-nitem-grid">';
    h += comboHtml("codigo", "Código (8 dígitos)", "Automático no item novo", { mode: "numeric", max: 8, sufixo: sx });
    h += comboHtml("produto", "Produto", "Ex.: fio flexível 2,5 mm", { obrig: true, sufixo: sx });
    h += comboHtml("marca", "Marca", "Marca do produto", { max: 80, sufixo: sx });
    h += comboHtml("categoria", "Categoria", "Elétrico, hidráulico, gás, QDC", { obrig: true, max: 40, sufixo: sx });
    h += comboHtml("unidade", "Unidade", "un, m, rolo…", { obrig: true, max: 12, sufixo: sx });
    h += '<p class="ax-cod-info ni-info">Item novo: o código de 8 dígitos é criado ao salvar.</p>';
    h += '<label><span>Quantidade <i class="obrig">*</i></span><input class="ni-qtd" inputmode="decimal" autocomplete="off" placeholder="0"></label>';
    h += '<label><span>Valor unitário (R$) <i class="obrig">*</i></span><input class="ni-vu" inputmode="decimal" autocomplete="off" placeholder="Ex.: 3,14159"></label>';
    h += '<label><span>IPI do item (R$)</span><input class="ni-ipi" inputmode="decimal" autocomplete="off" placeholder="0,00 — em branco se não houver"></label>';
    h += '<label><span>Alíquota IPI (%)</span><input class="ni-aliq" inputmode="decimal" autocomplete="off" placeholder="Opcional"></label>';
    h += comboHtml("obra", "Obra", "Opcional", { sufixo: sx });
    h += comboHtml("observacao", "Observação", "Opcional", { max: 300, sufixo: sx });
    h += '<div class="ni-total">Total do item: —</div>';
    h += "</div></div>";
    return h;
  }
  function abrirNota(codigo) {
    if (folha) folha.remove();
    folha = document.createElement("div");
    folha.className = "ax-folha";
    folha.setAttribute("role", "dialog");
    folha.setAttribute("aria-modal", "true");
    var hoje = hojeSP();
    var h = '<form class="ax-form f-entrada f-nota" novalidate>';
    h += '<div class="ax-form-cab"><h2>Lançar nota <span>entrada no estoque · vários itens na mesma NF</span></h2><button type="button" class="ax-x" data-fechar aria-label="Fechar">×</button></div>';
    h += '<div class="ax-form-corpo">';
    h += '<div class="ax-nota-cab"><p class="ax-nota-tit" id="ax-doc-tit">Dados da nota</p>';
    h += '<label class="ax-tipodoc"><span>Tipo de documento</span><select id="ax-tipodoc">' + tiposDocOpcoes("nota") + '</select></label>';
    h += '<div class="ax-nf-linha">';
    h += comboHtml("nf", "Nº da NF", "Número da NF", { max: 20 });
    h += comboHtml("nfSerie", "Série", "Série da NF", { max: 8 });
    h += '<label><span id="ax-emissao-rot">Emissão da NF</span><input id="ax-nf-emissao" type="date" autocomplete="off"></label>';
    h += '</div>';
    h += '<div class="ax-cheg"><label><span>Data de chegada na fábrica</span><input id="ax-chegada" type="date" autocomplete="off" value="' + esc(hoje) + '" max="' + esc(hoje) + '"></label>' +
      '<small>Já vem com hoje; pode mudar se o material chegou antes. A data e hora do lançamento é gravada automaticamente.</small></div>';
    h += "</div>";
    h += '<div class="ax-nitens" id="ax-nitens"></div>';
    h += '<button type="button" class="btn sec ax-add-item" id="ax-add-item">+ Adicionar item</button>';
    h += '<div class="ax-total ax-nota-total" id="ax-nota-total">Total da nota: —</div>';
    h += '<p class="ax-resp">Responsável: <b>' + esc(quem().nome) + "</b> · data e hora gravadas na hora de salvar (horário de Brasília) · todos os itens da nota são gravados juntos</p>";
    h += "</div>";
    h += '<div class="ax-form-pe"><p class="hgi-erro" id="ax-erro" role="alert"></p><button type="button" class="btn sec" data-fechar>Cancelar</button><button type="submit" class="btn ok">Salvar nota</button></div>';
    h += "</form>";
    folha.innerHTML = h;
    document.body.appendChild(folha);
    document.body.classList.add("ax-travado");
    var form = folha.querySelector("form");
    var lista = folha.querySelector("#ax-nitens");

    function renumerar() {
      var ls = lista.querySelectorAll(".ax-nitem");
      ls.forEach(function (li, i) {
        li.querySelector(".ni-tit").textContent = "Item " + (i + 1);
        li.querySelector("[data-rm-item]").hidden = ls.length < 2;
      });
    }
    function addLinha() {
      notaSeq++;
      var d = document.createElement("div");
      d.innerHTML = linhaNotaHtml(notaSeq);
      var li = d.firstChild;
      lista.appendChild(li);
      ligarCombos(li);
      renumerar();
      return li;
    }
    function conferirLinha(li) {
      var it = A.acharItem(itens, cbLinha(li, "produto"), cbLinha(li, "marca"), cbLinha(li, "unidade"));
      var info = li.querySelector(".ni-info");
      var ci = li.querySelector('.cb[data-campo="codigo"] input');
      var cat = li.querySelector('.cb[data-campo="categoria"] input');
      if (it) {
        ci.value = it.codigo; ci.disabled = true; ci.closest(".cb").classList.add("travado");
        if (it.categoria) { cat.value = it.categoria; cat.disabled = true; cat.closest(".cb").classList.add("travado"); }
        var s = A.saldos(itens, movs)[it.codigo] || {};
        info.innerHTML = "Item já cadastrado · código <b>" + esc(it.codigo) + "</b> · saldo atual " + esc(A.fmtQtd(s.saldoEx || s.saldo || 0)) + " " + esc(it.unidade || "");
        info.className = "ax-cod-info ni-info existe";
      } else {
        if (ci.disabled) { ci.value = ""; ci.disabled = false; ci.closest(".cb").classList.remove("travado"); cat.disabled = false; cat.closest(".cb").classList.remove("travado"); }
        info.textContent = cbLinha(li, "produto") ? "Item novo (produto + marca + unidade). O código de 8 dígitos é criado ao salvar." : "Item novo: o código de 8 dígitos é criado ao salvar.";
        info.className = "ax-cod-info ni-info";
      }
    }
    function totalLinha(li) {
      var c = lerNumerosLinha(li);
      var el = li.querySelector(".ni-total");
      if (!c.q || !c.u) { el.textContent = "Total do item: —"; return null; }
      var tot = A.D.mul(c.q.f, c.u.f);
      var ipi = c.ipi ? c.ipi.f : (c.aliq ? A.D.div(A.D.mul(tot, c.aliq.f), A.D.parse(100)) : A.D.zero());
      el.innerHTML = "Total do item: <b>" + esc(A.fmtExatoRS(tot)) + "</b>" + (A.D.cmp(ipi, A.D.zero()) !== 0 ? " · IPI <b>" + esc(A.fmtExatoRS(ipi)) + "</b> · com IPI <b>" + esc(A.fmtExatoRS(A.D.add(tot, ipi))) + "</b>" : "") +
        '<small>' + esc(c.q.txt) + " × " + esc(c.u.txt) + "</small>";
      return { tot: tot, ipi: ipi };
    }
    function totalNota() {
      var z = A.D.zero(), sem = z, ipi = z, n = 0, falta = 0;
      lista.querySelectorAll(".ax-nitem").forEach(function (li) {
        n++;
        var r = totalLinha(li);
        if (!r) { falta++; return; }
        sem = A.D.add(sem, r.tot); ipi = A.D.add(ipi, r.ipi);
      });
      var el = folha.querySelector("#ax-nota-total");
      var com = A.D.add(sem, ipi);
      var tsel = folha.querySelector("#ax-tipodoc");
      el.innerHTML = '<p class="ax-nota-tit"><span>' + RODAPE_DOC[A.tipoDocId(tsel ? tsel.value : "nota")] + " · </span>" + n + (n === 1 ? " item" : " itens") + "</p>" +
        '<div class="ax-tot-l"><span>Soma sem IPI</span><b>' + esc(A.fmtExatoRS(sem)) + "</b></div>" +
        '<div class="ax-tot-l"><span>IPI</span><b>' + esc(A.fmtExatoRS(ipi)) + "</b></div>" +
        '<div class="ax-tot-l forte"><span>Total com IPI</span><b>' + esc(A.fmtExatoRS(com)) + "</b></div>" +
        (A.exatoDifere(com) ? '<small class="ax-tot-conta">em R$ com 2 casas: ' + esc(A.fmtRS(com)) + "</small>" : "") +
        (falta ? '<small class="ax-tot-aviso">' + falta + (falta === 1 ? " item sem quantidade ou unitário" : " itens sem quantidade ou unitário") + " (não somado" + (falta === 1 ? "" : "s") + ")</small>" : "");
    }
    fontes = {
      codigo: { novo: false, opts: function () { return opcoesItens(false); }, aoEscolher: function (o, div) {
        var li = div.closest(".ax-nitem"); if (!li) return;
        var it = o.item;
        ["produto", "marca", "unidade"].forEach(function (c) { var i = li.querySelector('.cb[data-campo="' + c + '"] input'); if (i) i.value = it[c] || ""; });
        conferirLinha(li);
      } },
      produto: { novo: true, opts: function () { return opcoesCampo("produto"); } },
      marca: { novo: true, opts: function () { return opcoesCampo("marca"); } },
      categoria: { novo: true, opts: function () { return opcoesCampo("categoria", A.CATEGORIAS_BASE); } },
      unidade: { novo: true, opts: function () { return opcoesCampo("unidade", A.UNIDADES_BASE); } },
      obra: { novo: true, opts: function () { return opcoesCampo("obra"); } },
      observacao: { novo: true, opts: function () { return opcoesCampo("observacao"); } },
      nf: { novo: true, opts: function () { return opcoesCampo("nf"); }, aoEscolher: function (o) {
        var l = Object.keys(movs || {}).map(function (id) { return movs[id]; }).filter(function (m) { return m && A.norm(m.nf) === A.norm(o.v); });
        var last = l.sort(function (a, b) { return (b.em || 0) - (a.em || 0); })[0];
        if (!last) return;
        var se = folha.querySelector('.cb[data-campo="nfSerie"] input'); if (last.nfSerie && se && !se.value) se.value = last.nfSerie;
        var emi = folha.querySelector("#ax-nf-emissao"); if (last.nfEmissao && emi && !emi.value) emi.value = last.nfEmissao;
      } },
      nfSerie: { novo: true, opts: function () { return opcoesCampo("nfSerie"); } }
    };
    ligarCombos(folha);
    var selTipo = folha.querySelector("#ax-tipodoc");
    selTipo.addEventListener("change", function () { aplicarTipoDoc(folha); totalNota(); });
    var l0 = addLinha();
    if (codigo && itens && itens[codigo]) {
      var it0 = itens[codigo];
      ["produto", "marca", "unidade"].forEach(function (c) { var i = l0.querySelector('.cb[data-campo="' + c + '"] input'); if (i) i.value = it0[c] || ""; });
      conferirLinha(l0);
    }
    aplicarTipoDoc(folha);
    folha.addEventListener("input", function (e) {
      var li = e.target.closest(".ax-nitem");
      if (li) {
        var cb = e.target.closest(".cb");
        if (cb && ["produto", "marca", "unidade"].indexOf(cb.getAttribute("data-campo")) >= 0) conferirLinha(li);
        totalNota();
      }
    });
    folha.addEventListener("change", function (e) { if (e.target.closest(".ax-nitem")) totalNota(); });
    folha.addEventListener("click", function (e) {
      if (e.target === folha || e.target.closest("[data-fechar]")) { fecharForm(); return; }
      if (e.target.closest("#ax-add-item")) {
        var li = addLinha();
        totalNota();
        li.scrollIntoView({ block: "nearest", behavior: "smooth" });
        var p = li.querySelector('.cb[data-campo="produto"] input');
        if (p && window.innerWidth > 700) p.focus();
        return;
      }
      var rm = e.target.closest("[data-rm-item]");
      if (rm) {
        var l = rm.closest(".ax-nitem");
        if (lista.querySelectorAll(".ax-nitem").length > 1) { l.remove(); renumerar(); totalNota(); }
      }
    });
    folha.addEventListener("keydown", function (e) { if (e.key === "Escape" && !comboAberto) fecharForm(); });
    form.addEventListener("submit", function (e) { e.preventDefault(); salvarNota(form); });
    totalNota();
  }
  /* ---------- formulário (folha) ---------- */
  var folha = null;
  function abrirForm(tipo, codigo) {
    if (tipo === "entrada") return abrirNota(codigo);
    if (folha) folha.remove();
    var entrada = tipo === "entrada";
    folha = document.createElement("div");
    folha.className = "ax-folha";
    folha.setAttribute("role", "dialog");
    folha.setAttribute("aria-modal", "true");
    var h = '<form class="ax-form ' + (entrada ? "f-entrada" : "f-saida") + '" novalidate>';
    h += '<div class="ax-form-cab"><h2>' + (entrada ? "Incluir item <span>entrada no estoque</span>" : "Excluir item <span>retirada / saída do estoque</span>") + '</h2><button type="button" class="ax-x" data-fechar aria-label="Fechar">×</button></div>';
    h += '<div class="ax-form-corpo">';
    if (entrada) {
      h += comboHtml("codigo", "Código (8 dígitos)", "Automático no item novo", { mode: "numeric", max: 8, cls: "meio" });
      h += '<p class="ax-cod-info" id="ax-cod-info">Item novo: o código de 8 dígitos é criado ao salvar.</p>';
      h += comboHtml("produto", "Produto", "Ex.: fio flexível 2,5 mm", { obrig: true });
      h += comboHtml("marca", "Marca", "Marca do produto", { cls: "meio", max: 80 });
      h += comboHtml("categoria", "Categoria", "Elétrico, hidráulico, gás, QDC", { obrig: true, cls: "meio", max: 40 });
      h += comboHtml("unidade", "Unidade", "un, m, rolo…", { obrig: true, cls: "meio", max: 12 });
    } else {
      h += comboHtml("item", "Item (código ou produto)", "Digite o código ou o nome", { obrig: true });
      h += '<p class="ax-cod-info" id="ax-cod-info">Escolha o item na lista. Só aparecem itens com saldo.</p>';
    }
    h += '<label class="meio ax-qtd"><span>Quantidade <i class="obrig">*</i></span><input id="ax-qtd" inputmode="decimal" autocomplete="off" placeholder="0"></label>';
    h += comboHtml("obra", "Obra", entrada ? "Opcional na entrada" : "Para qual obra vai", { obrig: !entrada, cls: "meio" });
    h += '<div class="ax-nf-linha">';
    h += comboHtml("nf", "Nota fiscal", "Número da NF", { max: 20 });
    h += comboHtml("nfSerie", "Série", "Série da NF", { max: 8 });
    h += '<label><span>Emissão da NF</span><input id="ax-nf-emissao" type="date" autocomplete="off"></label>';
    h += '</div>';
    h += '<label class="meio ax-qtd"><span>Valor unitário (R$)' + (entrada ? ' <i class="obrig">*</i>' : "") + '</span><input id="ax-vu" inputmode="decimal" autocomplete="off" placeholder="Ex.: 3,14159"></label>';
    h += '<div class="ax-cheg meio"><label><span>' + (entrada ? "Data de chegada na fábrica" : "Data da retirada") + '</span><input id="ax-chegada" type="date" autocomplete="off" value="' + esc(A.diaSP(Date.now())) + '" max="' + esc(A.diaSP(Date.now())) + '"></label>' +
      '<small>Já vem com hoje; pode mudar se ' + (entrada ? "o material chegou antes" : "a retirada foi antes") + '. A data e hora do lançamento é gravada automaticamente.</small></div>';
    if (entrada) {
      h += '<div class="ax-ipi-linha">';
      h += '<label><span>IPI da NF (R$)</span><input id="ax-ipi" inputmode="decimal" autocomplete="off" placeholder="0,00 — em branco se não houver"></label>';
      h += '<label><span>Alíquota IPI (%)</span><input id="ax-ipi-aliq" inputmode="decimal" autocomplete="off" placeholder="Opcional"></label>';
      h += '<p class="ax-ipi-dica">IPI é o imposto destacado à parte na nota. Informe o valor em R$ do IPI deste item (como vem na linha da NF). Se souber só a alíquota, digite a % e o valor é calculado.</p>';
      h += '</div>';
    }
    h += '<div class="ax-total" id="ax-total">Total: —</div>';
    h += comboHtml("observacao", "Observação", "Opcional", { max: 300 });
    h += '<p class="ax-resp">Responsável: <b>' + esc(quem().nome) + "</b> · data e hora gravadas na hora de salvar (horário de Brasília)</p>";
    h += "</div>";
    h += '<div class="ax-form-pe"><p class="hgi-erro" id="ax-erro" role="alert"></p><button type="button" class="btn sec" data-fechar>Cancelar</button><button type="submit" class="btn ' + (entrada ? "ok" : "sai") + '">' + (entrada ? "Salvar entrada" : "Salvar retirada") + "</button></div>";
    h += "</form>";
    folha.innerHTML = h;
    document.body.appendChild(folha);
    document.body.classList.add("ax-travado");
    var form = folha.querySelector("form");
    var info = folha.querySelector("#ax-cod-info");
    var val = function (c) { var i = folha.querySelector('.cb[data-campo="' + c + '"] input'); return i ? A.limpar(i.value) : ""; };
    var setv = function (c, v, travar) {
      var i = folha.querySelector('.cb[data-campo="' + c + '"] input');
      if (!i) return;
      i.value = v || "";
      if (travar !== undefined) { i.disabled = !!travar; i.closest(".cb").classList.toggle("travado", !!travar); }
    };
    var itemSaida = null;

    function conferirItem() {
      if (!entrada) return;
      var it = A.acharItem(itens, val("produto"), val("marca"), val("unidade"));
      var s = A.saldos(itens, movs);
      if (it) {
        setv("codigo", it.codigo, true);
        setv("categoria", it.categoria, true);
        info.innerHTML = "Item já cadastrado · código <b>" + esc(it.codigo) + "</b> · saldo atual " + A.fmtQtd((s[it.codigo] || {}).saldo || 0) + " " + esc(it.unidade || "");
        info.className = "ax-cod-info existe";
      } else {
        var ci = folha.querySelector('.cb[data-campo="codigo"] input');
        if (ci.disabled) { setv("codigo", "", false); setv("categoria", val("categoria"), false); }
        info.textContent = val("produto") ? "Item novo (produto + marca + unidade). O código de 8 dígitos é criado ao salvar." : "Item novo: o código de 8 dígitos é criado ao salvar.";
        info.className = "ax-cod-info";
      }
    }
    fontes = {
      codigo: { novo: false, opts: function () { return opcoesItens(false); }, aoEscolher: function (o) {
        var it = o.item; setv("produto", it.produto); setv("marca", it.marca); setv("unidade", it.unidade); conferirItem();
      } },
      item: { novo: false, opts: function () { return opcoesItens(true); }, aoEscolher: function (o) {
        itemSaida = o.item;
        info.innerHTML = "<b>" + esc(o.item.produto) + "</b>" + (o.item.marca ? " · " + esc(o.item.marca) : "") + " · código " + esc(o.item.codigo) + " · saldo <b>" + A.fmtQtd(o.item.saldo) + " " + esc(o.item.unidade || "") + "</b>";
        info.className = "ax-cod-info existe";
      } },
      produto: { novo: true, opts: function () { return opcoesCampo("produto"); }, aoEscolher: conferirItem },
      marca: { novo: true, opts: function () { return opcoesCampo("marca"); }, aoEscolher: conferirItem },
      categoria: { novo: true, opts: function () { return opcoesCampo("categoria", A.CATEGORIAS_BASE); } },
      unidade: { novo: true, opts: function () { return opcoesCampo("unidade", A.UNIDADES_BASE); }, aoEscolher: conferirItem },
      obra: { novo: true, opts: function () { return opcoesCampo("obra"); } },
      nf: { novo: true, opts: function () { return opcoesCampo("nf"); }, aoEscolher: function (o) {
        var lista = Object.keys(movs || {}).map(function (id) { return movs[id]; }).filter(function (m) { return m && A.norm(m.nf) === A.norm(o.v); });
        var last = lista.sort(function (a, b) { return (b.em || 0) - (a.em || 0); })[0];
        if (!last) return;
        if (last.nfSerie) setv("nfSerie", last.nfSerie);
        if (last.nfEmissao) { var emi = folha.querySelector("#ax-nf-emissao"); if (emi && !emi.value) emi.value = last.nfEmissao; }
      } },
      nfSerie: { novo: true, opts: function () { return opcoesCampo("nfSerie"); } },
      observacao: { novo: true, opts: function () { return opcoesCampo("observacao"); } }
    };
    ligarCombos(folha);
    function recalcTotal() {
      var el = folha.querySelector("#ax-total");
      var c = lerNumerosForm(form);
      if (!c.q || !c.u) { el.innerHTML = "Total: —"; return; }
      var tot = A.D.mul(c.q.f, c.u.f);
      var ipi = c.ipi ? c.ipi.f : null;
      if (!ipi && c.aliq) ipi = A.D.div(A.D.mul(tot, c.aliq.f), A.D.parse(100));
      var h = '<div class="ax-tot-l"><span>Total sem IPI</span><b>' + esc(A.fmtExatoRS(tot)) + "</b></div>";
      if (ipi) {
        h += '<div class="ax-tot-l"><span>IPI' + (!c.ipi && c.aliq ? " (" + esc(c.aliq.txt) + "%)" : "") + '</span><b>' + esc(A.fmtExatoRS(ipi)) + "</b></div>";
        h += '<div class="ax-tot-l forte"><span>Total com IPI</span><b>' + esc(A.fmtExatoRS(A.D.add(tot, ipi))) + "</b></div>";
      }
      h += '<small class="ax-tot-conta">' + esc(c.q.txt) + " × " + esc(c.u.txt) + (A.exatoDifere(tot) ? " · em R$ com 2 casas: " + esc(A.fmtRS(tot)) : "") + "</small>";
      var amb = [c.q, c.u, c.ipi, c.aliq].filter(function (x) { return x && x.ambiguo; });
      if (amb.length) h += '<small class="ax-tot-aviso">O ponto em "' + esc(amb.map(function (x) { return x.bruto; }).join('", "')) + '" foi lido como ' + (c.virg ? "separador de milhar (a outra coluna usa vírgula)" : "vírgula decimal") + ". Se não for isso, use vírgula para os centavos.</small>";
      el.innerHTML = h;
    }
    ["#ax-qtd", "#ax-vu", "#ax-ipi", "#ax-ipi-aliq"].forEach(function (sel) {
      var i = form.querySelector(sel);
      if (i) { i.addEventListener("input", recalcTotal); i.addEventListener("change", recalcTotal); }
    });
    ["produto", "marca", "unidade"].forEach(function (c) {
      var i = folha.querySelector('.cb[data-campo="' + c + '"] input');
      if (i) i.addEventListener("input", conferirItem);
    });
    var itemInp = folha.querySelector('.cb[data-campo="item"] input');
    if (itemInp) itemInp.addEventListener("input", function () { itemSaida = null; info.textContent = "Escolha o item na lista. Só aparecem itens com saldo."; info.className = "ax-cod-info"; });

    function preencherCusto(it) {
      var vu = form.querySelector("#ax-vu");
      if (!vu) return;
      if (it && it.custoMedio != null) {
        vu.value = "";
        vu.placeholder = "Em branco = custo médio";
        var hint = folha.querySelector("#ax-cod-info");
        if (hint && !entrada) hint.innerHTML = (hint.innerHTML || "") + " · custo médio <b>" + esc(it.custoMedioEx ? A.fmtMedioRS(it.custoMedioEx) : A.fmtMoeda(it.custoMedio)) + "</b> (pode editar)";
      } else if (!entrada) {
        vu.value = "";
        vu.placeholder = "Sem custo médio ainda — informe se souber";
      }
      recalcTotal();
    }
    var _aoItem = fontes.item && fontes.item.aoEscolher;
    if (fontes.item) fontes.item.aoEscolher = function (o) { if (_aoItem) _aoItem(o); preencherCusto(o.item); };
    if (codigo && itens && itens[codigo]) {
      var it0 = A.saldos(itens, movs)[codigo];
      if (entrada) { setv("produto", it0.produto); setv("marca", it0.marca); setv("unidade", it0.unidade); conferirItem(); }
      else if (it0.saldo > 0) { fontes.item.aoEscolher({ item: it0 }); setv("item", it0.codigo + " · " + it0.produto + (it0.marca ? " · " + it0.marca : "")); }
    }
    recalcTotal();
    folha.addEventListener("click", function (e) {
      if (e.target === folha || e.target.closest("[data-fechar]")) fecharForm();
    });
    folha.addEventListener("keydown", function (e) { if (e.key === "Escape" && !comboAberto) fecharForm(); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      salvar(entrada, val, itemSaida, form);
    });
    setTimeout(function () {
      var primeiro = folha.querySelector(codigo ? "#ax-qtd" : (entrada ? '.cb[data-campo="produto"] input' : '.cb[data-campo="item"] input'));
      if (primeiro && window.innerWidth > 700) primeiro.focus();
    }, 30);
  }
  function salvarNota(form) {
    var erro = form.querySelector("#ax-erro");
    var botao = form.querySelector('button[type="submit"]');
    erro.textContent = "";
    var falhar = function (m) { erro.textContent = m; };
    var eu = quem(), Z = A.D.zero();
    var cb = function (c) { var i = form.querySelector('.ax-nota-cab .cb[data-campo="' + c + '"] input'); return i ? A.limpar(i.value) : ""; };
    var tipoDoc = A.tipoDocId(form.querySelector("#ax-tipodoc").value);
    var td = A.TIPOS_DOC[tipoDoc];
    var nf = A.limparNf(cb("nf"));
    if (!nf && td.obrigNumero) return falhar("Informe " + td.numero.replace("Nº do ", "o número do ").replace("Nº da ", "o número da ") + ".");
    var nfSerie = td.serie ? A.limpar(cb("nfSerie")) : "";
    var nfEmissao = (form.querySelector("#ax-nf-emissao").value || "").trim();
    if (nfEmissao && !/^\d{4}-\d{2}-\d{2}$/.test(nfEmissao)) return falhar("Data de emissão inválida.");
    var chegada = (form.querySelector("#ax-chegada").value || "").trim() || hojeSP();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(chegada)) return falhar("Data de chegada inválida.");
    if (chegada > hojeSP()) return falhar("A data de chegada não pode ser no futuro.");
    var lis = Array.prototype.slice.call(form.querySelectorAll(".ax-nitem"));
    if (!lis.length) return falhar("Adicione pelo menos um item.");
    var linhas = [];
    for (var k = 0; k < lis.length; k++) {
      var li = lis[k], n = k + 1, pre = "Item " + n + ": ";
      var produto = cbLinha(li, "produto"), marca = cbLinha(li, "marca"), unidade = cbLinha(li, "unidade"), categoria = cbLinha(li, "categoria");
      if (!produto) return falhar(pre + "informe o produto.");
      if (!categoria) return falhar(pre + "informe a categoria.");
      if (!unidade) return falhar(pre + "informe a unidade.");
      var c = lerNumerosLinha(li);
      if (c.qInvalido) return falhar(pre + "quantidade inválida. Use só números, com vírgula ou ponto para os decimais (ex.: 2,5).");
      if (!c.q || A.D.cmp(c.q.f, Z) <= 0) return falhar(pre + "informe a quantidade (maior que zero).");
      if (c.uInvalido) return falhar(pre + "valor unitário inválido. Use só números, com vírgula ou ponto para os decimais (ex.: 3,14159).");
      if (!c.u) return falhar(pre + "informe o valor unitário em R$.");
      if (A.D.cmp(c.u.f, Z) < 0) return falhar(pre + "o valor unitário não pode ser negativo.");
      if (c.ipiInvalido) return falhar(pre + "IPI inválido (ex.: 12,34).");
      if (c.ipi && A.D.cmp(c.ipi.f, Z) < 0) return falhar(pre + "o IPI não pode ser negativo.");
      if (c.aliqInvalido) return falhar(pre + "alíquota do IPI inválida (ex.: 5 ou 3,25).");
      if (c.aliq && (A.D.cmp(c.aliq.f, Z) < 0 || A.D.cmp(c.aliq.f, A.D.parse(100)) > 0)) return falhar(pre + "a alíquota do IPI deve ficar entre 0 e 100%.");
      linhas.push({ produto: produto, marca: marca, unidade: unidade, categoria: categoria, c: c, obra: cbLinha(li, "obra"), observacao: cbLinha(li, "observacao") });
    }
    var notaId = novaChave(); // identifica os itens lançados juntos nesta nota (não agrupa nada no banco)
    var tentar = function (t) {
      var up = {}, usados = Object.assign({}, itens || {});
      var novosPorChave = {};
      linhas.forEach(function (L, idx) {
        var it = A.acharItem(usados, L.produto, L.marca, L.unidade);
        var cod, produto = L.produto, marca = L.marca, unidade = L.unidade, categoria = L.categoria;
        if (it) { cod = it.codigo; categoria = it.categoria || categoria; produto = it.produto; marca = it.marca || ""; unidade = it.unidade; }
        else {
          var kk = A.chaveItem(produto, marca, unidade);
          if (novosPorChave[kk]) cod = novosPorChave[kk];
          else {
            cod = A.gerarCodigo(usados);
            usados[cod] = { codigo: cod, produto: produto, marca: marca, unidade: unidade, categoria: categoria };
            novosPorChave[kk] = cod;
            up["almoxarifado/itens/" + cod] = { codigo: cod, produto: produto, marca: marca, categoria: categoria, unidade: unidade, criadoEm: agora(), criadoPorUid: eu.uid, criadoPorNome: eu.nome };
          }
        }
        var c = L.c;
        var totEx = A.D.mul(c.q.f, c.u.f);
        var mov = { tipo: "entrada", codigo: cod, produto: produto, marca: marca, categoria: categoria, unidade: unidade,
          qtd: A.D.num(c.q.f), qtdTxt: c.q.txt, obra: L.obra, observacao: L.observacao, em: agora(), responsavelUid: eu.uid, responsavelNome: eu.nome,
          tipoDoc: tipoDoc, nf: nf, nfSerie: nfSerie, nfEmissao: nfEmissao, dataChegada: chegada,
          valorUnitario: A.D.num(c.u.f), valorUnitarioTxt: c.u.txt, valorTotal: A.D.num(totEx), valorTotalTxt: A.D.fmt(totEx, 0, false),
          notaId: notaId, notaItem: idx + 1 };
        var ipiEx = c.ipi ? c.ipi.f : (c.aliq ? A.D.div(A.D.mul(totEx, c.aliq.f), A.D.parse(100)) : null);
        if (ipiEx && A.D.cmp(ipiEx, Z) !== 0) { mov.ipi = A.D.num(ipiEx); mov.ipiTxt = c.ipi ? c.ipi.txt : A.D.fmt(ipiEx, 2, false, 6); }
        if (c.aliq) { mov.ipiAliquota = A.D.num(c.aliq.f); mov.ipiAliquotaTxt = c.aliq.txt; }
        up["almoxarifado/movimentos/" + novaChave()] = mov;
      });
      return gravar(up);
    };
    botao.disabled = true;
    botao.textContent = "Salvando…";
    var tentarRetry = function (t) {
      return tentar(t).catch(function (e) {
        if (t < 3 && String(e && (e.code || e.message)).indexOf("PERMISSION") >= 0) return tentarRetry(t + 1);
        throw e;
      });
    };
    tentarRetry(0).then(function () {
      fecharForm();
      aviso(td.nome + (nf ? " " + nf : "") + " salvo · " + linhas.length + (linhas.length === 1 ? " item" : " itens"));
    }).catch(function (e) {
      botao.disabled = false;
      botao.textContent = "Salvar nota";
      var c = String(e && (e.code || e.message) || "");
      falhar(c.indexOf("PERMISSION") >= 0 ? "Sem permissão para gravar com este usuário (ou código repetido). Nada foi gravado." : "Não foi possível salvar. Confira a internet e tente de novo. Nada foi gravado.");
    });
  }
  /* ---------- editar lançamento (pedido do Márcio, 10/12/2026 14h22) ----------
     Edita o lançamento no lugar e grava, no mesmo update, um registro de auditoria só acrescentado em
     /almoxarifado/edicoes (quem, quando, antes, depois, motivo). O extrato e o CSV mostram só os valores atuais:
     o histórico aparece na tela de edição e na aba "Edições" da diretoria. */
  function lerNumerosSel(form, sels) {
    var brutos = {};
    Object.keys(sels).forEach(function (k) { var i = form.querySelector(sels[k]); brutos[k] = i ? String(i.value || "").trim() : ""; });
    var virg = Object.keys(brutos).some(function (k) { return A.D.virgulaDecimal(brutos[k]); });
    var out = { virg: virg };
    Object.keys(brutos).forEach(function (k) {
      var b = brutos[k];
      if (!b) { out[k] = null; out[k + "Invalido"] = false; return; }
      var r = A.D.ler(b, { virgulaDecimal: virg });
      out[k] = r ? Object.assign({ bruto: b }, r) : null;
      out[k + "Invalido"] = !r;
    });
    return out;
  }
  function valorEdicao(chave, v) {
    if (v == null || v === "") return "—";
    if (chave === "tipoDoc") return A.tipoDocDe(v).nome;
    if (chave === "nfEmissao" || chave === "dataChegada") return A.dataBR(v) || v;
    if (/Txt$/.test(chave) && chave !== "ipiAliquotaTxt" && chave !== "qtdTxt") return "R$ " + v;
    if (chave === "ipiAliquotaTxt") return v + "%";
    return v;
  }
  function htmlHistorico(lista) {
    if (!lista.length) return '<p class="ax-hist-vazio">Este lançamento nunca foi editado.</p>';
    return lista.map(function (e) {
      var h = '<div class="ax-hist-item"><div class="ax-hist-cab"><b>' + esc(A.dataHoraSP(e.ts)) + "</b> · " + esc(e.nome || "—") + "</div>";
      Object.keys(e.depois || {}).forEach(function (k) {
        h += '<div class="ax-hist-linha"><span>' + esc(A.ROTULOS_EDICAO[k] || k) + "</span><s>" + esc(valorEdicao(k, (e.antes || {})[k])) + "</s> → <b>" + esc(valorEdicao(k, e.depois[k])) + "</b></div>";
      });
      return h + '<div class="ax-hist-motivo">Motivo: ' + esc(e.motivo || "") + "</div></div>";
    }).join("");
  }
  function carregarEdicoes() {
    if (EXEMPLO) { edicoes = mem.edicoes || {}; return Promise.resolve(edicoes); }
    return firebase.database().ref("almoxarifado/edicoes").once("value").then(function (sn) { edicoes = sn.val() || {}; return edicoes; });
  }
  function edicoesDe(id) {
    return Object.keys(edicoes || {}).map(function (k) { return Object.assign({ id: k }, edicoes[k]); })
      .filter(function (e) { return e.movimentoId === id; }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  }
  function abrirEdicao(id) {
    var orig = (movs || {})[id];
    if (!orig) return;
    if (folha) folha.remove();
    var entrada = orig.tipo === "entrada";
    var hoje = hojeSP();
    var qA = A.lerBanco(orig.qtdTxt, orig.qtd) || { txt: "" };
    var uA = A.lerBanco(orig.valorUnitarioTxt, orig.valorUnitario);
    var tL = entrada && typeof orig.valorTotalTxt === "string" && orig.valorTotalTxt.trim() ? A.D.ler(orig.valorTotalTxt) : null;
    var totTxt = "", totAuto = true;
    if (entrada) {
      var totCalc = uA && qA.f ? A.D.mul(qA.f, uA.f) : A.D.zero();
      if (tL) { totTxt = tL.txt; totAuto = A.D.cmp(tL.f, totCalc) === 0; } else totTxt = A.D.fmt(totCalc, 0, false);
    }
    var ipiA = A.lerBanco(orig.ipiTxt, orig.ipi);
    var alA = orig.ipiAliquotaTxt || (orig.ipiAliquota != null ? A.D.ler(orig.ipiAliquota).txt : "");
    var tipoA = A.tipoDocId(orig.tipoDoc);
    var grupo = A.grupoDoc(movs, id);
    var chA = orig.dataChegada || A.diaSP(orig.em);
    folha = document.createElement("div");
    folha.className = "ax-folha";
    folha.setAttribute("role", "dialog");
    folha.setAttribute("aria-modal", "true");
    var h = '<form class="ax-form f-edicao ' + (entrada ? "f-entrada" : "f-saida") + '" novalidate>';
    h += '<div class="ax-form-cab"><h2>Editar lançamento <span>' + (entrada ? "entrada" : "saída") + " · " + esc(orig.produto || "") + '</span></h2><button type="button" class="ax-x" data-fechar aria-label="Fechar">×</button></div>';
    h += '<div class="ax-form-corpo">';
    h += '<p class="ax-ed-info">Lançado em <b>' + esc(A.dataHoraSP(orig.em)) + "</b> por <b>" + esc(orig.responsavelNome || "—") + "</b>. A data e hora do lançamento e o responsável não mudam; toda edição fica registrada com o motivo.</p>";
    h += '<div class="ax-ed-grade">';
    h += comboHtml("codigo", "Produto (código)", "Código ou nome do produto", { mode: "numeric", max: 8, sufixo: "ed" });
    h += '<p class="ax-cod-info ed-prod-info" id="ed-prod-info"></p>';
    h += '<label><span>Quantidade <i class="obrig">*</i></span><input id="ed-qtd" inputmode="decimal" autocomplete="off" value="' + esc(qA.txt) + '"></label>';
    h += '<label><span>Valor unitário (R$)' + (entrada ? ' <i class="obrig">*</i>' : " <small class=\"opc\">(vazio = custo médio)</small>") + '</span><input id="ed-vu" inputmode="decimal" autocomplete="off" value="' + esc(uA ? uA.txt : "") + '"></label>';
    if (entrada) {
      h += '<label><span>Valor total (R$)</span><input id="ed-total" inputmode="decimal" autocomplete="off" value="' + esc(totTxt) + '" data-auto="' + (totAuto ? "1" : "0") + '"></label>';
      h += '<label><span>IPI do item (R$)</span><input id="ed-ipi" inputmode="decimal" autocomplete="off" value="' + esc(ipiA ? ipiA.txt : "") + '" placeholder="0,00 — em branco se não houver"></label>';
      h += '<label><span>Alíquota IPI (%)</span><input id="ed-aliq" inputmode="decimal" autocomplete="off" value="' + esc(alA) + '" placeholder="Opcional"></label>';
      h += '<div class="ed-calc"><button type="button" class="mini" id="ed-calc-tot">↺ total = qtd × unitário</button><button type="button" class="mini" id="ed-calc-ipi">↺ IPI pela alíquota</button></div>';
    }
    h += "</div>";
    h += '<div class="ax-total ed-resumo" id="ed-resumo">—</div>';
    h += '<div class="ax-nota-cab ax-ed-doc"><p class="ax-nota-tit">' + (entrada ? "Documento" : "Documento / romaneio") + "</p>";
    if (entrada) h += '<label class="ax-tipodoc"><span>Tipo de documento</span><select id="ax-tipodoc">' + tiposDocOpcoes(tipoA) + "</select></label>";
    h += '<div class="ax-nf-linha">';
    h += '<label class="ed-nf"><span id="ed-nf-rot">Número</span><input id="ed-nf" maxlength="20" autocomplete="off" value="' + esc(orig.nf || "") + '"></label>';
    h += '<label class="ed-serie"><span>Série</span><input id="ed-serie" maxlength="8" autocomplete="off" value="' + esc(orig.nfSerie || "") + '"></label>';
    h += '<label><span id="ax-emissao-rot">Emissão</span><input id="ed-emissao" type="date" autocomplete="off" value="' + esc(orig.nfEmissao || "") + '"></label>';
    h += "</div>";
    h += '<label class="ed-cheg"><span>' + (entrada ? "Data de chegada na fábrica" : "Data da retirada") + '</span><input id="ed-chegada" type="date" autocomplete="off" value="' + esc(chA) + '" max="' + esc(hoje) + '"></label>';
    if (grupo.length > 1) h += '<label class="ed-todos"><input type="checkbox" id="ed-todos"> <span>Aplicar tipo, número, série, emissão e chegada aos <b>' + grupo.length + " itens</b> deste documento</span></label>";
    h += "</div>";
    h += '<label class="ed-motivo"><span>Motivo da edição <i class="obrig">*</i></span><textarea id="ed-motivo" rows="2" maxlength="200" placeholder="Ex.: unitário digitado com 2 casas; conferido na NF"></textarea></label>';
    h += '<div class="ed-hist"><button type="button" class="btn sec" id="ed-hist-btn">Ver histórico de edições</button><div id="ed-hist-box" hidden></div></div>';
    h += "</div>";
    h += '<div class="ax-form-pe"><p class="hgi-erro" id="ax-erro" role="alert"></p><button type="button" class="btn sec" data-fechar>Cancelar</button><button type="submit" class="btn ok">Salvar edição</button></div>';
    h += "</form>";
    folha.innerHTML = h;
    document.body.appendChild(folha);
    document.body.classList.add("ax-travado");
    var form = folha.querySelector("form");
    var codIn = form.querySelector('.cb[data-campo="codigo"] input');
    codIn.value = orig.codigo;
    var SEL = { q: "#ed-qtd", u: "#ed-vu", total: "#ed-total", ipi: "#ed-ipi", aliq: "#ed-aliq" };
    function itemAtual() { return (itens || {})[A.limpar(codIn.value)] || null; }
    function infoProduto() {
      var it = itemAtual(), el = form.querySelector("#ed-prod-info");
      if (!it) { el.textContent = "Código não encontrado. Escolha um item já cadastrado na lista."; el.className = "ax-cod-info ed-prod-info erro"; return; }
      var sd = A.saldos(itens, movs)[it.codigo] || {};
      el.innerHTML = "<b>" + esc(it.produto) + "</b>" + (it.marca ? " · " + esc(it.marca) : "") + " · " + esc(it.unidade || "") + " · saldo atual " + esc(A.fmtQtd(sd.saldoEx || sd.saldo || 0)) + (it.codigo !== orig.codigo ? ' · <b class="ed-troca">produto trocado</b>' + (it.unidade !== (orig.unidade || it.unidade) ? " · atenção: a unidade muda de " + esc(orig.unidade) + " para " + esc(it.unidade) : "") : "");
      el.className = "ax-cod-info ed-prod-info existe";
    }
    function resumo() {
      var c = lerNumerosSel(form, SEL), el = form.querySelector("#ed-resumo");
      if (!c.q || !c.u) { el.textContent = "Total do item: —"; return; }
      var auto = entrada ? form.querySelector("#ed-total").getAttribute("data-auto") === "1" : true;
      var tot = !entrada || auto || !c.total ? A.D.mul(c.q.f, c.u.f) : c.total.f;
      var ipi = c.ipi ? c.ipi.f : (c.aliq ? A.D.div(A.D.mul(tot, c.aliq.f), A.D.parse(100)) : A.D.zero());
      var dif = entrada && !auto && c.total && A.D.cmp(c.total.f, A.D.mul(c.q.f, c.u.f)) !== 0;
      el.innerHTML = "Total do item: <b>" + esc(A.fmtExatoRS(tot)) + "</b>" + (entrada && A.D.cmp(ipi, A.D.zero()) !== 0 ? " · IPI <b>" + esc(A.fmtExatoRS(ipi)) + "</b> · com IPI <b>" + esc(A.fmtExatoRS(A.D.add(tot, ipi))) + "</b>" : "") +
        "<small>" + esc(c.q.txt) + " × " + esc(c.u.txt) + (dif ? " — o total digitado difere de qtd × unitário (R$ " + esc(A.D.fmt(A.D.mul(c.q.f, c.u.f), 2, false)) + "); vale o total digitado." : "") + "</small>";
    }
    function autoTotal() {
      var t = form.querySelector("#ed-total");
      if (!t || t.getAttribute("data-auto") !== "1") return;
      var c = lerNumerosSel(form, SEL);
      t.value = c.q && c.u ? A.D.fmt(A.D.mul(c.q.f, c.u.f), 0, false) : "";
    }
    fontes = { codigo: { novo: false, opts: function () { return opcoesItens(false); }, aoEscolher: function () { infoProduto(); resumo(); } } };
    ligarCombos(form);
    var selTipo = form.querySelector("#ax-tipodoc");
    function ajustarDoc() {
      var td = A.tipoDocDe(entrada && selTipo ? selTipo.value : "nota");
      form.querySelector("#ed-nf-rot").textContent = entrada ? td.numero + (td.obrigNumero ? "" : " (opcional)") : "Número (NF ou romaneio)";
      form.querySelector(".ed-serie").hidden = !td.serie;
      form.querySelector("#ax-emissao-rot").textContent = td.emissao;
    }
    if (selTipo) selTipo.addEventListener("change", ajustarDoc);
    ajustarDoc();
    infoProduto(); resumo();
    form.addEventListener("input", function (e) {
      var id2 = e.target.id;
      if (id2 === "ed-total") { e.target.setAttribute("data-auto", "0"); }
      if (id2 === "ed-qtd" || id2 === "ed-vu") autoTotal();
      if (e.target === codIn) infoProduto();
      resumo();
    });
    folha.addEventListener("click", function (e) {
      if (e.target === folha || e.target.closest("[data-fechar]")) { fecharForm(); return; }
      if (e.target.id === "ed-calc-tot") { form.querySelector("#ed-total").setAttribute("data-auto", "1"); autoTotal(); resumo(); return; }
      if (e.target.id === "ed-calc-ipi") {
        var c = lerNumerosSel(form, SEL);
        if (!c.q || !c.u || !c.aliq) { form.querySelector("#ax-erro").textContent = "Para calcular o IPI informe quantidade, unitário e alíquota."; return; }
        var auto = form.querySelector("#ed-total").getAttribute("data-auto") === "1";
        var tot = auto || !c.total ? A.D.mul(c.q.f, c.u.f) : c.total.f;
        form.querySelector("#ed-ipi").value = A.D.fmt(A.D.div(A.D.mul(tot, c.aliq.f), A.D.parse(100)), 2, false, 6);
        form.querySelector("#ax-erro").textContent = ""; resumo(); return;
      }
      if (e.target.id === "ed-hist-btn") {
        var box = form.querySelector("#ed-hist-box");
        if (!box.hidden) { box.hidden = true; e.target.textContent = "Ver histórico de edições"; return; }
        e.target.textContent = "Carregando…";
        carregarEdicoes().then(function () {
          box.innerHTML = htmlHistorico(edicoesDe(id)); box.hidden = false; e.target.textContent = "Ocultar histórico de edições";
        }).catch(function () { e.target.textContent = "Ver histórico de edições"; form.querySelector("#ax-erro").textContent = "Não foi possível carregar o histórico."; });
      }
    });
    folha.addEventListener("keydown", function (e) { if (e.key === "Escape" && !comboAberto) fecharForm(); });
    form.addEventListener("submit", function (e) { e.preventDefault(); salvarEdicao(form, id, grupo, SEL); });
  }
  function salvarEdicao(form, id, grupo, SEL) {
    var erro = form.querySelector("#ax-erro"), botao = form.querySelector('button[type="submit"]');
    erro.textContent = "";
    var falhar = function (m) { erro.textContent = m; };
    var orig = movs[id], eu = quem(), Z = A.D.zero(), entrada = orig.tipo === "entrada";
    var c = lerNumerosSel(form, SEL);
    if (c.qInvalido) return falhar("Quantidade inválida. Use só números, com vírgula ou ponto para os decimais.");
    if (!c.q || A.D.cmp(c.q.f, Z) <= 0) return falhar("Informe a quantidade (maior que zero).");
    if (c.uInvalido) return falhar("Valor unitário inválido. Use só números, com vírgula ou ponto para os decimais.");
    if (c.u && A.D.cmp(c.u.f, Z) < 0) return falhar("O valor unitário não pode ser negativo.");
    if (entrada && !c.u) return falhar("Informe o valor unitário em R$.");
    var totAuto = true;
    if (entrada) {
      if (c.totalInvalido) return falhar("Valor total inválido.");
      if (c.total && A.D.cmp(c.total.f, Z) < 0) return falhar("O valor total não pode ser negativo.");
      totAuto = form.querySelector("#ed-total").getAttribute("data-auto") === "1" || !c.total;
      if (c.ipiInvalido) return falhar("IPI inválido (ex.: 12,34).");
      if (c.ipi && A.D.cmp(c.ipi.f, Z) < 0) return falhar("O IPI não pode ser negativo.");
      if (c.aliqInvalido) return falhar("Alíquota do IPI inválida (ex.: 5 ou 3,25).");
      if (c.aliq && (A.D.cmp(c.aliq.f, Z) < 0 || A.D.cmp(c.aliq.f, A.D.parse(100)) > 0)) return falhar("A alíquota do IPI deve ficar entre 0 e 100%.");
    }
    var codigo = A.limpar(form.querySelector('.cb[data-campo="codigo"] input').value);
    var item = (itens || {})[codigo];
    if (!item) return falhar("Escolha um produto já cadastrado (código de 8 dígitos).");
    var tipoDoc = entrada ? A.tipoDocId(form.querySelector("#ax-tipodoc").value) : A.tipoDocId(orig.tipoDoc);
    var td = A.TIPOS_DOC[tipoDoc];
    var nf = A.limparNf(form.querySelector("#ed-nf").value);
    if (entrada && !nf && td.obrigNumero) return falhar("Informe " + td.numero.replace("Nº do ", "o número do ").replace("Nº da ", "o número da ") + ".");
    var nfSerie = entrada && !td.serie ? "" : A.limpar(form.querySelector("#ed-serie").value);
    var nfEmissao = (form.querySelector("#ed-emissao").value || "").trim();
    if (nfEmissao && !/^\d{4}-\d{2}-\d{2}$/.test(nfEmissao)) return falhar("Data de emissão inválida.");
    var chegada = (form.querySelector("#ed-chegada").value || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(chegada)) return falhar("Data de chegada inválida.");
    if (chegada > hojeSP()) return falhar("A data de chegada não pode ser no futuro.");
    var motivo = A.limpar(form.querySelector("#ed-motivo").value);
    if (motivo.length < 3) return falhar("Escreva o motivo da edição (mínimo 3 letras). É obrigatório.");
    var novo = { q: c.q, u: c.u, total: entrada && !totAuto ? c.total : null, ipi: entrada ? c.ipi : null, aliq: entrada ? c.aliq : null,
      tipoDoc: tipoDoc, nf: nf, nfSerie: nfSerie, nfEmissao: nfEmissao, dataChegada: chegada, codigo: codigo, item: item };
    var lote = novaChave();
    var edits = [];
    var d0 = A.diffEdicao(orig, novo);
    if (d0.mudou) edits.push({ id: id, d: d0 });
    var todos = form.querySelector("#ed-todos");
    if (todos && todos.checked) {
      grupo.forEach(function (gid) {
        if (gid === id) return;
        var dg = A.diffEdicao(movs[gid], { tipoDoc: tipoDoc, nf: nf, nfSerie: nfSerie, nfEmissao: nfEmissao, dataChegada: chegada }, { soCab: true });
        if (dg.mudou) edits.push({ id: gid, d: dg });
      });
    }
    if (!edits.length) return falhar("Nada foi alterado. Mude algum campo para salvar a edição.");
    /* simula o extrato depois da edição: o saldo de nenhum produto pode ficar negativo */
    var sim = {};
    Object.keys(movs).forEach(function (k) { sim[k] = Object.assign({}, movs[k]); });
    var cods = {};
    edits.forEach(function (ed) {
      cods[movs[ed.id].codigo] = 1;
      Object.keys(ed.d.set).forEach(function (k) { if (ed.d.set[k] === null) delete sim[ed.id][k]; else sim[ed.id][k] = ed.d.set[k]; });
      cods[sim[ed.id].codigo] = 1;
    });
    var antesNeg = A.saldoNegativo(itens, movs, Object.keys(cods));
    var depoisNeg = A.saldoNegativo(itens, sim, Object.keys(cods));
    if (depoisNeg && !antesNeg) return falhar("Esta edição deixaria o estoque de " + (depoisNeg.produto || depoisNeg.codigo) + " negativo em " + A.dataHoraSP(depoisNeg.em) + ". Nada foi gravado.");
    var up = {};
    edits.forEach(function (ed, i) {
      var eid = novaChave(), m = sim[ed.id], base = "almoxarifado/movimentos/" + ed.id + "/";
      Object.keys(ed.d.set).forEach(function (k) { up[base + k] = ed.d.set[k]; });
      up[base + "editId"] = eid;
      var tdm = A.tipoDocDe(m.tipoDoc);
      up["almoxarifado/edicoes/" + eid] = { uid: eu.uid, nome: eu.nome, ts: agora(), movimentoId: ed.id, codigo: m.codigo, produto: String(m.produto || "").slice(0, 120), tipoMov: m.tipo,
        doc: ((m.tipo === "entrada" ? tdm.nome : "Documento") + (m.nf ? " " + m.nf : "")).slice(0, 80), lote: lote, motivo: motivo, antes: ed.d.antes, depois: ed.d.depois };
    });
    botao.disabled = true; botao.textContent = "Salvando…";
    gravar(up).then(function () {
      fecharForm();
      edicoes = null;
      aviso("Lançamento editado" + (edits.length > 1 ? " (" + edits.length + " itens)" : "") + " · saldo e custo médio recalculados");
    }).catch(function (e) {
      botao.disabled = false; botao.textContent = "Salvar edição";
      var cc = String(e && (e.code || e.message) || "");
      falhar(cc.indexOf("PERMISSION") >= 0 ? "Sem permissão para editar com este usuário. Nada foi gravado." : "Não foi possível salvar. Confira a internet e tente de novo. Nada foi gravado.");
    });
  }
  /* aba "Edições" (só diretoria): lista o registro de auditoria, fora do extrato */
  function htmlEdicoes() {
    var lst = Object.keys(edicoes || {}).map(function (k) { return Object.assign({ id: k }, edicoes[k]); }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    if (!lst.length) return '<div class="ax-vazio"><b>Nenhuma edição registrada.</b><p>Quando alguém editar um lançamento, o registro (quem, quando, antes, depois e motivo) aparece aqui.</p></div>';
    var h = '<div class="ax-extrato ax-edicoes"><table><thead><tr><th>Quando</th><th>Quem</th><th>Documento</th><th>Produto</th><th>Alteração</th><th>Motivo</th></tr></thead><tbody>';
    lst.forEach(function (e) {
      h += "<tr>";
      h += '<td data-l="Quando">' + esc(A.dataHoraSP(e.ts)) + "</td>";
      h += '<td data-l="Quem">' + esc(e.nome || "—") + "</td>";
      h += '<td data-l="Documento">' + esc(e.doc || "—") + "</td>";
      h += '<td data-l="Produto">' + esc(e.produto || e.codigo || "—") + "<small>" + esc(e.codigo || "") + "</small></td>";
      h += '<td data-l="Alteração">' + Object.keys(e.depois || {}).map(function (k) { return '<div class="ax-hist-linha"><span>' + esc(A.ROTULOS_EDICAO[k] || k) + "</span><s>" + esc(valorEdicao(k, (e.antes || {})[k])) + "</s> → <b>" + esc(valorEdicao(k, e.depois[k])) + "</b></div>"; }).join("") + "</td>";
      h += '<td data-l="Motivo">' + esc(e.motivo || "") + "</td></tr>";
    });
    return h + "</tbody></table></div>";
  }
  function fecharForm() {
    if (folha) folha.remove();
    folha = null;
    comboAberto = null;
    document.body.classList.remove("ax-travado");
  }
  function salvar(entrada, val, itemSaida, form) {
    var erro = form.querySelector("#ax-erro");
    var botao = form.querySelector('button[type="submit"]');
    erro.textContent = "";
    var eu = quem();
    var falhar = function (m) { erro.textContent = m; };
    var c = lerNumerosForm(form);
    var Z = A.D.zero();
    if (c.qInvalido) return falhar("Quantidade inválida. Use só números, com vírgula ou ponto para os decimais (ex.: 2,5).");
    if (!c.q || A.D.cmp(c.q.f, Z) <= 0) return falhar("Informe a quantidade (maior que zero).");
    if (c.uInvalido) return falhar("Valor unitário inválido. Use só números, com vírgula ou ponto para os decimais (ex.: 3,14159).");
    if (c.u && A.D.cmp(c.u.f, Z) < 0) return falhar("O valor unitário não pode ser negativo.");
    if (entrada && !c.u) return falhar("Informe o valor unitário em R$.");
    if (c.ipiInvalido) return falhar("IPI inválido. Use só números, com vírgula ou ponto para os centavos (ex.: 12,34).");
    if (c.ipi && A.D.cmp(c.ipi.f, Z) < 0) return falhar("O IPI não pode ser negativo.");
    if (c.aliqInvalido) return falhar("Alíquota do IPI inválida (ex.: 5 ou 3,25).");
    if (c.aliq && (A.D.cmp(c.aliq.f, Z) < 0 || A.D.cmp(c.aliq.f, A.D.parse(100)) > 0)) return falhar("A alíquota do IPI deve ficar entre 0 e 100%.");
    var chEl = form.querySelector("#ax-chegada");
    var chegada = chEl ? (chEl.value || "").trim() : "";
    if (!chegada) chegada = hojeSP();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(chegada)) return falhar("Data de chegada inválida.");
    if (chegada > hojeSP()) return falhar("A data de chegada não pode ser no futuro.");
    var qtdEx = c.q.f, qtd = A.D.num(qtdEx);
    var nf = A.limparNf(val("nf"));
    var nfSerie = A.limpar(val("nfSerie"));
    var nfEmissao = (form.querySelector("#ax-nf-emissao").value || "").trim();
    if (nfEmissao && !/^\d{4}-\d{2}-\d{2}$/.test(nfEmissao)) return falhar("Data de emissão da NF inválida.");
    var mov = { qtd: qtd, qtdTxt: c.q.txt, obra: val("obra"), observacao: val("observacao"), em: agora(), responsavelUid: eu.uid, responsavelNome: eu.nome, nf: nf, nfSerie: nfSerie, nfEmissao: nfEmissao, dataChegada: chegada };
    if (c.u) {
      var totEx = A.D.mul(qtdEx, c.u.f);
      mov.valorUnitario = A.D.num(c.u.f); mov.valorUnitarioTxt = c.u.txt;
      mov.valorTotal = A.D.num(totEx); mov.valorTotalTxt = A.D.fmt(totEx, 0, false);
    }
    if (entrada) {
      var ipiEx = null;
      if (c.ipi) ipiEx = c.ipi.f;
      else if (c.aliq && c.u) ipiEx = A.D.div(A.D.mul(A.D.mul(qtdEx, c.u.f), c.aliq.f), A.D.parse(100));
      if (ipiEx) { mov.ipi = A.D.num(ipiEx); mov.ipiTxt = c.ipi ? c.ipi.txt : A.D.fmt(ipiEx, 2, false, 6); }
      if (c.aliq) { mov.ipiAliquota = A.D.num(c.aliq.f); mov.ipiAliquotaTxt = c.aliq.txt; }
    }
    var up = {};
    var tentar;
    if (entrada) {
      var produto = val("produto"), marca = val("marca"), unidade = val("unidade"), categoria = val("categoria");
      if (!produto) return falhar("Informe o produto.");
      if (!categoria) return falhar("Informe a categoria.");
      if (!unidade) return falhar("Informe a unidade.");
      var it = A.acharItem(itens, produto, marca, unidade);
      tentar = function (n) {
        up = {};
        var cod;
        if (it) { cod = it.codigo; categoria = it.categoria || categoria; produto = it.produto; marca = it.marca || ""; unidade = it.unidade; }
        else {
          cod = A.gerarCodigo(itens);
          up["almoxarifado/itens/" + cod] = { codigo: cod, produto: produto, marca: marca, categoria: categoria, unidade: unidade, criadoEm: agora(), criadoPorUid: eu.uid, criadoPorNome: eu.nome };
        }
        up["almoxarifado/movimentos/" + novaChave()] = Object.assign({ tipo: "entrada", codigo: cod, produto: produto, marca: marca, categoria: categoria, unidade: unidade }, mov);
        return gravar(up).then(function () { return cod; }, function (e) {
          if (!it && n < 3 && String(e && (e.code || e.message)).indexOf("PERMISSION") >= 0) return tentar(n + 1);
          throw e;
        });
      };
    } else {
      if (!itemSaida) return falhar("Escolha o item na lista (pelo código ou pelo nome).");
      var atual = A.saldos(itens, movs)[itemSaida.codigo];
      if (!atual) return falhar("Item não encontrado.");
      if (A.D.cmp(qtdEx, atual.saldoEx || A.D.parse(atual.saldo) || A.D.zero()) > 0) return falhar("Saldo de " + atual.produto + " é " + A.fmtQtd(atual.saldoEx || atual.saldo) + " " + (atual.unidade || "") + ". Não dá para retirar " + A.fmtQtd(qtd) + ".");
      if (!mov.obra) return falhar("Informe a obra da retirada.");
      tentar = function () {
        up = {};
        up["almoxarifado/movimentos/" + novaChave()] = Object.assign({ tipo: "saida", codigo: atual.codigo, produto: atual.produto, marca: atual.marca || "", categoria: atual.categoria || "", unidade: atual.unidade || "" }, mov);
        return gravar(up).then(function () { return atual.codigo; });
      };
    }
    botao.disabled = true;
    botao.textContent = "Salvando…";
    tentar(0).then(function (cod) {
      fecharForm();
      aviso((entrada ? "Entrada salva" : "Retirada salva") + " · código " + cod);
    }).catch(function (e) {
      botao.disabled = false;
      botao.textContent = entrada ? "Salvar entrada" : "Salvar retirada";
      var c = String(e && (e.code || e.message) || "");
      falhar(c.indexOf("PERMISSION") >= 0 ? "Sem permissão para gravar com este usuário." : "Não foi possível salvar. Confira a internet e tente de novo.");
    });
  }
  var avisoT = null;
  function aviso(msg) {
    var el = document.getElementById("ax-toast");
    if (!el) { el = document.createElement("div"); el.id = "ax-toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(avisoT);
    avisoT = setTimeout(function () { el.classList.remove("on"); }, 3200);
  }

  /* ---------- página ---------- */
  function montar() {
    montado = true;
    var h = "";
    if (EXEMPLO) h += '<p class="aviso-exemplo">Exemplo visual: os lançamentos ficam só nesta tela e nada é gravado no banco.' + (DEMO ? " Itens, marcas e obras de exemplo." : "") + "</p>";
    h += '<section class="ax-acoes">';
    h += '<button type="button" class="ax-btn ok" data-acao="entrada"><span>+</span>Lançar nota<small>entrada · vários itens na mesma NF</small></button>';
    h += '<button type="button" class="ax-btn sai" data-acao="saida"><span>−</span>Excluir item<small>retirada / saída</small></button>';
    h += '<button type="button" class="ax-btn cxb" data-acao="caixa"><span>📷</span>Modo caixa<small>bipar pela câmera do celular</small></button>';
    h += '<button type="button" class="ax-btn etb" data-acao="etiquetas"><span>▮▯▮</span>Etiquetas<small>código de barras para colar</small></button>';
    h += "</section>";
    h += '<section class="ax-cartoes" id="ax-cartoes"></section>';
    h += '<section class="ax-filtros"><details id="ax-det"' + (window.innerWidth > 800 ? " open" : "") + '><summary>Filtros <span id="ax-nf"></span></summary><div class="ax-fgrid">';
    h += '<label class="ax-busca">Busca livre<input id="f-busca" type="search" placeholder="Código, produto, marca, obra…" autocomplete="off"></label>';
    [["produto", "Produto"], ["marca", "Marca"], ["obra", "Obra"], ["categoria", "Categoria"], ["responsavelNome", "Responsável"], ["nf", "Nº do documento"]].forEach(function (c) {
      h += "<label>" + c[1] + '<select id="f-' + c[0] + '"><option value="">Todos</option></select></label>';
    });
    h += '<label>Documento<select id="f-tipoDoc"><option value="">Todos os documentos</option>' + tiposDocOpcoes("") + '</select></label>';
    h += '<label>Tipo<select id="f-tipo"><option value="">Entradas e saídas</option><option value="entrada">Só entradas</option><option value="saida">Só saídas</option></select></label>';
    h += '<label>Lançado de<input id="f-de" type="date"></label><label>Lançado até<input id="f-ate" type="date"></label>';
    h += '<label>Chegada de<input id="f-chegadaDe" type="date"></label><label>Chegada até<input id="f-chegadaAte" type="date"></label>';
    h += '<div class="ax-fbot"><button type="button" class="btn sec" id="f-limpar">Limpar filtros</button><button type="button" class="btn sec" id="f-csv">Exportar CSV</button></div>';
    h += "</div></details></section>";
    h += '<nav class="ax-abas" role="tablist"><button type="button" role="tab" data-aba="extrato">Extrato</button><button type="button" role="tab" data-aba="saldo">Saldo por item</button>' + (meuPapel === "total" ? '<button type="button" role="tab" data-aba="edicoes">Edições</button>' : "") + "</nav>";
    h += '<section id="ax-conteudo"></section>';
    app.innerHTML = h;
    app.addEventListener("click", function (e) {
      var b = e.target.closest("[data-acao]");
      if (b) {
        var ac = b.getAttribute("data-acao");
        if (ac === "caixa") { if (window.HGIAlmoxCaixa) HGIAlmoxCaixa.abrir(); return; }
        if (ac === "etiquetas") { if (window.HGIAlmoxEtiquetas) HGIAlmoxEtiquetas.abrir(b.getAttribute("data-cod")); return; }
        abrirForm(ac, b.getAttribute("data-cod")); return;
      }
      var ed = e.target.closest("[data-ed]");
      if (ed) { abrirEdicao(ed.getAttribute("data-ed")); return; }
      var t = e.target.closest("[data-aba]");
      if (t) {
        aba = t.getAttribute("data-aba"); limite = 200;
        if (aba === "edicoes") { edicoes = null; alvo0("Carregando as edições…"); carregarEdicoes().then(pintar).catch(function () { alvo0("Não foi possível carregar as edições."); }); }
        pintar(); return;
      }
      if (e.target.id === "ax-mais") { limite += 300; pintar(); return; }
      if (e.target.id === "f-limpar") {
        Object.keys(filtro).forEach(function (k) { filtro[k] = ""; var el = document.getElementById("f-" + k); if (el) el.value = ""; });
        pintar(); return;
      }
      if (e.target.id === "f-csv") baixarCsv();
    });
    Object.keys(filtro).forEach(function (k) {
      var el = document.getElementById("f-" + k);
      if (!el) return;
      el.addEventListener(el.tagName === "SELECT" || el.type === "date" ? "change" : "input", function () { filtro[k] = el.value; limite = 200; pintar(); });
    });
  }
  function alvo0(msg) { var a = document.getElementById("ax-conteudo"); if (a) a.innerHTML = '<p class="ax-carregando">' + esc(msg) + "</p>"; }
  function preencherSelect(id, valores) {
    var sel = document.getElementById("f-" + id);
    if (!sel) return;
    var atual = filtro[id];
    var h = '<option value="">Todos</option>';
    valores.forEach(function (v) { h += '<option' + (A.norm(v) === A.norm(atual) ? " selected" : "") + ">" + esc(v) + "</option>"; });
    sel.innerHTML = h;
  }
  function linhasFiltradas() {
    return A.filtrar(A.extrato(itens, movs), filtro);
  }
  function pintar() {
    if (itens === null || movs === null) return;
    if (!montado) montar();
    ["produto", "marca", "obra", "categoria", "responsavelNome", "nf"].forEach(function (c) { preencherSelect(c, A.opcoes(itens, movs, c)); });
    var todas = A.extrato(itens, movs);
    var lin = A.filtrar(todas, filtro);
    var sal = A.saldos(itens, movs);
    var nItens = Object.keys(sal).length;
    var comSaldo = Object.keys(sal).filter(function (c) { return sal[c].saldo > 0; }).length;
    var t = A.totais(lin);
    var nfAtivos = Object.keys(filtro).filter(function (k) { return filtro[k]; }).length;
    document.getElementById("ax-nf").textContent = nfAtivos ? "(" + nfAtivos + " ativo" + (nfAtivos > 1 ? "s" : "") + ")" : "";
    var recorte = nfAtivos ? " no filtro" : "";
    var c = "";
    c += '<div class="ax-cartao"><span>Itens cadastrados</span><b>' + nItens + "</b><small>" + comSaldo + " com saldo</small></div>";
    c += '<div class="ax-cartao"><span>Movimentos' + recorte + "</span><b>" + lin.length + "</b><small>de " + todas.length + " no total</small></div>";
    var rsE = function (f) { return esc(A.fmtExatoRS(f)); };
    c += '<div class="ax-cartao ent"><span>Entradas sem IPI' + recorte + "</span><b>" + rsE(t.valorEntradasEx) + "</b><small>" + t.nEntradas + " lançamento" + (t.nEntradas === 1 ? "" : "s") + (A.D.cmp(t.ipiEntradasEx, A.D.zero()) !== 0 ? " · IPI " + rsE(t.ipiEntradasEx) + " · com IPI " + rsE(t.entradasComIpiEx) : "") + "</small></div>";
    c += '<div class="ax-cartao sai"><span>Saídas' + recorte + "</span><b>" + rsE(t.valorSaidasEx) + "</b><small>" + t.nSaidas + " lançamento" + (t.nSaidas === 1 ? "" : "s") + "</small></div>";
    var est = valorEstoqueTotal(sal);
    c += '<div class="ax-cartao saldo"><span>Estoque atual (todos os itens)</span><b>' + rsE(est.v) + '</b><small class="ax-lin">sem IPI</small>' +
      (A.D.cmp(est.ipi, A.D.zero()) !== 0 ? '<small class="ax-lin">IPI: ' + rsE(est.ipi) + '</small><small class="ax-lin forte">com IPI: ' + rsE(est.com) + '</small>' : '<small class="ax-lin">IPI: R$ 0,00</small>') + "</div>";
    document.getElementById("ax-cartoes").innerHTML = c;
    app.querySelectorAll("[data-aba]").forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-aba") === aba ? "true" : "false"); });
    var alvo = document.getElementById("ax-conteudo");
    alvo.innerHTML = aba === "extrato" ? htmlExtrato(lin, todas.length) : aba === "edicoes" ? (edicoes ? htmlEdicoes() : '<p class="ax-carregando">Carregando as edições…</p>') : htmlSaldo(sal, lin);
  }
  function valorEstoqueTotal(sal) {
    var z = A.D.zero(), r = { v: z, ipi: z };
    Object.keys(sal || {}).forEach(function (c) { r.v = A.D.add(r.v, sal[c].valorEstoqueEx || z); r.ipi = A.D.add(r.ipi, sal[c].ipiEstoqueEx || z); });
    r.com = A.D.add(r.v, r.ipi);
    return r;
  }
  /* Valor em R$ exato (todas as casas). Se passar de 2 casas, mostra embaixo o valor em R$ com 2 casas. */
  function rsEx(f, sinal) {
    if (f == null) return "—";
    var h = (sinal === 1 ? "+" : sinal === -1 ? "−" : "") + esc(A.fmtExatoRS(f).replace(/^R\$\s?/, sinal ? "" : "R$ "));
    if (sinal && h.indexOf("R$") < 0) h = h; // sinal antes do número
    return h;
  }
  function diaLongo(ms) {
    var t = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(ms));
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function horaSP(ms) {
    return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
  }
  function vazio(total) {
    if (!total) return '<div class="ax-vazio"><b>Estoque zerado.</b><p>Ainda não há nenhuma movimentação. Comece por <b>Incluir item</b> para dar entrada no primeiro material. Cada item novo recebe um código de 8 dígitos.</p></div>';
    return '<div class="ax-vazio"><b>Nada com esses filtros.</b><p>Mude ou limpe os filtros para ver os movimentos.</p></div>';
  }
  function htmlExtrato(lin, total) {
    if (!lin.length) return vazio(total);
    var rev = lin.slice().reverse();
    var resumoNf = "";
    var h = '<div class="ax-extrato"><table><thead><tr><th>Hora</th><th>Chegada</th><th>Código</th><th>Produto</th><th>Documento</th><th>Marca</th><th>Obra</th><th>Responsável</th><th class="n">Quantidade</th><th class="n">Unitário</th><th class="n">Total sem IPI</th><th class="n">IPI</th><th class="n">Total com IPI</th><th class="n">Saldo após</th><th class="n">Saldo R$</th><th class="ax-ed-th"></th></tr></thead><tbody>';
    var diaAt = "";
    var porNf = A.totaisPorNf(lin);
    var ultNf = {};
    rev.forEach(function (m, i) { var k = A.chaveDoc(m); if (k) ultNf[k] = i; });
    if (filtro.nf) {
      var kf = A.norm(filtro.nf);
      Object.keys(porNf).forEach(function (k) {
        var tf = porNf[k], td = A.TIPOS_DOC[tf.tipoDoc];
        if (A.norm(tf.nf) !== kf) return;
        resumoNf += '<div class="ax-nf-resumo"><b>' + esc(td.total) + " " + esc(tf.nf) + '</b> · ' + tf.n + (tf.n === 1 ? " item" : " itens") + ' no filtro<br><span>sem IPI <b>' + esc(A.fmtExatoRS(tf.semIpi)) + '</b> · IPI <b>' + esc(A.fmtExatoRS(tf.ipi)) + '</b> · com IPI <b>' + esc(A.fmtExatoRS(tf.comIpi)) + "</b></span></div>";
      });
    }
    var mostraNf = rev.slice(0, limite);
    mostraNf.forEach(function (m, idxRev) {
      var d = A.diaSP(m.em);
      if (d !== diaAt) {
        diaAt = d;
        var doDia = rev.filter(function (x) { return A.diaSP(x.em) === d; });
        var ne = doDia.filter(function (x) { return x.tipo === "entrada"; }).length;
        var vt = A.totais(doDia);
        h += '<tr class="ax-dia"><td colspan="16"><b>' + esc(diaLongo(m.em)) + "</b><span>" + ne + " entrada" + (ne === 1 ? "" : "s") + " · " + (doDia.length - ne) + " saída" + (doDia.length - ne === 1 ? "" : "s") + " · " + esc(A.fmtExatoRS(vt.valorEntradasEx)) + " ent. / " + esc(A.fmtExatoRS(vt.valorSaidasEx)) + " saídas" + (A.D.cmp(vt.ipiEntradasEx, A.D.zero()) !== 0 ? " · IPI " + esc(A.fmtExatoRS(vt.ipiEntradasEx)) : "") + "</span></td></tr>";
      }
      var e = m.tipo === "entrada";
      h += '<tr class="' + (e ? "mv-e" : "mv-s") + '">';
      h += '<td class="hora" data-l="Hora"><i class="tipo">' + (e ? "Entrada" : "Saída") + "</i>" + esc(horaSP(m.em)) + "</td>";
      h += '<td class="cheg" data-l="Chegada">' + esc(A.dataBR(m.dataChegada)) + (m.chegadaInformada && m.dataChegada !== A.diaSP(m.em) ? "<small>lançado " + esc(A.dataBR(A.diaSP(m.em))) + "</small>" : "") + "</td>";
      h += '<td class="cod" data-l="Código">' + esc(m.codigo) + "</td>";
      h += '<td class="prod" data-l="Produto"><b>' + esc(m.produto) + "</b>" + (m.categoria ? "<small>" + esc(m.categoria) + "</small>" : "") + (m.observacao ? '<small class="obs">' + esc(m.observacao) + "</small>" : "") + "</td>";
      h += '<td class="nf" data-l="Documento">' + (m.nf || (e && m.notaId) ? (e ? '<small class="tdoc">' + esc(A.TIPOS_DOC[m.tipoDoc].nome) + "</small>" : "") + (m.nf ? esc(m.nf) : "<i>sem número</i>") + (m.nfSerie ? "<small>Série " + esc(m.nfSerie) + "</small>" : "") + (m.nfEmissao ? "<small>" + esc(m.nfEmissao.split("-").reverse().join("/")) + "</small>" : "") : "—") + "</td>";
      h += '<td data-l="Marca">' + esc(m.marca || "—") + "</td>";
      h += '<td data-l="Obra">' + esc(m.obra || "—") + "</td>";
      h += '<td data-l="Responsável">' + esc(m.responsavelNome || "—") + "</td>";
      h += '<td class="n qtd" data-l="Quantidade">' + (e ? "+" : "−") + esc(A.fmtQtd(m.qtdEx)) + " <small>" + esc(m.unidade) + "</small></td>";
      h += '<td class="n vu" data-l="Unitário">' + (m.unitarioTxt == null ? "—" : "R$ " + esc(m.unitarioTxt) + (!m.unitarioInformado && !e ? "<small>custo médio</small>" : "")) + "</td>";
      h += '<td class="n vt" data-l="Total sem IPI">' + (e ? "+" : "−") + esc(m.totalTxt) + "</td>";
      h += '<td class="n ipi" data-l="IPI">' + (A.D.cmp(m.ipiEx, A.D.zero()) === 0 ? "—" : (e ? "+" : "−") + esc(m.ipiTxt) + (m.ipiAliquotaTxt ? "<small>" + esc(m.ipiAliquotaTxt) + "%</small>" : "")) + "</td>";
      h += '<td class="n vtc" data-l="Total com IPI">' + (e ? "+" : "−") + esc(A.D.fmt(m.totalComIpiEx, 2, true, 6)) + "</td>";
      h += '<td class="n saldo" data-l="Saldo após">' + esc(A.fmtQtd(m.saldoAposEx)) + " <small>" + esc(m.unidade) + "</small></td>";
      h += '<td class="n saldo-r" data-l="Saldo R$">' + esc(A.fmtExatoRS(m.saldoValorEx)) + (A.D.cmp(m.saldoIpiEx, A.D.zero()) !== 0 ? "<small>com IPI " + esc(A.fmtExatoRS(m.saldoComIpiEx)) + "</small>" : "") + "</td>";
      h += '<td class="acoes-ed" data-l=""><button type="button" class="mini ed" data-ed="' + esc(m.id) + '" title="Editar este lançamento">Editar</button></td>';
      h += "</tr>";
      var kn = A.chaveDoc(m);
      if (kn && ultNf[kn] === idxRev) {
        var tn = porNf[kn];
        h += '<tr class="ax-nf-sub"><td colspan="16"><div class="ax-nf-sub-in"><b>' + esc(A.TIPOS_DOC[tn.tipoDoc].total) + (tn.nf ? " " + esc(tn.nf) : "") + '</b> · ' + tn.n + (tn.n === 1 ? " item" : " itens") +
          '<span>sem IPI <b>' + esc(A.fmtExatoRS(tn.semIpi)) + '</b> · IPI <b>' + esc(A.fmtExatoRS(tn.ipi)) + '</b> · com IPI <b>' + esc(A.fmtExatoRS(tn.comIpi)) + "</b></span></td></tr>";
      }
    });
    h += "</tbody></table></div>";
    if (rev.length > limite) h += '<p class="ax-mais"><button type="button" class="btn sec" id="ax-mais">Mostrar mais (' + (rev.length - limite) + " restantes)</button></p>";
    return resumoNf + h;
  }
  function htmlSaldo(sal, lin) {
    var temFiltro = Object.keys(filtro).filter(function (k) { return filtro[k]; }).length;
    var lista = Object.keys(sal).map(function (c) { return sal[c]; });
    if (temFiltro) {
      var cods = {};
      lin.forEach(function (m) { cods[m.codigo] = 1; });
      lista = lista.filter(function (o) { return cods[o.codigo]; });
    }
    if (!lista.length) return vazio(Object.keys(sal).length);
    lista.sort(function (a, b) { return A.norm(a.produto) < A.norm(b.produto) ? -1 : A.norm(a.produto) > A.norm(b.produto) ? 1 : 0; });
    var h = '<div class="ax-extrato ax-saldo"><table><thead><tr><th>Código</th><th>Produto</th><th>Marca</th><th>Categoria</th><th class="n">Entradas</th><th class="n">Saídas</th><th class="n">Saldo atual</th><th class="n">Custo médio</th><th class="n">Valor em estoque sem IPI</th><th class="n">IPI no estoque</th><th class="n">Valor em estoque com IPI</th><th>Última movimentação</th><th></th></tr></thead><tbody>';
    lista.forEach(function (o) {
      h += '<tr class="' + (o.saldo > 0 ? "" : "zero") + '">';
      h += '<td class="cod" data-l="Código">' + esc(o.codigo) + "</td>";
      var ee = window.HGICaixa ? HGICaixa.eansDoItem(o.codigo, eans) : [];
      h += '<td class="prod" data-l="Produto"><b>' + esc(o.produto) + "</b>" + (ee.length ? "<small>EAN: " + esc(ee.join(", ")) + "</small>" : "") + "</td>";
      h += '<td data-l="Marca">' + esc(o.marca || "—") + "</td>";
      h += '<td data-l="Categoria">' + esc(o.categoria || "—") + "</td>";
      h += '<td class="n ent" data-l="Entradas">+' + esc(A.fmtQtd(o.entradasEx)) + "</td>";
      h += '<td class="n sai" data-l="Saídas">−' + esc(A.fmtQtd(o.saidasEx)) + "</td>";
      h += '<td class="n saldo" data-l="Saldo atual"><b>' + esc(A.fmtQtd(o.saldoEx)) + "</b> <small>" + esc(o.unidade) + "</small></td>";
      h += '<td class="n" data-l="Custo médio">' + (o.custoMedioEx == null ? "—" : esc(A.fmtMedioRS(o.custoMedioEx))) + "</td>";
      h += '<td class="n saldo-r" data-l="Valor em estoque sem IPI"><b>' + esc(A.fmtExatoRS(o.valorEstoqueEx)) + "</b></td>";
      h += '<td class="n" data-l="IPI no estoque">' + esc(A.fmtExatoRS(o.ipiEstoqueEx)) + "</td>";
      h += '<td class="n saldo-r" data-l="Valor em estoque com IPI"><b>' + esc(A.fmtExatoRS(o.estoqueComIpiEx)) + "</b></td>";
      h += '<td data-l="Última mov.">' + (o.ultimaEm ? esc(A.dataHoraSP(o.ultimaEm)) : "—") + "</td>";
      h += '<td class="acoes"><button type="button" class="mini ok" data-acao="entrada" data-cod="' + esc(o.codigo) + '" title="Entrada">+ Entrada</button>' + (o.saldo > 0 ? '<button type="button" class="mini sai" data-acao="saida" data-cod="' + esc(o.codigo) + '" title="Retirada">− Saída</button>' : "") + '<button type="button" class="mini etb" data-acao="etiquetas" data-cod="' + esc(o.codigo) + '" title="Etiqueta com código de barras">Etiqueta</button></td>';
      h += "</tr>";
    });
    return h + "</tbody></table></div>";
  }
  function baixarCsv() {
    var lin = linhasFiltradas().slice().reverse();
    var blob = new Blob([A.csvExtrato(lin)], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "almoxarifado-extrato-" + A.diaSP(Date.now()) + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  HGI.aoEntrar(function (s) {
    if (s.papel !== "total" && s.papel !== "almoxarife") { HGI.mostrarSemPapel(); return; }
    meuPapel = s.papel;
    document.body.classList.add("hgi-ok");
    HGI.montarChrome("almoxarifado");
    app.innerHTML = '<p class="ax-carregando">Carregando o estoque…</p>';
    var negou = function () { app.innerHTML = '<div class="ax-vazio"><b>Sem permissão para ler o almoxarifado.</b></div>'; };
    if (EXEMPLO) {
      meuNome = "Exemplo";
      if (DEMO) semearDemo();
      eans = mem.eans; itens = mem.itens; movs = mem.movimentos; pintar();
      if (/[?&]abrir=(entrada|saida)/.test(location.search)) abrirForm(RegExp.$1);
      if (/[?&]abrir=caixa/.test(location.search)) setTimeout(function () { if (window.HGIAlmoxCaixa) HGIAlmoxCaixa.abrir(); }, 150);
      if (/[?&]abrir=etiquetas/.test(location.search)) setTimeout(function () { if (window.HGIAlmoxEtiquetas) HGIAlmoxEtiquetas.abrir(); }, 150);
      return;
    }
    firebase.database().ref("usuarios/" + s.uid + "/nome").once("value").then(function (sn) {
      meuNome = sn.val() || "";
      var span = document.querySelector("#hgi-quem span");
      if (meuNome && span) span.textContent = meuNome + (s.papel === "almoxarife" ? " · Almoxarifado" : " · Diretoria");
    }).catch(function () {});
    escutar("almoxarifado/itens", function (v) { itens = v || {}; pintar(); }, negou);
    escutar("almoxarifado/movimentos", function (v) { movs = v || {}; pintar(); }, negou);
    escutar("almoxarifado/eans", function (v) { eans = v || {}; pintar(); }, function () { eans = {}; });
  });

  /* Pontes para o modo caixa e as etiquetas (arquivos separados). */
  window.HGIAlmoxInterno = {
    esc: esc,
    exemplo: EXEMPLO,
    itens: function () { return itens || {}; },
    movs: function () { return movs || {}; },
    eans: function () { return eans || {}; },
    quem: quem,
    agora: agora,
    novaChave: novaChave,
    gravar: gravar,
    aviso: aviso,
    comboHtml: comboHtml,
    ligarCombos: ligarCombos,
    setFontes: function (f) { fontes = f; },
    opcoesCampo: opcoesCampo,
    opcoesItens: opcoesItens,
    fecharCombos: function () { if (comboAberto) fecharCombo(comboAberto); comboAberto = null; },
    conectado: function () {
      if (EXEMPLO) return Promise.resolve(true);
      return new Promise(function (ok) {
        var ref = firebase.database().ref(".info/connected");
        ref.once("value", function (sn) { ok(sn.val() === true); }, function () { ok(false); });
      });
    }
  };
})();
