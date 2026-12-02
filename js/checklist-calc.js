/* Checklist de Produção · regras de tempo e resumo (sem tela, testável em Node).
   Eventos do dia: { id, tipo: "inicio" | "concluido", obraKey, obra, equipe, ts, status?, pct?, regiao? }.
   status e pct existem só em "concluido". Registro antigo sem status vale como Concluído (100%).
   O campo "regiao" de versões antigas é ignorado (não entra no cálculo nem no CSV) e não é apagado.
   TEMPO DE UM APARTAMENTO (honesto e explicável):
     • Para cada par obra + equipe, os eventos são ordenados pelo horário (em segundos).
     • O tempo de um "Concluído" ou "Parcial" = horário dele menos o horário do evento anterior do MESMO par:
       o "Iniciar produção" mais recente OU o registro anterior (o que veio por último).
     • Sem nenhum evento anterior do par (nenhum início marcado) fica SEM TEMPO:
       conta como apartamento, mas não entra no somatório nem na média.
     • Pausa (almoço, falta de material): marque "Iniciar produção" de novo ao voltar; o novo início vira
       a referência e a pausa não entra no tempo.
     • Apto parcial entra no somatório com o intervalo normal. Equivalente = 1 (concluído) ou pct/100 (parcial; padrão 50).
     • Média por apto equivalente = tempo total ÷ soma dos equivalentes COM tempo (aptos sem tempo ficam de fora).
   Remover um registro recalcula tudo, porque a referência passa a ser o evento que sobrou antes dele. */
