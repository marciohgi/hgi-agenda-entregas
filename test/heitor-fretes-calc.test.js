const assert = require("assert");
const F = require("../js/heitor-fretes-calc.js");

assert.strictEqual(F.moeda("1.234,50"), 1234.5);
assert.strictEqual(F.moeda("1234.5"), 1234.5);
assert.strictEqual(F.moeda("R$ 80,00"), 80);
assert.strictEqual(F.limparPlaca("abc 1d23"), "ABC1D23");
assert.strictEqual(F.formatDataBR("2026-12-07"), "07/12/2026");
assert.ok(!F.dataOk("07/12/2026"));

const t0 = Date.UTC(2026, 11, 7, 12, 0); // 09:00 SP
const lanc = {
  a: { data: "2026-12-01", obra: "Residencial Alfa", transportadora: "Trans Mini", placa: "ABC1D23", romaneio: "260010", nf: "45100", valor: 800, em: t0, lancadoPorNome: "Heitor", observacao: "Carga 1" },
  b: { data: "2026-12-01", obra: "Residencial Alfa", transportadora: "Trans Mini", valor: 350.5, em: t0 + 60000, lancadoPorNome: "Heitor" },
  c: { data: "2026-12-05", obra: "Smart 36 Torre C", transportadora: "João Motoboy", valor: 120, em: t0 + 864e5, lancadoPorNome: "Márcio", nf: "45210" },
  d: { data: "2026-11-20", obra: "Residencial Beta", transportadora: "Trans Mini", valor: 900, em: t0 - 20 * 864e5, lancadoPorNome: "Heitor" },
  x: { data: "2026-12-05", obra: "Apagado", transportadora: "X", valor: 999, em: t0, excluido: true, lancadoPorNome: "Heitor" },
  z: { data: "2026-12-05", obra: "", transportadora: "X", valor: 10, em: t0, lancadoPorNome: "Heitor" }
};
const lin = F.lista(lanc);
assert.deepStrictEqual(lin.map(function (l) { return l.id; }), ["d", "a", "b", "c"]);
assert.strictEqual(lin.length, 4);

const dez = F.filtrar(lin, { de: "2026-12-01", ate: "2026-12-31" });
assert.strictEqual(dez.length, 3);
assert.strictEqual(F.totais(dez).n, 3);
assert.strictEqual(F.totais(dez).valor, 1270.5);
assert.strictEqual(F.totais(dez).porObra[0].nome, "Residencial Alfa");
assert.strictEqual(F.totais(dez).porObra[0].valor, 1150.5);
assert.strictEqual(F.totais(dez).porObra[0].n, 2);
assert.strictEqual(F.totais(dez).porTransportadora[0].nome, "Trans Mini");
assert.strictEqual(F.totais(dez).porTransportadora[0].n, 2);

assert.strictEqual(F.filtrar(lin, { obra: "smart 36 torre c" }).length, 1);
assert.strictEqual(F.filtrar(lin, { transportadora: "TRANS MINI" }).length, 3);
assert.strictEqual(F.filtrar(lin, { busca: "motoboy 45210" }).length, 1);
assert.strictEqual(F.filtrar(lin, { de: "2026-12-01", ate: "2026-12-01" }).length, 2);

const entregas = { "id-a": { nome: "Residencial Alfa" }, "id-c": { nome: "Smart 36 Torre C" } };
const fila = { "id-b": { nome: "Residencial Beta" } };
const roms = { "260010": { numero: 260010, nome: "Residencial Alfa" }, "260011": { numero: 260011, nome: "Obra Nova" } };
const obras = F.obrasDe(entregas, fila, roms, lanc);
assert.ok(obras.indexOf("Residencial Alfa") >= 0);
assert.ok(obras.indexOf("Residencial Beta") >= 0);
assert.ok(obras.indexOf("Obra Nova") >= 0);
assert.ok(obras.indexOf("Apagado") >= 0); // histórico, mesmo excluído, entra na lista de nomes já usados
const nums = F.romaneiosDe(roms, lanc);
assert.ok(nums.indexOf("260010") >= 0);
assert.ok(nums.indexOf("260011") >= 0);

