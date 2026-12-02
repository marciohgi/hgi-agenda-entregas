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
  { id: "a", tipo: "inicio", obraKey: "k", obra: "K", equipe: "Adler", ts: T(8, 0, 0) },
  { id: "b", tipo: "concluido", obraKey: "k", obra: "K", equipe: "Adler", ts: T(8, 20, 0) },
  { id: "c", tipo: "inicio", obraKey: "k", obra: "K", equipe: "Adler", ts: T(13, 0, 0) },
  { id: "d", tipo: "concluido", obraKey: "k", obra: "K", equipe: "Adler", ts: T(13, 15, 0) }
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
