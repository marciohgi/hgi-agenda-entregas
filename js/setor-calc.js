/* Acompanhamento de todos os setores da fábrica (setor.html e painel-setores.html) · regras sem tela, testáveis em Node.
   Fluxo: corte de fio → corte de mangueira → integração → fechamento (líderes, /producaoLideres) → acabamento → qualidade.
   Nó do banco dos setores novos: /producaoSetores/eventos/{AAAA-MM-DD}/{pushId}
     corte:      { uid, nome, setor, obraId, obra, ts, tipo: "inicio"|"pagina"|"fim", planilhaId, finais, paginas, pagina, inicio, inicioPlanilha }
                 "pagina" e "fim" = 1 página concluída (inicio = fim da página anterior ou começo da planilha); "fim" também fecha a planilha.
     integração/acabamento: { ..., tipo: "unidade", unidade: "laje"|"hall", qtd: 1, inicio? }
     qualidade:  { ..., tipo: "inspecao", unidade: "laje"|"hall", qtd: 1, inicio?, peso?, retrabalho, erros, tiposErro: { chave: n }, obs? }
   Tempo de cada item = ts − inicio (ou, sem inicio, o intervalo desde o lançamento anterior da mesma pessoa no mesmo dia).
   Intervalos acima de PAUSA_MAX (2 h) não entram na média (almoço/pausa); o item conta na produção normalmente. */
(function (raiz) {
  var PAUSA_MAX = 2 * 3600000;
  var SEGMENTOS = 12;
  var SETORES = [
    { id: "corte-fio", nome: "Corte de fio", tipo: "corte", un: "pág", unPl: "págs", metaRot: "páginas/dia" },
    { id: "corte-mangueira", nome: "Corte de mangueira", tipo: "corte", un: "pág", unPl: "págs", metaRot: "páginas/dia" },
    { id: "integracao", nome: "Integração", tipo: "unidade", un: "laje", unPl: "lajes", metaRot: "lajes/dia" },
    { id: "fechamento", nome: "Fechamento", tipo: "lider", un: "apto", unPl: "aptos", metaRot: "apartamentos/dia" },
    { id: "acabamento", nome: "Acabamento", tipo: "unidade", un: "laje", unPl: "lajes", metaRot: "lajes/dia" },
    { id: "qualidade", nome: "Qualidade", tipo: "qualidade", un: "inspeção", unPl: "inspeções", metaRot: "inspeções/dia" }
  ];
  /* Meta mínima informada pelo Márcio: 50 apartamentos/dia no fechamento. As demais só existem se a diretoria cadastrar. */
  var METAS_PADRAO = { fechamento: 50 };
  /* Sugestão inicial (a diretoria edita no painel). */
  var ERROS_PADRAO = { conexao: "Conexão", etiqueta: "Identificação/etiqueta", medida: "Medida", teste: "Teste", outro: "Outro" };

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
    return d > 0 && d <= PAUSA_MAX ? d : null;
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

  /* Linha do painel para cada setor. evsSetores: eventos do dia em /producaoSetores; evsLideres: eventos do dia em /producaoLideres. */
  function linhasPainel(evsSetores, evsLideres, cfgMetas) {
    return SETORES.map(function (s) {
      var l = { id: s.id, nome: s.nome, tipo: s.tipo, un: s.un, unPl: s.unPl, meta: metaDe(s.id, cfgMetas), realizado: 0, halls: 0, tempos: [], pessoas: {}, ultimoTs: 0 };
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
      l.pct = percentual(l.realizado, l.meta);
      l.seg = segmentos(l.pct);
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
     João Paulo nos dois cortes: só entram os eventos daquele setor. */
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

  var api = { SETORES: SETORES, METAS_PADRAO: METAS_PADRAO, ERROS_PADRAO: ERROS_PADRAO, PAUSA_MAX: PAUSA_MAX, SEGMENTOS: SEGMENTOS,
    setorDef: setorDef, diaSP: diaSP, chaveErro: chaveErro, lista: lista, resumoCorte: resumoCorte, resumoUnidades: resumoUnidades,
    resumoQualidade: resumoQualidade, percentual: percentual, segmentos: segmentos, metaDe: metaDe, linhasPainel: linhasPainel,
    fmtDur: fmtDur, progressoPlanilha: progressoPlanilha, separarFinais: separarFinais,
    corEquipe: corEquipe, partesSP: partesSP, horaSP: horaSP, horaDoDiaSP: horaDoDiaSP, tsHoraSP: tsHoraSP, horasEixo: horasEixo, serieHoras: serieHoras, equipesCorte: equipesCorte, equipesUnidades: equipesUnidades, segmentosPartilha: segmentosPartilha };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.HGISetorCalc = api;
})(this);
