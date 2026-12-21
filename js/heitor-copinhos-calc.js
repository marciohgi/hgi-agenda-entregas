/* Cálculos puros das abas Copo Anual 2027, Copos Mensais e Prateleira & KPIs 2027.
   100% somente-leitura sobre /entregas, /clientes (cadastro do José) e /empreendimentos.
   ZERO dados inventados: o que não existe no banco retorna null ("Sem lançamento"). */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HGICopinhos2027 = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  var METAS_2027 = {
    faturamentoAnual: 12000000,
    faturamentoMensal: 1000000,
    ebitdaPct: 22,
    reservaCaixa: 600000,
    producaoDiariaAtual: 50,
    producaoDiaria2027: 75,
    producaoIndividualMesa: 12,
    otifPct: 96,
    coberturaPrateleiraDias: 30,
    alertaConcentracaoPct: 30
  };

  var MESES_NOME = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  var MESES_3 = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
  var PADROES = ["Minha Casa Minha Vida", "Médio Padrão", "Alto Padrão", "Altíssimo Padrão"];

  function norm(s) {
    return String(s || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
  }
  function isoOk(t) { return /^\d{4}-\d{2}-\d{2}$/.test(String(t || "")); }
  function num(v) {
    if (v === null || v === undefined || v === "") return null;
    var n = typeof v === "number" ? v : Number(String(v).replace(/\./g, "").replace(",", "."));
    return isFinite(n) && n >= 0 ? n : null;
  }
  function numRaw(v) {
    if (v === null || v === undefined || v === "") return null;
    var n = Number(v);
    return isFinite(n) && n >= 0 ? n : null;
  }

  /* Extrai a construtora a partir do nome do empreendimento/obra ou campo explícito. */
  function extrairConstrutora(o, nome) {
    if (o && o.construtora && String(o.construtora).trim()) return String(o.construtora).trim();
    var bruto = String(nome || (o && o.nome) || "").trim();
    if (!bruto) return "Sem identificação";
    var n = norm(bruto);
    if (/^7lm\b/.test(n)) return "7LM";
    if (/\badn\b|^ipanema\b/.test(n)) return "ADN";
    if (/^aorb/.test(n)) return "AORB";
    if (/^cba\b/.test(n)) return "CBA";
    if (/^city\b/.test(n)) return "City";
    if (/^ebm\b|\bsmart\s*36\b|\bn[ao]w\s*laguna\b/.test(n)) return "EBM";
    if (/^fgr\b/.test(n)) return "FGR";
    if (/^halsten\b/.test(n)) return "Halsten";
    if (/^koex\b/.test(n)) return "KOEX";
    if (/^om\b/.test(n)) return "OM";
    if (/^pizolato\b/.test(n)) return "Pizolato";
    if (/^terral\b/.test(n)) return "Terral";
    var sep = bruto.split(/\s+[-–—]\s+/);
    if (sep.length > 1 && sep[0].trim()) return sep[0].trim();
    var first = bruto.split(/\s+/)[0];
    return first || bruto;
  }

  /* Classifica o tipo principal (eletrica, hidraulica, gas, qdc). */
  function tipoPrincipal(o) {
    var t = norm((o && o.tipo) || "");
    if (t.indexOf("hidr") >= 0) return "hidraulica";
    if (t.indexOf("gas") >= 0) return "gas";
    if (t.indexOf("qdc") >= 0 || t.indexOf("disj") >= 0) return "qdc";
    if (t.indexOf("eletr") >= 0) return "eletrica";
    var ks = (o && o.kits && typeof o.kits === "object") ? o.kits : null;
    if (ks) {
      var ativos = Object.keys(ks).filter(function (k) { return ks[k] && ks[k].ativo; });
      if (ativos.some(function (k) { return k.indexOf("hidr") >= 0; })) return "hidraulica";
      if (ativos.some(function (k) { return k.indexOf("gas") >= 0; })) return "gas";
      if (ativos.length === 1 && ativos[0] === "qdc") return "qdc";
      if (ativos.length) return "eletrica";
    }
    return "eletrica";
  }

  function rotuloTipo(t) {
    return { eletrica: "Elétrica", hidraulica: "Hidráulica", gas: "Gás", qdc: "QDC" }[t] || "Elétrica";
  }

  function statusObra(o) {
    var s = norm((o && (o.status || o.statusCodigo)) || "");
    if (s.indexOf("conclu") >= 0 || s === "entregue" || s === "finalizado") return "concluido";
    if (o && o.entrouProducao === false) return "contrato";
    if (s.indexOf("contrat") >= 0 || s.indexOf("fechad") >= 0 || s.indexOf("prateleira") >= 0 || s.indexOf("aguard") >= 0) return "contrato";
    return "producao";
  }

  function rotuloStatus(s) {
    return { contrato: "Contrato fechado", producao: "Em produção", concluido: "Concluído" }[s] || "Em produção";
  }

  /* Mapa de preços de /empreendimentos por nome normalizado. */
  function mapaEmps(emps) {
    var m = {};
    Object.keys(emps || {}).forEach(function (id) {
      var e = emps[id];
      if (e && e.nome) m[norm(e.nome)] = e;
    });
    return m;
  }

  /* Calcula quantidade e valor de uma entrega usando os dados reais (mesma lógica do painel Heitor). */
  function valorEntrega(o, mapa) {
    var qtdBase = numRaw(o && o.qtd) || 0;
    var tr = numRaw(o && o.valorReal);
    var tp = numRaw(o && o.valorProjetado);
    var st = statusObra(o);
    if (st === "concluido" && tr !== null) return { valor: tr, qtd: qtdBase, semValor: false };
    if (st !== "concluido" && tp !== null) return { valor: tp, qtd: qtdBase, semValor: false };

    var ks = (o && o.kits && typeof o.kits === "object") ? o.kits : null;
    var emp = mapa && o && o.nome ? mapa[norm(o.nome)] : null;
    var soma = 0, algum = false, qtdKits = 0;

    if (ks) {
      Object.keys(ks).forEach(function (k) {
        var b = ks[k];
        if (!b || !b.ativo) return;
        var q = numRaw(b.qtdPedido);
        if (q === null) q = qtdBase;
        var v = numRaw(b.valor);
        if (v === null && emp) {
          if (k === "eletrica") v = numRaw(emp.valorKitEletrico);
          else if (k === "qdc") v = numRaw(emp.valorKitQdc);
        }
        if (v !== null && q > 0) {
          soma += q * v;
          algum = true;
        }
        if (q > qtdKits) qtdKits = q;
      });
    } else if (emp && qtdBase > 0) {
      var t = tipoPrincipal(o);
      var ve = t === "qdc" ? numRaw(emp.valorKitQdc) : numRaw(emp.valorKitEletrico);
      if (ve !== null) { soma = qtdBase * ve; algum = true; }
    }

    var qtdFinal = qtdBase || qtdKits || 0;
    if (algum) return { valor: Math.round(soma * 100) / 100, qtd: qtdFinal, semValor: false };
    if (tr !== null) return { valor: tr, qtd: qtdFinal, semValor: false };
    if (tp !== null) return { valor: tp, qtd: qtdFinal, semValor: false };
    return { valor: 0, qtd: qtdFinal, semValor: true };
  }

  /* Calcula parcela já entregue via entregasParciais (quando em andamento). */
  function valorParcial(o, valorTotal, qtdTotal) {
    var p = o && o.entregasParciais;
    if (!p || typeof p !== "object" || !qtdTotal) return { qtdEntregue: 0, valorEntregue: 0 };
    var q = 0;
    Object.keys(p).forEach(function (k) {
      var x = p[k];
      if (x && numRaw(x.qtd)) q += numRaw(x.qtd);
    });
    if (q <= 0) return { qtdEntregue: 0, valorEntregue: 0 };
    var prop = Math.min(1, q / qtdTotal);
    return { qtdEntregue: Math.min(q, qtdTotal), valorEntregue: Math.round(valorTotal * prop * 100) / 100 };
  }

  function semanaDoMes(iso) {
    if (!isoOk(iso)) return null;
    var d = +iso.slice(8, 10);
    return d <= 7 ? 1 : d <= 14 ? 2 : d <= 21 ? 3 : 4;
  }

  function diasEntre(isoA, isoB) {
    if (!isoOk(isoA) || !isoOk(isoB)) return null;
    var a = Date.parse(isoA + "T12:00:00Z"), b = Date.parse(isoB + "T12:00:00Z");
    return Math.round((b - a) / 86400000);
  }

  /* Consolida /entregas + /clientes (saldo não alocado) em uma lista única de registros. */
  function consolidarRegistros(fontes) {
    var ents = (fontes && fontes.entregas) || {};
    var clis = (fontes && fontes.clientes) || {};
    var emps = (fontes && fontes.empreendimentos) || {};
    var mapa = mapaEmps(emps);
    var lista = [];
    var qtdPorClienteId = {};

    Object.keys(ents).forEach(function (id) {
      var o = ents[id];
      if (!o || typeof o !== "object") return;
      var nome = String(o.nome || id).trim();
      var data = isoOk(o.data) ? o.data : (isoOk(o.proximoLoteData) ? o.proximoLoteData : "");
      var dataConclusao = isoOk(o.dataConclusao) ? o.dataConclusao : "";
      var st = statusObra(o);
      var calcV = valorEntrega(o, mapa);
      var parc = st === "concluido"
        ? { qtdEntregue: calcV.qtd, valorEntregue: calcV.valor }
        : valorParcial(o, calcV.valor, calcV.qtd);

      var noPrazo = null, atrasoDias = null;
      if (st === "concluido" && isoOk(data) && isoOk(dataConclusao)) {
        atrasoDias = diasEntre(data, dataConclusao);
        noPrazo = atrasoDias <= 0;
      }

      if (o.clienteId) {
        qtdPorClienteId[o.clienteId] = (qtdPorClienteId[o.clienteId] || 0) + calcV.qtd;
      }

      lista.push({
        id: id,
        origem: "entregas",
        nome: nome,
        construtora: extrairConstrutora(o, nome),
        data: data,
        dataConclusao: dataConclusao,
        ano: data ? data.slice(0, 4) : "",
        ym: data ? data.slice(0, 7) : "",
        mes: data ? +data.slice(5, 7) : null,
        semana: semanaDoMes(data),
        padrao: String(o.padrao || "").trim() || "Não informado",
        tipo: tipoPrincipal(o),
        status: st,
        qtd: calcV.qtd,
        qtdConcluida: parc.qtdEntregue,
        valor: calcV.valor,
        valorProduzido: parc.valorEntregue,
        valorFaturado: parc.valorEntregue,
        semValor: calcV.semValor,
        noPrazo: noPrazo,
        atrasoDias: atrasoDias
      });
    });

    /* Saldo de contrato em /clientes (cadastro do José) ainda sem lote em /entregas. */
    Object.keys(clis).forEach(function (cid) {
      var c = clis[cid];
      if (!c || typeof c !== "object") return;
      var nome = String(c.nome || cid).trim();
      var qtdCont = numRaw(c.qtdContratada) || 0;
      var jaLancado = qtdPorClienteId[cid] || 0;
      var saldoQtd = Math.max(0, qtdCont - jaLancado);
      if (saldoQtd <= 0) return;
      var vKit = numRaw(c.valorKit);
      var valorSaldo = vKit !== null ? Math.round(saldoQtd * vKit * 100) / 100 : 0;
      var dataRef = isoOk(c.dataPrevisao) ? c.dataPrevisao : "";
      lista.push({
        id: "cli-" + cid,
        origem: "clientes",
        clienteId: cid,
        nome: nome + " (saldo de contrato)",
        construtora: extrairConstrutora(c, nome),
        data: dataRef,
        dataConclusao: "",
        ano: dataRef ? dataRef.slice(0, 4) : "2027",
        ym: dataRef ? dataRef.slice(0, 7) : "",
        mes: dataRef ? +dataRef.slice(5, 7) : null,
        semana: semanaDoMes(dataRef),
        padrao: String(c.padrao || "").trim() || "Não informado",
        tipo: tipoPrincipal(c),
        status: "contrato",
        qtd: saldoQtd,
        qtdConcluida: 0,
        valor: valorSaldo,
        valorProduzido: 0,
        valorFaturado: 0,
        semValor: vKit === null,
        noPrazo: null,
        atrasoDias: null
      });
    });

    return lista;
  }

  function filtrarRegistros(lista, f) {
    f = f || {};
    return (lista || []).filter(function (r) {
      if (f.ano && r.ano && r.ano !== String(f.ano)) return false;
      if (f.ano && !r.ano && String(f.ano) !== "2027") return false;
      if (f.mes && r.mes !== +f.mes) return false;
      if (f.construtora && r.construtora !== f.construtora) return false;
      if (f.obra && norm(r.nome).indexOf(norm(f.obra)) < 0) return false;
      if (f.status && r.status !== f.status) return false;
      if (f.tipo && r.tipo !== f.tipo) return false;
      return true;
    });
  }

  /* Resume um conjunto de registros para os 4 copos + OTIF + aptos. */
  function resumirConjunto(lista, metaRef) {
    var vendido = 0, produzido = 0, faturado = 0, aptos = 0, aptosConc = 0, semValor = 0;
    var otifTotal = 0, otifNoPrazo = 0, atrasadas = 0;
    (lista || []).forEach(function (r) {
      vendido += r.valor;
      produzido += r.valorProduzido;
      faturado += r.valorFaturado;
      aptos += r.qtd;
      aptosConc += r.qtdConcluida;
      if (r.semValor) semValor++;
      if (r.noPrazo !== null) {
        otifTotal++;
        if (r.noPrazo) otifNoPrazo++;
        else atrasadas++;
      }
    });
    var meta = metaRef || METAS_2027.faturamentoAnual;
    var otifPct = otifTotal > 0 ? Math.round((otifNoPrazo / otifTotal) * 1000) / 10 : null;
    return {
      meta: meta,
      vendido: Math.round(vendido * 100) / 100,
      produzido: Math.round(produzido * 100) / 100,
      faturado: Math.round(faturado * 100) / 100,
      recebido: null, // Não existe campo de recebimento efetivo em caixa no RTDB
      pctVendido: meta > 0 ? Math.round((vendido / meta) * 1000) / 10 : 0,
      pctProduzido: meta > 0 ? Math.round((produzido / meta) * 1000) / 10 : 0,
      pctFaturado: meta > 0 ? Math.round((faturado / meta) * 1000) / 10 : 0,
      aptos: aptos,
      aptosConcluidos: aptosConc,
      obras: (lista || []).length,
      semValor: semValor,
      otifPct: otifPct,
      otifNoPrazo: otifNoPrazo,
      otifTotal: otifTotal,
      atrasadas: atrasadas
    };
  }

  /* Pulverização por construtora com alerta de concentração > 30%. */
  function pulverizacaoConstrutoras(lista, metaAnual) {
    var map = {}, totalValor = 0;
    (lista || []).forEach(function (r) {
      var c = r.construtora;
      if (!map[c]) map[c] = { construtora: c, valor: 0, produzido: 0, qtd: 0, obras: 0, semValor: 0 };
      map[c].valor += r.valor;
      map[c].produzido += r.valorProduzido;
      map[c].qtd += r.qtd;
      map[c].obras++;
      if (r.semValor) map[c].semValor++;
      totalValor += r.valor;
    });
    var arr = Object.keys(map).map(function (k) {
      var x = map[k];
      x.valor = Math.round(x.valor * 100) / 100;
      x.produzido = Math.round(x.produzido * 100) / 100;
      x.pctCarteira = totalValor > 0 ? Math.round((x.valor / totalValor) * 1000) / 10 : 0;
      x.pctMeta = metaAnual > 0 ? Math.round((x.valor / metaAnual) * 1000) / 10 : 0;
      x.riscoConcentracao = x.pctCarteira > METAS_2027.alertaConcentracaoPct;
      return x;
    }).sort(function (a, b) { return b.valor - a.valor || b.qtd - a.qtd; });
    return {
      totalValor: Math.round(totalValor * 100) / 100,
      itens: arr,
      temRisco: arr.some(function (x) { return x.riscoConcentracao; }),
      maior: arr[0] || null
    };
  }

  /* Evolução mês a mês (12 meses de um ano). */
  function resumoMensalAno(lista, ano) {
    var a = String(ano);
    var meses = [];
    for (var m = 1; m <= 12; m++) {
      var mm = m < 10 ? "0" + m : String(m);
      var ym = a + "-" + mm;
      var doMes = (lista || []).filter(function (r) { return r.ano === a && r.mes === m; });
      var res = resumirConjunto(doMes, METAS_2027.faturamentoMensal);
      res.mes = m;
      res.ym = ym;
      res.nome = MESES_NOME[m - 1];
      res.mes3 = MESES_3[m - 1];
      res.pctMetaAnual = METAS_2027.faturamentoAnual > 0
        ? Math.round((res.vendido / METAS_2027.faturamentoAnual) * 1000) / 10 : 0;
      res.registros = doMes;
      meses.push(res);
    }
    return meses;
  }

  /* Sprint semanal S1–S4 dentro de um mês (destaque S3 e S4 = Sprint Final · Divisor de Águas). */
  function sprintsMes(listaMes, ano, mes) {
    var u = new Date(+ano, +mes, 0).getDate();
    var faixas = [
      { n: 1, rotulo: "S1 · dias 1 a 7", sprintFinal: false },
      { n: 2, rotulo: "S2 · dias 8 a 14", sprintFinal: false },
      { n: 3, rotulo: "S3 · dias 15 a 21", sprintFinal: true },
      { n: 4, rotulo: "S4 · dias 22 a " + u, sprintFinal: true }
    ];
    return faixas.map(function (fx) {
      var itens = (listaMes || []).filter(function (r) { return r.semana === fx.n; });
      var res = resumirConjunto(itens, METAS_2027.faturamentoMensal / 4);
      res.n = fx.n;
      res.rotulo = fx.rotulo;
      res.sprintFinal = fx.sprintFinal;
      res.registros = itens;
      return res;
    });
  }

  /* Prateleira de obras: tudo que está vendido/em aberto para produzir + cobertura em dias. */
  function calcularPrateleira(lista) {
    var naPrateleira = (lista || []).filter(function (r) { return r.status !== "concluido"; });
    var puxadas = naPrateleira.filter(function (r) { return r.status === "producao"; });
    var contratosFechados = naPrateleira.filter(function (r) { return r.status === "contrato"; });
    var aptosRestantes = 0, valorRestante = 0;
    naPrateleira.forEach(function (r) {
      var qRest = Math.max(0, r.qtd - r.qtdConcluida);
      var vRest = Math.max(0, r.valor - r.valorProduzido);
      aptosRestantes += qRest;
      valorRestante += vRest;
    });
    var dias50 = Math.round((aptosRestantes / METAS_2027.producaoDiariaAtual) * 10) / 10;
    var dias75 = Math.round((aptosRestantes / METAS_2027.producaoDiaria2027) * 10) / 10;
    return {
      itens: naPrateleira.slice().sort(function (a, b) {
        return (a.data || "9999-99-99").localeCompare(b.data || "9999-99-99") || b.valor - a.valor;
      }),
      contratosFechados: contratosFechados.length,
      emProducao: puxadas.length,
      aptosRestantes: aptosRestantes,
      valorRestante: Math.round(valorRestante * 100) / 100,
      diasCobertura50: dias50,
      diasCobertura75: dias75,
      alertaReposicao50: dias50 < METAS_2027.coberturaPrateleiraDias,
      alertaReposicao75: dias75 < METAS_2027.coberturaPrateleiraDias
    };
  }

  /* Matriz por Padrão de Obra (MCMV / Médio / Alto / Altíssimo). */
  function matrizPadroes(lista) {
    var mapa = {};
    PADROES.forEach(function (p) {
      mapa[p] = { padrao: p, obras: 0, aptos: 0, valor: 0, ticketMedio: null, margemEbitda: null };
    });
    (lista || []).forEach(function (r) {
      var p = mapa[r.padrao] ? r.padrao : "Não informado";
      if (!mapa[p]) mapa[p] = { padrao: p, obras: 0, aptos: 0, valor: 0, ticketMedio: null, margemEbitda: null };
      mapa[p].obras++;
      mapa[p].aptos += r.qtd;
      mapa[p].valor += r.valor;
    });
    return Object.keys(mapa).map(function (k) {
      var x = mapa[k];
      x.valor = Math.round(x.valor * 100) / 100;
      x.ticketMedio = x.aptos > 0 && x.valor > 0 ? Math.round((x.valor / x.aptos) * 100) / 100 : null;
      return x;
    }).filter(function (x) { return x.padrao !== "Não informado" || x.obras > 0; });
  }

  /* Copinho de Mercadoria / Empenho: obras previstas nos próximos N dias (default 30) a partir de hojeIso. */
  function obrasProximosDias(lista, hojeIso, dias) {
    var dMax = dias || 30;
    return (lista || []).filter(function (r) {
      if (r.status === "concluido" || !isoOk(r.data)) return false;
      var diff = diasEntre(hojeIso, r.data);
      return diff !== null && diff >= -7 && diff <= dMax;
    }).sort(function (a, b) { return a.data.localeCompare(b.data); });
  }

  return {
    METAS_2027: METAS_2027,
    MESES_NOME: MESES_NOME,
    MESES_3: MESES_3,
    extrairConstrutora: extrairConstrutora,
    tipoPrincipal: tipoPrincipal,
    rotuloTipo: rotuloTipo,
    statusObra: statusObra,
    rotuloStatus: rotuloStatus,
    consolidarRegistros: consolidarRegistros,
    filtrarRegistros: filtrarRegistros,
    resumirConjunto: resumirConjunto,
    pulverizacaoConstrutoras: pulverizacaoConstrutoras,
    resumoMensalAno: resumoMensalAno,
    sprintsMes: sprintsMes,
    calcularPrateleira: calcularPrateleira,
    matrizPadroes: matrizPadroes,
    obrasProximosDias: obrasProximosDias
  };
});
