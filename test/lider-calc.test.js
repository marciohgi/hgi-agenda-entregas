var assert = require("assert");
var L = require("../js/lider-calc.js");
var t0 = Date.UTC(2026, 11, 2, 14, 0, 0); // 11h em SP
assert.strictEqual(L.diaSP(t0), "2026-12-02");
assert.strictEqual(L.diaSP(Date.UTC(2026, 11, 3, 2, 30)), "2026-12-02"); // 23h30 em SP ainda é dia 02
var porDia = {
  "2026-12-01": { a: { obraId: "X", equipe: "Abner", qtd: 1, unidade: "apartamento", ts: 1 } },
  "2026-12-02": {
    b: { obraId: "X", equipe: "Abner", qtd: 1, unidade: "apartamento", ts: 3 },
    c: { obraId: "X", equipe: "Fabi", qtd: 1, unidade: "hall", ts: 5 },
    d: { obraId: "Y", equipe: "Jonas", qtd: 1, unidade: "apartamento", ts: 4 },
    z: { obraId: "Y", equipe: "Jonas", qtd: 0, unidade: "apartamento", ts: 9 }
  },
  "2026-11-29": { e: { obraId: "X", equipe: "Abner", qtd: 1, unidade: "apartamento", ts: 0 } }
};
var m = L.somar(porDia, "2026-11-30", "2026-12-06");
assert.strictEqual(m.X.aptos, 2);
assert.strictEqual(m.X.halls, 1);
assert.strictEqual(m.X.porEquipe.Abner.aptos, 2);
assert.strictEqual(m.Y.aptos, 1);
assert.strictEqual(m.X.ultimoTs, 5);
var r = L.resumoDia(porDia["2026-12-02"], "X");
assert.strictEqual(r.total, 3);
assert.strictEqual(r.naObra, 2);
assert.strictEqual(r.ultimo.id, "c");
assert.strictEqual(r.hallsNaObra, 1);
assert.strictEqual(r.aptosNaObra, 1);
assert.strictEqual(L.equipeChecklist("Fabielly"), "Fabi");
assert.strictEqual(L.equipeChecklist("Jhonas"), "Jonas");
assert.strictEqual(L.equipeChecklist("Abiner"), "Abner");
assert.strictEqual(L.equipeChecklist("Abimael"), "Abimael");
assert.strictEqual(L.equipeChecklist("Fabi"), "Fabi");
assert.strictEqual(L.equipeChecklist("Abner"), "Abner");
var misturado = { a: { obraId: "X", equipe: "Fabielly", qtd: 1, unidade: "apartamento", ts: 1 }, b: { obraId: "X", equipe: "Fabi", qtd: 1, unidade: "apartamento", ts: 2 } };
var sm = L.somar({ "2026-12-02": misturado }, "2026-12-02", "2026-12-02");
assert.strictEqual(sm.X.aptos, 2);
assert.strictEqual(sm.X.porEquipeChecklist.Fabi.aptos, 2);
assert.strictEqual(L.fmtHojeObra(r), "Hoje nesta obra: 1 hall · 1 apartamento");
assert.strictEqual(L.podeDesfazer({ id: "c", ts: 1000 }, 20000), true);
assert.strictEqual(L.podeDesfazer({ id: "c", ts: 1000 }, 40000), false);
assert.strictEqual(L.podeDesfazer(null, 1), false);
assert.strictEqual(L.rotuloUnidade("hall", 2), "halls");
var ob = L.obrasParaLideres([{ id: "-Nabc", nome: "AORB", qtd: 24, dataPrevista: "2026-12-01", grupo: "Hoje e atrasadas", atrasada: true }, { id: "a/b", nome: "x" }]);
assert.deepStrictEqual(Object.keys(ob), ["-Nabc"]);
assert.strictEqual(ob["-Nabc"].qtd, 24);
var ag = L.agruparEventos({
  a: { equipe: "Abiner", obraId: "S", obra: "SMART", qtd: 1, unidade: "hall", ts: 20, uid: "u" },
  b: { equipe: "Abiner", obraId: "S", obra: "SMART", qtd: 1, unidade: "apartamento", ts: 10, uid: "u" },
  c: { equipe: "Fabielly", obraId: "A", obra: "AORB", qtd: 1, unidade: "hall", ts: 5, uid: "v" }
});
assert.strictEqual(ag.length, 2);
assert.strictEqual(ag[0].equipe, "Abiner");
assert.strictEqual(ag[0].itens[0].halls.length, 1);
assert.strictEqual(ag[0].itens[0].aptos[0].id, "b");
assert.strictEqual(ag[1].equipe, "Fabielly");
var agora = Date.UTC(2026, 11, 2, 17, 0, 0);
assert.strictEqual(L.tsDoDia("2026-12-02", agora), agora);
assert.strictEqual(L.tsDoDia("2026-12-01", agora), new Date("2026-12-01T12:00:00-03:00").getTime());
/* ---- relatório por líder ---- */
assert.deepStrictEqual(L.semanaDe("2026-12-02"), ["2026-11-30","2026-12-01","2026-12-02","2026-12-03","2026-12-04","2026-12-05","2026-12-06"]);
assert.strictEqual(L.semanaDe("2026-12-06")[0], "2026-11-30");
var T = function (h, m, s) { return Date.UTC(2026, 11, 2, h + 3, m, s || 0); }; /* hora de SP */
assert.strictEqual(L.horaDecimalSP(T(14, 30, 0)), 14.5);
var r0 = L.ritmo([T(9, 0), T(9, 0, 5)]);
assert.strictEqual(r0.porHora, null); /* menos de 10 min */
var r1 = L.ritmo([T(9, 0), T(9, 30), T(10, 0)]);
assert.strictEqual(r1.intervaloMs, 30 * 60000);
assert.strictEqual(r1.porHora, 2);
assert.strictEqual(L.ritmo([T(9, 0)]).porHora, null);
assert.strictEqual(L.ritmo([]).n, 0);
var evsD = {
  a: { equipe: "Abiner", obra: "S", obraId: "s", qtd: 1, unidade: "hall", ts: T(9, 0) },
  b: { equipe: "Abiner", obra: "S", obraId: "s", qtd: 1, unidade: "apartamento", ts: T(10, 0) },
  c: { equipe: "Abiner", obra: "T", obraId: "t", qtd: 1, unidade: "apartamento", ts: T(11, 0) },
  d: { equipe: "Teste", obra: "S", obraId: "s", qtd: 1, unidade: "hall", ts: T(8, 0) }
};
var rd = L.relatorioDia(evsD, ["Fabielly", "Abiner"]);
assert.strictEqual(rd.length, 3);
assert.strictEqual(rd[0].equipe, "Fabielly"); assert.strictEqual(rd[0].total, 0); assert.strictEqual(rd[0].primeiro, null);
assert.strictEqual(rd[1].total, 3); assert.strictEqual(rd[1].halls, 1); assert.strictEqual(rd[1].aptos, 2);
assert.strictEqual(rd[1].ultimoObra, "T"); assert.strictEqual(rd[1].porHora, 1);
assert.strictEqual(rd[2].equipe, "Teste");
var pd = { "2026-11-30": { a: { equipe: "Abiner", qtd: 1, unidade: "hall", ts: 1 }, b: { equipe: "Abiner", qtd: 1, unidade: "apartamento", ts: 2 } }, "2026-12-02": { c: { equipe: "Abiner", qtd: 1, unidade: "apartamento", ts: 3 } } };
var tsm = L.totaisSemana(pd, L.semanaDe("2026-12-02"), ["Abiner", "Fabielly"]);
assert.strictEqual(tsm.Abiner["2026-11-30"].total, 2);
var ms = L.mediaSemana(tsm.Abiner, "todos");
assert.strictEqual(ms.total, 3); assert.strictEqual(ms.dias, 2); assert.strictEqual(ms.media, 1.5);
assert.strictEqual(L.mediaSemana(tsm.Fabielly, "todos").media, null);
assert.strictEqual(L.mediaSemana(tsm.Abiner, "hall").total, 1);
var acu = L.acumuladoPorHora(L.listaLancamentos(evsD).filter(function (x) { return x.equipe === "Abiner"; }).map(function (x) { return { ts: x.ts, unidade: x.unidade, qtd: x.qtd }; }), 8, 12, "todos");
assert.deepStrictEqual(acu.valores, [0, 1, 2, 3, 3]);
var acuH = L.acumuladoPorHora([{ ts: T(9, 0), unidade: "hall", qtd: 1 }, { ts: T(10, 0), unidade: "apartamento", qtd: 1 }], 8, 11, "hall");
assert.deepStrictEqual(acuH.valores, [0, 1, 1, 1]);
var ll = L.listaLancamentos(evsD, { a: "ajuste manual" });
assert.strictEqual(ll[0].id, "c"); assert.strictEqual(ll[ll.length - 1].id, "d");
assert.strictEqual(ll.filter(function (x) { return x.id === "a"; })[0].marca, "ajuste manual");
assert.strictEqual(L.csvLinha(["a;b", 'c"d', "e"]), '"a;b";"c""d";e');
console.log("lider-calc: ok");
