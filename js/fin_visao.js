// fin_visao.js — Financeiro › Visão geral (Rodrigo, 21/12/2026).
// Lê o espelho do Syndata (syndata_titulos e syndata_resumo, gravados 2 vezes por dia pelo robô
// RCM/ferramentas/sistema_rcm/financeiro_syndata.py) e as tabelas fin_planos, fin_fixos_ajuste, fin_cartoes e
// fin_cartao_lancamentos. Protótipo: "não importa se os valores não forem 100% agora, vamos ir adaptando".
// O cálculo (RCM_FINV_CALC) não mexe na tela e é testado pelo RCM/ferramentas/sistema_rcm/testar_fin_visao.py.
(function (raiz) {
  const CATS = {
    fornecedores: 'Fornecedores (mercadoria)', funcionarios: 'Funcionários', comissoes: 'Comissões',
    insumos: 'Insumos e assistência', impostos: 'Impostos', contabilidade: 'Contabilidade', despesas: 'Despesas',
    banco: 'Banco e empréstimos', retiradas: 'Retiradas', investimento: 'Investimento', sem_plano: 'Sem plano de contas',
  };
  // O que nunca é custo fixo, mesmo repetindo todo mês (varia com a venda ou é compra)
  const NAO_FIXO = ['fornecedores', 'comissoes', 'insumos', 'impostos', 'receita'];

  // ── datas (AAAA-MM-DD, sempre ao meio-dia para não virar o dia no fuso) ──
  const dt = iso => new Date(iso + 'T12:00:00');
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const soma = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
  const fimDoMes = s => { const d = dt(s); return iso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)); };
  const mes = (s, delta = 0) => { const d = dt(s.slice(0, 7) + '-15'); d.setMonth(d.getMonth() + delta); return iso(d).slice(0, 7); };
  const n = v => Number(v) || 0;

  function chaveItem(t) {  // "FOR752|2.1.01.07": cadastro + código do Syndata + plano
    const m = /^(\d+)/.exec(t.nome || '');
    return `${t.cadastro || ''}${m ? m[1] : (t.nome || '')}|${t.plano || ''}`;
  }

  function proximaFatura(c, hoje) {  // próximo vencimento do cartão a partir de hoje
    if (!c || !c.dia_vencimento) return null;
    const h = dt(hoje);
    for (let k = 0; k < 2; k++) {
      const ult = new Date(h.getFullYear(), h.getMonth() + k + 1, 0).getDate();
      const d = iso(new Date(h.getFullYear(), h.getMonth() + k, Math.min(c.dia_vencimento, ult), 12));
      if (d >= hoje) return d;
    }
    return null;
  }

  // Compras do cartão lançadas aqui que ainda não estão no Syndata (a fatura só fecha lá no vencimento).
  // Parcelado já está no Syndata: não entra. Fatura que já venceu: já está no Syndata.
  function cartaoComoTitulos(D, hoje) {
    const nome = Object.fromEntries((D.cartoes || []).map(c => [c.id, c.nome]));
    return (D.lancamentos || []).filter(l => !l.parcelado && l.fatura >= hoje).map(l => ({
      origem: 'cartao', id: 'c' + l.id, nome: `Cartão ${nome[l.cartao_id] || ''}: ${l.descricao}`, vencimento: l.fatura,
      valor: n(l.valor), saldo: n(l.valor), plano: l.plano || null, tipo_doc: 'CARTÃO (lançado aqui)',
    }));
  }

  function faixas(lista, hoje) {
    const f = { hoje: [], d7: [], mes: [], d30: [], vencidos: [] };
    const fm = fimDoMes(hoje), a7 = soma(hoje, 6), a30 = soma(hoje, 29);
    for (const t of lista) {
      const v = t.vencimento;
      if (!v || n(t.saldo) <= 0.005) continue;
      if (v < hoje) { f.vencidos.push(t); continue; }
      if (v === hoje) f.hoje.push(t);
      if (v <= a7) f.d7.push(t);
      if (v <= fm) f.mes.push(t);
      if (v <= a30) f.d30.push(t);
    }
    const r = {};
    for (const [k, l] of Object.entries(f)) r[k] = { valor: l.reduce((s, t) => s + n(t.saldo), 0), n: l.length, lista: l };
    return r;
  }

  // Melhoria 248 (31/12/2026): os vencidos a receber, uma linha por cliente, do maior para o menor.
  // Título vencido há mais de um ano vai para "antigos": pode já estar pago e sem baixa no Syndata.
  const atraso = (venc, hoje) => Math.round((dt(hoje) - dt(venc)) / 86400000);
  function porCliente(lista, hoje) {
    const corte = `${hoje.slice(0, 4) - 1}${hoje.slice(4)}`;
    const junta = l => {
      const g = new Map();
      for (const t of l) {
        const nome = (t.nome || '').replace(/\s+/g, ' ').trim() || 'Sem nome', k = nome.toUpperCase();
        if (!g.has(k)) g.set(k, { nome, total: 0, lista: [] });
        const c = g.get(k);
        c.total += n(t.saldo); c.lista.push(t);
      }
      const clientes = [...g.values()];
      for (const c of clientes) {
        c.lista.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || n(b.saldo) - n(a.saldo));
        c.desde = c.lista[0].vencimento; c.dias = atraso(c.desde, hoje);
        c.formas = [...new Set(c.lista.map(t => t.tipo_doc).filter(Boolean))];
      }
      clientes.sort((a, b) => b.total - a.total || b.dias - a.dias || a.nome.localeCompare(b.nome));
      return { total: clientes.reduce((s, c) => s + c.total, 0), n: l.length, clientes };
    };
    return { recentes: junta(lista.filter(t => t.vencimento >= corte)), antigos: junta(lista.filter(t => t.vencimento < corte)) };
  }

  // "Ano passado" só aparece de 2027 em diante: a leitura do Syndata começa em 01/11/2025, e 2025 sairia pela metade
  const periodos = hoje => [['mes', 'Este mês'], ['mes_passado', 'Mês passado'], ['ano', 'Este ano'], ...(hoje >= '2027' ? [['ano_passado', 'Ano passado']] : [])];

  function pago(D, hoje, periodo) {
    const passado = String(hoje.slice(0, 4) - 1);
    const ini = periodo === 'ano' ? hoje.slice(0, 4) + '-01-01' : periodo === 'ano_passado' ? passado + '-01-01'
      : (periodo === 'mes_passado' ? mes(hoje, -1) : hoje.slice(0, 7)) + '-01';
    const fim = periodo === 'mes_passado' ? fimDoMes(ini) : periodo === 'ano_passado' ? passado + '-12-31' : hoje;
    const planos = D.planos || {};
    const cats = {};
    let total = 0;
    for (const t of D.pagar || []) {
      const p = n(t.valor) - n(t.saldo);
      if (p <= 0.005 || !t.ultimo_pgto || t.ultimo_pgto < ini || t.ultimo_pgto > fim) continue;
      const c = !t.plano ? 'sem_plano' : ((planos[t.plano] || {}).categoria || 'despesas');
      (cats[c] = cats[c] || { valor: 0, n: 0, lista: [] });
      cats[c].valor += p; cats[c].n++; cats[c].lista.push({ ...t, pago: p });
      total += p;
    }
    const linhas = Object.entries(cats).map(([c, x]) => ({ categoria: c, nome: CATS[c] || c, ...x }))
      .sort((a, b) => b.valor - a.valor);
    return { ini, fim, total, linhas };
  }

  // Custo fixo: média dos últimos 3 meses fechados (pelo vencimento) de cada item (fornecedor + plano).
  // É fixo: o ajuste do item, se houver; senão, o plano marcado como fixo e o item em 2 dos 3 meses.
  function fixo(D, hoje) {
    const meses = [mes(hoje, -3), mes(hoje, -2), mes(hoje, -1)];
    const planos = D.planos || {}, ajuste = D.ajustes || {};
    const g = {};
    for (const t of D.pagar || []) {
      const m = (t.vencimento || '').slice(0, 7);
      if (!meses.includes(m)) continue;
      const k = chaveItem(t);
      (g[k] = g[k] || { chave: k, nome: t.nome, plano: t.plano, plano_nome: t.plano_nome, meses: {} });
      g[k].meses[m] = (g[k].meses[m] || 0) + n(t.valor);
    }
    const itens = [], repetem = [];
    for (const x of Object.values(g)) {
      const vals = Object.values(x.meses).filter(v => v > 0.005);
      if (!vals.length) continue;
      x.presentes = vals.length;
      x.media = vals.reduce((s, v) => s + v, 0) / vals.length;
      const pl = planos[x.plano] || {};
      x.categoria = !x.plano ? 'sem_plano' : (pl.categoria || 'despesas');
      x.ajuste = Object.prototype.hasOwnProperty.call(ajuste, x.chave) ? ajuste[x.chave] : null;
      x.fixo = x.ajuste !== null ? x.ajuste : (!!pl.fixo && x.presentes >= 2);
      if (x.fixo) itens.push(x);
      else if (x.presentes === 3 && !NAO_FIXO.includes(x.categoria)) repetem.push(x);
    }
    const ord = (a, b) => (CATS[a.categoria] || '').localeCompare(CATS[b.categoria] || '') || b.media - a.media;
    return { meses, total: itens.reduce((s, x) => s + x.media, 0), itens: itens.sort(ord), repetem: repetem.sort(ord) };
  }

  function fluxo(pg, rc, hoje) {
    const aberto = l => l.filter(t => n(t.saldo) > 0.005 && t.vencimento);
    const p = aberto(pg), r = aberto(rc);
    const fx = (de, ate) => {
      const e = r.filter(t => t.vencimento >= de && t.vencimento <= ate).reduce((s, t) => s + n(t.saldo), 0);
      const sa = p.filter(t => t.vencimento >= de && t.vencimento <= ate).reduce((s, t) => s + n(t.saldo), 0);
      return { de, ate, entra: e, sai: sa, saldo: e - sa };
    };
    return {
      d7: fx(hoje, soma(hoje, 6)), d30: fx(hoje, soma(hoje, 29)),
      semanas: [[0, 6], [7, 13], [14, 20], [21, 29]].map(([a, b]) => fx(soma(hoje, a), soma(hoje, b))),
    };
  }

  function cartoes(D, hoje) {
    const abertasSyndata = (D.pagar || []).filter(t => n(t.saldo) > 0.005 && /^CART[AÃ]O CRED/i.test(t.tipo_doc || '') && t.vencimento >= hoje);
    const porDia = {};
    for (const t of abertasSyndata) (porDia[t.vencimento] = porDia[t.vencimento] || { valor: 0, n: 0 }), porDia[t.vencimento].valor += n(t.saldo), porDia[t.vencimento].n++;
    const proximas = Object.entries(porDia).sort(([a], [b]) => a.localeCompare(b)).slice(0, 4).map(([d, x]) => ({ data: d, ...x }));
    const lista = (D.cartoes || []).filter(c => c.ativo !== false).map(c => {
      const fat = proximaFatura(c, hoje);
      const syn = abertasSyndata.filter(t => t.vencimento === fat);
      const lancs = (D.lancamentos || []).filter(l => l.cartao_id === c.id && l.fatura >= hoje).sort((a, b) => a.fatura.localeCompare(b.fatura));
      const aqui = lancs.filter(l => l.fatura === fat && !l.parcelado);
      const vSyn = syn.reduce((s, t) => s + n(t.saldo), 0), vAqui = aqui.reduce((s, l) => s + n(l.valor), 0);
      return { cartao: c, fatura: fat, syndata: { valor: vSyn, n: syn.length, lista: syn }, aqui: { valor: vAqui, n: aqui.length },
        previsto: vSyn + vAqui, lancamentos: lancs };
    });
    return { lista, proximasSyndata: proximas };
  }

  function calcular(D, hoje) {
    const doCartao = cartaoComoTitulos(D, hoje);
    const pg = (D.pagar || []).concat(doCartao), rc = D.receber || [];
    return {
      pagar: faixas(pg, hoje), receber: faixas(rc, hoje), fluxo: fluxo(pg, rc, hoje), fixo: fixo(D, hoje), cartoes: cartoes(D, hoje),
      cartaoNaSoma: doCartao.reduce((s, t) => s + t.saldo, 0), pago: p => pago(D, hoje, p),
    };
  }

  const CALC = { calcular, faixas, porCliente, atraso, periodos, pago, fixo, fluxo, cartoes, proximaFatura, chaveItem, soma, fimDoMes, mes, CATS };
  raiz.RCM_FINV_CALC = CALC;
  if (typeof module !== 'undefined' && module.exports) module.exports = CALC;
  if (typeof document === 'undefined') return;  // Node (teste): só o cálculo

  // ════════════════════════════════════════════ TELA ════════════════════════════════════════════
  let D = null, C = null, periodo = 'mes', hoje = null;
  const M = v => RCM.moeda(v), E = t => RCM.esc(t == null ? '' : String(t)), B = s => RCM.dataBr(s);

  async function todos(tabela, cols, filtro) {
    const base = () => filtro(RCM.sb().from(tabela).select(cols));
    const { count, error } = await filtro(RCM.sb().from(tabela).select('id', { count: 'exact', head: true }));
    if (error) throw new Error(error.message);
    const pedacos = [];
    for (let de = 0; de < (count || 0); de += 1000) pedacos.push(RCM.q(base().order('id').range(de, de + 999)));
    return (await Promise.all(pedacos)).flat();
  }

  async function carregar() {
    const res = await RCM.q(RCM.sb().from('syndata_resumo').select('*'));
    const resumo = Object.fromEntries(res.map(r => [r.chave, r]));
    const cp = 'id,cadastro,nome,titulo,vencimento,valor,saldo,tipo_doc,portador,plano,plano_nome,ultimo_pgto';
    const cr = 'id,nome,titulo,vencimento,valor,saldo,tipo_doc,portador,plano,plano_nome,caixa,pedido,ultimo_pgto';
    const tit = (tipo, cols) => resumo[tipo] ? todos('syndata_titulos', cols, q => q.eq('tipo', tipo).eq('lido_em', resumo[tipo].leitura)) : Promise.resolve([]);
    const [pagar, receber, planos, ajustes, cards, lancs] = await Promise.all([
      tit('pagar', cp), tit('receber', cr),
      RCM.q(RCM.sb().from('fin_planos').select('*').order('plano')),
      RCM.q(RCM.sb().from('fin_fixos_ajuste').select('*')),
      RCM.q(RCM.sb().from('fin_cartoes').select('*').order('id')),
      RCM.q(RCM.sb().from('fin_cartao_lancamentos').select('*').gte('fatura', soma(RCM.hoje(), -62)).order('fatura')),
    ]);
    D = { resumo, pagar, receber, planos: Object.fromEntries(planos.map(p => [p.plano, p])), planosLista: planos,
      ajustes: Object.fromEntries(ajustes.map(a => [a.chave, a.fixo])), cartoes: cards, lancamentos: lancs };
  }

  function saldoFornecedores() {
    try {
      if (typeof FORNECEDORES_LISTA !== 'undefined' && typeof calcularSaldoFornecedor === 'function')
        return FORNECEDORES_LISTA.reduce((s, f) => s + calcularSaldoFornecedor(f), 0);
    } catch (e) { /* Storage ainda carregando */ }
    return null;
  }

  const leitura = () => ['pagar', 'receber'].map(k => D.resumo[k] && D.resumo[k].leitura).filter(Boolean).sort()[0];

  function lido() {
    const l = leitura();
    if (!l) return 'Ainda sem leitura do Syndata';
    const d = new Date(l);
    const dia = iso(d) === hoje ? 'hoje' : d.toLocaleDateString('pt-BR');
    return `Syndata lido ${dia} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  }

  // Melhoria 43: passou de 24 horas sem leitura boa do Syndata, tarja vermelha no alto e gráfico cinza.
  function avisarVelho() {
    const el = document.getElementById('page-fin-visao'), t = document.getElementById('finv-tarja');
    if (!D || !t) return;
    const l = leitura(), horas = l ? (Date.now() - new Date(l).getTime()) / 3600000 : 0, velho = horas > 24;
    el.classList.toggle('finv-velho', velho);
    if (!velho) { t.innerHTML = ''; return; }
    const d = new Date(l), dias = Math.floor(horas / 24);
    const quando = `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    t.innerHTML = `<div class="finv-tarja" role="alert"><strong>Números de ${quando}</strong>
      <span>Sem leitura do Syndata há mais de ${dias === 1 ? '24 horas' : dias + ' dias'}. O que mudou lá depois disso não aparece aqui.</span></div>`;
  }
  setInterval(avisarVelho, 600000);   // aba deixada aberta de um dia para o outro também avisa

  function cartaoFaixa(tipo, k, rotulo, x, extra = '') {
    return `<div class="card card-link ${extra}" onclick="RCM_FINV.ver('${tipo}','${k}')" title="Ver os títulos">
      <div class="card-info"><span class="card-label">${rotulo}</span><span class="card-value">${M(x.valor)}</span>
      <span class="card-sub">${x.n} ${x.n === 1 ? 'título' : 'títulos'}</span></div></div>`;
  }

  function blocoFaixas(tipo, F) {
    return `<div class="cards-grid finv-faixas">
      ${cartaoFaixa(tipo, 'hoje', 'Hoje', F.hoje)}${cartaoFaixa(tipo, 'd7', 'Próximos 7 dias', F.d7)}
      ${cartaoFaixa(tipo, 'mes', 'Até o fim do mês', F.mes)}${cartaoFaixa(tipo, 'd30', 'Próximos 30 dias', F.d30)}
      ${cartaoFaixa(tipo, 'vencidos', tipo === 'pagar' ? 'Vencidos sem baixa' : 'Vencidos sem receber', F.vencidos, 'finv-vencido')}</div>`;
  }

  function cartaoFluxo(rotulo, x) {
    const cls = x.saldo >= 0 ? 'finv-pos' : 'finv-neg';
    return `<div class="card finv-fluxo-card"><div class="card-info"><span class="card-label">${rotulo}</span>
      <span class="card-value ${cls}">${M(x.saldo)}</span>
      <span class="card-sub">Entra ${M(x.entra)} · Sai ${M(x.sai)}</span></div></div>`;
  }

  function render() {
    const el = document.getElementById('page-fin-visao');
    C = calcular(D, hoje);
    const sf = saldoFornecedores(), est = (D.resumo.estoque || {}).dados || null, P = C.pago(periodo);
    const maxP = Math.max(1, ...P.linhas.map(l => l.valor));
    el.innerHTML = `
      <div class="page-header"><h1>Visão geral</h1>
        <div class="finv-topo"><span class="finv-lido">${E(lido())}</span>
          <button class="btn-secondary" onclick="RCM_FINV.atualizar()">Atualizar agora</button></div></div>
      <div id="finv-tarja"></div>
      <p class="finv-obs">Contas do Syndata, lidas 2 vezes por dia (7h30 e 13h). Protótipo: os números vão sendo ajustados.</p>

      <h2 class="finv-h2">A pagar <small>só o que ainda tem de pagar</small></h2>
      ${blocoFaixas('pagar', C.pagar)}
      ${C.cartaoNaSoma > 0 ? `<p class="finv-obs">Inclui ${M(C.cartaoNaSoma)} de compras no cartão lançadas aqui (ainda não estão no Syndata).</p>` : ''}

      <h2 class="finv-h2">A receber <small>só o que ainda falta receber</small></h2>
      ${blocoFaixas('receber', C.receber)}

      <h2 class="finv-h2">Fluxo de caixa <small>o que entra menos o que sai</small></h2>
      <div class="cards-grid finv-fluxo">${cartaoFluxo('Próximos 7 dias', C.fluxo.d7)}${cartaoFluxo('Próximos 30 dias', C.fluxo.d30)}</div>
      <div class="table-wrapper finv-semanas"><table class="data-table"><thead><tr><th>Semana</th><th>Entra</th><th>Sai</th><th>Saldo</th></tr></thead><tbody>
        ${C.fluxo.semanas.map(s => `<tr><td>${B(s.de)} a ${B(s.ate)}</td><td>${M(s.entra)}</td><td>${M(s.sai)}</td>
          <td class="${s.saldo >= 0 ? 'finv-pos' : 'finv-neg'}"><strong>${M(s.saldo)}</strong></td></tr>`).join('')}
      </tbody></table></div>
      <p class="finv-obs">Só os vencimentos de hoje em diante (os vencidos ficam de fora). O saldo dos bancos ainda não entra.</p>

      <div class="cards-grid finv-tres">
        <div class="card card-link" onclick="RCM_FINV.ver('fixo')" title="Ver e ajustar o que é fixo"><div class="card-info">
          <span class="card-label">Custo fixo por mês</span><span class="card-value">${M(C.fixo.total)}</span>
          <span class="card-sub">${C.fixo.itens.length} itens · média de ${C.fixo.meses.map(m => m.slice(5) + '/' + m.slice(2, 4)).join(', ')}</span></div></div>
        <div class="card card-link" onclick="navegarPara('fornecedores')" title="Ver saldo de fornecedores"><div class="card-info">
          <span class="card-label">Saldo fornecedores</span><span class="card-value">${sf === null ? '—' : M(sf)}</span>
          <span class="card-sub">soma de todos</span></div></div>
        <div class="card card-link" onclick="RCM_FINV.ver('estoque')" title="Ver os itens de maior valor"><div class="card-info">
          <span class="card-label">Estoque a preço de compra</span><span class="card-value">${est ? M(est.total) : '—'}</span>
          <span class="card-sub">${est ? `${est.itens} itens com saldo no Syndata` : 'sem leitura'}</span>
          <span class="finv-aviso">Tem que contar o estoque: o do Syndata não bate com o real</span></div></div>
      </div>

      <h2 class="finv-h2">Pago e para onde foi
        <select class="finv-periodo" onchange="RCM_FINV.periodo(this.value)">
          ${periodos(hoje).map(([v, t]) => `<option value="${v}" ${v === periodo ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
        <button class="btn-secondary finv-btn-peq" onclick="RCM_FINV.classificar()">Ajustar classificação</button></h2>
      <div class="finv-barras">
        <div class="finv-barras-total">Total pago: <strong>${M(P.total)}</strong> <span>(${B(P.ini)} a ${B(P.fim)})</span></div>
        ${P.linhas.map(l => `<div class="finv-barra" onclick="RCM_FINV.ver('pago','${l.categoria}')" title="Ver os pagamentos">
          <span class="finv-barra-nome">${E(l.nome)}</span>
          <span class="finv-barra-trilho"><span class="finv-barra-cheia" style="width:${(l.valor / maxP * 100).toFixed(1)}%"></span></span>
          <span class="finv-barra-valor">${M(l.valor)}</span><span class="finv-barra-pct">${P.total ? Math.round(l.valor / P.total * 100) : 0}%</span></div>`).join('') || '<p class="finv-obs">Nada pago no período.</p>'}
      </div>

      <h2 class="finv-h2">Cartões de crédito <button class="btn-secondary finv-btn-peq" onclick="RCM_FINV.cartao()">&#43; Novo cartão</button></h2>
      ${htmlCartoes()}

      <div id="finv-lista"></div>`;
    avisarVelho();
  }

  function htmlCartoes() {
    const K = C.cartoes;
    const dicas = K.proximasSyndata.length ? `<p class="finv-obs">No Syndata, as próximas parcelas de cartão vencem: ${K.proximasSyndata.map(x => `${B(x.data)} ${M(x.valor)} (${x.n})`).join(' · ')}.</p>` : '';
    if (!K.lista.length) return `<div class="finv-cartao finv-cartao-vazio">Nenhum cartão cadastrado. Cadastre cada cartão com o dia do vencimento:
      a fatura só é fechada no Syndata quando vence, então as compras que não são parceladas entram aqui até lá.</div>${dicas}`;
    return `<div class="finv-cartoes">${K.lista.map(k => `<div class="finv-cartao">
      <div class="finv-cartao-topo"><strong>${E(k.cartao.nome)}</strong>
        <span>vence dia ${k.cartao.dia_vencimento || '?'}${k.cartao.dia_fechamento ? ' · fecha dia ' + k.cartao.dia_fechamento : ''}</span>
        <button class="btn-link" onclick="RCM_FINV.cartao(${k.cartao.id})">editar</button></div>
      <div class="finv-cartao-total">Fatura de ${k.fatura ? B(k.fatura) : '?'}: <strong>${M(k.previsto)}</strong></div>
      <div class="finv-obs">Parcelas já no Syndata ${M(k.syndata.valor)} (${k.syndata.n}) · compras lançadas aqui ${M(k.aqui.valor)} (${k.aqui.n})</div>
      ${k.lancamentos.length ? `<table class="data-table finv-lanc"><tbody>${k.lancamentos.map(l => `<tr class="${l.parcelado ? 'finv-apagado' : ''}">
        <td>${B(l.fatura)}</td><td>${E(l.descricao)}${l.parcelado ? ' <span class="badge">parcelado, já no Syndata</span>' : ''}</td>
        <td class="finv-num">${M(l.valor)}</td><td><button class="btn-link" title="Excluir" onclick="RCM_FINV.excluirLanc(${l.id})">&times;</button></td></tr>`).join('')}</tbody></table>` : ''}
      <button class="btn-primary finv-btn-peq" onclick="RCM_FINV.lancar(${k.cartao.id})">&#43; Lançar compra da fatura</button>
    </div>`).join('')}</div>${dicas}`;
  }

  // ── listas de detalhe (abaixo de tudo) ──
  function mostrar(titulo, corpo) {
    const el = document.getElementById('finv-lista');
    el.innerHTML = `<h2 class="finv-h2">${titulo} <button class="btn-link" onclick="document.getElementById('finv-lista').innerHTML=''">fechar</button></h2>${corpo}`;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function tabelaTitulos(lista, pagoCol) {
    const l = [...lista].sort((a, b) => (pagoCol ? (b.ultimo_pgto || '').localeCompare(a.ultimo_pgto || '') : (a.vencimento || '').localeCompare(b.vencimento || '')) || n(b.saldo) - n(a.saldo));
    return `<div class="table-wrapper"><table class="data-table"><thead><tr><th>${pagoCol ? 'Pago em' : 'Vencimento'}</th><th>Nome</th><th>Plano de contas</th><th>Tipo</th><th class="finv-num">${pagoCol ? 'Pago' : 'Em aberto'}</th></tr></thead><tbody>
      ${l.slice(0, 400).map(t => `<tr><td>${B(pagoCol ? t.ultimo_pgto : t.vencimento)}</td><td>${E(t.nome)}</td>
        <td>${E(t.plano ? `${t.plano} ${t.plano_nome || ''}` : (t.origem === 'cartao' ? '' : 'sem plano'))}</td><td>${E(t.tipo_doc)}</td>
        <td class="finv-num">${M(pagoCol ? t.pago : t.saldo)}</td></tr>`).join('')}
      </tbody></table></div>${l.length > 400 ? `<p class="finv-obs">Mostrando 400 de ${l.length}.</p>` : ''}`;
  }

  // ── vencidos a receber, por cliente (melhoria 248) ──
  const quantos = (x, um, varios) => `${x} ${x === 1 ? um : varios}`;
  function tabelaClientes(g, grupo) {
    return `<div class="table-wrapper finv-clientes"><table class="data-table"><thead><tr><th>Cliente</th><th>Atraso</th><th class="finv-num">Em aberto</th></tr></thead><tbody>
      ${g.clientes.map((c, i) => `<tr class="finv-cli" onclick="RCM_FINV.abrirCliente('${grupo}${i}')">
        <td><button type="button" class="finv-cli-nome" id="finv-cli-${grupo}${i}" aria-expanded="false" aria-controls="finv-tit-${grupo}${i}">${E(c.nome)}</button>
          <span class="finv-cli-sub">${[quantos(c.lista.length, 'título', 'títulos'), ...c.formas].map(E).join(' · ')}</span></td>
        <td>${quantos(c.dias, 'dia', 'dias')}<span class="finv-cli-sub">desde ${B(c.desde)}</span></td>
        <td class="finv-num"><strong>${M(c.total)}</strong></td></tr>
      <tr class="finv-cli-tit" id="finv-tit-${grupo}${i}" hidden><td colspan="3"><table class="data-table"><tbody>
        ${c.lista.map(t => `<tr><td>${B(t.vencimento)}<span class="finv-cli-sub">${quantos(atraso(t.vencimento, hoje), 'dia', 'dias')}</span></td>
          <td>${E(t.titulo || '')}<span class="finv-cli-sub">${[t.tipo_doc, t.plano ? t.plano_nome || t.plano : 'sem plano'].filter(Boolean).map(E).join(' · ')}</span></td>
          <td class="finv-num">${M(t.saldo)}</td></tr>`).join('')}</tbody></table></td></tr>`).join('')}
      </tbody></table></div>`;
  }

  function verVencidosReceber(x) {
    const { recentes: R, antigos: A } = porCliente(x.lista, hoje);
    const cinco = R.clientes.slice(0, 5).reduce((s, c) => s + c.total, 0);
    const resumo = R.clientes.length > 5 ? ` Os 5 primeiros somam ${M(cinco)}, ${Math.round(cinco / x.valor * 100)}% de tudo o que venceu.` : '';
    mostrar(`A receber, vencidos: ${M(x.valor)}`, !x.n ? '<p class="finv-obs">Nada vencido.</p>' : `
      ${R.n ? `<p class="finv-obs">${quantos(R.clientes.length, 'cliente', 'clientes')}, do maior para o menor.${resumo} Clique no cliente para ver os títulos.</p>${tabelaClientes(R, 'r')}` : ''}
      ${A.n ? `<h3 class="finv-h3">Vencidos há mais de um ano: ${M(A.total)}</h3>
        <p class="finv-obs">Confira antes de cobrar: podem já estar pagos e só sem baixa no Syndata.</p>${tabelaClientes(A, 'a')}` : ''}`);
  }

  function abrirCliente(k) {
    const linha = document.getElementById('finv-tit-' + k), botao = document.getElementById('finv-cli-' + k);
    if (!linha || !botao) return;
    linha.hidden = !linha.hidden;
    botao.setAttribute('aria-expanded', String(!linha.hidden));
  }

  function ver(tipo, k) {
    if (tipo === 'receber' && k === 'vencidos') return verVencidosReceber(C.receber.vencidos);
    const nomes = { hoje: 'hoje', d7: 'próximos 7 dias', mes: 'até o fim do mês', d30: 'próximos 30 dias', vencidos: 'vencidos' };
    if (tipo === 'pagar' || tipo === 'receber') {
      const x = C[tipo][k];
      return mostrar(`${tipo === 'pagar' ? 'A pagar' : 'A receber'}, ${nomes[k]}: ${M(x.valor)}`, tabelaTitulos(x.lista));
    }
    if (tipo === 'pago') {
      const P = C.pago(periodo), l = P.linhas.find(z => z.categoria === k);
      return mostrar(`Pago em ${E(CATS[k] || k)}: ${M(l ? l.valor : 0)}`, tabelaTitulos(l ? l.lista : [], true));
    }
    if (tipo === 'estoque') {
      const e = (D.resumo.estoque || {}).dados || { maiores: [] };
      return mostrar(`Estoque a preço de compra: ${M(e.total)}`, `<p class="finv-obs">${e.itens} itens com saldo · ${e.sem_custo} sem custo no cadastro (fora da soma) · ${e.negativos} com estoque negativo. Os 15 de maior valor:</p>
        <div class="table-wrapper"><table class="data-table"><thead><tr><th>Código</th><th>Produto</th><th class="finv-num">Saldo</th><th class="finv-num">Custo</th><th class="finv-num">Valor</th></tr></thead><tbody>
        ${(e.maiores || []).map(p => `<tr><td>${p.codigo}</td><td>${E(p.nome)}</td><td class="finv-num">${p.saldo}</td><td class="finv-num">${M(p.custo)}</td><td class="finv-num">${M(p.valor)}</td></tr>`).join('')}
        </tbody></table></div>`);
    }
    if (tipo === 'fixo') {
      const F = C.fixo;
      const linha = (x, marcado) => `<tr><td><input type="checkbox" ${marcado ? 'checked' : ''} onchange="RCM_FINV.fixoItem('${E(x.chave)}', this.checked)"></td>
        <td>${E(x.nome)}</td><td>${E(CATS[x.categoria] || x.categoria)}</td><td>${E(x.plano ? x.plano + ' ' + (x.plano_nome || '') : 'sem plano')}</td>
        <td class="finv-num">${x.presentes} de 3</td><td class="finv-num">${M(x.media)}</td></tr>`;
      const cab = '<thead><tr><th>Fixo</th><th>Nome</th><th>Categoria</th><th>Plano de contas</th><th class="finv-num">Meses</th><th class="finv-num">Por mês</th></tr></thead>';
      return mostrar(`Custo fixo: ${M(F.total)} por mês`, `<p class="finv-obs">Média de cada item nos meses ${F.meses.join(', ')}, pelo vencimento. Desmarque o que não é fixo; marque o que é.
        Os impostos que variam com a venda (ICMS, Simples) ficam só em Impostos.</p>
        <div class="table-wrapper"><table class="data-table">${cab}<tbody>${F.itens.map(x => linha(x, true)).join('')}</tbody></table></div>
        ${F.repetem.length ? `<h3 class="finv-h3">Se repetem todo mês, mas não contam como fixo</h3>
        <div class="table-wrapper"><table class="data-table">${cab}<tbody>${F.repetem.map(x => linha(x, false)).join('')}</tbody></table></div>` : ''}`);
    }
  }

  // ── ações ──
  async function fixoItem(chave, marcado) {
    try {
      await RCM.q(RCM.sb().from('fin_fixos_ajuste').upsert({ chave, fixo: marcado, atualizado_em: new Date().toISOString() }));
      D.ajustes[chave] = marcado;
      render(); ver('fixo');
      RCM.toast(marcado ? 'Marcado como fixo.' : 'Tirado do custo fixo.', 'success');
    } catch (e) { RCM.toast('Não salvou: ' + e.message, 'error'); }
  }

  function classificar() {
    const pl = D.planosLista.filter(p => p.categoria !== 'receita');
    const ops = v => Object.entries(CATS).filter(([k]) => k !== 'sem_plano').map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');
    abrirModal('Classificação do plano de contas', `<p class="finv-obs">Cada plano do Syndata cai numa categoria do "Pago e para onde foi". "Fixo" entra no custo fixo.</p>
      <div class="table-wrapper" style="max-height:60vh;overflow:auto"><table class="data-table" id="finv-planos"><thead><tr><th>Plano</th><th>Nome</th><th>Categoria</th><th>Fixo</th></tr></thead><tbody>
      ${pl.map(p => `<tr data-plano="${E(p.plano)}"><td>${E(p.plano)}</td><td>${E(p.nome)}</td><td><select>${ops(p.categoria)}</select></td>
        <td><input type="checkbox" ${p.fixo ? 'checked' : ''}></td></tr>`).join('')}</tbody></table></div>`,
    `<button class="btn-secondary" onclick="fecharModal()">Cancelar</button><button class="btn-primary" onclick="RCM_FINV.salvarPlanos()">Salvar</button>`);
  }

  async function salvarPlanos() {
    try {
      const mud = [];
      for (const tr of document.querySelectorAll('#finv-planos tbody tr')) {
        const p = D.planos[tr.dataset.plano], cat = tr.querySelector('select').value, fx = tr.querySelector('input').checked;
        if (p && (p.categoria !== cat || !!p.fixo !== fx)) mud.push({ plano: p.plano, categoria: cat, fixo: fx });
      }
      for (const m of mud) await RCM.q(RCM.sb().from('fin_planos').update({ categoria: m.categoria, fixo: m.fixo, atualizado_em: new Date().toISOString() }).eq('plano', m.plano));
      fecharModal();
      await abrir();
      RCM.toast(mud.length ? `${mud.length} plano(s) ajustado(s).` : 'Nada mudou.', 'success');
    } catch (e) { RCM.toast('Não salvou: ' + e.message, 'error'); }
  }

  function cartao(id) {
    const c = (D.cartoes || []).find(x => x.id === id) || { ativo: true };
    abrirModal(id ? 'Editar cartão' : 'Novo cartão de crédito', `<form id="finv-cartao-form" class="form-grid">
      ${RCM.campo('Nome do cartão *', 'nome', c.nome, 'placeholder="ex.: Bradesco Visa final 1234"')}
      ${RCM.campo('Dia do vencimento da fatura *', 'dia_vencimento', c.dia_vencimento, 'inputmode="numeric"')}
      ${RCM.campo('Dia do fechamento', 'dia_fechamento', c.dia_fechamento, 'inputmode="numeric"')}
      ${RCM.campo('Observação', 'obs', c.obs)}
      <div class="form-group" style="grid-column:1/-1"><label><input type="checkbox" name="ativo" ${c.ativo !== false ? 'checked' : ''}> Ativo</label></div></form>`,
    `<button class="btn-secondary" onclick="fecharModal()">Cancelar</button><button class="btn-primary" onclick="RCM_FINV.salvarCartao(${id || 0})">Salvar</button>`);
  }

  async function salvarCartao(id) {
    try {
      const d = RCM.ler(document.getElementById('finv-cartao-form'));
      d.dia_vencimento = parseInt(d.dia_vencimento, 10); d.dia_fechamento = d.dia_fechamento ? parseInt(d.dia_fechamento, 10) : null;
      if (!d.nome) throw new Error('Falta o nome do cartão.');
      if (!(d.dia_vencimento >= 1 && d.dia_vencimento <= 31)) throw new Error('Dia do vencimento: de 1 a 31.');
      if (d.dia_fechamento !== null && !(d.dia_fechamento >= 1 && d.dia_fechamento <= 31)) throw new Error('Dia do fechamento: de 1 a 31.');
      d.ativo = !!d.ativo;
      if (id) await RCM.q(RCM.sb().from('fin_cartoes').update(d).eq('id', id));
      else await RCM.q(RCM.sb().from('fin_cartoes').insert(d));
      fecharModal(); await abrir(); RCM.toast('Cartão salvo.', 'success');
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  function lancar(cartaoId) {
    const c = D.cartoes.find(x => x.id === cartaoId);
    const pl = D.planosLista.filter(p => p.categoria !== 'receita');
    abrirModal(`Compra da fatura · ${E(c ? c.nome : '')}`, `<form id="finv-lanc-form" class="form-grid">
      ${RCM.campo('Fatura que vence em *', 'fatura', proximaFatura(c, hoje) || hoje, 'type="date"')}
      ${RCM.campo('Data da compra', 'data_compra', '', 'type="date"')}
      ${RCM.campo('Descrição *', 'descricao', '', 'placeholder="ex.: Posto Talismã, Mercado Livre"')}
      ${RCM.campo('Valor *', 'valor', '', 'inputmode="decimal" placeholder="0,00"')}
      <div class="form-group"><label>Plano de contas</label><select name="plano"><option value="">(sem plano)</option>
        ${pl.map(p => `<option value="${E(p.plano)}">${E(p.nome)} (${E(p.plano)})</option>`).join('')}</select></div>
      <div class="form-group" style="grid-column:1/-1"><label><input type="checkbox" name="parcelado"> Parcelado (já está no Syndata; não entra na soma)</label></div>
      </form>`, `<button class="btn-secondary" onclick="fecharModal()">Cancelar</button><button class="btn-primary" onclick="RCM_FINV.salvarLanc(${cartaoId})">Lançar</button>`);
  }

  async function salvarLanc(cartaoId) {
    try {
      const d = RCM.ler(document.getElementById('finv-lanc-form'));
      d.valor = RCM.num(d.valor);
      if (!d.fatura) throw new Error('Falta a data da fatura.');
      if (!d.descricao) throw new Error('Falta a descrição.');
      if (!(d.valor > 0)) throw new Error('Valor maior que zero.');
      await RCM.q(RCM.sb().from('fin_cartao_lancamentos').insert({ cartao_id: cartaoId, fatura: d.fatura, data_compra: d.data_compra || null,
        descricao: d.descricao, valor: d.valor, plano: d.plano || null, parcelado: !!d.parcelado, origem: 'tela' }));
      fecharModal(); await abrir(); RCM.toast('Compra lançada.', 'success');
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  async function excluirLanc(id) {
    if (!confirm('Excluir esta compra da fatura?')) return;
    try { await RCM.q(RCM.sb().from('fin_cartao_lancamentos').delete().eq('id', id)); await abrir(); }
    catch (e) { RCM.toast('Não excluiu: ' + e.message, 'error'); }
  }

  async function atualizar() {
    try {
      const ja = await RCM.q(RCM.sb().from('fila').select('id').eq('tipo', 'financeiro_syndata').in('situacao', ['pendente', 'fazendo']).limit(1));
      if (!ja.length) await RCM.q(RCM.sb().from('fila').insert({ tipo: 'financeiro_syndata', ref: 'visao-geral' }));
      RCM.toast('Pedido ao robô: em uns 3 minutos o Syndata está lido. Depois aperte F5.', 'success');
    } catch (e) { RCM.toast('Não pediu: ' + e.message, 'error'); }
  }

  async function abrir() {
    const el = document.getElementById('page-fin-visao');
    hoje = RCM.hoje();
    if (!D) el.innerHTML = '<div class="page-header"><h1>Visão geral</h1></div><p class="finv-obs">Carregando as contas do Syndata...</p>';
    try { await carregar(); render(); }
    catch (e) { el.innerHTML = `<div class="page-header"><h1>Visão geral</h1></div><p class="finv-obs">Erro: ${E(e.message)}</p>`; }
  }

  window.RCM_PAGINAS = window.RCM_PAGINAS || {};
  window.RCM_PAGINAS['fin-visao'] = abrir;
  window.RCM_FINV = { ver, abrirCliente, fixoItem, classificar, salvarPlanos, cartao, salvarCartao, lancar, salvarLanc, excluirLanc, atualizar,
    periodo: p => { periodo = p; render(); } };
})(typeof window !== 'undefined' ? window : globalThis);
