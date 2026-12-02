/* Aba Checklist de Produção do painel. SÓ LÊ a agenda (/entregas); nada é gravado no banco.
   OBRAS DO SELETOR (critério, documentado no README e na própria tela): a SEMANA ATUAL da agenda
     • vem de /entregas, a mesma agenda da página Agenda;
     • fora as obras já concluídas, entregues por inteiro, "pronto", "entregue" ou "enviado" (mesma regra do painel);
     • andamento / não pode falhar: entram se a próxima data de entrega cai de hoje até o domingo da semana atual,
       se já passou e a obra ainda não foi dada como enviada (grupo "Hoje e atrasadas"), ou se não tem data;
     • aguardando: só entra com data de hoje até o domingo da semana atual;
     • ordem: "Hoje e atrasadas", "Resto da semana", "Sem data na agenda"; dentro do grupo, por data e nome;
     • link da agenda (checklist.html?obra=ID): a obra pedida entra na lista mesmo fora desse critério (grupo "Aberta pela agenda").
   Quantidade planejada: campo qtd da obra na agenda (se não existir, o operador digita na tela).
   Obra que não está na lista pode ser digitada ("Outra obra"). */
(function () {
  var calc = HGICalc, X = window.HGIKitsExtra, C = window.HGIChecklistCalc;
  var app = document.getElementById("app");
  var ROT_TIPO = { eletrica: "Elétrico", qdc: "QDC", gas: "Gás", "hidraulica-agua-fria": "Hidráulica água fria", "hidraulica-agua-quente": "Hidráulica água quente", "hidraulica-esgoto": "Hidráulica esgoto", hidraulica: "Hidráulica" };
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
  function domingoDaSemana(hoje) { return calc.diasDaSemana(calc.segundaDe(hoje))[6]; }
  function listarObras(ents, hoje, forcarId) {
    var limite = domingoDaSemana(hoje), saida = [];
    Object.keys(ents || {}).forEach(function (id) {
      var o = ents[id];
      if (!o || typeof o !== "object" || !String(o.nome || "").trim()) return;
      var forcada = forcarId && id === forcarId;
      if (enviadaOuPronta(o) && !forcada) return;
      var cod = norm(o.statusCodigo || o.status);
      var aguardando = cod.indexOf("aguard") >= 0;
      var datas = X.datasNaSemana(o, hoje).filter(ehIso).sort();
      var ref = datas.length ? datas[0] : "";
      var atrasada = !!ref && ref <= hoje;
      var grupo;
      if (!ref) { if (aguardando && !forcada) return; grupo = "Sem data na agenda"; }
      else if (atrasada) { if (aguardando && !forcada) return; grupo = "Hoje e atrasadas"; }
      else if (ref <= limite) grupo = "Resto da semana";
      else if (forcada) grupo = "Aberta pela agenda";
      else return;
      if (forcada && enviadaOuPronta(o)) grupo = "Aberta pela agenda";
      var orig = ehIso(o.proximoLoteData) ? o.proximoLoteData : (ehIso(o.data) ? o.data : ref);
      var q = X.qnum(o), tipo = ROT_TIPO[X.chaveTotal(o)] || ROT_TIPO[o.tipo] || "";
      var dataTxt = !ref ? "sem data" : (orig < hoje ? "atrasada desde " + calc.formatDataBR(orig).slice(0, 5) : calc.formatDataBR(ref).slice(0, 5));
      saida.push({
        id: id, hoje: ref === hoje && orig === hoje, nome: String(o.nome).trim(), grupo: grupo, data: ref, tipo: tipo, qtd: q,
        rotulo: String(o.nome).trim() + (tipo ? " · " + tipo : "") + (q ? " · " + q + " aptos" : "") + " · " + dataTxt,
        atrasada: !!(orig && orig < hoje), dataPrevista: orig || ref || "",
        status: String(o.status || ""), statusCodigo: String(o.statusCodigo || ""),
        concluidaAgenda: !!(forcada && enviadaOuPronta(o))
      });
    });
    var ordem = { "Hoje e atrasadas": 0, "Resto da semana": 1, "Sem data na agenda": 2, "Aberta pela agenda": 3 };
    saida.sort(function (a, b) { return (ordem[a.grupo] - ordem[b.grupo]) || (a.data || "9").localeCompare(b.data || "9") || a.nome.localeCompare(b.nome, "pt"); });
    return saida;
  }
  /* Velocímetros: as obras do checklist da semana, mais as concluídas na semana atual (dataConclusao entre a segunda e o domingo) = 100% verde. O seletor do checklist não muda. */
  function listarObrasPainel(ents, hoje) {
    var base = listarObras(ents, hoje), ids = {};
    base.forEach(function (o) { ids[o.id] = 1; });
    var seg = calc.segundaDe(hoje), limite = domingoDaSemana(hoje);
    Object.keys(ents || {}).forEach(function (id) {
      if (ids[id]) return;
      var o = ents[id];
      if (!o || typeof o !== "object" || !String(o.nome || "").trim()) return;
      if (!enviadaOuPronta(o)) return;
      var dc = ehIso(o.dataConclusao) ? o.dataConclusao : "";
      if (!dc || dc < seg || dc > limite) return;
      var q = X.qnum(o), tipo = ROT_TIPO[X.chaveTotal(o)] || ROT_TIPO[o.tipo] || "";
      base.push({
        id: id, hoje: false, nome: String(o.nome).trim(), grupo: "Concluídas na semana", data: dc, tipo: tipo, qtd: q,
        rotulo: String(o.nome).trim() + (tipo ? " · " + tipo : "") + (q ? " · " + q + " aptos" : "") + " · concluída em " + calc.formatDataBR(dc).slice(0, 5),
        atrasada: false, dataPrevista: dc, status: String(o.status || ""), statusCodigo: String(o.statusCodigo || ""),
        concluidaAgenda: true
      });
    });
    var ordem = { "Concluídas na semana": 0, "Hoje e atrasadas": 1, "Resto da semana": 2, "Sem data na agenda": 3, "Aberta pela agenda": 4 };
    base.sort(function (a, b) { return (ordem[a.grupo] - ordem[b.grupo]) || (a.data || "9").localeCompare(b.data || "9") || a.nome.localeCompare(b.nome, "pt"); });
    return base;
  }
  window.HGIChecklistObras = listarObras;
  window.HGIChecklistObrasPainel = listarObrasPainel;

  if (!/checklist\.html$/i.test(location.pathname)) return;

  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") { HGI.mostrarBloqueio("checklist"); return; }
    document.body.classList.add("hgi-ok");
    HGI.montarChrome("checklist");
    var obraUrl = (/[?&]obra=([^&]*)/.exec(location.search) || [])[1] || "";
    try { obraUrl = decodeURIComponent(obraUrl.replace(/\+/g, " ")); } catch (e) {}
    ui = HGIChecklistUI.montar(app, { chave: "hgi-checklist-dia-v2", origem: "agenda", obra: obraUrl });
    var hoje = calc.hojeSP();
    var negou = function () { ui.definirObras([], "Sem permissão para ler a agenda. Use “Outra obra (digitar)”."); };
    HGIDados.escutar("entregas", function (v) {
      v = v || {};
      var forcar = obraUrl && v[obraUrl] ? obraUrl : "";
      if (obraUrl && !forcar) Object.keys(v).forEach(function (id) { if (!forcar && v[id] && norm(v[id].nome) === norm(obraUrl)) forcar = id; });
      var l = listarObras(v, calc.hojeSP(), forcar);
      var n = l.length, dom = calc.formatDataBR(domingoDaSemana(calc.hojeSP())).slice(0, 5);
      ui.definirObras(l, n ? n + (n === 1 ? " obra" : " obras") + " da agenda da semana atual (não concluídas, entrega até " + dom + " ou atrasadas). Obra fora da lista: “Outra obra (digitar)”."
        : "Nenhuma obra programada na agenda para a semana atual (até " + dom + "). Use “Outra obra (digitar)”.");
    }, negou);
  });
})();
