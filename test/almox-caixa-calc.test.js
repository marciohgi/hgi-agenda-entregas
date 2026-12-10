const assert = require("assert");
const C = require("../js/almox-caixa-calc.js");
const itens = { "12345678": { codigo: "12345678", produto: "Fio" }, "87654321": { codigo: "87654321", produto: "Disjuntor" } };
const eans = { "7891234567895": { codigo: "12345678" }, "012345678905": { codigo: "87654321" } };
// busca por código interno, EAN e EAN com zero a mais/menos
assert.deepStrictEqual(C.acharPorCodigo("12345678", itens, eans).codigo, "12345678");
assert.strictEqual(C.acharPorCodigo("12345678", itens, eans).por, "interno");
assert.strictEqual(C.acharPorCodigo("7891234567895", itens, eans).codigo, "12345678");
assert.strictEqual(C.acharPorCodigo(" 7891234567895\n", itens, eans).codigo, "12345678");
assert.strictEqual(C.acharPorCodigo("0012345678905", itens, eans).codigo, "87654321");
assert.strictEqual(C.acharPorCodigo("2345678905", itens, eans), null);
assert.strictEqual(C.acharPorCodigo("99999999", itens, eans), null);
assert.strictEqual(C.acharPorCodigo("", itens, eans), null);
// EAN apontando para item que não existe mais não vale
assert.strictEqual(C.acharPorCodigo("555", itens, { "555": { codigo: "11111111" } }), null);
assert.strictEqual(C.chaveEan("789.123/45#6"), "78912345" + "6");
assert.deepStrictEqual(C.eansDoItem("12345678", eans), ["7891234567895"]);
// carrinho
const ls = [];
C.somar(ls, "12345678", { codigo: "12345678", nome: "Fio" });
C.somar(ls, "12345678");
C.somar(ls, "87654321", { codigo: "87654321", nome: "Disjuntor" });
assert.strictEqual(ls.length, 2);
assert.strictEqual(ls[0].qtd, 2);
ls[0].vu = 1.5; ls[1].vu = 10;
var tt = C.totais(ls, true); assert.deepStrictEqual({ linhas: tt.linhas, qtd: tt.qtd, valor: tt.valor, semValor: tt.semValor }, { linhas: 2, qtd: 3, valor: 13, semValor: 0 });
ls[1].vu = null;
assert.strictEqual(C.totais(ls, true).semValor, 1);
assert.strictEqual(C.problemas(ls, "entrada", null, "").length, 1);
ls[1].vu = 10;
assert.strictEqual(C.problemas(ls, "entrada", null, "").length, 0);
const saldo = c => ({ "12345678": 1, "87654321": 5 })[c];
const p = C.problemas(ls, "saida", saldo, "");
assert.strictEqual(p.length, 2); // saldo do fio (pede 2, tem 1) + obra
assert.strictEqual(C.problemas(ls, "saida", saldo, "Obra X").length, 1);
assert.strictEqual(C.problemas([], "entrada", null, "").length, 1);
// Code128
const s8 = C.simbolos128("12345678");
assert.deepStrictEqual(s8, [105, 12, 34, 56, 78, 665 % 103, 106]);
const w = C.larguras128("12345678");
assert.strictEqual(w.reduce((a, b) => a + b, 0), 11 * 6 + 13); // 6 símbolos de 11 módulos + parada de 13
assert.strictEqual(w.length, 6 * 6 + 7);
// texto misto: começa em B
const sb = C.simbolos128("AB12");
assert.strictEqual(sb[0], 104);
assert.throws(() => C.simbolos128(""));
assert.throws(() => C.simbolos128("ação"));
const svg = C.svg128("12345678", { mod: 2, altura: 50 });
assert.ok(svg.startsWith("<svg") && svg.includes("<rect"));
console.log("almox-caixa-calc: ok");
