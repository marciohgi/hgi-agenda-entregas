/* Apresentação executiva (apresentacao.html) · cálculos puros, testáveis em Node. SOMENTE LEITURA.
   Estoque: /almoxarifado (itens e movimentos) com o mesmo extrato exato do almoxarifado (HGIAlmox.extrato).
   Fábrica: /producaoLideres/eventos (fechamento, meta de apartamentos/dia) e /producaoSetores/eventos + /ajustes (acabamento e qualidade), tudo agregado por dia, etapa e obra.
   Agenda: /entregas (qtd, data, parciais, conclusão).
   Nada aqui grava no banco nem mostra dado de pessoa: só totais por dia, etapa, obra e item. */
(function (root, factory) {
  var A = root.HGIAlmox || (typeof require === "function" ? require("./almox-calc.js") : null);
  var S = root.HGISetorCalc || (typeof require === "function" ? require("./setor-calc.js") : null);
  var api = factory(A, S);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HGIApres = api;
})(typeof window !== "undefined" ? window : globalThis, function (A, S) {
  var META_PADRAO = 50;
  var PERIODOS = [
    { id: "7", rot: "7 dias", n: 7 },
    { id: "15", rot: "15 dias", n: 15 },
    { id: "30", rot: "30 dias", n: 30 },
    { id: "mes", rot: "Mês atual", n: 0 }
  ];

  /* ---------- datas (texto AAAA-MM-DD, sem fuso) ---------- */
  function ehIso(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function utc(iso) { var p = iso.split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function de(ms) { var d = new Date(ms); return d.getUTCFullYear() + "-" + (d.getUTCMonth() < 9 ? "0" : "") + (d.getUTCMonth() + 1) + "-" + (d.getUTCDate() < 10 ? "0" : "") + d.getUTCDate(); }
  function somar(iso, n) { return de(utc(iso) + n * 86400000); }
  function dow(iso) { return new Date(utc(iso)).getUTCDay(); }
  function mesIni(iso) { return iso.slice(0, 8) + "01"; }
  function mesFim(iso) { var y = +iso.slice(0, 4), m = +iso.slice(5, 7); return de(Date.UTC(y, m, 0)); }
  function dias(ini, fim) { var r = []; for (var d = ini, i = 0; d <= fim && i < 800; d = somar(d, 1), i++) r.push(d); return r; }
  function hojeSP(agora) {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora || new Date()); }
    catch (e) { return de((agora || new Date()).getTime() - 3 * 3600000); }
  }
  /* Dia útil da meta: segunda a sexta, menos o recesso de 24 a 27/12 (mesma regra do resumo semanal). */
  function ehUtil(iso) { var w = dow(iso); if (w === 0 || w === 6) return false; var md = iso.slice(5); return !(md >= "12-24" && md <= "12-27"); }
  var SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  var MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function rotDia(iso) { return iso.slice(8) + "/" + iso.slice(5, 7); }
  function rotDiaSem(iso) { return SEM[dow(iso)] + " " + iso.slice(8) + "/" + iso.slice(5, 7); }
  function mesNome(iso) { return ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][+iso.slice(5, 7) - 1] + " de " + iso.slice(0, 4); }

  /* Janela do período: { id, rot, ini, fim, hoje, dias: [iso], ate: índice de hoje (ou -1 se hoje fora), mes } */
  function periodo(id, hoje) {
    var p = PERIODOS.filter(function (x) { return x.id === id; })[0] || PERIODOS[3];
    var ini, fim;
    if (p.id === "mes") { ini = mesIni(hoje); fim = mesFim(hoje); }
    else { ini = somar(hoje, -(p.n - 1)); fim = hoje; }
    var ds = dias(ini, fim);
    return { id: p.id, rot: p.rot, ini: ini, fim: fim, hoje: hoje, dias: ds, mes: p.id === "mes" };
  }

  function n0(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function arred2(n) { return Math.round(n * 100) / 100; }
  function soma(a) { var s = 0; a.forEach(function (x) { s += x; }); return s; }
  function pct(a, b) { return b > 0 ? a / b * 100 : null; }

  /* ================= ESTOQUE ================= */
  /* itens: /almoxarifado/itens, movs: /almoxarifado/movimentos. Valor em estoque = soma do saldo em R$ (sem IPI) de cada item, no extrato exato. */
  function estoque(itens, movs, per, hoje) {
    itens = itens || {}; movs = movs || {};
    var D = A.D, ext = A.extrato(itens, movs);
    var porItem = {}, total = 0, totalIpi = 0, porItemIpi = {};
    var ini = per.ini;
    var cand = {}, mov = {}; // por dia
    var alvo = per.dias.filter(function (d) { return d <= hoje; });
    var ant0 = null;
    ext.forEach(function (m) {
      var dia = m.em > 0 ? A.diaSP(m.em) : "";
      if (!dia) return;
      var v = D.num(m.saldoValorEx), vi = D.num(m.saldoComIpiEx);
      if (!isFinite(v)) v = 0; if (!isFinite(vi)) vi = 0;
      var cod = m.codigo || "?";
      var dv = v - (porItem[cod] || 0), dvi = vi - (porItemIpi[cod] || 0);
      porItem[cod] = v; porItemIpi[cod] = vi;
      if (dia < ini) { total += dv; totalIpi += dvi; return; }
      if (dia > hoje) return;
      if (ant0 == null) ant0 = total;
      var c = cand[dia] || (cand[dia] = { o: total, h: total, l: total, c: total, n: 0 });
      total += dv; totalIpi += dvi;
      c.c = total; c.h = Math.max(c.h, total); c.l = Math.min(c.l, total); c.n++;
      var mv = mov[dia] || (mov[dia] = { ent: 0, sai: 0, nEnt: 0, nSai: 0 });
      var val = D.num(m.totalEx); if (!isFinite(val)) val = 0;
      if (m.tipo === "entrada") { mv.ent += val; mv.nEnt++; } else { mv.sai += val; mv.nSai++; }
    });
    var nivel = ant0 == null ? total : ant0, serie = [];
    per.dias.forEach(function (d) {
      if (d > hoje) { serie.push({ dia: d, futuro: true, o: null, h: null, l: null, c: null, ent: null, sai: null, nEnt: 0, nSai: 0, vazio: true }); return; }
      var c = cand[d], mv = mov[d] || { ent: 0, sai: 0, nEnt: 0, nSai: 0 };
      if (c) { serie.push({ dia: d, o: arred2(c.o), h: arred2(c.h), l: arred2(c.l), c: arred2(c.c), ent: arred2(mv.ent), sai: arred2(mv.sai), nEnt: mv.nEnt, nSai: mv.nSai, vazio: false }); nivel = c.c; }
      else serie.push({ dia: d, o: arred2(nivel), h: arred2(nivel), l: arred2(nivel), c: arred2(nivel), ent: 0, sai: 0, nEnt: 0, nSai: 0, vazio: true });
    });
    var sal = A.saldos(itens, movs);
    var vTot = D.zero(), vIpi = D.zero(), comSaldo = 0, zerados = [], negativos = [], lista = [];
    Object.keys(sal).forEach(function (c) {
      var s = sal[c];
      vTot = D.add(vTot, s.valorEstoqueEx || D.zero());
      vIpi = D.add(vIpi, s.estoqueComIpiEx || D.zero());
      var q = s.saldo;
      if (q > 0) comSaldo++;
      var nome = (s.produto || "") + (s.marca ? " · " + s.marca : "");
      if (q < 0) negativos.push({ codigo: c, nome: nome, saldo: q, un: s.unidade || "" });
      else if (q === 0 && (s.entradas || 0) > 0) zerados.push({ codigo: c, nome: nome, un: s.unidade || "" });
      lista.push({ codigo: c, nome: s.produto || c, marca: s.marca || "", un: s.unidade || "", categoria: s.categoria || "Sem categoria", valor: D.num(s.valorEstoqueEx || D.zero()), saldo: q });
    });
    var ranking = lista.filter(function (x) { return x.valor > 0; }).sort(function (a, b) { return b.valor - a.valor; });
    var porCat = {}; ranking.forEach(function (x) { porCat[x.categoria] = (porCat[x.categoria] || 0) + x.valor; });
    var cats = Object.keys(porCat).map(function (k) { return { nome: k, valor: arred2(porCat[k]) }; }).sort(function (a, b) { return b.valor - a.valor; });
    var vis = serie.filter(function (s) { return !s.futuro; });
    var entP = soma(vis.map(function (s) { return s.ent; })), saiP = soma(vis.map(function (s) { return s.sai; }));
    var abre = vis.length ? vis[0].o : 0, fecha = vis.length ? vis[vis.length - 1].c : 0;
    return {
      serie: serie,
      kpi: {
        valor: D.num(vTot), valorTxt: D.moeda(vTot), valorComIpi: D.num(vIpi), valorComIpiTxt: D.moeda(vIpi),
        itens: Object.keys(itens).length, itensComSaldo: comSaldo,
        entradas: arred2(entP), saidas: arred2(saiP), nEntradas: soma(vis.map(function (s) { return s.nEnt; })), nSaidas: soma(vis.map(function (s) { return s.nSai; })),
        variacao: arred2(fecha - abre), variacaoPct: abre > 0 ? (fecha - abre) / abre * 100 : null,
        zerados: zerados.length, negativos: negativos.length, movimentos: ext.length
      },
      alertas: { zerados: zerados.slice(0, 6), negativos: negativos.slice(0, 6) },
      ranking: ranking.slice(0, 8), categorias: cats.slice(0, 6)
    };
  }

  /* ================= FÁBRICA ================= */
  function ehTeste(e) { return /^teste/i.test(String(e.nome || e.equipe || "")); }
  /* lid: /producaoLideres/eventos {dia:{id:ev}}, set: /producaoSetores/eventos, aj: /producaoSetores/ajustes, cfgMetas: /producaoSetores/config/metas */
  function fabrica(lid, set, aj, per, hoje, cfgMetas) {
    lid = lid || {}; set = set || {}; aj = aj || {};
    var meta = (S && S.metaDe ? S.metaDe("fechamento", cfgMetas || {}) : null) || META_PADRAO;
    var porDia = {}, obras = {};
    function dia(d) { return porDia[d] || (porDia[d] = { fech: 0, halls: 0, acab: 0, aval: 0 }); }
    Object.keys(lid).forEach(function (d) {
      var evs = lid[d]; if (!evs || typeof evs !== "object") return;
      Object.keys(evs).forEach(function (k) {
        var e = evs[k]; if (!e || typeof e !== "object" || ehTeste(e)) return;
        var q = n0(e.qtd); if (!(q > 0)) return;
        if (e.unidade === "hall") dia(d).halls += q;
        else { dia(d).fech += q; var o = String(e.obra || "").trim(); if (o) obras[o + "|" + d.slice(0, 7)] = (obras[o + "|" + d.slice(0, 7)] || 0) + q; }
      });
    });
    Object.keys(set).forEach(function (d) {
      var evs = set[d]; if (!evs || typeof evs !== "object") return;
      Object.keys(evs).forEach(function (k) {
        var e = evs[k]; if (!e || typeof e !== "object" || ehTeste(e)) return;
        var q = n0(e.qtd); if (!(q > 0) || e.unidade === "hall") return;
        if (e.setor === "acabamento" && (e.tipo === "unidade" || !e.tipo)) dia(d).acab += q;
        else if (e.setor === "qualidade" && e.tipo === "inspecao") dia(d).aval += q;
      });
    });
    Object.keys(aj).forEach(function (d) {
      var evs = aj[d]; if (!evs || typeof evs !== "object") return;
      Object.keys(evs).forEach(function (k) {
        var a = evs[k]; if (!a || typeof a !== "object" || a.unidade !== "apto") return;
        var dl = Math.round(n0(a.delta)); if (!dl) return;
        if (a.etapa === "acabado") dia(d).acab += dl; else if (a.etapa === "revisado") dia(d).aval += dl;
      });
    });
    Object.keys(porDia).forEach(function (d) { var x = porDia[d]; x.acab = Math.max(0, x.acab); x.aval = Math.max(0, x.aval); });
    function prod(d) { var x = porDia[d]; return x ? x.fech : 0; }
    function ativo(d) { return ehUtil(d) || prod(d) > 0 || (porDia[d] && (porDia[d].acab > 0 || porDia[d].aval > 0)); }
    // categorias do eixo: dias de trabalho da janela (úteis ou com produção); no mês, os úteis futuros entram vazios
    var cats = per.dias.filter(function (d) { return d <= hoje ? ativo(d) : ehUtil(d); });
    var serie = cats.map(function (d) {
      var x = porDia[d] || { fech: 0, halls: 0, acab: 0, aval: 0 };
      return { dia: d, futuro: d > hoje, hoje: d === hoje, util: ehUtil(d), fech: d > hoje ? null : x.fech, halls: x.halls, acab: d > hoje ? null : x.acab, aval: d > hoje ? null : x.aval };
    });
    // candle de variação: abre no dia de trabalho anterior, fecha no dia
    var prev = null;
    serie.forEach(function (s) {
      if (s.futuro) { s.o = s.c = null; return; }
      s.c = s.fech; s.o = prev == null ? s.fech : prev; s.h = Math.max(s.o, s.c); s.l = Math.min(s.o, s.c); prev = s.fech;
    });
    // mês corrente (sempre o mês de hoje): acumulado real × meta acumulada
    var mi = mesIni(hoje), mf = mesFim(hoje), mdias = dias(mi, mf);
    var acum = 0, metaAc = 0, curva = [], fechMes = 0, acabMes = 0, avalMes = 0, hallsMes = 0, diasFechados = 0, somaFechados = 0;
    mdias.forEach(function (d) {
      if (ehUtil(d)) metaAc += meta;
      var x = porDia[d];
      if (d <= hoje) { acum += x ? x.fech : 0; fechMes += x ? x.fech : 0; acabMes += x ? x.acab : 0; avalMes += x ? x.aval : 0; hallsMes += x ? x.halls : 0; if (d < hoje && ativo(d)) { diasFechados++; somaFechados += x ? x.fech : 0; } }
      if (ativo(d) || d > hoje) curva.push({ dia: d, futuro: d > hoje, real: d > hoje ? null : acum, meta: metaAc });
    });
    var media = diasFechados ? somaFechados / diasFechados : (prod(hoje) || 0);
    var utilRest = mdias.filter(function (d) { return d > hoje && ehUtil(d); }).length;
    var projecao = Math.round(fechMes + media * utilRest);
    var hojeX = porDia[hoje] || { fech: 0, acab: 0, aval: 0, halls: 0 };
    var obrasMes = Object.keys(obras).filter(function (k) { return k.split("|")[1] === hoje.slice(0, 7); }).map(function (k) { return { obra: k.split("|")[0], qtd: obras[k] }; }).sort(function (a, b) { return b.qtd - a.qtd; });
    // dias úteis já fechados no mês e meta do mês
    var metaMes = metaAc, metaAteHoje = 0; mdias.forEach(function (d) { if (d <= hoje && ehUtil(d)) metaAteHoje += meta; });
    var vis = serie.filter(function (s) { return !s.futuro; });
    var melhor = null; vis.forEach(function (s) { if (s.fech > 0 && (!melhor || s.fech > melhor.fech)) melhor = s; });
    return {
      meta: meta, serie: serie, curva: curva,
      kpi: {
        hoje: hojeX.fech, hojePct: pct(hojeX.fech, meta), media: media, mediaPct: pct(media, meta),
        fechMes: fechMes, acabMes: acabMes, avalMes: avalMes, hallsMes: hallsMes,
        metaMes: metaMes, metaAteHoje: metaAteHoje, pctMeta: pct(fechMes, metaAteHoje), projecao: projecao, diasFechados: diasFechados, utilRest: utilRest,
        acabHoje: hojeX.acab, avalHoje: hojeX.aval, melhorDia: melhor ? { dia: melhor.dia, qtd: melhor.fech } : null,
        totalPeriodo: soma(vis.map(function (s) { return s.fech; })), mediaPeriodo: vis.length ? soma(vis.map(function (s) { return s.fech; })) / vis.length : 0
      },
      obras: obrasMes.slice(0, 6)
    };
  }

  /* ================= AGENDA ================= */
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); }
  function qnum(o) { var q = o && o.qtd; q = typeof q === "string" ? parseInt(q, 10) : q; return typeof q === "number" && isFinite(q) && q > 0 ? q : 0; }
  function itensMapa(m) { return m && typeof m === "object" ? Object.keys(m).map(function (k) { return m[k]; }).filter(function (x) { return x && typeof x === "object"; }) : []; }
  function estaConcluido(o) { return norm(o && (o.statusCodigo || o.status)).indexOf("concluido") >= 0; }
  /* Eventos de uma obra: programado [{dia,qtd}] e entregue [{dia,qtd}], aberto (quantidade que falta) e data de referência. */
  function obraAgenda(o) {
    var q = qnum(o); if (!q) return null;
    var parc = itensMapa(o.entregasParciais).map(function (p) { return { dia: ehIso(p.data) ? p.data : "", qtd: Math.max(0, Math.round(n0(p.qtd))) }; }).filter(function (p) { return p.qtd > 0; });
    var entP = soma(parc.map(function (p) { return p.qtd; }));
    var conc = estaConcluido(o);
    var df = conc ? (ehIso(o.dataConclusao) ? o.dataConclusao : (ehIso(o.data) ? o.data : "")) : "";
    var entregue = parc.filter(function (p) { return p.dia; });
    var restante = Math.max(0, q - entP);
    if (conc && restante > 0 && df) entregue.push({ dia: df, qtd: restante });
    var totalEnt = conc ? q : Math.min(q, entP);
    var aberto = Math.max(0, q - totalEnt);
    var lotes = itensMapa(o.lotesPrevistos || o.lotes).map(function (l) { return { dia: ehIso(l.data) ? l.data : "", qtd: Math.max(0, Math.round(n0(l.qtd))) }; }).filter(function (l) { return l.dia && l.qtd > 0; });
    var prog = lotes.slice(), somaL = soma(lotes.map(function (l) { return l.qtd; }));
    if (somaL < q && ehIso(o.data)) prog.push({ dia: o.data, qtd: q - somaL });
    var ref = "";
    if (aberto > 0) {
      if (ehIso(o.proximoLoteData)) ref = o.proximoLoteData; else if (ehIso(o.data)) ref = o.data;
      else if (prog.length) ref = prog.map(function (p) { return p.dia; }).sort()[0];
    }
    return { id: o.nome || "", nome: String(o.nome || "Obra"), tipo: norm(o.tipo), q: q, aberto: aberto, concluida: conc || aberto === 0, ref: ref, prog: prog, entregue: entregue };
  }
  function agenda(entregas, per, hoje) {
    var obras = Object.keys(entregas || {}).map(function (k) { return obraAgenda((entregas || {})[k]); }).filter(Boolean);
    var mi = mesIni(hoje), mf = mesFim(hoje);
    var fimJan = per.mes ? per.fim : somar(per.fim, 7);
    var jan = dias(per.ini, fimJan);
    var antesProg = 0, antesEnt = 0, pDia = {}, eDia = {};
    obras.forEach(function (ob) {
      ob.prog.forEach(function (p) { if (p.dia < per.ini) antesProg += p.qtd; else pDia[p.dia] = (pDia[p.dia] || 0) + p.qtd; });
      ob.entregue.forEach(function (p) { if (p.dia < per.ini) antesEnt += p.qtd; else eDia[p.dia] = (eDia[p.dia] || 0) + p.qtd; });
    });
    var acP = 0, acE = 0, backlog = Math.max(0, antesProg - antesEnt), serie = [];
    jan.forEach(function (d) {
      var p = pDia[d] || 0, e = d > hoje ? 0 : (eDia[d] || 0);
      acP += p; if (d <= hoje) acE += e;
      var o = backlog, h = Math.max(o, o + p), c = Math.max(0, o + p - e), l = Math.min(h, Math.max(0, o + p - e), o);
      var s = { dia: d, futuro: d > hoje, hoje: d === hoje, prog: p, ent: d > hoje ? null : e, acProg: acP, acEnt: d > hoje ? null : acE, o: d > hoje ? null : o, h: d > hoje ? null : h, l: d > hoje ? null : Math.min(l, c), c: d > hoje ? null : c };
      if (d <= hoje) backlog = c;
      serie.push(s);
    });
    var concMes = 0, progMes = 0;
    obras.forEach(function (ob) {
      ob.entregue.forEach(function (p) { if (p.dia >= mi && p.dia <= hoje) concMes += p.qtd; });
      ob.prog.forEach(function (p) { if (p.dia >= mi && p.dia <= mf) progMes += p.qtd; });
    });
    var abertas = obras.filter(function (o) { return o.aberto > 0; });
    var emAberto = soma(abertas.map(function (o) { return o.aberto; }));
    var atrasadas = abertas.filter(function (o) { return o.ref && o.ref < hoje; });
    var atrasados = soma(atrasadas.map(function (o) { return o.aberto; }));
    var noMes = abertas.filter(function (o) { return !o.ref || o.ref <= mf; });
    var proj = concMes + soma(noMes.map(function (o) { return o.aberto; }));
    var fimSem = somar(hoje, 6);
    var proximas = abertas.filter(function (o) { return o.ref && o.ref <= fimSem; }).sort(function (a, b) { return a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0; })
      .map(function (o) { return { nome: o.nome, tipo: o.tipo, qtd: o.aberto, total: o.q, dia: o.ref, atrasada: o.ref < hoje, hoje: o.ref === hoje }; });
    var concluidasMes = obras.filter(function (o) { return o.concluida && o.entregue.some(function (p) { return p.dia >= mi && p.dia <= hoje; }); }).length;
    return {
      serie: serie,
      kpi: { concluidosMes: concMes, programadosMes: progMes, emAberto: emAberto, obrasAbertas: abertas.length, atrasados: atrasados, obrasAtrasadas: atrasadas.length, projecao: proj, pctMes: pct(concMes, progMes), obrasConcluidasMes: concluidasMes,
        concluidosPeriodo: soma(serie.map(function (s) { return s.ent || 0; })), programadosPeriodo: soma(serie.filter(function (s) { return !s.futuro; }).map(function (s) { return s.prog; })) },
      proximas: proximas.slice(0, 8), obrasTotal: obras.length
    };
  }

  /* Visão geral: série diária combinada de fábrica (apto fechados) e agenda (apto entregues), nos dias de trabalho do período. */
  function geral(fab, ag, est, per, hoje) {
    var eDia = {}; ag.serie.forEach(function (s) { eDia[s.dia] = s.ent; });
    var serie = fab.serie.map(function (s) { return { dia: s.dia, futuro: s.futuro, hoje: !!s.hoje, fech: s.fech, ent: s.futuro ? null : (eDia[s.dia] || 0), o: s.o, h: s.h, l: s.l, c: s.c }; });
    return { serie: serie, meta: fab.meta };
  }

  function formatar() { /* os formatos de tela ficam em apresentacao.js */ }
  return { PERIODOS: PERIODOS, META_PADRAO: META_PADRAO, periodo: periodo, estoque: estoque, fabrica: fabrica, agenda: agenda, geral: geral, hojeSP: hojeSP, somar: somar, dias: dias, dow: dow, ehUtil: ehUtil, mesIni: mesIni, mesFim: mesFim, rotDia: rotDia, rotDiaSem: rotDiaSem, mesNome: mesNome, obraAgenda: obraAgenda, ehIso: ehIso };
});
