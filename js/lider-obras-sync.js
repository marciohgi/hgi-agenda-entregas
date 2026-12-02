/* Publica a lista de obras da semana para a página dos líderes (/producaoLideres/obras).
   Roda só no acesso total (diretoria) nas páginas Agenda, Checklist e Velocímetros. LÊ /entregas, nunca grava nela.
   Mesmo critério do seletor do checklist (HGIChecklistObras). Só grava quando a lista mudou. */
(function () {
  if (!window.HGI || !HGI.aoEntrar) return;
  HGI.aoEntrar(function (s) {
    if (HGI.exemplo || s.papel !== "total" || !window.firebase || !window.HGIChecklistObras || !window.HGILiderCalc) return;
    var remoto = null, ents = null, t = 0;
    var refObras = firebase.database().ref("producaoLideres/obras");
    var refEnt = firebase.database().ref("entregas");
    function publicar() {
      if (ents === null || remoto === null) return;
      clearTimeout(t);
      t = setTimeout(function () {
        var nova = HGILiderCalc.obrasParaLideres(HGIChecklistObras(ents, HGICalc.hojeSP()));
        if (JSON.stringify(ordenar(nova)) === JSON.stringify(ordenar(remoto))) return;
        refObras.set(nova).catch(function () {});
      }, 1500);
    }
    function ordenar(o) {
      var r = {};
      Object.keys(o || {}).sort().forEach(function (k) {
        var x = o[k] || {}, y = {};
        Object.keys(x).sort().forEach(function (c) { y[c] = x[c]; });
        r[k] = y;
      });
      return r;
    }
    var f1 = refObras.on("value", function (v) { remoto = v.val() || {}; publicar(); }, function () {});
    var f2 = refEnt.on("value", function (v) { ents = v.val() || {}; publicar(); }, function () {});
    (window.HGI_FECHAR = window.HGI_FECHAR || []).push(function () { refObras.off("value", f1); refEnt.off("value", f2); });
  });
})();
