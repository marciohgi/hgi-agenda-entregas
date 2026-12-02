"use strict";
var assert = require("assert");
var c = require("../js/checklist-calc.js");
var T = function (h, m, s) { return new Date(2026, 11, 2, h, m, s).getTime(); };
var ev = [
  { id: "1", tipo: "inicio", obraKey: "a:x", obra: "OBRA X", equipe: "Fabi", ts: T(8, 0, 0) },
  { id: "2", tipo: "concluido", obraKey: "a:x", obra: "OBRA X", equipe: "Fabi", ts: T(8, 30, 0) },   // 30 min
  { id: "3", tipo: "concluido", obraKey: "a:x", obra: "OBRA X", equipe: "Fabi", ts: T(9, 0, 30) },   // 30m30s
  { id: "4", tipo: "concluido", obraKey: "a:x", obra: "OBRA X", equipe: "Jonas", ts: T(9, 5, 0) },   // sem início
  { id: "5", tipo: "inicio", obraKey: "a:x", obra: "OBRA X", equipe: "Jonas", ts: T(9, 10, 0) },
  { id: "6", tipo: "concluido", obraKey: "a:x", obra: "OBRA X", equipe: "Jonas", ts: T(9, 40, 0) },  // 30 min
  { id: "7", tipo: "concluido", obraKey: "m:y", obra: "Y", equipe: "Fabi", ts: T(10, 0, 0) }          // outra obra: sem início
];
var r = c.calcular(ev);
assert.strictEqual(r.porId["2"].ms, 30 * 60000);
assert.strictEqual(r.porId["3"].ms, 30 * 60000 + 30000);
assert.strictEqual(r.porId["4"].semInicio, true);
assert.strictEqual(r.porId["6"].ms, 30 * 60000);
assert.strictEqual(r.porId["7"].semInicio, true);
var x = r.obras[0];
assert.strictEqual(x.aptos, 4); assert.strictEqual(x.comTempo, 3); assert.strictEqual(x.semTempo, 1);
assert.strictEqual(x.ms, 90 * 60000 + 30000);
assert.strictEqual(c.fmtDur(x.media), "00:30:10");
assert.strictEqual(r.obras[1].media, null);
assert.strictEqual(r.total.aptos, 5);
assert.strictEqual(c.fmtDur(3661000), "01:01:01");
// pausa: novo início zera a referência
var p = c.calcular([
  { id: "a", tipo: "inicio", obraKey: "k", obra: "K", equipe: "Abner", ts: T(8, 0, 0) },
  { id: "b", tipo: "concluido", obraKey: "k", obra: "K", equipe: "Abner", ts: T(8, 20, 0) },
  { id: "c", tipo: "inicio", obraKey: "k", obra: "K", equipe: "Abner", ts: T(13, 0, 0) },
  { id: "d", tipo: "concluido", obraKey: "k", obra: "K", equipe: "Abner", ts: T(13, 15, 0) }
]);
assert.strictEqual(p.obras[0].ms, 35 * 60000);
// remover registro recalcula
var q = c.calcular(ev.filter(function (e) { return e.id !== "2"; }));
assert.strictEqual(q.porId["3"].ms, 60 * 60000 + 30000);
// csv
var s = c.csv("2026-12-02", ev, r);
assert.ok(s.indexOf("RESUMO POR OBRA") > 0 && s.indexOf("00:30:10") > 0);
assert.ok(c.csv("2026-12-02", [{ id: "z", tipo: "concluido", obraKey: "m:1", obra: "=CMD()", equipe: "Fabi", ts: T(8, 0, 0) }], c.calcular([{ id: "z", tipo: "concluido", obraKey: "m:1", obra: "=CMD()", equipe: "Fabi", ts: T(8, 0, 0) }])).indexOf("'=CMD()") > 0);
console.log("checklist-calc: ok");

