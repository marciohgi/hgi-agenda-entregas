/* Produção lançada pelos líderes no celular (lider.html) · regras sem tela, testáveis em Node.
   Nó do banco: /producaoLideres/eventos/{AAAA-MM-DD}/{pushId} = { uid, equipe, setor, obraId, obra, ts, qtd: 1, unidade }.
   Cada toque em "Mais um" grava 1 evento com horário. "Desfazer último" apaga o próprio evento.
   No velocímetro: apartamentos dos líderes somam aos equivalentes do checklist deste aparelho (fontes diferentes,
   não há dupla contagem entre elas; o mesmo apartamento não deve ser lançado nas duas). "hall" não entra no copo de aptos;
   aparece à parte.

   Nomes de login/exibição dos líderes × botão da equipe no checklist (tablet):
     Fabielly → Fabi, Jhonas → Jonas, Abiner → Abner, Abimael → Abimael.
   São fontes diferentes (celular × tablet): o copo soma as duas, então o mesmo item
   não deve ser lançado nas duas. O mapa evita misturar nomes novos com os antigos
   se no futuro se agrupar por equipe. Nomes antigos (Fabi, Jonas, Abner, Adler) também resolvem. */
(function (raiz) {
  var LIDER_EQUIPE_CHECKLIST = {
    Fabielly: "Fabi", Jhonas: "Jonas", Abiner: "Abner", Abimael: "Abimael", Teste: "Teste",
    Fabi: "Fabi", Jonas: "Jonas", Abner: "Abner", Adler: "Abner"
  };
  function equipeChecklist(equipe) {
    var n = equipe == null ? "" : String(equipe);
    if (n === "Ad" + "ler") return "Abner";
    return LIDER_EQUIPE_CHECKLIST[n] || n;
  }
  function dois(n) { return (n < 10 ? "0" : "") + n; }
  /* Dia em São Paulo (AAAA-MM-DD) de um instante. */
  function diaSP(ts) {
    var d = new Date(ts);
    try {
      var p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
      if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
    } catch (e) {}
    var u = new Date(d.getTime() - 3 * 3600000);
    return u.getUTCFullYear() + "-" + dois(u.getUTCMonth() + 1) + "-" + dois(u.getUTCDate());
  }
  function rotuloUnidade(u, n) {
    if (u === "hall") return n === 1 ? "hall" : "halls";
    return n === 1 ? "apartamento" : "apartamentos";
  }
  /* porDia: { "AAAA-MM-DD": { id: evento } } (o que vem do banco). ini/fim: dias inclusivos (opcional).
     Retorna { obraId: { aptos, halls, ultimoTs, porEquipe: { equipe: { aptos, halls } } } } */
  function somar(porDia, ini, fim) {
    var mapa = {};
    Object.keys(porDia || {}).forEach(function (dia) {
      if (ini && dia < ini) return;
      if (fim && dia > fim) return;
      var evs = porDia[dia] || {};
      Object.keys(evs).forEach(function (k) {
        var e = evs[k];
        if (!e || typeof e !== "object" || !e.obraId) return;
        var q = Number(e.qtd);
        if (!(q > 0)) return;
        var o = mapa[e.obraId] || (mapa[e.obraId] = { aptos: 0, halls: 0, ultimoTs: 0, porEquipe: {}, porEquipeChecklist: {} });
        var eq = String(e.equipe || "?");
        var ck = equipeChecklist(eq) || eq;
        var pe = o.porEquipe[eq] || (o.porEquipe[eq] = { aptos: 0, halls: 0 });
        var pc = o.porEquipeChecklist[ck] || (o.porEquipeChecklist[ck] = { aptos: 0, halls: 0 });
        if (e.unidade === "hall") { o.halls += q; pe.halls += q; pc.halls += q; }
        else { o.aptos += q; pe.aptos += q; pc.aptos += q; }
        if (+e.ts > o.ultimoTs) o.ultimoTs = +e.ts;
      });
    });
    return mapa;
  }
  /* Eventos de um líder num dia: total, por obra e o último (para desfazer). evs: { id: evento } */
  function resumoDia(evs, obraId) {
    var r = { total: 0, naObra: 0, aptos: 0, halls: 0, aptosNaObra: 0, hallsNaObra: 0, ultimo: null };
    Object.keys(evs || {}).forEach(function (k) {
      var e = evs[k];
      if (!e || !(Number(e.qtd) > 0)) return;
      var q = Number(e.qtd), hall = e.unidade === "hall";
      r.total += q;
      if (hall) r.halls += q; else r.aptos += q;
      if (obraId && e.obraId === obraId) {
        r.naObra += q;
        if (hall) r.hallsNaObra += q; else r.aptosNaObra += q;
      }
      if (!r.ultimo || (+e.ts || 0) > (+r.ultimo.ts || 0)) r.ultimo = { id: k, ts: +e.ts || 0, obraId: e.obraId, unidade: e.unidade || "apartamento" };
    });
    return r;
  }
  /* Texto "Hoje nesta obra: N halls · M apartamentos". */
  function fmtHojeObra(r) {
    var partes = [];
    if (r.hallsNaObra) partes.push(r.hallsNaObra + " " + rotuloUnidade("hall", r.hallsNaObra));
    if (r.aptosNaObra) partes.push(r.aptosNaObra + " " + rotuloUnidade("apartamento", r.aptosNaObra));
    if (!partes.length) partes.push("0");
    return "Hoje nesta obra: " + partes.join(" · ");
  }
  /* Pode desfazer o último toque? Só dentro da janela (padrão 30 s). */
  function podeDesfazer(ultimo, agora, janelaMs) {
    if (!ultimo || !ultimo.id) return false;
    var j = janelaMs || 30000;
    return agora - ultimo.ts >= -5000 && agora - ultimo.ts <= j;
  }
  /* Agrupa eventos do dia para a tela de correção da diretoria.
     Retorna [{ equipe, itens: [{ obraId, obra, halls: [ev], aptos: [ev] }] }], ev com id. */
  function agruparEventos(evs) {
    var porEq = {}, ordemEq = [];
    Object.keys(evs || {}).forEach(function (k) {
      var e = evs[k];
      if (!e || !(Number(e.qtd) > 0)) return;
      var eq = String(e.equipe || "?");
      if (!porEq[eq]) { porEq[eq] = { equipes: eq, obras: {}, ordem: [] }; ordemEq.push(eq); }
      var g = porEq[eq];
      var oid = e.obraId || e.obra || "?";
      if (!g.obras[oid]) { g.obras[oid] = { obraId: oid, obra: e.obra || oid, halls: [], aptos: [] }; g.ordem.push(oid); }
      var rec = { id: k, ts: +e.ts || 0, unidade: e.unidade || "apartamento", qtd: Number(e.qtd), uid: e.uid || "", equipe: eq, obra: e.obra || "", obraId: e.obraId || "" };
      if (e.unidade === "hall") g.obras[oid].halls.push(rec);
      else g.obras[oid].aptos.push(rec);
    });
    function porTs(a, b) { return a.ts - b.ts; }
    ordemEq.sort(function (a, b) { return a.localeCompare(b, "pt"); });
    return ordemEq.map(function (eq) {
      var g = porEq[eq];
      g.ordem.sort(function (a, b) { return String(g.obras[a].obra).localeCompare(String(g.obras[b].obra), "pt"); });
      return {
        equipe: eq,
        itens: g.ordem.map(function (oid) {
          var o = g.obras[oid];
          o.halls.sort(porTs); o.aptos.sort(porTs);
          return o;
        })
      };
    });
  }
  /* Instante para um lançamento de correção no dia escolhido: agora se for hoje (SP), senão meio-dia desse dia em SP. */
  function tsDoDia(diaIso, agora) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(diaIso || "")) return agora;
    if (diaSP(agora) === diaIso) return agora;
    return new Date(diaIso + "T12:00:00-03:00").getTime();
  }
  /* ===== Relatório por líder (relatorio-lideres.html) · só leitura ===== */
  var SP_OFFSET_MS = 3 * 3600000; /* São Paulo = UTC-3 (sem horário de verão) */
  var MIN_INTERVALO_MS = 10 * 60000; /* abaixo de 10 min entre o 1º e o último lançamento a produtividade não é calculada */
  function somarDiasIso(iso, n) {
    var d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n);
    return d.getUTCFullYear() + "-" + dois(d.getUTCMonth() + 1) + "-" + dois(d.getUTCDate());
  }
  /* Segunda a domingo da semana que contém o dia. */
  function semanaDe(iso) {
    var d = new Date(iso + "T12:00:00Z"), w = (d.getUTCDay() + 6) % 7, seg = somarDiasIso(iso, -w), r = [], i;
    for (i = 0; i < 7; i++) r.push(somarDiasIso(seg, i));
    return r;
  }
  /* Hora decimal em São Paulo (14,5 = 14h30). */
  function horaDecimalSP(ts) { var d = new Date(+ts - SP_OFFSET_MS); return d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600; }
  /* Ritmo de produção de uma lista de horários (ms).
     Regra: intervalo médio = (último − primeiro) ÷ (n − 1); unidades/hora = 60 ÷ intervalo médio em minutos.
     Precisa de 2 ou mais lançamentos e de pelo menos 10 min entre o primeiro e o último; senão vem null (a tela mostra "—"). */
  function ritmo(tss) {
    var v = (tss || []).map(Number).filter(function (x) { return isFinite(x) && x > 0; }).sort(function (a, b) { return a - b; });
    var n = v.length;
    var r = { n: n, primeiro: n ? v[0] : null, ultimo: n ? v[n - 1] : null, intervaloMs: null, porHora: null };
    if (n < 2) return r;
    var span = v[n - 1] - v[0];
    if (span < MIN_INTERVALO_MS) return r;
    r.intervaloMs = span / (n - 1);
    r.porHora = 3600000 / r.intervaloMs;
    return r;
  }
  function vazioLider(nome) { return { equipe: nome, halls: 0, aptos: 0, total: 0, obras: {}, tss: [], ultimoObra: "", ultimoTs: 0 }; }
  /* Eventos de um dia por líder (equipe). evs: {id: evento}. nomes: ordem fixa dos líderes; outros que aparecerem entram no fim. */
  function relatorioDia(evs, nomes) {
    var m = {}, ordem = (nomes || []).slice();
    ordem.forEach(function (n) { m[n] = vazioLider(n); });
    Object.keys(evs || {}).forEach(function (k) {
      var e = evs[k];
      if (!e || typeof e !== "object" || !(Number(e.qtd) > 0)) return;
      var eq = String(e.equipe || "?");
      if (!m[eq]) { m[eq] = vazioLider(eq); ordem.push(eq); }
      var x = m[eq], q = Number(e.qtd), hall = e.unidade === "hall";
      if (hall) x.halls += q; else x.aptos += q;
      x.total += q;
      x.tss.push(+e.ts || 0);
      var on = e.obra || e.obraId || "?";
      var ob = x.obras[on] || (x.obras[on] = { halls: 0, aptos: 0 });
      if (hall) ob.halls += q; else ob.aptos += q;
      if ((+e.ts || 0) >= x.ultimoTs) { x.ultimoTs = +e.ts || 0; x.ultimoObra = on; }
    });
    return ordem.map(function (n) {
      var x = m[n], r = ritmo(x.tss);
      x.primeiro = r.primeiro; x.ultimo = r.ultimo; x.intervaloMs = r.intervaloMs; x.porHora = r.porHora;
      return x;
    });
  }
  /* Totais por dia da semana por líder: { equipe: { "AAAA-MM-DD": {halls, aptos, total} } } */
  function totaisSemana(porDia, dias, nomes) {
    var r = {};
    (nomes || []).forEach(function (n) { r[n] = {}; });
    dias.forEach(function (d) {
      Object.keys((porDia && porDia[d]) || {}).forEach(function (k) {
        var e = porDia[d][k];
        if (!e || !(Number(e.qtd) > 0)) return;
        var eq = String(e.equipe || "?");
        var a = r[eq] || (r[eq] = {});
        var x = a[d] || (a[d] = { halls: 0, aptos: 0, total: 0 });
        if (e.unidade === "hall") x.halls += Number(e.qtd); else x.aptos += Number(e.qtd);
        x.total += Number(e.qtd);
      });
    });
    return r;
  }
  /* Resumo da semana de um líder: total, dias com lançamento e média diária (só dias com lançamento). */
  function mediaSemana(porDiaLider, filtro) {
    var tot = 0, dias = 0;
    Object.keys(porDiaLider || {}).forEach(function (d) {
      var x = porDiaLider[d], v = filtro === "hall" ? x.halls : filtro === "apartamento" ? x.aptos : x.total;
      if (v > 0) { tot += v; dias++; }
    });
    return { total: tot, dias: dias, media: dias ? Math.round(tot / dias * 10) / 10 : null };
  }
  /* Acumulado por hora cheia (fim de cada hora) de uma lista de eventos.
     filtro: "todos" | "hall" | "apartamento". Se ateHora for dado, os pontos após ele ficam fora. */
  function acumuladoPorHora(lista, h0, h1, filtro, ateHora) {
    var hs = [], vs = [], h, i;
    for (h = h0; h <= h1; h++) {
      if (ateHora != null && h > Math.ceil(ateHora)) break;
      var c = 0;
      for (i = 0; i < lista.length; i++) {
        var e = lista[i];
        if (filtro === "hall" && e.unidade !== "hall") continue;
        if (filtro === "apartamento" && e.unidade === "hall") continue;
        if (horaDecimalSP(e.ts) < h + 1 - 1e-9 + (h === h1 ? 1 : 0)) c += Number(e.qtd) || 0; /* último ponto recolhe o resto do dia */
      }
      hs.push(h); vs.push(c);
    }
    return { horas: hs, valores: vs };
  }
  /* Linhas do CSV (campos já como texto). */
  function csvCampo(v) { var t = String(v == null ? "" : v); return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }
  function csvLinha(arr) { return arr.map(csvCampo).join(";"); }
  /* Lista de lançamentos do dia, mais recente primeiro. marcas: { eventoId: texto } para ajuste manual. */
  function listaLancamentos(evs, marcas) {
    return Object.keys(evs || {}).map(function (k) {
      var e = evs[k] || {};
      return { id: k, ts: +e.ts || 0, equipe: String(e.equipe || "?"), obra: e.obra || e.obraId || "?", unidade: e.unidade === "hall" ? "hall" : "apartamento", qtd: Number(e.qtd) || 0, marca: (marcas && marcas[k]) || "" };
    }).filter(function (x) { return x.qtd > 0; }).sort(function (a, b) { return b.ts - a.ts; });
  }
  /* Lista pública de obras para os líderes, a partir da lista do checklist (HGIChecklistObras). */
  function obrasParaLideres(lista) {
    var o = {};
    (lista || []).forEach(function (x) {
      if (!x || !x.id || /[.#$\[\]\/]/.test(x.id)) return;
      o[x.id] = { nome: String(x.nome || "").slice(0, 120), qtd: x.qtd > 0 ? x.qtd : 0, dataPrevista: x.dataPrevista || x.data || "", grupo: x.grupo || "", atrasada: !!x.atrasada, tipo: x.tipo || "" };
    });
    return o;
  }
  var api = { diaSP: diaSP, somar: somar, resumoDia: resumoDia, podeDesfazer: podeDesfazer, rotuloUnidade: rotuloUnidade, obrasParaLideres: obrasParaLideres, equipeChecklist: equipeChecklist, LIDER_EQUIPE_CHECKLIST: LIDER_EQUIPE_CHECKLIST, fmtHojeObra: fmtHojeObra, agruparEventos: agruparEventos, tsDoDia: tsDoDia, semanaDe: semanaDe, somarDiasIso: somarDiasIso, horaDecimalSP: horaDecimalSP, ritmo: ritmo, relatorioDia: relatorioDia, totaisSemana: totaisSemana, mediaSemana: mediaSemana, acumuladoPorHora: acumuladoPorHora, csvLinha: csvLinha, listaLancamentos: listaLancamentos, MIN_INTERVALO_MS: MIN_INTERVALO_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  raiz.HGILiderCalc = api;
})(typeof window !== "undefined" ? window : this);
