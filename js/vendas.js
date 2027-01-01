// vendas.js — Comercial › Vendas: as vendas ao vivo, com custo e margem (29/12/2026, PLANO - Vendas ao vivo e Horas).
// Pedido de 29/12/2026: filtrar por período e produto, abrir a venda, ver o custo de cada item e qual está sem custo.
// Só venda: lê a aba Pedidos. A OS que vira "pedido de venda" no Syndata é assistência, mesmo só com peça (Rodrigo, 29/12), e não entra.
// Margem bruta = total da venda menos o custo do produto; sem imposto, frete, comissão e taxa de cartão. Item sem custo fica fora da média.
// Qual produto é e o custo guardado do dia vêm do banco (vendas_itens; supabase/vendas_2912.sql). Aqui só se soma e se pergunta.
(function () {
  const el = id => document.getElementById(id);
  const esc = t => RCM.esc(t);
  const M = v => RCM.moeda(v);
  const n = v => Number(v) || 0;
  const pct = v => v == null ? '—' : (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  const plural = (q, um, varios) => `${q} ${q === 1 ? um : varios}`;
  const META = 500000;                 // a meta do mês que já estava no gráfico antigo

  let custos = new Map();              // "pedido|chave" -> linha de vendas_itens
  let classes = new Map();             // número do pedido -> venda, assistencia, interno
  let deFora = [];                     // pedidos do Syndata que não estão em Pedidos nem em Assistência
  let lido = false, erro = '';
  let aberta = null, trocando = -1;    // venda aberta na janela e o item que está sendo trocado
  const f = { periodo: 'mes', de: '', ate: '', tipo: '', texto: '', situacao: '', conferir: false, verFora: false, verInternos: false };

  // ── Contas (sem tela; testadas em testar_tela_vendas.py) ───────────────────
  const TIPOS = [['Elevador', /^ELEVADOR\b(?! P\/)/], ['Alinhador', /^ALINHA/], ['Balanceadora', /^BALANCEADORA/], ['Desmontadora', /^DESMONT/], ['Compressor', /^COMP(RESSOR|\.? AR\b)/]];
  const simples = t => String(t || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const limpo = t => simples(t).replace(/^[\s\-.]+/, '');
  const tipoDe = nome => (TIPOS.find(([, r]) => r.test(limpo(nome))) || ['Outros'])[0];
  // A mesma chave do banco (venda_chave).
  const chaveDe = i => `${String(i.codigo ?? '').trim()}|${simples(i.descricao).replace(/[^A-Z0-9]+/g, ' ').trim()}`;
  const dia = (iso, soma) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + soma); return RCM.dia(d); };

  function periodo(p, hoje, de, ate) {
    const mes = m => { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 + m, 1, 12), u = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12); return [RCM.dia(d), RCM.dia(u)]; };
    if (p === 'hoje') return [hoje, hoje];
    if (p === 'mes') return mes(0);
    if (p === 'passado') return mes(-1);
    if (p === 'd30') return [dia(hoje, -29), hoje];
    if (p === 'ano') return [hoje.slice(0, 4) + '-01-01', hoje.slice(0, 4) + '-12-31'];
    return [de || '0000-00-00', ate || '9999-99-99'];
  }

  const situacaoDe = p => { const s = calcularStatusPedido(p); return s !== 'entregue' ? 'aberto' : calcularNFPedido(p) ? 'finalizado' : 'entregue'; };
  const SITUACAO = { aberto: 'Em aberto', entregue: 'Entregue', finalizado: 'Finalizado' };

  // Um pedido vira uma venda com os itens juntos (o pedido guarda uma linha por unidade). O desconto, o acréscimo e o frete do pedido
  // são divididos entre os itens, para a soma dos itens dar o total da venda.
  function montar(p, custoDe) {
    const itens = [];
    for (const i of p.itens || []) {
      const chave = chaveDe(i), ja = itens.find(x => x.chave === chave);
      if (ja) { ja.qtd += n(i.quantidade) || 1; ja.bruto += n(i.valorTotal); } else itens.push({ chave, codigo: i.codigo, descricao: limparDescricao(i.descricao), qtd: n(i.quantidade) || 1, bruto: n(i.valorTotal) });
    }
    const total = n(p.valorTotal), soma = itens.reduce((s, i) => s + i.bruto, 0), fator = soma > 0 && total > 0 ? total / soma : 1;
    for (const i of itens) {
      const c = custoDe(p.id, i.chave) || {};
      i.valor = i.bruto * fator;
      i.produto = c.produto ?? null; i.nome = c.produto_nome || ''; i.de = c.custo_de || 'sem'; i.respondido = c.respondido_em || null;
      i.custo = c.custo == null ? null : n(c.custo) * i.qtd;
      i.tipo = tipoDe(i.nome || i.descricao);
      i.selo = c.situacao || 'sem_produto';
      // Custo maior que a venda ou menor que 30% dela: pode ser usado, brinde ou cadastro errado. Pergunta uma vez.
      i.estranho = i.selo === 'certo' && !i.respondido && i.custo != null && i.bruto > 0 && (i.custo >= i.bruto || i.custo < i.bruto * .3);
      if (i.estranho) i.selo = 'conferir';
    }
    return { id: p.id, numero: p.numeroPedido || '', data: p.data || '', cliente: (p.cliente || {}).nome || 'Sem cliente', situacao: situacaoDe(p), itens, total, entrega: n(p.recebimentoEntrega) };
  }
  const limparDescricao = t => String(t || '').replace(/^[\s\-]+|[\s\-]+$/g, '');

  function somar(itens, avulso = 0) {
    const s = { valor: avulso, custo: 0, base: 0, semCusto: 0, conferir: 0 };
    for (const i of itens) {
      s.valor += i.valor;
      if (i.custo == null) s.semCusto++; else { s.custo += i.custo; s.base += i.valor; }
      if (i.selo !== 'certo') s.conferir++;
    }
    s.lucro = s.base - s.custo;
    s.margem = s.base > 0 ? s.lucro / s.base : null;
    return s;
  }

  // Uso interno (o banco marca sozinho) e o que ele disse que não é venda.
  const interno = p => ['interno', 'assistencia'].includes(classes.get(String(p.numeroPedido || '').trim()));

  // As vendas do filtro. Com tipo ou busca de produto, a venda entra só com os itens que batem: "quanto vendi de elevador".
  function filtrar(vendas, q, hoje) {
    const [de, ate] = periodo(q.periodo, hoje, q.de, q.ate), t = simples(q.texto).trim(), saida = [];
    for (const v of vendas) {
      if (v.data < de || v.data > ate || q.situacao && v.situacao !== q.situacao) continue;
      const doCliente = !t || simples(`${v.cliente} ${v.numero}`).includes(t);
      const itens = v.itens.filter(i => (!q.tipo || i.tipo === q.tipo) && (doCliente || simples(`${i.nome} ${i.descricao} ${i.codigo}`).includes(t)));
      const inteira = itens.length === v.itens.length && doCliente;
      if (!itens.length && !(v.itens.length === 0 && doCliente && !q.tipo)) continue;
      const s = somar(itens, v.itens.length ? 0 : v.total);
      const olhar = !!s.conferir || !v.itens.length || !!v.dupla;
      if (q.conferir && !olhar) continue;
      saida.push({ ...v, ...s, mostra: itens, inteira, olhar });
    }
    return saida.sort((a, b) => b.data.localeCompare(a.data) || String(b.numero).localeCompare(String(a.numero), 'pt-BR', { numeric: true }));
  }

  function totais(l) {
    const t = l.reduce((a, v) => ({ valor: a.valor + v.valor, custo: a.custo + v.custo, base: a.base + v.base, conferir: a.conferir + v.olhar }), { valor: 0, custo: 0, base: 0, conferir: 0 });
    t.lucro = t.base - t.custo; t.margem = t.base > 0 ? t.lucro / t.base : null; t.vendas = l.length;
    return t;
  }

  function porTipo(l) {
    const g = new Map([...TIPOS.map(([k]) => k), 'Outros'].map(k => [k, []]));
    l.forEach(v => v.mostra.forEach(i => g.get(i.tipo).push(i)));
    return [...g].filter(([, i]) => i.length).map(([tipo, i]) => ({ tipo, qtd: i.reduce((s, x) => s + x.qtd, 0), ...somar(i) })).sort((a, b) => b.valor - a.valor);
  }
  const CALC = { tipoDe, chaveDe, periodo, montar, somar, filtrar, totais, porTipo };

  // ── Dados ──────────────────────────────────────────────────────────────────
  const custoDe = (pedido, chave) => custos.get(`${pedido}|${chave}`);
  const ehPeca = o => (String(o.numeroOS).match(/^\s*(\d+)\s*\(\s*pedido/i) || [])[1];      // "5837 ( pedido)": a peça lançada em Assistência
  function todas() {
    const os = new Set(Storage.getOrdensServico().map(ehPeca).filter(Boolean));
    return Storage.getPedidos().filter(p => !interno(p)).map(p => ({ ...montar(p, custoDe), dupla: os.has(p.numeroPedido) && classes.get(p.numeroPedido) !== 'venda' }));
  }
  let lendo = null;
  async function ler() {
    if (lendo) return lendo;
    lendo = (async () => {
      try {
        const sb = RCM.sb();
        const [c, r, d] = await Promise.all([
          RCM.todos(() => sb.from('vendas_itens').select('pedido, chave, produto, produto_nome, custo, custo_de, situacao, respondido_por, respondido_em').order('pedido').order('chave')),
          RCM.todos(() => sb.from('vendas_respostas').select('numero, classe').order('numero')),
          RCM.q(sb.rpc('vendas_de_fora')),
        ]);
        custos = new Map(c.map(l => [`${l.pedido}|${l.chave}`, l]));
        classes = new Map(r.map(l => [l.numero, l.classe]));
        deFora = d || []; lido = true; erro = '';
      } catch (e) { console.error('Vendas: não li os custos', e); erro = e.message; }
    })();
    try { await lendo; } finally { lendo = null; }
  }

  // Um pedido entrou ou mudou em qualquer computador: o app.js chama aqui e a tela se refaz sozinha.
  let espera = null;
  function mudou() {
    clearTimeout(espera);
    espera = setTimeout(async () => { await ler(); desenhar(); }, 400);
  }

  // ── A aba ──────────────────────────────────────────────────────────────────
  const PERIODOS = [['mes', 'Este mês'], ['passado', 'Mês passado'], ['d30', 'Últimos 30 dias'], ['hoje', 'Hoje'], ['ano', 'Este ano'], ['datas', 'Escolher']];
  async function pagina() {
    const pg = el('page-vendas');
    if (!pg.dataset.pronta) {
      pg.dataset.pronta = '1';
      pg.innerHTML = `
        <div class="page-header"><h1>Vendas</h1><button class="btn-secondary no-print" data-vd="imprimir">Imprimir</button></div>
        <div class="vd-filtros no-print">
          <div class="vd-pilulas" id="vd-periodos" role="group" aria-label="Período"></div>
          <div class="vd-datas" id="vd-datas" hidden><label>De <input type="date" id="vd-de"></label><label>Até <input type="date" id="vd-ate"></label></div>
          <div class="vd-pilulas" id="vd-tipos" role="group" aria-label="Tipo de produto"></div>
          <div class="vd-busca"><input id="vd-texto" type="search" autocomplete="off" placeholder="Produto, cliente ou número" aria-label="Buscar">
            <select id="vd-situacao" aria-label="Situação"><option value="">Todas as situações</option>${Object.entries(SITUACAO).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div>
        </div>
        <div id="vd-fora" class="no-print"></div>
        <p class="vd-quando" id="vd-quando"></p>
        <div class="vd-nums" id="vd-nums"></div>
        <div class="vd-dois"><section><h3 class="vd-h3">Por tipo de produto</h3><div class="vd-lst" id="vd-por-tipo"></div></section>
          <section><h3 class="vd-h3">Últimos 6 meses</h3><div class="vd-lst" id="vd-meses"></div></section></div>
        <h3 class="vd-h3" id="vd-titulo">Vendas</h3>
        <div class="vd-lst" id="vd-lista"><p class="vd-nada">Carregando...</p></div>
        <div class="vd-pe" id="vd-pe"></div>`;
      pg.addEventListener('click', clique);
      pg.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.vd-linha')) { e.preventDefault(); e.target.click(); } });
      el('vd-texto').addEventListener('input', RCM.esperar(() => { f.texto = el('vd-texto').value; desenhar(); }, 200));
      el('vd-situacao').addEventListener('change', () => { f.situacao = el('vd-situacao').value; desenhar(); });
      ['de', 'ate'].forEach(k => el('vd-' + k).addEventListener('change', () => { f[k] = el('vd-' + k).value; desenhar(); }));
    }
    desenhar();
    await ler();
    desenhar();
  }

  function desenhar() {
    if (!el('vd-lista')) return;
    const hoje = RCM.hoje(), tudo = todas(), l = filtrar(tudo, f, hoje), t = totais(l), aperta = (a, b) => `aria-pressed="${a === b}"`;
    el('vd-periodos').innerHTML = PERIODOS.map(([k, nome]) => `<button data-vd="periodo" data-v="${k}" ${aperta(k, f.periodo)}>${nome}</button>`).join('');
    el('vd-tipos').innerHTML = [['', 'Tudo'], ...TIPOS.map(([k]) => [k, k]), ['Outros', 'Outros']].map(([k, nome]) => `<button data-vd="tipo" data-v="${k}" ${aperta(k, f.tipo)}>${nome}</button>`).join('');
    el('vd-datas').hidden = f.periodo !== 'datas';
    const [de, ate] = periodo(f.periodo, hoje, f.de, f.ate);
    el('vd-quando').textContent = f.periodo === 'datas' && !f.de && !f.ate ? 'Todas as vendas' : de === ate ? RCM.dataBr(de) : `De ${f.periodo === 'datas' && !f.de ? 'o começo' : RCM.dataBr(de)} até ${f.periodo === 'datas' && !f.ate ? 'hoje' : RCM.dataBr(ate)}`;
    if (!lido) {
      el('vd-lista').innerHTML = erro ? `<p class="vd-nada">Não consegui ler os custos: ${esc(erro)} <button class="vd-bt" data-vd="reler">Tentar de novo</button></p>` : '<p class="vd-nada">Carregando...</p>';
      return;
    }
    fora();
    el('vd-nums').innerHTML = [
      ['Vendido', M(t.valor)], ['Lucro bruto', M(t.lucro)], ['Margem média', pct(t.margem)], ['Vendas', t.vendas],
    ].map(([r, v]) => `<div class="vd-num"><small>${r}</small><strong>${v}</strong></div>`).join('')
      + `<button class="vd-num" data-vd="conferir" ${aperta(true, f.conferir)} ${t.conferir || f.conferir ? '' : 'disabled'}><small>${f.conferir ? 'Só a conferir' : 'Para conferir'}</small><strong>${t.conferir}</strong></button>`;
    const tipos = porTipo(l), maior = Math.max(1, ...tipos.map(x => x.valor));
    el('vd-por-tipo').innerHTML = tipos.map(x => `<div class="vd-tipo"><span>${x.tipo} <small>${x.qtd.toLocaleString('pt-BR')} un.</small></span><strong>${M(x.valor)}</strong><small>${pct(x.margem)}</small><i style="width:${(100 * x.valor / maior).toFixed(1)}%"></i></div>`).join('') || '<p class="vd-nada">Nada neste filtro.</p>';
    meses(tudo, hoje);
    el('vd-titulo').textContent = f.conferir ? 'Vendas para conferir' : 'Vendas';
    el('vd-lista').innerHTML = l.map(linha).join('') || '<p class="vd-nada">Nenhuma venda neste filtro.</p>';
    const internos = Storage.getPedidos().filter(p => interno(p) && p.data >= de && p.data <= ate);
    el('vd-pe').innerHTML = `<p>${[
      'Margem = total da venda menos o custo do produto, sem imposto, frete, comissão e taxa de cartão.',
      t.base < t.valor - .5 ? `${M(t.valor - t.base)} sem custo ficaram fora da margem.` : '',
      internos.length ? `${plural(internos.length, 'pedido de uso interno ou assistência está', 'pedidos de uso interno ou assistência estão')} fora da conta. <button class="vd-lk no-print" data-vd="internos" aria-expanded="${f.verInternos}">${f.verInternos ? 'Fechar' : 'Ver'}</button>` : '',
    ].filter(Boolean).join(' ')}</p>` + (f.verInternos && internos.length ? `<div class="vd-lst">${internos.map(p => `<div class="vd-fora-l"><span><strong>${esc((p.cliente || {}).nome || 'Sem cliente')}</strong>
      <small>${esc(p.numeroPedido)} · ${RCM.dataBr(p.data)} · ${M(p.valorTotal)}</small></span><button class="vd-bt" data-vd="classe" data-v="venda" data-n="${esc(p.numeroPedido)}">Contar como venda</button></div>`).join('')}</div>` : '');
  }

  function linha(v) {
    const oQue = v.mostra.length ? v.mostra.map(i => (i.qtd > 1 ? i.qtd.toLocaleString('pt-BR') + '× ' : '') + (i.nome || i.descricao)).join(', ') : 'pedido sem os itens';
    const selo = !v.itens.length ? '<span class="vd-tag vd-tag-a">sem itens</span>' : v.olhar ? '<span class="vd-tag vd-tag-a">conferir</span>' : '';
    return `<div class="vd-linha" role="button" tabindex="0" data-vd="abrir" data-v="${esc(v.id)}">
      <span class="vd-quem"><strong>${esc(v.cliente)}</strong><small>${esc(oQue)}${v.inteira || !v.itens.length ? '' : ' (só estes itens)'}</small></span>
      <span class="vd-dia">${RCM.dataBr(v.data)}<small>${esc(v.numero)} · ${SITUACAO[v.situacao]}</small></span>
      <span class="vd-v"><small>Venda</small>${M(v.valor)}</span>
      <span class="vd-v"><small>Custo</small>${v.base ? M(v.custo) : '—'}</span>
      <span class="vd-v"><small>Lucro</small><strong>${v.base ? M(v.lucro) : '—'}</strong></span>
      <span class="vd-m ${v.margem != null && v.margem < 0 ? 'vd-r' : ''}">${pct(v.margem)}${selo}</span></div>`;
  }

  function meses(tudo, hoje) {
    const l = [];
    for (let k = 0; k < 6; k++) {
      const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - k, 1, 12), m = RCM.dia(d).slice(0, 7);
      l.push({ m, nome: d.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '').replace(' de ', '/'), ...totais(filtrar(tudo, { ...f, periodo: 'datas', de: m + '-01', ate: m + '-31', conferir: false }, hoje)) });
    }
    const maior = Math.max(META, ...l.map(x => x.valor));
    el('vd-meses').innerHTML = l.map(x => `<button class="vd-tipo" data-vd="mes" data-v="${x.m}"><span>${x.nome} <small>${plural(x.vendas, 'venda', 'vendas')}</small></span><strong>${M(x.valor)}</strong><small>${pct(x.margem)}</small><i style="width:${(100 * x.valor / maior).toFixed(1)}%"></i></button>`).join('')
      + `<p class="vd-meta">A barra cheia é a meta do mês, ${M(META)}.</p>`;
  }

  // ── O que está no Syndata e não está aqui ──────────────────────────────────
  function fora() {
    const falta = deFora.filter(x => x.classe === 'venda'), pergunta = deFora.filter(x => x.classe !== 'venda');
    if (!deFora.length) { el('vd-fora').innerHTML = ''; return; }
    const frase = [falta.length && `${plural(falta.length, 'venda do Syndata falta', 'vendas do Syndata faltam')} em Pedidos`, pergunta.length && `${plural(pergunta.length, 'pedido espera', 'pedidos esperam')} você dizer se é venda ou assistência`].filter(Boolean).join(' e ');
    el('vd-fora').innerHTML = `<div class="vd-aviso"><button class="vd-aviso-topo" data-vd="fora" aria-expanded="${f.verFora}"><strong>${frase}.</strong> <span>${f.verFora ? 'Fechar' : 'Ver'}</span></button>${f.verFora ? deFora.map(x => `
      <div class="vd-fora-l"><span><strong>${esc(x.cliente)}</strong><small>${esc(x.numero)} · ${RCM.dataBr(x.dia)} · ${M(x.valor)}</small></span>${x.classe === 'venda'
        ? '<small>É venda. Falta importar o PDF em Pedidos.</small>'
        : `<span class="vd-bts"><button class="vd-bt" data-vd="classe" data-v="venda" data-n="${esc(x.numero)}">É venda</button><button class="vd-bt" data-vd="classe" data-v="assistencia" data-n="${esc(x.numero)}">É assistência</button></span>`}</div>`).join('') : ''}</div>`;
  }

  async function classificar(numero, classe) {
    await RCM.q(RCM.sb().rpc('venda_classificar', { p_numero: numero, p_classe: classe }));
    await ler(); desenhar();
  }

  // ── A venda aberta ─────────────────────────────────────────────────────────
  const DE = { dia: 'custo do dia da venda', estimado: 'custo do cadastro de hoje', mao: 'custo digitado', sem: '' };
  const SELO = { certo: ['certo', 'vd-tag-g'], conferir: ['conferir', 'vd-tag-a'], sem_produto: ['sem produto', 'vd-tag-a'] };
  const naAssistencia = v => classes.get(v.numero) !== 'venda' && Storage.getOrdensServico().find(o => ehPeca(o) === v.numero);

  function abrir(id) {
    const p = Storage.getPedido(id);
    if (!p) return;
    aberta = montar(p, custoDe); trocando = -1;
    janela();
  }

  function janela() {
    const v = aberta, s = somar(v.itens, v.itens.length ? 0 : v.total), os = naAssistencia(v), nf = v.situacao === 'finalizado';
    const ordem = v.itens.map((_, k) => k).sort((a, b) => (v.itens[a].selo === 'certo') - (v.itens[b].selo === 'certo') || a - b);      // o que falta conferir em cima
    const porque = i => i.estranho ? (i.custo >= i.bruto ? 'O custo é maior que a venda.' : 'O custo é menos de 30% da venda.') : i.selo === 'conferir' ? 'O nome no pedido é diferente do cadastro.' : i.selo === 'sem_produto' ? 'Este código não diz qual produto é.' : i.custo == null ? 'O cadastro está sem custo.' : '';
    abrirModal(`${v.cliente}`, `<div id="vd-venda">
      <p class="vd-resumo">${RCM.dataBr(v.data)} · pedido ${esc(v.numero)} · ${SITUACAO[v.situacao]}${nf ? ', com nota' : ''}${v.entrega ? ` · ${M(v.entrega)} a receber na entrega` : ''}</p>
      ${os ? `<p class="vd-dica">Este número também está em Assistência, com ${M(os.valorTotal)}. Confira se não é a mesma venda duas vezes. <button class="vd-lk" data-vi="venda">São duas coisas mesmo</button></p>` : ''}
      <div class="vd-nums vd-nums-4">${[['Venda', M(s.valor)], ['Custo', s.base ? M(s.custo) : '—'], ['Lucro bruto', s.base ? M(s.lucro) : '—'], ['Margem', pct(s.margem)]].map(([r, x]) => `<div class="vd-num"><small>${r}</small><strong>${x}</strong></div>`).join('')}</div>
      <div class="vd-lst">${ordem.map(k => [v.itens[k], k]).map(([i, k]) => `<div class="vd-item">
        <div class="vd-item-topo"><span class="vd-quem"><strong>${i.qtd > 1 ? i.qtd.toLocaleString('pt-BR') + '× ' : ''}${esc(i.descricao)}</strong>
            <small>${i.produto ? `É o ${i.produto}, ${esc(i.nome)}` : 'Produto não identificado'}${DE[i.de] ? ' · ' + DE[i.de] : ''}</small></span>
          <span class="vd-v"><small>Venda</small>${M(i.valor)}</span><span class="vd-v"><small>Custo</small>${i.custo == null ? '—' : M(i.custo)}</span>
          <span class="vd-m">${pct(i.custo == null || !i.valor ? null : (i.valor - i.custo) / i.valor)}<span class="vd-tag ${SELO[i.selo][1]}">${SELO[i.selo][0]}</span></span></div>
        <div class="vd-item-pe">${porque(i) ? `<span>${porque(i)}</span>` : ''}${i.selo === 'conferir' ? `<button class="vd-bt" data-vi="certo" data-v="${k}">Está certo</button>` : ''}<button class="vd-lk" data-vi="trocar" data-v="${k}">${trocando === k ? 'Fechar' : i.selo === 'sem_produto' || i.custo == null ? 'Escolher o produto ou pôr o custo' : 'Trocar'}</button></div>
        ${trocando === k ? `<div class="vd-troca"><input id="vd-prod" autocomplete="off" placeholder="Procure o produto certo pelo nome ou código"><div id="vd-achados" class="vd-achados"></div>
          <div class="vd-mao"><label for="vd-custo">Ou digite o custo de 1 unidade</label><input id="vd-custo" inputmode="decimal" placeholder="0,00"><button class="vd-bt" data-vi="mao" data-v="${k}">Guardar o custo</button></div></div>` : ''}
      </div>`).join('') || '<p class="vd-nada">Este pedido está sem os itens. Abra em Pedidos e complete para a margem aparecer.</p>'}</div>
      <p class="vd-erro" id="vd-erro" role="alert"></p></div>`,
    `<button class="btn-secondary" data-vi="interno">Não é venda</button><button class="btn-secondary" data-vi="pedido">Abrir o pedido</button><button class="btn-primary" onclick="fecharModal()">Fechar</button>`);
    if (trocando >= 0) {
      el('vd-prod').focus();
      el('vd-prod').addEventListener('input', RCM.esperar(procurar, 250));
    }
  }

  async function procurar() {
    const t = (el('vd-prod') || {}).value || '';
    if (t.trim().length < 2) { if (el('vd-achados')) el('vd-achados').innerHTML = ''; return; }
    try {
      const l = await RCM.q(RCM.sb().rpc('buscar_syndata_produtos', { texto: t, limite: 8 }));
      if (!el('vd-achados') || el('vd-prod').value !== t) return;
      el('vd-achados').innerHTML = l.map(p => `<button data-vi="produto" data-v="${p.codigo}"><strong>${esc(p.nome)}</strong><small>${p.codigo} · custo ${n(p.custo) ? M(p.custo) : 'em branco'}</small></button>`).join('') || '<p>Nada com esse nome.</p>';
    } catch (e) { console.error('Vendas: busca de produto', e); falhou(e); }
  }
  const falhou = e => { if (el('vd-erro')) el('vd-erro').textContent = e.message; };

  let gravando = false;
  async function responder(k, produto, custo) {
    if (gravando) return;
    gravando = true;
    try {
      const r = await RCM.q(RCM.sb().rpc('venda_item_responder', { p_pedido: aberta.id, p_chave: aberta.itens[k].chave, p_produto: produto, p_custo: custo }));
      const l = Array.isArray(r) ? r[0] : r;
      custos.set(`${l.pedido}|${l.chave}`, l);
      trocando = -1; aberta = montar(Storage.getPedido(aberta.id), custoDe);
      janela(); desenhar();
    } catch (e) { console.error('Vendas: resposta do item', e); falhou(e); } finally { gravando = false; }
  }

  // Cliques da janela (o rodapé fica fora do corpo dela)
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-vi]');
    if (!b || !aberta || !el('vd-venda')) return;
    const k = Number(b.dataset.v), o = b.dataset.vi;
    if (o === 'certo') return responder(k, null, null);
    if (o === 'trocar') { trocando = trocando === k ? -1 : k; return janela(); }
    if (o === 'produto') return responder(trocando, k, null);
    if (o === 'mao') { const c = RCM.num(el('vd-custo').value); if (!(c > 0)) { falhou({ message: 'Digite o custo.' }); return; } return responder(k, null, c); }
    if (o === 'pedido') { const id = aberta.id; fecharModal(); navegarPara('pedidos'); return verDetalhes(id); }
    if (o === 'venda') { try { await classificar(aberta.numero, 'venda'); janela(); } catch (x) { console.error('Vendas: confirmar a venda', x); falhou(x); } return; }
    if (o === 'interno') {
      if (!confirm('Tirar este pedido das vendas? Use para uso interno ou assistência. O pedido continua em Pedidos, e dá para voltar atrás no fim da página.')) return;
      try { await classificar(aberta.numero, 'interno'); fecharModal(); } catch (x) { console.error('Vendas: tirar da conta', x); falhou(x); }
    }
  });

  async function clique(e) {
    const b = e.target.closest('[data-vd]');
    if (!b || b.disabled) return;
    const v = b.dataset.v;
    switch (b.dataset.vd) {
      case 'periodo': f.periodo = v; break;
      case 'tipo': f.tipo = v; break;
      case 'mes': f.periodo = 'datas'; f.de = v + '-01'; f.ate = RCM.dia(new Date(+v.slice(0, 4), +v.slice(5), 0, 12)); el('vd-de').value = f.de; el('vd-ate').value = f.ate; break;
      case 'conferir': f.conferir = !f.conferir; break;
      case 'fora': f.verFora = !f.verFora; break;
      case 'internos': f.verInternos = !f.verInternos; break;
      case 'classe':
        b.disabled = true;
        try { await classificar(b.dataset.n, v); } catch (x) { console.error('Vendas: venda ou assistência', x); b.disabled = false; RCM.toast(x.message, 'error'); }
        return;
      case 'reler': erro = ''; desenhar(); await ler(); break;
      case 'imprimir': return window.print();
      case 'abrir': return abrir(v);
    }
    desenhar();
  }

  window.RCM_VENDAS = { mudou, abrir, CALC };
  (window.RCM_PAGINAS = window.RCM_PAGINAS || {}).vendas = pagina;
})();
