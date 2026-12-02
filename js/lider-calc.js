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
  /* Lista pública de obras para os líderes, a partir da lista do checklist (HGIChecklistObras). */
  function obrasParaLideres(lista) {
    var o = {};
    (lista || []).forEach(function (x) {
      if (!x || !x.id || /[.#$\[\]\/]/.test(x.id)) return;
      o[x.id] = { nome: String(x.nome || "").slice(0, 120), qtd: x.qtd > 0 ? x.qtd : 0, dataPrevista: x.dataPrevista || x.data || "", grupo: x.grupo || "", atrasada: !!x.atrasada, tipo: x.tipo || "" };
    });
    return o;
  }
  var api = { diaSP: diaSP, somar: somar, resumoDia: resumoDia, podeDesfazer: podeDesfazer, rotuloUnidade: rotuloUnidade, obrasParaLideres: obrasParaLideres, equipeChecklist: equipeChecklist, LIDER_EQUIPE_CHECKLIST: LIDER_EQUIPE_CHECKLIST, fmtHojeObra: fmtHojeObra, agruparEventos: agruparEventos, tsDoDia: tsDoDia };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  raiz.HGILiderCalc = api;
})(typeof window !== "undefined" ? window : this);
