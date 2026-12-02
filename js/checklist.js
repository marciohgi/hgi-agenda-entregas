/* Aba Checklist de Produção do painel. SÓ LÊ a agenda (/entregas); nada é gravado no banco.
   OBRAS DO SELETOR (critério, documentado no README e na própria tela):
     • vem de /entregas, a mesma agenda da página Agenda;
     • fora as obras já concluídas, entregues por inteiro, "pronto", "entregue" ou "enviado" (mesma regra do painel);
     • andamento / não pode falhar: entram se a próxima data de entrega é de hoje até 7 dias à frente,
       se já passou e a obra ainda não foi dada como enviada (grupo "Hoje e atrasadas"), ou se não tem data;
     • aguardando: só entra com data de hoje até 7 dias à frente;
     • ordem: grupo "Hoje e atrasadas", depois "Próximos 7 dias", depois "Sem data na agenda"; dentro do grupo, por data e nome.
   Obra que não está na lista pode ser digitada ("Outra obra"). */
(function () {
  var calc = HGICalc, X = window.HGIKitsExtra, C = window.HGIChecklistCalc;
  var app = document.getElementById("app");
  var ROT_TIPO = { eletrica: "Elétrico", qdc: "QDC", gas: "Gás", "hidraulica-agua-fria": "Hidráulica água fria", "hidraulica-agua-quente": "Hidráulica água quente", "hidraulica-esgoto": "Hidráulica esgoto", hidraulica: "Hidráulica" };
  var JANELA_DIAS = 7;
  var ui = null;

  function somarDias(iso, n) { var d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function ehIso(t) { return /^\d{4}-\d{2}-\d{2}$/.test(t || ""); }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); }
  function enviadaOuPronta(o) {
    if (X.estaConcluido(o) || X.integral(o)) return true;
    var s = norm(o.statusCodigo || o.status);
    return s === "pronto" || s.indexOf("entregue") >= 0 || s.indexOf("enviado") >= 0;
  }
  /* Retorna { lista, total } — lista de obras programadas para produção a partir do objeto /entregas. */
  function listarObras(ents, hoje) {
    var limite = somarDias(hoje, JANELA_DIAS), saida = [];
    Object.keys(ents || {}).forEach(function (id) {
      var o = ents[id];
      if (!o || typeof o !== "object" || !String(o.nome || "").trim()) return;
      if (enviadaOuPronta(o)) return;
      var cod = norm(o.statusCodigo || o.status);
      var aguardando = cod.indexOf("aguard") >= 0;
      var datas = X.datasNaSemana(o, hoje).filter(ehIso).sort();
      var ref = datas.length ? datas[0] : "";
      var atrasada = !!ref && ref <= hoje;
      var grupo;
      if (!ref) { if (aguardando) return; grupo = "Sem data na agenda"; }
      else if (atrasada) { if (aguardando) return; grupo = "Hoje e atrasadas"; }
      else if (ref <= limite) grupo = "Próximos " + JANELA_DIAS + " dias";
      else return;
      var q = X.qnum(o), tipo = ROT_TIPO[X.chaveTotal(o)] || ROT_TIPO[o.tipo] || "";
      var orig = ehIso(o.proximoLoteData) ? o.proximoLoteData : (ehIso(o.data) ? o.data : ref);
      var dataTxt = !ref ? "sem data" : (orig < hoje ? "atrasada desde " + calc.formatDataBR(orig).slice(0, 5) : calc.formatDataBR(ref).slice(0, 5));
      saida.push({
        id: id, nome: String(o.nome).trim(), grupo: grupo, data: ref, tipo: tipo, qtd: q,
        rotulo: String(o.nome).trim() + (tipo ? " · " + tipo : "") + (q ? " · " + q + " aptos" : "") + " · " + dataTxt
      });
    });
    var ordem = { "Hoje e atrasadas": 0, "Próximos 7 dias": 1, "Sem data na agenda": 2 };
    saida.sort(function (a, b) { return (ordem[a.grupo] - ordem[b.grupo]) || (a.data || "9").localeCompare(b.data || "9") || a.nome.localeCompare(b.nome, "pt"); });
    return saida;
  }
  window.HGIChecklistObras = listarObras;

  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") { HGI.mostrarBloqueio("checklist"); return; }
    document.body.classList.add("hgi-ok");
    HGI.montarChrome("checklist");
    ui = HGIChecklistUI.montar(app, { chave: "hgi-checklist-dia-v2", origem: "agenda" });
    var hoje = calc.hojeSP();
    var negou = function () { ui.definirObras([], "Sem permissão para ler a agenda. Use “Outra obra (digitar)”."); };
    HGIDados.escutar("entregas", function (v) {
      var l = listarObras(v || {}, calc.hojeSP());
      var n = l.length;
      ui.definirObras(l, n ? n + (n === 1 ? " obra" : " obras") + " da agenda de entregas (não concluídas, com data até " + calc.formatDataBR(somarDias(calc.hojeSP(), JANELA_DIAS)).slice(0, 5) + " ou atrasadas). Obra fora da lista: “Outra obra (digitar)”."
        : "Nenhuma obra programada na agenda para hoje ou os próximos " + JANELA_DIAS + " dias. Use “Outra obra (digitar)”.");
    }, negou);
  });
})();
