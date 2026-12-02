"use strict";
/* Gera o arquivo avulso (um só HTML, sem dependências) com a mesma lógica da aba do painel.
   Uso: node test/gerar-checklist-standalone.js [caminho-de-saida]
   Sem leitura da agenda: a obra vem da lista deste aparelho ou é digitada. */
var fs = require("fs"), path = require("path");
var raiz = path.join(__dirname, "..");
var saida = process.argv[2] || path.join(raiz, "checklist-producao.html");
function ler(p) { return fs.readFileSync(path.join(raiz, p), "utf8"); }
var css = ler("css/checklist.css");
var html = '<!DOCTYPE html>\n<html lang="pt-BR">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
  "<title>Checklist de Produção · HGI</title>\n<style>\n" + css + "\n</style>\n</head>\n" +
  '<body class="checklist ck-corpo">\n<div class="ck-miolo">\n<header class="ck-cab"><div class="ck-marca"><div><h1>Checklist de Produção · Grupo HGI</h1>' +
  "<p>Versão avulsa: não lê a agenda. Escolha a obra da lista deste aparelho ou digite uma nova.</p></div></div></header>\n" +
  '<main id="app"></main>\n<footer class="ck-rodape">Grupo HGI · os registros ficam salvos neste aparelho e zeram a cada novo dia</footer>\n</div>\n<script>\n' +
  ler("js/checklist-calc.js") + "\n</script>\n<script>\n" + ler("js/checklist-ui.js") + "\n</script>\n<script>\n" +
  'HGIChecklistUI.montar(document.getElementById("app"), { chave: "hgi-checklist-dia-v2-avulso", origem: "local" });\n</script>\n</body>\n</html>\n';
fs.writeFileSync(saida, html);
console.log("gerado:", saida, html.length, "bytes");
