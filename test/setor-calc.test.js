var assert = require("assert");
var S = require("../js/setor-calc.js");
var M = 60000, t = Date.UTC(2026, 11, 3, 11, 0, 0); // 08h em SP
assert.strictEqual(S.diaSP(t), "2026-12-03");
// ordem do fluxo da fábrica
assert.deepStrictEqual(S.SETORES.map(function (s) { return s.id; }), ["corte-fio", "corte-mangueira", "integracao", "fechamento", "acabamento", "qualidade"]);

// ---- corte: planilha de 3 páginas, 10 + 12 + 8 min; outra de mangueira com 1 página
var ev = {
  a: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "inicio", planilhaId: "p1", paginas: 3, pagina: 0, ts: t, inicioPlanilha: t },
  b: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "pagina", planilhaId: "p1", paginas: 3, pagina: 1, ts: t + 10 * M, inicio: t, inicioPlanilha: t },
  c: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "pagina", planilhaId: "p1", paginas: 3, pagina: 2, ts: t + 22 * M, inicio: t + 10 * M, inicioPlanilha: t },
  d: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "fim", planilhaId: "p1", paginas: 3, pagina: 3, ts: t + 30 * M, inicio: t + 22 * M, inicioPlanilha: t },
  e: { uid: "j", nome: "João Paulo", setor: "corte-mangueira", tipo: "fim", planilhaId: "p2", paginas: 1, pagina: 1, ts: t + 5 * M, inicio: t, inicioPlanilha: t }
};
var c = S.resumoCorte(ev, "corte-fio");
assert.strictEqual(c.paginas, 3);
assert.strictEqual(c.planilhasFim, 1);
assert.strictEqual(c.tPagina, 10 * M);
assert.strictEqual(c.tPlanilha, 30 * M);
assert.strictEqual(c.pessoas.r.itens, 3);
assert.strictEqual(S.resumoCorte(ev, "corte-mangueira").paginas, 1);
assert.strictEqual(S.resumoCorte(ev).paginas, 4);
// página com pausa acima de 2 h não entra na média, mas conta como produzida
var ev2 = { x: { uid: "r", setor: "corte-fio", tipo: "pagina", planilhaId: "p", ts: t + 3 * 3600000, inicio: t } };
assert.strictEqual(S.resumoCorte(ev2).paginas, 1);
assert.strictEqual(S.resumoCorte(ev2).tPagina, null);

// ---- laje/hall: integração, intervalo deduzido quando falta inicio
var ui = {
  a: { uid: "h", nome: "Henrique", setor: "integracao", tipo: "unidade", unidade: "laje", qtd: 1, ts: t },
  b: { uid: "h", nome: "Henrique", setor: "integracao", tipo: "unidade", unidade: "laje", qtd: 1, ts: t + 20 * M },
  c: { uid: "h", nome: "Henrique", setor: "integracao", tipo: "unidade", unidade: "hall", qtd: 1, ts: t + 26 * M, inicio: t + 20 * M },
  d: { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "laje", qtd: 1, ts: t + 1 * M, inicio: t - 14 * M }
};
var u = S.resumoUnidades(ui, "integracao");
assert.strictEqual(u.principal, 2);
assert.strictEqual(u.halls, 1);
assert.strictEqual(u.tPrincipal, 20 * M);
assert.strictEqual(u.tHall, 6 * M);
assert.strictEqual(u.tItem, 13 * M);
assert.strictEqual(S.resumoUnidades(ui, "acabamento").tPrincipal, 15 * M);

// ---- qualidade
var q = {
  a: { uid: "g", setor: "qualidade", tipo: "inspecao", unidade: "laje", qtd: 1, ts: t, peso: 12.5, retrabalho: true, erros: 3, tiposErro: { conexao: 2, medida: 1 } },
  b: { uid: "g", setor: "qualidade", tipo: "inspecao", unidade: "hall", qtd: 1, ts: t + M, peso: 4, retrabalho: false, erros: 0 },
  c: { uid: "g", setor: "qualidade", tipo: "inspecao", unidade: "laje", qtd: 1, ts: t + 2 * M, retrabalho: false, erros: 1, tiposErro: { conexao: 1 } }
};
var rq = S.resumoQualidade(q);
assert.strictEqual(rq.inspecoes, 3);
assert.strictEqual(rq.lajes, 2);
assert.strictEqual(rq.halls, 1);
assert.strictEqual(rq.pesoTotal, 16.5);
assert.strictEqual(rq.pesoMedio, 8.25);
assert.strictEqual(rq.retrabalhoPct, 33.3);
assert.strictEqual(rq.erros, 4);
assert.strictEqual(rq.semErro, 1);
assert.strictEqual(rq.errosPorInspecao, 1.33);
assert.deepStrictEqual(rq.porTipo, { conexao: 3, medida: 1 });

// ---- barra segmentada e metas
assert.strictEqual(S.percentual(25, 50), 50);
assert.strictEqual(S.percentual(5, null), null);
assert.strictEqual(S.segmentos(50), 6);
assert.strictEqual(S.segmentos(36), 4);
assert.strictEqual(S.segmentos(93), 11);
assert.strictEqual(S.segmentos(150), 12);
assert.strictEqual(S.segmentos(1), 1);
assert.strictEqual(S.segmentos(0), 0);
assert.strictEqual(S.segmentos(null), 0);
assert.strictEqual(S.metaDe("fechamento", {}), 50);
assert.strictEqual(S.metaDe("fechamento", { fechamento: 60 }), 60);
assert.strictEqual(S.metaDe("integracao", {}), null);
assert.strictEqual(S.metaDe("integracao", { integracao: 0 }), null);

// ---- linhas do painel (fechamento lê os eventos dos líderes)
var lid = {
  x: { uid: "A", equipe: "Abiner", obraId: "O", obra: "O", qtd: 1, unidade: "apartamento", ts: t },
  y: { uid: "A", equipe: "Abiner", obraId: "O", obra: "O", qtd: 1, unidade: "apartamento", ts: t + 30 * M },
  z: { uid: "F", equipe: "Fabielly", obraId: "O", obra: "O", qtd: 1, unidade: "hall", ts: t + 5 * M }
};
var todos = {};
[["c", ev], ["u", ui], ["q", q]].forEach(function (par) { Object.keys(par[1]).forEach(function (k) { todos[par[0] + k] = par[1][k]; }); });
var linhas = S.linhasPainel(todos, lid, { "corte-fio": 6 });
assert.strictEqual(linhas.length, 6);
var lf = linhas[0];
assert.strictEqual(lf.realizado, 3); assert.strictEqual(lf.pct, 50); assert.strictEqual(lf.seg, 6);
var fe = linhas[3];
assert.strictEqual(fe.id, "fechamento"); assert.strictEqual(fe.realizado, 2); assert.strictEqual(fe.halls, 1);
assert.strictEqual(fe.meta, 50); assert.strictEqual(fe.pct, 4);
assert.strictEqual(fe.tempos[0].ms, 30 * M);
assert.strictEqual(fe.pessoas.A.nome, "Abiner");
assert.strictEqual(linhas[2].pct, null);
assert.strictEqual(linhas[5].realizado, 3);

// ---- formatos e planilha
assert.strictEqual(S.fmtDur(null), "—");
assert.strictEqual(S.fmtDur(45000), "45 s");
assert.strictEqual(S.fmtDur(12 * M), "12 min");
assert.strictEqual(S.fmtDur(65 * M), "1 h 05 min");
assert.deepStrictEqual(S.progressoPlanilha({ paginas: 5, feitas: 2 }), { atual: 3, total: 5, feitas: 2, ultimaPagina: false, pct: 40 });
assert.strictEqual(S.progressoPlanilha({ paginas: 5, feitas: 4 }).ultimaPagina, true);
assert.strictEqual(S.progressoPlanilha({ paginas: 1, feitas: 0 }).ultimaPagina, true);
assert.deepStrictEqual(S.separarFinais("01, 02 e 05"), ["01", "02", "05"]);
assert.deepStrictEqual(S.separarFinais("1/3;4"), ["1", "3", "4"]);
assert.strictEqual(S.chaveErro("Identificação/etiqueta"), "identificacao-etiqueta");

// ---- evolução do corte por equipe
assert.strictEqual(S.horaDoDiaSP(t), 8);
assert.strictEqual(S.horaSP(t), "08:00");
assert.strictEqual(S.corEquipe("Robson"), "#111111");
assert.strictEqual(S.corEquipe("João Paulo"), "#E87731");
assert.strictEqual(S.corEquipe("Paulo Henrique"), "#111111");
assert.strictEqual(S.corEquipe("João Roberto"), "#8A8A8A");