assert.strictEqual(F.opcoes(lanc, "transportadora").length, 3); // inclui a do excluído
assert.deepStrictEqual(F.snapshot(lanc.a).obra, "Residencial Alfa");
assert.ok(F.csvExtrato(dez).indexOf("Residencial Alfa") >= 0);
assert.ok(F.csvExtrato(dez).charCodeAt(0) === 0xFEFF);

// 12:00 UTC = 09:00 em São Paulo (UTC-3, sem horário de verão)
assert.strictEqual(F.diaSP(t0), "2026-12-07");
assert.strictEqual(F.horaSP(t0), "09:00");
assert.strictEqual(F.dataHoraSP(t0), "07/12/2026 09:00");

console.log("heitor-fretes-calc.test.js ok");

// Barra de acumulado (faixas a cada 5k; alerta > 20k; crítico > 25k)
assert.strictEqual(F.LIMITES.FAIXA, 5000);
assert.strictEqual(F.LIMITES.ALERTA, 20000);
assert.strictEqual(F.LIMITES.CRITICO, 25000);
assert.strictEqual(F.LIMITES.ESCALA, 30000);
assert.strictEqual(F.faixaDe(0).id, "verde");
assert.strictEqual(F.faixaDe(5000).id, "verde");
assert.strictEqual(F.faixaDe(5000.01).id, "lima");
assert.strictEqual(F.faixaDe(8000).id, "lima");
assert.strictEqual(F.faixaDe(10000).id, "lima");
assert.strictEqual(F.faixaDe(12000).id, "amarelo");
assert.strictEqual(F.faixaDe(18000).id, "laranja");
assert.strictEqual(F.faixaDe(20000).id, "laranja");
assert.strictEqual(F.faixaDe(20000.01).id, "alerta");
assert.strictEqual(F.faixaDe(22000).alerta, "atencao");
assert.ok(/acima de R\$ 20 mil/.test(F.faixaDe(22000).texto));
assert.strictEqual(F.faixaDe(25000).id, "alerta");
assert.strictEqual(F.faixaDe(25000.01).id, "critico");
assert.strictEqual(F.faixaDe(27000).alerta, "critico");
assert.ok(/acima de R\$ 25 mil/.test(F.faixaDe(27000).texto));

const b8 = F.barraMes(8000);
assert.strictEqual(b8.id, "lima");
assert.strictEqual(b8.alerta, "");
assert.strictEqual(b8.excedente, 0);
assert.ok(Math.abs(b8.pct - 8000 / 30000 * 100) < 0.05);

const b22 = F.barraMes(22000);
assert.strictEqual(b22.alerta, "atencao");
const b27 = F.barraMes(27000);
assert.strictEqual(b27.alerta, "critico");
assert.strictEqual(b27.pct, 90);
const b40 = F.barraMes(35000);
assert.strictEqual(b40.pct, 100);
assert.strictEqual(b40.excedente, 5000);

const html = F.htmlBarra(b22, { compact: false });
assert.ok(html.indexOf("ft-gauge") >= 0);
assert.ok(html.indexOf("Atenção: frete acima de R$ 20 mil") >= 0);
assert.ok(html.indexOf("faixa-alerta") >= 0 || html.indexOf("alerta atencao") >= 0);

const k = F.kpisMes(dez);
assert.strictEqual(k.n, 3);
assert.strictEqual(k.media, F.arred2(1270.5 / 3));
assert.strictEqual(k.maiorObra.nome, "Residencial Alfa");

const ev = F.evolucaoDiaria(dez, "2026-12");
assert.strictEqual(ev.length, 31);
assert.strictEqual(ev[0].dia, 1);
assert.strictEqual(ev[0].valor, 1150.5); // 01/12: 800 + 350,50
assert.strictEqual(ev[4].valor, 120); // 05/12
assert.strictEqual(ev[30].acum, 1270.5);

const demo8 = F.lista(F.semearDemo("2026-12-07", 8000));
assert.strictEqual(F.totais(demo8).valor, 8000);
const demo22 = F.lista(F.semearDemo("2026-12-07", 22000));
assert.strictEqual(F.totais(demo22).valor, 22000);

console.log("faixas e barra ok");
