/* Fretes (pedido do Márcio, 07/12/2026): cálculos puros do extrato, totais e opções.
   Banco: /fretes/lancamentos e /fretes/auditoria. Só acesso total (Heitor e diretoria). */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HGIFretes = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  var CAMPOS_TEXTO = ["obra", "transportadora", "placa", "romaneio", "nf", "observacao", "lancadoPorNome"];

  function norm(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  }
  function limpar(s) {
    return String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  }
  function arred2(n) { return Math.round(n * 100) / 100; }
  function moeda(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === "number") return isFinite(v) ? arred2(v) : null;
    var s = String(v).trim();
    if (!s) return null;
    s = s.replace(/R\$\s?/gi, "").trim();
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^-?\d{1,3}(\.\d{3})+(\.\d{1,2})?$/.test(s)) {
      var p = s.lastIndexOf(".");
      if (s.length - p - 1 <= 2) s = s.slice(0, p).replace(/\./g, "") + s.slice(p);
      else s = s.replace(/\./g, "");
    }
    var n = Number(s);
    return isFinite(n) ? arred2(n) : null;
  }
  function fmtMoeda(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    return Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }
  function limparPlaca(s) {
    return limpar(s).toUpperCase().replace(/\s+/g, "");
  }
  function dataOk(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || ""); }
  function formatDataBR(iso) {
    if (!dataOk(iso)) return "";
    return iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4);
  }
  function diaSP(ms) {
    if (!ms) return "";
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
    } catch (e) {
      var d = new Date(ms);
      var y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
      return y + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
    }
  }
  function dataHoraSP(ms) {
    if (!ms) return "";
    try {
      var d = new Date(ms);
      var dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
      var hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
      return dia + " " + hora;
    } catch (e) { return ""; }
  }
  function horaSP(ms) {
    if (!ms) return "";
    try {
      return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
    } catch (e) { return ""; }
  }

  function ativo(l) { return !!(l && l.excluido !== true); }
  function lista(lancamentos) {
    return Object.keys(lancamentos || {}).map(function (id) { return Object.assign({ id: id }, lancamentos[id]); })
      .filter(function (l) { return ativo(l) && dataOk(l.data) && typeof l.valor === "number" && l.valor > 0 && limpar(l.obra) && limpar(l.transportadora); })
      .sort(function (a, b) {
        if (a.data !== b.data) return a.data < b.data ? -1 : 1;
        var ae = a.em || 0, be = b.em || 0;
        if (ae !== be) return ae - be;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
  }
  function filtrar(lin, filtro) {
    filtro = filtro || {};
    var de = dataOk(filtro.de) ? filtro.de : "";
    var ate = dataOk(filtro.ate) ? filtro.ate : "";
    var obra = norm(filtro.obra);
    var trans = norm(filtro.transportadora);
    var busca = norm(filtro.busca);
    return (lin || []).filter(function (l) {
      if (de && l.data < de) return false;
      if (ate && l.data > ate) return false;
      if (obra && norm(l.obra) !== obra) return false;
      if (trans && norm(l.transportadora) !== trans) return false;
      if (busca) {
        var txt = norm([l.obra, l.transportadora, l.placa, l.romaneio, l.nf, l.observacao, l.lancadoPorNome].join(" "));
        var toks = busca.split(" ").filter(Boolean);
        for (var i = 0; i < toks.length; i++) if (txt.indexOf(toks[i]) < 0) return false;
      }
      return true;
    });
  }
  function agrupar(lin, campo) {
    var map = {}, ord = [];
    (lin || []).forEach(function (l) {
      var k = limpar(l[campo]) || "(sem " + campo + ")";
      var n = norm(k);
      if (!map[n]) { map[n] = { nome: k, n: 0, valor: 0 }; ord.push(n); }
      map[n].n += 1;
      map[n].valor = arred2(map[n].valor + l.valor);
    });
    return ord.map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.valor - a.valor || (norm(a.nome) < norm(b.nome) ? -1 : 1); });
  }
  function totais(lin) {
    var n = 0, valor = 0;
    (lin || []).forEach(function (l) { n += 1; valor += l.valor; });
    return { n: n, valor: arred2(valor), porObra: agrupar(lin, "obra"), porTransportadora: agrupar(lin, "transportadora") };
  }
  function unicos(valores) {
    var map = {}, out = [];
    (valores || []).forEach(function (v) {
      v = limpar(v);
      if (!v) return;
      var n = norm(v);
      if (map[n]) return;
      map[n] = 1;
      out.push(v);
    });
    out.sort(function (a, b) { return norm(a) < norm(b) ? -1 : norm(a) > norm(b) ? 1 : 0; });
    return out;
  }
  function opcoes(lancamentos, campo, extras) {
    var vals = [];
    Object.keys(lancamentos || {}).forEach(function (id) {
      var l = lancamentos[id];
      if (!l) return;
      if (l[campo]) vals.push(l[campo]);
    });
    (extras || []).forEach(function (v) { vals.push(v); });
    return unicos(vals);
  }
  function nomesDeMapa(obj, campo) {
    var out = [];
    Object.keys(obj || {}).forEach(function (id) {
      var o = obj[id];
      if (!o || typeof o !== "object") return;
      var n = limpar(o[campo || "nome"] || (typeof o === "string" ? o : ""));
      if (n) out.push(n);
    });
    return out;
  }
  function obrasDe(entregas, filaRomaneio, romaneios, lancamentos) {
    var vals = [];
    nomesDeMapa(entregas, "nome").forEach(function (v) { vals.push(v); });
    nomesDeMapa(filaRomaneio, "nome").forEach(function (v) { vals.push(v); });
    nomesDeMapa(romaneios, "nome").forEach(function (v) { vals.push(v); });
    Object.keys(lancamentos || {}).forEach(function (id) {
      var l = lancamentos[id];
      if (l && l.obra) vals.push(l.obra);
    });
    return unicos(vals);
  }
  function romaneiosDe(romaneios, lancamentos) {
    var vals = [];
    Object.keys(romaneios || {}).forEach(function (id) {
      var r = romaneios[id];
      var n = r && (r.numero != null ? r.numero : id);
      if (n != null && n !== "") vals.push(String(n));
    });
    Object.keys(lancamentos || {}).forEach(function (id) {
      var l = lancamentos[id];
      if (l && l.romaneio) vals.push(l.romaneio);
    });
    return unicos(vals);
  }
  function snapshot(l) {
    l = l || {};
    return {
      data: l.data || "",
      obra: l.obra || "",
      transportadora: l.transportadora || "",
      placa: l.placa || "",
      romaneio: l.romaneio || "",
      nf: l.nf || "",
      valor: typeof l.valor === "number" ? l.valor : null,
      observacao: l.observacao || "",
      excluido: l.excluido === true
    };
  }
  function semearDemo(hoje, alvo) {
    hoje = hoje || "2026-12-07";
    var y = +hoje.slice(0, 4), m = +hoje.slice(5, 7);
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var ym = y + "-" + pad(m);
    var base = Date.UTC(y, m - 1, 1, 12, 0);
    var d = function (dia, plusH) { return ym + "-" + pad(dia); };
    var em = function (dia, h) { return Date.UTC(y, m - 1, dia, 12 + (h || 0), 15); };
    var out = {
      d1: { data: d(2), obra: "Residencial Alfa", transportadora: "Trans Mini", placa: "ABC1D23", romaneio: "260010", nf: "45100", valor: 1850, em: em(2, 0), lancadoPorNome: "Heitor", observacao: "Carga completa" },
      d2: { data: d(4), obra: "Residencial Alfa", transportadora: "Trans Mini", placa: "ABC1D23", romaneio: "260012", nf: "", valor: 920.5, em: em(4, 1), lancadoPorNome: "Heitor", observacao: "" },
      d3: { data: d(5), obra: "Smart 36 Torre C", transportadora: "João Motoboy", placa: "RIT4A22", romaneio: "", nf: "45210", valor: 280, em: em(5, 0), lancadoPorNome: "Heitor", observacao: "Peças avulsas" },
      d4: { data: d(6), obra: "Residencial Beta", transportadora: "Trans Mini", placa: "XYZ2B10", romaneio: "260011", nf: "45180", valor: 1430, em: em(6, 2), lancadoPorNome: "Márcio", observacao: "" },
      d5: { data: d(7), obra: "Smart 36 Torre C", transportadora: "João Motoboy", placa: "RIT4A22", valor: 150, em: em(7, 0), lancadoPorNome: "Heitor", observacao: "Retorno" }
    };
    return ajustarDemo(out, alvo);
  }
  function ajustarDemo(pack, alvo) {
    if (typeof alvo !== "number" || !isFinite(alvo) || alvo <= 0) return pack;
    var soma = 0;
    Object.keys(pack).forEach(function (k) { soma += pack[k].valor || 0; });
    soma = arred2(soma);
    if (!soma) return pack;
    var dif = arred2(alvo - soma);
    if (dif > 0) {
      var base = pack.d5 || pack[Object.keys(pack)[0]];
      pack.dx = {
        data: base.data, obra: "Residencial Gama", transportadora: "Trans Leste",
        placa: "GAM3A01", romaneio: "", nf: "", valor: dif, em: (base.em || 0) + 3600000,
        lancadoPorNome: "Heitor", observacao: "Ajuste visual da barra (exemplo)"
      };
    } else if (dif < 0) {
      var f = alvo / soma, keys = Object.keys(pack), acc = 0, i, k;
      for (i = 0; i < keys.length; i++) {
        k = keys[i];
        if (i === keys.length - 1) pack[k].valor = arred2(alvo - acc);
        else { pack[k].valor = arred2(pack[k].valor * f); acc = arred2(acc + pack[k].valor); }
        if (pack[k].valor <= 0) pack[k].valor = 0.01;
      }
    }
    return pack;
  }

  /* Limites da barra de acumulado (pedido do Márcio, 07/12/2026). Troque aqui se a régua mudar. */
  var LIMITES = {
    FAIXA: 5000,     /* troca de cor a cada R$ 5 mil */
    ALERTA: 20000,   /* acima disto: aviso piscando */
    CRITICO: 25000,  /* acima disto: vermelho piscando */
    ESCALA: 30000    /* fundo da barra; acima disto a barra fica cheia e mostra o excedente */
  };
  /* Faixas: a cor muda quando o valor PASSA o teto (passou de 5k, 10k…; alerta ao passar de 20k; crítico ao passar de 25k). */
  var FAIXAS = [
    { id: "verde",      ate: 5000,   cor: "#16a34a", fundo: "linear-gradient(90deg,#15803d,#4ade80)", nome: "0 a 5 mil" },
    { id: "lima",       ate: 10000,  cor: "#65a30d", fundo: "linear-gradient(90deg,#4d7c0f,#a3e635)", nome: "5 a 10 mil" },
    { id: "amarelo",    ate: 15000,  cor: "#ca8a04", fundo: "linear-gradient(90deg,#a16207,#facc15)", nome: "10 a 15 mil" },
    { id: "laranja",    ate: 20000,  cor: "#E87731", fundo: "linear-gradient(90deg,#c85d1c,#ff9a52)", nome: "15 a 20 mil" },
    { id: "alerta",     ate: 25000,  cor: "#c2410c", fundo: "linear-gradient(90deg,#9a3412,#ea580c)", nome: "20 a 25 mil", alerta: "atencao", texto: "Atenção: frete acima de R$ 20 mil" },
    { id: "critico",    ate: Infinity, cor: "#b91c1c", fundo: "linear-gradient(90deg,#7f1d1d,#ef4444)", nome: "acima de 25 mil", alerta: "critico", texto: "Limite crítico: acima de R$ 25 mil" }
  ];
  function faixaDe(valor) {
    valor = typeof valor === "number" && isFinite(valor) ? valor : 0;
    var i, f;
    for (i = 0; i < FAIXAS.length; i++) {
      f = FAIXAS[i];
      if (valor <= f.ate) return f;
    }
    return FAIXAS[FAIXAS.length - 1];
  }
  function barraMes(valor) {
    valor = typeof valor === "number" && isFinite(valor) && valor > 0 ? arred2(valor) : 0;
    var L = LIMITES, f = faixaDe(valor);
    var pct = L.ESCALA ? Math.min(100, arred2((valor / L.ESCALA) * 100)) : 0;
    var excedente = valor > L.ESCALA ? arred2(valor - L.ESCALA) : 0;
    var marcas = [];
    var m;
    for (m = L.FAIXA; m <= L.ESCALA; m += L.FAIXA) marcas.push(m);
    return {
      valor: valor,
      escala: L.ESCALA,
      faixa: L.FAIXA,
      alertaEm: L.ALERTA,
      criticoEm: L.CRITICO,
      pct: pct,
      excedente: excedente,
      id: f.id,
      cor: f.cor,
      fundo: f.fundo,
      nomeFaixa: f.nome,
      alerta: f.alerta || "",
      textoAlerta: f.texto || "",
      marcas: marcas
    };
  }
  function ultimoDiaMes(ym) {
    if (!/^\d{4}-\d{2}$/.test(ym || "")) return 0;
    return new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
  }
  function periodoMes(ym) {
    var u = ultimoDiaMes(ym);
    if (!u) return { de: "", ate: "" };
    return { de: ym + "-01", ate: ym + "-" + (u < 10 ? "0" : "") + u };
  }
  function kpisMes(lin) {
    var t = totais(lin);
    return {
      n: t.n,
      valor: t.valor,
      media: t.n ? arred2(t.valor / t.n) : 0,
      maiorObra: t.porObra[0] || null,
      porObra: t.porObra,
      porTransportadora: t.porTransportadora
    };
  }
  function evolucaoDiaria(lin, ym) {
    var u = ultimoDiaMes(ym), out = [], por = {}, i, iso, v, acum = 0, pad;
    if (!u) return out;
    (lin || []).forEach(function (l) {
      if (!l || !l.data || l.data.slice(0, 7) !== ym) return;
      por[l.data] = arred2((por[l.data] || 0) + (l.valor || 0));
    });
    pad = function (d) { return ym + "-" + (d < 10 ? "0" : "") + d; };
    for (i = 1; i <= u; i++) {
      iso = pad(i);
      v = por[iso] || 0;
      acum = arred2(acum + v);
      out.push({ data: iso, dia: i, valor: v, acum: acum });
    }
    return out;
  }
  function fmtMil(n) {
    if (n == null || !isFinite(n)) return "";
    if (n === 0) return "0";
    if (Math.abs(n) >= 1000 && n % 1000 === 0) return (n / 1000) + " mil";
    return fmtMoeda(n);
  }
  function escHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  /* HTML da barra (dashboard e versão compacta no Acumulado do mês). */
  function htmlBarra(bar, opt) {
    opt = opt || {};
    bar = bar || barraMes(0);
    var L = LIMITES, compact = !!opt.compact;
    var titulo = opt.titulo || (compact ? "Fretes contratados no mês" : "Acumulado de fretes no mês");
    var segs = Math.round(L.ESCALA / L.FAIXA), i, h = "", ini, fim, cheio, parte, left;
    var cls = "ft-gauge" + (compact ? " compact" : "") + (bar.alerta ? " alerta " + bar.alerta : "") + " faixa-" + bar.id;
    h += '<div class="' + cls + '" style="--ft-cor:' + escHtml(bar.cor) + ';--ft-pct:' + bar.pct + '%" data-faixa="' + escHtml(bar.id) + '">';
    h += '<div class="ft-gauge-topo"><div class="ft-gauge-tit">' + escHtml(titulo) + ' <b>' + escHtml(fmtMoeda(bar.valor)) + "</b></div>";
    h += '<div class="ft-gauge-pct">' + (bar.excedente ? "acima da escala" : bar.pct.toLocaleString("pt-BR", { maximumFractionDigits: 0 }) + "%") + "</div></div>";
    h += '<div class="ft-gauge-trilha" role="progressbar" aria-valuemin="0" aria-valuemax="' + L.ESCALA + '" aria-valuenow="' + bar.valor + '" aria-label="' + escHtml(titulo) + '">';
    for (i = 0; i < segs; i++) {
      ini = i * L.FAIXA;
      fim = (i + 1) * L.FAIXA;
      cheio = bar.valor >= fim ? 100 : (bar.valor <= ini ? 0 : Math.min(100, ((bar.valor - ini) / L.FAIXA) * 100));
      parte = faixaDe(fim - 0.01);
      h += '<span class="ft-seg faixa-' + parte.id + (cheio > 0 && cheio < 100 ? " atual" : "") + (cheio >= 100 ? " cheio" : "") + '" style="--seg-cor:' + parte.cor + '"><i style="width:' + cheio + '%;background:' + parte.fundo + '"></i></span>';
    }
    h += "</div>";
    h += '<div class="ft-gauge-marcas"><span>0</span>';
    for (i = 0; i < bar.marcas.length; i++) {
      left = (bar.marcas[i] / L.ESCALA) * 100;
      h += '<span class="mk' + (bar.marcas[i] === L.ALERTA || bar.marcas[i] === L.CRITICO ? " mk-limite" : "") + '" style="left:' + left + '%">' + escHtml(fmtMil(bar.marcas[i])) + "</span>";
    }
    h += "</div>";
    if (bar.excedente) h += '<div class="ft-gauge-exc">+' + escHtml(fmtMoeda(bar.excedente)) + " acima da escala de " + escHtml(fmtMoeda(L.ESCALA)) + " (barra cheia)</div>";
    if (bar.alerta) h += '<div class="ft-alerta ' + bar.alerta + '" role="status">⚠ ' + escHtml(bar.textoAlerta) + "</div>";
    else if (!compact) h += '<div class="ft-gauge-sub">Faixa ' + escHtml(bar.nomeFaixa) + " · régua até " + escHtml(fmtMoeda(L.ESCALA)) + " · alerta acima de " + escHtml(fmtMoeda(L.ALERTA)) + "</div>";
    h += "</div>";
    return h;
  }
  function csvCampo(s) {
    s = String(s == null ? "" : s);
    if (/[;"\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function csvExtrato(linhas) {
    var cab = ["Data do frete", "Lançado em", "Obra", "Transportadora", "Placa", "Romaneio", "NF", "Valor (R$)", "Observação", "Lançado por", "Atualizado em", "Atualizado por"];
    var out = [cab.join(";")];
    (linhas || []).forEach(function (l) {
      out.push([
        formatDataBR(l.data) || l.data,
        dataHoraSP(l.em),
        l.obra || "",
        l.transportadora || "",
        l.placa || "",
        l.romaneio || "",
        l.nf || "",
        l.valor == null ? "" : String(l.valor).replace(".", ","),
        l.observacao || "",
        l.lancadoPorNome || "",
        l.atualizadoEm ? dataHoraSP(l.atualizadoEm) : "",
        l.atualizadoPorNome || ""
      ].map(csvCampo).join(";"));
    });
    return "\ufeff" + out.join("\r\n");
  }

  return {
    CAMPOS_TEXTO: CAMPOS_TEXTO,
    norm: norm,
    limpar: limpar,
    limparPlaca: limparPlaca,
    moeda: moeda,
    arred2: arred2,
    fmtMoeda: fmtMoeda,
    dataOk: dataOk,
    formatDataBR: formatDataBR,
    diaSP: diaSP,
    dataHoraSP: dataHoraSP,
    horaSP: horaSP,
    lista: lista,
    filtrar: filtrar,
    totais: totais,
    opcoes: opcoes,
    obrasDe: obrasDe,
    romaneiosDe: romaneiosDe,
    unicos: unicos,
    snapshot: snapshot,
    semearDemo: semearDemo,
    ajustarDemo: ajustarDemo,
    LIMITES: LIMITES,
    FAIXAS: FAIXAS,
    faixaDe: faixaDe,
    barraMes: barraMes,
    ultimoDiaMes: ultimoDiaMes,
    periodoMes: periodoMes,
    kpisMes: kpisMes,
    evolucaoDiaria: evolucaoDiaria,
    fmtMil: fmtMil,
    htmlBarra: htmlBarra,
    csvExtrato: csvExtrato
  };
});