// planilha em andamento + várias planilhas + cadastro sem lançamento
var evProg = {
  i1: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "inicio", planilhaId: "p1", obra: "A", finais: "01", paginas: 3, pagina: 0, ts: t, inicioPlanilha: t },
  a:  { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "pagina", planilhaId: "p1", obra: "A", finais: "01", paginas: 3, pagina: 1, ts: t + 10 * M, inicio: t, inicioPlanilha: t },
  b:  { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "pagina", planilhaId: "p1", obra: "A", finais: "01", paginas: 3, pagina: 2, ts: t + 22 * M, inicio: t + 10 * M, inicioPlanilha: t },
  c:  { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "fim", planilhaId: "p1", obra: "A", finais: "01", paginas: 3, pagina: 3, ts: t + 30 * M, inicio: t + 22 * M, inicioPlanilha: t },
  i2: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "inicio", planilhaId: "p2", obra: "B", finais: "05", paginas: 4, pagina: 0, ts: t + 40 * M, inicioPlanilha: t + 40 * M },
  d:  { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "pagina", planilhaId: "p2", obra: "B", finais: "05", paginas: 4, pagina: 1, ts: t + 50 * M, inicio: t + 40 * M, inicioPlanilha: t + 40 * M },
  i3: { uid: "j", nome: "João Paulo", setor: "corte-fio", tipo: "inicio", planilhaId: "p3", obra: "C", finais: "02", paginas: 2, pagina: 0, ts: t + 5 * M, inicioPlanilha: t + 5 * M }
};
var cadFio = [{ uid: "r", nome: "Robson" }, { uid: "j", nome: "João Paulo" }];
var evF = S.equipesCorte(evProg, "corte-fio", cadFio, t + 55 * M);
assert.strictEqual(evF.paginas, 4);
assert.strictEqual(evF.planilhasFim, 1);
assert.strictEqual(evF.equipes.length, 2);
assert.strictEqual(evF.equipes[0].nome, "Robson");
assert.strictEqual(evF.equipes[0].paginas, 4);
assert.strictEqual(evF.equipes[0].planilhasFim, 1);
assert.strictEqual(evF.equipes[0].planilhaAtual.obra, "B");
assert.strictEqual(evF.equipes[0].progresso.feitas, 1);
assert.strictEqual(evF.equipes[0].progresso.total, 4);
assert.strictEqual(evF.equipes[0].progresso.atual, 2);
assert.strictEqual(evF.equipes[0].pontos.length, 4);
assert.strictEqual(evF.equipes[0].pontos[3].n, 4);
assert.strictEqual(evF.equipes[1].nome, "João Paulo");
assert.strictEqual(evF.equipes[1].paginas, 0);
assert.strictEqual(evF.equipes[1].planilhaAtual.obra, "C");
assert.strictEqual(evF.equipes[1].progresso.feitas, 0);
assert.strictEqual(evF.equipes[1].progresso.total, 2);
// série por hora: 08h tem as 4 páginas do Robson (tudo antes de 08:55)
var i8 = evF.horas.indexOf(8);
assert.ok(i8 >= 0);
assert.strictEqual(evF.equipes[0].serieHoras[i8], 4);
assert.strictEqual(evF.equipes[1].serieHoras[i8], 0);
// 07h ainda é zero
var i7 = evF.horas.indexOf(7);
if (i7 >= 0) assert.strictEqual(evF.equipes[0].serieHoras[i7], 0);

// João Paulo nos dois setores: no corte de mangueira conta só o que ele lançou ali
var evDois = {
  a: { uid: "j", nome: "João Paulo", setor: "corte-fio", tipo: "fim", planilhaId: "f1", paginas: 1, pagina: 1, ts: t + 10 * M, inicio: t, inicioPlanilha: t, obra: "Fio", finais: "01" },
  b: { uid: "j", nome: "João Paulo", setor: "corte-mangueira", tipo: "pagina", planilhaId: "m1", paginas: 3, pagina: 1, ts: t + 20 * M, inicio: t + 10 * M, inicioPlanilha: t + 10 * M, obra: "Mang", finais: "07" },
  c: { uid: "j", nome: "João Paulo", setor: "corte-mangueira", tipo: "fim", planilhaId: "m1", paginas: 3, pagina: 2, ts: t + 30 * M, inicio: t + 20 * M, inicioPlanilha: t + 10 * M, obra: "Mang", finais: "07" },
  d: { uid: "ph", nome: "Paulo Henrique", setor: "corte-mangueira", tipo: "fim", planilhaId: "m2", paginas: 1, pagina: 1, ts: t + 15 * M, inicio: t, inicioPlanilha: t, obra: "Mang", finais: "08" }
};
var cadMan = [{ uid: "j", nome: "João Paulo" }, { uid: "ph", nome: "Paulo Henrique" }, { uid: "jr", nome: "João Roberto" }];
var evM = S.equipesCorte(evDois, "corte-mangueira", cadMan, t + 40 * M);
assert.strictEqual(evM.paginas, 3);
var porNome = {}; evM.equipes.forEach(function (e) { porNome[e.nome] = e; });
assert.strictEqual(porNome["João Paulo"].paginas, 2);
assert.strictEqual(porNome["João Paulo"].planilhasFim, 1);
assert.strictEqual(porNome["Paulo Henrique"].paginas, 1);
assert.strictEqual(porNome["João Roberto"].paginas, 0);
assert.strictEqual(porNome["João Roberto"].planilhaAtual, null);
assert.strictEqual(S.equipesCorte(evDois, "corte-fio", cadFio, t + 40 * M).equipes.filter(function (e) { return e.nome === "João Paulo"; })[0].paginas, 1);

// pausa > 2 h: página conta, tempo médio ignora o intervalo longo
var evPausa = {
  a: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "pagina", planilhaId: "p", paginas: 2, pagina: 1, ts: t + 10 * M, inicio: t, inicioPlanilha: t, obra: "A", finais: "01" },
  b: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "fim", planilhaId: "p", paginas: 2, pagina: 2, ts: t + 10 * M + 3 * 3600000, inicio: t + 10 * M, inicioPlanilha: t, obra: "A", finais: "01" }
};
var evP = S.equipesCorte(evPausa, "corte-fio", cadFio, t + 10 * M + 3 * 3600000);
assert.strictEqual(evP.paginas, 2);
assert.strictEqual(evP.equipes[0].paginas, 2);
assert.strictEqual(evP.equipes[0].tPagina, 10 * M);
assert.strictEqual(evP.tPagina, 10 * M);
assert.strictEqual(evP.equipes[0].pontos.length, 2);
assert.ok(evP.horas.indexOf(11) >= 0); // 08h + 3h = 11h em SP
assert.strictEqual(evP.equipes[0].serieHoras[evP.horas.indexOf(11)], 2);

// sem meta: barra segmentada continua vazia (não inventamos meta), mas a evolução existe
var linSem = S.linhasPainel(evProg, {}, {});
assert.strictEqual(linSem[0].id, "corte-fio");
assert.strictEqual(linSem[0].pct, null);
assert.strictEqual(linSem[0].seg, 0);
assert.strictEqual(linSem[0].realizado, 4);

// dados reais do banco em 03/12/2026 (cópia estática): 7 págs, 3 planilhas fechadas,
// João Paulo com CITY WAY 1 de 2 aberta, Robson com City way finais 03 0 de 2 aberta
var real = require("./fixture-corte-fio-20261203.json");
var evR = S.equipesCorte(real, "corte-fio", cadFio, 1796302610013);
assert.strictEqual(evR.paginas, 7);
assert.strictEqual(evR.planilhasFim, 3);
var rN = {}; evR.equipes.forEach(function (e) { rN[e.nome] = e; });
assert.strictEqual(rN.Robson.paginas, 6);
assert.strictEqual(rN.Robson.planilhasFim, 3);
assert.strictEqual(rN.Robson.planilhaAtual.finais, "03");
assert.strictEqual(rN.Robson.progresso.feitas, 0);
assert.strictEqual(rN.Robson.progresso.total, 2);
assert.strictEqual(rN["João Paulo"].paginas, 1);
assert.strictEqual(rN["João Paulo"].planilhasFim, 0);
assert.strictEqual(rN["João Paulo"].planilhaAtual.obra, "CITY WAY");
assert.strictEqual(rN["João Paulo"].progresso.feitas, 1);
assert.strictEqual(rN["João Paulo"].progresso.total, 2);
assert.strictEqual(rN["João Paulo"].pontos[0].n, 1);
var i9 = evR.horas.indexOf(9);
assert.ok(i9 >= 0);
assert.strictEqual(rN.Robson.serieHoras[i9], 6);
assert.strictEqual(rN["João Paulo"].serieHoras[i9], 1);

