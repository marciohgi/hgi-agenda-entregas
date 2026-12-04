const assert = require("assert");
const A = require("../js/almox-calc.js");
const itens = {
  "12345678": { codigo: "12345678", produto: "Fio 2,5mm", marca: "Sil", unidade: "m", categoria: "Elétrico" },
  "87654321": { codigo: "87654321", produto: "Disjuntor 20A", marca: "Steck", unidade: "un", categoria: "QDC" }
};
const t0 = Date.UTC(2026, 11, 4, 11, 0); // 08:00 SP
const movs = {
  a: { tipo: "entrada", codigo: "12345678", qtd: 100, em: t0, fornecedor: "Forn A", obra: "", responsavelNome: "Camila" },
  b: { tipo: "saida", codigo: "12345678", qtd: 30.5, em: t0 + 60000, obra: "AORB", responsavelNome: "Camila" },
  c: { tipo: "entrada", codigo: "87654321", qtd: 10, em: t0 + 120000, fornecedor: "Forn B", responsavelNome: "Camila" },
  d: { tipo: "saida", codigo: "87654321", qtd: 4, em: Date.UTC(2026, 11, 5, 2, 30), obra: "Smart 36 Torre C", responsavelNome: "Camila" }
};
const ex = A.extrato(itens, movs);
assert.deepStrictEqual(ex.map(m => m.saldoApos), [100, 69.5, 10, 6]);
assert.strictEqual(ex[1].produto, "Fio 2,5mm");
const s = A.saldos(itens, movs);
assert.strictEqual(s["12345678"].saldo, 69.5);
assert.strictEqual(s["87654321"].entradas, 10);
assert.strictEqual(s["87654321"].saidas, 4);
// 02:30 UTC de 05/12 = 23:30 de 04/12 em São Paulo
assert.strictEqual(A.diaSP(movs.d.em), "2026-12-04");
assert.strictEqual(A.dataHoraSP(movs.d.em), "04/12/2026 23:30");
assert.strictEqual(A.filtrar(ex, { de: "2026-12-04", ate: "2026-12-04" }).length, 4);
assert.strictEqual(A.filtrar(ex, { obra: "aorb" }).length, 1);
assert.strictEqual(A.filtrar(ex, { tipo: "entrada" }).length, 2);
assert.strictEqual(A.filtrar(ex, { busca: "steck torre" }).length, 1);
assert.strictEqual(A.filtrar(ex, { marca: "SIL" }).length, 2);
assert.strictEqual(A.acharItem(itens, " fio 2,5MM ", "sil", "M").codigo, "12345678");
assert.strictEqual(A.acharItem(itens, "Fio 2,5mm", "Outra", "m"), null);
const c = A.gerarCodigo(itens);
assert.ok(/^[1-9][0-9]{7}$/.test(c) && !itens[c]);
let seq = [0.0, 0.0, 0.5]; // primeiros dois colidem com 10000000 se existir
assert.strictEqual(A.gerarCodigo({ "10000000": {} }, () => seq.shift()), "55000000");
assert.deepStrictEqual(A.opcoes(itens, movs, "categoria", A.CATEGORIAS_BASE), ["Elétrico", "Hidráulico", "Gás", "QDC"]);
assert.deepStrictEqual(A.opcoes(itens, movs, "obra"), ["AORB", "Smart 36 Torre C"]);
assert.strictEqual(A.num("1.000,5"), 1000.5);
assert.ok(A.csvExtrato(ex).split("\r\n").length === 5);
console.log("almox-calc OK");
