/* Almoxarifado, modo caixa e etiquetas (pedido do Márcio, 07/12/2026): funções puras.
   - Código lido (EAN, Code128, QR...) -> item. Vale o código interno de 8 dígitos ou qualquer EAN vinculado (/almoxarifado/eans/{ean}).
   - Carrinho: cada leitura soma 1; totais; conferência de saldo.
   - Code128 (subconjunto C para dígitos, B para o resto) em SVG, para as etiquetas. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HGICaixa = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  /* ---------- código lido ---------- */
  /* Chave de banco: só letras e números (o Firebase não aceita . $ # [ ] / na chave). */
  function chaveEan(s) {
    return String(s == null ? "" : s).replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
  }
  function semZeros(s) { return String(s).replace(/^0+/, ""); }
  /* Procura o item por: código interno (8 dígitos), EAN vinculado, ou o mesmo EAN com zeros à esquerda a mais/menos
     (UPC-A de 12 dígitos lido como EAN-13, por exemplo). Devolve {codigo, por: "interno"|"ean"} ou null. */
  function acharPorCodigo(lido, itens, eans) {
    var k = chaveEan(lido);
    if (!k) return null;
    itens = itens || {}; eans = eans || {};
    if (/^[1-9][0-9]{7}$/.test(k) && itens[k]) return { codigo: k, por: "interno", ean: k };
    if (eans[k] && eans[k].codigo && itens[eans[k].codigo]) return { codigo: eans[k].codigo, por: "ean", ean: k };
    var z = semZeros(k);
    if (z.length >= 6) {
      var ks = Object.keys(eans);
      for (var i = 0; i < ks.length; i++) {
        var e = eans[ks[i]];
        if (e && e.codigo && itens[e.codigo] && semZeros(ks[i]) === z) return { codigo: e.codigo, por: "ean", ean: ks[i] };
      }
    }
    return null;
  }
  function eansDoItem(codigo, eans) {
    return Object.keys(eans || {}).filter(function (k) { return eans[k] && eans[k].codigo === codigo; });
  }

  /* ---------- carrinho ---------- */
  function arred(n) { return Math.round(n * 1000) / 1000; }
  function arred2(n) { return Math.round(n * 100) / 100; }
  /* linha: {chave, codigo|null, novo|null, eans:[], qtd, vu (número|null)} */
  /* Exato (10/12/2026): quantidade e unitário como digitados; l.vu é o texto digitado. Sem arredondar. */
  var D = (globalThis.HGIAlmox || (typeof require === "function" ? require("./almox-calc.js") : null)).D;
  function qtdF(l) { var r = l.qtdTxt ? D.ler(l.qtdTxt) : null; return r ? r.f : (D.parse(l.qtd || 0) || D.zero()); }
  function vuF(l) { if (l.vu === null || l.vu === undefined || String(l.vu).trim() === "") return null; var r = D.ler(l.vu); return r ? r.f : null; }
  function totais(linhas, entrada) {
    var t = { linhas: linhas.length, qtd: 0, valor: 0, semValor: 0, qtdEx: D.zero(), valorEx: D.zero(), ipiEx: D.zero() };
    linhas.forEach(function (l) {
      t.qtdEx = D.add(t.qtdEx, qtdF(l));
      if (entrada) {
        var u = vuF(l);
        if (u === null) t.semValor++;
        else t.valorEx = D.add(t.valorEx, D.mul(qtdF(l), u));
        var ip = l.ipi ? D.ler(l.ipi) : null;
        if (ip) t.ipiEx = D.add(t.ipiEx, ip.f);
      }
    });
    t.qtd = D.num(t.qtdEx); t.valor = D.num(t.valorEx);
    return t;
  }
  /* Soma 1 (ou n) à linha com a chave; cria se não existir. Devolve a linha. */
  function somar(linhas, chave, criar, n) {
    n = n || 1;
    for (var i = 0; i < linhas.length; i++) {
      if (linhas[i].chave === chave) { linhas[i].qtd = D.num(D.add(qtdF(linhas[i]), D.parse(n))); linhas[i].qtdTxt = null; return linhas[i]; }
    }
    var l = Object.assign({ chave: chave, qtd: n, vu: null, eans: [] }, criar || {});
    l.qtd = n;
    linhas.push(l);
    return l;
  }
  /* Quantidade total pedida por código (várias linhas nunca repetem código, mas deixa seguro). */
  function problemas(linhas, tipo, saldoDe, obra) {
    var erros = [];
    if (!linhas.length) erros.push("O carrinho está vazio.");
    linhas.forEach(function (l) {
      var nome = (l.nome || l.chave);
      if (!(l.qtd > 0)) erros.push("Quantidade de " + nome + " precisa ser maior que zero.");
      if (tipo === "entrada") {
        var u = vuF(l);
        if (u === null) erros.push("Informe o valor unitário de " + nome + ".");
        else if (D.cmp(u, D.zero()) < 0) erros.push("Valor unitário de " + nome + " não pode ser negativo.");
      } else {
        var s = saldoDe(l.codigo);
        if (s === null || s === undefined) erros.push(nome + " não está cadastrado.");
        else if (l.qtd > s + 1e-9) erros.push("Saldo de " + nome + " é " + s + ". Não dá para retirar " + l.qtd + ".");
      }
    });
    if (tipo === "saida" && !String(obra || "").trim()) erros.push("Informe a obra da retirada.");
    return erros;
  }

  /* ---------- Code128 ---------- */
  var P = ["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"];
  var START_B = 104, START_C = 105, CODE_C = 99, CODE_B = 100, STOP = 106;
  /* Valores de símbolo para o texto: C para pares de dígitos, B para o resto (ASCII 32–126). */
  function simbolos128(texto) {
    var s = String(texto);
    if (!s.length) throw new Error("Texto vazio para o código de barras.");
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); if (c < 32 || c > 126) throw new Error("Caractere fora do Code128 B: " + s.charAt(i)); }
    var v = [];
    var i = 0;
    var modo = null;
    function digitosAdiante(p) { var n = 0; while (p + n < s.length && s.charCodeAt(p + n) >= 48 && s.charCodeAt(p + n) <= 57) n++; return n; }
    while (i < s.length) {
      var d = digitosAdiante(i);
      var usarC = (modo === "C" && d >= 2) || (modo !== "C" && ((i === 0 && (d === s.length ? d >= 2 : d >= 4)) || (i > 0 && d >= 6)));
      if (usarC) {
        if (modo === null) v.push(START_C); else if (modo !== "C") v.push(CODE_C);
        modo = "C";
        var pares = d - (d % 2);
        for (var j = 0; j < pares; j += 2) v.push(parseInt(s.substr(i + j, 2), 10));
        i += pares;
      } else {
        if (modo === null) v.push(START_B); else if (modo !== "B") v.push(CODE_B);
        modo = "B";
        v.push(s.charCodeAt(i) - 32);
        i++;
      }
    }
    var soma = v[0];
    for (var k = 1; k < v.length; k++) soma += v[k] * k;
    v.push(soma % 103);
    v.push(STOP);
    return v;
  }
  /* Barras: lista de larguras (barra, espaço, barra, ...) em módulos. */
  function larguras128(texto) {
    var out = [];
    simbolos128(texto).forEach(function (v) { P[v].split("").forEach(function (c) { out.push(+c); }); });
    return out;
  }
  /* SVG com as barras. mod = largura do módulo em unidades do SVG; altura em unidades; silêncio em módulos. */
  function svg128(texto, opt) {
    opt = opt || {};
    var mod = opt.mod || 2, alt = opt.altura || 60, quiet = opt.quiet == null ? 10 : opt.quiet;
    var w = larguras128(texto);
    var x = quiet * mod, barras = "";
    for (var i = 0; i < w.length; i++) {
      var larg = w[i] * mod;
      if (i % 2 === 0) barras += '<rect x="' + x + '" y="0" width="' + larg + '" height="' + alt + '"/>';
      x += larg;
    }
    var total = x + quiet * mod;
    return '<svg xmlns="http://www.w3.org/2000/svg" class="bc" viewBox="0 0 ' + total + " " + alt + '" preserveAspectRatio="none" role="img" aria-label="Código de barras ' + String(texto).replace(/[^A-Za-z0-9 ]/g, "") + '" shape-rendering="crispEdges"><rect width="' + total + '" height="' + alt + '" fill="#fff"/><g fill="#000">' + barras + "</g></svg>";
  }

  return {
    chaveEan: chaveEan,
    acharPorCodigo: acharPorCodigo,
    eansDoItem: eansDoItem,
    totais: totais,
    somar: somar,
    problemas: problemas,
    simbolos128: simbolos128,
    larguras128: larguras128,
    svg128: svg128
  };
});