(function (raiz) {
  function seg(ts) { return Math.floor(ts / 1000) * 1000; }
  function dois(n) { return (n < 10 ? "0" : "") + n; }
  function fmtDur(ms) {
    if (ms === null || ms === undefined || !isFinite(ms)) return "—";
    var s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return dois(h) + ":" + dois(m) + ":" + dois(s % 60);
  }
  function horaLocal(ts) { var d = new Date(ts); return dois(d.getHours()) + ":" + dois(d.getMinutes()) + ":" + dois(d.getSeconds()); }
  function diaLocal(ts) { var d = new Date(ts); return d.getFullYear() + "-" + dois(d.getMonth() + 1) + "-" + dois(d.getDate()); }
  function dataBR(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : ""; }
  /* DD/MM/AAAA HH:MM:SS. Se o ts não tiver data válida, usa a data do dia salvo (registros antigos). */
  function dataHoraLocal(ts, diaIso) {
    var d = ts !== null && ts !== undefined && isFinite(+ts) ? new Date(+ts) : null;
    var ok = d && !isNaN(d.getTime());
    var dia = ok ? diaLocal(d.getTime()) : "";
    var hora = ok ? horaLocal(d.getTime()) : "";
    var data = dataBR(dia) || dataBR(diaIso) || "";
    if (!data && !hora) return "";
    return data ? (hora ? data + " " + hora : data) : hora;
  }
  function fmtEq(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    var r = Math.round(n * 100) / 100;
    return String(r).replace(".", ",");
  }
  /* Registro antigo sem status = Concluído. Parcial sem pct = 50. */
  function equipeDe(e) { var n = e && e.equipe != null ? String(e.equipe) : ""; return n === ("Ad" + "ler") ? "Abner" : n; }
  function statusDe(e) { return e && e.tipo === "concluido" && e.status === "parcial" ? "parcial" : (e && e.tipo === "concluido" ? "concluido" : ""); }
  function pctDe(e) {
    if (statusDe(e) !== "parcial") return 100;
    var n = Number(e.pct);
    if (!isFinite(n)) n = 50;
    n = Math.round(n);
    if (n < 1) n = 1;
    if (n > 99) n = 99;
    return n;
  }
  function fracDe(e) { return statusDe(e) === "parcial" ? pctDe(e) / 100 : (statusDe(e) === "concluido" ? 1 : 0); }
  function centDe(e) { return statusDe(e) === "parcial" ? pctDe(e) : (statusDe(e) === "concluido" ? 100 : 0); }

  function ordenar(eventos) {
    return eventos.slice().sort(function (a, b) {
      return (seg(a.ts) - seg(b.ts)) || ((a.ts || 0) - (b.ts || 0)) || String(a.id).localeCompare(String(b.id));
    });
  }
  function vazio(rot) {
    return { rot: rot, aptos: 0, concluidos: 0, parciais: 0, eqCent: 0, eqComTempoCent: 0, eq: 0, eqComTempo: 0, comTempo: 0, semTempo: 0, ms: 0, media: null };
  }
  function fechar(x) {
    x.eq = x.eqCent / 100;
    x.eqComTempo = x.eqComTempoCent / 100;
    x.media = x.eqComTempoCent ? Math.round(x.ms * 100 / x.eqComTempoCent / 1000) * 1000 : null;
    return x;
  }
  function acumular(x, e, ms) {
    var st = statusDe(e), cent = centDe(e);
    x.aptos++;
    if (st === "parcial") x.parciais++; else x.concluidos++;
    x.eqCent += cent;
    if (ms === null) x.semTempo++;
    else { x.comTempo++; x.ms += ms; x.eqComTempoCent += cent; }
  }

  /* Retorna { porId: {id: {ms, semInicio, status, pct, eq}}, obras: [...], total: {...} } */
  function calcular(eventos) {
    var porId = {}, ultimo = {}, obras = {}, ordemObras = [], total = vazio("Total do dia");
    ordenar(eventos || []).forEach(function (e) {
      var par = e.obraKey + "\u0001" + equipeDe(e);
      var t = seg(e.ts);
      if (e.tipo === "inicio") { ultimo[par] = t; return; }
      if (e.tipo !== "concluido") return;
      var o = obras[e.obraKey];
      if (!o) { o = vazio(e.obra); o.obraKey = e.obraKey; o.obra = e.obra; o.equipes = {}; o.ordemEq = []; obras[e.obraKey] = o; ordemObras.push(e.obraKey); }
      var eqNome = equipeDe(e), q = o.equipes[eqNome];
      if (!q) { q = o.equipes[eqNome] = vazio(eqNome); q.equipe = eqNome; o.ordemEq.push(eqNome); }
      var ref = ultimo[par], ms = null;
      if (ref !== undefined) ms = Math.max(0, t - ref);
      ultimo[par] = t;
      porId[e.id] = { ms: ms, semInicio: ms === null, status: statusDe(e), pct: pctDe(e), eq: centDe(e) / 100 };
      [o, q, total].forEach(function (x) { acumular(x, e, ms); });
    });
    var lista = ordemObras.map(function (k) {
      var o = obras[k];
      o.equipes = o.ordemEq.map(function (n) { return fechar(o.equipes[n]); });
      delete o.ordemEq;
      return fechar(o);
    });
    return { porId: porId, obras: lista, total: fechar(total) };
  }

  function celula(v) {
    var s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function linhaCsv(a) { return a.map(celula).join(";"); }
  /* CSV com separador ";" (abre direto no Excel em pt-BR). Duas partes: registros e resumo por obra. */
  function csv(dia, eventos, res) {
    var L = [];
    L.push(linhaCsv(["Checklist de Produção · Grupo HGI"]));
    L.push(linhaCsv(["Dia", dataBR(dia)]));
    L.push(linhaCsv(["Tempo do apto", "intervalo desde o Iniciar produção ou desde o registro anterior da mesma obra e equipe; sem início marcado = sem tempo"]));
    L.push(linhaCsv(["Equivalente", "Concluído = 1; Parcial = percentual informado (padrão 50%)"]));
    L.push(linhaCsv(["Média", "tempo total ÷ soma dos equivalentes com tempo"]));
    L.push("");
    L.push(linhaCsv(["REGISTROS"]));
    L.push(linhaCsv(["Data e hora", "Tipo", "Obra", "Equipe", "Status", "Percentual", "Equivalente", "Tempo do apto", "Observação"]));
    ordenar(eventos).forEach(function (e) {
      var r = res.porId[e.id];
      var st = statusDe(e), pct = st ? pctDe(e) + "%" : "", eq = st ? fmtEq(centDe(e) / 100) : "";
      var rotStatus = st === "parcial" ? "Parcial" : (st === "concluido" ? "Concluído" : "");
      L.push(linhaCsv([dataHoraLocal(e.ts, dia), e.tipo === "inicio" ? "Início de produção" : "Concluído", e.obra, equipeDe(e), rotStatus, pct, eq,
        e.tipo === "inicio" ? "" : (r && r.ms !== null ? fmtDur(r.ms) : ""),
        e.tipo === "inicio" ? "" : (r && r.semInicio ? "sem início marcado: não entra no tempo" : "")]));
    });
    L.push("");
    L.push(linhaCsv(["RESUMO POR OBRA"]));
    L.push(linhaCsv(["Obra", "Equipe", "Concluídos", "Parciais", "Equivalente", "Aptos com tempo", "Aptos sem tempo", "Tempo total", "Média por apto equivalente"]));
    res.obras.forEach(function (o) {
      L.push(linhaCsv([o.obra, "todas", o.concluidos, o.parciais, fmtEq(o.eq), o.comTempo, o.semTempo, o.comTempo ? fmtDur(o.ms) : "", fmtDur(o.media)]));
      o.equipes.forEach(function (q) { L.push(linhaCsv([o.obra, q.equipe, q.concluidos, q.parciais, fmtEq(q.eq), q.comTempo, q.semTempo, q.comTempo ? fmtDur(q.ms) : "", fmtDur(q.media)])); });
    });
    var t = res.total;
    L.push(linhaCsv(["TOTAL DO DIA", "todas", t.concluidos, t.parciais, fmtEq(t.eq), t.comTempo, t.semTempo, fmtDur(t.ms), fmtDur(t.media)]));
    return L.join("\r\n") + "\r\n";
  }

  /* Progresso de uma obra: equivalentes ÷ aptos planejados (null se não há planejado). */
  function pct(feitos, plan) { return plan > 0 ? Math.round(feitos / plan * 1000) / 10 : null; }
  /* Média do dia: 100% = soma do planejado das obras incluídas no dia.
     Cada obra conta no máximo o próprio planejado (equivalente além do planejado aparece à parte, não cobre outra obra).
     Obra incluída sem planejado fica fora da conta e é avisada. linhas: [{ plan, feitos, concluidos, parciais, incluir }] */
  function mediaDia(linhas) {
    var r = { plan: 0, feitos: 0, alem: 0, semPlano: 0, obras: 0, pct: null, concluidos: 0, parciais: 0, eq: 0 };
    (linhas || []).forEach(function (l) {
      if (!l.incluir) return;
      r.concluidos += l.concluidos || 0;
      r.parciais += l.parciais || 0;
      r.eq += l.feitos || 0;
      if (!(l.plan > 0)) { r.semPlano++; return; }
      r.obras++; r.plan += l.plan; r.feitos += Math.min(l.feitos, l.plan); r.alem += Math.max(0, l.feitos - l.plan);
    });
    r.eq = Math.round(r.eq * 100) / 100;
    r.feitos = Math.round(r.feitos * 100) / 100;
    r.pct = pct(r.feitos, r.plan);
    return r;
  }
  var api = { pct: pct, mediaDia: mediaDia, calcular: calcular, fmtDur: fmtDur, fmtEq: fmtEq, horaLocal: horaLocal, dataHoraLocal: dataHoraLocal, diaLocal: diaLocal, dataBR: dataBR, csv: csv, ordenar: ordenar, statusDe: statusDe, pctDe: pctDe, fracDe: fracDe, equipeDe: equipeDe };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  raiz.HGIChecklistCalc = api;
})(typeof window !== "undefined" ? window : this);
