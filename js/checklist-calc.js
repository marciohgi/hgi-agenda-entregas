/* Checklist de Produção · regras de tempo e resumo (sem tela, testável em Node).
   Eventos do dia: { id, tipo: "inicio" | "concluido", obraKey, obra, equipe, regiao, ts }.
   TEMPO DE UM APARTAMENTO (honesto e explicável):
     • Para cada par obra + equipe, os eventos são ordenados pelo horário (em segundos).
     • O tempo de um "Concluído" = horário dele menos o horário do evento anterior do MESMO par:
       o "Iniciar produção" mais recente OU o "Concluído" anterior (o que veio por último).
     • "Concluído" sem nenhum evento anterior do par (nenhum início marcado) fica SEM TEMPO:
       conta como apartamento, mas não entra no somatório nem na média.
     • Pausa (almoço, falta de material): marque "Iniciar produção" de novo ao voltar; o novo início vira
       a referência e a pausa não entra no tempo.
     • Média por apartamento = tempo total ÷ aptos COM tempo (aptos sem tempo ficam de fora da média).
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

  function ordenar(eventos) {
    return eventos.slice().sort(function (a, b) {
      return (seg(a.ts) - seg(b.ts)) || ((a.ts || 0) - (b.ts || 0)) || String(a.id).localeCompare(String(b.id));
    });
  }
  function vazio(rot) { return { rot: rot, aptos: 0, comTempo: 0, semTempo: 0, ms: 0, media: null }; }
  function fechar(x) { x.media = x.comTempo ? Math.round(x.ms / x.comTempo / 1000) * 1000 : null; return x; }

  /* Retorna { porId: {id: {ms, semInicio}}, obras: [...], total: {...} } */
  function calcular(eventos) {
    var porId = {}, ultimo = {}, obras = {}, ordemObras = [], total = vazio("Total do dia");
    ordenar(eventos || []).forEach(function (e) {
      var par = e.obraKey + "\u0001" + e.equipe;
      var t = seg(e.ts);
      if (e.tipo === "inicio") { ultimo[par] = t; return; }
      if (e.tipo !== "concluido") return;
      var o = obras[e.obraKey];
      if (!o) { o = obras[e.obraKey] = { obraKey: e.obraKey, obra: e.obra, aptos: 0, comTempo: 0, semTempo: 0, ms: 0, media: null, equipes: {}, ordemEq: [] }; ordemObras.push(e.obraKey); }
      var q = o.equipes[e.equipe];
      if (!q) { q = o.equipes[e.equipe] = vazio(e.equipe); q.equipe = e.equipe; o.ordemEq.push(e.equipe); }
      var ref = ultimo[par], ms = null;
      if (ref !== undefined) ms = Math.max(0, t - ref);
      ultimo[par] = t;
      porId[e.id] = { ms: ms, semInicio: ms === null };
      [o, q, total].forEach(function (x) { x.aptos++; if (ms === null) x.semTempo++; else { x.comTempo++; x.ms += ms; } });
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
    L.push(linhaCsv(["Tempo do apto", "intervalo desde o Iniciar produção ou desde o Concluído anterior da mesma obra e equipe; sem início marcado = sem tempo"]));
    L.push("");
    L.push(linhaCsv(["REGISTROS"]));
    L.push(linhaCsv(["Horário", "Tipo", "Obra", "Região", "Equipe", "Tempo do apto", "Observação"]));
    ordenar(eventos).forEach(function (e) {
      var r = res.porId[e.id];
      L.push(linhaCsv([horaLocal(e.ts), e.tipo === "inicio" ? "Início de produção" : "Concluído", e.obra, e.regiao || "", e.equipe,
        e.tipo === "inicio" ? "" : (r && r.ms !== null ? fmtDur(r.ms) : ""),
        e.tipo === "inicio" ? "" : (r && r.semInicio ? "sem início marcado: não entra no tempo" : "")]));
    });
    L.push("");
    L.push(linhaCsv(["RESUMO POR OBRA"]));
    L.push(linhaCsv(["Obra", "Equipe", "Aptos concluídos", "Aptos com tempo", "Aptos sem tempo", "Tempo total", "Média por apto"]));
    res.obras.forEach(function (o) {
      L.push(linhaCsv([o.obra, "todas", o.aptos, o.comTempo, o.semTempo, o.comTempo ? fmtDur(o.ms) : "", fmtDur(o.media)]));
      o.equipes.forEach(function (q) { L.push(linhaCsv([o.obra, q.equipe, q.aptos, q.comTempo, q.semTempo, q.comTempo ? fmtDur(q.ms) : "", fmtDur(q.media)])); });
    });
    var t = res.total;
    L.push(linhaCsv(["TOTAL DO DIA", "todas", t.aptos, t.comTempo, t.semTempo, fmtDur(t.ms), fmtDur(t.media)]));
    return L.join("\r\n") + "\r\n";
  }

  /* Progresso de uma obra: aptos concluídos ÷ aptos planejados (null se não há planejado). */
  function pct(feitos, plan) { return plan > 0 ? Math.round(feitos / plan * 1000) / 10 : null; }
  /* Média do dia: 100% = soma do planejado das obras incluídas no dia.
     Cada obra conta no máximo o próprio planejado (aptos além do planejado aparecem à parte, não cobrem outra obra).
     Obra incluída sem planejado fica fora da conta e é avisada. linhas: [{ plan, feitos, incluir }] */
  function mediaDia(linhas) {
    var r = { plan: 0, feitos: 0, alem: 0, semPlano: 0, obras: 0, pct: null };
    (linhas || []).forEach(function (l) {
      if (!l.incluir) return;
      if (!(l.plan > 0)) { r.semPlano++; return; }
      r.obras++; r.plan += l.plan; r.feitos += Math.min(l.feitos, l.plan); r.alem += Math.max(0, l.feitos - l.plan);
    });
    r.pct = pct(r.feitos, r.plan);
    return r;
  }
  var api = { pct: pct, mediaDia: mediaDia, calcular: calcular, fmtDur: fmtDur, horaLocal: horaLocal, diaLocal: diaLocal, dataBR: dataBR, csv: csv, ordenar: ordenar };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  raiz.HGIChecklistCalc = api;
})(typeof window !== "undefined" ? window : this);
