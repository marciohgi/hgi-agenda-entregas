/* Acompanhamento de todos os setores da fábrica (setor.html e painel-setores.html) · regras sem tela, testáveis em Node.
   Fluxo: corte de fio → corte de mangueira → integração → fechamento (líderes, /producaoLideres) → acabamento → qualidade.
   Nó do banco dos setores novos: /producaoSetores/eventos/{AAAA-MM-DD}/{pushId}
     corte:      { uid, nome, setor, obraId, obra, ts, tipo: "inicio"|"pagina"|"fim", planilhaId, finais, paginas, pagina, inicio, inicioPlanilha }
                 "pagina" e "fim" = 1 página concluída (inicio = fim da página anterior ou começo da planilha); "fim" também fecha a planilha.
     integração/acabamento: { ..., tipo: "unidade", unidade: "laje"|"hall", qtd: 1, inicio? }
     qualidade:  { ..., tipo: "inspecao", unidade: "laje"|"hall", qtd: 1, inicio?, peso?, retrabalho, erros, tiposErro: { chave: n }, obs? }
   Correções de quantidade (09/12, pedido do Márcio): /producaoSetores/ajustes/{AAAA-MM-DD}/{pushId} (só acrescenta, nunca edita nem apaga):
     { uid, nome, ts, obraId, obra, etapa: "acabado"|"revisado", unidade: "apto"|"hall", antes, depois, delta (= depois − antes), motivo, lote?, setor? }
     A cadeia (fechado → acabado → revisado) soma o delta ao total da etapa e nunca fica abaixo de zero. Os lançamentos originais ficam intactos.
   Tempo de cada item = ts − inicio (ou, sem inicio, o intervalo desde o lançamento anterior da mesma pessoa no mesmo dia).
   Intervalos acima de PAUSA_MAX (2 h) ou abaixo de DUR_MIN (1 min) não entram na média
     (almoço/pausa, ou toques em sequência/correção); o item conta na produção normalmente. */