/* ---------- equipesUnidades: integração, fechamento, acabamento e qualidade ---------- */
var fs2 = require("fs");
var evF = JSON.parse(fs2.readFileSync(__dirname + "/fixture-fechamento-20261203.json", "utf8"));
var evA = JSON.parse(fs2.readFileSync(__dirname + "/fixture-acabamento-20261203.json", "utf8"));
var contagem = {}; Object.keys(evF).forEach(function (k) { if (evF[k].unidade !== "hall") contagem[evF[k].equipe] = (contagem[evF[k].equipe] || 0) + (evF[k].qtd || 1); });
var rF = S.equipesUnidades(evF, null, "lider", [], Date.parse("2026-12-03T20:00:00Z"));
var totF = 0; Object.keys(contagem).forEach(function (n) { totF += contagem[n]; });
assert.strictEqual(rF.total, totF, "fechamento: total = soma dos eventos reais");
rF.equipes.forEach(function (e) { assert.strictEqual(e.paginas, contagem[e.nome], "fechamento: " + e.nome); assert.strictEqual(e.pontos.length, e.paginas); assert.strictEqual(e.pontos[e.pontos.length - 1].n, e.paginas); });
assert.strictEqual(rF.equipes.reduce(function (a, e) { return a + e.share; }, 0) >= 99 && rF.equipes.reduce(function (a, e) { return a + e.share; }, 0) <= 101, true);
var rA = S.equipesUnidades(evA, "acabamento", "unidade", [{ uid: "U2OIJar3AKPC9883Mff9R1Jn6Ok2", nome: "Leandro" }], Date.parse("2026-12-03T20:00:00Z"));
assert.strictEqual(rA.equipes.length, 1);
assert.strictEqual(rA.equipes[0].nome, "Leandro");
assert.strictEqual(rA.total, Object.keys(evA).length);
/* sintético: cadastro sem lançamento aparece com 0; hall não entra na linha; qualidade conta tudo; pausa > 2 h fora da média */
var T0 = Date.parse("2026-12-03T12:00:00Z"); /* 09:00 em São Paulo */
var evS = {
  a: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "unidade", unidade: "laje", qtd: 1, ts: T0 + 10 * 60000, inicio: T0, obra: "X" },
  b: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "unidade", unidade: "hall", qtd: 1, ts: T0 + 20 * 60000, obra: "X" },
  c: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "unidade", unidade: "laje", qtd: 1, ts: T0 + 20 * 60000 + 3 * 3600000, obra: "X" },
  d: { uid: "u9", nome: "Outro", setor: "acabamento", tipo: "unidade", unidade: "laje", qtd: 1, ts: T0 + 60000, obra: "Y" }
};
var rI = S.equipesUnidades(evS, "integracao", "unidade", [{ uid: "u1", nome: "Ana" }, { uid: "u2", nome: "Bia" }], T0 + 4 * 3600000);
assert.strictEqual(rI.equipes.length, 2);
assert.strictEqual(rI.equipes[0].paginas, 2, "2 lajes");
assert.strictEqual(rI.equipes[0].halls, 1, "1 hall à parte");
assert.strictEqual(rI.equipes[0].pontos.length, 2, "hall não entra na linha");
assert.strictEqual(rI.equipes[0].tPagina, 10 * 60000, "intervalo de 3 h fora da média");
assert.strictEqual(rI.equipes[1].paginas, 0);
assert.strictEqual(rI.equipes[1].pontos.length, 0);
assert.strictEqual(rI.total, 2, "acabamento não entra na integração");
var evQ = { q1: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "inspecao", unidade: "hall", qtd: 1, ts: T0 }, q2: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "inspecao", unidade: "laje", qtd: 1, ts: T0 + 600000 } };
var rQ = S.equipesUnidades(evQ, "qualidade", "qualidade", [], T0 + 3600000);
assert.strictEqual(rQ.equipes[0].paginas, 2, "qualidade conta laje e hall");
assert.strictEqual(S.equipesUnidades({}, "qualidade", "qualidade", [{ uid: "g", nome: "Giselle" }], T0).equipes[0].paginas, 0);
/* segmentos por pessoa: sempre 12 quando há produção, proporcional, sem meta */
assert.deepStrictEqual(S.segmentosPartilha([0, 0], 12), []);
assert.strictEqual(S.segmentosPartilha([8], 12).length, 12);
var sp3 = S.segmentosPartilha([2, 4, 2, 0], 12);
assert.strictEqual(sp3.length, 12);
assert.strictEqual(sp3.filter(function (x) { return x === 1; }).length, 6);
assert.strictEqual(sp3.filter(function (x) { return x === 3; }).length, 0);
assert.strictEqual(S.segmentosPartilha([1, 1, 1], 12).length, 12);
assert.strictEqual(S.segmentosPartilha([1, 0, 1000], 12).filter(function (x) { return x === 0; }).length >= 0, true);
console.log("setor-calc (todos os setores): ok");

/* ---------- turnos e resumo do cartão ---------- */
var T8 = Date.UTC(2026, 11, 3, 11, 0, 0); // 08:00 SP
assert.strictEqual(S.resumoTurno({}, "u1", T8).estado, "nao-iniciou");
assert.strictEqual(S.resumoTurno({}, "u1", T8).ms, 0);
assert.strictEqual(S.textoTurno(S.resumoTurno({}, "u1", T8)), "não iniciou");

var evT1 = { a: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "inicio", ts: T8 } };
var rT1 = S.resumoTurno(evT1, "u1", T8 + 3 * 3600000);
assert.strictEqual(rT1.estado, "em-turno");
assert.strictEqual(rT1.desde, T8);
assert.strictEqual(rT1.ms, 3 * 3600000);
assert.ok(S.textoTurno(rT1).indexOf("em turno desde 08:00") === 0);

var evT2 = {
  a: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "inicio", ts: T8 },
  b: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "fim", ts: T8 + 9 * 3600000, inicio: T8 }
};
var rT2 = S.resumoTurno(evT2, "u1", T8 + 12 * 3600000);
assert.strictEqual(rT2.estado, "encerrado");
assert.strictEqual(rT2.encerradoEm, T8 + 9 * 3600000);
assert.strictEqual(rT2.ms, 9 * 3600000);
assert.ok(S.textoTurno(rT2).indexOf("turno encerrado às 17:00") === 0);

/* dois turnos no mesmo dia (almoço) */
var evT3 = {
  a: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "inicio", ts: T8 },
  b: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "fim", ts: T8 + 4 * 3600000, inicio: T8 },
  c: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "inicio", ts: T8 + 5 * 3600000 },
  d: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "fim", ts: T8 + 9 * 3600000, inicio: T8 + 5 * 3600000 }
};
assert.strictEqual(S.resumoTurno(evT3, "u1", T8 + 10 * 3600000).ms, 8 * 3600000);
assert.strictEqual(S.resumoTurno(evT3, "u1", T8 + 10 * 3600000).estado, "encerrado");

/* inicia de novo sem encerrar: o anterior fecha na hora do novo início */
var evT4 = {
  a: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "inicio", ts: T8 },
  b: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "inicio", ts: T8 + 2 * 3600000 }
};
var rT4 = S.resumoTurno(evT4, "u1", T8 + 3 * 3600000);
assert.strictEqual(rT4.estado, "em-turno");
assert.strictEqual(rT4.desde, T8 + 2 * 3600000);
assert.strictEqual(rT4.ms, 3 * 3600000);
assert.strictEqual(rT4.trechos.length, 2);

/* fim com campo inicio, sem evento de início */
var evT5 = { a: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "fim", ts: T8 + 3600000, inicio: T8 } };
assert.strictEqual(S.resumoTurno(evT5, "u1", T8 + 2 * 3600000).ms, 3600000);
assert.strictEqual(S.resumoTurno(evT5, "u1", T8 + 2 * 3600000).estado, "encerrado");

/* fim órfão sem inicio é ignorado; outro uid não entra */
var evT6 = {
  a: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "inicio", ts: T8 },
  b: { uid: "u2", nome: "Bia", setor: "integracao", tipo: "inicio", ts: T8 },
  c: { uid: "u1", nome: "Ana", setor: "integracao", tipo: "fim", ts: T8 + 1000 }
};
assert.strictEqual(S.resumoTurno(evT6, "u1", T8 + 3600000).ms, 1000);
assert.strictEqual(S.resumoTurno(evT6, "u2", T8 + 3600000).estado, "em-turno");

assert.strictEqual(S.prodPorHora(8, 2 * 3600000), 4);
assert.strictEqual(S.prodPorHora(8, 5 * 60000), null);
assert.strictEqual(S.prodPorHora(0, 2 * 3600000), null);
assert.strictEqual(S.fmtHoras(0), "—");
assert.strictEqual(S.fmtHoras(45 * 60000), "45 min");
assert.strictEqual(S.fmtHoras(3 * 3600000 + 5 * 60000), "3 h 05 min");

/* resumo do cartão: corte com clientes, finais, horários e horas de turno */
var evC = {
  i1: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "inicio", planilhaId: "p1", obra: "CITY WAY", finais: "01, 05", paginas: 2, pagina: 0, ts: T8, inicioPlanilha: T8 },
  f1: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "pagina", planilhaId: "p1", obra: "CITY WAY", finais: "01, 05", paginas: 2, pagina: 1, ts: T8 + 20 * M, inicio: T8, inicioPlanilha: T8 },
  f2: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "fim", planilhaId: "p1", obra: "CITY WAY", finais: "01, 05", paginas: 2, pagina: 2, ts: T8 + 40 * M, inicio: T8 + 20 * M, inicioPlanilha: T8 },
  i2: { uid: "j", nome: "João Paulo", setor: "corte-fio", tipo: "inicio", planilhaId: "p2", obra: "Cty way", finais: "03", paginas: 1, pagina: 0, ts: T8 + 10 * M, inicioPlanilha: T8 + 10 * M },
  f3: { uid: "j", nome: "João Paulo", setor: "corte-fio", tipo: "fim", planilhaId: "p2", obra: "Cty way", finais: "03", paginas: 1, pagina: 1, ts: T8 + 30 * M, inicio: T8 + 10 * M, inicioPlanilha: T8 + 10 * M }
};
var turnC = {
  t1: { uid: "r", nome: "Robson", setor: "corte-fio", tipo: "inicio", ts: T8 - 60000 },
  t2: { uid: "j", nome: "João Paulo", setor: "corte-fio", tipo: "inicio", ts: T8 }
};
var rc = S.resumoCartao({ evs: evC, turnos: turnC, setor: "corte-fio", tipo: "corte", uids: ["r", "j"], agora: T8 + 40 * M });
assert.strictEqual(rc.paginas, 3);
assert.strictEqual(rc.planilhasFim, 2);
assert.strictEqual(rc.clientes.length, 2);
assert.deepStrictEqual(rc.clientes[0].finais, ["01, 05"]);
assert.strictEqual(rc.primeiro, T8);
assert.strictEqual(rc.ultimo, T8 + 40 * M);
assert.strictEqual(rc.horasN, 2);
assert.ok(rc.texto.indexOf("2 planilhas") >= 0);
assert.ok(rc.texto.indexOf("3 págs") >= 0);
assert.ok(rc.texto.indexOf("CITY WAY finais 01, 05") >= 0);
assert.ok(rc.texto.indexOf("Cty way finais 03") >= 0);
assert.ok(rc.texto.indexOf("turnos ") >= 0);
assert.ok(rc.texto.indexOf("08:00–08:40") >= 0);

