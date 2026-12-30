// assistencia.js — Assistência Técnica: quadro por etapa, OS numa tela só, garantias, notas de serviço e comissão
// (25/12/2026, Bloco 2 do PLANO - Contas e Assistência).
// A etapa da OS é o mesmo campo de sempre (status): orcamento (na tela, "Em aberto") → em_andamento → concluido, e "cancelado" = o cliente não aprovou.
// A comissão do técnico entra sozinha no dia em que a OS vai para "Em andamento" (Rodrigo, 28/12/2026).
// Quem muda a etapa é o banco (rpc os_etapa, supabase/assistencia_2512.sql): nota emitida, conta lançada e dinheiro recebido seguram.
// A lista completa continua no app.js. O dinheiro é do contas.js; emitir a nota é do os.js; aqui a nota só aparece e ganha a OS dela.
(function () {
  const el = id => document.getElementById(id);
  const esc = t => RCM.esc(t);
  const M = v => RCM.moeda(v);
  const n = v => Number(v) || 0;
  const sb = () => RCM.sb();
  const VER_NOTA = 'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=';
  const PARADA = 15;                   // dias na mesma etapa para ficar vermelho

  let aba = 'quadro';
  let garantias = [], notas = [], lidoEm = 0, lendo = null, naoLeu = false;
  let atual = null, veioDe = 'assistencia-tecnica', desenhada = '';   // a OS aberta
  let vista = { resolvidas: false, busca: '', mes: '', semOS: false, comissao: '' };
  let g = null;                        // garantia no formulário
  let mexida = null;                   // cartão que acabou de mudar de coluna
  let arrasto = null;                  // cartão que está na mão, entre uma coluna e outra

  // ── Contas (sem tela; testadas em testar_tela_assistencia.py) ──────────────
  const entre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
  const dia = t => String(t || '').slice(0, 10);
  const etapa = o => o.status || 'em_andamento';
  const falta = o => faltaReceberOS(o);
  const plural = (q, um, varios) => `${q} ${q === 1 ? um : varios}`;
  const tempo = d => d <= 0 ? 'hoje' : plural(d, 'dia', 'dias');
  const curto = (t, q) => t.length > q ? t.slice(0, q - 1).trimEnd() + '…' : t;
  const frase = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); if (t && t === t.toUpperCase()) t = t.toLowerCase().replace(/r\$/g, 'R$').replace(/(?<!\p{L})(rcm|weg|pix|led|cnpj)(?!\p{L})/gu, x => x.toUpperCase()); return t.charAt(0).toUpperCase() + t.slice(1); };
  const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // "CENTRO AUTOMOTIVO MODELO LTDA" → "Centro Automotivo Modelo"
  function nome(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim().replace(/[\s,-]+(LTDA|EIRELI|EPP|ME|S\/?A)\.?$/i, '').replace(/[\s,-]+(LTDA|EIRELI)\.?$/i, '');
    if (t !== t.toUpperCase()) return t || 'Sem cliente';
    return t.toLowerCase().replace(/(^|[\s(/.-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/ (Da|De|Do|Das|Dos|E) /g, x => x.toLowerCase()) || 'Sem cliente';
  }
  const cidade = t => nome(t).replace(/([\s/-])(\p{L}{2})$/u, (_, a, b) => a + b.toUpperCase());   // "Catalao - GO"
  const cliente = o => nome((o.cliente || {}).nome);
  const servico = o => frase(o.descricaoServico || (o.itens || []).map(i => String(i.descricao || '').replace(/^-\s*/, '')).filter(Boolean).join(', ') || 'Sem descrição');

  // Desde quando a OS está na etapa em que está.
  const desde = o => dia({ orcamento: o.dataAbertura, em_andamento: o.aprovadaEm || o.dataAbertura, concluido: o.dataConclusao || o.dataAbertura, cancelado: o.canceladaEm || o.dataAbertura }[etapa(o)]);

  // As quatro colunas. A OS sem cobrança que está numa garantia aberta aparece só na coluna Garantia.
  function colunas(ordens, gars, hoje) {
    const abertas = gars.filter(x => x.situacao === 'aberta');
    const so = new Set(abertas.map(x => x.os).filter(Boolean));
    const c = { orcamento: [], servico: [], garantia: [...abertas].sort((a, b) => String(b.aberta_em).localeCompare(String(a.aberta_em))), pronta: [] };
    for (const o of ordens) {
      if (so.has(o.id) && !n(o.valorTotal)) continue;
      if (etapa(o) === 'orcamento') c.orcamento.push(o);
      else if (etapa(o) === 'em_andamento') c.servico.push(o);
      else if (etapa(o) === 'concluido' && o.recebimento !== 'recebido') c.pronta.push(o);
    }
    // Ordem dele (28/12/2026): em cima quem deve pagar, do mais antigo para o mais novo; embaixo os outros, do mais novo para o mais antigo.
    const deve = o => o.recebimento === 'deve_cobrar', dias = o => entre(desde(o) || hoje, hoje);
    const ordem = (a, b) => deve(b) - deve(a) || (deve(a) ? dias(b) - dias(a) : dias(a) - dias(b));
    c.orcamento.sort(ordem); c.servico.sort(ordem); c.pronta.sort(ordem);
    return c;
  }

  // "90 dias", "3 meses", "1 ano" contados do dia em que ficou pronta. Sem prazo escrito: null.
  function validade(texto, inicio) {
    const m = String(texto || '').match(/(\d+)\s*(dia|m[eê]s|ano)/i);
    if (!m || !inicio) return null;
    const d = new Date(inicio + 'T12:00:00'), q = Number(m[1]);
    if (/^dia/i.test(m[2])) d.setDate(d.getDate() + q); else d.setMonth(d.getMonth() + (/^ano/i.test(m[2]) ? 12 * q : q));
    return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  }

  const notaDe = id => notas.find(x => x.os === id && x.situacao === 'normal');
  // nota tirada antes da primeira OS que existe aqui não tem OS para escolher: não entra na conta do que falta
  const deAntes = x => { const d = Storage.getOrdensServico().map(o => o.dataAbertura || '').filter(Boolean).sort()[0]; return !!d && String(x.emitida_em) < d; };
  const semDona = x => x.situacao === 'normal' && !x.os && x.ligada !== 'nenhuma' && !deAntes(x);
  const doc = o => RCM.so((o.cliente || {}).cnpj);

  // OS que combinam com o que se procura: sem busca, as do mesmo cliente (e valor) primeiro.
  function acharOS(busca, dica = {}) {
    const b = semAcento(busca).split(/\s+/).filter(Boolean);
    const ponto = o => (dica.doc && doc(o) === dica.doc ? 4 : 0) + (dica.valor && n(o.valorTotal) === n(dica.valor) ? 2 : 0);
    return Storage.getOrdensServico()
      .filter(o => etapa(o) !== 'cancelado' && (b.length ? b.every(p => semAcento([o.numeroOS, (o.cliente || {}).nome, o.descricaoServico].join(' ')).includes(p)) : ponto(o) > 0))
      .sort((x, y) => ponto(y) - ponto(x) || (dia(x.dataAbertura) < dia(y.dataAbertura) ? 1 : -1)).slice(0, 8);
  }
  const CALC = { nome, colunas, validade, desde, acharOS };

  // ── Ler e avisar ───────────────────────────────────────────────────────────
  function carregar() {
    if (lendo) return lendo;
    const ler = (tabela, consulta) => RCM_ACESSO.ve(tabela) ? RCM.todos(consulta) : Promise.resolve([]);
    lendo = Promise.all([
      ler('garantias', () => sb().from('garantias').select('id, os, cliente, o_que, quem_paga, onde, passo, passo_dia, situacao, aberta_em, resolvida_em').order('aberta_em', { ascending: false }).order('id')),
      ler('nfse_notas', () => sb().from('nfse_notas').select('chave, numero, serie, emitida_em, tomador_doc, tomador, valor, descricao, situacao, os, ligada, lida_em').order('emitida_em', { ascending: false }).order('chave')),
    ]).then(([a, b]) => { garantias = a; notas = b; naoLeu = false; }, () => { naoLeu = true; })
      .finally(() => { lidoEm = Date.now(); lendo = null; });
    return lendo;
  }

  async function tentar(f) {
    try { return await f(); }
    catch (e) { RCM.toast(e.message, 'error'); return null; }
  }

  // Baixa dada na conta muda a OS no banco: lê de novo na hora, sem esperar o aviso dele.
  async function reler(id) {
    const r = await tentar(() => RCM.q(sb().from('ordens_servico').select('dados').eq('id', id).maybeSingle()));
    if (r) Storage._aplicar('ordensServico', id, r.dados);
  }

  // Aviso com "Desfazer": passar de etapa é um clique só, sem pergunta antes.
  let relogio = null;
  function avisar(texto, desfazer) {
    let b = el('as-aviso');
    if (!b) { b = document.createElement('div'); b.id = 'as-aviso'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    b.innerHTML = `<span>${esc(texto)}</span>${desfazer ? '<button type="button">Desfazer</button>' : ''}`;
    b.classList.add('as-visivel');
    clearTimeout(relogio);
    relogio = setTimeout(() => b.classList.remove('as-visivel'), 9000);
    if (desfazer) b.querySelector('button').onclick = () => { b.classList.remove('as-visivel'); desfazer(); };
  }

  function redesenhar() {
    if (paginaAtual === 'os') desenharOS(); else if (paginaAtual === 'assistencia-tecnica') renderizarAssistenciaTecnica();
  }

  // ── Passar de etapa ────────────────────────────────────────────────────────
  const DITO = { servico: 'em andamento', pronta: 'pronta', recebida: 'recebida', orcamento: 'voltou para em aberto', cancelada: 'não aprovou', deve_cobrar: 'deve cobrar', nao_cobrar: 'sem o "deve cobrar"', a_receber: 'recebimento desfeito' };

  // O caminho de volta de cada passo: [etapa, dados].
  function volta(antes, para) {
    const de = etapa(antes), dentro = ['servico', { data: antes.aprovadaEm || dia(antes.dataAbertura) }];
    if (para === 'recebida') return antes.recebimento === 'deve_cobrar' ? [['a_receber'], ['deve_cobrar']] : [['a_receber']];
    if (para === 'a_receber') return [['recebida', { data: antes.dataRecebimento || '' }]];
    if (para === 'deve_cobrar') return [['nao_cobrar']];
    if (para === 'nao_cobrar') return [['deve_cobrar']];
    if (de === 'orcamento') return [['orcamento']];
    if (de === 'cancelado') return [['cancelada', { motivo: antes.motivo || '-', data: antes.canceladaEm || '' }]];
    const l = de === 'em_andamento' || para === 'orcamento' ? [dentro] : [];
    if (de === 'concluido') l.push(['pronta', { data: antes.dataConclusao || '' }]);
    if (['orcamento', 'cancelada'].includes(para) && antes.recebimento === 'deve_cobrar') l.push(['deve_cobrar']);   // o banco tira o "deve cobrar" ao sair do andamento
    return l;
  }

  async function mudar(id, para, p = {}) {
    const antes = JSON.parse(JSON.stringify(Storage.getOrdemServico(id) || null));
    if (!antes) return null;
    const dados = await RCM.q(sb().rpc('os_etapa', { p_os: id, p_para: para, p }));
    Storage._aplicar('ordensServico', id, dados);
    return antes;
  }

  async function passar(id, para, p) {
    if (para === 'recebida' && !p) return recebi(id);
    if (para === 'cancelada' && !p) return naoAprovou(id);
    const antes = await tentar(async () => {
      const a = await mudar(id, para === 'orcamento' && etapa(Storage.getOrdemServico(id) || {}) === 'concluido' ? 'servico' : para, p || {});
      if (a && para === 'orcamento' && etapa(a) === 'concluido') {   // de pronta para em aberto são dois passos no banco; se o segundo não pode, volta o primeiro
        try { await mudar(id, para); } catch (e) { await mudar(id, 'pronta', { data: a.dataConclusao || '' }); throw e; }
      }
      return a;
    });
    if (!antes) return false;
    mexida = id;
    redesenhar();
    avisar(`${cliente(antes)}: ${DITO[para]}.`, async () => {
      if (await tentar(async () => { for (const [e, d] of volta(antes, para)) await mudar(id, e, d || {}); return true; })) { mexida = id; redesenhar(); avisar(`${cliente(antes)}: desfeito.`); }
    });
    return true;
  }

  // Conta lançada em aberto: recebe por ela (a OS vira recebida sozinha). Sem conta: só confirma o dia.
  async function recebi(id) {
    const o = Storage.getOrdemServico(id);
    if (!o) return;
    const r = await tentar(() => RCM.q(sb().rpc('conta_ligada', { p_os: id })));
    if (!r) return;
    const conta = r.contas.find(c => c.tipo === 'receber' && n(c.saldo) > 0);
    if (conta && RCM_ACESSO.contas) return RCM_CONTAS.baixar(conta, async () => { fecharModal(); await reler(id); redesenhar(); });
    if (conta) return RCM.toast('Esta OS tem conta lançada. Quem recebe é quem vê a aba Contas.', 'warning');
    const noSynd = r.syndata.reduce((s, t) => s + n(t.saldo), 0);
    abrirModal(`Recebi: ${cliente(o)}`, `<div class="ct-form">
        <p class="ct-resumo"><strong>${n(o.valorTotal) > 0 ? M(falta(o)) : 'Sem cobrança'}</strong><br><small>${esc(curto(servico(o), 120))}</small></p>
        ${noSynd > 0 ? `<p class="ct-aviso">No Syndata ainda falta ${M(noSynd)} (pedido ${esc(r.pedido_syndata)}). Aqui você só marca a OS como recebida.</p>` : ''}
        <div class="ct-campo"><label for="as-dia">Quando</label><input id="as-dia" type="date" class="ct-in" value="${RCM.hoje()}" max="${RCM.hoje()}"></div></div>`,
      `<button class="btn-secondary" onclick="fecharModal()">Fechar</button><button class="btn-primary" id="as-ok">${n(o.valorTotal) > 0 ? 'Recebi tudo' : 'Encerrar'}</button>`);
    el('as-ok').onclick = async () => { el('as-ok').disabled = true; if (await passar(id, 'recebida', { data: el('as-dia').value })) fecharModal(); else el('as-ok').disabled = false; };
  }

  function naoAprovou(id) {
    const o = Storage.getOrdemServico(id);
    if (!o) return;
    abrirModal(`${cliente(o)} não aprovou`, `<div class="ct-form"><div class="ct-campo"><label for="as-motivo">Por quê?</label>
        <input id="as-motivo" class="ct-in" maxlength="300" autocomplete="off"><div class="ct-chips">${['achou caro', 'fez com outro', 'desistiu do serviço', 'não respondeu'].map(m => `<button type="button">${m}</button>`).join('')}</div></div></div>`,
      '<button class="btn-secondary" onclick="fecharModal()">Fechar</button><button class="btn-primary" id="as-ok">Guardar</button>');
    const c = el('as-motivo');
    c.parentNode.querySelectorAll('.ct-chips button').forEach(b => b.onclick = () => { c.value = b.textContent; el('as-ok').focus(); });
    el('as-ok').onclick = async () => {
      if (!c.value.trim()) { c.classList.add('ct-ruim'); return c.focus(); }
      el('as-ok').disabled = true;
      if (await passar(id, 'cancelada', { motivo: c.value.trim() })) fecharModal(); else el('as-ok').disabled = false;
    };
    c.focus();
  }

  // ── A página: abas e quadro ────────────────────────────────────────────────
  const ABAS = [['quadro', 'Quadro'], ['lista', 'Lista completa'], ['garantias', 'Garantias', 'garantias'], ['notas', 'Notas de serviço', 'nfse_notas'], ['comissao', 'Comissão', 'comissoes_vendas']];   // comissão: quem vê a aba Comissões

  function desenhar() {   // chamada no fim de renderizarAssistenciaTecnica (app.js)
    if (!el('as-abas')) return;
    const minhas = ABAS.filter(a => !a[2] || RCM_ACESSO.ve(a[2]));
    const conta = { garantias: garantias.filter(x => x.situacao === 'aberta').length, notas: notas.filter(semDona).length };
    el('as-abas').innerHTML = minhas.map(([id, t]) => `<button class="ct-pilula" aria-pressed="${aba === id}" onclick="RCM_ASSIST.aba('${id}')">${t}${conta[id] ? ` <span class="as-n">${conta[id]}</span>` : ''}</button>`).join('');
    for (const [id] of ABAS) el('as-' + id).hidden = id !== aba;
    ({ quadro, lista: () => {}, garantias: telaGarantias, notas: telaNotas, comissao: telaComissao })[aba]();
    if (Date.now() - lidoEm > 60000 && !lendo) carregar().then(() => { if (paginaAtual === 'assistencia-tecnica') desenhar(); });
  }

  function trocarAba(id) { aba = id; desenhar(); }

  const tag = (t, c = '') => `<span class="ct-tag ${c}">${t}</span>`;

  function etiquetas(o) {
    const t = [], e = etapa(o);
    if (o.recebimento === 'deve_cobrar') t.push(tag('Deve cobrar', 'as-r'));
    if (e !== 'concluido' && o.falta) t.push(tag(esc('Falta ' + curto(o.falta, 60)), 'as-a'));
    if (e === 'em_andamento' && !(o.tecnicos || []).length) t.push(tag('Falta o técnico', 'as-a'));
    if (e !== 'orcamento' && o.onde) t.push(tag(esc('Está ' + curto(o.onde, 40))));
    if (e !== 'concluido' && o.recebimento === 'recebido') t.push(tag('Já recebida', 'ct-tag-g'));
    if (n((o.contas || {}).recebido) > 0 && falta(o) > 0) t.push(tag('Falta ' + M(falta(o)), 'as-a'));
    if (e === 'concluido' && n(o.valorTotal) > 0 && lidoEm && !naoLeu && RCM_ACESSO.ve('nfse_notas')) {
      const x = notaDe(o.id) || (o.nfse && o.nfse.numero ? o.nfse : null);
      t.push(x ? tag('Nota de serviço ' + esc(x.numero)) : tag('Sem nota de serviço', 'as-a'));
    }
    const s = RCM_PED.selo(o).replace(/^<br>/, '');
    return t.join('') + s;
  }

  function cartao(o, hoje) {
    const e = etapa(o), d = entre(desde(o) || hoje, hoje);
    const bt = (para, t, c = 'ct-bt') => `<button class="${c}" onclick="RCM_ASSIST.passar('${esc(o.id)}', '${para}')">${t}</button>`;
    const acao = e === 'orcamento' ? bt('servico', 'Pôr em andamento') : e === 'em_andamento' ? bt('pronta', 'Terminou') : bt('recebida', n(o.valorTotal) > 0 ? 'Recebi' : 'Encerrar');
    return `<article class="as-cartao${mexida === o.id ? ' as-mexida' : ''}" data-os="${esc(o.id)}">
      <header><button class="as-quem" onclick="RCM_ASSIST.abrir('${esc(o.id)}')">${esc(curto(cliente(o), 46))}</button><small class="${d >= PARADA ? 'ct-r' : ''}">${tempo(d)}</small></header>
      <p>${esc(curto(servico(o), 90))}</p>
      ${(o.tecnicos || []).length ? `<small>${esc(o.tecnicos.join(' e '))}</small>` : ''}
      <div class="as-tags">${etiquetas(o)}</div>
      <footer><strong>${n(o.valorTotal) > 0 ? M(o.valorTotal) : 'sem cobrança'}</strong>${acao}</footer>
      ${e === 'orcamento' ? bt('cancelada', 'não aprovou', 'ct-lk as-nao') : ''}
    </article>`;
  }

  function cartaoGarantia(x, hoje) {
    const d = entre(x.aberta_em, hoje);
    return `<article class="as-cartao" data-gar="${x.id}">
      <header><button class="as-quem" onclick="RCM_ASSIST.garantia(${x.id})">${esc(curto(nome(x.cliente), 46))}</button><small class="${d >= PARADA ? 'ct-r' : ''}">${tempo(d)}</small></header>
      <p>${esc(curto(frase(x.o_que), 90))}</p><small>${esc(x.quem_paga)} paga</small>
      <div class="as-tags">${x.passo ? tag(esc('Falta ' + curto(x.passo, 60)) + (x.passo_dia ? `, ${RCM.dataBr(x.passo_dia).slice(0, 5)}` : ''), x.passo_dia && x.passo_dia < hoje ? 'as-r' : 'as-a') : ''}${x.onde ? tag(esc('Está ' + curto(x.onde, 40))) : ''}</div>
      <footer><strong></strong><button class="ct-bt" onclick="RCM_ASSIST.resolver(${x.id}, true)">Resolvida</button></footer>
    </article>`;
  }

  function quadro() {
    if (arrasto) { arrasto.refazer = true; return; }   // com um cartão na mão, a tela espera soltar
    const hoje = RCM.hoje(), c = colunas(Storage.getOrdensServico(), garantias, hoje), soma = l => l.reduce((s, o) => s + n(o.valorTotal), 0);
    const col = (id, sub, lista, valor, html) => `<section class="as-col${lista.length ? '' : ' as-col-vazia'}" data-col="${id}"><div class="as-topo"><h2>${COLUNA[id]}</h2><span>${lista.length}</span></div><small>${sub}</small>
      <strong class="as-soma">${valor ? M(valor) : '&nbsp;'}</strong>${lista.map(html).join('')}</section>`;
    el('as-quadro').innerHTML = col('orcamento', 'ainda não começou', c.orcamento, soma(c.orcamento), o => cartao(o, hoje))
      + col('servico', 'fazendo', c.servico, soma(c.servico), o => cartao(o, hoje))
      + (RCM_ACESSO.ve('garantias') ? col('garantia', 'peça ou serviço na garantia', c.garantia, 0, x => cartaoGarantia(x, hoje)) : '')
      + col('pronta', 'falta receber', c.pronta, c.pronta.reduce((s, o) => s + falta(o), 0), o => cartao(o, hoje));
    mexida = null;
  }

  // ── Arrastar o cartão de uma coluna para a outra (Rodrigo, 28/12/2026: "tipo Notion ou Trello") ──
  // Soltar faz o mesmo que o botão da coluna: quem muda a etapa, a comissão e dá o "Desfazer" é o passar().
  // Só com o mouse. No celular as colunas ficam uma embaixo da outra e valem os botões.
  const COLUNA = { orcamento: 'Em aberto', servico: 'Em andamento', garantia: 'Garantia', pronta: 'Pronta' };
  const colunasNaTela = () => [...document.querySelectorAll('#as-quadro .as-col')];

  function pegar(e) {
    const c = e.target.closest && e.target.closest('#as-quadro .as-cartao');
    if (!c || arrasto || e.button || e.pointerType === 'touch' || e.target.closest('.ct-bt, .ct-lk')) return;
    if (!RCM_ACESSO.pode('mudar', c.dataset.gar ? 'garantias' : 'ordens_servico')) return;
    const r = c.getBoundingClientRect();
    arrasto = { cartao: c, os: c.dataset.os, gar: Number(c.dataset.gar) || null, de: c.closest('.as-col').dataset.col, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, largura: r.width, alvo: '' };
    for (const [q, f] of OUVE) document.addEventListener(q, f);
    window.addEventListener('blur', largar);
  }

  // A coluna debaixo do mouse. O que vale é a largura: as colunas têm alturas diferentes, e quem pega um cartão lá embaixo solta na mesma linha.
  function colunaEm(x, y) {
    const l = colunasNaTela().map(s => { const r = s.getBoundingClientRect(); return { id: s.dataset.col, longe: Math.max(r.left - x, x - r.right, 0), alto: Math.max(r.top - y, y - r.bottom, 0) }; })
      .sort((a, b) => a.longe - b.longe || a.alto - b.alto)[0];
    return l && l.longe < 24 ? l.id : '';
  }

  function levar(e) {
    const a = arrasto;
    if (!e.buttons) return largar();   // soltou fora da janela
    if (!a.copia) {
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) < 6) return;   // a mão tremeu no clique: não é arrastar
      a.copia = a.cartao.cloneNode(true);
      a.copia.classList.replace('as-mexida', 'as-copia') || a.copia.classList.add('as-copia');
      a.copia.setAttribute('aria-hidden', 'true');
      a.copia.style.width = a.largura + 'px';
      document.body.append(a.copia);
      document.body.classList.add('as-arrastando');
      a.cartao.classList.add('as-saindo');
    }
    a.copia.style.transform = `translate(${e.clientX - a.dx}px, ${e.clientY - a.dy}px) rotate(2deg)`;
    const c = colunaEm(e.clientX, e.clientY);
    a.alvo = c === a.de ? '' : c;
    a.copia.dataset.vai = a.alvo ? COLUNA[a.alvo] : '';
    colunasNaTela().forEach(s => s.classList.toggle('as-alvo', s.dataset.col === a.alvo));
  }

  // Tira o cartão da mão. Devolve o que estava nela.
  function largar() {
    const a = arrasto;
    if (!a) return null;
    arrasto = null;
    for (const [q, f] of OUVE) document.removeEventListener(q, f);
    window.removeEventListener('blur', largar);
    document.body.classList.remove('as-arrastando');
    if (a.copia) a.copia.remove();
    a.cartao.classList.remove('as-saindo');
    colunasNaTela().forEach(s => s.classList.remove('as-alvo'));
    if (a.refazer && paginaAtual === 'assistencia-tecnica' && aba === 'quadro') quadro();
    return a;
  }

  async function soltar() {
    const a = largar();
    if (!a || !a.copia) return;   // foi só um clique: abre a OS, como sempre
    const segura = ev => { ev.stopPropagation(); ev.preventDefault(); };   // o clique que o navegador dá ao soltar não abre a OS
    document.addEventListener('click', segura, true);
    setTimeout(() => document.removeEventListener('click', segura, true), 0);
    if (!a.alvo) return;
    if (a.gar) return a.alvo === 'pronta' ? garantiaPronta(a.gar) : RCM.toast('Da garantia o cartão sai resolvido: solte em "Pronta".', 'info');
    if (a.alvo === 'garantia') return RCM_ACESSO.pode('incluir', 'garantias') ? acionar(a.os) : RCM.toast('Seu acesso não abre garantia. Fale com o Rodrigo.', 'warning');
    const c = [...document.querySelectorAll('#as-quadro .as-cartao')].find(x => x.dataset.os === a.os), lugar = document.querySelector(`#as-quadro [data-col="${a.alvo}"] .as-soma`);
    if (c && lugar) { c.classList.add('as-indo'); lugar.after(c); }   // já aparece na coluna nova, sem esperar o banco
    if (!await passar(a.os, a.alvo)) redesenhar();
  }

  // Garantia solta em "Pronta": fica resolvida, e a OS dela, se ainda não estava pronta, fica também. "Desfazer" volta as duas.
  async function garantiaPronta(id) {
    const x = garantias.find(i => i.id === id), o = x && x.os && Storage.getOrdemServico(x.os), junto = o && ['orcamento', 'em_andamento'].includes(etapa(o));
    if (!x) return;
    const por = s => RCM.q(sb().from('garantias').update({ situacao: s }).eq('id', id));
    let antes = null;
    if (!await tentar(async () => { if (junto) antes = await mudar(x.os, 'pronta'); await por('resolvida'); await carregar(); return true; })) return redesenhar();
    mexida = x.os;
    redesenhar();
    avisar(`Garantia resolvida: ${nome(x.cliente)}.`, () => tentar(async () => {
      await por(x.situacao);
      if (antes) for (const [e, d] of volta(antes, 'pronta')) await mudar(x.os, e, d || {});
      await carregar(); redesenhar();
    }));
  }
  const desiste = e => { if (e.key === 'Escape') largar(); };
  const OUVE = [['pointermove', levar], ['pointerup', soltar], ['pointercancel', largar], ['keydown', desiste]];
  document.addEventListener('pointerdown', pegar);

  // ── A OS numa tela só ──────────────────────────────────────────────────────
  function abrir(id) {
    if (!Storage.getOrdemServico(id)) return RCM.toast('Não achei esta OS.', 'info');
    fecharModal();
    const mesma = paginaAtual === 'os' && atual === id;
    if (paginaAtual !== 'os') veioDe = ['os-editor', 'upload-os'].includes(paginaAtual) ? 'assistencia-tecnica' : paginaAtual;
    atual = id; desenhada = '';
    if (mesma) return desenharOS();
    navegarPara('os');
    window.scrollTo(0, 0);
  }

  function pagina() {
    const m = document.querySelector('[data-page="assistencia-tecnica"]');
    if (m) m.classList.add('active');
    desenharOS();
    if (Date.now() - lidoEm > 60000) carregar().then(() => { if (paginaAtual === 'os') { desenhada = ''; atualizar(); } });
  }

  // O banco avisou mudança. Quem está digitando não perde o que escreveu: a tela espera a pessoa sair do campo.
  function atualizar() {
    const p = el('page-os'), a = document.activeElement;
    if (atual && !Storage.getOrdemServico(atual)) return navegarPara('assistencia-tecnica');
    if (a && p.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) { a.addEventListener('blur', () => setTimeout(atualizar, 300), { once: true }); return; }
    if (retrato() !== desenhada) desenharOS();
  }
  const retrato = () => JSON.stringify([Storage.getOrdemServico(atual), notas.filter(x => x.os === atual), garantias.filter(x => x.os === atual)]);

  function passos(o) {
    const e = etapa(o), dm = t => t ? RCM.dataBr(dia(t)).slice(0, 5) : '';
    const l = [['Aberta', true, dm(o.dataAbertura)],
      ['Em andamento', ['em_andamento', 'concluido'].includes(e), dm(o.aprovadaEm || o.dataAbertura)],
      ['Pronta', e === 'concluido', dm(o.dataConclusao)],
      [n(o.valorTotal) > 0 ? 'Recebida' : 'Encerrada', o.recebimento === 'recebido', dm(o.dataRecebimento)]];
    return `<ol class="as-passos">${l.map(([t, sim, d]) => `<li class="${sim ? 'as-sim' : ''}"><strong>${t}</strong><small>${sim ? d || '&nbsp;' : 'falta'}</small></li>`).join('')}</ol>`;
  }

  function acoes(o, temNota) {
    const e = etapa(o), rec = o.recebimento, l = [];
    const b = (para, t, c) => l.push(`<button class="${c || 'btn-secondary'}" onclick="RCM_ASSIST.passar('${esc(o.id)}', '${para}')">${t}</button>`);
    if (e === 'orcamento') { b('servico', 'Pôr em andamento', 'btn-primary'); b('cancelada', 'Não aprovou'); }
    if (e === 'cancelado') b('servico', 'Aprovou depois', 'btn-primary');
    if (e === 'em_andamento') b('pronta', 'Terminou', 'btn-primary');
    if (['em_andamento', 'concluido'].includes(e) && rec !== 'recebido') b('recebida', n(o.valorTotal) > 0 ? 'Recebi' : 'Encerrar', e === 'concluido' ? 'btn-primary' : '');
    if (['em_andamento', 'concluido'].includes(e) && n(o.valorTotal) > 0) {
      if (rec === 'deve_cobrar') b('nao_cobrar', 'Tirar o "deve cobrar"'); else if (rec !== 'recebido' && rec !== 'parcial') b('deve_cobrar', 'Deve cobrar');
    }
    if (rec === 'recebido') b('a_receber', 'desfazer o recebimento', 'ct-lk');
    if (e === 'concluido') b('servico', 'voltar para em andamento', 'ct-lk');
    if (e === 'em_andamento' && !temNota && !['recebido', 'parcial'].includes(rec)) b('orcamento', 'voltar para em aberto', 'ct-lk');
    return l.join('');
  }

  const cx = (titulo, corpo, botao = '') => `<section class="as-bloco"><div class="ct-topo"><h3>${titulo}</h3>${botao}</div>${corpo}</section>`;
  const linha = (forte, fraco, botao = '') => `<div class="as-linha"><span><strong>${forte}</strong>${fraco ? `<small>${fraco}</small>` : ''}</span>${botao}</div>`;
  const caixa = t => `<div class="ct-lst">${t}</div>`;

  function blocoNota(o) {
    if (!RCM_ACESSO.ve('nfse_notas')) return '';
    const minhas = notas.filter(x => x.os === o.id), x0 = o.nfse || {};
    const l = minhas.map(x => linha(`Nota ${x.numero} ${x.situacao === 'normal' ? tag('emitida', 'ct-tag-g') : tag(x.situacao, 'as-r')}`, `${RCM.dataBr(x.emitida_em)}, ${M(x.valor)}`,
      `<span class="as-bts"><button class="ct-bt" onclick="RCM_ASSIST.pdfNota('${x.chave}')">Ver PDF</button><button class="ct-lk" onclick="RCM_ASSIST.donaDaNota('${x.chave}')">trocar</button></span>`));
    if (x0.numero && !minhas.some(x => x.chave === x0.chave)) l.push(linha(`Nota ${esc(x0.numero)} ${tag('emitida', 'ct-tag-g')}`, n(x0.valor) ? M(x0.valor) : '', /^\d{50}$/.test(x0.chave || '') ? `<a class="ct-bt" href="${VER_NOTA}${x0.chave}" target="_blank" rel="noopener">Ver no governo</a>` : ''));
    if (x0.situacao === 'emitindo') l.push(linha('O robô está emitindo', 'aparece aqui quando sair'));
    const temNota = minhas.some(x => x.situacao === 'normal') || x0.numero || x0.situacao === 'emitindo', pode = ['em_andamento', 'concluido'].includes(etapa(o));
    if (temNota) return cx('Nota de serviço', caixa(l.join('')));
    if (!pode && !l.length) return '';
    return cx('Nota de serviço', caixa(l.join('') + linha('Nenhuma nota ainda', '', pode ? `<span class="as-bts">${n(o.valorTotal) > 0 ? `<button class="ct-bt" onclick="RCM_OS.nota('${esc(o.id)}')">Emitir</button>` : ''}<button class="ct-lk" onclick="RCM_ASSIST.jaTemNota('${esc(o.id)}')">já foi emitida</button></span>` : '')));
  }

  function blocoGarantia(o, hoje) {
    const e = etapa(o), minhas = garantias.filter(x => x.os === o.id);
    if (e === 'orcamento' && !o.garantia) return '';
    const ate = validade(o.garantia, e === 'concluido' ? dia(o.dataConclusao) || dia(o.dataAbertura) : '');
    const prazo = !o.garantia ? 'sem prazo escrito na OS' : ate ? (ate >= hoje ? `vai até ${RCM.dataBr(ate)}` : `venceu em ${RCM.dataBr(ate)}`) : e === 'concluido' ? '' : 'conta do dia em que ficar pronta';
    const ver = RCM_ACESSO.ve('garantias');
    return cx('Garantia', caixa(linha(esc(o.garantia || 'Serviço da RCM'), prazo, ver && e !== 'orcamento' ? `<button class="ct-bt" onclick="RCM_ASSIST.acionar('${esc(o.id)}')">Acionar</button>` : '')
      + minhas.map(x => linha(`${esc(frase(x.o_que))} ${x.situacao === 'aberta' ? tag('aberta', 'as-a') : tag('resolvida', 'ct-tag-g')}`, esc([`${x.quem_paga} paga`, x.onde && 'está ' + x.onde, x.passo && 'falta ' + x.passo].filter(Boolean).join(', ')),
        `<button class="ct-lk" onclick="RCM_ASSIST.garantia(${x.id})">abrir</button>`)).join('')));
  }

  function lugares() {
    const l = ['na RCM', 'no cliente'];
    for (const t of [...Storage.getOrdensServico().map(o => o.onde), ...garantias.map(x => x.onde)]) if (t && !l.includes(t)) l.push(t);
    return l.slice(0, 6);
  }

  function blocoOnde(o) {
    if (['concluido', 'cancelado'].includes(etapa(o)) || !RCM_ACESSO.pode('mudar', 'ordens_servico')) return o.onde && etapa(o) !== 'cancelado' ? cx('Onde está', caixa(linha(esc(frase(o.onde)), ''))) : '';
    const id = esc(o.id);
    return cx('Onde está e o que falta', `<div class="ct-lst as-campos">
      <div class="ct-chips ct-chips-op">${lugares().map(t => `<button type="button" aria-pressed="${o.onde === t}" onclick="RCM_ASSIST.onde('${id}', this.textContent, this.getAttribute('aria-pressed') === 'true')">${esc(t)}</button>`).join('')}</div>
      <input class="ct-in" aria-label="Outro lugar" placeholder="Outro lugar: com o Cícero, no Hugo" maxlength="80" onchange="RCM_ASSIST.onde('${id}', this.value)">
      <input class="ct-in" aria-label="O que falta" placeholder="O que falta: chegar a placa, marcar o dia" maxlength="120" value="${esc(o.falta || '')}" onchange="RCM_ASSIST.guardar('${id}', { falta: this.value.trim().replace(/^falta\\s+/i, '') || null })"></div>`);
  }

  function blocoAnotacoes(o) {
    const l = [...(o.anotacoes || [])].reverse(), pode = RCM_ACESSO.pode('mudar', 'ordens_servico');
    if (!l.length && !pode) return '';
    return cx('Anotações', `<div class="ct-lst">${pode ? `<form class="as-anota" onsubmit="RCM_ASSIST.anotar('${esc(o.id)}', this); return false"><input class="ct-in" name="t" aria-label="Nova anotação" placeholder="Escreva uma anotação" maxlength="500" autocomplete="off"><button class="ct-bt">Anotar</button></form>` : ''}
      ${l.map(a => linha(esc(a.texto), RCM.dataHora(a.em), pode ? `<button class="ct-lk" aria-label="Tirar anotação" onclick="RCM_ASSIST.tirarAnotacao('${esc(o.id)}', '${esc(a.em)}')">tirar</button>` : '').replace('as-linha', 'as-linha as-nota')).join('')}</div>`);
  }

  function desenharOS() {
    const p = el('page-os'), o = Storage.getOrdemServico(atual);
    if (!p) return;
    if (!o) { p.innerHTML = '<div class="empty-state">Esta OS não está mais no sistema.</div>'; return; }
    desenhada = retrato();
    const hoje = RCM.hoje(), e = etapa(o), id = esc(o.id), c = o.cliente || {};
    const menu = document.querySelector(`.nav-btn[data-page="${veioDe}"]`);
    const itens = (o.itens || []).filter(i => i.descricao || n(i.valorTotal));
    const dado = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '';
    const temNota = !!notaDe(o.id) || !!(o.nfse && o.nfse.numero);
    const syndata = RCM_PED.infoOS(o);
    p.innerHTML = `
      <button class="as-volta" onclick="navegarPara('${veioDe}')">&larr; ${esc(menu ? menu.textContent.trim() : 'Assistência Técnica')}</button>
      <div class="as-cab"><div><h1><button class="as-nome" title="Abrir a ficha do cliente" onclick="RCM_FICHA.daOS('${id}')">${esc(cliente(o))}</button></h1>
        <p>OS ${esc(o.numeroOS || '')}${(o.tecnicos || []).length ? ', ' + esc(o.tecnicos.join(' e ')) : ''}, aberta em ${RCM.dataBr(dia(o.dataAbertura))}${o.cidade ? ', ' + esc(cidade(o.cidade)) : ''}</p></div>
        <strong class="as-valor">${n(o.valorTotal) > 0 ? M(o.valorTotal) : 'sem cobrança'}</strong></div>
      ${e === 'cancelado' ? `<p class="as-faixa">O cliente não aprovou${o.canceladaEm ? ' em ' + RCM.dataBr(o.canceladaEm) : ''}: ${esc(o.motivo || 'sem motivo escrito')}.</p>` : ''}
      ${o.recebimento === 'deve_cobrar' ? '<p class="as-faixa as-faixa-r">Deve cobrar: o cliente já deve pagar.</p>' : ''}
      ${passos(o)}
      <div class="as-acoes">${acoes(o, temNota)}<span class="as-vao"></span>
        <button class="btn-secondary" onclick="RCM_OS.pdf('${id}')">Ver PDF</button>
        <button class="btn-secondary" onclick="${o.origem === 'sistema' ? 'RCM_OS.abrir' : 'habilitarEdicaoOS'}('${id}')">Editar</button>
        ${RCM_PED.botaoSyndata(o)}
        ${RCM_HIST.botao('ordens_servico', id, 'ct-lk')}
        <button class="ct-lk as-apaga" onclick="deletarOS('${id}')">excluir</button></div>
      <div class="as-dois"><div>
        ${['orcamento', 'cancelado'].includes(e) ? '' : RCM_CONTAS.bloco()}
        ${cx(e === 'orcamento' ? 'O que será feito' : 'O que foi feito', `<div class="ct-lst"><p class="as-texto">${esc(frase(o.descricaoServico) || 'Sem descrição.')}</p>
          ${itens.map(i => `<div class="as-item"><span>${n(i.quantidade) > 1 ? n(i.quantidade).toLocaleString('pt-BR') + ' x ' : ''}${esc(frase(String(i.descricao || '').replace(/^-\s*/, '')))}</span><strong>${n(i.valorTotal) ? M(i.valorTotal) : ''}</strong></div>`).join('')}</div>`)}
        <dl class="as-dados">${dado('CNPJ ou CPF', esc(c.cnpj || ''))}${dado('Pagamento', esc(o.pagamento || ''))}${dado('Receber na entrega', n(o.recebimentoEntrega) ? M(o.recebimentoEntrega) : esc(/[1-9a-z]/i.test(o.recebimentoEntrega || '') ? o.recebimentoEntrega : ''))}</dl>
        ${syndata ? `<div class="modal-info-grid as-synd">${syndata}</div>` : ''}
      </div><div>${blocoNota(o)}${blocoGarantia(o, hoje)}${blocoOnde(o)}${blocoAnotacoes(o)}</div></div>`;
    RCM_PED.aoAbrir(o);
    if (!['orcamento', 'cancelado'].includes(e)) RCM_CONTAS.encher(o, async () => { await reler(o.id); abrir(o.id); });
  }

  async function guardar(id, campos) {
    if (await tentar(async () => { await Storage._mesclar('ordensServico', id, campos); return true; })) { RCM.toast('Guardado.', 'success'); if (document.activeElement) document.activeElement.blur(); redesenhar(); }
  }
  function onde(id, texto, marcado) {   // clicar no que já está marcado (na tela: dois cliques seguidos marcam, não desmarcam) desmarca
    const t = texto.trim().replace(/^est[áa]\s+/i, '');
    if (t && Storage.getOrdemServico(id)) guardar(id, { onde: marcado ? null : t });
  }
  async function anotar(id, form) {
    const t = form.elements.t.value.trim();
    if (!t) return form.elements.t.focus();
    const d = await tentar(() => RCM.q(sb().rpc('os_anotar', { p_os: id, p_texto: t })));
    if (d) { form.elements.t.value = ''; form.elements.t.blur(); Storage._aplicar('ordensServico', id, d); desenharOS(); }
  }
  async function tirarAnotacao(id, em) {
    if (!confirmar('Tirar esta anotação?')) return;
    const d = await tentar(() => RCM.q(sb().rpc('os_anotar', { p_os: id, p_texto: null, p_tirar: em })));
    if (d) { Storage._aplicar('ordensServico', id, d); desenharOS(); }
  }

  // ── Garantias ──────────────────────────────────────────────────────────────
  const vazio = (t, s) => `<div class="ct-vazio"><strong>${t}</strong><p>${s}</p></div>`;
  const naoDeu = () => naoLeu ? vazio('Não consegui ler agora', 'Confira a internet e abra a aba de novo.') : '';

  function telaGarantias() {
    const hoje = RCM.hoje(), l = garantias.filter(x => (x.situacao === 'resolvida') === vista.resolvidas).sort((a, b) => a.aberta_em < b.aberta_em ? -1 : 1);
    const q = s => garantias.filter(x => x.situacao === s).length;
    const pil = (r, t, s) => `<button class="ct-pilula" aria-pressed="${vista.resolvidas === r}" onclick="RCM_ASSIST.resolvidas(${r})">${t} (${q(s)})</button>`;
    el('as-garantias').innerHTML = `<div class="ct-barra as-barra"><div class="ct-bancos">${pil(false, 'Abertas', 'aberta')}${pil(true, 'Resolvidas', 'resolvida')}</div><button class="btn-secondary" onclick="RCM_ASSIST.garantia(null)">+ Nova garantia</button></div>`
      + (l.length ? `<div class="ct-lst">${l.map(x => {
        const d = entre(x.aberta_em, x.resolvida_em || hoje);
        return `<div class="as-gar"><button class="as-quem" onclick="RCM_ASSIST.garantia(${x.id})">${esc(curto(nome(x.cliente), 60))}</button><span>${esc(curto(frase(x.o_que), 110))}</span>
          <span><small>quem paga</small>${esc(x.quem_paga)}</span><span><small>onde está</small>${esc(x.onde || '-')}</span>
          <span><small>o que falta</small>${esc(x.passo || '-')}${x.passo_dia ? ` <em class="${x.passo_dia < hoje && x.situacao === 'aberta' ? 'ct-r' : ''}">${RCM.dataBr(x.passo_dia).slice(0, 5)}</em>` : ''}</span>
          <small class="${d >= PARADA && x.situacao === 'aberta' ? 'ct-r' : ''}">${tempo(d)}</small>
          <button class="ct-bt" onclick="RCM_ASSIST.resolver(${x.id}, ${x.situacao === 'aberta'})">${x.situacao === 'aberta' ? 'Resolvida' : 'Reabrir'}</button></div>`;
      }).join('')}</div>` : naoDeu() || vazio(vista.resolvidas ? 'Nenhuma garantia resolvida ainda' : 'Nenhuma garantia aberta', vista.resolvidas ? 'Quando uma fechar, ela vem para cá.' : 'Clique em + Nova garantia, ou em Acionar dentro da OS.'));
  }

  async function resolver(id, sim) {
    const x = garantias.find(i => i.id === id);
    if (!x) return;
    const por = s => RCM.q(sb().from('garantias').update({ situacao: s }).eq('id', id));
    if (await tentar(async () => { await por(sim ? 'resolvida' : 'aberta'); await carregar(); return true; }) === null) return;
    redesenhar();
    avisar(`Garantia ${sim ? 'resolvida' : 'reaberta'}: ${nome(x.cliente)}.`, () => tentar(async () => { await por(x.situacao); await carregar(); redesenhar(); }));
  }

  function acionar(os) {
    const o = Storage.getOrdemServico(os);
    g = { os, cliente: cliente(o), o_que: '', quem_paga: 'RCM', onde: '', passo: '', passo_dia: '', situacao: 'aberta', aberta_em: RCM.hoje() };
    formGarantia();
  }
  function garantia(id) {
    const x = id && garantias.find(i => i.id === id);
    g = x ? { ...x } : { os: null, cliente: '', o_que: '', quem_paga: 'Krebs', onde: '', passo: '', passo_dia: '', situacao: 'aberta', aberta_em: RCM.hoje() };
    formGarantia();
  }

  function formGarantia() {
    const o = g.os && Storage.getOrdemServico(g.os), conhecidos = ['Krebs', 'WEG', 'RCM'], outro = !conhecidos.includes(g.quem_paga);
    const campo = (id, t, k, dica = '', mais = '') => `<div class="ct-campo"><label for="${id}">${t}</label><input id="${id}" class="ct-in" data-k="${k}" value="${esc(g[k] || '')}" placeholder="${dica}" autocomplete="off" ${mais}></div>`;
    abrirModal(g.id ? 'Garantia' : 'Nova garantia', `<div class="ct-form" id="as-form">
      <div class="ct-campo"><span class="ct-rotulo">De qual OS (se tiver)</span>${o ? `<div class="ct-in ct-ligada"><span>${esc(cliente(o))}: ${esc(curto(servico(o), 60))}</span><span class="as-bts"><button class="ct-lk" type="button" id="as-ver-os">abrir</button><button class="ct-lk" type="button" id="as-tirar-os">tirar</button></span></div>`
        : '<input id="as-busca" class="ct-in" placeholder="Procure pelo cliente, pelo serviço ou pelo número" autocomplete="off"><div class="ct-res" id="as-res"></div>'}</div>
      <div class="ct-dois">${campo('as-g-cli', 'Cliente', 'cliente')}${campo('as-g-que', 'O que está na garantia', 'o_que', 'motor do elevador em curto')}</div>
      <div class="ct-campo"><span class="ct-rotulo">Quem paga</span><div class="ct-chips ct-chips-op" id="as-paga">${[...conhecidos, 'outro'].map(t => `<button type="button" aria-pressed="${t === 'outro' ? outro : g.quem_paga === t}">${t}</button>`).join('')}</div>
        <input id="as-g-outro" class="ct-in" style="margin-top:8px" aria-label="Quem paga" data-k="quem_paga" value="${outro ? esc(g.quem_paga) : ''}" placeholder="nome de quem paga" ${outro ? '' : 'hidden'}></div>
      <div class="ct-dois">${campo('as-g-onde', 'Onde está a peça', 'onde', 'na autorizada da WEG')}${campo('as-g-passo', 'O que falta', 'passo', 'Krebs mandar o motor novo')}
        ${campo('as-g-dia', 'Até quando', 'passo_dia', '', 'type="date"')}${campo('as-g-desde', 'Aberta em', 'aberta_em', '', `type="date" max="${RCM.hoje()}"`)}</div></div>`,
      `<span class="ct-erro" id="as-erro"></span>${g.id ? '<button class="ct-lk as-apaga" id="as-apagar">apagar</button>' : ''}<button class="btn-secondary" onclick="fecharModal()">Fechar</button><button class="btn-primary" id="as-ok">Guardar</button>`, true);
    const f = el('as-form');
    f.querySelectorAll('[data-k]').forEach(i => i.oninput = () => { g[i.dataset.k] = i.value; i.classList.remove('ct-ruim'); });
    f.querySelectorAll('#as-paga button').forEach(b => b.onclick = () => { g.quem_paga = b.textContent === 'outro' ? '' : b.textContent; formGarantia(); if (!g.quem_paga) el('as-g-outro').focus(); });
    if (o) {
      el('as-ver-os').onclick = () => abrir(g.os);
      el('as-tirar-os').onclick = () => { g.os = null; formGarantia(); };
    } else procurar(el('as-busca'), el('as-res'), b => b ? acharOS(b) : [], x => { g.os = x.id; if (!g.cliente.trim()) g.cliente = cliente(x); formGarantia(); });
    if (g.id) el('as-apagar').onclick = async () => {
      if (!confirmar('Apagar esta garantia?')) return;
      if (await tentar(async () => { await RCM.q(sb().from('garantias').delete().eq('id', g.id)); await carregar(); return true; })) { fecharModal(); redesenhar(); RCM.toast('Garantia apagada.', 'info'); }
    };
    el('as-ok').onclick = async () => {
      const ruim = [['cliente', 'as-g-cli', 'Falta o cliente.'], ['o_que', 'as-g-que', 'Falta dizer o que está na garantia.'], ['quem_paga', 'as-g-outro', 'Falta dizer quem paga.']].find(([k]) => !String(g[k] || '').trim());
      if (ruim) { el(ruim[1]).classList.add('ct-ruim'); el(ruim[1]).focus(); el('as-erro').textContent = ruim[2]; return; }
      el('as-ok').disabled = true;
      const { id, resolvida_em, ...d } = g;
      d.passo_dia = d.passo_dia || null; d.aberta_em = d.aberta_em || RCM.hoje();
      const t = sb().from('garantias');
      if (await tentar(async () => { await RCM.q(id ? t.update(d).eq('id', id) : t.insert(d)); await carregar(); return true; })) { fecharModal(); redesenhar(); RCM.toast('Garantia guardada.', 'success'); }
      else el('as-ok').disabled = false;
    };
  }

  // Campo de busca com a lista embaixo (OS ou nota).
  function procurar(campo, res, achar, escolher, mostrar) {
    const ver = mostrar || (o => `<strong>${esc(cliente(o))}</strong> <small>${n(o.valorTotal) > 0 ? M(o.valorTotal) + ', ' : ''}${RCM.dataBr(dia(o.dataAbertura))}, OS ${esc(o.numeroOS || '')}</small><br><small>${esc(curto(servico(o), 90))}</small>`);
    const fazer = () => {
      const l = achar(campo.value.trim());
      res.innerHTML = l.map((o, i) => `<button type="button" data-i="${i}">${ver(o)}</button>`).join('') || (campo.value.trim() ? '<p>Não achei.</p>' : '');
      res.querySelectorAll('button').forEach(b => b.onclick = () => escolher(l[Number(b.dataset.i)]));
    };
    campo.oninput = fazer;
    fazer();
  }

  // ── Notas de serviço ───────────────────────────────────────────────────────
  function filtradas() {
    const b = semAcento(vista.busca).split(/\s+/).filter(Boolean);
    return notas.filter(x => (!vista.semOS || semDona(x)) && (!vista.mes || x.emitida_em.startsWith(vista.mes)) && b.every(p => semAcento([x.numero, x.tomador, x.descricao, x.tomador_doc, String(x.valor).replace('.', ',')].join(' ')).includes(p)));
  }

  function telaNotas() {
    const cxa = el('as-notas');
    if (!cxa.querySelector('#as-notas-lista')) {
      cxa.innerHTML = `<div class="ct-barra as-barra"><div class="ct-bancos"><button class="ct-pilula" id="as-sem"></button><select class="ct-pilula" id="as-mes" aria-label="Mês"></select></div>
        <input class="ct-in as-procura" id="as-n-busca" placeholder="Cliente, número ou serviço" aria-label="Procurar nota" autocomplete="off"></div><div id="as-notas-lista"></div>`;
      el('as-sem').onclick = () => { vista.semOS = !vista.semOS; telaNotas(); };
      el('as-mes').onchange = () => { vista.mes = el('as-mes').value; telaNotas(); };
      el('as-n-busca').oninput = RCM.esperar(() => { vista.busca = el('as-n-busca').value; telaNotas(); }, 200);
    }
    const q = notas.filter(semDona).length;
    if (!q) vista.semOS = false;
    el('as-sem').textContent = `Sem OS (${q})`; el('as-sem').disabled = !q; el('as-sem').setAttribute('aria-pressed', vista.semOS);
    const meses = [...new Set(notas.map(x => x.emitida_em.slice(0, 7)))].sort().reverse();
    el('as-mes').innerHTML = '<option value="">Todos os meses</option>' + meses.map(m => `<option value="${m}" ${m === vista.mes ? 'selected' : ''}>${nomeMes(m.slice(5) + '/' + m.slice(0, 4))}</option>`).join('');
    const l = filtradas(), boas = l.filter(x => x.situacao === 'normal'), lida = notas.reduce((a, x) => x.lida_em > a ? x.lida_em : a, '');
    el('as-notas-lista').innerHTML = l.length ? `<p class="ct-dica">${plural(boas.length, 'nota', 'notas')}, ${M(boas.reduce((s, x) => s + n(x.valor), 0))}${boas.length < l.length ? `, fora ${plural(l.length - boas.length, 'cancelada', 'canceladas')}` : ''}. Lidas do governo em ${RCM.dataHora(lida)}.</p>
      <div class="ct-lst">${l.map(x => {
        const o = x.os && Storage.getOrdemServico(x.os);
        const dona = o ? `<button class="ct-lk" onclick="RCM_ASSIST.abrir('${esc(o.id)}')">${esc(curto(servico(o), 40))}</button>` : x.situacao !== 'normal' ? tag(x.situacao, 'as-r')
          : `<button class="${semDona(x) ? 'ct-bt' : 'ct-lk'}" onclick="RCM_ASSIST.donaDaNota('${x.chave}')">${semDona(x) ? 'Escolher a OS' : x.ligada === 'nenhuma' ? 'não é de OS' : 'de antes do sistema'}</button>`;
        return `<div class="as-nf${x.situacao === 'normal' ? '' : ' as-morta'}"><strong>${x.numero}</strong><small>${RCM.dataBr(x.emitida_em)}</small><span class="ct-quem"><strong>${esc(nome(x.tomador))}</strong><small>${esc(curto(frase(x.descricao), 110))}</small></span>
          <strong class="ct-valor">${M(x.valor)}</strong><span class="as-dona">${dona}</span><button class="ct-bt" onclick="RCM_ASSIST.pdfNota('${x.chave}')">PDF</button></div>`;
      }).join('')}</div>` : naoDeu() || vazio(notas.length ? 'Nenhuma nota com esse filtro' : 'Nenhuma nota ainda', notas.length ? 'Mude o mês ou a busca.' : 'As notas emitidas aparecem aqui sozinhas, duas vezes por dia.');
  }

  async function ligar(chave, os, nenhuma = false) {
    if (await tentar(async () => { await RCM.q(sb().rpc('nfse_escolher', { p_chave: chave, p_os: os, p_nenhuma: nenhuma })); await carregar(); return true; })) { fecharModal(); redesenhar(); RCM.toast('Guardado.', 'success'); }
  }

  const resumoNota = x => `<strong>Nota ${x.numero}</strong> <small>${RCM.dataBr(x.emitida_em)}, ${M(x.valor)}</small><br><small>${esc(nome(x.tomador))}: ${esc(curto(frase(x.descricao), 110))}</small>`;

  function donaDaNota(chave) {
    const x = notas.find(i => i.chave === chave);
    if (!x) return;
    abrirModal(`De qual OS é a nota ${x.numero}?`, `<div class="ct-form"><p class="ct-resumo">${resumoNota(x)}</p>
        <div class="ct-campo"><label for="as-busca">Escolha a OS</label><input id="as-busca" class="ct-in" placeholder="Procure pelo cliente, pelo serviço ou pelo número" autocomplete="off"><div class="ct-res" id="as-res"></div></div></div>`,
      `<button class="btn-secondary" onclick="fecharModal()">Fechar</button>${x.ligada === 'nenhuma' ? '' : '<button class="btn-secondary" id="as-nenhuma">Não é de nenhuma OS</button>'}`);
    procurar(el('as-busca'), el('as-res'), b => acharOS(b, { doc: x.tomador_doc, valor: x.valor }), o => ligar(chave, o.id));
    if (el('as-nenhuma')) el('as-nenhuma').onclick = () => ligar(chave, null, true);
  }

  function jaTemNota(os) {
    const o = Storage.getOrdemServico(os);
    if (!o) return;
    const ponto = x => (x.tomador_doc && x.tomador_doc === doc(o) ? 4 : 0) + (n(x.valor) === n(o.valorTotal) ? 2 : 0);
    const achar = b => { const p = semAcento(b).split(/\s+/).filter(Boolean); return notas.filter(x => semDona(x) && (p.length ? p.every(t => semAcento([x.numero, x.tomador, x.descricao].join(' ')).includes(t)) : ponto(x) > 0)).sort((a, c) => ponto(c) - ponto(a)).slice(0, 8); };
    abrirModal('Qual é a nota desta OS?', `<div class="ct-form"><p class="ct-resumo"><strong>${esc(cliente(o))}</strong> <small>${M(o.valorTotal)}</small><br><small>${esc(curto(servico(o), 110))}</small></p>
        <div class="ct-campo"><label for="as-busca">Notas que ainda não têm OS</label><input id="as-busca" class="ct-in" placeholder="Procure pelo cliente ou pelo número" autocomplete="off"><div class="ct-res" id="as-res"></div></div></div>`,
      '<button class="btn-secondary" onclick="fecharModal()">Fechar</button>');
    procurar(el('as-busca'), el('as-res'), achar, x => ligar(x.chave, os), resumoNota);
  }

  async function pdfNota(chave) {
    const w = window.open('', '_blank');   // aberta já no clique, senão o navegador bloqueia
    try {
      const r = await RCM.q(sb().from('nfse_arquivos').select('pdf').eq('chave', chave).maybeSingle());
      const url = r ? URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdf), c => c.charCodeAt(0))], { type: 'application/pdf' })) : VER_NOTA + chave;
      if (w) w.location = url; else location.href = url;
      if (r) setTimeout(() => URL.revokeObjectURL(url), 6e4);
    } catch (e) { if (w) w.close(); RCM.toast(e.message, 'error'); }
  }

  // ── Comissão (Rodrigo, 28/12/2026) ─────────────────────────────────────────
  // O que cada OS deu a cada técnico. É a própria OS, lida na hora (Storage.getAssistencias): mudou o valor ou o técnico dela, mudou aqui e na aba Comissões.
  // A conta é a mesma da aba Comissões (_calcComissoes). Linha antiga, lançada à mão antes de a OS existir aqui, ainda dá para editar.
  function telaComissao() {
    const todas = Storage.getAssistencias(), hoje = RCM.hoje().slice(0, 7), meses = [...new Set([hoje, ...todas.map(a => a.mesAno).filter(Boolean)])].sort().reverse();
    if (!meses.includes(vista.comissao)) vista.comissao = hoje;
    const mes = vista.comissao, d = _calcComissoes(mes), l = todas.filter(a => a.mesAno === mes).sort((a, b) => (a.data || '') < (b.data || '') ? 1 : -1);
    const soma = x => x.reduce((s, a) => s + n(a.valorBruto), 0), abertas = Storage.getOrdensServico().filter(o => etapa(o) === 'orcamento');
    const pct = v => (v * 100).toLocaleString('pt-BR') + '%', liquido = soma(l) * 0.8;
    const quem = [...d.tecnicos.filter(t => d.tecLiq[t] > 0).sort((a, b) => d.tecLiq[b] - d.tecLiq[a]).map(t => [t, `${pct(_faixaAssistencia(d.tecLiq[t]))} de ${M(d.tecLiq[t])}`, d.comTecAssist[t]]),
      ...(liquido > 0 ? [['Augusto', `5% de ${M(liquido)}`, d.comAugAssist], ['Rodrigo, gerente', `10% de ${M(liquido)}`, d.comRodAssist]] : [])];
    const parte = a => n(a.valorBruto) * 0.8 / Math.max(1, (a.tecnicos || []).length);
    const ganhos = a => (a.tecnicos || []).map(t => `<span>${esc(t)} <strong>${M(parte(a) * _faixaAssistencia(d.tecLiq[t]))}</strong></span>`).join('') || tag('Falta o técnico', 'as-a');
    el('as-comissao').innerHTML = `<div class="ct-barra as-barra"><select class="ct-pilula" aria-label="Mês" onchange="RCM_ASSIST.comissao(this.value)">${meses.map(m => `<option value="${m}" ${m === mes ? 'selected' : ''}>${nomeMes(m.slice(5) + '/' + m.slice(0, 4))}</option>`).join('')}</select></div>
      <p class="ct-dica">A OS entra aqui sozinha, no dia em que vai para "Em andamento".${abertas.length ? ` Em aberto, ainda sem contar: ${abertas.length}${soma(abertas.map(o => ({ valorBruto: o.valorTotal }))) > 0 ? ', ' + M(soma(abertas.map(o => ({ valorBruto: o.valorTotal })))) : ''}.` : ''}</p>
      ${quem.length ? `<div class="as-ganhos">${quem.map(([t, conta, v]) => `<div><span>${esc(t)}</span><strong>${M(v)}</strong><small>${conta}</small></div>`).join('')}</div>` : ''}
      ${l.length ? `<p class="ct-dica">${plural(l.length, 'assistência', 'assistências')}, ${M(soma(l))}. O líquido é 80% do valor.</p><div class="ct-lst">${l.map(a => {
        const o = a.osId && Storage.getOrdemServico(a.osId), c = esc(nome(a.cliente));
        return `<div class="as-cm"><small>${a.data ? RCM.dataBr(a.data).slice(0, 5) : '-'}</small><span class="ct-quem">${o ? `<button class="as-quem" onclick="RCM_ASSIST.abrir('${esc(o.id)}')">${c}</button>` : `<strong>${c}</strong>`}<small>${esc(curto(frase(a.descricao) || (o ? servico(o) : 'Sem descrição'), 110))}</small></span>
          <span class="as-divide">${ganhos(a)}</span><span class="ct-valor"><strong>${n(a.valorBruto) > 0 ? M(a.valorBruto) : 'sem cobrança'}</strong>${n(a.valorBruto) > 0 ? `<small>líquido ${M(n(a.valorBruto) * 0.8)}</small>` : ''}</span>
          ${o ? '' : `<span class="as-bts"><button class="ct-lk" onclick="abrirEditarAssistencia('${esc(a.id)}')">editar</button><button class="ct-lk as-apaga" onclick="deletarAssistenciaComissao('${esc(a.id)}')">excluir</button></span>`}</div>`;
      }).join('')}</div>` : vazio('Nenhuma assistência neste mês', 'Quando uma OS for para "Em andamento", ela aparece aqui.')}`;
  }

  function verComissao(mes) {
    vista.comissao = mes; aba = 'comissao';
    if (paginaAtual === 'assistencia-tecnica') desenhar(); else navegarPara('assistencia-tecnica');
  }

  window.RCM_PAGINAS['os'] = pagina;
  window.RCM_ASSIST = { desenhar, aba: trocarAba, abrir, atualizar, passar, guardar, onde, anotar, tirarAnotacao, garantia, acionar, resolver,
                        resolvidas: r => { vista.resolvidas = r; telaGarantias(); }, donaDaNota, jaTemNota, pdfNota, comissao: verComissao, carregar, CALC };
})();