(function (raiz) {
  var PAUSA_MAX = 2 * 3600000;
  var DUR_MIN = 60000;
  var SEGMENTOS = 12;
  var SETORES = [
    { id: "corte-fio", nome: "Corte de fio", tipo: "corte", un: "pág", unPl: "págs", metaRot: "páginas/dia" },
    { id: "corte-mangueira", nome: "Corte de mangueira", tipo: "corte", un: "pág", unPl: "págs", metaRot: "páginas/dia" },
    { id: "integracao", nome: "Integração", tipo: "unidade", un: "laje", unPl: "lajes", metaRot: "lajes/dia" },
    { id: "fechamento", nome: "Fechamento", tipo: "lider", un: "apto", unPl: "aptos", metaRot: "apartamentos/dia" },
    { id: "acabamento", nome: "Acabamento", tipo: "unidade", un: "imóvel", unPl: "imóveis", metaRot: "imóveis/dia", etapa: "acabado", etapaRot: "acabados", etapaDe: "fechado" },
    { id: "qualidade", nome: "Qualidade", tipo: "qualidade", un: "inspeção", unPl: "inspeções", metaRot: "inspeções/dia", etapa: "revisado", etapaRot: "revisados", etapaDe: "acabado" }
  ];
  /* Meta mínima informada pelo Márcio: 50 apartamentos/dia no fechamento. As demais só existem se a diretoria cadastrar. */
  var METAS_PADRAO = { fechamento: 50 };
  /* Sugestão inicial (a diretoria edita no painel). */
  var ERROS_PADRAO = { conexao: "Conexão", etiqueta: "Identificação/etiqueta", medida: "Medida", teste: "Teste", outro: "Outro" };

  /* Cadeia da produção (pedido do Márcio, 07/12): Fechamento (conta a produção) → Acabamento (≤ fechado) → Qualidade (≤ acabado).
     Acabamento e Qualidade são ETAPAS dos mesmos apartamentos/lajes/halls: não somam na produção total e não têm meta própria. */
  function ehEtapa(id) { var d = setorDef(id); return !!(d && d.etapa); }
  function setorDef(id) { for (var i = 0; i < SETORES.length; i++) if (SETORES[i].id === id) return SETORES[i]; return null; }
  function dois(n) { return (n < 10 ? "0" : "") + n; }
  function diaSP(ts) {
    var d = new Date(ts);
    try {
      var p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
      if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
    } catch (e) {}
    var u = new Date(d.getTime() - 3 * 3600000);
    return u.getUTCFullYear() + "-" + dois(u.getUTCMonth() + 1) + "-" + dois(u.getUTCDate());
  }
  function chaveErro(t) {
    return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
  }
  /* Lista de eventos válidos ordenada por horário, com id. */
  function lista(evs) {
    var r = [];
    Object.keys(evs || {}).forEach(function (k) {
      var e = evs[k];
      if (!e || typeof e !== "object" || !(+e.ts > 0)) return;
      var c = {}; Object.keys(e).forEach(function (x) { c[x] = e[x]; });
      c.id = k; c.ts = +e.ts; r.push(c);
    });
    r.sort(function (a, b) { return a.ts - b.ts || (a.id < b.id ? -1 : 1); });
    return r;
  }
  function media(xs) { if (!xs.length) return null; var s = 0; xs.forEach(function (x) { s += x; }); return s / xs.length; }
  /* Duração válida (ms) ou null. */
  function dur(ts, ini) {
    if (!(ini > 0)) return null;
    var d = ts - ini;
    return d >= DUR_MIN && d <= PAUSA_MAX ? d : null;
  }
  /* Item de produção conta? (corte: pagina/fim; demais: qtd 1) */
  function ehItem(e) {
    if (e.tipo === "pagina" || e.tipo === "fim") return true;
    if (e.tipo === "inicio") return false;
    return Number(e.qtd) > 0;
  }
  /* Preenche "inicio" que faltar com o lançamento anterior (item) da mesma pessoa no dia. */
  function comInicio(arr) {
    var ult = {};
    return arr.map(function (e) {
      var u = e.uid || e.equipe || "?";
      var c = e;
      if (!(+e.inicio > 0) && ult[u]) { c = {}; Object.keys(e).forEach(function (x) { c[x] = e[x]; }); c.inicio = ult[u]; c.inicioDeduzido = true; }
      if (ehItem(e) || e.tipo === "inicio") ult[u] = e.ts;
      return c;
    });
  }

  /* ---------- corte (planilha de corte) ---------- */
  function resumoCorte(evs, setor) {
    var arr = comInicio(lista(evs).filter(function (e) { return !setor || e.setor === setor; }));
    var r = { paginas: 0, planilhasFim: 0, planilhasIniciadas: 0, tPagina: null, tPlanilha: null, pessoas: {}, ultimoTs: 0, planilhas: {} };
    var dp = [], dpl = [];
    arr.forEach(function (e) {
      var p = r.pessoas[e.uid] || (r.pessoas[e.uid] = { uid: e.uid, nome: e.nome || "?", itens: 0, planilhasFim: 0, ultimoTs: 0, _d: [], tItem: null });
      var pl = r.planilhas[e.planilhaId] || (r.planilhas[e.planilhaId] = { planilhaId: e.planilhaId, uid: e.uid, nome: e.nome, obra: e.obra, finais: e.finais, paginas: +e.paginas || 0, feitas: 0, inicio: +e.inicioPlanilha || 0, fim: 0 });
      if (e.tipo === "inicio") { r.planilhasIniciadas++; if (!pl.inicio) pl.inicio = e.ts; }
      if (e.tipo === "pagina" || e.tipo === "fim") {
        r.paginas++; p.itens++; pl.feitas++;
        var d = dur(e.ts, +e.inicio);
        if (d != null) { dp.push(d); p._d.push(d); }
      }
      if (e.tipo === "fim") {
        r.planilhasFim++; p.planilhasFim++; pl.fim = e.ts;
        var ini = +e.inicioPlanilha > 0 ? +e.inicioPlanilha : pl.inicio;
        if (ini > 0 && e.ts > ini) dpl.push(e.ts - ini); /* planilha inteira: pausas entram (é o tempo real de ponta a ponta) */
      }
      if (e.ts > p.ultimoTs) p.ultimoTs = e.ts;
      if (e.ts > r.ultimoTs) r.ultimoTs = e.ts;
    });
    r.tPagina = media(dp); r.tPlanilha = media(dpl);
    Object.keys(r.pessoas).forEach(function (u) { var p = r.pessoas[u]; p.tItem = media(p._d); delete p._d; });
    return r;
  }

  /* ---------- laje/hall (integração, acabamento, fechamento dos líderes, qualidade) ---------- */
  function resumoUnidades(evs, setor, principal) {
    principal = principal || "laje";
    var arr = comInicio(lista(evs).filter(function (e) { return (!setor || e.setor === setor) && Number(e.qtd) > 0; }));
    var r = { principal: 0, halls: 0, total: 0, tPrincipal: null, tHall: null, tItem: null, pessoas: {}, ultimoTs: 0 };
    var dP = [], dH = [];
    arr.forEach(function (e) {
      var q = Number(e.qtd) || 1;
      var chave = e.uid || e.equipe || "?";
      var p = r.pessoas[chave] || (r.pessoas[chave] = { uid: e.uid || "", nome: e.nome || e.equipe || "?", itens: 0, principal: 0, halls: 0, ultimoTs: 0, _d: [], tItem: null, obra: "" });
      var hall = e.unidade === "hall";
      if (hall) { r.halls += q; p.halls += q; } else { r.principal += q; p.principal += q; }
      r.total += q; p.itens += q;
      var d = dur(e.ts, +e.inicio);
      if (d != null) { (hall ? dH : dP).push(d); p._d.push(d); }
      if (e.ts >= p.ultimoTs) { p.ultimoTs = e.ts; p.obra = e.obra || ""; }
      if (e.ts > r.ultimoTs) r.ultimoTs = e.ts;
    });
    r.tPrincipal = media(dP); r.tHall = media(dH); r.tItem = media(dP.concat(dH));
    Object.keys(r.pessoas).forEach(function (u) { var p = r.pessoas[u]; p.tItem = media(p._d); delete p._d; });
    return r;
  }


  /* ---------- cadeia fechado → acabado → revisado, por obra ---------- */
  var TIPOS_CADEIA = ["apto", "hall"];
  /* Chave da obra: nome sem acento, minúsculo, só letras e números. */
  function chaveObra(nome) {
    return String(nome || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  }
  /* Aceita árvore {dia:{id:evento}} (como no banco) ou mapa plano {id:evento}. */
  function achatar(arv) {
    var r = [];
    Object.keys(arv || {}).forEach(function (k) {
      var v = arv[k];
      if (!v || typeof v !== "object") return;
      if (v.ts != null || v.qtd != null || v.unidade != null) { var c = {}; Object.keys(v).forEach(function (x) { c[x] = v[x]; }); c.id = k; r.push(c); }
      else Object.keys(v).forEach(function (k2) { var e = v[k2]; if (e && typeof e === "object") { var c2 = {}; Object.keys(e).forEach(function (x) { c2[x] = e[x]; }); c2.id = k2; c2.dia = k; r.push(c2); } });
    });
    return r;
  }
  function tipoCadeia(e) { return e && e.unidade === "hall" ? "hall" : "apto"; }
  function zeroTipos() { return { apto: 0, hall: 0 }; }
  function zeroEtapas() { return { fechado: zeroTipos(), acabado: zeroTipos(), revisado: zeroTipos() }; }
  function ehTesteEv(e) { return /^teste/i.test(String(e.nome || e.equipe || "")); }
  /* fechamento: eventos dos líderes ({equipe, unidade: apartamento|hall, qtd}); setores: eventos de /producaoSetores (acabamento "unidade", qualidade "inspecao");
     cadastro: /producaoLideres/obras ({id: {nome, qtd}}) = imóveis planejados. A obra é a do fechamento; os lançamentos das etapas casam pelo obraId do fechamento
     ou, se não houver, pelo nome da obra (sem acento ou maiúscula).
     Limite do acabamento de IMÓVEIS = min(fechado, planejado) (o planejado só vale se estiver no cadastro).
     HALL no acabamento não trava: pode lançar direto, mesmo sem fechamento na obra (pedido do Márcio, 07/12 15h51).
     Halls acabados até o número fechado naquela obra são etapa (não somam); o excedente é "hall direto (acabamento)" e conta como produzido, sem dupla contagem.
     Qualidade: revisado de hall ≤ halls acabados (inclui os diretos). */
  function obraAtivaAgenda(c) {
    if (!c) return false;
    var stt = String(c.statusCodigo || "").toLowerCase(), st2 = String(c.status || "").toLowerCase();
    return stt === "andamento" || st2 === "em andamento" || /(^|\s)andamento/.test(st2);
  }
  function cadeiaPorObra(opts) {
    opts = opts || {};
    var fech = achatar(opts.fechamento), sets = achatar(opts.setores), cad = opts.cadastro || {};
    var idChave = {};
    fech.forEach(function (e) { if (e.obraId && chaveObra(e.obra)) idChave[e.obraId] = chaveObra(e.obra); });
    var obras = {}, ordem = [];
    function chaveEv(e) { return (e.obraId && idChave[e.obraId]) || chaveObra(e.obra) || chaveObra(e.obraId); }
    function obra(e) {
      var ch = chaveEv(e); if (!ch) return null;
      if (!obras[ch]) {
        obras[ch] = { chave: ch, obra: String(e.obra || e.obraId || ""), obraId: "", nomeFech: "", planejado: null, fechado: zeroTipos(), acabado: zeroTipos(), revisado: zeroTipos(),
          ultimoTs: 0, ultimoFech: 0, ultimoFechPor: "", ultimoAcab: 0, ultimoAcabPor: "", ultimoRev: 0, ajustado: zeroEtapas(), ultimoAjuste: 0 };
        ordem.push(ch);
      }
      return obras[ch];
    }
    function soma(lst, campo, filtro, tsCampo, porCampo) {
      lst.forEach(function (e) {
        if (!(+e.ts > 0) || !(Number(e.qtd) > 0) || ehTesteEv(e) || !filtro(e)) return;
        var o = obra(e); if (!o) return;
        o[campo][tipoCadeia(e)] += Number(e.qtd);
        if (campo === "fechado" && (!o.nomeFech || e.ts >= o.ultimoFech)) { o.nomeFech = String(e.obra || ""); if (e.obraId) o.obraId = String(e.obraId); }
        if (e.ts > o.ultimoTs) o.ultimoTs = e.ts;
        if (e.ts >= o[tsCampo]) { o[tsCampo] = e.ts; if (porCampo) o[porCampo] = String(e.nome || e.equipe || ""); }
      });
    }
    soma(fech, "fechado", function () { return true; }, "ultimoFech", "ultimoFechPor");
    soma(sets, "acabado", function (e) { return e.setor === "acabamento" && e.tipo === "unidade"; }, "ultimoAcab", "ultimoAcabPor");
    soma(sets, "revisado", function (e) { return e.setor === "qualidade" && e.tipo === "inspecao"; }, "ultimoRev");
    /* correções de quantidade (fechado [só diretoria]/acabado/revisado): somam o delta; o total da etapa nunca fica negativo */
    var ajs = ajustesValidos(opts.ajustes);
    ajs.forEach(function (a) {
      var o = obra(a); if (!o) return;
      o[a.etapa][a.unidade] += a.delta;
      o.ajustado[a.etapa][a.unidade] += a.delta;
      if (a.ts > o.ultimoAjuste) o.ultimoAjuste = a.ts;
    });
    var cadPorChave = {};
    Object.keys(cad).forEach(function (id) {
      var c = cad[id]; if (!c || !c.nome) return;
      var ch = chaveObra(c.nome); if (!ch) return;
      cadPorChave[ch] = c;
      if (!obras[ch]) {
        obras[ch] = { chave: ch, obra: String(c.nome), obraId: String(id), nomeFech: "", planejado: null, fechado: zeroTipos(), acabado: zeroTipos(), revisado: zeroTipos(),
          ultimoTs: 0, ultimoFech: 0, ultimoFechPor: "", ultimoAcab: 0, ultimoAcabPor: "", ultimoRev: 0, ajustado: zeroEtapas(), ultimoAjuste: 0, ativa: true, origem: "cadastro" };
        ordem.push(ch);
      } else if (!obras[ch].obraId) obras[ch].obraId = String(id);
    });
    Object.keys(opts.agenda || {}).forEach(function (id) {
      var c = opts.agenda[id]; if (!c || !c.nome || !obraAtivaAgenda(c)) return;
      var ch = chaveObra(c.nome); if (!ch) return;
      if (!obras[ch]) {
        obras[ch] = { chave: ch, obra: String(c.nome), obraId: String(id), nomeFech: "", planejado: null, fechado: zeroTipos(), acabado: zeroTipos(), revisado: zeroTipos(),
          ultimoTs: 0, ultimoFech: 0, ultimoFechPor: "", ultimoAcab: 0, ultimoAcabPor: "", ultimoRev: 0, ajustado: zeroEtapas(), ultimoAjuste: 0, ativa: true, origem: "agenda" };
        ordem.push(ch);
      } else {
        obras[ch].ativa = true;
        if (!obras[ch].obraId) obras[ch].obraId = String(id);
      }
    });
    var lista = ordem.map(function (ch) {
      var o = obras[ch];
      if (o.nomeFech) o.obra = o.nomeFech;
      var c = (o.obraId && cad[o.obraId]) || cadPorChave[ch];
      o.planejado = c && Number(c.qtd) > 0 ? Number(c.qtd) : null;
      ["fechado", "acabado", "revisado"].forEach(function (et) { TIPOS_CADEIA.forEach(function (t) { if (o[et][t] < 0) o[et][t] = 0; }); });
      o.limite = { apto: o.planejado ? Math.min(o.fechado.apto, o.planejado) : o.fechado.apto, hall: o.fechado.hall };
      o.fechadoAcimaPlanejado = o.planejado ? Math.max(0, o.fechado.apto - o.planejado) : 0;
      o.hallEtapa = Math.min(o.acabado.hall, o.fechado.hall);
      o.hallDireto = Math.max(0, o.acabado.hall - o.fechado.hall);
      o.saldoAcabar = zeroTipos(); o.saldoRevisar = zeroTipos(); o.excedeAcabado = zeroTipos(); o.excedeRevisado = zeroTipos(); o.excedeFechado = zeroTipos();
      TIPOS_CADEIA.forEach(function (t) {
        o.saldoAcabar[t] = Math.max(0, o.limite[t] - o.acabado[t]);
        o.saldoRevisar[t] = Math.max(0, o.acabado[t] - o.revisado[t]);
        o.excedeAcabado[t] = t === "hall" ? 0 : Math.max(0, o.acabado[t] - o.limite[t]);
        o.excedeFechado[t] = t === "hall" ? 0 : Math.max(0, o.acabado[t] - o.fechado[t]);
        o.excedeRevisado[t] = Math.max(0, o.revisado[t] - o.acabado[t]);
      });
      return o;
    });
    lista.sort(function (a, b) { return b.ultimoTs - a.ultimoTs || (a.obra < b.obra ? -1 : 1); });
    var tot = { fechado: zeroTipos(), acabado: zeroTipos(), revisado: zeroTipos(), saldoAcabar: zeroTipos(), saldoRevisar: zeroTipos(), hallEtapa: 0, hallDireto: 0 };
    lista.forEach(function (o) {
      TIPOS_CADEIA.forEach(function (t) { ["fechado", "acabado", "revisado", "saldoAcabar", "saldoRevisar"].forEach(function (c) { tot[c][t] += o[c][t]; }); });
      tot.hallEtapa += o.hallEtapa; tot.hallDireto += o.hallDireto;
    });
    return { obras: lista, porChave: obras, totais: tot, excedentes: lista.filter(function (o) { return o.excedeAcabado.apto || o.excedeRevisado.apto || o.excedeRevisado.hall; }) };
  }

  /* ---------- correções de quantidade (ajustes) ---------- */
  var AJ_MAX = 99999;
  function inteiro(n) { return typeof n === "number" && isFinite(n) && Math.floor(n) === n; }
  /* Aceita árvore {dia:{id:ajuste}} ou mapa plano; ignora registros malformados. Ordem: ts, depois id. */
  function ajustesValidos(arv) {
    var r = [];
    achatar(arv).forEach(function (a) {
      if (!a || ehTesteEv(a)) return;
      var delta = Number(a.delta);
      if ((a.etapa !== "acabado" && a.etapa !== "revisado" && a.etapa !== "fechado") || (a.unidade !== "apto" && a.unidade !== "hall")) return;
      if (!(+a.ts > 0) || !inteiro(delta) || delta === 0) return;
      var c = {}; Object.keys(a).forEach(function (k) { c[k] = a[k]; }); c.delta = delta;
      r.push(c);
    });
    r.sort(function (x, y) { return x.ts - y.ts || (String(x.id) < String(y.id) ? -1 : 1); });
    return r;
  }
  var AJ_ETAPA_ROT = { fechado: "Fechados", acabado: "Acabados", revisado: "Avaliados" };
  var AJ_UN_ROT = { apto: "imóveis", hall: "halls" };
  /* Valida o novo conjunto de quantidades de uma obra (o = obra da cadeia; novo = { fechado:{apto,hall}?, acabado:{apto,hall}, revisado:{apto,hall} }).
     opcoes.fechado = true: a diretoria pode corrigir o FECHADO (imóveis e halls). Sem isso, o fechado não entra.
     Regras: inteiros de 0 a 99999; avaliados ≤ acabados (imóvel e hall); acabado de imóvel até min(fechado, planejado), ou até o que já havia se já passava;
     acabado de hall livre (hall direto); fechado de imóvel até o planejado, ou até o que já havia se já passava. Devolve { ok, erros[], mudancas[{etapa,unidade,antes,depois,delta}] }. */
  function validarCorrecao(o, novo, opcoes) {
    var erros = [], mud = [], comFech = !!(opcoes && opcoes.fechado);
    var ETAPAS = comFech ? ["fechado", "acabado", "revisado"] : ["acabado", "revisado"];
    if (!o) return { ok: false, erros: ["Obra não encontrada."], mudancas: [] };
    var novoF = { fechado: (novo && novo.fechado) || { apto: o.fechado.apto, hall: o.fechado.hall }, acabado: (novo && novo.acabado) || {}, revisado: (novo && novo.revisado) || {} };
    ETAPAS.forEach(function (et) {
      TIPOS_CADEIA.forEach(function (t) {
        var antes = o[et][t], depois = novoF[et] ? novoF[et][t] : undefined;
        if (!inteiro(depois)) { erros.push(AJ_ETAPA_ROT[et] + " de " + AJ_UN_ROT[t] + ": informe um número inteiro."); return; }
        if (depois < 0) { erros.push(AJ_ETAPA_ROT[et] + " de " + AJ_UN_ROT[t] + " não pode ser negativo."); return; }
        if (depois > AJ_MAX) { erros.push(AJ_ETAPA_ROT[et] + " de " + AJ_UN_ROT[t] + ": máximo " + AJ_MAX + "."); return; }
        if (depois !== antes) mud.push({ etapa: et, unidade: t, antes: antes, depois: depois, delta: depois - antes });
      });
    });
    if (!erros.length) {
      TIPOS_CADEIA.forEach(function (t) {
        if (novoF.revisado[t] > novoF.acabado[t]) erros.push("Avaliados de " + AJ_UN_ROT[t] + " (" + novoF.revisado[t] + ") não pode passar dos acabados (" + novoF.acabado[t] + ").");
      });
      if (novoF.acabado.apto > novoF.fechado.apto && novoF.acabado.apto > o.acabado.apto) erros.push("Acabados de imóveis (" + novoF.acabado.apto + ") não pode passar do fechado (" + novoF.fechado.apto + ")." + (comFech ? " Aumente o fechado junto." : " Se faltou fechamento, a correção é no fechamento (com a diretoria)."));
      else if (novoF.acabado.apto > novoF.fechado.apto) erros.push("Fechados de imóveis (" + novoF.fechado.apto + ") ficaria abaixo dos acabados (" + novoF.acabado.apto + "). Baixe os acabados junto.");
      else if (o.planejado && novoF.acabado.apto > o.planejado && novoF.acabado.apto > o.acabado.apto) erros.push("Acabados de imóveis (" + novoF.acabado.apto + ") não pode passar do planejado (" + o.planejado + ").");
      if (comFech && o.planejado && novoF.fechado.apto > o.planejado && novoF.fechado.apto > o.fechado.apto) erros.push("Fechados de imóveis (" + novoF.fechado.apto + ") não pode passar do planejado (" + o.planejado + ").");
      if (comFech && o.planejado && novoF.fechado.apto > Math.max(o.planejado, o.fechado.apto)) erros.push("Fechados de imóveis (" + novoF.fechado.apto + ") não pode passar do planejado (" + o.planejado + ").");
    }
    if (!erros.length && !mud.length) erros.push("Nenhuma quantidade foi alterada.");
    return { ok: !erros.length, erros: erros, mudancas: mud };
  }
  /* Monta os registros (um por quantidade alterada) a gravar em /producaoSetores/ajustes/{dia}/{id}. */
  function montarAjustes(o, mudancas, quem) {
    return mudancas.map(function (m) {
      var r = { uid: String(quem.uid), nome: String(quem.nome || "").slice(0, 60) || "Usuário", ts: quem.ts, obraId: String(o.obraId || ("digitada-" + o.chave)).slice(0, 120), obra: String(o.obra).slice(0, 120),
        etapa: m.etapa, unidade: m.unidade, antes: m.antes, depois: m.depois, delta: m.delta, motivo: String(quem.motivo || "").trim().slice(0, 200) };
      if (quem.lote) r.lote = String(quem.lote).slice(0, 40);
      if (quem.setor) r.setor = String(quem.setor).slice(0, 20);
      return r;
    });
  }
  /* Lista para exibir (mais recentes primeiro). filtroChave: só da obra. */
  function listaAjustes(arv, chaveFiltro, idChave) {
    var l = ajustesValidos(arv).filter(function (a) {
      if (!chaveFiltro) return true;
      return ((a.obraId && idChave && idChave[a.obraId]) || chaveObra(a.obra) || chaveObra(a.obraId)) === chaveFiltro;
    });
    l.sort(function (x, y) { return y.ts - x.ts || (String(y.id) < String(x.id) ? -1 : 1); });
    return l;
  }
  function textoAjuste(a) {
    return AJ_ETAPA_ROT[a.etapa] + " de " + AJ_UN_ROT[a.unidade] + ": " + a.antes + " → " + a.depois;
  }
  var ROT_TIPO = { apto: ["imóvel", "imóveis"], hall: ["hall", "halls"] };
  function rotTipo(t, n) { return ROT_TIPO[t][n === 1 ? 0 : 1]; }
  /* Pode lançar `qtd` de `unidade` na obra? etapa: "acabamento" (imóvel ≤ min(fechado, planejado); hall sempre liberado) ou "qualidade" (limite = acabado, halls inclusive os diretos). */
  function validarEtapa(cadeia, etapa, obraNome, unidade, qtd, obraId) {
    qtd = Number(qtd) > 0 ? Number(qtd) : 1;
    var t = unidade === "hall" ? "hall" : "apto";
    var o = null;
    if (cadeia && cadeia.porChave) {
      o = cadeia.porChave[chaveObra(obraNome)] || null;
      if (!o && obraId) (cadeia.obras || []).forEach(function (x) { if (x.obraId === obraId) o = x; });
    }
    var qual = etapa === "qualidade";
    var limite = o ? (qual ? o.acabado[t] : o.limite[t]) : 0, usado = o ? (qual ? o.revisado[t] : o.acabado[t]) : 0;
    var disponivel = Math.max(0, limite - usado);
    var r = { ok: qtd <= disponivel, tipo: t, limite: limite, usado: usado, disponivel: disponivel, obra: o ? o.obra : String(obraNome || ""), achouObra: !!o,
      planejado: o ? o.planejado : null, fechado: o ? o.fechado[t] : 0, completo: !!o && disponivel === 0,
      hallEtapa: o ? o.hallEtapa : 0, hallDireto: o ? o.hallDireto : 0, livre: false };
    if (!qual && t === "hall") {
      r.ok = true; r.livre = true; r.completo = false; r.disponivel = disponivel; r.hallDiretoPrev = (o ? o.acabado.hall : 0) + qtd > (o ? o.fechado.hall : 0);
      return r;
    }
    if (!r.ok) {
      var verbo = qual ? "avaliados" : "acabados", de = qual ? "acabados" : "fechados";
      var porPlan = !qual && t === "apto" && o && o.planejado && o.planejado < o.fechado.apto;
      if (porPlan) r.msg = "Não dá para lançar: o planejado de " + r.obra + " é " + o.planejado + " imóveis e já foram acabados " + usado + ". Disponível agora: " + disponivel + " " + rotTipo(t, disponivel) + ".";
      else if (limite === 0) r.msg = "Não dá para lançar: em " + r.obra + " ainda não há " + rotTipo(t, 2) + " " + de + " (" + (qual ? "o acabamento" : "o fechamento") + " não lançou nenhum). Disponível agora: 0 " + rotTipo(t, 0) + ".";
      else r.msg = "Não dá para lançar: em " + r.obra + " foram " + de + " " + limite + " " + rotTipo(t, limite) + " e já foram " + verbo + " " + usado + ". Disponível agora: " + disponivel + " " + rotTipo(t, disponivel) + ".";
    }
    return r;
  }
  /* Lista guiada: acabamento vê o fechado + obras ativas da Agenda/cadastro (para hall direto, mesmo sem fechamento); qualidade vê o acabado (inclui halls diretos). */
  function listaGuiada(cadeia, etapa) {
    var qual = etapa === "qualidade", r = [];
    ((cadeia && cadeia.obras) || []).forEach(function (o) {
      var base = qual ? o.acabado : o.limite, usado = qual ? o.revisado : o.acabado, bruto = qual ? o.acabado : o.fechado;
      var temMovimento = bruto.apto + bruto.hall + usado.apto + usado.hall > 0;
      var semFechamento = !qual && (o.fechado.apto + o.fechado.hall === 0);
      if (qual && !(bruto.apto + bruto.hall + usado.apto + usado.hall > 0)) return;
      if (!qual && !temMovimento && !o.ativa) return;
      var saldo = { apto: Math.max(0, base.apto - usado.apto), hall: Math.max(0, base.hall - usado.hall) };
      var completo = qual ? (saldo.apto + saldo.hall === 0 && bruto.apto + bruto.hall > 0) : (base.apto > 0 && saldo.apto === 0);
      r.push({ chave: o.chave, obra: o.obra, obraId: o.obraId, planejado: o.planejado, base: base, bruto: bruto, usado: usado, saldo: saldo, completo: completo,
        semFechamento: semFechamento, hallDireto: o.hallDireto || 0, hallEtapa: o.hallEtapa || 0, ativa: !!o.ativa, clicavel: !qual || !completo,
        ultimoPorTs: qual ? o.ultimoAcab : o.ultimoFech, ultimoPor: qual ? o.ultimoAcabPor : o.ultimoFechPor });
    });
    r.sort(function (a, b) {
      var ga = a.completo ? 2 : (a.semFechamento ? 1 : 0), gb = b.completo ? 2 : (b.semFechamento ? 1 : 0);
      return ga - gb || b.ultimoPorTs - a.ultimoPorTs || (a.obra < b.obra ? -1 : 1);
    });
    return r;
  }

  /* Marca cada lançamento de hall do acabamento como "etapa" (até o fechado da obra) ou "direto" (excedente). Ordem: ts, depois id.
     Correções (09/12): as correções de hall ACABADO entram na fila na hora em que foram feitas (delta > 0 acrescenta; delta < 0 tira os últimos halls da fila).
     O limite é o fechado atual da obra (já com as correções de fechado). porDia[dia] = { etapa, direto, corrEtapa, corrDireto } (corr* = parte que veio de correção, já incluída em etapa/direto). */
  function classificarHallsAcabamento(opts) {
    opts = opts || {};
    var c = opts.cadeia || cadeiaPorObra(opts);
    var sets = achatar(opts.setores != null ? opts.setores : {});
    var idChave = {};
    (c.obras || []).forEach(function (o) { if (o.obraId) idChave[o.obraId] = o.chave; });
    function chEv(e) { return (e.obraId && idChave[e.obraId]) || chaveObra(e.obra) || chaveObra(e.obraId); }
    var grupos = {};
    sets.forEach(function (e) {
      if (!(+e.ts > 0) || !(Number(e.qtd) > 0) || ehTesteEv(e) || e.setor !== "acabamento" || e.tipo !== "unidade" || e.unidade !== "hall") return;
      var ch = chEv(e); if (!ch) return;
      (grupos[ch] = grupos[ch] || []).push({ ts: +e.ts, id: String(e.id), q: Math.max(1, Math.round(Number(e.qtd) || 1)), corr: false, evId: e.id, dia: e.dia || diaSP(e.ts) });
    });
    ajustesValidos(opts.ajustes).forEach(function (a) {
      if (a.etapa !== "acabado" || a.unidade !== "hall") return;
      var ch = chEv(a); if (!ch) return;
      (grupos[ch] = grupos[ch] || []).push({ ts: +a.ts, id: "~" + String(a.id), q: a.delta, corr: true, dia: a.dia || diaSP(a.ts) });
    });
    var porId = {}, porDia = {}, porObra = {};
    Object.keys(grupos).forEach(function (ch) {
      var o = c.porChave[ch], limite = o ? o.fechado.hall : 0;
      grupos[ch].sort(function (a, b) { return a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
      var pilha = [];
      grupos[ch].forEach(function (it) {
        if (it.q > 0) { for (var i = 0; i < it.q; i++) pilha.push({ dia: it.dia, corr: it.corr, evId: it.evId }); }
        else { for (var k = 0; k < -it.q && pilha.length; k++) pilha.pop(); }
      });
      var etapa = 0, direto = 0;
      pilha.forEach(function (u, idx) {
        var tipo = (idx + 1) <= limite ? "etapa" : "direto";
        if (!porDia[u.dia]) porDia[u.dia] = { etapa: 0, direto: 0, corrEtapa: 0, corrDireto: 0 };
        porDia[u.dia][tipo]++;
        if (u.corr) porDia[u.dia][tipo === "etapa" ? "corrEtapa" : "corrDireto"]++;
        if (tipo === "etapa") etapa++; else direto++;
        if (u.evId != null && !u.corr) {
          if (porId[u.evId] == null || tipo === "direto") porId[u.evId] = tipo;
        }
      });
      porObra[ch] = { etapa: etapa, direto: direto, fechado: limite };
    });
    return { porId: porId, porDia: porDia, porObra: porObra };
  }
  /* No dia, quantos halls do acabamento são etapa e quantos são direto (sem dupla contagem com o fechamento). */
  function hallsDiretoNoDia(opts, dia) {
    var cl = classificarHallsAcabamento(opts);
    return cl.porDia[dia] || { etapa: 0, direto: 0 };
  }

  /* ---------- qualidade: peso, retrabalho e erros ---------- */
  function resumoQualidade(evs) {
    var arr = lista(evs).filter(function (e) { return e.tipo === "inspecao" && Number(e.qtd) > 0; });
    var r = { inspecoes: 0, lajes: 0, halls: 0, comPeso: 0, pesoTotal: 0, pesoMedio: null, comRetrabalho: 0, retrabalhoPct: null, erros: 0, errosPorInspecao: null, semErro: 0, porTipo: {} };
    arr.forEach(function (e) {
      r.inspecoes++;
      if (e.unidade === "hall") r.halls++; else r.lajes++;
      var peso = Number(e.peso);
      if (e.peso != null && isFinite(peso) && peso > 0) { r.comPeso++; r.pesoTotal += peso; }
      if (e.retrabalho === true) r.comRetrabalho++;
      var n = Math.max(0, Math.round(Number(e.erros) || 0));
      r.erros += n;
      if (!n) r.semErro++;
      Object.keys(e.tiposErro || {}).forEach(function (k) { var v = Math.max(0, Math.round(Number(e.tiposErro[k]) || 0)); if (v) r.porTipo[k] = (r.porTipo[k] || 0) + v; });
    });
    r.pesoTotal = Math.round(r.pesoTotal * 100) / 100;
    if (r.comPeso) r.pesoMedio = Math.round(r.pesoTotal / r.comPeso * 100) / 100;
    if (r.inspecoes) { r.retrabalhoPct = Math.round(r.comRetrabalho / r.inspecoes * 1000) / 10; r.errosPorInspecao = Math.round(r.erros / r.inspecoes * 100) / 100; }
    return r;
  }

  /* Barra segmentada: quantos dos 12 segmentos acendem. Sem meta → null (o painel mostra só o realizado). */
  function percentual(realizado, meta) {
    if (!(meta > 0)) return null;
    return Math.round(realizado / meta * 100);
  }
  function segmentos(pct, n) {
    n = n || SEGMENTOS;
    if (pct == null || !(pct > 0)) return 0;
    return Math.max(1, Math.min(n, Math.round(Math.min(pct, 100) / 100 * n)));
  }
  function metaDe(id, cfgMetas) {
    var v = cfgMetas && cfgMetas[id];
    if (v != null && v !== "") { var n = Number(v); return n > 0 ? n : null; }
    return METAS_PADRAO[id] || null;
  }

  /* Soma das correções feitas no dia, por etapa e unidade: { fechado:{apto,hall}, acabado:{...}, revisado:{...}, n } */
  function correcoesDoDia(ajustes, dia) {
    var r = { fechado: zeroTipos(), acabado: zeroTipos(), revisado: zeroTipos(), n: 0 };
    ajustesValidos(ajustes).forEach(function (a) {
      if ((a.dia || diaSP(a.ts)) !== dia) return;
      r[a.etapa][a.unidade] += a.delta; r.n++;
    });
    return r;
  }
  function sinal(n) { return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n); }
  /* "Correções: −1 imóvel · +2 halls" para uma etapa; "" se não houve. */
  function textoCorrecoes(c) {
    if (!c) return "";
    var p = [];
    if (c.apto) p.push(sinal(c.apto) + " " + rotTipo("apto", Math.abs(c.apto)));
    if (c.hall) p.push(sinal(c.hall) + " " + rotTipo("hall", Math.abs(c.hall)));
    return p.length ? "Correções: " + p.join(" · ") : "";
  }
  /* Linha do painel para cada setor. evsSetores: eventos do dia em /producaoSetores; evsLideres: eventos do dia em /producaoLideres. */
  function linhasPainel(evsSetores, evsLideres, cfgMetas, extra) {
    extra = extra || {};
    var clHalls = extra.cadeia || extra.fechamento || extra.setores ? classificarHallsAcabamento({ cadeia: extra.cadeia, fechamento: extra.fechamento, setores: extra.setores || evsSetores, ajustes: extra.ajustes }) : null;
    var corrDia = extra.ajustes && extra.dia ? correcoesDoDia(extra.ajustes, extra.dia) : null;
    var diaHall = extra.dia || null;
    return SETORES.map(function (s) {
      var l = { id: s.id, nome: s.nome, tipo: s.tipo, un: s.un, unPl: s.unPl, meta: metaDe(s.id, cfgMetas), realizado: 0, halls: 0, hallsEtapa: 0, hallsDireto: 0, tempos: [], pessoas: {}, ultimoTs: 0 };
      if (s.tipo === "corte") {
        var c = resumoCorte(evsSetores, s.id);
        l.realizado = c.paginas; l.planilhasFim = c.planilhasFim; l.pessoas = c.pessoas; l.ultimoTs = c.ultimoTs;
        l.tempos = [{ rot: "por página", ms: c.tPagina }, { rot: "por planilha", ms: c.tPlanilha }];
      } else if (s.tipo === "lider") {
        var f = resumoUnidades(evsLideres, null, "apartamento");
        l.realizado = f.principal; l.halls = f.halls; l.pessoas = f.pessoas; l.ultimoTs = f.ultimoTs;
        l.tempos = [{ rot: "por apto", ms: f.tPrincipal }, { rot: "por hall", ms: f.tHall }];
      } else {
        var u = resumoUnidades(evsSetores, s.id);
        if (s.tipo === "qualidade") { l.realizado = u.total; l.lajes = u.principal; l.halls = u.halls; l.tempos = [{ rot: "por inspeção", ms: u.tItem }]; }
        else { l.realizado = u.principal; l.halls = u.halls; l.tempos = [{ rot: "por laje", ms: u.tPrincipal }, { rot: "por hall", ms: u.tHall }]; }
        l.pessoas = u.pessoas; l.ultimoTs = u.ultimoTs;
      }
      if (s.etapa) { l.etapa = s.etapa; l.etapaRot = s.etapaRot; l.etapaDe = s.etapaDe; l.meta = null; }
      if (s.id === "acabamento" && clHalls && diaHall && clHalls.porDia[diaHall]) {
        l.hallsEtapa = clHalls.porDia[diaHall].etapa || 0;
        l.hallsDireto = clHalls.porDia[diaHall].direto || 0;
      } else if (s.id === "acabamento") { l.hallsEtapa = l.halls; l.hallsDireto = 0; }
      l.pct = percentual(l.realizado, l.meta);
      l.seg = segmentos(l.pct);
      /* correções de quantidade do dia, separadas dos lançamentos (não entram no número grande; aparecem como "Correções") */
      var etCorr = { fechamento: "fechado", acabamento: "acabado", qualidade: "revisado" }[s.id];
      if (etCorr && corrDia) l.corr = corrDia[etCorr];
      return l;
    });
  }
  /* "1 h 05 min", "12 min", "45 s" */
  function fmtDur(ms) {
    if (ms == null || !(ms >= 0)) return "—";
    var s = Math.round(ms / 1000);
    if (s < 60) return s + " s";
    var m = Math.round(s / 60);
    if (m < 60) return m + " min";
    return Math.floor(m / 60) + " h " + dois(m % 60) + " min";
  }
  /* Progresso da planilha em andamento: página atual (feitas + 1, limitada a N). */
  function progressoPlanilha(pl) {
    if (!pl) return null;
    var n = Math.max(1, Math.round(+pl.paginas || 1)), f = Math.max(0, Math.min(n, Math.round(+pl.feitas || 0)));
    return { atual: Math.min(n, f + 1), total: n, feitas: f, ultimaPagina: f >= n - 1, pct: Math.round(f / n * 100) };
  }
  /* Separa "01, 02 e 05" → ["01","02","05"] (finais da planilha). */
  function separarFinais(txt) {
    return String(txt || "").split(/[,;\/\s]+|\be\b/i).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 30);
  }

  /* ---------- evolução do corte por equipe (gráfico acumulado, planilha aberta pelos EVENTOS) ---------- */
  var CORES_EQUIPE = { "Robson": "#111111", "João Paulo": "#E87731", "Paulo Henrique": "#111111", "João Roberto": "#8A8A8A" };
  var CORES_FILA = ["#E87731", "#111111", "#8A8A8A", "#B34700", "#F5B27F", "#5C5C5C"];
  function corEquipe(nome, i) { return CORES_EQUIPE[nome] || CORES_FILA[(i || 0) % CORES_FILA.length]; }
  function partesSP(ts) {
    try {
      var fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
      var p = {};
      fmt.formatToParts(new Date(ts)).forEach(function (x) { p[x.type] = x.value; });
      if (p.year) return { dia: p.year + "-" + p.month + "-" + p.day, h: +p.hour, m: +p.minute, s: +p.second };
    } catch (e) {}
    var u = new Date(ts - 3 * 3600000);
    return { dia: u.getUTCFullYear() + "-" + dois(u.getUTCMonth() + 1) + "-" + dois(u.getUTCDate()), h: u.getUTCHours(), m: u.getUTCMinutes(), s: u.getUTCSeconds() };
  }
  function horaSP(ts) { var p = partesSP(ts); return dois(p.h) + ":" + dois(p.m); }
  function horaDoDiaSP(ts) { return partesSP(ts).h; }
  /* Início da hora h (0-23) no dia AAAA-MM-DD em São Paulo. Sem horário de verão. */
  function tsHoraSP(dia, h) {
    var p = String(dia || "").split("-");
    if (p.length !== 3) return 0;
    return Date.UTC(+p[0], +p[1] - 1, +p[2], (+h || 0) + 3, 0, 0);
  }
  /* Horas do eixo (6h–18h, alargado se houver lançamento fora). */
  function horasEixo(pontos, dia, agora) {
    var ini = 6, fim = 18;
    function considera(ts) {
      if (!(ts > 0)) return;
      var p = partesSP(ts);
      if (dia && p.dia !== dia) return;
      if (p.h < ini) ini = p.h;
      if (p.h > fim) fim = Math.min(22, p.h);
    }
    (pontos || []).forEach(function (x) { considera(x.ts); });
    considera(agora);
    var h = [];
    for (var i = ini; i <= fim; i++) h.push(i);
    return h;
  }
  /* Valor acumulado da equipe no fim de cada hora (ou agora, se for a hora corrente). */
  function serieHoras(pontos, horas, dia, agora) {
    return (horas || []).map(function (h) {
      var corte = tsHoraSP(dia, h + 1) - 1;
      if (agora > 0 && agora < corte && horaDoDiaSP(agora) === h && partesSP(agora).dia === dia) corte = agora;
      var n = 0;
      (pontos || []).forEach(function (p) { if (p.ts <= corte) n = p.n; });
      return n;
    });
  }
  /* Evolução de cada equipe/operador num setor de corte.
     cadastro: [{uid, nome}] — quem está no setor mesmo sem lançamento (aparece com 0).
     Se a mesma pessoa lançou em mais de um setor (histórico), só entram os eventos daquele setor. */
  function equipesCorte(evs, setor, cadastro, agora) {
    var r = resumoCorte(evs, setor);
    var arr = comInicio(lista(evs).filter(function (e) { return !setor || e.setor === setor; }));
    var map = {}, ordem = [];
    function garanta(uid, nome) {
      var id = uid || nome || "?";
      if (!map[id]) {
        map[id] = { uid: uid || "", nome: nome || "?", paginas: 0, planilhasFim: 0, tPagina: null, ultimoTs: 0, pontos: [], planilhaAtual: null, planilhas: [], serieHoras: [] };
        ordem.push(id);
      }
      if (nome && map[id].nome === "?") map[id].nome = nome;
      return map[id];
    }
    (cadastro || []).forEach(function (p) { if (p && p.uid) garanta(p.uid, p.nome); });
    Object.keys(r.pessoas).forEach(function (uid) {
      var p = r.pessoas[uid], e = garanta(uid, p.nome);
      e.paginas = p.itens; e.planilhasFim = p.planilhasFim; e.tPagina = p.tItem; e.ultimoTs = p.ultimoTs;
    });
    Object.keys(r.planilhas).forEach(function (id) {
      var pl = r.planilhas[id], e = garanta(pl.uid, pl.nome);
      e.planilhas.push(pl);
      if (!pl.fim && (!e.planilhaAtual || pl.inicio >= e.planilhaAtual.inicio)) e.planilhaAtual = pl;
    });
    var acc = {};
    arr.forEach(function (e) {
      if (e.tipo !== "pagina" && e.tipo !== "fim") return;
      var p = garanta(e.uid, e.nome);
      acc[e.uid] = (acc[e.uid] || 0) + 1;
      p.pontos.push({ ts: e.ts, n: acc[e.uid], tipo: e.tipo, obra: e.obra, finais: e.finais, pagina: e.pagina, paginas: e.paginas, planilhaId: e.planilhaId });
    });
    var prefer = (cadastro || []).map(function (p) { return p.uid; });
    ordem.sort(function (a, b) {
      var ia = prefer.indexOf(a), ib = prefer.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1; if (ib >= 0) return 1;
      return String(map[a].nome).localeCompare(String(map[b].nome), "pt");
    });
    var equipes = ordem.map(function (id, i) {
      var e = map[id];
      e.cor = corEquipe(e.nome, i);
      e.progresso = progressoPlanilha(e.planilhaAtual);
      return e;
    });
    var pontosTodos = [];
    equipes.forEach(function (e) { e.pontos.forEach(function (p) { pontosTodos.push(p); }); });
    var dia = diaSP((agora > 0 ? agora : (r.ultimoTs || Date.now())));
    if (pontosTodos[0]) dia = diaSP(pontosTodos[0].ts);
    var horas = horasEixo(pontosTodos, dia, agora);
    equipes.forEach(function (e) { e.serieHoras = serieHoras(e.pontos, horas, dia, agora); });
    return { setor: setor, dia: dia, paginas: r.paginas, planilhasFim: r.planilhasFim, tPagina: r.tPagina, tPlanilha: r.tPlanilha, ultimoTs: r.ultimoTs, horas: horas, equipes: equipes };
  }

  /* Reparte n segmentos entre as pessoas na proporção do que cada uma fez (maior resto).
     Devolve um vetor de índices de pessoa, um por segmento aceso (comprimento ≤ n). Sem produção → []. */
  function segmentosPartilha(valores, n) {
    n = n || SEGMENTOS;
    var tot = 0; (valores || []).forEach(function (v) { tot += Math.max(0, +v || 0); });
    if (!(tot > 0)) return [];
    var q = (valores || []).map(function (v, i) { var x = Math.max(0, +v || 0) / tot * n; return { i: i, f: Math.floor(x), r: x - Math.floor(x), v: +v || 0 }; });
    var usados = 0; q.forEach(function (a) { usados += a.f; });
    q.filter(function (a) { return a.v > 0; }).sort(function (a, b) { return b.r - a.r || b.v - a.v || a.i - b.i; })
      .slice(0, n - usados).forEach(function (a) { a.f++; });
    var out = [];
    q.forEach(function (a) { for (var k = 0; k < a.f; k++) out.push(a.i); });
    return out;
  }
  /* Evolução por pessoa nos setores de laje/hall (integração, acabamento, fechamento) e de inspeções (qualidade).
     tipo "lider": eventos de /producaoLideres (campo equipe, sem setor). A contagem do gráfico é a unidade principal
     (laje/apto); na qualidade, toda avaliação. Halls aparecem à parte. */
  function equipesUnidades(evs, setor, tipo, cadastro, agora) {
    var ehQ = tipo === "qualidade", ehL = tipo === "lider";
    var arr = comInicio(lista(evs).filter(function (e) { return (ehL || !setor || e.setor === setor) && Number(e.qtd) > 0; }));
    var map = {}, ordem = [], tot = 0, halls = 0, ultimoTs = 0, dP = [];
    function garanta(uid, nome) {
      var id = uid || nome || "?";
      if (!map[id]) { map[id] = { uid: uid || "", nome: nome || "?", paginas: 0, itens: 0, halls: 0, tPagina: null, ultimoTs: 0, obra: "", pontos: [], serieHoras: [], _d: [] }; ordem.push(id); }
      if (nome && map[id].nome === "?") map[id].nome = nome;
      return map[id];
    }
    (cadastro || []).forEach(function (p) { if (p && p.uid) { var e = garanta(p.uid, p.nome); if (p.atual && p.atual.obra) e.obraCadastro = p.atual.obra; } });
    arr.forEach(function (e) {
      var q = Number(e.qtd) || 1, hall = e.unidade === "hall";
      var p = garanta(e.uid || e.equipe, e.nome || e.equipe);
      var conta = ehQ || !hall;
      if (hall) { p.halls += q; halls += q; }
      if (conta) { p.paginas += q; p.itens += q; tot += q; }
      var d = dur(e.ts, +e.inicio);
      if (d != null) { p._d.push(d); dP.push(d); }
      if (e.ts >= p.ultimoTs) { p.ultimoTs = e.ts; p.obra = e.obra || p.obra; }
      if (e.ts > ultimoTs) ultimoTs = e.ts;
      if (conta) p.pontos.push({ ts: e.ts, n: p.paginas, halls: p.halls, tipo: e.tipo, obra: e.obra, unidade: e.unidade || "" });
    });
    var prefer = (cadastro || []).map(function (p) { return p.uid; });
    ordem.sort(function (a, b) {
      var ia = prefer.indexOf(a), ib = prefer.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1; if (ib >= 0) return 1;
      return String(map[a].nome).localeCompare(String(map[b].nome), "pt");
    });
    var equipes = ordem.map(function (id, i) { var e = map[id]; e.tPagina = media(e._d); delete e._d; e.cor = corEquipe(e.nome, i); e.share = tot > 0 ? Math.round(e.paginas / tot * 100) : 0; return e; });
    var pontosTodos = []; equipes.forEach(function (e) { e.pontos.forEach(function (p) { pontosTodos.push(p); }); });
    var dia = diaSP(agora > 0 ? agora : (ultimoTs || Date.now()));
    if (pontosTodos[0]) dia = diaSP(pontosTodos[0].ts);
    var horas = horasEixo(pontosTodos, dia, agora);
    equipes.forEach(function (e) { e.serieHoras = serieHoras(e.pontos, horas, dia, agora); });
    return { setor: setor, dia: dia, total: tot, paginas: tot, halls: halls, tPagina: media(dP), ultimoTs: ultimoTs, horas: horas, equipes: equipes };
  }

  /* ---------- turnos (início e fim do expediente) ----------
     Nó: /producaoSetores/turnos/{AAAA-MM-DD}/{pushId}
       { uid, nome, setor, tipo: "inicio"|"fim", ts, inicio?  }  (inicio = ts do começo, só no "fim")
     O dia é o calendário de São Paulo: um turno não atravessa a meia-noite sozinho.
     Se a pessoa inicia de novo sem encerrar, o turno anterior fecha na hora do novo início. */
  function resumoTurno(evs, uid, agora) {
    var arr = lista(evs).filter(function (e) {
      return (!uid || e.uid === uid) && (e.tipo === "inicio" || e.tipo === "fim") && +e.ts > 0;
    });
    var trechos = [], aberto = null;
    arr.forEach(function (e) {
      if (e.tipo === "inicio") {
        if (aberto) trechos.push({ inicio: aberto.ts, fim: e.ts, aberto: false, setor: aberto.setor, nome: aberto.nome, uid: aberto.uid });
        aberto = e;
      } else {
        var ini = +e.inicio > 0 ? +e.inicio : (aberto ? aberto.ts : 0);
        if (ini > 0 && e.ts >= ini) trechos.push({ inicio: ini, fim: e.ts, aberto: false, setor: e.setor || (aberto && aberto.setor) || "", nome: e.nome || (aberto && aberto.nome) || "", uid: e.uid });
        aberto = null;
      }
    });
    var fimAgora = agora > 0 ? agora : Date.now();
    if (aberto) trechos.push({ inicio: aberto.ts, fim: fimAgora, aberto: true, setor: aberto.setor, nome: aberto.nome, uid: aberto.uid });
    var ms = 0, ultimoFim = 0;
    trechos.forEach(function (t) { ms += Math.max(0, t.fim - t.inicio); if (!t.aberto && t.fim > ultimoFim) ultimoFim = t.fim; });
    var ult = trechos[trechos.length - 1] || null;
    var estado = !ult ? "nao-iniciou" : (ult.aberto ? "em-turno" : "encerrado");
    return {
      uid: uid || (ult && ult.uid) || "",
      nome: (ult && ult.nome) || (arr[0] && arr[0].nome) || "",
      estado: estado,
      desde: estado === "em-turno" ? ult.inicio : 0,
      encerradoEm: estado === "encerrado" ? ultimoFim : 0,
      ms: ms,
      trechos: trechos,
      abriuEm: trechos[0] ? trechos[0].inicio : 0
    };
  }
  function resumoTurnos(evs, agora) {
    var uids = {}, out = {};
    lista(evs).forEach(function (e) { if (e.uid) uids[e.uid] = 1; });
    Object.keys(uids).forEach(function (u) { out[u] = resumoTurno(evs, u, agora); });
    return out;
  }
  /* Produtividade por hora de turno. Só faz sentido com pelo menos 10 min de turno e alguma produção. */
  function prodPorHora(n, ms) {
    if (!(ms >= 10 * 60000) || !(n > 0)) return null;
    return Math.round(n / (ms / 3600000) * 10) / 10;
  }
  function fmtHoras(ms) {
    if (!(ms > 0)) return "—";
    if (ms < 60000) return "menos de 1 min";
    return fmtDur(ms);
  }
  function textoTurno(r) {
    if (!r || r.estado === "nao-iniciou") return "não iniciou";
    if (r.estado === "em-turno") return "em turno desde " + horaSP(r.desde);
    return "turno encerrado às " + horaSP(r.encerradoEm);
  }
  function horasTurnoPessoas(turnos, uids, agora) {
    var ms = 0, n = 0;
    (uids || []).forEach(function (uid) {
      if (!uid) return;
      var r = resumoTurno(turnos, uid, agora);
      if (r.ms > 0) { ms += r.ms; n++; }
    });
    return { ms: ms, n: n };
  }
  /* Clientes e finais do corte, na ordem em que apareceram. */
  function clientesFinais(planilhas) {
    var map = {}, ordem = [];
    Object.keys(planilhas || {}).forEach(function (k) {
      var pl = planilhas[k]; if (!pl) return;
      var obra = String(pl.obra || "").trim() || "sem cliente";
      if (!map[obra]) { map[obra] = []; ordem.push(obra); }
      var fin = String(pl.finais || "").trim();
      if (fin && map[obra].indexOf(fin) < 0) map[obra].push(fin);
    });
    return ordem.map(function (o) { return { obra: o, finais: map[o] }; });
  }
  function obrasDoDia(evs, setor) {
    var vistos = {}, out = [];
    lista(evs).forEach(function (e) {
      if (setor && e.setor && e.setor !== setor) return;
      var o = String(e.obra || "").trim();
      if (o && !vistos[o]) { vistos[o] = 1; out.push(o); }
    });
    return out;
  }
  /* Obras do dia com os finais lançados (acabamento). Se não houver finais, só o nome da obra. */
  function obrasFinaisDoDia(evs, setor) {
    var map = {}, ordem = [];
    lista(evs).forEach(function (e) {
      if (setor && e.setor && e.setor !== setor) return;
      var o = String(e.obra || "").trim();
      if (!o) return;
      if (!map[o]) { map[o] = []; ordem.push(o); }
      var fin = String(e.finais || "").trim();
      if (fin && map[o].indexOf(fin) < 0) map[o].push(fin);
    });
    return ordem.map(function (o) { return { obra: o, finais: map[o] }; });
  }
  /* Resumo curto do dia para o cartão do setor no painel (testável, sem tela). */
  function resumoCartao(opts) {
    opts = opts || {};
    var setor = opts.setor, tipo = (opts.tipo || (setorDef(setor) || {}).tipo), agora = opts.agora || 0;
    var evs = opts.evs || {}, turnos = opts.turnos || {}, uids = opts.uids || [];
    var def = setorDef(setor) || { un: "", unPl: "", tipo: tipo };
    var arr = lista(evs);
    if (tipo !== "lider" && setor) arr = arr.filter(function (e) { return e.setor === setor; });
    var lanc = arr.filter(function (e) { return ehItem(e) || e.tipo === "inicio"; });
    var primeiro = lanc[0] ? lanc[0].ts : 0, ultimo = lanc.length ? lanc[lanc.length - 1].ts : 0;
    var horas = horasTurnoPessoas(turnos, uids, agora);
    var r = { setor: setor, tipo: tipo, primeiro: primeiro, ultimo: ultimo, horasMs: horas.ms, horasN: horas.n, itens: [] };
    if (tipo === "corte") {
      var c = resumoCorte(evs, setor);
      r.paginas = c.paginas; r.planilhasFim = c.planilhasFim; r.tMedio = c.tPagina; r.tRot = "por página";
      r.clientes = clientesFinais(c.planilhas);
    } else if (tipo === "qualidade") {
      var q = resumoQualidade(evs);
      var u = resumoUnidades(evs, setor);
      r.inspecoes = q.inspecoes; r.lajes = q.lajes; r.halls = q.halls;
      r.pesoTotal = q.pesoTotal; r.pesoMedio = q.pesoMedio; r.comPeso = q.comPeso;
      r.retrabalhoPct = q.retrabalhoPct; r.comRetrabalho = q.comRetrabalho;
      r.erros = q.erros; r.tMedio = u.tItem; r.tRot = "por inspeção";
      r.obras = obrasDoDia(arr, setor);
    } else {
      var principal = tipo === "lider" ? "apartamento" : "laje";
      var u2 = resumoUnidades(evs, tipo === "lider" ? null : setor, principal);
      r.principal = u2.principal; r.halls = u2.halls; r.tMedio = u2.tPrincipal; r.tHall = u2.tHall;
      r.tRot = tipo === "lider" ? "por apto" : (setor === "acabamento" ? "por imóvel" : "por laje");
      r.obras = obrasDoDia(arr, tipo === "lider" ? null : setor);
      r.obrasFinais = obrasFinaisDoDia(arr, tipo === "lider" ? null : setor);
    }
    r.texto = textoResumoCartao(r, def);
    return r;
  }
  function textoResumoCartao(r, def) {
    def = def || setorDef(r.setor) || { un: "", unPl: "" };
    var tem = (r.paginas > 0) || (r.principal > 0) || (r.inspecoes > 0);
    if (!tem) {
      var vazio = "sem lançamentos ainda";
      if (r.horasMs > 0) vazio += " · turno" + (r.horasN > 1 ? "s " : " ") + fmtHoras(r.horasMs);
      return vazio;
    }
    var p = [];
    if (r.tipo === "corte") {
      p.push((r.planilhasFim || 0) + ((r.planilhasFim === 1) ? " planilha" : " planilhas"));
      p.push((r.paginas || 0) + ((r.paginas === 1) ? " pág" : " págs"));
      (r.clientes || []).forEach(function (c) {
        p.push(c.obra + (c.finais.length ? " finais " + c.finais.join(", ") : ""));
      });
      if (r.tMedio != null) p.push(fmtDur(r.tMedio) + " por página");
      else if (!(r.paginas > 0)) { /* sem produção ainda */ }
    } else if (r.tipo === "qualidade") {
      p.push((r.inspecoes || 0) + ((r.inspecoes === 1) ? " avaliação" : " avaliações"));
      if (r.lajes || r.halls) p.push((r.lajes || 0) + " imóveis · " + (r.halls || 0) + " halls");
      if (r.comPeso) p.push(String(r.pesoTotal).replace(".", ",") + " kg (médio " + String(r.pesoMedio).replace(".", ",") + " kg)");
      else p.push("peso —");
      p.push(r.retrabalhoPct == null ? "retrabalho —" : ("retrabalho " + String(r.retrabalhoPct).replace(".", ",") + "%"));
      p.push((r.erros || 0) + ((r.erros === 1) ? " erro" : " erros"));
      if (r.obras && r.obras.length) p.push(r.obras.join(", "));
      if (r.tMedio != null) p.push(fmtDur(r.tMedio) + " por inspeção");
    } else {
      var un = def.un || (r.tipo === "lider" ? "apto" : "laje");
      var unPl = def.unPl || (r.tipo === "lider" ? "aptos" : "lajes");
      p.push((r.principal || 0) + " " + ((r.principal === 1) ? un : unPl));
      p.push((r.halls || 0) + ((r.halls === 1) ? " hall" : " halls"));
      if (r.obrasFinais && r.obrasFinais.some(function (o) { return o.finais && o.finais.length; })) {
        r.obrasFinais.forEach(function (o) { p.push(o.obra + (o.finais.length ? " finais " + o.finais.join("; ") : "")); });
      } else if (r.obras && r.obras.length) p.push(r.obras.join(", "));
      if (r.tMedio != null) p.push(fmtDur(r.tMedio) + " " + (r.tRot || "por item"));
    }
    if (r.horasMs > 0) p.push("turno" + (r.horasN > 1 ? "s " : " ") + fmtHoras(r.horasMs));
    if (r.primeiro && r.ultimo) p.push(horaSP(r.primeiro) + "–" + horaSP(r.ultimo));
    else if (r.ultimo) p.push("últ. " + horaSP(r.ultimo));
    return p.join(" · ");
  }



  /* Rondas da qualidade nos outros setores (nó /producaoSetores/rondas). Qualidade não é alvo. */
  var SETORES_RONDA = ["corte-fio", "corte-mangueira", "integracao", "fechamento", "acabamento"];
  function resumoRondas(rondas) {
    var arr = lista(rondas);
    var r = { n: 0, erros: 0, oks: 0, porSetor: {}, maisErros: null };
    SETORES_RONDA.forEach(function (id) { r.porSetor[id] = { n: 0, erros: 0, oks: 0, porTipo: {} }; });
    arr.forEach(function (e) {
      var sid = e.setorAlvo;
      if (!r.porSetor[sid]) return;
      r.n++;
      var n = Math.max(0, Math.round(Number(e.erros) || 0));
      if (!n) Object.keys(e.tiposErro || {}).forEach(function (k) { n += Math.max(0, Math.round(Number(e.tiposErro[k]) || 0)); });
      r.erros += n;
      if (!n) r.oks++;
      var s = r.porSetor[sid];
      s.n++; s.erros += n; if (!n) s.oks++;
      Object.keys(e.tiposErro || {}).forEach(function (k) {
        var v = Math.max(0, Math.round(Number(e.tiposErro[k]) || 0));
        if (v) s.porTipo[k] = (s.porTipo[k] || 0) + v;
      });
    });
    var max = 0, mid = null;
    SETORES_RONDA.forEach(function (id) {
      if (r.porSetor[id].erros > max) { max = r.porSetor[id].erros; mid = id; }
    });
    if (max > 0) {
      var def = setorDef(mid);
      r.maisErros = { setor: mid, nome: def ? def.nome : mid, erros: max };
    }
    return r;
  }
  function textoRondaSetor(s, nomes) {
    if (!s || !s.n) return "";
    var p = [s.n + (s.n === 1 ? " ronda" : " rondas")];
    if (!s.erros) p.push("sem erros");
    else {
      p.push(s.erros + (s.erros === 1 ? " erro" : " erros"));
      Object.keys(s.porTipo).sort(function (a, b) { return s.porTipo[b] - s.porTipo[a]; }).forEach(function (k) {
        var rot = (nomes && nomes[k]) || ERROS_PADRAO[k] || k;
        p.push(rot + " " + s.porTipo[k]);
      });
    }
    return p.join(" · ");
  }


  /* Resumo do dia por pessoa/líder, para a caixa do setor no painel. */
  function resumoPessoasCartao(opts) {
    opts = opts || {};
    var setor = opts.setor, tipo = opts.tipo || (setorDef(setor) || {}).tipo;
    var evs = opts.evs || {}, turnos = opts.turnos || {}, rondas = opts.rondas || {};
    var listaP = opts.pessoas || [], agora = opts.agora || 0;
    var def = setorDef(setor) || { id: setor, un: "", unPl: "", tipo: tipo };
    var arr = lista(evs);
    if (tipo !== "lider" && setor) arr = arr.filter(function (e) { return e.setor === setor; });
    arr = comInicio(arr);
    var por = {}, ordem = [];
    function slot(uid, nome) {
      var k = uid || ("n:" + String(nome || ""));
      if (!por[k]) {
        por[k] = { uid: uid || "", nome: nome || "?", paginas: 0, planilhasFim: 0, principal: 0, halls: 0, inspecoes: 0, erros: 0, primeiro: 0, ultimo: 0, tMedio: null, _d: [], horasMs: 0, rondasN: 0, rondasErros: 0 };
        ordem.push(k);
      }
      if (nome && (por[k].nome === "?" || !por[k].nome)) por[k].nome = nome;
      return por[k];
    }
    listaP.forEach(function (p) { if (p && (p.uid || p.nome)) slot(p.uid, p.nome); });
    arr.forEach(function (e) {
      if (!(+e.ts > 0)) return;
      var p = slot(e.uid, e.nome || e.equipe);
      if (ehItem(e) || e.tipo === "inicio") {
        if (!p.primeiro || e.ts < p.primeiro) p.primeiro = e.ts;
        if (e.ts > p.ultimo) p.ultimo = e.ts;
      }
      if (tipo === "corte") {
        if (e.tipo === "pagina" || e.tipo === "fim") {
          p.paginas++;
          var d = dur(e.ts, e.inicio); if (d != null) p._d.push(d);
        }
        if (e.tipo === "fim") p.planilhasFim++;
      } else if (tipo === "qualidade") {
        if (e.tipo === "inspecao" && Number(e.qtd) > 0) {
          p.inspecoes++;
          p.erros += Math.max(0, Math.round(Number(e.erros) || 0));
          var d2 = dur(e.ts, e.inicio); if (d2 != null) p._d.push(d2);
        }
      } else if (ehItem(e) && Number(e.qtd) > 0) {
        if (e.unidade === "hall") p.halls += Math.round(Number(e.qtd) || 0);
        else p.principal += Math.round(Number(e.qtd) || 0);
        var d3 = dur(e.ts, e.inicio); if (d3 != null) p._d.push(d3);
      }
    });
    lista(rondas).forEach(function (r) {
      var n = Math.max(0, Math.round(Number(r.erros) || 0));
      if (!n) Object.keys(r.tiposErro || {}).forEach(function (k) { n += Math.max(0, Math.round(Number(r.tiposErro[k]) || 0)); });
      if (tipo === "qualidade" && r.uid && SETORES_RONDA.indexOf(r.setorAlvo) >= 0) {
        var p = por[r.uid] || slot(r.uid, r.nome);
        p.rondasN++; p.rondasErros += n;
      } else if (tipo !== "qualidade" && r.setorAlvo === setor && r.pessoaUid && por[r.pessoaUid]) {
        por[r.pessoaUid].rondasN++; por[r.pessoaUid].rondasErros += n;
      }
    });
    var out = [];
    (ordem.length ? ordem : Object.keys(por)).forEach(function (k) {
      var p = por[k];
      p.tMedio = media(p._d); delete p._d;
      var tu = resumoTurno(turnos, p.uid, agora);
      p.horasMs = tu.ms || 0;
      p.texto = textoResumoPessoa(p, def);
      out.push(p);
    });
    return out;
  }
  function textoResumoPessoa(p, def) {
    def = def || { un: "laje", unPl: "lajes", tipo: "" };
    var bits = [];
    if (def.tipo === "corte") {
      if (p.paginas || p.planilhasFim) {
        bits.push((p.planilhasFim || 0) + ((p.planilhasFim === 1) ? " planilha" : " planilhas"));
        bits.push((p.paginas || 0) + ((p.paginas === 1) ? " pág" : " págs"));
      }
    } else if (def.tipo === "qualidade") {
      if (p.inspecoes) {
        bits.push(p.inspecoes + ((p.inspecoes === 1) ? " avaliação" : " avaliações"));
        bits.push((p.erros || 0) + ((p.erros === 1) ? " erro" : " erros"));
      }
      if (p.rondasN) bits.push(p.rondasN + ((p.rondasN === 1) ? " ronda" : " rondas") + (p.rondasErros ? " · " + p.rondasErros + (p.rondasErros === 1 ? " erro" : " erros") : " · sem erros"));
    } else {
      if (p.principal || p.halls) {
        var un = def.un || (def.tipo === "lider" ? "apto" : "laje");
        var unPl = def.unPl || (def.tipo === "lider" ? "aptos" : "lajes");
        bits.push((p.principal || 0) + " " + ((p.principal === 1) ? un : unPl));
        bits.push((p.halls || 0) + ((p.halls === 1) ? " hall" : " halls"));
      }
    }
    if (def.tipo !== "qualidade" && p.rondasN) {
      bits.push(p.rondasN + ((p.rondasN === 1) ? " ronda" : " rondas") + (p.rondasErros ? " · " + p.rondasErros + (p.rondasErros === 1 ? " erro" : " erros") : ""));
    }
    if (p.tMedio != null) {
      var rot = def.tipo === "corte" ? "por página" : (def.tipo === "qualidade" ? "por inspeção" : (def.tipo === "lider" ? "por apto" : (def.etapa ? "por " + def.un : "por laje")));
      bits.push(fmtDur(p.tMedio) + " " + rot);
    }
    if (p.horasMs > 0) bits.push("turno " + fmtHoras(p.horasMs));
    if (p.primeiro && p.ultimo) bits.push(horaSP(p.primeiro) + "–" + horaSP(p.ultimo));
    else if (p.ultimo) bits.push("últ. " + horaSP(p.ultimo));
    var corpo = bits.length ? bits.join(" · ") : "sem lançamentos ainda";
    return (p.nome || "?") + ": " + corpo;
  }


  /* Produção do dia agrupada por obra (nome como lançado/cadastrado; não inventa obra).
     cadObras: mapa { obraId: { nome, qtd } } com o total cadastrado, se houver.
     atuais: [{ uid, nome, atual: { obra, obraId } }] — obra marcada no cadastro entra mesmo sem lançamento no dia. */
  function chaveObraEvento(e) {
    var id = String((e && e.obraId) || "").trim();
    var nome = String((e && e.obra) || "").trim();
    if (id) return "id:" + id;
    if (nome) return "n:" + nome.toLowerCase();
    return "";
  }
  function cadastroObra(cadObras, obraId, nome) {
    var map = cadObras || {}, c = null;
    if (obraId && map[obraId]) c = map[obraId];
    if (!c && nome) {
      var alvo = String(nome).trim().toLowerCase();
      Object.keys(map).forEach(function (id) {
        if (c) return;
        var n = String((map[id] && map[id].nome) || "").trim().toLowerCase();
        if (n && n === alvo) c = map[id];
      });
    }
    if (!c) return { nome: nome || "", qtd: null, obraId: obraId || "" };
    var q = c.qtd != null ? Number(c.qtd) : (c.total != null ? Number(c.total) : null);
    if (!(q > 0)) q = null;
    return { nome: c.nome || nome || "", qtd: q, obraId: obraId || c.obraId || "" };
  }
  function slotObra(obras, ordem, chave, nome, obraId, cadObras) {
    if (!chave) return null;
    if (!obras[chave]) {
      var cad = cadastroObra(cadObras, obraId, nome);
      obras[chave] = { chave: chave, obra: cad.nome || nome || "sem obra", obraId: obraId || cad.obraId || "", qtd: cad.qtd, principal: 0, halls: 0, finais: [], pessoas: {}, _ordemP: [], primeiro: 0, ultimo: 0 };
      ordem.push(chave);
    } else if (nome && (!obras[chave].obra || obras[chave].obra === "sem obra")) obras[chave].obra = nome;
    if (obraId && !obras[chave].obraId) obras[chave].obraId = obraId;
    if (obras[chave].qtd == null) {
      var cad2 = cadastroObra(cadObras, obraId || obras[chave].obraId, nome || obras[chave].obra);
      if (cad2.qtd != null) obras[chave].qtd = cad2.qtd;
      if (cad2.nome) obras[chave].obra = cad2.nome;
    }
    return obras[chave];
  }
  function pessoaNaObra(o, uid, nome) {
    var k = uid || ("n:" + String(nome || ""));
    if (!o.pessoas[k]) {
      o.pessoas[k] = { uid: uid || "", nome: nome || "?", principal: 0, halls: 0, paginas: 0, inspecoes: 0, finais: [], tMedio: null, _d: [], primeiro: 0, ultimo: 0 };
      o._ordemP.push(k);
    }
    if (nome && (o.pessoas[k].nome === "?" || !o.pessoas[k].nome)) o.pessoas[k].nome = nome;
    return o.pessoas[k];
  }
  function resumoPorObra(opts) {
    opts = opts || {};
    var setor = opts.setor, tipo = opts.tipo || (setorDef(setor) || {}).tipo;
    var evs = opts.evs || {}, turnos = opts.turnos || {}, cadObras = opts.cadObras || {};
    var listaP = opts.pessoas || [], atuais = opts.atuais || listaP, agora = opts.agora || 0;
    var def = setorDef(setor) || { id: setor, un: "laje", unPl: "lajes", tipo: tipo };
    var arr = lista(evs);
    if (tipo !== "lider" && setor) arr = arr.filter(function (e) { return e.setor === setor; });
    arr = comInicio(arr);
    var obras = {}, ordem = [];
    var porPessoa = {}, ordemP = [];
    function slotP(uid, nome) {
      var k = uid || ("n:" + String(nome || ""));
      if (!porPessoa[k]) {
        porPessoa[k] = { uid: uid || "", nome: nome || "?", principal: 0, halls: 0, paginas: 0, inspecoes: 0, tMedio: null, horasMs: 0, obraAtual: "", obraAtualId: "", obras: [], primeiro: 0, ultimo: 0 };
        ordemP.push(k);
      }
      if (nome && (porPessoa[k].nome === "?" || !porPessoa[k].nome)) porPessoa[k].nome = nome;
      return porPessoa[k];
    }
    listaP.forEach(function (p) { if (p && (p.uid || p.nome)) slotP(p.uid, p.nome); });
    var prevItem = {};
    arr.forEach(function (e) {
      if (!ehItem(e)) return;
      var chave = chaveObraEvento(e);
      if (!chave) return;
      var o = slotObra(obras, ordem, chave, e.obra, e.obraId, cadObras);
      var pe = pessoaNaObra(o, e.uid, e.nome || e.equipe);
      var pp = slotP(e.uid, e.nome || e.equipe);
      var qtd = Math.max(0, Math.round(Number(e.qtd) || 0));
      if (!qtd && tipo !== "corte") return;
      if (tipo === "corte") {
        o.principal++; pe.paginas++; pp.paginas++;
      } else if (tipo === "qualidade") {
        o.principal++; pe.inspecoes++; pp.inspecoes++;
      } else if (e.unidade === "hall") {
        o.halls += qtd; pe.halls += qtd; pp.halls += qtd;
      } else {
        o.principal += qtd; pe.principal += qtd; pp.principal += qtd;
      }
      var fin = String(e.finais || "").trim();
      if (fin && pe.finais.indexOf(fin) < 0) pe.finais.push(fin);
      if (fin && o.finais.indexOf(fin) < 0) o.finais.push(fin);
      if (!o.primeiro || e.ts < o.primeiro) o.primeiro = e.ts;
      if (e.ts > o.ultimo) o.ultimo = e.ts;
      if (!pe.primeiro || e.ts < pe.primeiro) pe.primeiro = e.ts;
      if (e.ts > pe.ultimo) pe.ultimo = e.ts;
      if (!pp.primeiro || e.ts < pp.primeiro) pp.primeiro = e.ts;
      if (e.ts > pp.ultimo) pp.ultimo = e.ts;
      var pk = e.uid || e.equipe || "?";
      var ant = prevItem[pk];
      if (ant && chaveObraEvento(ant) === chave) {
        var d = dur(e.ts, ant.ts); if (d == null && e.inicio) d = dur(e.ts, e.inicio);
        if (d != null) pe._d.push(d);
      }
      prevItem[pk] = e;
    });
    /* obra marcada no cadastro, sem lançamento no dia, entra com zero (nome do cadastro, sem inventar) */
    (atuais || []).forEach(function (p) {
      var a = (p && p.atual) || {};
      var nome = String(a.obra || "").trim();
      var id = String(a.obraId || "").trim();
      if (!nome && !id) return;
      var chave = id ? "id:" + id : "n:" + nome.toLowerCase();
      slotP(p.uid, p.nome);
      var o = slotObra(obras, ordem, chave, nome, id, cadObras);
      var peM = pessoaNaObra(o, p.uid, p.nome);
      if (!(peM.principal || peM.halls || peM.paginas || peM.inspecoes)) peM.marcado = true;
      if (!porPessoa[p.uid || ("n:" + p.nome)].obraAtual) {
        porPessoa[p.uid || ("n:" + p.nome)].obraAtual = o.obra;
        porPessoa[p.uid || ("n:" + p.nome)].obraAtualId = o.obraId;
      }
    });
    var totalPrinc = 0;
    ordem.forEach(function (k) { totalPrinc += obras[k].principal; });
    var listaObras = ordem.map(function (k) {
      var o = obras[k];
      o.pessoasLista = o._ordemP.map(function (pk) {
        var pe = o.pessoas[pk];
        pe.tMedio = media(pe._d); delete pe._d;
        return pe;
      });
      delete o.pessoas; delete o._ordemP;
      o.texto = textoGrupoObra(o, def, totalPrinc);
      return o;
    });
    listaObras.sort(function (a, b) { return (b.principal + b.halls) - (a.principal + a.halls) || String(a.obra).localeCompare(String(b.obra), "pt"); });
    var listaPessoas = ordemP.map(function (k) {
      var p = porPessoa[k];
      p.obras = listaObras.map(function (o) {
        var pe = null;
        o.pessoasLista.forEach(function (x) { if ((p.uid && x.uid === p.uid) || (!p.uid && x.nome === p.nome)) pe = x; });
        return pe ? { obra: o.obra, obraId: o.obraId, qtd: o.qtd, principal: pe.principal, halls: pe.halls, paginas: pe.paginas, inspecoes: pe.inspecoes, finais: pe.finais.slice(), tMedio: pe.tMedio, primeiro: pe.primeiro, ultimo: pe.ultimo } : null;
      }).filter(Boolean);
      if (!p.obraAtual && p.obras.length) {
        var ult = p.obras[0];
        p.obras.forEach(function (x) { if (x.ultimo > (ult.ultimo || 0)) ult = x; });
        p.obraAtual = ult.obra; p.obraAtualId = ult.obraId;
      }
      var tu = resumoTurno(turnos, p.uid, agora);
      p.horasMs = tu.ms || 0;
      p.turno = tu;
      p.texto = textoPessoaObras(p, def, totalPrinc);
      return p;
    });
    return { obras: listaObras, pessoas: listaPessoas, totalPrincipal: totalPrinc, def: def };
  }
  function rotUn(n, def, campo) {
    if (campo === "paginas") return n + (n === 1 ? " pág" : " págs");
    if (campo === "inspecoes") return n + (n === 1 ? " avaliação" : " avaliações");
    var un = def.un || (def.tipo === "lider" ? "apto" : "laje");
    var unPl = def.unPl || (def.tipo === "lider" ? "aptos" : "lajes");
    return n + " " + (n === 1 ? un : unPl);
  }
  function textoGrupoObra(o, def, totalPrinc) {
    var bits = [o.obra];
    var campo = def.tipo === "corte" ? "paginas" : (def.tipo === "qualidade" ? "inspecoes" : "principal");
    var n = o.principal;
    bits.push(rotUn(n, def, campo) + " hoje");
    if (o.halls) bits.push(o.halls + (o.halls === 1 ? " hall" : " halls"));
    if (o.qtd != null) bits.push(n + " de " + o.qtd + " no cadastro");
    if (o.finais && o.finais.length) bits.push("finais " + o.finais.join("; "));
    var pes = (o.pessoasLista || []).filter(function (p) { return p.principal || p.halls || p.paginas || p.inspecoes || p.marcado; }).map(function (p) {
      var x = [p.nome];
      if (def.tipo === "corte") x.push(rotUn(p.paginas, def, "paginas"));
      else if (def.tipo === "qualidade") x.push(rotUn(p.inspecoes, def, "inspecoes"));
      else if (p.principal || p.halls) {
        x.push(rotUn(p.principal, def, "principal"));
        if (p.halls) x.push(p.halls + (p.halls === 1 ? " hall" : " halls"));
      } else if (p.marcado) x.push("sem lançamento hoje");
      return x.join(" ");
    });
    if (pes.length) bits.push(pes.join(", "));
    return bits.join(" · ");
  }
  function textoPessoaObras(p, def, totalPrinc) {
    var bits = [p.nome + ":"];
    var corpo = [];
    if (def.tipo === "corte") {
      if (p.paginas) corpo.push(rotUn(p.paginas, def, "paginas"));
    } else if (def.tipo === "qualidade") {
      if (p.inspecoes) corpo.push(rotUn(p.inspecoes, def, "inspecoes"));
    } else if (p.principal || p.halls) {
      corpo.push(rotUn(p.principal, def, "principal"));
      if (p.halls) corpo.push(p.halls + (p.halls === 1 ? " hall" : " halls"));
    }
    if (p.obras && p.obras.length) {
      corpo.push(p.obras.map(function (o) {
        var n = def.tipo === "corte" ? o.paginas : (def.tipo === "qualidade" ? o.inspecoes : o.principal);
        var t = o.obra + " " + rotUn(n, def, def.tipo === "corte" ? "paginas" : (def.tipo === "qualidade" ? "inspecoes" : "principal"));
        if (o.halls) t += " · " + o.halls + (o.halls === 1 ? " hall" : " halls");
        if (o.finais && o.finais.length) t += " · finais " + o.finais.join("; ");
        return t;
      }).join("; "));
    } else if (p.obraAtual) {
      corpo.push("em " + p.obraAtual + " (sem lançamento hoje)");
    }
    if (p.tMedio != null) { /* reserved */ }
    var tObra = p.obras && p.obras.length === 1 ? p.obras[0].tMedio : null;
    if (tObra != null) {
      var rot = def.tipo === "corte" ? "por página" : (def.tipo === "qualidade" ? "por inspeção" : (def.tipo === "lider" ? "por apto" : (def.etapa ? "por " + def.un : "por laje")));
      corpo.push(fmtDur(tObra) + " " + rot);
    }
    if (totalPrinc > 0 && p.principal > 0 && def.tipo !== "corte" && def.tipo !== "qualidade") {
      corpo.push(Math.round(p.principal * 100 / totalPrinc) + "% do setor");
    }
    if (p.horasMs > 0) corpo.push("turno " + fmtHoras(p.horasMs));
    return bits[0] + " " + (corpo.length ? corpo.join(" · ") : "sem lançamentos ainda");
  }

  var api = { SETORES: SETORES, ehEtapa: ehEtapa, chaveObra: chaveObra, achatar: achatar, cadeiaPorObra: cadeiaPorObra, correcoesDoDia: correcoesDoDia, textoCorrecoes: textoCorrecoes, ajustesValidos: ajustesValidos, validarCorrecao: validarCorrecao, montarAjustes: montarAjustes, listaAjustes: listaAjustes, textoAjuste: textoAjuste, AJ_MAX: AJ_MAX, validarEtapa: validarEtapa, listaGuiada: listaGuiada, classificarHallsAcabamento: classificarHallsAcabamento, hallsDiretoNoDia: hallsDiretoNoDia, obraAtivaAgenda: obraAtivaAgenda, rotTipo: rotTipo, TIPOS_CADEIA: TIPOS_CADEIA, SETORES_RONDA: SETORES_RONDA, METAS_PADRAO: METAS_PADRAO, ERROS_PADRAO: ERROS_PADRAO, PAUSA_MAX: PAUSA_MAX, DUR_MIN: DUR_MIN, SEGMENTOS: SEGMENTOS,
    setorDef: setorDef, diaSP: diaSP, chaveErro: chaveErro, lista: lista, dur: dur, resumoCorte: resumoCorte, resumoUnidades: resumoUnidades,
    resumoQualidade: resumoQualidade, percentual: percentual, segmentos: segmentos, metaDe: metaDe, linhasPainel: linhasPainel,
    fmtDur: fmtDur, progressoPlanilha: progressoPlanilha, separarFinais: separarFinais,
    corEquipe: corEquipe, partesSP: partesSP, horaSP: horaSP, horaDoDiaSP: horaDoDiaSP, tsHoraSP: tsHoraSP, horasEixo: horasEixo, serieHoras: serieHoras, equipesCorte: equipesCorte, equipesUnidades: equipesUnidades, segmentosPartilha: segmentosPartilha, resumoTurno: resumoTurno, resumoTurnos: resumoTurnos, prodPorHora: prodPorHora, fmtHoras: fmtHoras, textoTurno: textoTurno, horasTurnoPessoas: horasTurnoPessoas, clientesFinais: clientesFinais, obrasDoDia: obrasDoDia, obrasFinaisDoDia: obrasFinaisDoDia, resumoCartao: resumoCartao, textoResumoCartao: textoResumoCartao, resumoRondas: resumoRondas, textoRondaSetor: textoRondaSetor, resumoPessoasCartao: resumoPessoasCartao, textoResumoPessoa: textoResumoPessoa, resumoPorObra: resumoPorObra, textoGrupoObra: textoGrupoObra, textoPessoaObras: textoPessoaObras };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.HGISetorCalc = api;
})(this);