var evU = {
  a: { uid: "h", nome: "Henrique", setor: "integracao", tipo: "unidade", unidade: "laje", qtd: 1, ts: T8 + M, obra: "AORB", inicio: T8 },
  b: { uid: "h", nome: "Henrique", setor: "integracao", tipo: "unidade", unidade: "hall", qtd: 1, ts: T8 + 2 * M, obra: "AORB", inicio: T8 + M }
};
var ru = S.resumoCartao({ evs: evU, setor: "integracao", tipo: "unidade", uids: ["h"], agora: T8 + 3 * M, turnos: { t: { uid: "h", nome: "Henrique", setor: "integracao", tipo: "inicio", ts: T8 } } });
assert.strictEqual(ru.principal, 1);
assert.strictEqual(ru.halls, 1);
assert.deepStrictEqual(ru.obras, ["AORB"]);
assert.ok(ru.texto.indexOf("1 laje") >= 0);
assert.ok(ru.texto.indexOf("1 hall") >= 0);
assert.ok(ru.texto.indexOf("AORB") >= 0);
assert.ok(ru.texto.indexOf("turno ") >= 0);

var evQ = {
  q1: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "inspecao", unidade: "laje", qtd: 1, ts: T8 + M, obra: "AORB", retrabalho: true, erros: 2, peso: 10, tiposErro: { medida: 2 } },
  q2: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "inspecao", unidade: "hall", qtd: 1, ts: T8 + 2 * M, obra: "AORB", retrabalho: false, erros: 0, peso: 12 }
};
var rq = S.resumoCartao({ evs: evQ, setor: "qualidade", tipo: "qualidade", uids: ["g"], agora: T8 + 3 * M, turnos: {} });
assert.strictEqual(rq.inspecoes, 2);
assert.strictEqual(rq.erros, 2);
assert.strictEqual(rq.retrabalhoPct, 50);
assert.ok(rq.texto.indexOf("2 avaliações") >= 0);
assert.ok(rq.texto.indexOf("22 kg") >= 0);
assert.ok(rq.texto.indexOf("retrabalho 50%") >= 0);
assert.ok(rq.texto.indexOf("2 erros") >= 0);
assert.strictEqual(S.resumoCartao({ evs: {}, setor: "qualidade", tipo: "qualidade", uids: [], agora: T8 }).texto, "sem lançamentos ainda");

console.log("setor-calc (turnos e resumo do cartão): ok");

/* acabamento: finais no resumo do cartão */
var evAf = {
  a: { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "laje", qtd: 1, ts: T8 + M, obra: "AORB", finais: "01, 02", inicio: T8 },
  b: { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "laje", qtd: 1, ts: T8 + 2 * M, obra: "AORB", finais: "05", inicio: T8 + M },
  c: { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "hall", qtd: 1, ts: T8 + 3 * M, obra: "AORB", finais: "01, 02", inicio: T8 + 2 * M }
};
var ra = S.resumoCartao({ evs: evAf, setor: "acabamento", tipo: "unidade", uids: ["l"], agora: T8 + 4 * M, turnos: {} });
assert.strictEqual(ra.principal, 2);
assert.strictEqual(ra.halls, 1);
assert.ok(ra.texto.indexOf("AORB finais 01, 02") >= 0, ra.texto);
assert.ok(ra.texto.indexOf("05") >= 0, ra.texto);
assert.strictEqual(S.obrasFinaisDoDia(evAf, "acabamento")[0].obra, "AORB");
assert.deepStrictEqual(S.obrasFinaisDoDia(evAf, "acabamento")[0].finais, ["01, 02", "05"]);
console.log("setor-calc (finais do acabamento): ok");


/* rondas da qualidade por setor */
var evR = {
  a: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "ok", setorAlvo: "corte-fio", erros: 0, ts: T8 },
  b: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "erros", setorAlvo: "corte-fio", erros: 3, tiposErro: { conexao: 2, medida: 1 }, ts: T8 + M },
  c: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "erros", setorAlvo: "integracao", erros: 1, tiposErro: { etiqueta: 1 }, ts: T8 + 2 * M },
  d: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "ok", setorAlvo: "acabamento", erros: 0, ts: T8 + 3 * M },
  x: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "ok", setorAlvo: "qualidade", erros: 0, ts: T8 + 4 * M }
};
var rr = S.resumoRondas(evR);
assert.strictEqual(rr.n, 4, "ronda com alvo qualidade é ignorada");
assert.strictEqual(rr.erros, 4);
assert.strictEqual(rr.oks, 2);
assert.strictEqual(rr.porSetor["corte-fio"].n, 2);
assert.strictEqual(rr.porSetor["corte-fio"].erros, 3);
assert.strictEqual(rr.porSetor["corte-fio"].porTipo.conexao, 2);
assert.strictEqual(rr.maisErros.setor, "corte-fio");
assert.strictEqual(rr.maisErros.erros, 3);
assert.strictEqual(rr.maisErros.nome, "Corte de fio");
assert.strictEqual(S.textoRondaSetor(rr.porSetor["corte-fio"]), "2 rondas · 3 erros · Conexão 2 · Medida 1");
assert.strictEqual(S.textoRondaSetor(rr.porSetor["acabamento"]), "1 ronda · sem erros");
assert.strictEqual(S.textoRondaSetor(rr.porSetor["fechamento"]), "");
assert.strictEqual(S.resumoRondas({}).n, 0);
assert.strictEqual(S.resumoRondas({}).maisErros, null);
/* empate: o primeiro da ordem dos setores */
var emp = {
  a: { uid: "g", setor: "qualidade", tipo: "erros", setorAlvo: "integracao", erros: 2, tiposErro: { medida: 2 }, ts: T8 },
  b: { uid: "g", setor: "qualidade", tipo: "erros", setorAlvo: "acabamento", erros: 2, tiposErro: { medida: 2 }, ts: T8 + M }
};
assert.strictEqual(S.resumoRondas(emp).maisErros.setor, "integracao");
console.log("setor-calc (rondas da qualidade): ok");


/* resumo por pessoa/líder na caixa do setor */
var pesC = S.resumoPessoasCartao({ evs: evC, turnos: turnC, setor: "corte-fio", tipo: "corte", pessoas: [{ uid: "r", nome: "Robson" }, { uid: "j", nome: "João Paulo" }], agora: T8 + 40 * M });
assert.strictEqual(pesC.length, 2);
assert.strictEqual(pesC[0].nome, "Robson");
assert.strictEqual(pesC[0].paginas, 2);
assert.strictEqual(pesC[0].planilhasFim, 1);
assert.strictEqual(pesC[0].primeiro, T8);
assert.strictEqual(pesC[0].ultimo, T8 + 40 * M);
assert.ok(pesC[0].horasMs > 0);
assert.ok(pesC[0].texto.indexOf("Robson:") === 0, pesC[0].texto);
assert.ok(pesC[0].texto.indexOf("2 págs") >= 0, pesC[0].texto);
assert.ok(pesC[0].texto.indexOf("turno") >= 0, pesC[0].texto);
assert.ok(pesC[0].texto.indexOf("08:00–08:40") >= 0, pesC[0].texto);
assert.strictEqual(pesC[1].paginas, 1);
assert.ok(pesC[1].texto.indexOf("João Paulo:") === 0);

