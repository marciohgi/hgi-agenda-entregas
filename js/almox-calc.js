/* Almoxarifado (pedido do Márcio, 04/12/2026): cálculos puros do extrato e do saldo.
   Item = produto + marca + unidade. Cada item tem um código de 8 dígitos, criado no primeiro lançamento. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HGIAlmox = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  var CATEGORIAS_BASE = ["Elétrico", "Hidráulico", "Gás", "QDC"];
  var UNIDADES_BASE = ["un", "m", "rolo", "cx", "pç", "kg"];
  var CAMPOS_TEXTO = ["produto", "marca", "categoria", "unidade", "obra", "observacao", "responsavelNome", "nf", "nfSerie"];

  /* Tipo de documento do lançamento (pedido do Márcio, 10/12/2026 14h22). Sem tipoDoc = Nota fiscal. */
  var TIPOS_DOC = {
    nota: { id: "nota", nome: "Nota fiscal", curto: "NF", numero: "Nº da NF", emissao: "Emissão da NF", total: "Total da NF", totalCsv: "TOTAL DA NF", serie: true, obrigNumero: true },
    cupom: { id: "cupom", nome: "Cupom fiscal", curto: "Cupom", numero: "Nº do cupom", emissao: "Emissão do cupom", total: "Total do cupom", totalCsv: "TOTAL DO CUPOM", serie: false, obrigNumero: true },
    recibo: { id: "recibo", nome: "Recibo", curto: "Recibo", numero: "Nº do recibo", emissao: "Emissão do recibo", total: "Total do recibo", totalCsv: "TOTAL DO RECIBO", serie: false, obrigNumero: false }
  };
  function tipoDocId(v) { return v && TIPOS_DOC[v] ? v : "nota"; }
  function tipoDocDe(v) { return TIPOS_DOC[tipoDocId(v)]; }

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
  /* Valor guardado como fração {n, d} de BigInt; o texto digitado fica guardado à parte para mostrar todas as casas. */
  var D = {
    zero: function () { return { n: 0n, d: 1n }; },
    /* ---------- separador decimal x milhar ----------
       Vírgula ou ponto valem como decimal. Um separador só, uma vez só = decimal ("2.1625", "3.14159", "2,162").
       Separador repetido, ou os dois tipos juntos (o último é o decimal) = milhar ("1.234.567", "1.234,56").
       Caso ambíguo: ponto único com exatamente 3 casas e parte inteira de 1 a 3 dígitos ("1.500"). Se a outra coluna do
       mesmo lançamento usa vírgula decimal, o ponto é milhar; sem pista, vale decimal. Prefira vírgula para o decimal. */
    analisar: function (v, o) {
      o = o || {};
      var s = String(v).trim().replace(/^R\$\s*/i, "").replace(/\s+/g, "");
      var neg = s[0] === "-"; if (s[0] === "-" || s[0] === "+") s = s.slice(1);
      if (!/^[0-9.,]+$/.test(s) || !/[0-9]/.test(s)) return null;
      var nc = (s.match(/,/g) || []).length, np = (s.match(/\./g) || []).length;
      var inteiro, frac = "", ambiguo = false;
      if (nc && np) {
        var dec = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
        var i = s.lastIndexOf(dec);
        inteiro = s.slice(0, i).replace(/[.,]/g, ""); frac = s.slice(i + 1);
        if (/[.,]/.test(frac)) return null;
      } else if (nc || np) {
        var sep = nc ? "," : ".", partes = s.split(sep);
        var milhar;
        if (partes.length > 2) milhar = true;
        else if (sep === "." && /^\d{1,3}$/.test(partes[0]) && partes[0] !== "0" && /^\d{3}$/.test(partes[1])) {
          ambiguo = true;
          milhar = !!o.virgulaDecimal;
        } else milhar = false;
        if (milhar) {
          if (!/^\d{1,3}$/.test(partes[0]) || partes[0] === "0") return null;
          for (var k = 1; k < partes.length; k++) if (!/^\d{3}$/.test(partes[k])) return null;
          inteiro = partes.join("");
        } else { inteiro = partes[0]; frac = partes[1]; }
      } else inteiro = s;
      if (!/^\d*$/.test(inteiro) || !/^\d*$/.test(frac)) return null;
      inteiro = inteiro.replace(/^0+(?=\d)/, ""); if (inteiro === "") inteiro = "0";
      return { neg: neg && /[1-9]/.test(inteiro + frac), inteiro: inteiro, frac: frac, ambiguo: ambiguo };
    },
    /* Tem vírgula usada como decimal? (pista para o caso ambíguo do ponto) */
    virgulaDecimal: function (v) {
      var s = String(v == null ? "" : v);
      var c = s.lastIndexOf(","), p = s.lastIndexOf(".");
      return c >= 0 && c > p;
    },
    parse: function (v, o) {
      if (v === null || v === undefined) return null;
      if (typeof v === "object" && typeof v.n === "bigint") return v;
      if (typeof v === "number") { if (!isFinite(v)) return null; v = String(v); if (/e/i.test(v)) v = Number(v).toFixed(20).replace(/0+$/, ""); }
      var a = D.analisar(v, o);
      if (!a) return null;
      var n = BigInt((a.inteiro + a.frac).replace(/^0+/, "") || "0");
      if (a.neg) n = -n;
      return { n: n, d: 10n ** BigInt(a.frac.length) };
    },
    /* Devolve {f, txt, ambiguo}: f = fração exata; txt = como foi digitado (vírgula decimal, sem milhar, zeros à direita mantidos). */
    ler: function (v, o) {
      var f = D.parse(v, o);
      if (!f) return null;
      var txt, amb = false;
      if (typeof v === "object") txt = D.fmt(f, 0, false);
      else {
        var a = D.analisar(v, o);
        amb = a.ambiguo;
        txt = (a.neg ? "-" : "") + a.inteiro + (a.frac ? "," + a.frac : "");
      }
      return { f: f, txt: txt, ambiguo: amb };
    },
    cmp: function (a, b) { var x = a.n * b.d - b.n * a.d; return x < 0n ? -1 : x > 0n ? 1 : 0; },
    add: function (a, b) { return { n: a.n * b.d + b.n * a.d, d: a.d * b.d }; },
    sub: function (a, b) { return { n: a.n * b.d - b.n * a.d, d: a.d * b.d }; },
    mul: function (a, b) { return { n: a.n * b.n, d: a.d * b.d }; },
    div: function (a, b) { if (b.n === 0n) return null; var d = a.d * b.n, n = a.n * b.d; if (d < 0n) { d = -d; n = -n; } return { n: n, d: d }; },
    neg: function (a) { return { n: -a.n, d: a.d }; },
    zero_: function (a) { return !a || a.n === 0n; },
    num: function (a) { return a ? Number(a.n) / Number(a.d) : null; },
    /* Expansão decimal: até 'min' casas no mínimo; se terminar, mostra todas as casas (até 'max'); se não terminar (dízima),
       corta em 'max' casas. reduzZeros: tira zeros à direita acima de 'min'. */
    partes: function (a, min, max) {
      min = min || 0; max = max == null ? 12 : max;
      var neg = a.n < 0n, n = neg ? -a.n : a.n;
      var ip = n / a.d, r = n % a.d, fr = "";
      while (r !== 0n && fr.length < max) { r *= 10n; fr += String(r / a.d); r = r % a.d; }
      return { neg: neg, ip: String(ip), fr: fr, dizima: r !== 0n };
    },
    fmt: function (a, min, milhar, max) {
      if (!a) return "—";
      var p = D.partes(a, 0, max == null ? 12 : max);
      var fr = p.fr;
      while (fr.length > (min || 0) && fr[fr.length - 1] === "0") fr = fr.slice(0, -1);
      while (fr.length < (min || 0)) fr += "0";
      var ip = milhar === false ? p.ip : p.ip.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      return (p.neg ? "-" : "") + ip + (fr ? "," + fr : "") + (max != null && p.dizima ? "…" : "");
    },
    /* Arredonda (meio para cima) para 'casas' casas — só para exibição em R$. */
    arred: function (a, casas) {
      var f = 10n ** BigInt(casas);
      var n = a.n * f, q = n / a.d, r = n % a.d;
      var neg = n < 0n; if (neg) r = -r;
      if (r * 2n >= a.d) q += neg ? -1n : 1n;
      return { n: q, d: f };
    },
    moeda: function (a) {
      if (!a) return "—";
      var r = D.arred(a, 2);
      var neg = r.n < 0n, n = neg ? -r.n : r.n;
      var ip = String(n / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, "."), fr = String(n % 100n).padStart(2, "0");
      return (neg ? "-" : "") + "R$\u00a0" + ip + "," + fr;
    }
  };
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
  /* Lê um valor do banco: prefere o texto digitado (campo Txt, guarda todas as casas); senão o número antigo. */
  function lerBanco(txt, numero) {
    if (typeof txt === "string" && txt.trim()) { var r = D.ler(txt); if (r) return r; }
    if (typeof numero === "number" && isFinite(numero)) return D.ler(numero);
    return null;
  }
  function dataBR(iso) { return iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : ""; }
  /* Custo médio ponderado, exato (frações): a entrada soma quantidade × unitário no estoque em R$;
     a saída baixa o estoque pelo unitário informado (se houver) ou, na falta, pelo custo médio exato até então.
     Se o saldo em quantidade zera, o saldo em R$ também zera. O IPI acompanha o valor, proporcional na saída. */
  function aplicarCusto(est, tipo, qtd, unitario, ipi, totalForcado) {
    est = est || {};
    var q0 = est.q || D.zero(), v0 = est.v || D.zero(), i0 = est.ipi || D.zero();
    var medio = D.cmp(q0, D.zero()) > 0 ? D.div(v0, q0) : null;
    var un, tot, q1, v1, ipiMov, i1;
    if (tipo === "entrada") {
      un = unitario || null;
      tot = totalForcado ? totalForcado : (un === null ? D.zero() : D.mul(qtd, un));
      ipiMov = ipi || D.zero();
      q1 = D.add(q0, qtd);
      v1 = D.add(v0, tot);
      i1 = D.add(i0, ipiMov);
    } else {
      if (unitario) { un = unitario; tot = D.mul(qtd, un); }
      else if (medio) { tot = D.div(D.mul(v0, qtd), q0); un = medio; }
      else { un = null; tot = D.zero(); }
      q1 = D.sub(q0, qtd);
      if (D.cmp(q1, D.zero()) <= 0) { ipiMov = i0; q1 = D.zero(); v1 = D.zero(); i1 = D.zero(); }
      else {
        v1 = D.sub(v0, tot);
        ipiMov = D.cmp(q0, D.zero()) > 0 ? D.div(D.mul(i0, qtd), q0) : D.zero();
        i1 = D.sub(i0, ipiMov);
      }
    }
    var medioApos = D.cmp(q1, D.zero()) > 0 ? D.div(v1, q1) : (tipo === "entrada" ? un : medio);
    return { q: q1, v: v1, ipi: i1, unitario: un, total: tot, ipiMov: ipiMov, medioAntes: medio, medioApos: medioApos };
  }
  function rs(f) { return f == null ? null : D.moeda(f); }
  /* Extrato em ordem cronológica, com o saldo do item (qtd e R$) depois de cada movimento. */
  function extrato(itens, movs) {
    var est = {};
    return lista(movs).map(function (m) {
      var it = (itens || {})[m.codigo] || {};
      var qL = lerBanco(m.qtdTxt, m.qtd) || { f: D.zero(), txt: "0" };
      var uL = lerBanco(m.valorUnitarioTxt, m.valorUnitario);
      var iL = lerBanco(m.ipiTxt, m.ipi);
      /* Valor total digitado/gravado (entrada): vale o texto exato do banco. Sem texto (lançamentos antigos), qtd × unitário. */
      var tL = m.tipo === "entrada" && typeof m.valorTotalTxt === "string" && m.valorTotalTxt.trim() ? D.ler(m.valorTotalTxt) : null;
      var r = aplicarCusto(est[m.codigo], m.tipo, qL.f, uL ? uL.f : null, iL ? iL.f : null, tL ? tL.f : null);
      est[m.codigo] = { q: r.q, v: r.v, ipi: r.ipi };
      var un = r.unitario;
      var totComIpi = D.add(r.total, r.ipiMov || D.zero());
      var saldoComIpi = D.add(r.v, r.ipi);
      return Object.assign({}, m, {
        produto: m.produto || it.produto || "",
        marca: m.marca != null ? m.marca : (it.marca || ""),
        categoria: m.categoria || it.categoria || "",
        unidade: m.unidade || it.unidade || "",
        nf: m.nf || "",
        tipoDoc: tipoDocId(m.tipoDoc),
        notaId: m.notaId || "",
        nfSerie: m.nfSerie || "",
        nfEmissao: m.nfEmissao || "",
        sinal: m.tipo === "entrada" ? 1 : -1,
        qtd: D.num(qL.f),
        qtdEx: qL.f,
        qtdTxt: qL.txt,
        saldoApos: D.num(r.q),
        saldoAposEx: r.q,
        valorUnitario: un == null ? null : D.num(un),
        unitarioEx: un,
        /* unitário exatamente como digitado; na saída sem unitário, o custo médio (calculado) */
        unitarioTxt: uL ? uL.txt : (un == null ? null : D.fmt(un, 2, false, 6)),
        unitarioInformado: !!uL,
        valorTotal: D.num(r.total),
        totalEx: r.total,
        totalTxt: D.fmt(r.total, 2, true, 6),
        ipiEx: r.ipiMov || D.zero(),
        ipiTxt: iL ? iL.txt : D.fmt(r.ipiMov || D.zero(), 2, true, 6),
        ipiInformado: !!iL,
        ipiAliquota: m.ipiAliquota != null ? m.ipiAliquota : null,
        ipiAliquotaTxt: m.ipiAliquotaTxt || (m.ipiAliquota != null ? D.fmt(D.ler(m.ipiAliquota).f, 0) : ""),
        totalComIpiEx: totComIpi,
        saldoValorApos: D.num(r.v),
        saldoValorEx: r.v,
        saldoIpiEx: r.ipi,
        saldoComIpiEx: saldoComIpi,
        custoMedioApos: r.medioApos == null ? null : D.num(r.medioApos),
        custoMedioAntes: r.medioAntes == null ? null : D.num(r.medioAntes),
        custoMedioAposEx: r.medioApos,
        custoMedioAntesEx: r.medioAntes,
        dataChegada: m.dataChegada || diaSP(m.em),
        chegadaInformada: !!m.dataChegada
      });
    });
  }
  /* Saldo atual de cada item cadastrado (quantidade, custo médio e valor em estoque). */
  function saldos(itens, movs) {
    var out = {};
    var z = D.zero();
    Object.keys(itens || {}).forEach(function (c) {
      var it = itens[c];
      out[c] = Object.assign({}, it, { codigo: c, entradas: 0, saidas: 0, saldo: 0, valorEntradas: 0, valorSaidas: 0, valorEstoque: 0, custoMedio: null, ultimaEm: null, obras: [], notas: [],
        entradasEx: z, saidasEx: z, saldoEx: z, valorEntradasEx: z, valorSaidasEx: z, valorEstoqueEx: z, ipiEstoqueEx: z, estoqueComIpiEx: z, custoMedioEx: null });
    });
    extrato(itens, movs).forEach(function (m) {
      var o = out[m.codigo];
      if (!o) return;
      if (m.tipo === "entrada") {
        o.entradasEx = D.add(o.entradasEx, m.qtdEx);
        o.valorEntradasEx = D.add(o.valorEntradasEx, m.totalEx);
      } else {
        o.saidasEx = D.add(o.saidasEx, m.qtdEx);
        o.valorSaidasEx = D.add(o.valorSaidasEx, m.totalEx);
      }
      o.entradas = D.num(o.entradasEx); o.saidas = D.num(o.saidasEx);
      o.valorEntradas = D.num(o.valorEntradasEx); o.valorSaidas = D.num(o.valorSaidasEx);
      o.saldo = m.saldoApos; o.saldoEx = m.saldoAposEx;
      o.valorEstoque = m.saldoValorApos; o.valorEstoqueEx = m.saldoValorEx;
      o.ipiEstoqueEx = m.saldoIpiEx; o.estoqueComIpiEx = m.saldoComIpiEx;
      o.custoMedio = m.custoMedioApos; o.custoMedioEx = m.custoMedioAposEx;
      o.ultimaEm = m.em || o.ultimaEm;
      if (m.obra && o.obras.indexOf(m.obra) < 0) o.obras.push(m.obra);
      if (m.nf && o.notas.indexOf(m.nf) < 0) o.notas.push(m.nf);
    });
    return out;
  }
  /* Totais do recorte atual (filtro), no modelo de extrato bancário. */
  function totais(linhas) {
    var z = D.zero();
    var t = { entradas: 0, saidas: 0, valorEntradas: 0, valorSaidas: 0, nEntradas: 0, nSaidas: 0,
      entradasEx: z, saidasEx: z, valorEntradasEx: z, valorSaidasEx: z, ipiEntradasEx: z, ipiSaidasEx: z };
    (linhas || []).forEach(function (m) {
      if (m.tipo === "entrada") { t.entradasEx = D.add(t.entradasEx, m.qtdEx); t.valorEntradasEx = D.add(t.valorEntradasEx, m.totalEx); t.ipiEntradasEx = D.add(t.ipiEntradasEx, m.ipiEx); t.nEntradas++; }
      else { t.saidasEx = D.add(t.saidasEx, m.qtdEx); t.valorSaidasEx = D.add(t.valorSaidasEx, m.totalEx); t.ipiSaidasEx = D.add(t.ipiSaidasEx, m.ipiEx); t.nSaidas++; }
    });
    t.saldoQtdEx = D.sub(t.entradasEx, t.saidasEx);
    t.saldoValorEx = D.sub(t.valorEntradasEx, t.valorSaidasEx);
    t.ipiSaldoEx = D.sub(t.ipiEntradasEx, t.ipiSaidasEx);
    t.entradasComIpiEx = D.add(t.valorEntradasEx, t.ipiEntradasEx);
    ["entradas", "saidas", "saldoQtd"].forEach(function (k) { t[k] = D.num(t[k + "Ex"]); });
    ["valorEntradas", "valorSaidas", "saldoValor"].forEach(function (k) { t[k] = D.num(t[k + "Ex"]); });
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
  /* f: {busca, produto, marca, obra, categoria, tipo, de, ate} (de/ate = AAAA-MM-DD) */
  function filtrar(linhas, f) {
    f = f || {};
    var b = norm(f.busca);
    return linhas.filter(function (m) {
      var ok = true;
      ["produto", "marca", "obra", "categoria", "responsavelNome", "nf"].forEach(function (k) {
        if (ok && f[k] && norm(m[k]) !== norm(f[k])) ok = false;
      });
      if (!ok) return false;
      if (f.tipo && m.tipo !== f.tipo) return false;
      if (f.tipoDoc && tipoDocId(m.tipoDoc) !== f.tipoDoc) return false;
      var d = diaSP(m.em);
      if (f.de && d < f.de) return false;
      if (f.ate && d > f.ate) return false;
      var dc = m.dataChegada || d;
      if (f.chegadaDe && dc < f.chegadaDe) return false;
      if (f.chegadaAte && dc > f.chegadaAte) return false;
      if (b) {
        var alvo = norm([m.codigo, m.produto, m.marca, m.categoria, m.unidade, m.obra, m.observacao, m.responsavelNome, m.nf, m.nfSerie, tipoDocDe(m.tipoDoc).nome].join(" "));
        var partes = b.split(" ");
        for (var i = 0; i < partes.length; i++) if (alvo.indexOf(partes[i]) < 0) return false;
      }
      return true;
    });
  }
  function fmtQtd(n) {
    if (n === null || n === undefined) return "—";
    if (typeof n === "object" && typeof n.n === "bigint") return D.fmt(n);
    if (!isFinite(n)) return "—";
    var f = D.parse(n);
    return f ? D.fmt(f) : "—";
  }
  /* R$ com 2 casas (arredondado só na exibição). Se o valor exato tem mais casas e muda nos centavos, mostra o exato embaixo. */
  function fmtRS(f) { return f == null ? "—" : D.moeda(f); }
  /* Custo médio é calculado (divisão) e pode ser dízima: mostra até 6 casas e "…" se não terminar. */
  function fmtMedioRS(f) { return f == null ? "—" : (f.n < 0n ? "-" : "") + "R$\u00a0" + D.fmt({ n: f.n < 0n ? -f.n : f.n, d: f.d }, 2, true, 6); }
  function exatoDifere(f) {
    if (!f) return false;
    var r = D.arred(f, 2);
    return D.cmp(r, f) !== 0;
  }
  function fmtExatoRS(f) { return f == null ? "" : (f.n < 0n ? "-" : "") + "R$\u00a0" + D.fmt({ n: f.n < 0n ? -f.n : f.n, d: f.d }, 2); }
  function csvCampo(v) {
    var s = String(v == null ? "" : v);
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csvDec(f, sinal, min) {
    if (f == null) return "";
    var x = sinal === -1 ? D.neg(f) : f;
    return D.fmt(x, min || 0, false, 6);
  }
  /* Documento (nota, cupom ou recibo) a que a entrada pertence. Chave = tipo + número normalizado; sem número, vale o lote (notaId). */
  function chaveDoc(m) {
    if (m.tipo !== "entrada") return "";
    var t = tipoDocId(m.tipoDoc);
    if (m.nf) return t + "|" + norm(m.nf);
    if (m.notaId) return t + "|#" + m.notaId;
    return "";
  }
  /* Totais por documento (só entradas). Linhas sem número e sem lote não entram. */
  function totaisPorNf(linhas) {
    var out = {};
    (linhas || []).forEach(function (m) {
      var k = chaveDoc(m);
      if (!k) return;
      var o = out[k] || (out[k] = { chave: k, nf: m.nf || "", tipoDoc: tipoDocId(m.tipoDoc), n: 0, semIpi: D.zero(), ipi: D.zero(), comIpi: D.zero() });
      o.n++;
      o.semIpi = D.add(o.semIpi, m.totalEx || D.zero());
      o.ipi = D.add(o.ipi, m.ipiEx || D.zero());
      o.comIpi = D.add(o.semIpi, o.ipi);
    });
    return out;
  }
  function csvExtrato(linhas) {
    var cab = ["Data de chegada", "Lançado em (data e hora)", "Tipo", "Código", "Produto", "Marca", "Categoria", "Unidade", "Quantidade", "Saldo após", "Tipo de documento", "Nº do documento", "Série", "Emissão do documento",
      "Valor unitário", "Total sem IPI", "IPI", "Alíquota IPI (%)", "Total com IPI", "Saldo em R$ após (sem IPI)", "IPI no saldo", "Saldo em R$ após (com IPI)", "Obra", "Responsável", "Observação",
      "Itens do documento (no filtro)", "Total do documento sem IPI", "IPI do documento", "Total do documento com IPI"];
    var out = [cab.join(";")];
    var porNf = totaisPorNf(linhas);
    var ultimo = {};
    linhas.forEach(function (m, i) { var k = chaveDoc(m); if (k) ultimo[k] = i; });
    linhas.forEach(function (m, i) {
      var k = chaveDoc(m);
      var tn = (k && ultimo[k] === i) ? porNf[k] : null;
      out.push([dataBR(m.dataChegada), dataHoraSP(m.em), m.tipo === "entrada" ? "Entrada" : "Saída", m.codigo, m.produto, m.marca, m.categoria, m.unidade,
        csvDec(m.qtdEx, m.sinal), csvDec(m.saldoAposEx),
        m.tipo === "entrada" ? tipoDocDe(m.tipoDoc).nome : "", m.nf || "", m.nfSerie || "", m.nfEmissao ? dataBR(m.nfEmissao) : "",
        m.unitarioTxt == null ? "" : m.unitarioTxt,
        csvDec(m.totalEx, m.sinal, 2),
        csvDec(m.ipiEx, m.sinal, 2),
        m.ipiAliquotaTxt || "",
        csvDec(m.totalComIpiEx, m.sinal, 2),
        csvDec(m.saldoValorEx, 1, 2), csvDec(m.saldoIpiEx, 1, 2), csvDec(m.saldoComIpiEx, 1, 2),
        m.obra, m.responsavelNome, m.observacao,
        tn ? tn.n : "", tn ? csvDec(tn.semIpi, 1, 2) : "", tn ? csvDec(tn.ipi, 1, 2) : "", tn ? csvDec(tn.comIpi, 1, 2) : ""].map(csvCampo).join(";"));
      if (tn) {
        var td = tipoDocDe(tn.tipoDoc);
        out.push([dataBR(m.dataChegada), "", td.totalCsv, "", td.curto + (tn.nf ? " " + tn.nf : "") + " · " + tn.n + (tn.n === 1 ? " item" : " itens"), "", "", "", "", "", td.nome, tn.nf, "", "",
          "", csvDec(tn.semIpi, 1, 2), csvDec(tn.ipi, 1, 2), "", csvDec(tn.comIpi, 1, 2), "", "", "", "", "", "",
          tn.n, csvDec(tn.semIpi, 1, 2), csvDec(tn.ipi, 1, 2), csvDec(tn.comIpi, 1, 2)].map(csvCampo).join(";"));
      }
    });
    return "\ufeff" + out.join("\r\n");
  }
  /* ---------- edição de lançamento (pedido do Márcio, 10/12/2026 14h22) ---------- */
  /* Movimentos que fazem parte do mesmo documento (mesmo lote notaId ou mesmo tipo + número). Só entradas. */
  function grupoDoc(movs, id) {
    var m = (movs || {})[id];
    if (!m) return [];
    if (m.tipo !== "entrada") return [id];
    var k = chaveDoc(m);
    return Object.keys(movs).filter(function (x) {
      var o = movs[x];
      if (!o || o.tipo !== "entrada") return false;
      return x === id || (m.notaId && o.notaId === m.notaId) || (k && chaveDoc(o) === k);
    });
  }
  /* Confere se algum item fica com saldo negativo em algum ponto do histórico. Devolve o primeiro problema ou null. */
  function saldoNegativo(itens, movs, codigos) {
    var q = {};
    var quais = {};
    (codigos || []).forEach(function (c) { quais[c] = 1; });
    var ruim = null;
    lista(movs).forEach(function (m) {
      if (ruim || !quais[m.codigo]) return;
      var qL = lerBanco(m.qtdTxt, m.qtd);
      var f = qL ? qL.f : D.zero();
      q[m.codigo] = m.tipo === "entrada" ? D.add(q[m.codigo] || D.zero(), f) : D.sub(q[m.codigo] || D.zero(), f);
      if (D.cmp(q[m.codigo], D.zero()) < 0) ruim = { codigo: m.codigo, produto: m.produto || ((itens || {})[m.codigo] || {}).produto || "", em: m.em, saldo: q[m.codigo] };
    });
    return ruim;
  }
  var CHAVES_EDICAO = ["qtdTxt", "valorUnitarioTxt", "valorTotalTxt", "ipiTxt", "ipiAliquotaTxt", "tipoDoc", "nf", "nfSerie", "nfEmissao", "dataChegada", "codigo", "produto"];
  var ROTULOS_EDICAO = { qtdTxt: "Quantidade", valorUnitarioTxt: "Valor unitário", valorTotalTxt: "Valor total", ipiTxt: "IPI", ipiAliquotaTxt: "Alíquota IPI (%)", tipoDoc: "Tipo de documento", nf: "Número", nfSerie: "Série", nfEmissao: "Emissão", dataChegada: "Data de chegada", codigo: "Código", produto: "Produto" };
  /* Compara o lançamento gravado (orig) com o que foi digitado (novo) e devolve só o que mudou:
     set = campos a gravar (null apaga o campo opcional), antes/depois = textos para o registro de auditoria.
     novo: { q:{f,txt}, u:{f,txt}|null, total:{f,txt}|null (digitado) , ipi, aliq, tipoDoc, nf, nfSerie, nfEmissao, dataChegada, codigo, item }.
     opts.soCab: só tipo, número, série, emissão e chegada (edição do cabeçalho aplicada aos outros itens da nota). */
  function diffEdicao(orig, novo, opts) {
    opts = opts || {};
    var set = {}, antes = {}, depois = {};
    var entrada = orig.tipo === "entrada";
    function reg(k, a, d) { antes[k] = a == null ? "" : String(a); depois[k] = d == null ? "" : String(d); }
    function texto(campo, atual, novoV) {
      atual = atual == null ? "" : String(atual); novoV = novoV == null ? "" : String(novoV);
      if (atual !== novoV) { set[campo] = novoV; reg(campo, atual, novoV); }
    }
    if (entrada) {
      var tdA = tipoDocId(orig.tipoDoc), tdN = tipoDocId(novo.tipoDoc);
      if (tdA !== tdN) { set.tipoDoc = tdN; reg("tipoDoc", tdA, tdN); }
    }
    texto("nf", orig.nf, novo.nf);
    texto("nfSerie", orig.nfSerie, novo.nfSerie);
    texto("nfEmissao", orig.nfEmissao, novo.nfEmissao);
    var chA = orig.dataChegada || diaSP(orig.em);
    if (novo.dataChegada && novo.dataChegada !== chA) { set.dataChegada = novo.dataChegada; reg("dataChegada", chA, novo.dataChegada); }
    if (opts.soCab) return { set: set, antes: antes, depois: depois, mudou: Object.keys(depois).length > 0 };

    var qA = lerBanco(orig.qtdTxt, orig.qtd) || { f: D.zero(), txt: "0" };
    var uA = lerBanco(orig.valorUnitarioTxt, orig.valorUnitario);
    var qMudou = qA.txt !== novo.q.txt, uMudou = (uA ? uA.txt : "") !== (novo.u ? novo.u.txt : "");
    if (qMudou) { set.qtd = D.num(novo.q.f); set.qtdTxt = novo.q.txt; reg("qtdTxt", qA.txt, novo.q.txt); }
    if (uMudou) {
      if (novo.u) { set.valorUnitario = D.num(novo.u.f); set.valorUnitarioTxt = novo.u.txt; }
      else { set.valorUnitario = null; set.valorUnitarioTxt = null; }
      reg("valorUnitarioTxt", uA ? uA.txt : "", novo.u ? novo.u.txt : "");
    }
    /* total: entrada vale o texto gravado (ou qtd × unitário nos antigos); saída só existe se houver unitário informado */
    var totA = null, totN = null;
    if (entrada) {
      var tL = typeof orig.valorTotalTxt === "string" && orig.valorTotalTxt.trim() ? D.ler(orig.valorTotalTxt) : null;
      totA = tL ? tL.f : (uA ? D.mul(qA.f, uA.f) : D.zero());
      totN = novo.total ? novo.total.f : (novo.u ? D.mul(novo.q.f, novo.u.f) : D.zero());
      if (qMudou || uMudou || D.cmp(totA, totN) !== 0) {
        var txtN = novo.total ? novo.total.txt : D.fmt(totN, 0, false);
        set.valorTotal = D.num(totN); set.valorTotalTxt = txtN;
        var txtA = tL ? tL.txt : D.fmt(totA, 0, false);
        if (txtA !== txtN && D.cmp(totA, totN) !== 0) reg("valorTotalTxt", txtA, txtN);
      }
    } else if (qMudou || uMudou) {
      if (novo.u) { var tS = D.mul(novo.q.f, novo.u.f); set.valorTotal = D.num(tS); set.valorTotalTxt = D.fmt(tS, 0, false); }
      else { set.valorTotal = null; set.valorTotalTxt = null; }
    }
    if (entrada) {
      var ipiA = lerBanco(orig.ipiTxt, orig.ipi);
      if (ipiA && D.cmp(ipiA.f, D.zero()) === 0) ipiA = null;
      var ipiN = null;
      if (novo.ipi) ipiN = novo.ipi;
      else if (novo.aliq) { var base = totN || D.zero(); var v = D.div(D.mul(base, novo.aliq.f), D.parse(100)); ipiN = { f: v, txt: D.fmt(v, 2, false, 6) }; }
      if (ipiN && D.cmp(ipiN.f, D.zero()) === 0) ipiN = null;
      if ((ipiA ? ipiA.txt : "") !== (ipiN ? ipiN.txt : "")) {
        if (ipiN) { set.ipi = D.num(ipiN.f); set.ipiTxt = ipiN.txt; } else { set.ipi = null; set.ipiTxt = null; }
        reg("ipiTxt", ipiA ? ipiA.txt : "", ipiN ? ipiN.txt : "");
      }
      var alA = orig.ipiAliquotaTxt || (orig.ipiAliquota != null ? D.ler(orig.ipiAliquota).txt : "");
      var alN = novo.aliq ? novo.aliq.txt : "";
      if (alA !== alN) {
        if (novo.aliq) { set.ipiAliquota = D.num(novo.aliq.f); set.ipiAliquotaTxt = novo.aliq.txt; } else { set.ipiAliquota = null; set.ipiAliquotaTxt = null; }
        reg("ipiAliquotaTxt", alA, alN);
      }
    }
    if (novo.codigo && novo.codigo !== orig.codigo && novo.item) {
      var it = novo.item;
      set.codigo = novo.codigo; set.produto = it.produto || ""; set.marca = it.marca || ""; set.categoria = it.categoria || ""; set.unidade = it.unidade || "";
      reg("codigo", orig.codigo, novo.codigo);
      reg("produto", orig.produto, it.produto || "");
    }
    return { set: set, antes: antes, depois: depois, mudou: Object.keys(depois).length > 0 };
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
    D: D,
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
    csvExtrato: csvExtrato,
    totaisPorNf: totaisPorNf,
    fmtRS: fmtRS,
    fmtExatoRS: fmtExatoRS,
    exatoDifere: exatoDifere,
    fmtMedioRS: fmtMedioRS,
    dataBR: dataBR,
    lerBanco: lerBanco,
    TIPOS_DOC: TIPOS_DOC,
    tipoDocId: tipoDocId,
    tipoDocDe: tipoDocDe,
    chaveDoc: chaveDoc,
    grupoDoc: grupoDoc,
    saldoNegativo: saldoNegativo,
    diffEdicao: diffEdicao,
    CHAVES_EDICAO: CHAVES_EDICAO,
    ROTULOS_EDICAO: ROTULOS_EDICAO
  };
});
