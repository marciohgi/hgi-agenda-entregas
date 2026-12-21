const assert = require("assert");
const C = require("../js/heitor-copinhos-calc.js");

// 1. Extração de construtora
assert.strictEqual(C.extrairConstrutora({}, "TERRAL AERO"), "Terral");
assert.strictEqual(C.extrairConstrutora({}, "SMART 36 - TORRE C"), "EBM");
assert.strictEqual(C.extrairConstrutora({}, "NOW LAGUNA"), "EBM");
assert.strictEqual(C.extrairConstrutora({}, "CBA - SERENITÁ"), "CBA");
assert.strictEqual(C.extrairConstrutora({}, "IPANEMA ADN"), "ADN");
assert.strictEqual(C.extrairConstrutora({}, "Nova Construtora - Torre 1"), "Nova Construtora");

// 2. Consolidação de entregas + saldo de contrato em /clientes
const fontes = {
  entregas: {
    e1: {
      nome: "CBA - SERENITÁ",
      data: "2027-01-11",
      qtd: 154,
      status: "em andamento",
      padrao: "Minha Casa Minha Vida",
      tipo: "eletrica",
      kits: { eletrica: { ativo: true, valor: 442.18 } }
    },
    e2: {
      nome: "TERRAL AERO",
      data: "2027-01-20",
      dataConclusao: "2027-01-19",
      qtd: 25,
      status: "concluído",
      padrao: "Alto Padrão",
      tipo: "eletrica",
      kits: { eletrica: { ativo: true, valor: 1000 } }
    },
    e3: {
      nome: "TERRAL SERRANO",
      data: "2027-02-10",
      dataConclusao: "2027-02-12",
      qtd: 20,
      status: "concluído",
      padrao: "Médio Padrão",
      tipo: "eletrica",
      kits: { eletrica: { ativo: true, valor: 900 } }
    }
  },
  clientes: {
    c1: {
      nome: "ADN - Horizon Fase 2",
      qtdContratada: 200,
      valorKit: 600,
      padrao: "Médio Padrão",
      tipo: "eletrica",
      dataPrevisao: "2027-03-18"
    }
  }
};

const regs = C.consolidarRegistros(fontes);
assert.strictEqual(regs.length, 4);

const resAnual = C.resumirConjunto(C.filtrarRegistros(regs, { ano: "2027" }), C.METAS_2027.faturamentoAnual);
// 154*442.18 = 68095.72 + 25000 + 18000 + 120000 = 231095.72
assert.strictEqual(resAnual.vendido, 231095.72);
assert.strictEqual(resAnual.produzido, 43000);
assert.strictEqual(resAnual.faturado, 43000);
assert.strictEqual(resAnual.recebido, null); // Sem dado inventado!
assert.strictEqual(resAnual.otifTotal, 2);
assert.strictEqual(resAnual.otifNoPrazo, 1);
assert.strictEqual(resAnual.otifPct, 50);

// 3. Pulverização e alerta de concentração > 30%
const pulv = C.pulverizacaoConstrutoras(regs, C.METAS_2027.faturamentoAnual);
assert.strictEqual(pulv.temRisco, true); // ADN tem ~51.9%
assert.strictEqual(pulv.maior.construtora, "ADN");
assert.strictEqual(pulv.maior.riscoConcentracao, true);

// 4. Meses e Sprints S1-S4
const meses = C.resumoMensalAno(regs, "2027");
assert.strictEqual(meses.length, 12);
assert.strictEqual(meses[0].obras, 2); // Jan
const sJan = C.sprintsMes(meses[0].registros, 2027, 1);
assert.strictEqual(sJan.length, 4);
assert.strictEqual(sJan[1].obras, 1); // S2 (dia 11)
assert.strictEqual(sJan[2].obras, 1); // S3 (dia 20)
assert.strictEqual(sJan[2].sprintFinal, true);
assert.strictEqual(sJan[3].sprintFinal, true);

// 5. Prateleira e cobertura de 30 dias
const prat = C.calcularPrateleira(regs);
assert.strictEqual(prat.itens.length, 2); // e1 (em andamento) + c1 (saldo contrato)
assert.strictEqual(prat.aptosRestantes, 354);
assert.strictEqual(prat.diasCobertura50, 7.1);
assert.strictEqual(prat.alertaReposicao50, true);

// 6. Matriz por padrão
const mat = C.matrizPadroes(regs);
assert.ok(mat.some(m => m.padrao === "Minha Casa Minha Vida" && m.aptos === 154));
assert.ok(mat.every(m => m.margemEbitda === null));

console.log("heitor-copinhos-calc.test.js ok");
