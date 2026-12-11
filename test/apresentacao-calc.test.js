var assert = require("assert");
var P = require("../js/apresentacao-calc.js");
var hoje = "2026-12-11"; // sexta
function semNaN(o, caminho) {
  if (typeof o === "number") assert.ok(isFinite(o), "NaN/Infinity em " + caminho);
  else if (o && typeof o === "object") Object.keys(o).forEach(function (k) { semNaN(o[k], caminho + "." + k); });
}

// ---- datas e períodos
assert.strictEqual(P.somar("2026-12-31", 1), "2027-01-01");
assert.strictEqual(P.ehUtil("2026-12-11"), true);
assert.strictEqual(P.ehUtil("2026-12-12"), false); // sábado
assert.strictEqual(P.ehUtil("2026-12-24"), false); // recesso de fim de ano
var p7 = P.periodo("7", hoje), pm = P.periodo("mes", hoje);
assert.strictEqual(p7.fim, hoje); assert.strictEqual(p7.ini, "2026-12-05");
assert.strictEqual(pm.ini, "2026-12-01");

// ---- tudo vazio: nunca NaN, nunca quebra
["7", "15", "30", "mes"].forEach(function (id) {
  var per = P.periodo(id, hoje);
  var e = P.estoque({}, {}, per, hoje), f = P.fabrica({}, {}, {}, per, hoje, {}), a = P.agenda({}, per, hoje);
  semNaN(e, "estoque"); semNaN(f, "fabrica"); semNaN(a, "agenda");
  assert.ok(e.serie.length > 0 && f.serie.length > 0 && a.serie.length > 0);
  assert.strictEqual(e.kpi.itens, 0);
  assert.strictEqual(f.kpi.fechMes, 0);
  assert.strictEqual(a.kpi.concluidosMes, 0);
  semNaN(P.geral(e, f, a, per, hoje), "geral");
});
semNaN(P.estoque(null, null, pm, hoje), "estoque-null");
semNaN(P.fabrica(null, null, null, pm, hoje, null), "fabrica-null");
semNaN(P.agenda(null, pm, hoje), "agenda-null");

// ---- estoque: entrada e saída no mesmo dia geram OHLC coerente
var D = function (d, h) { return Date.UTC(2026, 11, d, h + 3, 0, 0); }; // hora de Brasília
var itens = { "100": { codigo: "100", produto: "CABO", categoria: "Elétrico", unidade: "m", criadoEm: D(1, 8) } };
var movs = {
  a: { tipo: "entrada", codigo: "100", qtd: 100, em: D(8, 9), valorUnitarioTxt: "2,00", valorUnitario: 2, responsavelNome: "x" },
  b: { tipo: "saida", codigo: "100", qtd: 40, em: D(8, 15), obra: "OBRA X", responsavelNome: "x" }
};
var e = P.estoque(itens, movs, pm, hoje);
semNaN(e, "estoque");
var d8 = e.serie.filter(function (s) { return s.dia === "2026-12-08"; })[0];
assert.ok(d8 && d8.h >= d8.l && d8.h >= d8.o && d8.h >= d8.c && d8.l <= d8.o && d8.l <= d8.c, "OHLC coerente");
assert.strictEqual(Math.round(d8.c), 120); // 60 m x R$ 2,00
assert.strictEqual(e.kpi.itens, 1);
assert.ok(Math.abs(e.kpi.valor - 120) < 0.01);
var dFut = e.serie.filter(function (s) { return s.dia === "2026-12-20"; })[0];
assert.ok(dFut && dFut.futuro === true);

// ---- agenda: concluídos, em aberto e atrasados
var ent = {
  1: { nome: "A", data: "2026-12-03", qtd: 10, statusCodigo: "concluido", status: "concluído", tipo: "eletrica" },
  2: { nome: "B", data: "2026-12-09", qtd: 20, statusCodigo: "andamento", status: "em andamento", tipo: "eletrica" },
  3: { nome: "C", data: "2026-12-15", qtd: 5, statusCodigo: "andamento", status: "em andamento", tipo: "eletrica" }
};
var a = P.agenda(ent, pm, hoje);
semNaN(a, "agenda");
assert.strictEqual(a.kpi.concluidosMes, 10);
assert.strictEqual(a.kpi.programadosMes, 35);
assert.strictEqual(a.kpi.emAberto, 25);
assert.strictEqual(a.kpi.atrasados, 20);
assert.strictEqual(a.kpi.obrasAtrasadas, 1);
assert.ok(a.proximas.length <= 8);

// ---- fábrica: fechamento por dia, hoje parcial, sem nomes de pessoas no resultado
var T = function (d, h) { return Date.UTC(2026, 11, d, h + 3, 0, 0); };
var lid = {
  "2026-12-10": { e1: { equipe: "Fulano", obra: "OBRA X", qtd: 30, ts: T(10, 10), uid: "u1", unidade: "apartamento" }, e2: { equipe: "Beltrano", obra: "OBRA Y", qtd: 12, ts: T(10, 11), uid: "u2", unidade: "apartamento" } },
  "2026-12-11": { e3: { equipe: "Fulano", obra: "OBRA X", qtd: 4, ts: T(11, 8), uid: "u1", unidade: "apartamento" } }
};
var f = P.fabrica(lid, {}, {}, pm, hoje, {});
semNaN(f, "fabrica");
var dia10 = f.serie.filter(function (s) { return s.dia === "2026-12-10"; })[0];
assert.strictEqual(dia10.fech, 42);
assert.strictEqual(f.kpi.hoje, 4);
assert.strictEqual(f.kpi.fechMes, 46);
assert.strictEqual(f.meta, 50);
assert.ok(!/Fulano|Beltrano|u1|u2/.test(JSON.stringify(f)), "a Fábrica não expõe pessoas/equipes");
var dFutF = f.serie.filter(function (s) { return s.dia === "2026-12-14"; })[0];
assert.ok(dFutF && dFutF.futuro === true);
console.log("apresentacao-calc.test.js ok");
