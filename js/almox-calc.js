/* Almoxarifado (pedido do Márcio, 04/12/2026): cálculos puros do extrato e do saldo.
   Item = produto + marca + unidade. Cada item tem um código de 8 dígitos, criado no primeiro lançamento. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HGIAlmox = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  var CATEGORIAS_BASE = ["Elétrico", "Hidráulico", "Gás", "QDC"];
  var UNIDADES_BASE = ["un", "m", "rolo", "cx", "pç", "kg"];
  var CAMPOS_TEXTO = ["produto", "marca", "fornecedor", "categoria", "unidade", "obra", "observacao", "responsavelNome", "nf", "nfSerie"];

  function norm(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  }
  function limpar(s) {
    return String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  }
  function chaveItem(produto, marca, unidade) {
    return norm(produto) + "|" + norm(marca) + "|" + norm(unidade);
  }
  function acharItem(itens, produto, marca, unidade) {
    var k = chaveItem(produto, marca, unidade);
    var ids = Object.keys(itens || {});
    for (var i = 0; i < ids.length; i++) {
      var it = itens[ids[i]];
      if (it && chaveItem(it.produto, it.marca, it.unidade) === k) return it;
    }
    return null;
  }
  /* Código de 8 dígitos (10000000–99999999) que ainda não existe. rnd: função que devolve [0,1). */
  function gerarCodigo(itens, rnd) {
    rnd = rnd || Math.random;
    for (var t = 0; t < 1000; t++) {
      var c = String(10000000 + Math.floor(rnd() * 90000000));
      if (!itens || !itens[c]) return c;
    }
    throw new Error("Não foi possível gerar um código livre.");
  }
  function num(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    var s = String(v).trim();
    if (!s) return null;
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  function arred(n) { return Math.round(n * 1000) / 1000; }
  function arred2(n) { return Math.round(n * 100) / 100; }
  /* Moeda pt-BR: aceita 1.234,56, 1234,56 ou 1234.56. */
  function moeda(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === "number") return isFinite(v) ? arred2(v) : null;
    var s = String(v).trim();
    if (!s) return null;
    s = s.replace(/R\$\s?/gi, "").trim();
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^-?\d{1,3}(\.\d{3})+(\.\d{1,2})?$/.test(s)) {
      var p = s.lastIndexOf(".");
      if (s.length - p - 1 <= 2) s = s.slice(0, p).replace(/\./g, "") + s.slice(p);
      else s = s.replace(/\./g, "");
    }
    var n = Number(s);
    return isFinite(n) ? arred2(n) : null;
  }
  function fmtMoeda(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    return Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }
  /* NF: só dígitos e, no máximo, um traço ou barra (ex.: 12345, 12345-1, 12345/1). */
  function limparNf(s) {
    s = limpar(s);
    return s.replace(/\s+/g, "");
  }
  function lista(movs) {
    return Object.keys(movs || {}).map(function (id) { return Object.assign({ id: id }, movs[id]); })
      .filter(function (m) { return m && (m.tipo === "entrada" || m.tipo === "saida") && typeof m.qtd === "number"; })
      .sort(function (a, b) { return (a.em || 0) - (b.em || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
  }
  /* Custo médio ponderado: a entrada soma quantidade × unitário no estoque em R$;
     a saída baixa o estoque pelo unitário informado (se houver) ou, na falta, pelo custo médio até então.
     Se o saldo em quantidade zera, o saldo em R$ também zera (evita resto de arredondamento). */
  function aplicarCusto(est, tipo, qtd, unitario) {
    est = est || { qtd: 0, valor: 0 };
    var q0 = est.qtd || 0, v0 = est.valor || 0;
    var medio = q0 > 0 ? arred2(v0 / q0) : null;
    var un, tot, q1, v1;
    if (tipo === "entrada") {
      un = (unitario === null || unitario === undefined) ? null : arred2(unitario);
      tot = un === null ? 0 : arred2(qtd * un);
      q1 = arred(q0 + qtd);
      v1 = arred2(v0 + tot);
    } else {
      un = (unitario === null || unitario === undefined) ? medio : arred2(unitario);
      tot = un === null ? 0 : arred2(qtd * un);
      q1 = arred(q0 - qtd);
      if (q1 <= 0.0000005) { q1 = 0; v1 = 0; }
      else v1 = arred2(v0 - tot);
    }
    var medioApos = q1 > 0 ? arred2(v1 / q1) : (tipo === "entrada" ? un : medio);
    return { qtd: q1, valor: v1, unitario: un, total: tot, medioAntes: medio, medioApos: medioApos };
  }
  /* Extrato em ordem cronológica, com o saldo do item (qtd e R$) depois de cada movimento. */
  function extrato(itens, movs) {
    var est = {};
    return lista(movs).map(function (m) {
      var it = (itens || {})[m.codigo] || {};
      var un = moeda(m.valorUnitario);
      var r = aplicarCusto(est[m.codigo], m.tipo, m.qtd, un);
      est[m.codigo] = { qtd: r.qtd, valor: r.valor };
      return Object.assign({}, m, {
        produto: m.produto || it.produto || "",
        marca: m.marca != null ? m.marca : (it.marca || ""),
        categoria: m.categoria || it.categoria || "",
        unidade: m.unidade || it.unidade || "",
        nf: m.nf || "",
        nfSerie: m.nfSerie || "",
        nfEmissao: m.nfEmissao || "",
        sinal: m.tipo === "entrada" ? 1 : -1,
        saldoApos: r.qtd,
        valorUnitario: r.unitario,
        valorTotal: r.total,
        saldoValorApos: r.valor,
        custoMedioApos: r.medioApos,
        custoMedioAntes: r.medioAntes
      });
    });
  }
  /* Saldo atual de cada item cadastrado (quantidade, custo médio e valor em estoque). */
  function saldos(itens, movs) {
    var out = {};
    Object.keys(itens || {}).forEach(function (c) {
      var it = itens[c];
      out[c] = Object.assign({}, it, { codigo: c, entradas: 0, saidas: 0, saldo: 0, valorEntradas: 0, valorSaidas: 0, valorEstoque: 0, custoMedio: null, ultimaEm: null, fornecedores: [], obras: [], notas: [] });
    });
    extrato(itens, movs).forEach(function (m) {
      var o = out[m.codigo];
      if (!o) return;
      if (m.tipo === "entrada") {
        o.entradas = arred(o.entradas + m.qtd);
        o.valorEntradas = arred2(o.valorEntradas + (m.valorTotal || 0));
      } else {
        o.saidas = arred(o.saidas + m.qtd);
        o.valorSaidas = arred2(o.valorSaidas + (m.valorTotal || 0));
      }
      o.saldo = m.saldoApos;
      o.valorEstoque = m.saldoValorApos;
      o.custoMedio = m.custoMedioApos;
      o.ultimaEm = m.em || o.ultimaEm;
      if (m.fornecedor && o.fornecedores.indexOf(m.fornecedor) < 0) o.fornecedores.push(m.fornecedor);
      if (m.obra && o.obras.indexOf(m.obra) < 0) o.obras.push(m.obra);
      if (m.nf && o.notas.indexOf(m.nf) < 0) o.notas.push(m.nf);
    });
    return out;
  }
  /* Totais do recorte atual (filtro), no modelo de extrato bancário. */
  function totais(linhas) {
    var t = { entradas: 0, saidas: 0, valorEntradas: 0, valorSaidas: 0, nEntradas: 0, nSaidas: 0 };
    (linhas || []).forEach(function (m) {
      if (m.tipo === "entrada") { t.entradas = arred(t.entradas + m.qtd); t.valorEntradas = arred2(t.valorEntradas + (m.valorTotal || 0)); t.nEntradas++; }
      else { t.saidas = arred(t.saidas + m.qtd); t.valorSaidas = arred2(t.valorSaidas + (m.valorTotal || 0)); t.nSaidas++; }
    });
    t.saldoQtd = arred(t.entradas - t.saidas);
    t.saldoValor = arred2(t.valorEntradas - t.valorSaidas);
    return t;
  }
  /* Valores já usados em cada coluna (para o menu suspenso), sem repetir maiúsc./acentos. */
  function opcoes(itens, movs, campo, base) {
    var visto = {};
    var out = [];
    function add(v) {
      v = limpar(v);
      if (!v) return;
      var k = norm(v);
      if (visto[k]) return;
      visto[k] = 1;
      out.push(v);
    }
    (base || []).forEach(add);
    var extra = [];
    Object.keys(itens || {}).forEach(function (c) { if (itens[c]) extra.push(itens[c][campo]); });
    Object.keys(movs || {}).forEach(function (id) { if (movs[id]) extra.push(movs[id][campo]); });
    extra.sort(function (a, b) { return norm(a) < norm(b) ? -1 : norm(a) > norm(b) ? 1 : 0; }).forEach(add);
    return out;
  }
  function diaSP(ms) {
    if (!ms) return "";
    var p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
    return p; // AAAA-MM-DD
  }
  function dataHoraSP(ms) {
    if (!ms) return "";
    var d = new Date(ms);
    var dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
    var hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
    return dia + " " + hora;
  }
  /* f: {busca, produto, marca, fornecedor, obra, categoria, tipo, de, ate} (de/ate = AAAA-MM-DD) */
  function filtrar(linhas, f) {
    f = f || {};
    var b = norm(f.busca);
    return linhas.filter(function (m) {
      var ok = true;
      ["produto", "marca", "fornecedor", "obra", "categoria", "responsavelNome", "nf"].forEach(function (k) {
        if (ok && f[k] && norm(m[k]) !== norm(f[k])) ok = false;
      });
      if (!ok) return false;
      if (f.tipo && m.tipo !== f.tipo) return false;
      var d = diaSP(m.em);
      if (f.de && d < f.de) return false;
      if (f.ate && d > f.ate) return false;
      if (b) {
        var alvo = norm([m.codigo, m.produto, m.marca, m.fornecedor, m.categoria, m.unidade, m.obra, m.observacao, m.responsavelNome, m.nf, m.nfSerie].join(" "));
        var partes = b.split(" ");
        for (var i = 0; i < partes.length; i++) if (alvo.indexOf(partes[i]) < 0) return false;
      }
      return true;
    });
  }
  function fmtQtd(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    return Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  }
  function csvCampo(v) {
    var s = String(v == null ? "" : v);
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csvExtrato(linhas) {
    var cab = ["Data e hora", "Tipo", "Código", "Produto", "Marca", "Fornecedor", "Categoria", "Unidade", "Quantidade", "Saldo após", "NF", "Série", "Emissão NF", "Valor unitário", "Valor total", "Saldo em R$ após", "Obra", "Responsável", "Observação"];
    var out = [cab.join(";")];
    linhas.forEach(function (m) {
      out.push([dataHoraSP(m.em), m.tipo === "entrada" ? "Entrada" : "Saída", m.codigo, m.produto, m.marca, m.fornecedor, m.categoria, m.unidade,
        String(m.sinal * m.qtd).replace(".", ","), String(m.saldoApos).replace(".", ","),
        m.nf || "", m.nfSerie || "", m.nfEmissao || "",
        m.valorUnitario == null ? "" : String(m.valorUnitario).replace(".", ","),
        m.valorTotal == null ? "" : String(m.sinal * m.valorTotal).replace(".", ","),
        m.saldoValorApos == null ? "" : String(m.saldoValorApos).replace(".", ","),
        m.obra, m.responsavelNome, m.observacao].map(csvCampo).join(";"));
    });
    return "\ufeff" + out.join("\r\n");
  }
  return {
    CATEGORIAS_BASE: CATEGORIAS_BASE,
    UNIDADES_BASE: UNIDADES_BASE,
    CAMPOS_TEXTO: CAMPOS_TEXTO,
    norm: norm,
    limpar: limpar,
    chaveItem: chaveItem,
    acharItem: acharItem,
    gerarCodigo: gerarCodigo,
    num: num,
    moeda: moeda,
    arred2: arred2,
    fmtMoeda: fmtMoeda,
    limparNf: limparNf,
    aplicarCusto: aplicarCusto,
    extrato: extrato,
    saldos: saldos,
    totais: totais,
    opcoes: opcoes,
    diaSP: diaSP,
    dataHoraSP: dataHoraSP,
    filtrar: filtrar,
    fmtQtd: fmtQtd,
    csvExtrato: csvExtrato
  };
});
