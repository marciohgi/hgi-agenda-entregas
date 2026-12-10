/* Almoxarifado · Modo caixa (pedido do Márcio, 07/12/2026).
   Câmera traseira do celular lê o código de barras (BarcodeDetector nativo quando o navegador tem; senão ZXing, dentro do html5-qrcode),
   cada leitura entra num carrinho (mesma leitura soma +1) e "Finalizar" grava tudo de uma vez no mesmo modelo de dados do extrato.
   Código desconhecido: cadastrar item novo com o EAN de fábrica, ou vincular a um item existente (/almoxarifado/eans/{ean}).
   Também aceita digitar o código ou leitor USB (digita e dá Enter). */
(function () {
  var I = window.HGIAlmoxInterno, A = window.HGIAlmox, C = window.HGICaixa;
  if (!I || !A || !C) return;
  var esc = I.esc;
  var LIB = "js/vendor/html5-qrcode-2.3.8.min.js";
  var TRAVA_MS = 1500;

  var raiz = null;          // overlay do caixa
  var tipo = "entrada";     // entrada | saida
  var linhas = [];          // carrinho
  var chegada = "";         // data de chegada na fábrica (AAAA-MM-DD); vazio = hoje
  var scanner = null, camLigada = false, camBusy = false;
  var ultimo = { cod: "", em: 0 };
  var pausado = false;      // true enquanto o diálogo de código desconhecido está aberto
  var audio = null;
  var saldoCache = { movs: null, itens: null, v: null };
  var gravando = false;

  /* ---------- utilitários ---------- */
  function saldos() {
    var m = I.movs(), it = I.itens();
    if (saldoCache.movs !== m || saldoCache.itens !== it) saldoCache = { movs: m, itens: it, v: A.saldos(it, m) };
    return saldoCache.v;
  }
  function saldoDe(cod) { var s = saldos()[cod]; return s ? s.saldo : null; }
  function fmtUn(l) { return esc(l.unidade || ""); }
  function precoSugerido(cod) {
    var s = saldos()[cod], ult = null;
    var ex = A.extrato(I.itens(), I.movs());
    for (var i = ex.length - 1; i >= 0; i--) if (ex[i].codigo === cod && ex[i].tipo === "entrada" && ex[i].unitarioTxt != null) { ult = ex[i].unitarioTxt; break; }
    if (ult !== null) return ult;
    return s && s.custoMedioEx ? A.D.fmt(s.custoMedioEx, 2, false) : null;
  }
  /* Linha do carrinho: l.vu = texto digitado do unitário (todas as casas); l.qtd = número; l.qtdTxt = texto digitado da quantidade. */
  function vuEx(l) { return l.vu != null && String(l.vu).trim() !== "" ? A.D.ler(l.vu) : null; }
  function qtdExL(l) { var r = l.qtdTxt ? A.D.ler(l.qtdTxt) : null; return r ? r.f : (A.D.parse(l.qtd) || A.D.zero()); }
  function totLinhaTxt(l) { var u = vuEx(l); return u == null ? "—" : A.fmtExatoRS(A.D.mul(qtdExL(l), u.f)); }

  /* ---------- bip e vibração ---------- */
  function destravarAudio() {
    try {
      if (!audio) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) audio = new AC(); }
      if (audio && audio.state === "suspended") audio.resume();
    } catch (e) {}
  }
  function bip(kind) {
    try {
      if (audio) {
        var seq = kind === "ok" ? [[1040, 0, 0.11]] : kind === "novo" ? [[620, 0, 0.1], [620, 0.16, 0.1]] : [[200, 0, 0.28]];
        seq.forEach(function (n) {
          var o = audio.createOscillator(), g = audio.createGain();
          o.type = kind === "erro" ? "sawtooth" : "square";
          o.frequency.value = n[0];
          g.gain.value = 0.08;
          o.connect(g); g.connect(audio.destination);
          var t0 = audio.currentTime + n[1];
          o.start(t0); o.stop(t0 + n[2]);
        });
      }
    } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate(kind === "ok" ? 60 : kind === "novo" ? [60, 60, 60] : 200); } catch (e) {}
  }

  /* ---------- câmera ---------- */
  function carregarLib() {
    return new Promise(function (ok, falha) {
      if (window.Html5Qrcode) return ok();
      var s = document.createElement("script");
      var me = document.querySelector('script[src*="almox-caixa.js"]');
      s.src = LIB + "?v=" + (me ? (me.src.split("v=")[1] || "1") : "1");
      s.onload = function () { window.Html5Qrcode ? ok() : falha(new Error("lib")); };
      s.onerror = function () { falha(new Error("lib")); };
      document.head.appendChild(s);
    });
  }
  function msgCam(t, erro) {
    var el = raiz && raiz.querySelector("#cx-cam-msg");
    if (!el) return;
    el.textContent = t || "";
    el.className = "cx-cam-msg" + (erro ? " erro" : "");
    el.hidden = !t;
  }
  function erroCamera(e) {
    var n = String(e && (e.name || e.message || e) || "");
    if (/NotAllowed|Permission/i.test(n)) return "A câmera está bloqueada para este site. Toque no cadeado ao lado do endereço, escolha Permissões e libere a Câmera. No iPhone: Ajustes > Safari > Câmera > Permitir. Depois toque em Ligar câmera. Enquanto isso, digite o código no campo abaixo.";
    if (/NotFound|Devices/i.test(n)) return "Não encontrei câmera neste aparelho. Digite o código no campo abaixo ou use um leitor USB.";
    if (/NotReadable|TrackStart|Could not start/i.test(n)) return "A câmera está em uso por outro app. Feche o outro app e toque em Ligar câmera.";
    if (n === "lib") return "Não consegui carregar o leitor de código de barras. Confira a internet e tente de novo.";
    if (n === "semhttps") return "A câmera só funciona em endereço seguro (https). Abra o painel pelo endereço oficial.";
    if (n === "semapi") return "Este navegador não libera a câmera. Use o Chrome (Android) ou o Safari (iPhone) atualizados, fora de navegadores embutidos de outros apps.";
    return "Não foi possível ligar a câmera (" + n.slice(0, 80) + "). Digite o código no campo abaixo.";
  }
  function ligarCamera() {
    if (camBusy || camLigada) return Promise.resolve();
    destravarAudio();
    if (!window.isSecureContext) { msgCam(erroCamera("semhttps"), true); return Promise.resolve(); }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msgCam(erroCamera("semapi"), true); return Promise.resolve(); }
    camBusy = true;
    msgCam("Abrindo a câmera…");
    atualizarBtnCam();
    return carregarLib().then(function () {
      var F = window.Html5QrcodeSupportedFormats;
      scanner = new window.Html5Qrcode("cx-leitor", {
        verbose: false,
        useBarCodeDetectorIfSupported: true,
        formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.QR_CODE]
      });
      var cfg = {
        fps: 12,
        disableFlip: true,
        qrbox: function (w, h) { return { width: Math.max(120, Math.floor(w * 0.92)), height: Math.max(100, Math.floor(Math.min(h * 0.7, w * 0.62))) }; },
        videoConstraints: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 }, aspectRatio: { ideal: 1.777778 } }
      };
      return scanner.start({ facingMode: { ideal: "environment" } }, cfg, function (texto) { aoLerCamera(texto); }, function () {});
    }).then(function () {
      camLigada = true; camBusy = false;
      msgCam("");
      raiz.classList.add("cam-on");
      atualizarBtnCam();
      lanterna();
    }).catch(function (e) {
      camBusy = false; camLigada = false;
      try { if (scanner) scanner.clear(); } catch (x) {}
      scanner = null;
      msgCam(erroCamera(e), true);
      atualizarBtnCam();
    });
  }
  function lanterna() {
    var b = raiz && raiz.querySelector("#cx-lanterna");
    if (!b || !scanner) return;
    try {
      var tf = scanner.getRunningTrackCameraCapabilities().torchFeature();
      if (tf && tf.isSupported()) { b.hidden = false; b._tf = tf; b.classList.remove("on"); }
    } catch (e) {}
  }
  function desligarCamera() {
    var s = scanner;
    scanner = null;
    camLigada = false;
    if (raiz) raiz.classList.remove("cam-on");
    var b = raiz && raiz.querySelector("#cx-lanterna"); if (b) b.hidden = true;
    atualizarBtnCam();
    if (!s) return Promise.resolve();
    return Promise.resolve().then(function () { return s.stop(); }).catch(function () {}).then(function () { try { s.clear(); } catch (e) {} });
  }
  function atualizarBtnCam() {
    var b = raiz && raiz.querySelector("#cx-cam-btn");
    if (!b) return;
    b.textContent = camBusy ? "Abrindo…" : camLigada ? "Desligar câmera" : "📷 Ligar câmera";
    b.disabled = camBusy;
    b.classList.toggle("on", camLigada);
  }

  /* ---------- leitura ---------- */
  function aoLerCamera(texto) {
    var agora = Date.now();
    var k = C.chaveEan(texto);
    if (!k || pausado || gravando) return;
    if (k === ultimo.cod && agora - ultimo.em < TRAVA_MS) { ultimo.em = agora - (TRAVA_MS - 400); return; } // segurar o código à frente não soma de novo
    ultimo = { cod: k, em: agora };
    processar(texto, "camera");
  }
  function achaLinhaPorEan(k) {
    var z = String(k).replace(/^0+/, "");
    for (var i = 0; i < linhas.length; i++) {
      var l = linhas[i];
      if (l.codigo === k) return l;
      for (var j = 0; j < (l.eans || []).length; j++) {
        if (l.eans[j] === k || (z.length >= 6 && String(l.eans[j]).replace(/^0+/, "") === z)) return l;
      }
    }
    return null;
  }
  function mostrarUltimo(html, cls) {
    var el = raiz.querySelector("#cx-ultimo");
    el.innerHTML = html;
    el.className = "cx-ultimo " + (cls || "");
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  }
  function processar(texto, origem) {
    var k = C.chaveEan(texto);
    if (!k) return;
    var entrada = tipo === "entrada";
    var l = achaLinhaPorEan(k);
    if (l && !l.codigo) { // item novo ainda no carrinho
      l.qtd = A.D.num(A.D.add(qtdExL(l), A.D.parse(1))); l.qtdTxt = null;
      bip("ok"); refrescar(l.chave); mostrarUltimo("✔ <b>" + esc(l.nome) + "</b> · " + A.fmtQtd(l.qtd) + " " + fmtUn(l));
      return;
    }
    var ach = l ? { codigo: l.codigo, ean: k } : C.acharPorCodigo(k, I.itens(), I.eans());
    if (!ach) { bip("novo"); abrirDesconhecido(k); return; }
    var it = I.itens()[ach.codigo];
    var s = saldos()[ach.codigo] || { saldo: 0 };
    var atual = linhas.filter(function (x) { return x.codigo === ach.codigo; })[0];
    var novaQtd = (atual ? atual.qtd : 0) + 1;
    if (!entrada && novaQtd > s.saldo + 1e-9) {
      bip("erro");
      mostrarUltimo("✖ <b>" + esc(it.produto) + "</b> · saldo " + A.fmtQtd(s.saldo) + " " + esc(it.unidade || "") + (s.saldo > 0 ? ". Já está tudo no carrinho." : ". Sem saldo para retirar."), "erro");
      return;
    }
    var linha = C.somar(linhas, ach.codigo, atual ? null : {
      codigo: ach.codigo, nome: it.produto, marca: it.marca || "", categoria: it.categoria || "", unidade: it.unidade || "",
      vu: entrada ? precoSugerido(ach.codigo) : null, eans: []
    });
    bip("ok");
    refrescar(linha.chave);
    mostrarUltimo("✔ <b>" + esc(it.produto) + "</b> · " + A.fmtQtd(linha.qtd) + " " + esc(it.unidade || ""));
  }

  /* ---------- carrinho (tela) ---------- */
  function linhaHtml(l, entrada) {
    var s = l.codigo ? saldos()[l.codigo] : null;
    var h = '<div class="cx-linha' + (l.codigo ? "" : " novo") + '" data-k="' + esc(l.chave) + '">';
    h += '<div class="cx-l-info"><b>' + esc(l.nome) + "</b><small>" + (l.marca ? esc(l.marca) + " · " : "") + (l.codigo ? "código " + esc(l.codigo) : "EAN " + esc((l.eans || [])[0] || "")) + (s && !entrada ? " · saldo " + A.fmtQtd(s.saldo) + " " + esc(l.unidade || "") : "") + "</small>";
    if (!l.codigo) h += '<span class="cx-tag">Item novo · recebe o código de 8 dígitos ao finalizar</span>';
    h += "</div>";
    h += '<div class="cx-l-qtd"><button type="button" class="cx-pm" data-dec aria-label="Diminuir">−</button><input class="cx-q" inputmode="decimal" autocomplete="off" aria-label="Quantidade" value="' + esc(A.fmtQtd(l.qtd)) + '"><button type="button" class="cx-pm" data-inc aria-label="Aumentar">+</button><span class="cx-un">' + fmtUn(l) + "</span></div>";
    if (entrada) {
      h += '<label class="cx-l-vu">Unitário R$<input class="cx-v" inputmode="decimal" autocomplete="off" placeholder="Ex.: 3,14159" value="' + esc(l.vu == null ? "" : l.vu) + '"></label>';
      h += '<b class="cx-l-tot">' + totLinhaTxt(l) + "</b>";
      h += '<label class="cx-l-vu cx-l-ipi">IPI R$<input class="cx-ipi" inputmode="decimal" autocomplete="off" placeholder="0,00" value="' + esc(l.ipi == null ? "" : l.ipi) + '"></label>';
    }
    h += '<button type="button" class="cx-rm" data-rm aria-label="Remover ' + esc(l.nome) + '">×</button>';
    return h + "</div>";
  }
  function pintarLista(destaque) {
    var el = raiz.querySelector("#cx-lista");
    var entrada = tipo === "entrada";
    if (!linhas.length) {
      el.innerHTML = '<div class="cx-vazio"><b>Carrinho vazio</b><p>Ligue a câmera e aponte para o código de barras do material. Cada leitura soma 1 ao item.</p></div>';
    } else {
      el.innerHTML = linhas.slice().reverse().map(function (l) { return linhaHtml(l, entrada); }).join("");
    }
    totaisPe();
    if (destaque) {
      var d = el.querySelector('[data-k="' + (window.CSS && CSS.escape ? CSS.escape(destaque) : destaque) + '"]');
      if (d) { d.classList.add("flash"); }
    }
  }
  function refrescar(chave) {
    // atualiza só a linha tocada, se já está na tela; senão repinta
    var el = raiz.querySelector("#cx-lista");
    var l = linhas.filter(function (x) { return x.chave === chave; })[0];
    var d = l && el.querySelector('[data-k="' + (window.CSS && CSS.escape ? CSS.escape(chave) : chave) + '"]');
    if (!l || !d) { pintarLista(chave); return; }
    atualizarLinhaDom(d, l);
    d.classList.remove("flash"); void d.offsetWidth; d.classList.add("flash");
    if (el.firstElementChild !== d && !raiz.querySelector(".cx-q:focus,.cx-v:focus")) el.insertBefore(d, el.firstElementChild);
    totaisPe();
  }
  function atualizarLinhaDom(d, l) {
    var q = d.querySelector(".cx-q");
    if (q && document.activeElement !== q) q.value = A.fmtQtd(l.qtd);
    var t = d.querySelector(".cx-l-tot");
    if (t) t.textContent = totLinhaTxt(l);
  }
  function totaisPe() {
    var t = C.totais(linhas, tipo === "entrada");
    var el = raiz.querySelector("#cx-tot");
    var h = '<span><b>' + A.fmtQtd(t.qtd) + "</b> unidade" + (t.qtd === 1 ? "" : "s") + " · <b>" + t.linhas + "</b>" + (t.linhas === 1 ? " item" : " itens") + "</span>";
    if (tipo === "entrada") h += '<span class="cx-rs">' + esc(A.fmtExatoRS(t.valorEx)) + (A.D.cmp(t.ipiEx, A.D.zero()) !== 0 ? ' <small>+ IPI ' + esc(A.fmtExatoRS(t.ipiEx)) + ' = ' + esc(A.fmtExatoRS(A.D.add(t.valorEx, t.ipiEx))) + '</small>' : '') + (t.semValor ? ' <small>(falta o valor de ' + t.semValor + ")</small>" : "") + "</span>";
    el.innerHTML = h;
    var f = raiz.querySelector("#cx-fin");
    f.disabled = !linhas.length || gravando;
    f.textContent = gravando ? "Gravando…" : (tipo === "entrada" ? "Finalizar entrada" : "Finalizar retirada");
    raiz.querySelector("#cx-limpar").disabled = !linhas.length || gravando;
  }
  function mudarModo(novo) {
    if (novo === tipo) return;
    if (linhas.length && !window.confirm("Trocar para " + (novo === "entrada" ? "Entrada" : "Retirada") + " limpa o carrinho atual. Continuar?")) return;
    tipo = novo;
    linhas = [];
    montarDados();
    raiz.querySelectorAll("[data-modo]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-modo") === tipo ? "true" : "false"); });
    raiz.classList.toggle("m-entrada", tipo === "entrada");
    raiz.classList.toggle("m-saida", tipo === "saida");
    raiz.querySelector("#cx-erro").textContent = "";
    pintarLista();
  }

  /* ---------- dados da operação (NF / obra) ---------- */
  function val(c) { var i = raiz.querySelector('.cb[data-campo="' + c + '"] input'); return i ? A.limpar(i.value) : ""; }
  function montarDados() {
    var det = raiz.querySelector("#cx-dados");
    var el = raiz.querySelector("#cx-dados-corpo");
    raiz.querySelector("#cx-dados-tit").innerHTML = tipo === "entrada" ? "Nota fiscal <small>opcional</small>" : 'Obra da retirada <i class="obrig">*</i>';
    det.open = tipo !== "entrada";
    var h = "";
    if (tipo === "entrada") {
      h += '<div class="cx-nf">';
      h += I.comboHtml("nf", "Nota fiscal", "Número da NF", { max: 20 });
      h += I.comboHtml("nfSerie", "Série", "Série", { max: 8 });
      h += '<label><span>Emissão</span><input id="cx-emissao" type="date" autocomplete="off"></label>';
      h += "</div>";
      h += '<label class="cx-cheg"><span>Data de chegada na fábrica</span><input id="cx-chegada" type="date" autocomplete="off" value="' + esc(chegada || A.diaSP(Date.now())) + '" max="' + esc(A.diaSP(Date.now())) + '"></label>';
      h += '<p class="cx-dica">NF é opcional, mas vale preencher: ela vai em todos os itens desta entrada. O valor unitário de cada item aparece no carrinho. A data de chegada já vem com hoje e pode ser mudada; a data e hora do lançamento é gravada automaticamente.</p>';
    } else {
      h += I.comboHtml("obra", "Obra", "Para qual obra vai", { obrig: true });
    }
    el.innerHTML = h;
    I.setFontes({
      nf: { novo: true, opts: function () { return I.opcoesCampo("nf"); }, aoEscolher: function (o) {
        var m = I.movs();
        var lista = Object.keys(m).map(function (id) { return m[id]; }).filter(function (x) { return x && A.norm(x.nf) === A.norm(o.v); });
        var last = lista.sort(function (a, b) { return (b.em || 0) - (a.em || 0); })[0];
        if (!last) return;
        var ss = raiz.querySelector('.cb[data-campo="nfSerie"] input'); if (last.nfSerie && ss) ss.value = last.nfSerie;
        var emi = raiz.querySelector("#cx-emissao"); if (last.nfEmissao && emi && !emi.value) emi.value = last.nfEmissao;
      } },
      nfSerie: { novo: true, opts: function () { return I.opcoesCampo("nfSerie"); } },
      obra: { novo: true, opts: function () { return I.opcoesCampo("obra"); } }
    });
    I.ligarCombos(el);
  }

  /* ---------- código desconhecido ---------- */
  var dlg = null;
  function fecharDlg() {
    if (dlg) dlg.remove();
    dlg = null;
    pausado = false;
    ultimo.em = Date.now();
    I.fecharCombos();
  }
  function abrirDesconhecido(k) {
    pausado = true;
    if (dlg) dlg.remove();
    dlg = document.createElement("div");
    dlg.className = "cx-dlg";
    dlg.setAttribute("role", "dialog");
    var entrada = tipo === "entrada";
    var h = '<div class="cx-dlg-card"><h3>Código não cadastrado</h3>';
    h += '<p class="cx-dlg-cod">' + esc(k) + "</p>";
    h += '<p class="cx-dlg-txt">Esse código ainda não está ligado a nenhum item do almoxarifado.' + (entrada ? "" : " Numa retirada só dá para vincular a um item que já existe.") + "</p>";
    h += '<div class="cx-dlg-bts">';
    if (entrada) h += '<button type="button" class="cx-b prim" data-d="cad">Cadastrar item novo</button>';
    h += '<button type="button" class="cx-b ' + (entrada ? "" : "prim") + '" data-d="vinc">Vincular a item existente</button>';
    h += '<button type="button" class="cx-b sec" data-d="cancel">Cancelar</button></div></div>';
    dlg.innerHTML = h;
    raiz.appendChild(dlg);
    dlg.addEventListener("click", function (e) {
      var b = e.target.closest("[data-d]");
      if (!b) return;
      var a = b.getAttribute("data-d");
      if (a === "cancel") fecharDlg();
      else if (a === "cad") formCadastro(k);
      else if (a === "vinc") formVincular(k);
    });
  }
  function formCadastro(k) {
    var c = dlg.querySelector(".cx-dlg-card");
    var h = "<h3>Cadastrar item novo</h3>";
    h += '<p class="cx-dlg-cod">EAN ' + esc(k) + '</p><p class="cx-dlg-txt">O item recebe o código interno de 8 dígitos ao finalizar e guarda este EAN de fábrica.</p>';
    h += '<div class="cx-dlg-form">';
    h += I.comboHtml("produto", "Produto", "Ex.: fio flexível 2,5 mm", { obrig: true });
    h += I.comboHtml("marca", "Marca", "Marca do produto", { max: 80 });
    h += I.comboHtml("categoria", "Categoria", "Elétrico, hidráulico, gás, QDC", { obrig: true, max: 40 });
    h += I.comboHtml("unidade", "Unidade", "un, m, rolo…", { obrig: true, max: 12 });
    h += '<p class="hgi-erro" id="cx-dlg-erro" role="alert"></p>';
    h += '<div class="cx-dlg-bts"><button type="button" class="cx-b prim" data-d="ok">Adicionar ao carrinho</button><button type="button" class="cx-b sec" data-d="cancel">Cancelar</button></div></div>';
    c.innerHTML = h;
    I.setFontes({
      produto: { novo: true, opts: function () { return I.opcoesCampo("produto"); } },
      marca: { novo: true, opts: function () { return I.opcoesCampo("marca"); } },
      categoria: { novo: true, opts: function () { return I.opcoesCampo("categoria", A.CATEGORIAS_BASE); } },
      unidade: { novo: true, opts: function () { return I.opcoesCampo("unidade", A.UNIDADES_BASE); } }
    });
    I.ligarCombos(dlg);
    var v = function (n) { var i = dlg.querySelector('.cb[data-campo="' + n + '"] input'); return i ? A.limpar(i.value) : ""; };
    var erro = function (m) { dlg.querySelector("#cx-dlg-erro").textContent = m; };
    c.addEventListener("click", function (e) {
      var b = e.target.closest("[data-d]");
      if (!b) return;
      var a = b.getAttribute("data-d");
      if (a === "cancel") { fecharDlg(); return; }
      if (a !== "ok") return;
      var produto = v("produto"), marca = v("marca"), categoria = v("categoria"), unidade = v("unidade");
      if (!produto) return erro("Informe o produto.");
      if (!categoria) return erro("Informe a categoria.");
      if (!unidade) return erro("Informe a unidade.");
      var ja = A.acharItem(I.itens(), produto, marca, unidade);
      if (ja) { // mesmo produto + marca + unidade já existe: só liga o EAN
        ligarEan(k, ja.codigo).then(function () { fecharDlg(); processar(k, "dlg"); I.aviso("Esse item já existia (código " + ja.codigo + "). EAN vinculado."); }, function (e2) { erro(msgErroLigar(e2)); });
        return;
      }
      var chave = "novo:" + A.chaveItem(produto, marca, unidade);
      var igual = linhas.filter(function (x) { return x.chave === chave; })[0];
      if (igual) { if (igual.eans.indexOf(k) < 0) igual.eans.push(k); igual.qtd = A.D.num(A.D.add(qtdExL(igual), A.D.parse(1))); igual.qtdTxt = null; }
      else linhas.push({ chave: chave, codigo: null, nome: produto, marca: marca, categoria: categoria, unidade: unidade, qtd: 1, vu: null, eans: [k] });
      fecharDlg();
      bip("ok");
      pintarLista(chave);
      mostrarUltimo("✔ <b>" + esc(produto) + "</b> · novo item no carrinho");
    });
  }
  function msgErroLigar(e) {
    var c = String(e && (e.code || e.message) || "");
    return c.indexOf("PERMISSION") >= 0 ? "Não foi possível vincular: este código já está ligado a outro item ou o usuário não tem permissão." : "Não foi possível vincular. Confira a internet e tente de novo.";
  }
  function ligarEan(k, codigo) {
    var eu = I.quem();
    var up = {};
    up["almoxarifado/eans/" + k] = { codigo: codigo, em: I.agora(), porUid: eu.uid, porNome: eu.nome };
    return I.gravar(up);
  }
  function formVincular(k) {
    var c = dlg.querySelector(".cx-dlg-card");
    var h = "<h3>Vincular a item existente</h3>";
    h += '<p class="cx-dlg-cod">EAN ' + esc(k) + '</p><p class="cx-dlg-txt">Escolha o item. Daqui em diante, bipar este código acha esse item.</p>';
    h += '<div class="cx-dlg-form">';
    h += I.comboHtml("item", "Item (código, produto ou marca)", "Digite para buscar", { obrig: true });
    h += '<p class="cx-dica" id="cx-vinc-info"></p>';
    h += '<p class="hgi-erro" id="cx-dlg-erro" role="alert"></p>';
    h += '<div class="cx-dlg-bts"><button type="button" class="cx-b prim" data-d="ok">Vincular e adicionar</button><button type="button" class="cx-b sec" data-d="cancel">Cancelar</button></div></div>';
    c.innerHTML = h;
    var escolhido = null;
    I.setFontes({
      item: { novo: false, opts: function () { return I.opcoesItens(false); }, aoEscolher: function (o) {
        escolhido = o.item;
        dlg.querySelector("#cx-vinc-info").innerHTML = "<b>" + esc(o.item.produto) + "</b>" + (o.item.marca ? " · " + esc(o.item.marca) : "") + " · código " + esc(o.item.codigo) + " · saldo " + A.fmtQtd(o.item.saldo) + " " + esc(o.item.unidade || "");
      } }
    });
    I.ligarCombos(dlg);
    var inp = dlg.querySelector('.cb[data-campo="item"] input');
    inp.addEventListener("input", function () { escolhido = null; dlg.querySelector("#cx-vinc-info").textContent = ""; });
    var erro = function (m) { dlg.querySelector("#cx-dlg-erro").textContent = m; };
    c.addEventListener("click", function (e) {
      var b = e.target.closest("[data-d]");
      if (!b) return;
      var a = b.getAttribute("data-d");
      if (a === "cancel") { fecharDlg(); return; }
      if (a !== "ok") return;
      if (!escolhido) return erro("Escolha o item na lista.");
      var it = escolhido;
      b.disabled = true;
      ligarEan(k, it.codigo).then(function () {
        fecharDlg();
        // o ouvinte do banco pode ainda não ter chegado: processa pelo código interno do item
        processar(it.codigo, "vinculo");
        I.aviso("EAN vinculado ao código " + it.codigo);
      }, function (e2) { b.disabled = false; erro(msgErroLigar(e2)); });
    });
  }

  /* ---------- finalizar ---------- */
  function finalizar() {
    if (gravando) return;
    var erroEl = raiz.querySelector("#cx-erro");
    erroEl.textContent = "";
    var entrada = tipo === "entrada";
    var obra = entrada ? "" : val("obra");
    var erros = C.problemas(linhas, tipo, saldoDe, obra);
    if (entrada) {
      var emi = (raiz.querySelector("#cx-emissao").value || "").trim();
      if (emi && !/^\d{4}-\d{2}-\d{2}$/.test(emi)) erros.push("Data de emissão da NF inválida.");
    }
    var chEl = raiz.querySelector("#cx-chegada");
    if (chEl) chegada = (chEl.value || "").trim();
    if (!chegada) chegada = A.diaSP(Date.now());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(chegada)) erros.push("Data de chegada inválida.");
    else if (chegada > A.diaSP(Date.now())) erros.push("A data de chegada não pode ser no futuro.");
    linhas.forEach(function (l) {
      if (entrada && l.vu != null && String(l.vu).trim() !== "" && !A.D.ler(l.vu)) erros.push("Valor unitário de " + (l.nome || "") + " inválido.");
      if (entrada && l.ipi != null && String(l.ipi).trim() !== "" && !A.D.ler(l.ipi)) erros.push("IPI de " + (l.nome || "") + " inválido.");
    });
    if (erros.length && /obra|emiss/i.test(erros.join(" "))) raiz.querySelector("#cx-dados").open = true;
    if (erros.length) { erroEl.textContent = erros[0] + (erros.length > 1 ? " (+" + (erros.length - 1) + ")" : ""); bip("erro"); return; }
    gravando = true; totaisPe();
    I.conectado().then(function (on) {
      if (!on) throw { code: "OFFLINE" };
      var eu = I.quem();
      var nf = entrada ? A.limparNf(val("nf")) : "", nfSerie = entrada ? A.limpar(val("nfSerie")) : "";
      var nfEmissao = entrada ? (raiz.querySelector("#cx-emissao").value || "").trim() : "";
      var tentar = function (n) {
        var up = {}, usados = Object.assign({}, I.itens());
        linhas.forEach(function (l) {
          var cod = l.codigo, s = l.codigo ? saldos()[l.codigo] : null;
          if (!cod) {
            cod = A.gerarCodigo(usados);
            usados[cod] = true;
            up["almoxarifado/itens/" + cod] = { codigo: cod, produto: l.nome, marca: l.marca || "", categoria: l.categoria, unidade: l.unidade, criadoEm: I.agora(), criadoPorUid: eu.uid, criadoPorNome: eu.nome };
            (l.eans || []).forEach(function (e) { up["almoxarifado/eans/" + e] = { codigo: cod, em: I.agora(), porUid: eu.uid, porNome: eu.nome }; });
          }
          var qL = qtdExL(l);
          var mov = { tipo: tipo, codigo: cod, produto: l.nome, marca: l.marca || "", categoria: l.categoria || "", unidade: l.unidade || "", qtd: A.D.num(qL), qtdTxt: l.qtdTxt || A.D.fmt(qL, 0, false), obra: obra, observacao: "Modo caixa", em: I.agora(), responsavelUid: eu.uid, responsavelNome: eu.nome, nf: nf, nfSerie: nfSerie, nfEmissao: nfEmissao, dataChegada: chegada };
          var vuL = entrada ? vuEx(l) : null; // saída sem unitário: o extrato baixa pelo custo médio exato
          if (vuL) { var tL = A.D.mul(qL, vuL.f); mov.valorUnitario = A.D.num(vuL.f); mov.valorUnitarioTxt = vuL.txt; mov.valorTotal = A.D.num(tL); mov.valorTotalTxt = A.D.fmt(tL, 0, false); }
          var ipiL = entrada && l.ipi ? A.D.ler(l.ipi) : null;
          if (ipiL && A.D.cmp(ipiL.f, A.D.zero()) > 0) { mov.ipi = A.D.num(ipiL.f); mov.ipiTxt = ipiL.txt; }
          up["almoxarifado/movimentos/" + I.novaChave()] = mov;
        });
        return I.gravar(up).catch(function (e) {
          var tem = linhas.some(function (l) { return !l.codigo; });
          if (tem && n < 3 && String(e && (e.code || e.message)).indexOf("PERMISSION") >= 0) return tentar(n + 1); // código de 8 dígitos já existia: sorteia outro
          throw e;
        });
      };
      var resumo = C.totais(linhas, entrada), nl = linhas.length;
      return tentar(0).then(function () { return { resumo: resumo, nl: nl }; });
    }).then(function (r) {
      gravando = false;
      var quando = A.dataHoraSP(Date.now());
      linhas = [];
      montarDados(); // limpa NF/obra: a próxima remessa começa em branco
      pintarLista();
      mostrarUltimo("✔ <b>" + r.nl + " lançamento" + (r.nl === 1 ? "" : "s") + " gravado" + (r.nl === 1 ? "" : "s") + "</b> · " + A.fmtQtd(r.resumo.qtd) + " un" + (entrada ? " · " + A.fmtExatoRS(r.resumo.valorEx) : "") + " · " + esc(quando), "ok");
      I.aviso((entrada ? "Entrada" : "Retirada") + " gravada: " + r.nl + " lançamento" + (r.nl === 1 ? "" : "s"));
    }).catch(function (e) {
      gravando = false; totaisPe();
      var c = String(e && (e.code || e.message) || "");
      erroEl.textContent = c === "OFFLINE" ? "Sem conexão com a internet. Nada foi gravado. Volte a ter sinal e toque em Finalizar de novo." : c.indexOf("PERMISSION") >= 0 ? "Sem permissão para gravar com este usuário." : "Não foi possível gravar. Nada foi lançado; confira a internet e tente de novo.";
      bip("erro");
    });
  }

  /* ---------- abrir / fechar ---------- */
  function abrir() {
    if (raiz) return;
    tipo = "entrada"; linhas = []; chegada = ""; pausado = false; gravando = false; ultimo = { cod: "", em: 0 };
    destravarAudio();
    raiz = document.createElement("div");
    raiz.className = "cx m-entrada";
    raiz.setAttribute("role", "dialog");
    raiz.setAttribute("aria-modal", "true");
    raiz.setAttribute("aria-label", "Modo caixa");
    var h = '<div class="cx-cab"><div class="cx-tit"><h2>📷 Modo caixa</h2></div>';
    h += '<div class="cx-modo" role="group" aria-label="Tipo da operação"><button type="button" data-modo="entrada" aria-pressed="true">+ Entrada</button><button type="button" data-modo="saida" aria-pressed="false">− Retirada</button></div>';
    h += '<button type="button" class="ax-x" data-sair aria-label="Fechar">×</button></div>';
    h += '<div class="cx-corpo">';
    h += '<section class="cx-cam"><div class="cx-video-moldura"><div id="cx-leitor"></div><div class="cx-mira" aria-hidden="true"></div></div><p id="cx-cam-msg" class="cx-cam-msg" hidden></p>';
    h += '<div id="cx-ultimo" class="cx-ultimo" role="status" aria-live="polite">Aponte a câmera para o código de barras.</div>';
    h += '<div class="cx-cam-bts"><button type="button" class="cx-b prim" id="cx-cam-btn">📷 Ligar câmera</button><button type="button" class="cx-b sec" id="cx-lanterna" hidden>🔦 Lanterna</button></div>';
    h += '<form class="cx-manual" id="cx-manual"><label for="cx-codigo" class="sr">Bipar ou digitar o código</label><div><input id="cx-codigo" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="text" enterkeyhint="done" placeholder="Digitar código ou leitor USB"><button type="submit" class="cx-b">OK</button></div></form></section>';
    h += '<div class="cx-resto"><details class="cx-dados" id="cx-dados"><summary id="cx-dados-tit"></summary><div id="cx-dados-corpo"></div></details>';
    h += '<section class="cx-carrinho"><h3>Carrinho</h3><div id="cx-lista"></div></section></div>';
    h += "</div>";
    h += '<div class="cx-pe"><p class="hgi-erro" id="cx-erro" role="alert"></p><div class="cx-tot" id="cx-tot"></div><div class="cx-pe-bts"><button type="button" class="cx-b sec" id="cx-limpar">Limpar</button><button type="button" class="cx-b fin" id="cx-fin">Finalizar</button></div></div>';
    raiz.innerHTML = h;
    document.body.appendChild(raiz);
    document.body.classList.add("ax-travado");
    montarDados();
    pintarLista();
    totaisPe();

    raiz.addEventListener("click", function (e) {
      if (e.target.closest("[data-sair]")) { fechar(); return; }
      var m = e.target.closest("[data-modo]");
      if (m) { mudarModo(m.getAttribute("data-modo")); return; }
      if (e.target.closest("#cx-cam-btn")) { camLigada ? desligarCamera() : ligarCamera(); return; }
      var lb = e.target.closest("#cx-lanterna");
      if (lb && lb._tf) { var on = !lb.classList.contains("on"); lb._tf.apply(on).then(function () { lb.classList.toggle("on", on); }).catch(function () {}); return; }
      if (e.target.closest("#cx-fin")) { finalizar(); return; }
      if (e.target.closest("#cx-limpar")) { if (linhas.length && window.confirm("Limpar o carrinho?")) { linhas = []; pintarLista(); } return; }
      var ln = e.target.closest(".cx-linha");
      if (!ln) return;
      var l = linhas.filter(function (x) { return x.chave === ln.getAttribute("data-k"); })[0];
      if (!l) return;
      if (e.target.closest("[data-rm]")) { linhas = linhas.filter(function (x) { return x !== l; }); pintarLista(); return; }
      var d = e.target.closest("[data-dec],[data-inc]");
      if (d) {
        var novoEx = d.hasAttribute("data-inc") ? A.D.add(qtdExL(l), A.D.parse(1)) : A.D.sub(qtdExL(l), A.D.parse(1));
        var novo = A.D.num(novoEx);
        l.qtdTxt = null;
        if (novo <= 0) { linhas = linhas.filter(function (x) { return x !== l; }); pintarLista(); return; }
        if (tipo === "saida" && l.codigo && novo > saldoDe(l.codigo) + 1e-9) { bip("erro"); mostrarUltimo("✖ Saldo de <b>" + esc(l.nome) + "</b> é " + A.fmtQtd(saldoDe(l.codigo)) + " " + fmtUn(l), "erro"); return; }
        l.qtd = novo;
        atualizarLinhaDom(ln, l); totaisPe();
      }
    });
    raiz.addEventListener("change", function (e) { if (e.target && e.target.id === "cx-chegada") chegada = e.target.value; });
    raiz.addEventListener("input", function (e) {
      var ln = e.target.closest(".cx-linha");
      if (!ln) return;
      var l = linhas.filter(function (x) { return x.chave === ln.getAttribute("data-k"); })[0];
      if (!l) return;
      if (e.target.classList.contains("cx-q")) {
        var qr = A.D.ler(e.target.value);
        if (qr !== null && A.D.cmp(qr.f, A.D.zero()) > 0) { l.qtd = A.D.num(qr.f); l.qtdTxt = qr.txt; }
        else if (e.target.value.trim() === "") { return; }
        var t = ln.querySelector(".cx-l-tot"); if (t) t.textContent = totLinhaTxt(l);
        totaisPe();
      } else if (e.target.classList.contains("cx-ipi")) {
        l.ipi = e.target.value;
      } else if (e.target.classList.contains("cx-v")) {
        l.vu = e.target.value;
        var t2 = ln.querySelector(".cx-l-tot"); if (t2) t2.textContent = totLinhaTxt(l);
        totaisPe();
      }
    });
    raiz.addEventListener("focusout", function (e) {
      if (e.target.classList && e.target.classList.contains("cx-q")) {
        var ln = e.target.closest(".cx-linha");
        var l = linhas.filter(function (x) { return x.chave === ln.getAttribute("data-k"); })[0];
        if (l) {
          if (tipo === "saida" && l.codigo && l.qtd > saldoDe(l.codigo) + 1e-9) { l.qtd = saldoDe(l.codigo); mostrarUltimo("✖ Quantidade ajustada ao saldo de <b>" + esc(l.nome) + "</b>", "erro"); totaisPe(); }
          e.target.value = A.fmtQtd(l.qtd);
        }
      }
    });
    raiz.querySelector("#cx-manual").addEventListener("submit", function (e) {
      e.preventDefault();
      var inp = raiz.querySelector("#cx-codigo");
      var v = inp.value;
      inp.value = "";
      if (C.chaveEan(v)) { destravarAudio(); processar(v, "manual"); }
      if (window.matchMedia && matchMedia("(pointer:fine)").matches) inp.focus();
    });
    raiz.addEventListener("keydown", function (e) { if (e.key === "Escape" && !dlg) { var abertos = raiz.querySelector(".cb.aberto"); if (!abertos) fechar(); } });
    document.addEventListener("visibilitychange", aoVisivel);
    if (window.matchMedia && matchMedia("(pointer:fine)").matches) setTimeout(function () { var i = raiz && raiz.querySelector("#cx-codigo"); if (i) i.focus(); }, 40);
  }
  function aoVisivel() { if (document.visibilityState === "hidden" && camLigada) desligarCamera(); }
  function fechar() {
    if (linhas.length && !window.confirm("Há itens no carrinho que ainda não foram gravados. Sair mesmo assim?")) return;
    document.removeEventListener("visibilitychange", aoVisivel);
    var r = raiz;
    raiz = null;
    desligarCamera();
    I.fecharCombos();
    pausado = false; dlg = null;
    if (r) r.remove();
    document.body.classList.remove("ax-travado");
    scanner = null;
  }
  window.HGIAlmoxCaixa = { abrir: abrir, fechar: fechar };
})();
