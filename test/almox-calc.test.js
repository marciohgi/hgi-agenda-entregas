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

// NF, valores e custo médio (pedido 04/12: referenciar nota e incluir valores)
assert.strictEqual(A.moeda("R$ 1.234,56"), 1234.56);
assert.strictEqual(A.moeda("12,5"), 12.5);
assert.strictEqual(A.moeda("12.50"), 12.5);
assert.strictEqual(A.fmtMoeda(1234.5), "R$\u00a01.234,50");
const movsV = {
  a: { tipo: "entrada", codigo: "12345678", qtd: 100, em: t0, valorUnitario: 2.50, nf: "12345", nfSerie: "1", nfEmissao: "2026-12-01", fornecedor: "Forn A", responsavelNome: "Camila" },
  b: { tipo: "saida", codigo: "12345678", qtd: 30, em: t0 + 60000, obra: "AORB", responsavelNome: "Camila" }, // usa o custo médio 2,50
  c: { tipo: "entrada", codigo: "12345678", qtd: 70, em: t0 + 120000, valorUnitario: 3.00, nf: "12346", responsavelNome: "Camila" },
  d: { tipo: "saida", codigo: "12345678", qtd: 40, em: t0 + 180000, valorUnitario: 2.75, obra: "AORB", responsavelNome: "Camila" }
};
const exV = A.extrato(itens, movsV);
assert.strictEqual(exV[0].valorTotal, 250);
assert.strictEqual(exV[0].saldoValorApos, 250);
assert.strictEqual(exV[1].valorUnitario, 2.5); // custo médio, sem unitário informado
assert.strictEqual(exV[1].valorTotal, 75);
assert.strictEqual(exV[1].saldoApos, 70);
assert.strictEqual(exV[1].saldoValorApos, 175);
assert.strictEqual(exV[2].saldoApos, 140);
assert.strictEqual(exV[2].saldoValorApos, 385); // 175 + 210
assert.strictEqual(exV[2].custoMedioApos, 2.75);
assert.strictEqual(exV[3].valorTotal, 110); // 40 × 2,75
assert.strictEqual(exV[3].saldoApos, 100);
assert.strictEqual(exV[3].saldoValorApos, 275);
const sV = A.saldos(itens, movsV);
assert.strictEqual(sV["12345678"].saldo, 100);
assert.strictEqual(sV["12345678"].valorEstoque, 275);
assert.strictEqual(sV["12345678"].custoMedio, 2.75);
assert.strictEqual(sV["12345678"].valorEntradas, 460);
assert.strictEqual(sV["12345678"].valorSaidas, 185);
// zerar quantidade zera o valor (resto de arredondamento)
const zera = A.extrato(itens, {
  a: { tipo: "entrada", codigo: "12345678", qtd: 3, em: t0, valorUnitario: 10, responsavelNome: "Camila" },
  b: { tipo: "saida", codigo: "12345678", qtd: 3, em: t0 + 1, responsavelNome: "Camila" }
});
assert.strictEqual(zera[1].saldoApos, 0);
assert.strictEqual(zera[1].saldoValorApos, 0);
const tot = A.totais(exV);
assert.strictEqual(tot.valorEntradas, 460);
assert.strictEqual(tot.valorSaidas, 185);
assert.strictEqual(tot.saldoValor, 275);
assert.strictEqual(A.filtrar(exV, { nf: "12345" }).length, 1);
assert.strictEqual(A.filtrar(exV, { busca: "12346" }).length, 1);
const csv = A.csvExtrato(exV);
assert.ok(csv.indexOf("NF") >= 0 && csv.indexOf("Valor unitário") >= 0 && csv.indexOf("12345") >= 0);

console.log("almox-calc OK");
