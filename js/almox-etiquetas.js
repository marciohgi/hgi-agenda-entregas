/* Almoxarifado · Etiquetas com código de barras Code128 (pedido do Márcio, 07/12/2026).
   Gera a etiqueta do código interno de 8 dígitos (nome do produto, marca e código), por item ou em lote, e imprime
   (A4 com várias etiquetas por folha ou etiqueta térmica). Em preto e branco para sair bem em qualquer impressora. */
(function () {
  var I = window.HGIAlmoxInterno, A = window.HGIAlmox, C = window.HGICaixa;
  if (!I || !A || !C) return;
  var esc = I.esc;
  var FORMATOS = {
    a4: { rot: "Folha A4 · 3 colunas (66 × 34 mm)", w: 66, h: 33.9, page: "A4", margem: "12.9mm 4.5mm", cols: 3, quebra: false, nome: 9, cod: 9, alt: 11 },
    t5030: { rot: "Térmica 50 × 30 mm (uma por etiqueta)", w: 50, h: 30, page: "50mm 30mm", margem: "0", cols: 1, quebra: true, nome: 8, cod: 8, alt: 10 },
    t10050: { rot: "Térmica 100 × 50 mm (uma por etiqueta)", w: 100, h: 50, page: "100mm 50mm", margem: "0", cols: 1, quebra: true, nome: 12, cod: 11, alt: 20 }
  };
  var raiz = null, sel = {}, busca = "", formato = "a4", copias = 1, estiloPagina = null;

  function itensLista() {
    var it = I.itens();
    return Object.keys(it).map(function (c) { return it[c]; })
      .sort(function (a, b) { return A.norm(a.produto + a.marca) < A.norm(b.produto + b.marca) ? -1 : 1; });
  }
  function etiquetaHtml(it, f) {
    return '<div class="etq" style="width:' + f.w + "mm;height:" + f.h + 'mm;--nome:' + f.nome + "pt;--cod:" + f.cod + "pt;--alt:" + f.alt + 'mm">' +
      '<div class="etq-nome">' + esc(it.produto) + "</div>" +
      (it.marca ? '<div class="etq-marca">' + esc(it.marca) + (it.unidade ? " · " + esc(it.unidade) : "") + "</div>" : (it.unidade ? '<div class="etq-marca">' + esc(it.unidade) + "</div>" : "")) +
      '<div class="etq-barras">' + C.svg128(it.codigo, { mod: 2, altura: 60, quiet: 10 }) + "</div>" +
      '<div class="etq-cod">' + esc(it.codigo) + "</div></div>";
  }
  function escolhidos() {
    var it = I.itens();
    return Object.keys(sel).filter(function (c) { return sel[c] && it[c]; }).sort().map(function (c) { return it[c]; });
  }
  function listaHtml() {
    var q = A.norm(busca);
    var h = "";
    var n = 0;
    itensLista().forEach(function (it) {
      var alvo = A.norm([it.codigo, it.produto, it.marca, it.categoria].join(" "));
      if (q && q.split(" ").some(function (p) { return alvo.indexOf(p) < 0; })) return;
      n++;
      h += '<label class="et-it"><input type="checkbox" data-c="' + esc(it.codigo) + '"' + (sel[it.codigo] ? " checked" : "") + '><span><b>' + esc(it.produto) + "</b><small>" + (it.marca ? esc(it.marca) + " · " : "") + "código " + esc(it.codigo) + "</small></span></label>";
    });
    if (!n) h = '<p class="et-vazio">' + (Object.keys(I.itens()).length ? "Nenhum item com essa busca." : "Ainda não há itens cadastrados. Dê entrada num item para ele ganhar o código de 8 dígitos.") + "</p>";
    return h;
  }
  function previa() {
    var f = FORMATOS[formato];
    var lst = escolhidos();
    var el = raiz.querySelector("#et-previa");
    if (!lst.length) { el.innerHTML = '<p class="et-vazio">Marque os itens da lista para ver a etiqueta aqui.</p>'; return; }
    var mostra = lst.slice(0, 6);
    el.innerHTML = '<div class="et-grade" style="--w:' + f.w + '">' + mostra.map(function (it) { return etiquetaHtml(it, f); }).join("") + "</div>" + (lst.length > mostra.length ? '<p class="et-mais">+ ' + (lst.length - mostra.length) + " item(ns) na impressão</p>" : "");
    var disp = el.clientWidth - 8;
    var larg = f.w * 3.7795 * (f.cols > 1 ? 1 : 1);
    el.firstElementChild.style.zoom = larg > disp && disp > 0 ? String(Math.max(0.4, disp / larg)) : "1";
  }
  function totalTxt() {
    var n = escolhidos().length;
    raiz.querySelector("#et-resumo").textContent = n ? n + " item(ns) × " + copias + " = " + (n * copias) + " etiqueta(s)" : "Nenhum item marcado";
    raiz.querySelector("#et-imprimir").disabled = !n;
  }
  function aplicarSelecao() { previa(); totalTxt(); }
  function imprimir() {
    var f = FORMATOS[formato];
    var lst = escolhidos();
    if (!lst.length) return;
    var caixa = document.getElementById("ax-print");
    if (caixa) caixa.remove();
    caixa = document.createElement("div");
    caixa.id = "ax-print";
    caixa.className = "fmt-" + (f.quebra ? "uma" : "folha");
    var h = "";
    lst.forEach(function (it) { for (var i = 0; i < copias; i++) h += etiquetaHtml(it, f); });
    caixa.innerHTML = h;
    document.body.appendChild(caixa);
    if (!estiloPagina) { estiloPagina = document.createElement("style"); document.head.appendChild(estiloPagina); }
    estiloPagina.textContent = "@page{size:" + f.page + ";margin:" + f.margem + "}@media print{#ax-print.fmt-folha{grid-template-columns:repeat(" + f.cols + "," + f.w + "mm)}}";
    document.body.classList.add("ax-imprimindo");
    var limpar = function () { document.body.classList.remove("ax-imprimindo"); var c = document.getElementById("ax-print"); if (c) c.remove(); window.removeEventListener("afterprint", limpar); };
    window.addEventListener("afterprint", limpar);
    setTimeout(function () { try { window.print(); } catch (e) { limpar(); } if (!("onafterprint" in window)) setTimeout(limpar, 1500); }, 60);
  }
  function abrir(codigo) {
    if (raiz) raiz.remove();
    sel = {}; busca = "";
    if (codigo && I.itens()[codigo]) sel[codigo] = true;
    raiz = document.createElement("div");
    raiz.className = "et";
    raiz.setAttribute("role", "dialog");
    raiz.setAttribute("aria-modal", "true");
    var h = '<div class="et-card"><div class="et-cab"><h2>Etiquetas <span>código de barras Code128 do código interno</span></h2><button type="button" class="ax-x" data-sair aria-label="Fechar">×</button></div>';
    h += '<div class="et-corpo">';
    h += '<div class="et-opc"><label>Formato<select id="et-fmt">' + Object.keys(FORMATOS).map(function (k) { return '<option value="' + k + '"' + (k === formato ? " selected" : "") + ">" + esc(FORMATOS[k].rot) + "</option>"; }).join("") + "</select></label>";
    h += '<label>Cópias de cada<input id="et-cop" type="number" min="1" max="200" value="' + copias + '" inputmode="numeric"></label></div>';
    h += '<div class="et-busca"><input id="et-busca" type="search" placeholder="Buscar item, marca ou código" autocomplete="off"><button type="button" class="btn sec" data-todos>Marcar os da lista</button><button type="button" class="btn sec" data-nenhum>Limpar</button></div>';
    h += '<div class="et-lista" id="et-lista"></div>';
    h += '<h3 class="et-h3">Pré-visualização</h3><div id="et-previa" class="et-previa"></div>';
    h += "</div>";
    h += '<div class="et-pe"><span id="et-resumo"></span><button type="button" class="btn sec" data-sair>Fechar</button><button type="button" class="btn et-ok" id="et-imprimir">Imprimir / salvar PDF</button></div></div>';
    raiz.innerHTML = h;
    document.body.appendChild(raiz);
    document.body.classList.add("ax-travado");
    var lista = raiz.querySelector("#et-lista");
    var pintarLista = function () { lista.innerHTML = listaHtml(); };
    pintarLista(); aplicarSelecao();
    raiz.addEventListener("click", function (e) {
      if (e.target === raiz || e.target.closest("[data-sair]")) { fechar(); return; }
      if (e.target.closest("[data-todos]")) {
        lista.querySelectorAll("input[data-c]").forEach(function (i) { sel[i.getAttribute("data-c")] = true; i.checked = true; });
        aplicarSelecao(); return;
      }
      if (e.target.closest("[data-nenhum]")) { sel = {}; pintarLista(); aplicarSelecao(); return; }
      if (e.target.id === "et-imprimir") imprimir();
    });
    raiz.addEventListener("change", function (e) {
      if (e.target.matches("input[data-c]")) { sel[e.target.getAttribute("data-c")] = e.target.checked; aplicarSelecao(); }
      else if (e.target.id === "et-fmt") { formato = e.target.value; aplicarSelecao(); }
      else if (e.target.id === "et-cop") { copias = Math.max(1, Math.min(200, parseInt(e.target.value, 10) || 1)); e.target.value = copias; totalTxt(); }
    });
    raiz.querySelector("#et-busca").addEventListener("input", function (e) { busca = e.target.value; pintarLista(); });
    raiz.addEventListener("keydown", function (e) { if (e.key === "Escape") fechar(); });
  }
  function fechar() {
    if (raiz) raiz.remove();
    raiz = null;
    document.body.classList.remove("ax-travado");
  }
  window.HGIAlmoxEtiquetas = { abrir: abrir, fechar: fechar, html: etiquetaHtml, formatos: FORMATOS };
})();
