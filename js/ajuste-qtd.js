/* Correção de quantidades por obra (imóveis e halls) · setor.html (Qualidade) e painel-setores.html (diretoria).
   Mostra uma janela com Acabados e Avaliados por obra, deixa corrigir (nunca abaixo de zero, avaliados ≤ acabados, acabados de imóvel ≤ fechado/planejado),
   exige o motivo e grava um registro por quantidade alterada em /producaoSetores/ajustes/{dia}/{id} (quem, quando, valor antigo e novo, motivo).
   Não apaga nem altera os lançamentos originais. Regras dos números em HGISetorCalc (validarCorrecao, montarAjustes). */
(function (raiz) {
  var MOTIVOS = ["Lancei na obra errada", "Contei a mais", "Contei a menos", "Acabamento esqueceu de lançar", "Outro"];
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function z(n) { return (n < 10 ? "0" : "") + n; }
  function quando(ts) { var d = new Date(+ts - 3 * 3600000); return z(d.getUTCDate()) + "/" + z(d.getUTCMonth() + 1) + " " + z(d.getUTCHours()) + ":" + z(d.getUTCMinutes()); }
  var aberto = null;

  /* opts: { S, getObra(): obra da cadeia (sempre a mais recente), historico(): lista de ajustes da obra, quem(): {uid, nome, setor}, agora(): ms,
             gravar(registros): Promise, onOk(msg) } */
  function abrir(opts) {
    if (aberto) return;
    var S = opts.S, base = opts.getObra();
    if (!base) { if (opts.onOk) opts.onOk("Ainda não consegui ler a obra. Tente de novo em instantes.", true); return; }
    var comFech = !!opts.podeFechado; /* só a diretoria (papel total) corrige o fechado */
    var ETS = comFech ? ["fechado", "acabado", "revisado"] : ["acabado", "revisado"];
    var ROT = { fechado: "Fechados", acabado: "Acabados", revisado: "Avaliados" };
    var estado = { fechado: { apto: base.fechado.apto, hall: base.fechado.hall }, acabado: { apto: base.acabado.apto, hall: base.acabado.hall }, revisado: { apto: base.revisado.apto, hall: base.revisado.hall } };
    var salvando = false;
    var dlg = el("dialog", "aj-dlg");
    var form = el("form", "aj-form"); form.setAttribute("method", "dialog"); form.noValidate = true;
    dlg.appendChild(form);
    var topo = el("div", "aj-topo");
    var tt = el("div"); tt.appendChild(el("h3", "aj-tit", "Editar quantidades")); tt.appendChild(el("p", "aj-obra", base.obra));
    var bx = el("button", "aj-x", "✕"); bx.type = "button"; bx.setAttribute("aria-label", "Fechar");
    topo.appendChild(tt); topo.appendChild(bx); form.appendChild(topo);
    var ref = el("p", "aj-ref"); form.appendChild(ref);
    var grade = el("div", "aj-grade"); form.appendChild(grade);
    form.appendChild(el("p", "aj-dica", (comFech ? "Fechados: só a diretoria corrige. " : "") + "Acabados: só mexa se o acabamento lançou a menos ou a mais. Avaliados: o que a qualidade já conferiu."));
    var msg = el("p", "aj-msg"); msg.setAttribute("role", "alert"); form.appendChild(msg);
    var resumo = el("ul", "aj-resumo"); form.appendChild(resumo);
    var lm = el("label", "aj-lbl", "Motivo (obrigatório)");
    var inp = el("input"); inp.type = "text"; inp.maxLength = 200; inp.placeholder = "Ex.: lancei na obra errada"; inp.autocomplete = "off"; lm.appendChild(inp);
    form.appendChild(lm);
    var chips = el("div", "aj-chips");
    MOTIVOS.forEach(function (m) {
      var c = el("button", "aj-chip", m); c.type = "button";
      c.onclick = function () { if (m === "Outro") { inp.value = ""; inp.focus(); } else { inp.value = m; } atualizar(); };
      chips.appendChild(c);
    });
    form.appendChild(chips);
    var acoes = el("div", "aj-acoes");
    var bc = el("button", "aj-cancelar", "Cancelar"); bc.type = "button";
    var bs = el("button", "aj-salvar", "Salvar correção"); bs.type = "submit";
    acoes.appendChild(bc); acoes.appendChild(bs);
    var hist = el("details", "aj-hist"); form.appendChild(hist); form.appendChild(acoes);

    function passo(et, t, d) { estado[et][t] = Math.max(0, Math.min(S.AJ_MAX, (Math.round(+estado[et][t]) || 0) + d)); redesenhar(); }
    function linha(et, t) {
      var l = el("div", "aj-lin");
      var rot = el("span", "aj-rot", ROT[et]);
      var st = el("div", "aj-step");
      var m = el("button", "aj-mm", "−"); m.type = "button"; m.setAttribute("aria-label", "Menos um");
      var n = el("input", "aj-n"); n.type = "number"; n.inputMode = "numeric"; n.min = "0"; n.max = String(S.AJ_MAX); n.step = "1"; n.value = estado[et][t];
      n.setAttribute("aria-label", ROT[et] + " de " + (t === "apto" ? "imóveis" : "halls"));
      var p = el("button", "aj-mm", "+"); p.type = "button"; p.setAttribute("aria-label", "Mais um");
      m.onclick = function () { passo(et, t, -1); }; p.onclick = function () { passo(et, t, 1); };
      n.oninput = function () { var v = n.value === "" ? NaN : Number(n.value); estado[et][t] = v; atualizar(); };
      n.onchange = function () { if (!isFinite(estado[et][t])) estado[et][t] = base[et][t]; redesenhar(); };
      st.appendChild(m); st.appendChild(n); st.appendChild(p);
      var era = el("small", "aj-era"); era.setAttribute("data-et", et); era.setAttribute("data-t", t);
      var cel = el("div", "aj-cel"); cel.appendChild(st); cel.appendChild(era);
      l.appendChild(rot); l.appendChild(cel);
      return l;
    }
    function redesenhar() {
      grade.innerHTML = "";
      [["apto", "Imóveis"], ["hall", "Halls"]].forEach(function (tt2) {
        var t = tt2[0], card = el("div", "aj-card");
        var h = el("div", "aj-card-h"); h.appendChild(el("b", "", tt2[1]));
        var f = el("small", "", comFech ? (t === "apto" && base.planejado ? base.planejado + " planejados" : "") : ("fechados " + base.fechado[t] + (t === "apto" && base.planejado ? " · planejados " + base.planejado : ""))); h.appendChild(f);
        card.appendChild(h); ETS.forEach(function (et) { card.appendChild(linha(et, t)); });
        grade.appendChild(card);
      });
      atualizar();
    }
    function validar() {
      var copia = { fechado: { apto: estado.fechado.apto, hall: estado.fechado.hall }, acabado: { apto: estado.acabado.apto, hall: estado.acabado.hall }, revisado: { apto: estado.revisado.apto, hall: estado.revisado.hall } };
      var o = { acabado: base.acabado, revisado: base.revisado, limite: base.limite, planejado: base.planejado, fechado: base.fechado };
      return S.validarCorrecao(o, copia, { fechado: comFech });
    }
    function atualizar() {
      var v = validar();
      Array.prototype.forEach.call(grade.querySelectorAll(".aj-era"), function (e) {
        var et = e.getAttribute("data-et"), t = e.getAttribute("data-t"), cur = estado[et][t], ant = base[et][t];
        var mudou = cur !== ant && isFinite(cur);
        e.textContent = mudou ? "era " + ant : "";
        e.parentNode.parentNode.classList.toggle("mudou", mudou);
        e.parentNode.querySelector(".aj-n").classList.toggle("bad", !isFinite(cur) || cur < 0 || cur % 1 !== 0);
      });
      resumo.innerHTML = "";
      v.mudancas.forEach(function (m) {
        resumo.appendChild(el("li", "", ROT[m.etapa] + " de " + (m.unidade === "apto" ? "imóveis" : "halls") + ": " + m.antes + " → " + m.depois));
      });
      var motivoOk = inp.value.trim().length >= 3;
      var erro = v.ok ? "" : v.erros[0];
      if (!v.mudancas.length && v.erros.length === 1 && /Nenhuma quantidade/.test(v.erros[0])) erro = "";
      msg.textContent = erro; msg.hidden = !erro;
      bs.disabled = salvando || !v.ok || !motivoOk;
      bs.textContent = salvando ? "Salvando…" : "Salvar correção";
    }
    function fechar() { if (dlg.open && dlg.close) { try { dlg.close(); } catch (e) {} } if (dlg.parentNode) dlg.parentNode.removeChild(dlg); aberto = null; }
    function pintarHist() {
      var l = (opts.historico && opts.historico()) || [];
      hist.innerHTML = "";
      hist.appendChild(el("summary", "", "Correções anteriores desta obra (" + l.length + ")"));
      if (!l.length) hist.appendChild(el("p", "aj-vazio", "Nenhuma correção ainda."));
      l.slice(0, 8).forEach(function (a) {
        var d = el("div", "aj-h");
        d.appendChild(el("b", "", S.textoAjuste(a)));
        d.appendChild(el("small", "", quando(a.ts) + " · " + (a.nome || "") + " · " + (a.motivo || "")));
        hist.appendChild(d);
      });
    }
    bx.onclick = bc.onclick = fechar;
    dlg.addEventListener("cancel", function (ev) { ev.preventDefault(); fechar(); });
    inp.addEventListener("input", atualizar);
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (salvando) return;
      var fresh = opts.getObra();
      if (!fresh) { msg.textContent = "Não consegui ler a obra agora. Tente de novo."; msg.hidden = false; return; }
      var mudouBase = ETS.some(function (et) { return ["apto", "hall"].some(function (t) { return fresh[et][t] !== base[et][t]; }); });
      if (mudouBase) {
        /* alguém lançou enquanto a janela estava aberta: mostra os números novos e pede conferência */
        var antigo = base; base = fresh;
        ETS.forEach(function (et) { ["apto", "hall"].forEach(function (t) { if (estado[et][t] === antigo[et][t]) estado[et][t] = fresh[et][t]; }); });
        redesenhar(); pintarHist();
        msg.textContent = "Os números da obra mudaram enquanto você editava. Confira de novo e salve."; msg.hidden = false;
        return;
      }
      var v = validar();
      if (!v.ok || inp.value.trim().length < 3) { atualizar(); return; }
      var q = opts.quem(), ts = opts.agora();
      var regs = S.montarAjustes(fresh, v.mudancas, { uid: q.uid, nome: q.nome, setor: q.setor, ts: ts, motivo: inp.value, lote: ts.toString(36) });
      salvando = true; atualizar();
      Promise.resolve(opts.gravar(regs)).then(function () {
        var m = "Correção salva · " + v.mudancas.map(function (x) { return S.textoAjuste({ etapa: x.etapa, unidade: x.unidade, antes: x.antes, depois: x.depois }).toLowerCase(); }).join("; ");
        fechar(); if (opts.onOk) opts.onOk(m);
      }).catch(function () {
        salvando = false; atualizar();
        msg.textContent = "Não foi aceito. Confira o sinal e tente de novo."; msg.hidden = false;
      });
    });
    document.body.appendChild(dlg);
    aberto = dlg;
    ref.textContent = "Fica registrado quem mudou, quando e de quanto para quanto.";
    redesenhar(); pintarHist();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  raiz.HGIAjusteQtd = { abrir: abrir };
})(window);
