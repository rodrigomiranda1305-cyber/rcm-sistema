// contas.js — Financeiro › Contas: a pagar e a receber, lançadas aqui (25/12/2026, Bloco 1 do PLANO - Contas e Assistência).
// Pedido do Rodrigo: fácil de ver e de mexer, ligada à OS e ao pedido, só 3 bancos por enquanto, e os nomes entram com o uso.
// As regras são do banco (supabase/contas_2512.sql): dividir em parcelas, repetir todo mês, não receber duas vezes, marcar a OS como recebida.
// Quem vê é só quem tem perfis.ve_contas. Quem clica em Recebi/Paguei é a pessoa: robô não dá baixa, e nada aqui gera boleto.
// O que já está no Syndata aparece só para ver (rpc conta_ligada) e a tela avisa quando a conta parece repetida (rpc conta_parecida).
(function () {
  const el = id => document.getElementById(id);
  const esc = t => RCM.esc(t);
  const M = v => RCM.moeda(v);
  const n = v => Number(v) || 0;
  const br = v => n(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  let bancos = [];
  let abertas = [], fechadas = [];     // linhas da visão contas_tela
  let tipo = 'receber';
  let banco = '';                      // '' = todos
  let faixa = '';                      // cartão apertado: '', atrasado, hoje, d7, depois
  let verFechadas = false;
  let f = null;                        // o que está sendo lançado
  let aberta = null;                   // conta aberta na janela

  // ── Contas (sem tela; testadas em testar_tela_contas.py) ───────────────────
  const dt = iso => new Date(iso + 'T12:00:00');
  const soma = (iso, dias) => { const d = dt(iso); d.setDate(d.getDate() + dias); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const entre = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
  const diaCurto = (iso, hoje) => { const [a, m, d] = iso.split('-'); return `${d}/${m}` + (a === hoje.slice(0, 4) || entre(hoje, iso) < 300 && iso > hoje ? '' : '/' + a.slice(2)); };
  const plural = (q, um, varios) => `${q} ${q === 1 ? um : varios}`;

  function faixaDe(venc, hoje) {
    if (venc < hoje) return 'atrasado';
    if (venc === hoje) return 'hoje';
    return venc <= soma(hoje, 7) ? 'd7' : 'depois';
  }

  function quando(venc, hoje) {
    const d = entre(venc, hoje);
    if (d === 0) return 'vence hoje';
    if (d === 1) return 'venceu ontem';
    if (d > 1) return d < 60 ? `venceu há ${d} dias` : `venceu em ${diaCurto(venc, hoje)}`;
    return d === -1 ? 'vence amanhã' : diaCurto(venc, hoje);
  }

  // A mesma conta do banco (conta_lancar): divide igual e o centavo que sobra vai na última.
  function dividir(valor, vezes) {
    const c = Math.round(valor * 100), cada = Math.floor(c / vezes);
    return Array.from({ length: vezes }, (_, i) => (i === vezes - 1 ? c - cada * (vezes - 1) : cada) / 100);
  }

  const minusc = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t && t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; };
  const curto = (t, q) => t.length > q ? t.slice(0, q - 1).trimEnd() + '…' : t;
  const maiusc = t => t.charAt(0).toUpperCase() + t.slice(1);
  const quem = c => c.pessoa || c.os_cliente || c.pedido_cliente || maiusc(minusc(c.descricao));
  function doQue(c) {
    const p = [];
    if (quem(c) !== maiusc(minusc(c.descricao))) p.push(curto(minusc(c.descricao), 90));
    if (c.parcelas > 1) p.push(`parcela ${c.parcela} de ${c.parcelas}`);
    if (c.repete) p.push('repete todo mês');
    return p.join(', ');
  }
  const CALC = { faixaDe, quando, dividir, soma, quem, doQue };

  // ── A aba ──────────────────────────────────────────────────────────────────
  async function pagina() {
    const pg = el('page-contas');
    if (!RCM_ACESSO.contas) { pg.innerHTML = '<p class="empty-state">A aba Contas não aparece no seu acesso. Fale com o Rodrigo.</p>'; return; }
    if (!pg.dataset.pronta) {
      pg.dataset.pronta = '1';
      pg.innerHTML = `
        <div class="page-header"><h1>Contas</h1><button class="btn-primary" data-ct="lancar">&#43; Lançar conta</button></div>
        <div class="ct-barra">
          <div class="ct-seg" role="group" aria-label="Tipo de conta">
            <button data-ct="tipo" data-v="receber">A receber</button><button data-ct="tipo" data-v="pagar">A pagar</button></div>
          <div class="ct-bancos" id="ct-bancos" role="group" aria-label="Banco"></div>
        </div>
        <div class="ct-nums" id="ct-nums"></div>
        <div id="ct-lista"><p class="empty-state">Carregando...</p></div>`;
      pg.addEventListener('click', clique);
      pg.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.ct-linha')) ver(Number(e.target.dataset.id)); });
    }
    await atualizar();
  }

  async function carregar() {
    const sb = RCM.sb(), hoje = RCM.hoje();
    await RCM.q(sb.rpc('contas_repetir'));     // as que repetem todo mês já aparecem
    const [b, a, x] = await Promise.all([
      RCM.q(sb.from('contas_bancos').select('id, nome').is('ativo', true).order('ordem')),
      RCM.todos(() => sb.from('contas_tela').select('*').gt('saldo', 0).order('vencimento').order('id')),
      RCM.todos(() => sb.from('contas_tela').select('*').lte('saldo', 0).gte('ultima_baixa', soma(hoje, -90)).order('ultima_baixa', { ascending: false }).order('id', { ascending: false })),
    ]);
    bancos = b; abertas = a; fechadas = x;
  }

  async function atualizar() {
    try { await carregar(); desenhar(); }
    catch (e) { el('ct-lista').innerHTML = `<p class="empty-state">Não consegui abrir as contas: ${esc(e.message)}</p>`; }
  }

  const TITULOS = { atrasado: 'Atrasadas', hoje: 'Hoje', d7: 'Próximos 7 dias', depois: 'Depois' };
  const CARTOES = { atrasado: 'Atrasado', hoje: 'Hoje', d7: 'Próximos 7 dias', depois: 'Depois' };

  function desenhar() {
    if (!el('ct-nums')) return;
    const hoje = RCM.hoje();
    document.querySelectorAll('#page-contas .ct-seg [data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === tipo));
    el('ct-bancos').innerHTML = [{ id: '', nome: 'Todos os bancos' }, ...bancos].map(b =>
      `<button class="ct-pilula" data-ct="banco" data-v="${esc(b.id)}" aria-pressed="${b.id === banco}">${esc(b.nome)}</button>`).join('');

    const minhas = l => l.filter(c => c.tipo === tipo && (!banco || c.banco === banco));
    const g = { atrasado: [], hoje: [], d7: [], depois: [] };
    minhas(abertas).forEach(c => g[faixaDe(c.vencimento, hoje)].push(c));
    const total = l => l.reduce((s, c) => s + n(c.saldo), 0);
    el('ct-nums').innerHTML = Object.keys(g).map(k => `<button class="ct-num${k === 'atrasado' && g[k].length ? ' ct-num-r' : ''}" data-ct="faixa" data-v="${k}" aria-pressed="${faixa === k}"
      ${g[k].length ? '' : 'disabled'}><small>${CARTOES[k]}</small><strong>${M(total(g[k]))}</strong><small>${g[k].length ? plural(g[k].length, 'conta', 'contas') : 'nenhuma'}</small></button>`).join('');

    const ks = Object.keys(g).filter(k => g[k].length && (!faixa || faixa === k));
    const pagas = minhas(fechadas);
    el('ct-lista').innerHTML = (ks.length
      ? ks.map(k => `<h3 class="ct-h3${k === 'atrasado' ? ' ct-r' : ''}">${TITULOS[k]}</h3><div class="ct-lst">${g[k].map(c => linha(c, hoje, k)).join('')}</div>`).join('')
      : `<div class="ct-vazio"><strong>${tipo === 'receber' ? 'Nada a receber' : 'Nada a pagar'}${banco ? ' neste banco' : ''}.</strong>
          <p>Lance a primeira em menos de 15 segundos: valor, dia, do que é e o banco.</p><button class="btn-primary" data-ct="lancar">&#43; Lançar conta</button></div>`)
      + (pagas.length ? `<button class="ct-mais" data-ct="fechadas" aria-expanded="${verFechadas}">${verFechadas ? 'Esconder' : 'Ver'} as ${tipo === 'receber' ? 'recebidas' : 'pagas'} nos últimos 90 dias (${pagas.length})</button>
          ${verFechadas ? `<div class="ct-lst ct-fechadas">${pagas.map(c => linha(c, hoje, 'fechada')).join('')}</div>` : ''}` : '');
  }

  const verbo = t => t === 'receber' ? 'Recebi' : 'Paguei';

  function linha(c, hoje, k) {
    const liga = c.os ? `<button class="ct-lk" data-ct="os" data-v="${esc(c.os)}">abrir a OS</button>` : c.pedido ? `<button class="ct-lk" data-ct="pedido" data-v="${esc(c.pedido)}">abrir o pedido</button>` : '';
    const fechada = k === 'fechada';
    return `<div class="ct-linha" data-ct="ver" data-id="${c.id}" tabindex="0">
      <div class="ct-quem"><strong>${esc(quem(c))}</strong><small>${esc(doQue(c))}${liga ? (doQue(c) ? ' · ' : '') + liga : ''}</small></div>
      <span class="ct-dia${k === 'atrasado' ? ' ct-r' : ''}">${fechada ? (c.tipo === 'receber' ? 'recebida em ' : 'paga em ') + diaCurto(c.ultima_baixa, hoje) : quando(c.vencimento, hoje)}</span>
      <span class="ct-banco">${esc(c.banco_nome)}</span>
      <span class="ct-valor"><strong>${M(fechada ? c.valor : c.saldo)}</strong>${!fechada && n(c.pago) > 0 ? `<small>de ${M(c.valor)}</small>` : ''}</span>
      ${fechada ? `<span class="ct-tag ct-tag-g">${c.tipo === 'receber' ? 'recebida' : 'paga'}</span>` : `<button class="ct-bt" data-ct="baixar" data-id="${c.id}">${verbo(c.tipo)}</button>`}
    </div>`;
  }

  function clique(e) {
    const b = e.target.closest('[data-ct]');
    if (!b) return;
    const v = b.dataset.v, faz = b.dataset.ct;
    if (faz === 'lancar') lancar({ tipo, banco });
    else if (faz === 'tipo') { tipo = v; faixa = ''; verFechadas = false; desenhar(); }
    else if (faz === 'banco') { banco = v; faixa = ''; desenhar(); }
    else if (faz === 'faixa') { faixa = faixa === v ? '' : v; desenhar(); }
    else if (faz === 'fechadas') { verFechadas = !verFechadas; desenhar(); }
    else if (faz === 'os') abrirOS(v);
    else if (faz === 'pedido') verDetalhes(v);
    else if (faz === 'baixar') baixar(Number(b.dataset.id));
    else if (faz === 'ver') ver(Number(b.dataset.id));
  }
  const abrirOS = id => RCM_ASSIST.abrir(id);
  const achar = id => [...abertas, ...fechadas].find(c => c.id === id);

  // ── Lançar ─────────────────────────────────────────────────────────────────
  // pre: { tipo, valor, descricao, banco, pessoa, cliente, os, pedido, vencimento, depois } · depois = função chamada quando lançou
  async function lancar(pre = {}) {
    if (!RCM_ACESSO.contas) return RCM.toast('A aba Contas não aparece no seu acesso.', 'warning');
    try { if (!bancos.length) bancos = await RCM.q(RCM.sb().from('contas_bancos').select('id, nome').is('ativo', true).order('ordem')); }
    catch (e) { return RCM.toast(esc(e.message), 'error'); }
    const ultimo = localStorage.getItem('rcm-contas-banco');
    f = { tipo: 'pagar', valor: null, descricao: '', vencimento: '', pessoa: '', cliente: null, os: null, pedido: null, parcelas: 1, datas: null, repete: false, depois: null, ...pre };
    f.banco = bancos.some(b => b.id === f.banco) ? f.banco : bancos.some(b => b.id === ultimo) ? ultimo : '';
    abrirModal('Lançar conta', `
      <div class="ct-form" id="ct-form">
        <div class="ct-seg ct-seg-cheio" role="group" aria-label="Vou receber ou vou pagar">
          <button type="button" data-f="tipo" data-v="receber">Vou receber</button><button type="button" data-f="tipo" data-v="pagar">Vou pagar</button></div>
        <div class="ct-dois">
          <div class="ct-campo"><label for="ct-valor">Valor</label><input id="ct-valor" class="ct-in ct-in-valor" inputmode="decimal" placeholder="R$ 0,00" autocomplete="off"></div>
          <div class="ct-campo"><label for="ct-venc">Vence em</label><input id="ct-venc" class="ct-in" type="date">
            <div class="ct-chips"><button type="button" data-f="dia" data-v="0">hoje</button><button type="button" data-f="dia" data-v="7">7 dias</button><button type="button" data-f="dia" data-v="30">30 dias</button></div></div>
        </div>
        <div class="ct-campo"><label for="ct-desc">Do que é</label><input id="ct-desc" class="ct-in" maxlength="200" autocomplete="off" placeholder="Exemplo: frete, peça, torneiro">
          <div class="ct-chips" id="ct-nomes"></div></div>
        <div class="ct-campo"><span class="ct-rotulo">Banco</span><div class="ct-tres" id="ct-f-bancos">${bancos.map(b => `<button type="button" class="ct-op" data-f="banco" data-v="${esc(b.id)}">${esc(b.nome)}</button>`).join('')}</div></div>
        <div id="ct-parecida"></div>
        <p class="ct-opc">Daqui para baixo é opcional</p>
        <div class="ct-campo"><label for="ct-pessoa" id="ct-pessoa-r"></label><input id="ct-pessoa" class="ct-in" autocomplete="off" placeholder="Digite o nome: acha o cliente ou o fornecedor"><div class="ct-res" id="ct-pessoa-res"></div></div>
        <div class="ct-campo"><label for="ct-ligar">É de uma OS ou de um pedido?</label><div id="ct-ligar-caixa"></div></div>
        <div class="ct-dois">
          <div class="ct-campo"><span class="ct-rotulo">Parcelas</span><div class="ct-chips ct-chips-op" id="ct-parc"></div></div>
          <div class="ct-campo"><span class="ct-rotulo">Repete todo mês?</span><div class="ct-chips ct-chips-op"><button type="button" data-f="repete" data-v="">Não</button><button type="button" data-f="repete" data-v="1">Sim</button></div></div>
        </div>
        <div id="ct-previa"></div>
      </div>`, `
      <span class="ct-erro" id="ct-erro" role="alert"></span>
      <button class="btn-secondary" id="ct-outra">Lançar e fazer outra</button><button class="btn-primary" id="ct-ok">Lançar</button>`);
    const cx = el('ct-form');
    if (f.valor) el('ct-valor').value = 'R$ ' + br(f.valor);
    el('ct-venc').value = f.vencimento || '';
    el('ct-desc').value = f.descricao || '';
    el('ct-pessoa').value = f.pessoa || '';
    cx.addEventListener('click', escolher);
    el('ct-valor').addEventListener('input', () => { f.valor = RCM.num(el('ct-valor').value); previa(); parecida(); });
    el('ct-valor').addEventListener('blur', () => { if (f.valor > 0) el('ct-valor').value = 'R$ ' + br(f.valor); });
    el('ct-venc').addEventListener('input', () => { f.vencimento = el('ct-venc').value; f.datas = null; estado(); parecida(); });
    el('ct-desc').addEventListener('input', () => { f.descricao = el('ct-desc').value; });
    el('ct-pessoa').addEventListener('input', () => { f.pessoa = el('ct-pessoa').value; f.cliente = null; acharPessoa(); });
    cx.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('#ct-valor, #ct-venc, #ct-desc')) { e.preventDefault(); gravar(false); } });
    el('ct-ok').onclick = () => gravar(false);
    el('ct-outra').onclick = () => gravar(true);
    estado(); ligada(); nomes(); parecida();
    el(f.valor ? (f.vencimento ? 'ct-desc' : 'ct-venc') : 'ct-valor').focus();
  }

  function estado() {   // o que está apertado, sem redesenhar os campos (não perde o que está sendo digitado)
    const hoje = RCM.hoje();
    const liga = { tipo: v => v === f.tipo, banco: v => v === f.banco, repete: v => !!v === f.repete, dia: v => f.vencimento === soma(hoje, Number(v)), parcela: v => Number(v) === f.parcelas };
    const vezes = [1, 2, 3, 4];
    if (!vezes.includes(f.parcelas)) vezes.push(f.parcelas);
    el('ct-parc').innerHTML = vezes.map(v => `<button type="button" data-f="parcela" data-v="${v}">${v}x</button>`).join('') + '<button type="button" data-f="outro">outro</button>';
    el('ct-form').querySelectorAll('[data-f][data-v]').forEach(b => { if (liga[b.dataset.f]) b.setAttribute('aria-pressed', liga[b.dataset.f](b.dataset.v)); });
    el('ct-pessoa-r').textContent = f.tipo === 'receber' ? 'De quem' : 'Para quem';
    previa();
  }

  function escolher(e) {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    const v = b.dataset.v, faz = b.dataset.f;
    if (faz === 'tipo') { f.tipo = v; nomes(); parecida(); }
    else if (faz === 'banco') { f.banco = v; erro(''); }
    else if (faz === 'dia') { f.vencimento = soma(RCM.hoje(), Number(v)); f.datas = null; el('ct-venc').value = f.vencimento; parecida(); }
    else if (faz === 'nome') { f.descricao = v; el('ct-desc').value = v; }
    else if (faz === 'repete') { f.repete = !!v; if (f.repete) f.parcelas = 1; }
    else if (faz === 'parcela') { f.parcelas = Number(v); f.datas = null; if (f.parcelas > 1) f.repete = false; }
    else if (faz === 'outro') {
      const q = Number(RCM.so(prompt('Em quantas parcelas? (até 60)', String(f.parcelas > 4 ? f.parcelas : 5)) || ''));
      if (q >= 1 && q <= 60) { f.parcelas = q; f.datas = null; if (q > 1) f.repete = false; }
    } else if (faz === 'pessoa') {
      f.pessoa = b.dataset.nome; f.cliente = v ? Number(v) : null; el('ct-pessoa').value = f.pessoa; el('ct-pessoa-res').innerHTML = '';
    } else if (faz === 'ligar') { f[b.dataset.t] = v; puxar(); ligada(); }
    else if (faz === 'soltar') { f.os = f.pedido = null; ligada(); el('ct-ligar').focus(); }
    estado();
  }

  // Escolheu a OS ou o pedido: preenche só o que ainda está vazio.
  function puxar() {
    const o = f.os ? Storage.getOrdemServico(f.os) : Storage.getPedido(f.pedido);
    if (!o) return;
    f.repete = false;
    if (!f.descricao.trim()) { f.descricao = descricaoDe(o); el('ct-desc').value = f.descricao; }
    if (f.tipo === 'receber') {
      if (!f.pessoa.trim()) { f.pessoa = (o.cliente || {}).nome || ''; el('ct-pessoa').value = f.pessoa; }
      if (!f.valor && n(o.valorTotal) > 0) { f.valor = n(o.valorTotal); el('ct-valor').value = 'R$ ' + br(f.valor); }
      if (!f.banco) f.banco = bancoDe(o);
    }
  }
  const descricaoDe = o => curto(minusc(o.numeroOS ? o.descricaoServico || 'Serviço' : ((o.itens || [])[0] || {}).descricao || 'Venda').replace(/^\s*-\s*/, ''), 120);
  const bancoDe = o => { const q = o.numeroOS ? 'bradesco_servicos' : 'bradesco_distribuidora'; return bancos.some(b => b.id === q) ? q : ''; };

  function ligada() {
    const o = f.os ? Storage.getOrdemServico(f.os) : f.pedido ? Storage.getPedido(f.pedido) : null;
    el('ct-ligar-caixa').innerHTML = o
      ? `<div class="ct-in ct-ligada"><span>${esc(nomeDaLigacao(o))}</span><button type="button" class="ct-lk" data-f="soltar">trocar</button></div>`
      : '<input id="ct-ligar" class="ct-in" autocomplete="off" placeholder="Digite o cliente, o serviço ou o número"><div class="ct-res" id="ct-ligar-res"></div>';
    if (!o) el('ct-ligar').addEventListener('input', acharLigacao);
  }
  const nomeDaLigacao = o => `${o.numeroOS ? 'OS' : 'Pedido'}: ${descricaoDe(o)}, ${(o.cliente || {}).nome || 'sem cliente'} (${o.numeroOS || o.numeroPedido || 'sem número'})`;

  function acharLigacao() {
    const simples = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = simples(el('ct-ligar').value.trim());
    if (q.length < 2) { el('ct-ligar-res').innerHTML = ''; return; }
    const bate = (o, num) => simples(`${num} ${(o.cliente || {}).nome} ${o.descricaoServico || ''} ${(o.itens || []).map(i => i.descricao).join(' ')}`).includes(q);
    const l = [...Storage.getOrdensServico().filter(o => !['orcamento', 'cancelado'].includes(o.status) && bate(o, o.numeroOS)).map(o => ['os', o, o.dataAbertura]),
               ...Storage.getPedidos().filter(p => bate(p, p.numeroPedido)).map(p => ['pedido', p, p.data])]
      .sort((a, b) => String(b[2] || '').localeCompare(String(a[2] || ''))).slice(0, 8);
    el('ct-ligar-res').innerHTML = l.map(([t, o, d]) => `<button type="button" data-f="ligar" data-t="${t}" data-v="${esc(o.id)}"><strong>${esc((o.cliente || {}).nome || 'sem cliente')}</strong>
      <small>${esc(nomeDaLigacao(o).split(', ' + (o.cliente || {}).nome)[0])} · ${RCM.dataBr(d)} · ${M(o.valorTotal)}</small></button>`).join('') || '<p>Nada com esse nome.</p>';
  }

  const acharPessoa = RCM.esperar(async () => {
    const cx = el('ct-pessoa-res'), t = el('ct-pessoa') && el('ct-pessoa').value.trim();
    if (!cx) return;
    if (!t || t.length < 2) { cx.innerHTML = ''; return; }
    try {
      const l = await RCM.q(RCM.sb().rpc('contas_pessoas', { p_texto: t }));
      if (!el('ct-pessoa') || el('ct-pessoa').value.trim() !== t || f.cliente) return;
      cx.innerHTML = l.map(p => `<button type="button" data-f="pessoa" data-v="${p.cliente || ''}" data-nome="${esc(p.nome)}"><strong>${esc(p.nome)}</strong> <small>${esc(p.tipo)}</small></button>`).join('');
    } catch (e) { cx.innerHTML = ''; }   // sem a lista, o nome digitado vale do mesmo jeito
  });

  async function nomes() {
    try {
      const t = f.tipo, l = await RCM.q(RCM.sb().rpc('contas_nomes', { p_tipo: t }));
      if (!el('ct-nomes') || f.tipo !== t) return;
      el('ct-nomes').innerHTML = l.length ? '<span>Já usados:</span>' + l.map(x => `<button type="button" data-f="nome" data-v="${esc(x.nome)}">${esc(x.nome)}</button>`).join('') : '';
    } catch (e) { /* só a ajuda some */ }
  }

  const parecida = RCM.esperar(async () => {
    const cx = el('ct-parecida');
    if (!cx || !f) return;
    if (!(f.valor > 0) || !f.vencimento) { cx.innerHTML = ''; return; }
    const pergunta = { tipo: f.tipo, valor: f.valor, vencimento: f.vencimento };
    try {
      const l = await RCM.q(RCM.sb().rpc('conta_parecida', { p: pergunta }));
      if (!el('ct-parecida') || f.valor !== pergunta.valor || f.vencimento !== pergunta.vencimento || f.tipo !== pergunta.tipo) return;
      cx.innerHTML = l.length ? `<div class="ct-aviso"><strong>Confira: pode ser a mesma conta.</strong>${l.map(x =>
        `<br>${x.onde === 'aqui' ? 'Já lançada aqui' : 'Já está no Syndata'}: ${esc(x.nome)}, ${M(x.valor)}, vence ${RCM.dataBr(x.vencimento)}${x.pedido ? ` (pedido ${esc(x.pedido)})` : ''}`).join('')}</div>` : '';
    } catch (e) { cx.innerHTML = ''; }
  }, 350);

  function previa() {
    const cx = el('ct-previa');
    if (f.repete) { cx.innerHTML = f.vencimento ? `<p class="ct-dica">Todo dia ${Number(f.vencimento.slice(8))}. As próximas aparecem sozinhas na lista.</p>` : '<p class="ct-dica">Repete no mesmo dia, todo mês.</p>'; return; }
    if (f.parcelas < 2) { cx.innerHTML = ''; return; }
    if (!(f.valor > 0) || !f.vencimento) { cx.innerHTML = '<p class="ct-dica">Com o valor total e o dia da primeira, as parcelas aparecem aqui.</p>'; return; }
    if (!f.datas) f.datas = Array.from({ length: f.parcelas }, (_, i) => soma(f.vencimento, 30 * i));
    cx.innerHTML = `<p class="ct-dica">${M(f.valor)} em ${f.parcelas} vezes. Mude o dia que precisar:</p><div class="ct-parcelas">${dividir(f.valor, f.parcelas).map((v, i) =>
      `<label><span>${i + 1}ª</span><strong>${M(v)}</strong><input type="date" class="ct-in" value="${f.datas[i]}" data-p="${i}"></label>`).join('')}</div>`;
    cx.querySelectorAll('[data-p]').forEach(x => x.addEventListener('change', () => { if (x.value) f.datas[Number(x.dataset.p)] = x.value; }));
  }

  function erro(texto, campo) {
    const e = el('ct-erro');
    if (e) e.textContent = texto || '';
    document.querySelectorAll('#modal-body .ct-ruim').forEach(x => x.classList.remove('ct-ruim'));
    if (texto && campo && el(campo)) { el(campo).classList.add('ct-ruim'); if (el(campo).focus) el(campo).focus(); }
  }

  async function gravar(outra) {
    if (!(f.valor > 0)) return erro('Falta o valor.', 'ct-valor');
    if (!f.vencimento) return erro('Falta o dia.', 'ct-venc');
    if (!f.descricao.trim()) return erro('Falta dizer do que é.', 'ct-desc');
    if (!f.banco) return erro('Escolha o banco.', 'ct-f-bancos');
    erro('');
    const bts = [el('ct-ok'), el('ct-outra')];
    bts.forEach(b => (b.disabled = true));
    try {
      const { depois, datas, ...p } = f;
      const r = await RCM.q(RCM.sb().rpc('conta_lancar', { p: { ...p, ...(f.parcelas > 1 && datas ? { datas } : {}) } }));
      localStorage.setItem('rcm-contas-banco', f.banco);
      RCM.toast(f.repete ? 'Conta lançada. Ela se repete todo mês.' : r.ids.length > 1 ? `${r.ids.length} parcelas lançadas.` : 'Conta lançada.', 'success');
      const t = f.tipo, b = f.banco;
      if (el('page-contas').classList.contains('active')) { tipo = t; if (banco && banco !== b) banco = ''; faixa = ''; atualizar(); }
      if (outra) return lancar({ tipo: t, banco: b, vencimento: f.vencimento });
      if (depois) depois(); else fecharModal();
    } catch (e) { erro(e.message); bts.forEach(b => (b.disabled = false)); }
  }

  // ── Recebi / Paguei ────────────────────────────────────────────────────────
  // c: linha da visão contas_tela, ou o id dela. depois: função chamada quando gravou
  function baixar(c, depois) {
    if (typeof c === 'number') c = achar(c);
    if (!c) return;
    let bc = c.banco;
    const falta = n(c.saldo);
    abrirModal(verbo(c.tipo), `
      <div class="ct-form" id="ct-form">
        <p class="ct-resumo"><strong>${esc(quem(c))}</strong><br><small>${esc(doQue(c))}</small></p>
        <div class="ct-dois">
          <div class="ct-campo"><label for="ct-bvalor">Quanto ${c.tipo === 'receber' ? 'entrou' : 'saiu'}</label><input id="ct-bvalor" class="ct-in ct-in-valor" inputmode="decimal" autocomplete="off" value="R$ ${br(falta)}"><p class="ct-dica" id="ct-bfalta"></p></div>
          <div class="ct-campo"><label for="ct-bdia">Dia</label><input id="ct-bdia" class="ct-in" type="date" value="${RCM.hoje()}" max="${RCM.hoje()}"></div>
        </div>
        <div class="ct-campo"><span class="ct-rotulo">Banco</span><div class="ct-tres" id="ct-bbancos">${bancos.map(b => `<button type="button" class="ct-op" data-b="${esc(b.id)}" aria-pressed="${b.id === bc}">${esc(b.nome)}</button>`).join('')}</div></div>
      </div>`, `<span class="ct-erro" id="ct-erro" role="alert"></span><button class="btn-secondary" id="ct-bnao">Voltar</button><button class="btn-primary" id="ct-bok">Confirmar</button>`);
    const dizer = () => {
      const v = RCM.num(el('ct-bvalor').value), r = Math.round((falta - n(v)) * 100) / 100;
      el('ct-bfalta').textContent = v > 0 && r > 0 ? `Ficam faltando ${M(r)}.` : r < 0 ? `Falta só ${M(falta)} nesta conta.` : '';
    };
    el('ct-bvalor').addEventListener('input', dizer);
    el('ct-bbancos').addEventListener('click', e => {
      const b = e.target.closest('[data-b]');
      if (!b) return;
      bc = b.dataset.b;
      el('ct-bbancos').querySelectorAll('[data-b]').forEach(x => x.setAttribute('aria-pressed', x.dataset.b === bc));
    });
    const ok = async () => {
      const v = RCM.num(el('ct-bvalor').value);
      if (!(v > 0)) return erro('Falta o valor.', 'ct-bvalor');
      if (!el('ct-bdia').value) return erro('Falta o dia.', 'ct-bdia');
      el('ct-bok').disabled = true;
      try {
        const r = await RCM.q(RCM.sb().rpc('conta_baixar', { p_conta: c.id, p_valor: v, p_data: el('ct-bdia').value, p_banco: bc }));
        RCM.toast(n(r.falta) > 0 ? `Anotado. Ficam faltando ${M(r.falta)}.` : c.tipo === 'receber' ? 'Recebida.' : 'Paga.', 'success');
        if (depois) depois(); else fecharModal();
        if (el('page-contas').classList.contains('active')) atualizar();
      } catch (e) { erro(e.message); el('ct-bok').disabled = false; }
    };
    el('ct-bok').onclick = ok;
    el('ct-bnao').onclick = () => depois ? depois() : fecharModal();
    el('ct-form').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); ok(); } });
    el('ct-bok').focus();
  }

  // ── A conta aberta: ver, mudar, desfazer, apagar ───────────────────────────
  function ver(id) {
    const c = aberta = achar(id);
    if (!c) return;
    const juntas = c.parcelas > 1;
    let bc = c.banco;
    abrirModal(c.tipo === 'receber' ? 'Conta a receber' : 'Conta a pagar', `
      <div class="ct-form" id="ct-form">
        <p class="ct-resumo"><strong>${esc(quem(c))}</strong><br><small>${esc([c.parcelas > 1 ? `parcela ${c.parcela} de ${c.parcelas}` : '', c.repete ? 'repete todo mês' : '', `lançada em ${RCM.dataHora(c.criado_em)}`].filter(Boolean).join(' · '))}</small></p>
        ${c.os || c.pedido ? `<p class="ct-resumo"><button class="ct-lk" id="ct-ir">${c.os ? 'Abrir a OS: ' + esc(curto(minusc(c.os_servico), 70)) + ` (${esc(c.os_numero)})` : 'Abrir o pedido ' + esc(c.pedido_numero)}</button></p>` : ''}
        <div class="ct-dois">
          <div class="ct-campo"><label for="ct-valor">Valor</label><input id="ct-valor" class="ct-in ct-in-valor" inputmode="decimal" autocomplete="off" value="R$ ${br(c.valor)}"></div>
          <div class="ct-campo"><label for="ct-venc">Vence em</label><input id="ct-venc" class="ct-in" type="date" value="${c.vencimento}"></div>
        </div>
        <div class="ct-campo"><label for="ct-desc">Do que é</label><input id="ct-desc" class="ct-in" maxlength="200" autocomplete="off" value="${esc(c.descricao)}"></div>
        <div class="ct-campo"><label for="ct-pessoa">${c.tipo === 'receber' ? 'De quem' : 'Para quem'}</label><input id="ct-pessoa" class="ct-in" autocomplete="off" value="${esc(c.pessoa || '')}"></div>
        <div class="ct-campo"><span class="ct-rotulo">Banco</span><div class="ct-tres" id="ct-f-bancos">${bancos.map(b => `<button type="button" class="ct-op" data-b="${esc(b.id)}" aria-pressed="${b.id === bc}">${esc(b.nome)}</button>`).join('')}</div></div>
        ${c.repete ? '<label class="ct-marca"><input type="checkbox" id="ct-prox"> Valer também para os próximos meses</label>' : ''}
        ${c.baixas.length ? `<h3 class="ct-h3">${c.tipo === 'receber' ? 'O que já entrou' : 'O que já saiu'}</h3><div class="ct-lst">${c.baixas.map(b =>
          `<div class="ct-baixa"><span>${RCM.dataBr(b.data)}</span><small>${esc((bancos.find(x => x.id === b.banco) || {}).nome || b.banco)}</small><strong>${M(b.valor)}</strong><button class="ct-lk" data-desfaz="${b.id}">desfazer</button></div>`).join('')}
          ${n(c.saldo) > 0 ? `<div class="ct-baixa ct-baixa-falta"><span>Falta</span><small></small><strong>${M(c.saldo)}</strong><span></span></div>` : ''}</div>` : ''}
      </div>`, `
      <span class="ct-erro" id="ct-erro" role="alert"></span>
      ${c.baixas.length ? '' : `<button class="btn-danger" id="ct-apagar">Apagar</button>${juntas ? `<button class="btn-danger" id="ct-apagar-todas">Apagar as ${c.parcelas} parcelas</button>` : ''}`}
      ${c.repete ? '<button class="btn-secondary" id="ct-parar">Parar de repetir</button>' : ''}
      <button class="btn-secondary" id="ct-salvar">Salvar</button>
      ${n(c.saldo) > 0 ? `<button class="btn-primary" id="ct-baixar">${verbo(c.tipo)}</button>` : ''}`);

    const feito = msg => { RCM.toast(msg, 'success'); fecharModal(); atualizar(); };
    const tentar = async (bt, fn) => { bt.disabled = true; erro(''); try { await fn(); } catch (e) { erro(e.message); bt.disabled = false; } };
    const b = (id, fn) => { if (el(id)) el(id).onclick = () => tentar(el(id), fn); };
    if (el('ct-ir')) el('ct-ir').onclick = () => c.os ? abrirOS(c.os) : verDetalhes(c.pedido);
    if (el('ct-baixar')) el('ct-baixar').onclick = () => baixar(c);
    el('ct-f-bancos').addEventListener('click', e => {
      const x = e.target.closest('[data-b]');
      if (!x) return;
      bc = x.dataset.b;
      el('ct-f-bancos').querySelectorAll('[data-b]').forEach(y => y.setAttribute('aria-pressed', y.dataset.b === bc));
    });
    b('ct-salvar', async () => {
      const v = RCM.num(el('ct-valor').value), dia = el('ct-venc').value, desc = el('ct-desc').value.trim();
      if (!(v > 0)) throw new Error('Falta o valor.');
      if (!dia) throw new Error('Falta o dia.');
      if (!desc) throw new Error('Falta dizer do que é.');
      const pessoa = el('ct-pessoa').value.trim() || null;
      await RCM.q(RCM.sb().from('contas').update({ valor: v, vencimento: dia, descricao: desc, pessoa, banco: bc, ...(pessoa === c.pessoa ? {} : { cliente: null }) }).eq('id', c.id));
      if (el('ct-prox') && el('ct-prox').checked) await RCM.q(RCM.sb().rpc('conta_valer_para_proximas', { p_conta: c.id }));
      feito('Conta alterada.');
    });
    b('ct-apagar', async () => {
      if (!confirmar(`Apagar esta conta de ${M(c.valor)}?`)) { el('ct-apagar').disabled = false; return; }
      await RCM.q(RCM.sb().from('contas').delete().eq('id', c.id));
      feito('Conta apagada.');
    });
    b('ct-apagar-todas', async () => {
      if (!confirmar(`Apagar as ${c.parcelas} parcelas deste lançamento?`)) { el('ct-apagar-todas').disabled = false; return; }
      await RCM.q(RCM.sb().from('contas').delete().eq('lancamento', c.lancamento));
      feito('Parcelas apagadas.');
    });
    b('ct-parar', async () => {
      if (!confirmar('Parar de repetir? Esta e as antigas ficam; as próximas saem da lista.')) { el('ct-parar').disabled = false; return; }
      await RCM.q(RCM.sb().rpc('conta_parar_de_repetir', { p_conta: c.id }));
      feito('Não repete mais.');
    });
    el('ct-form').querySelectorAll('[data-desfaz]').forEach(x => x.onclick = () => tentar(x, async () => {
      if (!confirmar('Desfazer? O valor volta a ficar em aberto.')) { x.disabled = false; return; }
      await RCM.q(RCM.sb().rpc('conta_desfazer', { p_baixa: Number(x.dataset.desfaz) }));
      RCM.toast('Desfeito.', 'success');
      await carregar(); desenhar(); ver(c.id);
    }));
  }

  // ── O dinheiro dentro da OS e do pedido ────────────────────────────────────
  // Na janela: ${RCM_CONTAS.bloco()} no corpo e RCM_CONTAS.encher(o, voltar) depois de abrir.
  const bloco = () => '<div id="ct-dinheiro"></div>';

  async function encher(o, voltar) {
    const cx = el('ct-dinheiro');
    if (!cx || !o) return;
    const ehOS = !!o.numeroOS || !!o.dataAbertura;
    let r;
    try { r = await RCM.q(RCM.sb().rpc('conta_ligada', ehOS ? { p_os: o.id } : { p_pedido: o.id })); }
    catch (e) { cx.innerHTML = ''; return; }
    if (el('ct-dinheiro') !== cx || !r) return;       // já fechou ou abriu outra
    const rec = r.contas.filter(c => c.tipo === 'receber'), pag = r.contas.filter(c => c.tipo === 'pagar'), hoje = RCM.hoje();
    const l = (a, b, v, c) => `<div class="ct-baixa"><span>${a}</span><small>${b}</small><strong>${v}</strong>${c}</div>`;
    const daqui = c => l(esc(c.parcelas > 1 ? `Parcela ${c.parcela} de ${c.parcelas}` : minusc(c.descricao)), n(c.saldo) > 0 ? quando(c.vencimento, hoje) : `${c.tipo === 'receber' ? 'recebida' : 'paga'} em ${diaCurto(c.ultima_baixa, hoje)}`,
      M(n(c.saldo) > 0 ? c.saldo : c.valor), n(c.saldo) > 0 ? `<button class="ct-lk" data-baixar="${c.id}">${verbo(c.tipo)}</button>` : `<span class="ct-tag ct-tag-g">${c.tipo === 'receber' ? 'recebida' : 'paga'}</span>`);
    const falta = l => l.reduce((s, c) => s + n(c.saldo), 0), entrou = rec.reduce((s, c) => s + n(c.pago), 0);
    const semVer = !RCM_ACESSO.contas && o.contas && n(o.contas.recebido) > 0;
    const p = [];
    if (rec.length) p.push(`<div class="ct-lst">${rec.map(daqui).join('')}<div class="ct-pe"><span>Entrou ${M(entrou)}</span><strong>${falta(rec) > 0 ? 'falta ' + M(falta(rec)) : 'tudo recebido'}</strong></div></div>`);
    if (pag.length) p.push(`<h4 class="ct-h4">Gastos</h4><div class="ct-lst">${pag.map(daqui).join('')}</div>`);
    if (semVer) p.push(`<p class="ct-dica">Já entrou ${M(o.contas.recebido)}.</p>`);
    if (r.syndata.length) {
      const fs = falta(r.syndata);
      p.push(`<div class="ct-lst ct-synd">${r.syndata.map((s, i) => l(r.syndata.length > 1 ? `Parcela ${i + 1} de ${r.syndata.length}` : esc(minusc(s.forma || 'Título')), n(s.saldo) > 0 ? quando(s.vencimento, hoje) : 'pago', M(s.valor), '<span></span>')).join('')}
        <div class="ct-pe"><span>${r.provavel ? 'Parece ser' : 'Já está no Syndata,'} ${r.provavel ? 'o' : ''} pedido ${esc(r.pedido_syndata)}${r.provavel ? ' do Syndata: mesmo cliente e mesmo valor' : ''}. Só para ver.</span><strong>${fs > 0 ? 'falta ' + M(fs) : 'tudo recebido'}</strong></div></div>`);
    }
    const jaTem = rec.length || r.syndata.length;
    if (!p.length && !RCM_ACESSO.contas) { cx.innerHTML = ''; return; }
    cx.innerHTML = `<div class="ct-topo"><h3>Dinheiro</h3>${RCM_ACESSO.contas ? `<button class="ct-bt" data-lancar="receber">${jaTem ? 'Lançar outra' : 'Lançar no financeiro'}</button><button class="ct-lk" data-lancar="pagar">lançar um gasto</button>` : ''}</div>
      ${p.join('') || '<p class="ct-dica">Nada lançado ainda.</p>'}`;
    cx.onclick = e => {
      const a = e.target.closest('[data-lancar]'), b = e.target.closest('[data-baixar]');
      if (a) {
        const receber = a.dataset.lancar === 'receber', resta = Math.round((n(o.valorTotal) - rec.reduce((s, c) => s + n(c.valor), 0)) * 100) / 100;
        if (receber && r.syndata.length && !confirmar(`Esta venda já está no Syndata (pedido ${r.pedido_syndata}). Lançar aqui também?`)) return;
        lancar({ tipo: a.dataset.lancar, [ehOS ? 'os' : 'pedido']: o.id, banco: bancoDe(o) || (ehOS ? 'bradesco_servicos' : 'bradesco_distribuidora'), depois: voltar,
          ...(receber ? { valor: resta > 0 ? resta : null, descricao: descricaoDe(o), pessoa: (o.cliente || {}).nome || '' } : {}) });
      }
      if (b) garantirBancos().then(() => baixar(r.contas.find(c => c.id === Number(b.dataset.baixar)), voltar));
    };
  }
  async function garantirBancos() { if (!bancos.length) bancos = await RCM.q(RCM.sb().from('contas_bancos').select('id, nome').is('ativo', true).order('ordem')); }

  window.RCM_PAGINAS['contas'] = pagina;
  window.RCM_CONTAS = { lancar, baixar: (c, voltar) => garantirBancos().then(() => baixar(c, voltar)), ver, bloco, encher, CALC };
})();
