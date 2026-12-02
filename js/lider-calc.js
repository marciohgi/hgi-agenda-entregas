/* Produção lançada pelos líderes no celular (lider.html) · regras sem tela, testáveis em Node.
   Nó do banco: /producaoLideres/eventos/{AAAA-MM-DD}/{pushId} = { uid, equipe, setor, obraId, obra, ts, qtd: 1, unidade }.
   Cada toque em "Mais um" grava 1 evento com horário. "Desfazer último" apaga o próprio evento.
   No velocímetro: apartamentos dos líderes somam aos equivalentes do checklist deste aparelho (fontes diferentes,
   não há dupla contagem entre elas; o mesmo apartamento não deve ser lançado nas duas). "hall" não entra no copo de aptos;
   aparece à parte. */
(function (raiz) {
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
        var o = mapa[e.obraId] || (mapa[e.obraId] = { aptos: 0, halls: 0, ultimoTs: 0, porEquipe: {} });
        var eq = String(e.equipe || "?");
        var pe = o.porEquipe[eq] || (o.porEquipe[eq] = { aptos: 0, halls: 0 });
        if (e.unidade === "hall") { o.halls += q; pe.halls += q; }
        else { o.aptos += q; pe.aptos += q; }
        if (+e.ts > o.ultimoTs) o.ultimoTs = +e.ts;
      });
    });
    return mapa;
  }
  /* Eventos de um líder num dia: total, por obra e o último (para desfazer). evs: { id: evento } */
  function resumoDia(evs, obraId) {
    var r = { total: 0, naObra: 0, ultimo: null };
    Object.keys(evs || {}).forEach(function (k) {
      var e = evs[k];
      if (!e || !(Number(e.qtd) > 0)) return;
      r.total += Number(e.qtd);
      if (obraId && e.obraId === obraId) r.naObra += Number(e.qtd);
      if (!r.ultimo || (+e.ts || 0) > (+r.ultimo.ts || 0)) r.ultimo = { id: k, ts: +e.ts || 0, obraId: e.obraId };
    });
    return r;
  }
  /* Pode desfazer o último toque? Só dentro da janela (padrão 30 s). */
  function podeDesfazer(ultimo, agora, janelaMs) {
    if (!ultimo || !ultimo.id) return false;
    var j = janelaMs || 30000;
    return agora - ultimo.ts >= -5000 && agora - ultimo.ts <= j;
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
  var api = { diaSP: diaSP, somar: somar, resumoDia: resumoDia, podeDesfazer: podeDesfazer, rotuloUnidade: rotuloUnidade, obrasParaLideres: obrasParaLideres };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  raiz.HGILiderCalc = api;
})(typeof window !== "undefined" ? window : this);
