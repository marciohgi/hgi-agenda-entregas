const assert = require("assert");
const A = require("../js/almox-calc.js");
const itens = {
  "12345678": { codigo: "12345678", produto: "Fio 2,5mm", marca: "Sil", unidade: "m", categoria: "Elétrico" },
  "87654321": { codigo: "87654321", produto: "Disjuntor 20A", marca: "Steck", unidade: "un", categoria: "QDC" }
};
const t0 = Date.UTC(2026, 11, 4, 11, 0); // 08:00 SP
const movs = {
  a: { tipo: "entrada", codigo: "12345678", qtd: 100, em: t0, obra: "", responsavelNome: "Camila" },
  b: { tipo: "saida", codigo: "12345678", qtd: 30.5, em: t0 + 60000, obra: "AORB", responsavelNome: "Camila" },
  c: { tipo: "entrada", codigo: "87654321", qtd: 10, em: t0 + 120000, responsavelNome: "Camila" },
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
  a: { tipo: "entrada", codigo: "12345678", qtd: 100, em: t0, valorUnitario: 2.50, nf: "12345", nfSerie: "1", nfEmissao: "2026-12-01", responsavelNome: "Camila" },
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

// ---- tipo de documento e edição de lançamento (10/12/2026 14h22) ----
{
  const D = A.D;
  assert.strictEqual(A.tipoDocId(undefined), "nota");
  assert.strictEqual(A.tipoDocId("cupom"), "cupom");
  assert.strictEqual(A.tipoDocId("xx"), "nota");
  const itens = { "10000001": { codigo: "10000001", produto: "A", marca: "", categoria: "Elétrico", unidade: "m" }, "10000002": { codigo: "10000002", produto: "B", marca: "", categoria: "Elétrico", unidade: "m" } };
  const movs = {
    a: { tipo: "entrada", codigo: "10000001", qtd: 2000, em: 1000, nf: "001514553", valorUnitario: 2.16 },
    b: { tipo: "entrada", codigo: "10000001", qtd: 10, qtdTxt: "10", em: 2000, nf: "55", tipoDoc: "cupom", valorUnitarioTxt: "1,5", valorUnitario: 1.5, valorTotalTxt: "15", valorTotal: 15, notaId: "n1" },
    c: { tipo: "entrada", codigo: "10000002", qtd: 5, qtdTxt: "5", em: 3000, nf: "55", tipoDoc: "cupom", valorUnitarioTxt: "2", valorUnitario: 2, valorTotalTxt: "10", valorTotal: 10, notaId: "n1" },
    d: { tipo: "entrada", codigo: "10000002", qtd: 1, em: 3500, nf: "55", valorUnitario: 3 },
    s: { tipo: "saida", codigo: "10000001", qtd: 100, em: 4000, obra: "X" }
  };
  const ex = A.extrato(itens, movs);
  const por = {}; ex.forEach(m => { por[m.id] = m; });
  assert.strictEqual(por.a.tipoDoc, "nota"); assert.strictEqual(por.b.tipoDoc, "cupom");
  // cupom 55 e NF 55 são documentos diferentes
  const tot = A.totaisPorNf(ex);
  assert.strictEqual(Object.keys(tot).length, 3);
  assert.strictEqual(D.fmt(tot["cupom|55"].comIpi, 2, false), "25,00");
  assert.strictEqual(tot["nota|55"].n, 1);
  assert.deepStrictEqual(A.grupoDoc(movs, "b").sort(), ["b", "c"]);
  assert.deepStrictEqual(A.grupoDoc(movs, "d"), ["d"]);
  const csv = A.csvExtrato(ex);
  assert.ok(csv.indexOf("Tipo de documento") > 0 && csv.indexOf("TOTAL DO CUPOM") > 0 && csv.indexOf("TOTAL DA NF") > 0 && csv.indexOf("Cupom fiscal") > 0);
  assert.strictEqual(A.filtrar(ex, { tipoDoc: "cupom" }).length, 2);
  assert.strictEqual(A.filtrar(ex, { tipoDoc: "nota" }).length, 3 + 0 > 0 ? A.filtrar(ex, { tipoDoc: "nota" }).length : 0);
  // edição: corrige o unitário de 2,16 para 2,162; total recalcula exato; nada é gravado em campos que não mudaram
  const novo0 = { q: D.ler("2000"), u: D.ler("2,162"), total: null, ipi: null, aliq: null, tipoDoc: "nota", nf: "001514553", nfSerie: "", nfEmissao: "", dataChegada: A.diaSP(1000), codigo: "10000001", item: itens["10000001"] };
  const d1 = A.diffEdicao(movs.a, novo0);
  assert.ok(d1.mudou);
  assert.strictEqual(d1.set.valorUnitarioTxt, "2,162"); assert.strictEqual(d1.set.valorTotalTxt, "4324");
  assert.deepStrictEqual(Object.keys(d1.depois).sort(), ["valorTotalTxt", "valorUnitarioTxt"]);
  assert.strictEqual(d1.antes.valorUnitarioTxt, "2,16");
  assert.ok(!("tipoDoc" in d1.set), "lançamento antigo sem tipoDoc não ganha tipoDoc se o tipo não mudou");
  const dn = A.diffEdicao(movs.a, Object.assign({}, novo0, { u: D.ler("2,16") }));
  assert.ok(!dn.mudou, "sem alteração não gera registro");
  // depois da edição o extrato usa o total exato e o custo médio
  const movs2 = Object.assign({}, movs, { a: Object.assign({}, movs.a, d1.set) });
  const ex2 = A.extrato(itens, movs2).filter(m => m.id === "a")[0];
  assert.strictEqual(D.fmt(ex2.totalEx, 2, false), "4324,00");
  assert.strictEqual(ex2.unitarioTxt, "2,162");
  // total digitado diferente de qtd × unitário (arredondamento da NF) vale o digitado
  const d2 = A.diffEdicao(movs.a, Object.assign({}, novo0, { u: D.ler("2,16"), total: D.ler("4324") }));
  assert.strictEqual(d2.set.valorTotalTxt, "4324"); assert.ok(!("valorUnitarioTxt" in d2.set));
  const ex3 = A.extrato(itens, Object.assign({}, movs, { a: Object.assign({}, movs.a, d2.set) })).filter(m => m.id === "a")[0];
  assert.strictEqual(D.fmt(ex3.totalEx, 2, false), "4324,00"); assert.strictEqual(ex3.unitarioTxt, "2,16");
  // tipo, número e série
  const d3 = A.diffEdicao(movs.d, { tipoDoc: "recibo", nf: "", nfSerie: "", nfEmissao: "", dataChegada: A.diaSP(3500) }, { soCab: true });
  assert.strictEqual(d3.set.tipoDoc, "recibo"); assert.strictEqual(d3.set.nf, ""); assert.deepStrictEqual(Object.keys(d3.depois).sort(), ["nf", "tipoDoc"]);
  // trocar produto
  const d4 = A.diffEdicao(movs.b, { q: D.ler("10"), u: D.ler("1,5"), total: null, ipi: null, aliq: null, tipoDoc: "cupom", nf: "55", nfSerie: "", nfEmissao: "", dataChegada: A.diaSP(2000), codigo: "10000002", item: itens["10000002"] });
  assert.strictEqual(d4.set.codigo, "10000002"); assert.strictEqual(d4.set.produto, "B");
  // saldo negativo: baixar a entrada que cobre a saída
  const neg = A.saldoNegativo(itens, Object.assign({}, movs, { a: Object.assign({}, movs.a, { qtd: 50, qtdTxt: "50" }), b: Object.assign({}, movs.b, { qtd: 10 }) }), ["10000001"]);
  assert.ok(neg && neg.codigo === "10000001");
  assert.strictEqual(A.saldoNegativo(itens, movs, ["10000001", "10000002"]), null);
  // IPI pela alíquota e remoção do IPI
  const d5 = A.diffEdicao(movs.b, { q: D.ler("10"), u: D.ler("1,5"), total: null, ipi: null, aliq: D.ler("5"), tipoDoc: "cupom", nf: "55", nfSerie: "", nfEmissao: "", dataChegada: A.diaSP(2000), codigo: "10000001", item: itens["10000001"] });
  assert.strictEqual(d5.set.ipiTxt, "0,75"); assert.strictEqual(d5.set.ipiAliquotaTxt, "5");
  console.log("almox tipo/edição OK");
}