var pesF = S.resumoPessoasCartao({
  evs: {
    a: { uid: "f", nome: "Fabielly", setor: "fechamento", tipo: "unidade", unidade: "apartamento", qtd: 1, ts: T8 + 20 * M, inicio: T8, obra: "AORB" },
    b: { uid: "f", nome: "Fabielly", setor: "fechamento", tipo: "unidade", unidade: "apartamento", qtd: 1, ts: T8 + 40 * M, inicio: T8 + 20 * M, obra: "AORB" },
    c: { uid: "j", nome: "Jhonas", setor: "fechamento", tipo: "unidade", unidade: "apartamento", qtd: 1, ts: T8 + 30 * M, inicio: T8 + 10 * M, obra: "AORB" }
  },
  turnos: { t: { uid: "f", nome: "Fabielly", setor: "fechamento", tipo: "inicio", ts: T8 } },
  setor: "fechamento", tipo: "lider",
  pessoas: [{ uid: "f", nome: "Fabielly" }, { uid: "j", nome: "Jhonas" }, { uid: "a", nome: "Abner" }, { uid: "b", nome: "Abimael" }],
  agora: T8 + 40 * M
});
assert.strictEqual(pesF.length, 4);
assert.strictEqual(pesF[0].principal, 2);
assert.strictEqual(pesF[1].principal, 1);
assert.strictEqual(pesF[2].texto, "Abner: sem lançamentos ainda");
assert.strictEqual(pesF[3].texto, "Abimael: sem lançamentos ainda");
assert.ok(pesF[0].texto.indexOf("2 aptos") >= 0, pesF[0].texto);
assert.ok(pesF[0].texto.indexOf("turno") >= 0, pesF[0].texto);

var pesQ = S.resumoPessoasCartao({
  evs: evQ,
  rondas: evR,
  setor: "qualidade", tipo: "qualidade",
  pessoas: [{ uid: "g", nome: "Giselle" }],
  agora: T8 + 5 * M, turnos: {}
});
assert.strictEqual(pesQ[0].inspecoes, 2);
assert.strictEqual(pesQ[0].erros, 2);
assert.strictEqual(pesQ[0].rondasN, 4);
assert.strictEqual(pesQ[0].rondasErros, 4);
assert.ok(pesQ[0].texto.indexOf("2 avaliações") >= 0, pesQ[0].texto);
assert.ok(pesQ[0].texto.indexOf("4 rondas") >= 0, pesQ[0].texto);

var pesAlvo = S.resumoPessoasCartao({
  evs: evC, rondas: evR, setor: "corte-fio", tipo: "corte",
  pessoas: [{ uid: "r", nome: "Robson" }, { uid: "j", nome: "João Paulo" }],
  agora: T8 + 40 * M, turnos: {}
});
/* evR não marca pessoaUid no corte-fio — sem ronda na linha da pessoa */
assert.strictEqual(pesAlvo[0].rondasN, 0);
var evR2 = { z: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "erros", setorAlvo: "corte-fio", pessoaUid: "r", pessoaNome: "Robson", erros: 2, tiposErro: { conexao: 2 }, ts: T8 + M } };
var pesAlvo2 = S.resumoPessoasCartao({ evs: evC, rondas: evR2, setor: "corte-fio", tipo: "corte", pessoas: [{ uid: "r", nome: "Robson" }], agora: T8 + 40 * M, turnos: {} });
assert.strictEqual(pesAlvo2[0].rondasN, 1);
assert.strictEqual(pesAlvo2[0].rondasErros, 2);
assert.ok(pesAlvo2[0].texto.indexOf("1 ronda") >= 0, pesAlvo2[0].texto);
console.log("setor-calc (resumo por pessoa): ok");


/* intervalos muito curtos (correção / toques em sequência) não entram na média */
var evCurto = {
  a: { uid: "f", nome: "Fabielly", setor: "fechamento", tipo: "unidade", unidade: "apartamento", qtd: 1, ts: T8 + 1000, inicio: T8, obra: "AORB" },
  b: { uid: "f", nome: "Fabielly", setor: "fechamento", tipo: "unidade", unidade: "apartamento", qtd: 1, ts: T8 + 2000, inicio: T8 + 1000, obra: "AORB" },
  c: { uid: "j", nome: "Jhonas", setor: "fechamento", tipo: "unidade", unidade: "apartamento", qtd: 1, ts: T8 + 20 * M, inicio: T8, obra: "AORB" }
};
var rCurto = S.resumoUnidades(evCurto, null, "apartamento");
assert.strictEqual(rCurto.principal, 3, "os itens curtos continuam contando na produção");
assert.strictEqual(rCurto.tPrincipal, 20 * M, "só o intervalo de 20 min entra na média");
assert.strictEqual(rCurto.pessoas.f.tItem, null, "Fabielly só tem intervalos < 1 min: sem média");
assert.strictEqual(rCurto.pessoas.j.tItem, 20 * M);
var pesCurto = S.resumoPessoasCartao({ evs: evCurto, setor: "fechamento", tipo: "lider", pessoas: [{ uid: "f", nome: "Fabielly" }, { uid: "j", nome: "Jhonas" }], agora: T8 + 20 * M, turnos: {} });
assert.strictEqual(pesCurto[0].tMedio, null);
assert.ok(pesCurto[0].texto.indexOf(" s ") < 0 && pesCurto[0].texto.indexOf("s por") < 0, pesCurto[0].texto);
assert.ok(pesCurto[0].texto.indexOf("2 aptos") >= 0, pesCurto[0].texto);
assert.strictEqual(pesCurto[1].tMedio, 20 * M);
assert.ok(pesCurto[1].texto.indexOf("20 min") >= 0, pesCurto[1].texto);
assert.strictEqual(S.dur(T8 + 1000, T8), null);
assert.strictEqual(S.dur(T8 + 60000, T8), 60000);
console.log("setor-calc (intervalos curtos fora da média): ok");



/* resumo por obra: nomes só dos dados; total cadastrado; obra marcada sem lançamento; intervalos curtos fora da média */
var evObra = {
  fa1: { uid: "fa", equipe: "Fabielly", unidade: "apartamento", qtd: 1, ts: T8, obra: "AORB", obraId: "aorb-bossa-home-i4ojae" },
  fa2: { uid: "fa", equipe: "Fabielly", unidade: "apartamento", qtd: 1, ts: T8 + 20 * M, obra: "AORB", obraId: "aorb-bossa-home-i4ojae" },
  ab1: { uid: "ab", equipe: "Abimael", unidade: "apartamento", qtd: 1, ts: T8 + 5 * M, obra: "AORB", obraId: "aorb-bossa-home-i4ojae" },
  an1: { uid: "an", equipe: "Abiner", unidade: "apartamento", qtd: 1, ts: T8 + 10 * M, obra: "AORB", obraId: "aorb-bossa-home-i4ojae" },
  an2: { uid: "an", equipe: "Abiner", unidade: "hall", qtd: 1, ts: T8 + 11 * M, obra: "AORB", obraId: "aorb-bossa-home-i4ojae" },
  jh1: { uid: "jh", equipe: "Jhonas", unidade: "apartamento", qtd: 1, ts: T8 + 2 * M, obra: "AORB", obraId: "aorb-bossa-home-i4ojae" },
  jh2: { uid: "jh", equipe: "Jhonas", unidade: "apartamento", qtd: 1, ts: T8 + 2 * M + 2000, obra: "AORB", obraId: "aorb-bossa-home-i4ojae" }
};
var cadObras = {
  "aorb-bossa-home-i4ojae": { nome: "AORB", qtd: 24 },
  "ebm-smart-36-torre-c-ovx22o": { nome: "EBM SMART 36 TORRE C", qtd: 24 }
};
var pessoasF = [
  { uid: "ab", nome: "Abimael", atual: { obra: "AORB", obraId: "aorb-bossa-home-i4ojae" } },
  { uid: "an", nome: "Abiner", atual: { obra: "AORB", obraId: "aorb-bossa-home-i4ojae" } },
  { uid: "fa", nome: "Fabielly", atual: { obra: "AORB", obraId: "aorb-bossa-home-i4ojae" } },
  { uid: "jh", nome: "Jhonas", atual: { obra: "AORB", obraId: "aorb-bossa-home-i4ojae" } }
];
var rObra = S.resumoPorObra({ evs: evObra, setor: "fechamento", tipo: "lider", pessoas: pessoasF, atuais: pessoasF, cadObras: cadObras, agora: T8 + 40 * M, turnos: {} });
assert.strictEqual(rObra.obras.length, 1, "só entra obra com lançamento ou marcada; Smart 36 não entra");
assert.strictEqual(rObra.obras[0].obra, "AORB");
assert.strictEqual(rObra.obras[0].principal, 6);
assert.strictEqual(rObra.obras[0].halls, 1);
assert.strictEqual(rObra.obras[0].qtd, 24);
assert.ok(rObra.obras[0].texto.indexOf("6 de 24 no cadastro") >= 0, rObra.obras[0].texto);
assert.ok(rObra.obras[0].texto.indexOf("EBM SMART") < 0, "não inventa Smart 36");
assert.ok(rObra.obras[0].texto.indexOf("Fabielly") >= 0 && rObra.obras[0].texto.indexOf("Jhonas") >= 0, rObra.obras[0].texto);
var jh = rObra.pessoas.filter(function (p) { return p.nome === "Jhonas"; })[0];
assert.strictEqual(jh.principal, 2);
assert.strictEqual(jh.obras.length, 1);
assert.strictEqual(jh.obras[0].obra, "AORB");
assert.strictEqual(jh.obras[0].tMedio, null, "intervalo de 2 s não entra na média");
assert.ok(jh.texto.indexOf("AORB") >= 0, jh.texto);
var fa = rObra.pessoas.filter(function (p) { return p.nome === "Fabielly"; })[0];
assert.strictEqual(fa.obras[0].tMedio, 20 * M);
assert.ok(fa.texto.indexOf("20 min") >= 0, fa.texto);
/* Jhonas marcado em outra obra, sem lançamento nela */
var pessoasJ = pessoasF.map(function (p) { return { uid: p.uid, nome: p.nome, atual: p.atual }; });
pessoasJ[3] = { uid: "jh", nome: "Jhonas", atual: { obra: "EBM SMART 36 TORRE C", obraId: "ebm-smart-36-torre-c-ovx22o" } };
/* evObra still has Jhonas launches on AORB — he appears in both obras */
var rObra2 = S.resumoPorObra({ evs: evObra, setor: "fechamento", tipo: "lider", pessoas: pessoasJ, atuais: pessoasJ, cadObras: cadObras, agora: T8 + 40 * M, turnos: {} });
var nomesO = rObra2.obras.map(function (o) { return o.obra; }).sort();
assert.deepStrictEqual(nomesO, ["AORB", "EBM SMART 36 TORRE C"]);
var sm = rObra2.obras.filter(function (o) { return o.obra.indexOf("SMART") >= 0; })[0];
assert.strictEqual(sm.principal, 0);
assert.strictEqual(sm.qtd, 24);
assert.ok(sm.texto.indexOf("Jhonas") >= 0 && sm.texto.indexOf("sem lançamento hoje") >= 0, sm.texto);
var jh2 = rObra2.pessoas.filter(function (p) { return p.nome === "Jhonas"; })[0];
assert.strictEqual(jh2.obraAtual, "EBM SMART 36 TORRE C");
assert.ok(jh2.obras.some(function (o) { return o.obra === "AORB" && o.principal === 2; }));
console.log("setor-calc (resumo por obra): ok");


