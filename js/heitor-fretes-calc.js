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
  function semearDemo(hoje) {
    hoje = hoje || "2026-12-07";
    var y = +hoje.slice(0, 4), m = +hoje.slice(5, 7);
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var ym = y + "-" + pad(m);
    var base = Date.UTC(y, m - 1, 1, 12, 0);
    var d = function (dia, plusH) { return ym + "-" + pad(dia); };
    var em = function (dia, h) { return Date.UTC(y, m - 1, dia, 12 + (h || 0), 15); };
    return {
      d1: { data: d(2), obra: "Residencial Alfa", transportadora: "Trans Mini", placa: "ABC1D23", romaneio: "260010", nf: "45100", valor: 1850, em: em(2, 0), lancadoPorNome: "Heitor", observacao: "Carga completa" },
      d2: { data: d(4), obra: "Residencial Alfa", transportadora: "Trans Mini", placa: "ABC1D23", romaneio: "260012", nf: "", valor: 920.5, em: em(4, 1), lancadoPorNome: "Heitor", observacao: "" },
      d3: { data: d(5), obra: "Smart 36 Torre C", transportadora: "João Motoboy", placa: "RIT4A22", romaneio: "", nf: "45210", valor: 280, em: em(5, 0), lancadoPorNome: "Heitor", observacao: "Peças avulsas" },
      d4: { data: d(6), obra: "Residencial Beta", transportadora: "Trans Mini", placa: "XYZ2B10", romaneio: "260011", nf: "45180", valor: 1430, em: em(6, 2), lancadoPorNome: "Márcio", observacao: "" },
      d5: { data: d(7), obra: "Smart 36 Torre C", transportadora: "João Motoboy", placa: "RIT4A22", valor: 150, em: em(7, 0), lancadoPorNome: "Heitor", observacao: "Retorno" }
    };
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
    csvExtrato: csvExtrato
  };
});
