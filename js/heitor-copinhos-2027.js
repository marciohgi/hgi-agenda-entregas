/* 3 Abas Estratégicas 2027 no Painel Heitor:
   1. Copo Anual 2027 (meta R$ 12M, 4 copos, pulverização por construtora, fracionamento por obra, evolução no tempo)
   2. Copos Mensais (12 copinhos Jan-Dez, filtros completos, detalhe do mês + Sprints S1-S4 com destaque S3/S4)
   3. Prateleira & KPIs 2027 (Reunião da Prateleira com simulador local, cobertura 30 dias, 5 KPIs, Matriz por Padrão + DRE, Empenho 30 dias)
   100% SOMENTE-LEITURA sobre /entregas, /clientes e /empreendimentos. ZERO dados inventados. */
(function () {
  var C = window.HGICopinhos2027;
  var calc = window.HGICalc;
  if (!C || !calc) return;

  var elAnual = document.getElementById("app-copo-anual");
  var elMensais = document.getElementById("app-copos-mensais");
  var elPrat = document.getElementById("app-prateleira");
  if (!elAnual || !elMensais || !elPrat) return;

  var esc = calc.esc;
  var brl = function (n) { return calc.formatBRL(n || 0); };
  var kFmt = function (n) {
    if (n == null) return "—";
    if (Math.abs(n) >= 1000000) return "R$ " + (n / 1000000).toFixed(2).replace(".", ",") + "M";
    if (Math.abs(n) >= 1000) return "R$ " + Math.round(n / 1000) + "k";
    return brl(n);
  };
  var pctFmt = function (n) { return (n == null ? "—" : String(n).replace(".", ",") + "%"); };
  var brData = function (iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "Sem data"; };

  var fontes = { entregas: {}, clientes: {}, empreendimentos: {} };
  var registros = [];
  var hoje = calc.hojeSP();
  var uid = 0;

  var stAnual = { ano: "2027", serie: "faturamento" };
  var stMensal = { ano: "2027", mes: "", construtora: "", obra: "", status: "", tipo: "", mesDetalhe: 1 };
  var stPrat = { selecionados: {} };

  function recalc() {
    registros = C.consolidarRegistros(fontes);
    renderVisivel();
  }

  function renderVisivel() {
    if (!elAnual.hidden) renderAnual();
    if (!elMensais.hidden) renderMensais();
    if (!elPrat.hidden) renderPrateleira();
  }

  /* ---------- SVG de Copo Líquido ---------- */
  function svgCopo(pct, cor, tamanho) {
    var p = pct == null ? 0 : Math.max(0, Math.min(100, pct));
    var id = "c27clip" + (++uid);
    var big = tamanho !== "mini";
    var w = big ? 84 : 46, h = big ? 112 : 62;
    var yTop = big ? 10 : 6, yBot = big ? 104 : 57;
    var hInt = yBot - yTop;
    var yLiq = yBot - (hInt * p / 100);
    var fill = cor === "verde" ? "#22c55e" : cor === "azul" ? "#38bdf8" : cor === "mudo" ? "#52525b" : "#E87731";
    var fill2 = cor === "verde" ? "#4ade80" : cor === "azul" ? "#7dd3fc" : cor === "mudo" ? "#71717a" : "#ff9248";
    var poly = big ? "10,8 74,8 66,104 18,104" : "5,5 41,5 36,57 10,57";
    var s = '<svg class="' + (big ? "c27-copo-svg" : "c27-mes-svg") + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true">';
    s += '<defs><clipPath id="' + id + '"><polygon points="' + poly + '"/></clipPath></defs>';
    s += '<polygon points="' + poly + '" fill="#0f0f10" stroke="#3f3f46" stroke-width="' + (big ? 2.2 : 1.6) + '"/>';
    if (p > 0) {
      s += '<g clip-path="url(#' + id + ')">';
      s += '<rect x="0" y="' + yLiq.toFixed(1) + '" width="' + w + '" height="' + (yBot - yLiq + 4).toFixed(1) + '" fill="' + fill + '" fill-opacity="0.88"/>';
      s += '<rect x="0" y="' + yLiq.toFixed(1) + '" width="' + w + '" height="' + (big ? 4 : 2.5) + '" fill="' + fill2 + '"/>';
      s += "</g>";
    }
    if (big) {
      // Linha de 50% e 100%
      var y50 = yTop + hInt * 0.5;
      s += '<line x1="16" y1="' + y50.toFixed(1) + '" x2="68" y2="' + y50.toFixed(1) + '" stroke="rgba(255,255,255,.18)" stroke-dasharray="3 3" stroke-width="1"/>';
    }
    s += '<polygon points="' + poly + '" fill="none" stroke="' + (pct >= 100 ? "#22c55e" : "#52525b") + '" stroke-width="' + (big ? 2 : 1.4) + '"/>';
    s += "</svg>";
    return s;
  }

  function bloco4Copos(res, rotuloMeta) {
    var h = '<section class="c27-copos4">';
    // 1. Vendido / Saldo de Contrato
    h += '<article class="c27-copo-card destaque">';
    h += '<span class="c27-copo-tag">1 · Vendido / Saldo Contrato</span>';
    h += svgCopo(res.pctVendido, res.pctVendido >= 100 ? "verde" : "laranja");
    h += '<div class="c27-copo-val">' + brl(res.vendido) + "</div>";
    h += '<div class="c27-copo-pct">' + pctFmt(res.pctVendido) + " da meta</div>";
    h += '<div class="c27-copo-sub">' + res.obras + " obra(s) · " + res.aptos + " aptos/kits<br>" + esc(rotuloMeta) + "</div>";
    h += "</article>";

    // 2. Produzido
    h += '<article class="c27-copo-card">';
    h += '<span class="c27-copo-tag">2 · Produzido</span>';
    h += svgCopo(res.pctProduzido, "laranja");
    h += '<div class="c27-copo-val">' + brl(res.produzido) + "</div>";
    h += '<div class="c27-copo-pct">' + pctFmt(res.pctProduzido) + " da meta</div>";
    h += '<div class="c27-copo-sub">' + res.aptosConcluidos + " de " + res.aptos + " aptos concluídos</div>";
    h += "</article>";

    // 3. Faturado
    h += '<article class="c27-copo-card">';
    h += '<span class="c27-copo-tag">3 · Faturado</span>';
    h += svgCopo(res.pctFaturado, "azul");
    h += '<div class="c27-copo-val">' + brl(res.faturado) + "</div>";
    h += '<div class="c27-copo-pct">' + pctFmt(res.pctFaturado) + " da meta</div>";
    h += '<div class="c27-copo-sub">Obras entregues/concluídas<br>A faturar: ' + brl(Math.max(0, res.vendido - res.faturado)) + "</div>";
    h += "</article>";

    // 4. Recebido (sem dado real no RTDB -> transparente!)
    h += '<article class="c27-copo-card">';
    h += '<span class="c27-copo-tag">4 · Recebido (Caixa)</span>';
    h += svgCopo(0, "mudo");
    h += '<div class="c27-copo-val vazio">Sem lançamento</div>';
    h += '<div class="c27-copo-pct" style="color:var(--hz-mudo)">Aguardando dado financeiro</div>';
    h += '<div class="c27-copo-sub">O banco ainda não tem campo de data/valor efetivamente recebido em caixa.</div>';
    h += "</article>";
    h += "</section>";
    return h;
  }

  /* ---------- Gráfico SVG Evolução Jan-Dez ---------- */
  function svgEvolucao(meses, serie) {
    var w = 720, h = 210, pl = 56, pr = 18, pt = 20, pb = 30;
    var gw = w - pl - pr, gh = h - pt - pb;
    var vals = meses.map(function (m) {
      if (serie === "aptos") return m.aptos;
      if (serie === "otif") return m.otifPct;
      return m.faturado > 0 ? m.faturado : m.vendido;
    });
    var maxV = 0;
    if (serie === "otif") maxV = 100;
    else {
      vals.forEach(function (v) { if (v != null && v > maxV) maxV = v; });
      if (serie === "faturamento" && maxV < 100000) maxV = 1000000;
      else if (maxV <= 0) maxV = 100;
      else maxV = maxV * 1.15;
    }

    var svg = '<svg class="c27-chart-svg" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Evolução mês a mês">';
    // Linhas de grade
    for (var g = 0; g <= 4; g++) {
      var gy = pt + gh - (gh * g / 4);
      var gv = maxV * g / 4;
      var lbl = serie === "otif" ? Math.round(gv) + "%" : serie === "aptos" ? String(Math.round(gv)) : kFmt(gv);
      svg += '<line x1="' + pl + '" y1="' + gy.toFixed(1) + '" x2="' + (w - pr) + '" y2="' + gy.toFixed(1) + '" stroke="#26262d" stroke-width="1"/>';
      svg += '<text x="' + (pl - 6) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="#9ca3af" font-size="10">' + esc(lbl) + "</text>";
    }
    // Linha de meta OTIF 96% ou Faturamento 1M
    if (serie === "otif") {
      var y96 = pt + gh - (gh * 0.96);
      svg += '<line x1="' + pl + '" y1="' + y96.toFixed(1) + '" x2="' + (w - pr) + '" y2="' + y96.toFixed(1) + '" stroke="#22c55e" stroke-dasharray="4 3" stroke-width="1.2"/>';
      svg += '<text x="' + (w - pr) + '" y="' + (y96 - 4).toFixed(1) + '" text-anchor="end" fill="#86efac" font-size="10" font-weight="700">Meta 96%</text>';
    } else if (serie === "faturamento" && maxV >= 1000000) {
      var y1m = pt + gh - (gh * (1000000 / maxV));
      svg += '<line x1="' + pl + '" y1="' + y1m.toFixed(1) + '" x2="' + (w - pr) + '" y2="' + y1m.toFixed(1) + '" stroke="#E87731" stroke-dasharray="4 3" stroke-width="1.2"/>';
      svg += '<text x="' + (w - pr) + '" y="' + (y1m - 4).toFixed(1) + '" text-anchor="end" fill="#ff9248" font-size="10" font-weight="700">Meta R$ 1M/mês</text>';
    }

    var step = gw / 12;
    var pts = [];
    meses.forEach(function (m, i) {
      var cx = pl + step * i + step / 2;
      var v = vals[i];
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (h - 9) + '" text-anchor="middle" fill="#a1a1aa" font-size="11" font-weight="700">' + m.mes3 + "</text>";
      if (serie !== "otif") {
        var bh = v > 0 ? Math.max(3, (v / maxV) * gh) : 0;
        var by = pt + gh - bh;
        if (bh > 0) {
          var corBar = (serie === "faturamento" && m.faturado === 0 && m.vendido > 0) ? "#E87731" : "#ff9248";
          var opBar = (serie === "faturamento" && m.faturado === 0 && m.vendido > 0) ? "0.55" : "0.92";
          svg += '<rect x="' + (cx - 14).toFixed(1) + '" y="' + by.toFixed(1) + '" width="28" height="' + bh.toFixed(1) + '" rx="4" fill="' + corBar + '" fill-opacity="' + opBar + '"/>';
          var topLbl = serie === "aptos" ? String(v) : kFmt(v);
          svg += '<text x="' + cx.toFixed(1) + '" y="' + (by - 4).toFixed(1) + '" text-anchor="middle" fill="#f4f4f5" font-size="10" font-weight="700">' + esc(topLbl) + "</text>";
        }
      } else if (v != null) {
        var cy = pt + gh - (v / 100) * gh;
        pts.push(cx.toFixed(1) + "," + cy.toFixed(1));
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4.5" fill="' + (v >= 96 ? "#22c55e" : "#E87731") + '" stroke="#0f0f10" stroke-width="1.5"/>';
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (cy - 8).toFixed(1) + '" text-anchor="middle" fill="#fff" font-size="10" font-weight="700">' + pctFmt(v) + "</text>";
      }
    });
    if (serie === "otif" && pts.length > 1) {
      svg += '<polyline points="' + pts.join(" ") + '" fill="none" stroke="#E87731" stroke-width="2.2"/>';
    }
    svg += "</svg>";
    return svg;
  }

  /* ========================================================================
     ABA 1: COPO ANUAL 2027
     ======================================================================== */
  function renderAnual() {
    var ano = stAnual.ano;
    var doAno = C.filtrarRegistros(registros, { ano: ano });
    var res = C.resumirConjunto(doAno, C.METAS_2027.faturamentoAnual);
    var pulv = C.pulverizacaoConstrutoras(doAno, C.METAS_2027.faturamentoAnual);
    var meses = C.resumoMensalAno(registros, ano);
    var falta = Math.max(0, C.METAS_2027.faturamentoAnual - res.vendido);

    var h = '<div class="c27-wrap">';
    h += '<header class="c27-top"><div class="c27-top-tit">';
    h += '<h2>Copo Anual ' + esc(ano) + ' <span class="c27-selo">uso interno · diretoria</span></h2>';
    h += '<p>Meta global R$ 12.000.000/ano · Faltam <b>' + brl(falta) + "</b> para encher o copo anual (" + res.obras + " obras no banco para " + esc(ano) + ")</p>";
    h += '</div><div class="c27-controles">';
    h += '<div class="c27-ano-btns" role="group" aria-label="Selecionar ano">';
    ["2027", "2026"].forEach(function (a) {
      h += '<button type="button" data-c27-ano="' + a + '" class="' + (ano === a ? "ativo" : "") + '">' + a + (a === "2026" ? " (histórico)" : " (meta 12M)") + "</button>";
    });
    h += "</div></div></header>";

    if (res.semValor > 0) {
      h += '<div class="c27-alerta info"><span>ℹ️</span><div><b>' + res.semValor + " obra(s) em " + esc(ano) + "</b> estão sem valor de kit cadastrado no banco e entram com R$ 0,00 na soma (nenhum valor foi estimado).</div></div>";
    }
    if (pulv.temRisco && pulv.maior) {
      h += '<div class="c27-alerta warn"><span>⚠️</span><div><b>Alerta de concentração de risco:</b> a construtora <b>' + esc(pulv.maior.construtora) + "</b> concentra <b>" + pctFmt(pulv.maior.pctCarteira) + "</b> da carteira de " + esc(ano) + " (limite saudável de pulverização: até 30% por cliente). Use isso para direcionar a estratégia comercial.</div></div>";
    }

    h += bloco4Copos(res, "Meta anual: R$ 12.000.000");

    // Pulverização por Construtora + Fracionamento por Obra
    h += '<section class="c27-grid2">';
    h += '<div class="c27-card"><div class="c27-card-hd"><h3>Pulverização por Construtora</h3><small>% na carteira ' + esc(ano) + " · alerta &gt; 30%</small></div>";
    if (!pulv.itens.length) {
      h += '<p class="c27-vazio">Nenhuma obra cadastrada em ' + esc(ano) + ' ainda. Cadastre contratos em <a href="cliente.html" style="color:var(--hz-lar2)">Cadastro de Cliente</a> ou alterne para 2026 para ver o histórico real.</p>';
    } else {
      h += '<div class="c27-pulv-lista">';
      pulv.itens.forEach(function (c) {
        h += '<div class="c27-pulv-item"><div class="c27-pulv-row">';
        h += '<span class="c27-pulv-nome">' + esc(c.construtora) + (c.riscoConcentracao ? ' <span class="c27-pill risco">Concentração &gt;30%</span>' : "") + "</span>";
        h += '<span class="c27-pulv-nums"><b>' + pctFmt(c.pctCarteira) + "</b> · " + brl(c.valor) + " · " + c.qtd + " aptos</span>";
        h += '</div><div class="c27-bar-bg"><div class="c27-bar-fill' + (c.riscoConcentracao ? " risco" : "") + '" style="width:' + Math.min(100, c.pctCarteira) + '%"></div></div></div>';
      });
      h += "</div>";
    }
    h += "</div>";

    // Tabela Fracionada por Obra
    h += '<div class="c27-card"><div class="c27-card-hd"><h3>Fracionamento por Obra</h3><small>' + doAno.length + " lançamento(s) em " + esc(ano) + "</small></div>";
    if (!doAno.length) {
      h += '<p class="c27-vazio">Sem obras lançadas para ' + esc(ano) + ".</p>";
    } else {
      var ord = doAno.slice().sort(function (a, b) { return b.valor - a.valor || (a.data || "").localeCompare(b.data || ""); });
      h += '<div class="c27-tab-wrap"><table class="c27-tab"><thead><tr><th>Construtora</th><th>Obra</th><th>Padrão</th><th>Status</th><th class="num">Aptos/Kits</th><th class="num">Valor</th><th class="num">% Meta 12M</th></tr></thead><tbody>';
      ord.forEach(function (r) {
        var pm = Math.round((r.valor / C.METAS_2027.faturamentoAnual) * 10000) / 100;
        var pCls = r.status === "concluido" ? "ok" : r.status === "contrato" ? "mudo" : "lar";
        h += "<tr><td>" + esc(r.construtora) + '</td><td class="obra-nome">' + esc(r.nome) + '<br><small style="color:var(--hz-mudo);font-weight:400">' + brData(r.data) + " · " + esc(C.rotuloTipo(r.tipo)) + "</small></td>";
        h += "<td>" + esc(r.padrao) + '</td><td><span class="c27-pill ' + pCls + '">' + esc(C.rotuloStatus(r.status)) + "</span></td>";
        h += '<td class="num">' + r.qtd + '</td><td class="num">' + (r.semValor ? '<span style="color:var(--hz-mudo)">Sem valor</span>' : brl(r.valor)) + '</td><td class="num">' + pctFmt(pm) + "</td></tr>";
      });
      h += "</tbody></table></div>";
    }
    h += "</div></section>";

    // Evolução no Tempo
    h += '<section class="c27-card"><div class="c27-card-hd"><div><h3>Evolução no Tempo · ' + esc(ano) + '</h3><small>Comparativo mês a mês (Jan–Dez) em excelência operacional e financeira</small></div>';
    h += '<div class="c27-serie-btns">';
    [["faturamento", "Faturamento / Vendido (R$)"], ["aptos", "Apartamentos (Qtd)"], ["otif", "OTIF · Assertividade (%)"]].forEach(function (par) {
      h += '<button type="button" data-c27-serie="' + par[0] + '" class="' + (stAnual.serie === par[0] ? "ativo" : "") + '">' + par[1] + "</button>";
    });
    h += "</div></div>";
    h += '<div class="c27-chart-box">' + svgEvolucao(meses, stAnual.serie) + "</div>";
    if (stAnual.serie === "otif") {
      h += '<p style="margin:8px 0 0;font-size:12px;color:var(--hz-mudo)">OTIF calculado sobre entregas concluídas com data prevista e data de conclusão real: <b>' + (res.otifPct != null ? pctFmt(res.otifPct) + " (" + res.otifNoPrazo + "/" + res.otifTotal + " no prazo)" : "Sem entregas concluídas em " + esc(ano)) + "</b>.</p>";
    }

    // Metas de Excelência 2027
    h += '<div class="c27-metas5">';
    h += '<div class="c27-meta-mini"><span>Meta Faturamento</span><b>R$ 12M / ano</b><small>R$ 1M/mês · R$ 250k/sem</small></div>';
    h += '<div class="c27-meta-mini"><span>Meta Margem EBITDA</span><b>22%</b><small>Aguardando custo por obra</small></div>';
    h += '<div class="c27-meta-mini"><span>Meta Reserva Caixa</span><b>R$ 600 mil</b><small>Aguardando lançamento</small></div>';
    h += '<div class="c27-meta-mini"><span>Meta Produção Diária</span><b>75 aptos/dia</b><small>Atual: 50 · 12/mesa</small></div>';
    h += '<div class="c27-meta-mini"><span>Meta OTIF Entrega</span><b>96%</b><small>Real ' + esc(ano) + ": " + (res.otifPct != null ? pctFmt(res.otifPct) : "Sem dado") + "</small></div>";
    h += "</div></section>";

    h += "</div>";
    elAnual.innerHTML = h;
  }

  /* ========================================================================
     ABA 2: COPOS MENSAIS (12 COPINHOS + FILTROS + SPRINT S1-S4)
     ======================================================================== */
  function renderMensais() {
    var ano = stMensal.ano;
    var doAnoBase = C.filtrarRegistros(registros, { ano: ano });
    var construtoras = [];
    var seenC = {};
    doAnoBase.forEach(function (r) { if (!seenC[r.construtora]) { seenC[r.construtora] = 1; construtoras.push(r.construtora); } });
    construtoras.sort();

    var filtradosAno = C.filtrarRegistros(registros, {
      ano: ano,
      construtora: stMensal.construtora,
      obra: stMensal.obra,
      status: stMensal.status,
      tipo: stMensal.tipo
    });
    var meses = C.resumoMensalAno(filtradosAno, ano);
    var mesAtivo = stMensal.mes ? +stMensal.mes : stMensal.mesDetalhe;
    var dadosMes = meses[mesAtivo - 1] || meses[0];
    var sprints = C.sprintsMes(dadosMes.registros, ano, mesAtivo);

    var h = '<div class="c27-wrap">';
    h += '<header class="c27-top"><div class="c27-top-tit">';
    h += '<h2>Copos Mensais · ' + esc(ano) + ' <span class="c27-selo">uso interno · diretoria</span></h2>';
    h += "<p>12 copinhos (Jan–Dez) · meta referência R$ 1.000.000/mês · clique em qualquer mês para abrir o detalhe e o Sprint S1–S4</p>";
    h += '</div><div class="c27-controles"><button type="button" class="c27-link-btn" data-c27-limpar="1">Limpar filtros</button></div></header>';

    // Barra de Filtros
    h += '<section class="c27-filtros">';
    h += '<label>Ano<select data-c27-f="ano"><option value="2027"' + (ano === "2027" ? " selected" : "") + '>2027 (Meta 12M)</option><option value="2026"' + (ano === "2026" ? " selected" : "") + ">2026 (Histórico)</option></select></label>";
    h += '<label>Mês<select data-c27-f="mes"><option value="">Todos (Jan–Dez)</option>';
    C.MESES_NOME.forEach(function (nm, idx) {
      var m = String(idx + 1);
      h += '<option value="' + m + '"' + (stMensal.mes === m ? " selected" : "") + ">" + nm + "</option>";
    });
    h += "</select></label>";
    h += '<label>Construtora<select data-c27-f="construtora"><option value="">Todas</option>';
    construtoras.forEach(function (c) {
      h += '<option value="' + esc(c) + '"' + (stMensal.construtora === c ? " selected" : "") + ">" + esc(c) + "</option>";
    });
    h += "</select></label>";
    h += '<label>Obra<input type="search" data-c27-f="obra" placeholder="Buscar obra..." value="' + esc(stMensal.obra) + '"></label>';
    h += '<label>Status<select data-c27-f="status"><option value="">Todos</option>';
    [["contrato", "Contrato fechado"], ["producao", "Em produção"], ["concluido", "Concluído"]].forEach(function (s) {
      h += '<option value="' + s[0] + '"' + (stMensal.status === s[0] ? " selected" : "") + ">" + s[1] + "</option>";
    });
    h += "</select></label>";
    h += '<label>Tipo<select data-c27-f="tipo"><option value="">Todos</option>';
    [["eletrica", "Elétrica"], ["hidraulica", "Hidráulica"], ["gas", "Gás"], ["qdc", "QDC"]].forEach(function (t) {
      h += '<option value="' + t[0] + '"' + (stMensal.tipo === t[0] ? " selected" : "") + ">" + t[1] + "</option>";
    });
    h += "</select></label>";
    h += "</section>";

    // Grade dos 12 Copinhos
    h += '<section class="c27-meses12">';
    meses.forEach(function (m) {
      var sel = m.mes === mesAtivo;
      var cor = m.pctVendido >= 100 ? "verde" : m.vendido > 0 ? "laranja" : "mudo";
      h += '<button type="button" class="c27-mes-btn' + (sel ? " ativo" : "") + '" data-c27-mes="' + m.mes + '">';
      h += '<span class="m-sigla">' + m.mes3 + " / " + esc(ano.slice(2)) + "</span>";
      h += svgCopo(m.pctVendido, cor, "mini");
      h += '<span class="m-val">' + kFmt(m.vendido) + "</span>";
      h += '<span class="m-sub">' + pctFmt(m.pctVendido) + " mês · " + m.aptos + " aptos</span>";
      h += '<span class="m-sub" style="opacity:.75">' + pctFmt(m.pctMetaAnual) + " da meta anual</span>";
      h += "</button>";
    });
    h += "</section>";

    // Detalhe do Mês Selecionado
    h += '<section class="c27-card"><div class="c27-card-hd"><h3>Detalhe · ' + esc(dadosMes.nome) + " / " + esc(ano) + '</h3><small>Meta mensal R$ 1.000.000 · ' + dadosMes.obras + " obra(s) · " + dadosMes.aptos + " aptos/kits</small></div>";
    h += bloco4Copos(dadosMes, "Meta mensal: R$ 1.000.000");

    // Sprints S1-S4
    h += '<div style="margin-top:16px"><div class="c27-card-hd"><h3>Visão de Sprint Semanal (S1–S4)</h3><small>Semanas 3 e 4 destacadas como Sprint Final · Divisor de Águas</small></div>';
    h += '<div class="c27-sprints4">';
    sprints.forEach(function (sp) {
      h += '<div class="c27-sprint' + (sp.sprintFinal ? " final" : "") + '">';
      h += '<div class="c27-sprint-hd"><b>' + esc(sp.rotulo) + "</b>" + (sp.sprintFinal ? '<span class="c27-pill lar">Sprint Final</span>' : "") + "</div>";
      h += '<div class="sp-val">' + brl(sp.vendido) + "</div>";
      h += '<div class="sp-meta">Produzido: ' + brl(sp.produzido) + "</div>";
      h += '<div class="sp-meta">' + sp.obras + " obra(s) · " + sp.aptos + " aptos/kits</div>";
      h += "</div>";
    });
    h += "</div></div>";

    // Lista filtrada das obras do mês
    h += '<div style="margin-top:16px"><div class="c27-card-hd"><h3>Obras em ' + esc(dadosMes.nome) + " / " + esc(ano) + "</h3><small>Filtradas conforme a barra acima</small></div>";
    if (!dadosMes.registros.length) {
      h += '<p class="c27-vazio">Nenhuma obra encontrada para este mês com os filtros atuais.</p>';
    } else {
      h += '<div class="c27-tab-wrap"><table class="c27-tab"><thead><tr><th>Data</th><th>Sprint</th><th>Construtora</th><th>Obra</th><th>Tipo</th><th>Status</th><th class="num">Aptos</th><th class="num">Valor</th></tr></thead><tbody>';
      dadosMes.registros.slice().sort(function (a, b) { return (a.data || "").localeCompare(b.data || ""); }).forEach(function (r) {
        var pCls = r.status === "concluido" ? "ok" : r.status === "contrato" ? "mudo" : "lar";
        h += "<tr><td>" + brData(r.data) + "</td><td>S" + (r.semana || "-") + "</td><td>" + esc(r.construtora) + '</td><td class="obra-nome">' + esc(r.nome) + "</td>";
        h += "<td>" + esc(C.rotuloTipo(r.tipo)) + '</td><td><span class="c27-pill ' + pCls + '">' + esc(C.rotuloStatus(r.status)) + "</span></td>";
        h += '<td class="num">' + r.qtd + '</td><td class="num">' + (r.semValor ? '<span style="color:var(--hz-mudo)">Sem valor</span>' : brl(r.valor)) + "</td></tr>";
      });
      h += "</tbody></table></div>";
    }
    h += "</div></section></div>";
    elMensais.innerHTML = h;
  }

  /* ========================================================================
     ABA 3: PRATELEIRA & KPIs 2027
     ======================================================================== */
  function renderPrateleira() {
    var prat = C.calcularPrateleira(registros);
    var resGeral = C.resumirConjunto(registros, C.METAS_2027.faturamentoAnual);
    var res2027 = C.resumirConjunto(C.filtrarRegistros(registros, { ano: "2027" }), C.METAS_2027.faturamentoAnual);
    var mat = C.matrizPadroes(registros);
    var prox30 = C.obrasProximosDias(registros, hoje, 30);

    // Totais do simulador local
    var simAptos = 0, simValor = 0, simQtdObras = 0;
    prat.itens.forEach(function (r) {
      if (stPrat.selecionados[r.id]) {
        simQtdObras++;
        simAptos += Math.max(0, r.qtd - r.qtdConcluida);
        simValor += Math.max(0, r.valor - r.valorProduzido);
      }
    });
    var saldoSimValor = Math.max(0, prat.valorRestante - simValor);
    var saldoSimAptos = Math.max(0, prat.aptosRestantes - simAptos);

    var h = '<div class="c27-wrap">';
    h += '<header class="c27-top"><div class="c27-top-tit">';
    h += '<h2>Prateleira &amp; KPIs 2027 <span class="c27-selo">uso interno · diretoria</span></h2>';
    h += "<p>Reunião da Prateleira (meta: 30 dias à frente das obras) · 5 KPIs estratégicos · Margem por padrão · Copinho de Mercadoria</p>";
    h += '</div><div class="c27-controles"><a class="c27-link-btn" href="cliente.html">+ Cadastro de Cliente (José)</a></div></header>';

    // Alerta de reposição do Copo de Vendas
    if (prat.alertaReposicao50) {
      h += '<div class="c27-alerta danger"><span>🚨</span><div><b>Copo de vendas esvaziando — acionar comercial!</b> A prateleira atual cobre apenas <b>' + String(prat.diasCobertura50).replace(".", ",") + " dias</b> no ritmo atual (50 aptos/dia) e <b>" + String(prat.diasCobertura75).replace(".", ",") + " dias</b> na meta 2027 (75 aptos/dia). Meta de segurança: <b>30 dias à frente</b>.</div></div>";
    } else {
      h += '<div class="c27-alerta info"><span>✅</span><div><b>Prateleira abastecida:</b> ' + String(prat.diasCobertura50).replace(".", ",") + " dias de cobertura no ritmo de 50 aptos/dia (" + String(prat.diasCobertura75).replace(".", ",") + " dias na meta de 75 aptos/dia).</div></div>";
    }

    // Cobertura da Prateleira
    h += '<section class="c27-cobertura">';
    h += '<div class="c27-cob-box"><span>Saldo na Prateleira (R$)</span><b>' + brl(prat.valorRestante) + "</b><small>" + prat.itens.length + " obra(s) em aberto (" + prat.contratosFechados + " contrato fechado · " + prat.emProducao + " em produção)</small></div>";
    h += '<div class="c27-cob-box"><span>Saldo na Prateleira (Aptos)</span><b>' + prat.aptosRestantes + " aptos</b><small>Kits restantes a produzir/entregar</small></div>";
    h += '<div class="c27-cob-box ' + (prat.alertaReposicao50 ? "alerta" : "ok") + '"><span>Cobertura @ 50 aptos/dia</span><b>' + String(prat.diasCobertura50).replace(".", ",") + " dias</b><small>Meta de tranquilidade: 30 dias</small></div>";
    h += '<div class="c27-cob-box ' + (prat.alertaReposicao75 ? "alerta" : "ok") + '"><span>Cobertura @ 75 aptos/dia (2027)</span><b>' + String(prat.diasCobertura75).replace(".", ",") + " dias</b><small>Meta 2027: 30 dias à frente</small></div>";
    h += "</section>";

    // Simulador da Reunião da Prateleira (100% local, sem alterar banco!)
    h += '<section class="c27-card"><div class="c27-card-hd"><h3>Reunião da Prateleira · Simulador de Puxada</h3><small>Marque obras para simular o que entra no copinho da semana/mês (somente visual, não altera o banco)</small></div>';
    h += '<div class="c27-sim-bar"><div class="c27-sim-nums">';
    h += "<span>Puxado agora: <b>" + simQtdObras + " obra(s) · " + simAptos + " aptos · " + brl(simValor) + "</b></span>";
    h += "<span>Sobra na prateleira: <b>" + saldoSimAptos + " aptos · " + brl(saldoSimValor) + "</b></span>";
    h += '</div>' + (simQtdObras > 0 ? '<button type="button" class="c27-link-btn" data-c27-sim-limpar="1">Desmarcar tudo</button>' : "") + "</div>";

    if (!prat.itens.length) {
      h += '<p class="c27-vazio">Nenhuma obra em aberto na prateleira. Cadastre contratos fechados em Cadastro de Cliente.</p>';
    } else {
      h += '<div class="c27-tab-wrap"><table class="c27-tab"><thead><tr><th style="width:36px">Puxar</th><th>Previsão</th><th>Construtora</th><th>Obra</th><th>Padrão</th><th>Status</th><th class="num">Saldo Aptos</th><th class="num">Saldo R$</th></tr></thead><tbody>';
      prat.itens.forEach(function (r) {
        var qRest = Math.max(0, r.qtd - r.qtdConcluida);
        var vRest = Math.max(0, r.valor - r.valorProduzido);
        var chk = stPrat.selecionados[r.id] ? " checked" : "";
        var pCls = r.status === "contrato" ? "mudo" : "lar";
        h += '<tr><td><input type="checkbox" data-c27-sim="' + esc(r.id) + '"' + chk + ' aria-label="Simular ' + esc(r.nome) + '"></td>';
        h += "<td>" + brData(r.data) + "</td><td>" + esc(r.construtora) + '</td><td class="obra-nome">' + esc(r.nome) + "</td>";
        h += "<td>" + esc(r.padrao) + '</td><td><span class="c27-pill ' + pCls + '">' + esc(C.rotuloStatus(r.status)) + "</span></td>";
        h += '<td class="num">' + qRest + '</td><td class="num">' + (r.semValor ? '<span style="color:var(--hz-mudo)">Sem valor</span>' : brl(vRest)) + "</td></tr>";
      });
      h += "</tbody></table></div>";
    }
    h += "</section>";

    // Os 5 KPIs Estratégicos 2027
    h += '<section class="c27-card"><div class="c27-card-hd"><h3>Os 5 KPIs Estratégicos · Meta R$ 12M em 2027</h3><small>Real do banco vs. meta 2027 · onde não há lançamento, exibe "Sem lançamento"</small></div>';
    h += '<div class="c27-kpis5">';
    h += '<article class="c27-kpi"><span class="c27-kpi-eixo">1 · Crescimento</span><h4 class="c27-kpi-tit">Faturamento</h4><div class="c27-kpi-val">' + brl(res2027.vendido) + '</div><div class="c27-kpi-meta"><b>Meta 2027:</b> R$ 12M/ano (R$ 1M/mês)<br>2027 já na base: ' + pctFmt(res2027.pctVendido) + '</div><div class="c27-kpi-freq">Frequência: Diário / Semanal / Mensal · Fonte: /entregas + /clientes</div></article>';
    h += '<article class="c27-kpi"><span class="c27-kpi-eixo">2 · Rentabilidade</span><h4 class="c27-kpi-tit">Margem EBITDA</h4><div class="c27-kpi-val sem">Sem lançamento</div><div class="c27-kpi-meta"><b>Meta 2027:</b> 22% real<br>Falta medir: horas extras, equipe, rateio fixo/aluguel e insumos por obra</div><div class="c27-kpi-freq">Frequência: Semanal / Mensal (meta: DRE diário)</div></article>';
    h += '<article class="c27-kpi"><span class="c27-kpi-eixo">3 · Liquidez</span><h4 class="c27-kpi-tit">Reserva / Fluxo de Caixa</h4><div class="c27-kpi-val sem">Sem lançamento</div><div class="c27-kpi-meta"><b>Meta 2027:</b> R$ 600 mil de reserva<br>Falta lançar: saldo em conta, contas a pagar e recebimentos efetivos</div><div class="c27-kpi-freq">Frequência: Diário (Financeiro / Heitor)</div></article>';
    h += '<article class="c27-kpi"><span class="c27-kpi-eixo">4 · Produtividade</span><h4 class="c27-kpi-tit">Produção Diária</h4><div class="c27-kpi-val sem">Ver Painel Fábrica</div><div class="c27-kpi-meta"><b>Meta atual:</b> 50 aptos/dia · <b>2027:</b> 75 aptos/dia<br>Meta individual: 12 aptos/dia por mesa</div><div class="c27-kpi-freq">Frequência: Diário (Líderes / Gisele)</div></article>';
    h += '<article class="c27-kpi"><span class="c27-kpi-eixo">5 · Excelência</span><h4 class="c27-kpi-tit">OTIF (No Prazo)</h4><div class="c27-kpi-val">' + (resGeral.otifPct != null ? pctFmt(resGeral.otifPct) : "Sem dado") + '</div><div class="c27-kpi-meta"><b>Meta 2027:</b> 96% no prazo<br>Histórico base: ' + resGeral.otifNoPrazo + " de " + resGeral.otifTotal + " obras no prazo (" + resGeral.atrasadas + ' com atraso)</div><div class="c27-kpi-freq">Frequência: Semanal / Mensal · Fonte: data prevista × conclusão</div></article>';
    h += "</div></section>";

    // Matriz por Padrão de Obra + Estrutura DRE Diário
    h += '<section class="c27-grid2">';
    h += '<div class="c27-card"><div class="c27-card-hd"><h3>Margem por Padrão de Obra</h3><small>MCMV · Médio · Alto · Altíssimo Padrão (histórico da base)</small></div>';
    h += '<div class="c27-tab-wrap"><table class="c27-tab"><thead><tr><th>Padrão</th><th class="num">Obras</th><th class="num">Aptos</th><th class="num">Volume (R$)</th><th class="num">Ticket/Apto</th><th class="num">EBITDA</th></tr></thead><tbody>';
    mat.forEach(function (m) {
      h += '<tr><td class="obra-nome">' + esc(m.padrao) + '</td><td class="num">' + m.obras + '</td><td class="num">' + m.aptos + '</td><td class="num">' + brl(m.valor) + '</td><td class="num">' + (m.ticketMedio != null ? brl(m.ticketMedio) : "—") + '</td><td class="num"><span style="color:var(--hz-mudo)">Aguardando custo</span></td></tr>';
    });
    h += "</tbody></table></div>";
    h += '<div class="c27-dre-list">';
    h += '<div class="c27-dre-item"><b>DRE Diário · Receita</b><span>Kits concluídos/entregues no dia × valor contratado</span></div>';
    h += '<div class="c27-dre-item"><b>DRE Diário · Insumos</b><span>Saídas reais do Almoxarifado empenhadas na obra</span></div>';
    h += '<div class="c27-dre-item"><b>DRE Diário · Mão de obra</b><span>Equipe alocada + diaristas + horas extras da obra</span></div>';
    h += '<div class="c27-dre-item"><b>DRE Diário · Rateio fixo</b><span>% diário de aluguel, energia, fretes e estrutura</span></div>';
    h += "</div></div>";

    // Copinho de Mercadoria / Empenho (próximos 30 dias)
    h += '<div class="c27-card"><div class="c27-card-hd"><h3>Copinho de Mercadoria &amp; Empenho (Próx. 30 dias)</h3><small>Visão para Estoque (Matheus), Gisele e Líderes anteciparem insumos e mesas</small></div>';
    if (!prox30.length) {
      h += '<p class="c27-vazio">Nenhuma obra em aberto prevista nos próximos 30 dias a partir de ' + brData(hoje) + ".</p>";
    } else {
      h += '<div class="c27-tab-wrap"><table class="c27-tab"><thead><tr><th>Entrega</th><th>Obra</th><th>Tipo / Insumo-chave</th><th class="num">Aptos</th><th>Compra / Empenho</th></tr></thead><tbody>';
      prox30.forEach(function (r) {
        var insumo = r.tipo === "hidraulica" ? "Tubos, conexões, registros" : r.tipo === "gas" ? "Tubulação gás, conexões" : r.tipo === "qdc" ? "Quadros, disjuntores, barramentos" : "Eletroduto, cabo, caixinha, conector";
        h += "<tr><td>" + brData(r.data) + '</td><td class="obra-nome">' + esc(r.nome) + "<br><small style='color:var(--hz-mudo);font-weight:400'>" + esc(r.construtora) + "</small></td>";
        h += "<td>" + esc(C.rotuloTipo(r.tipo)) + "<br><small style='color:var(--hz-mudo)'>" + insumo + "</small></td>";
        h += '<td class="num">' + r.qtd + '</td><td><span class="c27-pill mudo">Aguardando pedido</span></td></tr>';
      });
      h += "</tbody></table></div>";
    }
    h += "</div></section></div>";
    elPrat.innerHTML = h;
  }

  /* ---------- Eventos ---------- */
  elAnual.addEventListener("click", function (ev) {
    var bAno = ev.target.closest("[data-c27-ano]");
    if (bAno) { stAnual.ano = bAno.getAttribute("data-c27-ano"); renderAnual(); return; }
    var bSer = ev.target.closest("[data-c27-serie]");
    if (bSer) { stAnual.serie = bSer.getAttribute("data-c27-serie"); renderAnual(); return; }
  });

  elMensais.addEventListener("click", function (ev) {
    var bMes = ev.target.closest("[data-c27-mes]");
    if (bMes) { stMensal.mesDetalhe = +bMes.getAttribute("data-c27-mes"); renderMensais(); return; }
    if (ev.target.closest("[data-c27-limpar]")) {
      stMensal = { ano: stMensal.ano, mes: "", construtora: "", obra: "", status: "", tipo: "", mesDetalhe: 1 };
      renderMensais();
    }
  });
  function onFiltro(ev) {
    var f = ev.target.getAttribute("data-c27-f");
    if (!f) return;
    stMensal[f] = ev.target.value;
    if (f === "mes" && ev.target.value) stMensal.mesDetalhe = +ev.target.value;
    renderMensais();
  }
  elMensais.addEventListener("change", onFiltro);
  elMensais.addEventListener("input", function (ev) {
    if (ev.target.getAttribute("data-c27-f") === "obra") onFiltro(ev);
  });

  elPrat.addEventListener("change", function (ev) {
    var id = ev.target.getAttribute("data-c27-sim");
    if (id) {
      if (ev.target.checked) stPrat.selecionados[id] = true;
      else delete stPrat.selecionados[id];
      renderPrateleira();
    }
  });
  elPrat.addEventListener("click", function (ev) {
    if (ev.target.closest("[data-c27-sim-limpar]")) {
      stPrat.selecionados = {};
      renderPrateleira();
    }
  });

  document.addEventListener("hgi-heitor-aba", function () { renderVisivel(); });

  /* ---------- Inicialização (somente leitura) ---------- */
  HGI.aoEntrar(function (s) {
    if (s.papel !== "total") return;
    HGIDados.escutar("entregas", function (v) { fontes.entregas = v || {}; recalc(); }, function () { fontes.entregas = {}; recalc(); });
    HGIDados.escutar("empreendimentos", function (v) { fontes.empreendimentos = v || {}; recalc(); }, function () { fontes.empreendimentos = {}; recalc(); });
    if (HGI.exemplo) {
      fontes.clientes = {};
      recalc();
    } else if (window.firebase) {
      firebase.database().ref("clientes").on("value", function (snap) { fontes.clientes = snap.val() || {}; recalc(); }, function () { fontes.clientes = {}; recalc(); });
    }
  });
})();