console.log("setor-calc: ok");

/* ---------- cadeia fechado → acabado → revisado (07/12): acabamento e qualidade são etapas, não somam ---------- */
(function () {
  var D = "2026-12-07", t = Date.parse("2026-12-07T13:00:00Z");
  var fech = { "2026-12-05": {
    f1: { uid: "a", equipe: "Fabielly", obra: "TERRAL AERO", obraId: "terral-aero-x", ts: t - 86400000, qtd: 1, unidade: "apartamento" },
    f2: { uid: "a", equipe: "Fabielly", obra: "TERRAL AERO", obraId: "terral-aero-x", ts: t - 86300000, qtd: 1, unidade: "apartamento" },
    f3: { uid: "a", equipe: "Fabielly", obra: "TERRAL AERO", obraId: "terral-aero-x", ts: t - 86200000, qtd: 1, unidade: "hall" },
    ft: { uid: "t", equipe: "Teste", obra: "TERRAL AERO", ts: t, qtd: 1, unidade: "apartamento" } } };
  var sets = {}; sets[D] = {
    a1: { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "laje", qtd: 1, ts: t, obra: "Terral Aéro" },
    a2: { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "laje", qtd: 1, ts: t + 1, obra: "TERRAL AERO" },
    i1: { uid: "h", nome: "Henrique", setor: "integracao", tipo: "unidade", unidade: "laje", qtd: 1, ts: t + 2, obra: "TERRAL AERO" },
    q1: { uid: "g", nome: "Giselle", setor: "qualidade", tipo: "inspecao", unidade: "laje", qtd: 1, ts: t + 3, obra: "TERRAL AERO", retrabalho: false, erros: 0 } };
  var c = S.cadeiaPorObra({ fechamento: fech, setores: sets });
  assert.strictEqual(c.obras.length, 1, "uma obra (nome sem acento/maiúscula; Teste e integração fora)");
  var o = c.obras[0];
  assert.deepStrictEqual(o.fechado, { apto: 2, hall: 1 });
  assert.deepStrictEqual(o.acabado, { apto: 2, hall: 0 });
  assert.deepStrictEqual(o.revisado, { apto: 1, hall: 0 });
  assert.deepStrictEqual(o.saldoAcabar, { apto: 0, hall: 1 });
  assert.deepStrictEqual(o.saldoRevisar, { apto: 1, hall: 0 });
  assert.strictEqual(c.excedentes.length, 0);
  var v = S.validarEtapa(c, "acabamento", "TERRAL AERO", "laje", 1);
  assert.strictEqual(v.ok, false); assert.strictEqual(v.disponivel, 0);
  assert.ok(/foram fechados 2 imóveis e já foram acabados 2\. Disponível agora: 0 imóveis/.test(v.msg), v.msg);
  assert.strictEqual(S.validarEtapa(c, "acabamento", "TERRAL AERO", "hall", 1).ok, true);
  assert.strictEqual(S.validarEtapa(c, "acabamento", "TERRAL AERO", "hall", 1).disponivel, 1);
  assert.strictEqual(S.validarEtapa(c, "qualidade", "TERRAL AERO", "laje", 1).ok, true, "1 acabado ainda sem revisar");
  assert.strictEqual(S.validarEtapa(c, "qualidade", "TERRAL AERO", "hall", 1).ok, false, "hall não foi acabado");
  assert.strictEqual(S.validarEtapa(c, "acabamento", "OUTRA OBRA", "laje", 1).ok, false, "sem fechamento na obra");
  /* histórico que já passa do fechado é só sinalizado, nada é apagado */
  sets[D].a3 = { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "laje", qtd: 1, ts: t + 4, obra: "TERRAL AERO" };
  var c2 = S.cadeiaPorObra({ fechamento: fech, setores: sets });
  assert.strictEqual(c2.excedentes.length, 1); assert.strictEqual(c2.obras[0].excedeAcabado.apto, 1); assert.strictEqual(c2.obras[0].saldoAcabar.apto, 0);
  /* acabamento e qualidade não somam na produção nem têm meta */
  var linhas = S.linhasPainel(sets[D], fech["2026-12-05"], { acabamento: 99, qualidade: 99 });
  var la = linhas.filter(function (x) { return x.id === "acabamento"; })[0], lq = linhas.filter(function (x) { return x.id === "qualidade"; })[0];
  assert.ok(la.etapa && lq.etapa); assert.strictEqual(la.meta, null); assert.strictEqual(lq.meta, null); assert.strictEqual(la.pct, null);
  assert.strictEqual(linhas.filter(function (x) { return x.id === "fechamento"; })[0].meta, 50, "meta de 50/dia fica no fechamento");
  assert.strictEqual(S.ehEtapa("acabamento"), true); assert.strictEqual(S.ehEtapa("fechamento"), false);
  /* planejado no cadastro limita o acabamento: min(fechado, planejado) */
  var f2 = {}; f2[D] = {};
  for (var i = 0; i < 5; i++) f2[D]["f" + i] = { uid: "a", equipe: "Abiner", obra: "HALSTEN VALIDAÇÃO", obraId: "halsten-x", ts: t + i, qtd: 1, unidade: "apartamento" };
  var s2 = {}; s2[D] = {};
  for (var j = 0; j < 3; j++) s2[D]["a" + j] = { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "laje", qtd: 1, ts: t + 10 + j, obra: "Halsten Validacao", obraId: "digitada-halstenvalidacao" };
  var c3 = S.cadeiaPorObra({ fechamento: f2, setores: s2, cadastro: { "halsten-x": { nome: "HALSTEN VALIDAÇÃO", qtd: 4 } } });
  assert.strictEqual(c3.obras.length, 1, "obraId diferente casa pelo nome");
  assert.strictEqual(c3.obras[0].planejado, 4); assert.strictEqual(c3.obras[0].limite.apto, 4); assert.strictEqual(c3.obras[0].fechadoAcimaPlanejado, 1);
  assert.strictEqual(c3.obras[0].saldoAcabar.apto, 1);
  var v3 = S.validarEtapa(c3, "acabamento", "HALSTEN VALIDAÇÃO", "laje", 2);
  assert.strictEqual(v3.ok, false); assert.strictEqual(v3.disponivel, 1);
  s2[D].a3 = { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "laje", qtd: 1, ts: t + 20, obra: "HALSTEN VALIDAÇÃO", obraId: "halsten-x" };
  var c4 = S.cadeiaPorObra({ fechamento: f2, setores: s2, cadastro: { "halsten-x": { nome: "HALSTEN VALIDAÇÃO", qtd: 4 } } });
  var v4 = S.validarEtapa(c4, "acabamento", "HALSTEN VALIDAÇÃO", "laje", 1, "halsten-x");
  assert.strictEqual(v4.ok, false); assert.ok(/planejado de HALSTEN VALIDAÇÃO é 4 imóveis/.test(v4.msg), v4.msg); assert.strictEqual(v4.completo, true);
  assert.strictEqual(S.validarEtapa(c4, "acabamento", "HALSTEN VALIDAÇÃO", "hall", 1).ok, true, "hall no acabamento é sempre liberado");
  assert.strictEqual(S.validarEtapa(c4, "acabamento", "HALSTEN VALIDAÇÃO", "hall", 1).livre, true);
  assert.strictEqual(S.validarEtapa(c4, "qualidade", "HALSTEN VALIDAÇÃO", "hall", 1).ok, false, "qualidade não tem hall acabado ainda");
  /* lista guiada: completas por último; quem acabou mais recente de fechar sobe */
  var g = S.listaGuiada(c4, "acabamento");
  assert.strictEqual(g.length, 1); assert.strictEqual(g[0].completo, true); assert.strictEqual(g[0].base.apto, 4); assert.strictEqual(g[0].usado.apto, 4); assert.strictEqual(g[0].ultimoPor, "Abiner");
  var g2 = S.listaGuiada(c, "qualidade");
  assert.strictEqual(g2.length, 1); assert.strictEqual(g2[0].saldo.apto, 1, "qualidade vê o acabado (2) menos o avaliado (1)");
  assert.strictEqual(S.setorDef("acabamento").un, "imóvel");

  /* hall direto: acabamento lança halls além (ou na ausência) do fechamento; excedente produz; qualidade limita pelo acabado */
  var f3 = {}; f3[D] = {
    f0: { uid: "a", equipe: "Abiner", obra: "TERRAL SERRANO", obraId: "terral-serrano-37jh8b", ts: t, qtd: 1, unidade: "hall" }
  };
  var s3 = {}; s3[D] = {
    h0: { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "hall", qtd: 1, ts: t + 1, obra: "TERRAL SERRANO", obraId: "terral-serrano-37jh8b" },
    h1: { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "hall", qtd: 1, ts: t + 2, obra: "TERRAL SERRANO", obraId: "terral-serrano-37jh8b" },
    h2: { uid: "l", nome: "Leandro", setor: "acabamento", tipo: "unidade", unidade: "hall", qtd: 1, ts: t + 3, obra: "ADN HORIZON", obraId: "adn-horizon-c11fk8" }
  };
  var cad3 = { "terral-serrano-37jh8b": { nome: "TERRAL SERRANO", qtd: 24 }, "adn-horizon-c11fk8": { nome: "ADN HORIZON", qtd: 115 }, "cba": { nome: "CBA VIVA SERENITA", qtd: 160 } };
  var ag3 = { cba: { nome: "CBA VIVA SERENITA", status: "em andamento", statusCodigo: "andamento", qtd: 160 }, morta: { nome: "OBRA MORTA", status: "concluído", statusCodigo: "concluido", qtd: 3 } };
  var c5 = S.cadeiaPorObra({ fechamento: f3, setores: s3, cadastro: cad3, agenda: ag3 });
  var serr = c5.porChave[S.chaveObra("TERRAL SERRANO")], hor = c5.porChave[S.chaveObra("ADN HORIZON")], cba = c5.porChave[S.chaveObra("CBA VIVA SERENITA")];
  assert.strictEqual(serr.fechado.hall, 1); assert.strictEqual(serr.acabado.hall, 2); assert.strictEqual(serr.hallEtapa, 1); assert.strictEqual(serr.hallDireto, 1);
  assert.strictEqual(hor.fechado.hall, 0); assert.strictEqual(hor.hallDireto, 1); assert.strictEqual(hor.hallEtapa, 0);
  assert.ok(cba && cba.ativa, "obra ativa da Agenda entra mesmo sem lançamento");
  assert.strictEqual(!!c5.porChave[S.chaveObra("OBRA MORTA")], false, "concluída sem movimento não entra");
  assert.strictEqual(c5.excedentes.length, 0, "hall direto não é excedente");
  assert.strictEqual(S.validarEtapa(c5, "acabamento", "TERRAL SERRANO", "hall", 1).ok, true);
  assert.strictEqual(S.validarEtapa(c5, "qualidade", "TERRAL SERRANO", "hall", 2).ok, true, "qualidade pode revisar os 2 halls acabados (1 etapa + 1 direto)");
  assert.strictEqual(S.validarEtapa(c5, "qualidade", "TERRAL SERRANO", "hall", 3).ok, false);
  assert.strictEqual(S.validarEtapa(c5, "acabamento", "ADN HORIZON", "laje", 1).ok, false, "imóvel continua travado sem fechamento");
  var gA = S.listaGuiada(c5, "acabamento");
  assert.ok(gA.some(function (x) { return x.obra === "CBA VIVA SERENITA" && x.semFechamento && x.clicavel; }));
  assert.ok(gA.some(function (x) { return x.obra === "ADN HORIZON"; }));
  var gQ = S.listaGuiada(c5, "qualidade");
  assert.ok(gQ.some(function (x) { return x.obra === "ADN HORIZON" && x.base.hall === 1; }), "qualidade vê hall direto");
  assert.ok(!gQ.some(function (x) { return x.obra === "CBA VIVA SERENITA"; }), "qualidade não lista obra sem acabado");
  var cl = S.classificarHallsAcabamento({ cadeia: c5, setores: s3 });
  assert.strictEqual(cl.porId.h0, "etapa"); assert.strictEqual(cl.porId.h1, "direto"); assert.strictEqual(cl.porId.h2, "direto");
  var hd = S.hallsDiretoNoDia({ cadeia: c5, setores: s3 }, D);
  assert.strictEqual(hd.etapa, 1); assert.strictEqual(hd.direto, 2);
  var lin = S.linhasPainel(s3[D], f3[D], {}, { cadeia: c5, fechamento: f3, setores: s3, dia: D });
  var la = lin.filter(function (x) { return x.id === "acabamento"; })[0], lf = lin.filter(function (x) { return x.id === "fechamento"; })[0];
  assert.strictEqual(la.hallsDireto, 2); assert.strictEqual(la.hallsEtapa, 1); assert.strictEqual(lf.halls, 1);
  console.log("setor-calc (cadeia fechado → acabado → revisado): ok");
})();