// registro antigo sem status = concluído; campo regiao ignorado
assert.strictEqual(c.statusDe(ev[1]), "concluido");
assert.strictEqual(c.fracDe(ev[1]), 1);
assert.strictEqual(r.obras[0].concluidos, 4);
assert.strictEqual(r.obras[0].parciais, 0);
assert.strictEqual(r.obras[0].eq, 4);
assert.ok(s.indexOf("Data e hora;Tipo;Obra;Equipe;Status") >= 0);
assert.ok(s.indexOf("02/12/2026 08:30:00") >= 0);
assert.ok(s.indexOf("Região") < 0);
assert.ok(s.indexOf("Equivalente") > 0);
// parcial 50%: entra no somatório e na média por equivalente
var evP = [
  { id: "1", tipo: "inicio", obraKey: "a:x", obra: "X", equipe: "Fabi", ts: T(8, 0, 0), regiao: "Região 1" },
  { id: "2", tipo: "concluido", obraKey: "a:x", obra: "X", equipe: "Fabi", ts: T(8, 30, 0), regiao: "Região 1" },
  { id: "3", tipo: "concluido", obraKey: "a:x", obra: "X", equipe: "Fabi", status: "parcial", pct: 50, ts: T(9, 0, 0) }
];
var rp = c.calcular(evP);
assert.strictEqual(rp.porId["2"].status, "concluido");
assert.strictEqual(rp.porId["3"].status, "parcial");
assert.strictEqual(rp.porId["3"].eq, 0.5);
assert.strictEqual(rp.obras[0].concluidos, 1);
assert.strictEqual(rp.obras[0].parciais, 1);
assert.strictEqual(rp.obras[0].eq, 1.5);
assert.strictEqual(rp.obras[0].ms, 60 * 60000);
assert.strictEqual(c.fmtDur(rp.obras[0].media), "00:40:00");
assert.strictEqual(c.pctDe({ tipo: "concluido", status: "parcial" }), 50);
assert.strictEqual(c.pctDe({ tipo: "concluido", status: "parcial", pct: 0 }), 1);
var sp = c.csv("2026-12-02", evP, rp);
assert.ok(sp.indexOf("Parcial") > 0 && sp.indexOf("50%") > 0 && sp.indexOf("0,5") > 0);
assert.ok(sp.indexOf("Região") < 0);
var md = c.mediaDia([
  { incluir: true, plan: 40, feitos: 19.5, concluidos: 19, parciais: 1 },
  { incluir: true, plan: 24, feitos: 0, concluidos: 0, parciais: 0 }
]);
assert.strictEqual(md.feitos, 19.5);
assert.strictEqual(md.plan, 64);
assert.strictEqual(md.pct, 30.5);
assert.strictEqual(md.concluidos, 19);
assert.strictEqual(md.parciais, 1);
console.log("checklist-calc: ok (parcial + compatibilidade)");


assert.strictEqual(c.dataHoraLocal(T(8, 30, 0), "2026-12-02"), "02/12/2026 08:30:00");
assert.strictEqual(c.dataHoraLocal(null, "2026-12-02"), "02/12/2026");
assert.strictEqual(c.dataHoraLocal("x", "2026-12-02"), "02/12/2026");
console.log("checklist-calc: ok (data e hora)");

// registro antigo com a grafia anterior do nome da equipe é lido e contado como Abner (sem apagar o campo)
var NOME_ANTIGO = "Ad" + "ler";
var evA = [
  { id: "1", tipo: "inicio", obraKey: "k", obra: "K", equipe: NOME_ANTIGO, ts: T(8, 0, 0) },
  { id: "2", tipo: "concluido", obraKey: "k", obra: "K", equipe: NOME_ANTIGO, ts: T(8, 20, 0) },
  { id: "3", tipo: "concluido", obraKey: "k", obra: "K", equipe: "Abner", ts: T(8, 40, 0) }
];
var ra = c.calcular(evA);
assert.strictEqual(c.equipeDe({ equipe: NOME_ANTIGO }), "Abner");
assert.strictEqual(ra.obras[0].equipes.length, 1);
assert.strictEqual(ra.obras[0].equipes[0].equipe, "Abner");
assert.strictEqual(ra.obras[0].equipes[0].aptos, 2);
assert.strictEqual(ra.obras[0].ms, 40 * 60000);
assert.ok(c.csv("2026-12-02", evA, ra).indexOf(NOME_ANTIGO) < 0);
assert.ok(c.csv("2026-12-02", evA, ra).indexOf("Abner") > 0);
console.log("checklist-calc: ok (equipe antiga lida como Abner)");
