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
console.log("setor-calc: ok");