/* ---- correções de quantidade (ajustes) · 09/12 ---- */
(function () {
  var D = "2026-12-09", T0 = Date.UTC(2026, 11, 9, 13, 0, 0);
  function ev(setor, tipo, un, i, extra) { var e = { uid: "u", nome: "N", setor: setor, tipo: tipo, unidade: un, qtd: 1, obraId: "o1", obra: "OBRA X", ts: T0 + i * 1000 }; if (extra) Object.keys(extra).forEach(function (k) { e[k] = extra[k]; }); return e; }
  var fech = {}, sets = {}, i = 0;
  fech[D] = {}; sets[D] = {};
  for (i = 0; i < 10; i++) fech[D]["f" + i] = { equipe: "L", unidade: "apartamento", qtd: 1, obraId: "o1", obra: "OBRA X", ts: T0 + i };
  for (i = 0; i < 8; i++) sets[D]["a" + i] = ev("acabamento", "unidade", "laje", i);
  for (i = 0; i < 8; i++) sets[D]["q" + i] = ev("qualidade", "inspecao", "laje", i + 100, { retrabalho: false, erros: 0 });
  var base = S.cadeiaPorObra({ fechamento: fech, setores: sets, cadastro: {} });
  var o = base.obras[0];
  assert.strictEqual(o.fechado.apto, 10); assert.strictEqual(o.acabado.apto, 8); assert.strictEqual(o.revisado.apto, 8);
  assert.strictEqual(S.validarEtapa(base, "qualidade", "OBRA X", "laje", 1, "o1").ok, false, "travado: avaliados = acabados");
  // acabado real era 10: corrige acabado +2 e libera a qualidade
  var v = S.validarCorrecao(o, { acabado: { apto: 10, hall: 0 }, revisado: { apto: 8, hall: 0 } });
  assert.ok(v.ok); assert.strictEqual(v.mudancas.length, 1); assert.strictEqual(v.mudancas[0].delta, 2);
  var regs = S.montarAjustes(o, v.mudancas, { uid: "g", nome: "Giselle", ts: T0 + 5000, motivo: "Acabamento esqueceu de lançar", lote: "L1" });
  assert.strictEqual(regs[0].antes, 8); assert.strictEqual(regs[0].depois, 10); assert.strictEqual(regs[0].delta, 2); assert.strictEqual(regs[0].etapa, "acabado");
  var aj = {}; aj[D] = { x1: regs[0] };
  var c2 = S.cadeiaPorObra({ fechamento: fech, setores: sets, cadastro: {}, ajustes: aj });
  assert.strictEqual(c2.obras[0].acabado.apto, 10); assert.strictEqual(c2.obras[0].ajustado.acabado.apto, 2);
  assert.strictEqual(S.validarEtapa(c2, "qualidade", "OBRA X", "laje", 2, "o1").ok, true, "destravou");
  // revisado lançado a mais: corrige para baixo; nunca negativo
  var v2 = S.validarCorrecao(c2.obras[0], { acabado: { apto: 10, hall: 0 }, revisado: { apto: 6, hall: 0 } });
  assert.ok(v2.ok); assert.strictEqual(v2.mudancas[0].delta, -2);
  assert.ok(!S.validarCorrecao(c2.obras[0], { acabado: { apto: 10, hall: 0 }, revisado: { apto: -1, hall: 0 } }).ok, "negativo barrado");
  assert.ok(!S.validarCorrecao(c2.obras[0], { acabado: { apto: 10, hall: 0 }, revisado: { apto: 1.5, hall: 0 } }).ok, "fracionado barrado");
  assert.ok(!S.validarCorrecao(c2.obras[0], { acabado: { apto: 10, hall: 0 }, revisado: { apto: 11, hall: 0 } }).ok, "avaliado > acabado barrado");
  assert.ok(!S.validarCorrecao(c2.obras[0], { acabado: { apto: 11, hall: 0 }, revisado: { apto: 8, hall: 0 } }).ok, "acabado > fechado barrado");
  assert.ok(!S.validarCorrecao(c2.obras[0], { acabado: { apto: 10, hall: 0 }, revisado: { apto: 8, hall: 0 } }).ok, "sem mudança barrado");
  // hall: acabado livre (hall direto), avaliado ≤ acabado
  assert.ok(S.validarCorrecao(c2.obras[0], { acabado: { apto: 10, hall: 3 }, revisado: { apto: 8, hall: 2 } }).ok);
  assert.ok(!S.validarCorrecao(c2.obras[0], { acabado: { apto: 10, hall: 1 }, revisado: { apto: 8, hall: 2 } }).ok);
  // ajuste que levaria abaixo de zero (ex.: eventos antigos fora da janela) é travado em 0
  var aj2 = {}; aj2[D] = { z: { uid: "g", nome: "G", ts: T0, obraId: "o1", obra: "OBRA X", etapa: "revisado", unidade: "hall", antes: 0, depois: 0, delta: -5, motivo: "teste" } };
  var c3 = S.cadeiaPorObra({ fechamento: fech, setores: sets, cadastro: {}, ajustes: aj2 });
  assert.strictEqual(c3.obras[0].revisado.hall, 0);
  // registros malformados são ignorados
  assert.strictEqual(S.ajustesValidos({ a: { ts: 1, etapa: "outra", unidade: "apto", delta: 1 }, b: { ts: 1, etapa: "acabado", unidade: "apto", delta: 0 } }).length, 0);
  // ajuste em obra pelo nome (sem obraId igual) cai na mesma obra
  var aj3 = {}; aj3[D] = { y: { uid: "g", nome: "G", ts: T0 + 9, obraId: "digitada-obrax", obra: "Obra X", etapa: "revisado", unidade: "apto", antes: 8, depois: 7, delta: -1, motivo: "lancei errado" } };
  var c4 = S.cadeiaPorObra({ fechamento: fech, setores: sets, cadastro: {}, ajustes: aj3 });
  assert.strictEqual(c4.obras.length, 1); assert.strictEqual(c4.obras[0].revisado.apto, 7);
  // qualidade lista obra que só tem avaliados (para poder corrigir)
  var gq = S.listaGuiada(c4, "qualidade"); assert.ok(gq.length === 1);
  console.log("setor-calc (correção de quantidade): ok");
})();

/* ---- fechado corrigido pela diretoria + correções no hall direto · 09/12 tarde ---- */
(function () {
  var D = "2026-12-09", T0 = Date.UTC(2026, 11, 9, 13, 0, 0);
  function ev(setor, tipo, un, i) { return { uid: "u", nome: "N", setor: setor, tipo: tipo, unidade: un, qtd: 1, obraId: "o1", obra: "OBRA X", ts: T0 + i * 1000 }; }
  var fech = {}, sets = {}, i;
  fech[D] = {}; sets[D] = {};
  for (i = 0; i < 5; i++) fech[D]["f" + i] = { equipe: "L", unidade: "apartamento", qtd: 1, obraId: "o1", obra: "OBRA X", ts: T0 + i };
  for (i = 0; i < 5; i++) sets[D]["a" + i] = ev("acabamento", "unidade", "laje", i);
  for (i = 0; i < 3; i++) fech[D]["fh" + i] = { equipe: "L", unidade: "hall", qtd: 1, obraId: "o1", obra: "OBRA X", ts: T0 + i };
  for (i = 0; i < 5; i++) sets[D]["ah" + i] = ev("acabamento", "unidade", "hall", 50 + i);
  var c = S.cadeiaPorObra({ fechamento: fech, setores: sets, cadastro: {} });
  var o = c.obras[0];
  assert.strictEqual(o.fechado.apto, 5); assert.strictEqual(o.hallDireto, 2);
  // sem permissão de fechado: o fechado do "novo" é ignorado
  var v0 = S.validarCorrecao(o, { fechado: { apto: 9, hall: 3 }, acabado: { apto: 5, hall: 5 }, revisado: { apto: 0, hall: 0 } });
  assert.ok(!v0.ok && /Nenhuma quantidade/.test(v0.erros[0]), "qualidade não altera fechado");
  // diretoria aumenta fechado
  var v1 = S.validarCorrecao(o, { fechado: { apto: 8, hall: 3 }, acabado: { apto: 5, hall: 5 }, revisado: { apto: 0, hall: 0 } }, { fechado: true });
  assert.ok(v1.ok); assert.strictEqual(v1.mudancas.length, 1); assert.strictEqual(v1.mudancas[0].etapa, "fechado");
  // diretoria baixa fechado abaixo dos acabados: barrado
  var v2 = S.validarCorrecao(o, { fechado: { apto: 3, hall: 3 }, acabado: { apto: 5, hall: 5 }, revisado: { apto: 0, hall: 0 } }, { fechado: true });
  assert.ok(!v2.ok && /abaixo dos acabados/.test(v2.erros.join(" ")));
  // baixa os dois juntos: ok
  assert.ok(S.validarCorrecao(o, { fechado: { apto: 3, hall: 3 }, acabado: { apto: 3, hall: 5 }, revisado: { apto: 0, hall: 0 } }, { fechado: true }).ok);
  // negativo
  assert.ok(!S.validarCorrecao(o, { fechado: { apto: -1, hall: 3 }, acabado: { apto: 5, hall: 5 }, revisado: { apto: 0, hall: 0 } }, { fechado: true }).ok);
  // planejado limita aumento do fechado
  var cp = S.cadeiaPorObra({ fechamento: fech, setores: sets, cadastro: { o1: { nome: "OBRA X", qtd: 6 } } });
  assert.ok(!S.validarCorrecao(cp.obras[0], { fechado: { apto: 7, hall: 3 }, acabado: { apto: 5, hall: 5 }, revisado: { apto: 0, hall: 0 } }, { fechado: true }).ok, "fechado acima do planejado");
  assert.ok(S.validarCorrecao(cp.obras[0], { fechado: { apto: 6, hall: 3 }, acabado: { apto: 5, hall: 5 }, revisado: { apto: 0, hall: 0 } }, { fechado: true }).ok);
  // cadeia soma correção de fechado
  var aj = {}; aj[D] = { z: { uid: "m", nome: "M", ts: T0 + 9000, obraId: "o1", obra: "OBRA X", etapa: "fechado", unidade: "hall", antes: 3, depois: 5, delta: 2, motivo: "faltou lançar" } };
  var c2 = S.cadeiaPorObra({ fechamento: fech, setores: sets, cadastro: {}, ajustes: aj });
  assert.strictEqual(c2.obras[0].fechado.hall, 5); assert.strictEqual(c2.obras[0].hallDireto, 0, "hall direto some quando o fechado é corrigido para cima");
  var cl = S.classificarHallsAcabamento({ cadeia: c2, fechamento: fech, setores: sets, ajustes: aj });
  assert.strictEqual(cl.porDia[D].direto, 0); assert.strictEqual(cl.porDia[D].etapa, 5);
  // correção de hall acabado entra na fila de hall direto
  var aj2 = {}; aj2[D] = { y: { uid: "g", nome: "G", ts: T0 + 99000, obraId: "o1", obra: "OBRA X", etapa: "acabado", unidade: "hall", antes: 5, depois: 7, delta: 2, motivo: "esqueceu" } };
  var c3 = S.cadeiaPorObra({ fechamento: fech, setores: sets, cadastro: {}, ajustes: aj2 });
  assert.strictEqual(c3.obras[0].hallDireto, 4);
  var cl2 = S.classificarHallsAcabamento({ cadeia: c3, fechamento: fech, setores: sets, ajustes: aj2 });
  assert.strictEqual(cl2.porDia[D].direto, 4); assert.strictEqual(cl2.porDia[D].corrDireto, 2); assert.strictEqual(cl2.porDia[D].etapa, 3);
  // correção negativa tira os últimos
  var aj3 = {}; aj3[D] = { w: { uid: "g", nome: "G", ts: T0 + 99000, obraId: "o1", obra: "OBRA X", etapa: "acabado", unidade: "hall", antes: 5, depois: 2, delta: -3, motivo: "a mais" } };
  var c4 = S.cadeiaPorObra({ fechamento: fech, setores: sets, cadastro: {}, ajustes: aj3 });
  var cl3 = S.classificarHallsAcabamento({ cadeia: c4, fechamento: fech, setores: sets, ajustes: aj3 });
  assert.strictEqual(cl3.porDia[D].etapa, 2); assert.strictEqual(cl3.porDia[D].direto, 0);
  // correções do dia por etapa
  var cd = S.correcoesDoDia(aj, D);
  assert.strictEqual(cd.fechado.hall, 2); assert.strictEqual(cd.n, 1);
  assert.strictEqual(S.textoCorrecoes(cd.fechado), "Correções: +2 halls");
  assert.strictEqual(S.textoCorrecoes({ apto: -1, hall: 0 }), "Correções: −1 imóvel");
  var lp = S.linhasPainel(sets[D], fech[D], {}, { cadeia: c2, fechamento: fech, setores: sets, dia: D, ajustes: aj });
  assert.strictEqual(lp.filter(function (x) { return x.id === "fechamento"; })[0].corr.hall, 2);
  console.log("setor-calc (fechado pela diretoria + hall direto com correções): ok");
})();
