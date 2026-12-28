// historico.js — quem mudou o quê, e desfazer (26/12/2026). Aba Histórico (Gestão) e o botão Histórico do pedido e da OS.
// Quem guarda é o banco (tabela historico, desde 16/12/2026) e quem decide o que volta também é ele: historico_lista e historico_desfazer
// (supabase/cinco_2612.sql). Não volta por aqui: baixa de pagamento, etapa e recebimento da OS, nota e número do Syndata.
window.RCM_HIST = (() => {
  const el = id => document.getElementById(id), esc = t => RCM.esc(t), M = v => RCM.moeda(v);
  const TABELAS = { pedidos: 'Pedidos', ordens_servico: 'OS', orcamentos: 'Orçamentos', tarefas: 'Tarefas', clientes: 'Clientes', produtos: 'Produtos', fornecedores: 'Conta de fornecedor',
    fornecedores_cadastro: 'Fornecedores', comissoes_vendas: 'Comissões de venda', comissoes_assistencias: 'Comissões de assistência', comissoes_montagens: 'Comissões de montagem',
    maquinas: 'Máquinas', estoque_usados: 'Usados', garantias: 'Garantias', notas_fiscais: 'Notas fiscais', fin_transacoes: 'Lançamentos no banco', funcionarios: 'Funcionários' };

  const NOMES = { numeroPedido: 'Número', numeroOS: 'Número', valorTotal: 'Valor total', valorVendas: 'Valor', valorBruto: 'Valor', dataEntrega: 'Data da entrega', dataNF: 'Data da nota', nfEmitida: 'Nota emitida',
    status: 'Situação', situacao: 'Situação', recebimento: 'Recebimento', recebimentoEntrega: 'Receber na entrega', pastaFinanceira: 'Financeiro gerado', descricaoServico: 'Serviço', dataAbertura: 'Data de abertura',
    dataConclusao: 'Data em que terminou', dataRecebimento: 'Data do recebimento', aprovadaEm: 'Aprovada em', canceladaEm: 'Cancelada em', tecnicos: 'Técnicos', baixas: 'Pagamentos com baixa', previstos: 'Lançados sem baixa',
    pagamentoDatas: 'Datas do pagamento', mesAno: 'Mês da comissão', descricao: 'Descrição', observacao: 'Observação', observacoes: 'Observações', anotacoes: 'Anotações', dataLimite: 'Prazo', responsavel: 'Responsável',
    onde: 'Onde está', acrescimo: 'Acréscimo', totalItens: 'Soma dos itens', titulo: 'Título', cliente_nome: 'Cliente', codigo_syndata: 'Código no Syndata', unidade: 'Unidade', quantidade: 'Quantidade',
    entregue: 'Entregue', statusCompra: 'Compra', valorUnitario: 'Valor unitário', descricaoItem: 'Descrição', formaPagamento: 'Forma', tipoEquipamento: 'Equipamento', ie: 'IE', uf: 'UF', cnpj: 'CNPJ' };
  const SITUACAO = {
    pedidos: { aberto: 'em aberto', parcial: 'entregue em parte', entregue: 'entregue' },
    ordens_servico: { em_andamento: 'em andamento', concluido: 'pronta', orcamento: 'em aberto', cancelado: 'não aprovou', aberto: 'a receber', recebido: 'recebido', parcial: 'recebido em parte', deve_cobrar: 'deve cobrar' },
    tarefas: { em_aberto: 'em aberto', em_andamento: 'em andamento', finalizado: 'finalizada' },
  };
  const DINHEIRO = /^(valor|preco|total|desconto|acrescimo|frete|custo|saldo|recebimentoEntrega)/;

  const nome = (tabela, k) => NOMES[k] || (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, (_, a, b) => a + ' ' + b.toLowerCase());
  const curto = t => t.length > 90 ? t.slice(0, 88).trimEnd() + '...' : t;

  // Um item de lista (peça, baixa, anotação) numa linha só.
  const item = o => o && typeof o === 'object'
    ? curto(o.descricao || o.texto || o.titulo || [Number(o.valor) ? M(o.valor) : '', o.forma, valor('', 'data', o.data)].filter(x => x && x !== 'vazio').join(', ') || 'item') : String(o);

  function valor(tabela, k, v) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return 'vazio';
    if (typeof v === 'boolean') return v ? 'sim' : 'não';
    if (typeof v === 'number') return DINHEIRO.test(k) ? M(v) : /^(codigo|numero|serie|parcela)/.test(k) ? String(v) : v.toLocaleString('pt-BR');
    if (Array.isArray(v)) return typeof v[0] === 'object' ? `${v.length} ${v.length > 1 ? 'linhas' : 'linha'} (${curto(v.slice(0, 3).map(item).join('; '))})` : curto(v.join(', '));
    if (typeof v === 'object') return curto(v.nome || Object.entries(v).filter(([, x]) => x !== null && x !== '').map(([a, x]) => `${nome('', a)}: ${valor('', a, x)}`).join(', ') || 'vazio');
    const s = (SITUACAO[tabela] || {})[v];
    if (s && /^(status|recebimento)$/.test(k)) return s;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return RCM.dataBr(v);
    if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return RCM.dataHora(v);
    if (/^\d{4}-\d{2}$/.test(v)) return v.slice(5) + '/' + v.slice(0, 4);
    return curto(v);
  }

  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // Lista de peças, baixas, anotações: diz qual linha mudou, em vez de mostrar as duas listas inteiras.
  function lista(tabela, a, b) {
    if (a.length === b.length) {
      const m = new Map();   // "Entregue: não → sim" -> as peças em que isso aconteceu
      b.forEach((y, i) => {
        const x = a[i] || {};
        for (const k of new Set([...Object.keys(x), ...Object.keys(y || {})])) if (!igual(x[k], y[k])) {
          const t = `${nome(tabela, k)}: ${valor(tabela, k, x[k])} → ${valor(tabela, k, y[k])}`;
          m.set(t, [...(m.get(t) || []), item(y)]);
        }
      });
      return [...m].map(([t, quais]) => `${quais.length > 2 ? quais.length + ' linhas' : quais.join(' e ')}. ${t}`);
    }
    const falta = (de, em) => { const resto = em.map(item); return de.map(item).filter(t => { const i = resto.indexOf(t); if (i >= 0) resto.splice(i, 1); return i < 0; }); };
    const entrou = falta(b, a), saiu = falta(a, b);
    return [entrou.length && 'entrou ' + curto(entrou.join('; ')), saiu.length && 'saiu ' + curto(saiu.join('; '))].filter(Boolean);
  }

  function mudancas(l) {
    const linhas = [], a = l.antes || {}, d = l.reg || {};
    for (const k of l.mudou || []) {
      const x = a[k], y = d[k], n = `<b>${esc(nome(l.tabela, k))}</b>`;
      if ([x, y].every(v => v == null || (Array.isArray(v) && (!v.length || typeof v[0] === 'object'))) && (Array.isArray(x) || Array.isArray(y))) linhas.push(...lista(l.tabela, x || [], y || []).map(t => `${n}: ${esc(t)}`));
      else if (valor(l.tabela, k, x) !== valor(l.tabela, k, y)) linhas.push(`${n}: ${esc(valor(l.tabela, k, x))} → ${esc(valor(l.tabela, k, y))}`);
    }
    const mostra = linhas.slice(0, 5);
    if (linhas.length > 5) mostra.push(`e mais ${linhas.length - 5}`);
    return mostra.map(t => `<small>${t}</small>`).join('');
  }

  // O registro pelo nome de gente. A OS, pelo cliente e pelo serviço (Rodrigo: "não fale a OS pelo número").
  function titulo(l) {
    const r = l.reg || {}, c = (r.cliente && r.cliente.nome) || (typeof r.cliente === 'string' ? r.cliente : '') || r.cliente_nome || '';
    const j = (...p) => p.filter(Boolean).join(', ');
    switch (l.tabela) {
      case 'pedidos': return j(`pedido ${r.numeroPedido || ''}`, c);
      case 'ordens_servico': return j('OS', c, curto(r.descricaoServico || ''), r.numeroOS && 'nº ' + r.numeroOS);
      case 'orcamentos': return j(r.codigo ? `orçamento ${r.codigo}` : `orçamento ${l.registro}`, r.cliente_nome);
      case 'tarefas': return `tarefa ${r.titulo || ''}`;
      case 'comissoes_vendas': return j(`comissão do pedido ${r.numeroPedido || 'sem número'}`, c, M(r.valorVendas));
      case 'comissoes_assistencias': return j('comissão de assistência', c, M(r.valorBruto));
      case 'comissoes_montagens': return j('comissão de montagem', c, r.tipoEquipamento);
      case 'fornecedores': return j(`${r.tipo === 'abatimento' ? 'abatimento' : 'pagamento'} ${r.fornecedor || ''}`, c, M(r.valorPago || r.valorAbatimento));
      case 'fin_transacoes': return j('lançamento no banco', r.descricao, M(r.valor));
      case 'locacoes': return j(`contrato ${r.numeroContrato || ''}`, r.clienteRazaoSocial);
      case 'clientes': case 'clientes_crm': return j('cliente ' + (r.nome || ''), r.codigo && 'código ' + r.codigo);
      case 'fornecedores_cadastro': return `fornecedor ${r.nome || ''}`;
      case 'produtos': return j(`produto ${r.nome || ''}`, r.codigo && 'código ' + r.codigo);
      case 'notas_fiscais': return j(r.numero ? `nota ${r.numero}` : 'nota ainda sem número', r.ambiente === 2 && 'de teste', r.cliente_nome);
      case 'garantias': return j('garantia', r.cliente, r.o_que);
      case 'funcionarios': return `funcionário ${r.nome || ''}`;
      case 'maquinas': return `máquina ${r.descricao || ''}`;
      case 'estoque_usados': return `usado ${r.descricao || ''}`;
      default: return `${(TABELAS[l.tabela] || l.tabela).toLowerCase()} ${r.nome || r.descricao || r.titulo || r.numero || l.registro}`;
    }
  }

  const pessoa = q => !q || /^rob|^service_role$/i.test(q) ? 'Robô' : q === 'postgres' ? 'Claude, no chat' : q.split('@')[0];
  const FEZ = { criou: 'criou', mudou: 'mudou', apagou: 'excluiu' };

  // ── A lista ────────────────────────────────────────────────────────────────
  let vistas = {};   // id -> linha, para a pergunta do Desfazer
  function desenhar(ls) {
    let dia = '', h = '';
    for (const l of ls) {
      vistas[l.id] = l;
      const quando = new Date(l.quando), d = quando.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
      if (d !== dia) { h += `<h3 class="hi-dia">${esc(d)}</h3>`; dia = d; }
      const abre = l.acao !== 'apagou' && ((l.tabela === 'pedidos' && Storage.getPedido(l.registro)) || (l.tabela === 'ordens_servico' && Storage.getOrdemServico(l.registro)));
      const porque = !l.pode && l.acao !== 'criou' && !/só mostra|não tem o que/.test(l.motivo || '');
      h += `<div class="hi-linha${l.acao === 'apagou' ? ' hi-saiu' : ''}">
        <time>${quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>
        <div><p><strong title="${esc(l.quem || '')}">${esc(pessoa(l.quem))}</strong> ${FEZ[l.acao]} ${abre ? `<button type="button" class="hi-abre" onclick="RCM_HIST.abrir('${esc(l.tabela)}', '${esc(l.registro)}')">${esc(titulo(l))}</button>` : esc(titulo(l))}</p>
          ${l.acao === 'mudou' ? mudancas(l) : ''}${porque ? `<small class="hi-porque">${esc(l.motivo)}</small>` : ''}</div>
        ${l.pode ? `<button type="button" class="btn-secondary" onclick="RCM_HIST.desfazer(${Number(l.id)}, this)">${l.acao === 'apagou' ? 'Trazer de volta' : 'Desfazer'}</button>` : ''}</div>`;
    }
    return h;
  }

  const POR_VEZ = 40;
  const buscar = p => RCM.q(RCM.sb().rpc('historico_lista', { p_limite: POR_VEZ, ...p }));

  // onde = o lugar da lista; p = o filtro. Cada troca de filtro cancela a busca anterior.
  async function encher(onde, p, mais) {
    const vez = onde._vez = (onde._vez || 0) + 1;
    try {
      const ls = await buscar(mais ? { ...p, p_antes_de: mais } : p);
      if (onde._vez !== vez || !onde.isConnected) return;
      const b = onde.querySelector('.hi-mais');
      if (b) b.remove();
      const fim = ls.length === POR_VEZ ? '<button type="button" class="btn-secondary hi-mais">Mostrar mais</button>' : '';
      if (mais) onde.insertAdjacentHTML('beforeend', desenhar(ls) + fim);
      else onde.innerHTML = ls.length ? desenhar(ls) + fim : '<p class="empty-state">Nada no histórico com esse filtro.</p>';
      const n = onde.querySelector('.hi-mais');
      if (n) n.onclick = () => { n.disabled = true; encher(onde, p, ls[ls.length - 1].id); };
      onde._refaz = () => encher(onde, p);
    } catch (e) { if (onde._vez === vez) onde.innerHTML = `<p class="empty-state">Não consegui abrir o histórico: ${esc(e.message)}</p>`; }
  }

  // ── A aba ──────────────────────────────────────────────────────────────────
  let excluidos = false;
  async function pagina() {
    const pg = el('page-historico');
    if (!pg.dataset.montada) {
      pg.dataset.montada = '1';
      pg.innerHTML = `
        <div class="page-header"><h1>Histórico</h1></div>
        <p class="hi-nota">Quem mudou o quê, desde 16/12/2026. O que foi excluído volta por aqui.</p>
        <div class="hi-filtros">
          <input type="text" id="hi-busca" class="search-input" placeholder="Buscar: cliente, número, descrição" autocomplete="off" aria-label="Buscar no histórico">
          <select id="hi-tabela" aria-label="O quê"><option value="">Tudo</option>${Object.entries(TABELAS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
          <select id="hi-quem" aria-label="Quem"><option value="">Todos</option></select>
          <div class="ct-seg" role="group" aria-label="Mostrar"><button type="button" aria-pressed="true" onclick="RCM_HIST.so(false)">Todas</button><button type="button" aria-pressed="false" onclick="RCM_HIST.so(true)">Excluídos</button></div>
        </div>
        <div id="hi-lista"></div>`;
      el('hi-busca').addEventListener('input', RCM.esperar(filtrar, 350));
      ['hi-tabela', 'hi-quem'].forEach(i => el(i).addEventListener('change', filtrar));
      RCM.q(RCM.sb().from('perfis').select('nome, email').order('nome')).then(l => {
        el('hi-quem').insertAdjacentHTML('beforeend', l.map(x => `<option value="${esc(x.email)}">${esc(x.nome)}</option>`).join('') + '<option value="robo">Robôs e chat</option>');
      }, () => {});
    }
    filtrar();
  }
  const filtrar = () => encher(el('hi-lista'), { p_busca: el('hi-busca').value.trim() || null, p_tabela: el('hi-tabela').value || null, p_quem: el('hi-quem').value || null, p_acao: excluidos ? 'apagou' : null });
  function so(sim) {
    excluidos = sim;
    el('page-historico').querySelectorAll('.ct-seg button').forEach((b, i) => b.setAttribute('aria-pressed', String(!!i === sim)));
    filtrar();
  }

  // ── De um registro só ──────────────────────────────────────────────────────
  const botao = (tabela, id, classe = 'btn-secondary') => RCM_ACESSO.dono ? `<button class="${classe}" onclick="RCM_HIST.registro('${tabela}', '${esc(id)}')">Histórico</button>` : '';
  function registro(tabela, id) {
    const o = tabela === 'pedidos' ? Storage.getPedido(id) : Storage.getOrdemServico(id);
    abrirModal('Histórico: ' + (o ? titulo({ tabela, reg: o, registro: id }) : ''), '<div id="hi-registro"><p class="form-note">Abrindo...</p></div>',
      `<button class="btn-secondary" onclick="${tabela === 'pedidos' ? `verDetalhes('${esc(id)}')` : 'fecharModal()'}">${tabela === 'pedidos' ? '&larr; Voltar ao pedido' : 'Fechar'}</button>`);
    encher(el('hi-registro'), { p_tabela: tabela, p_registro: id });
  }
  function abrir(tabela, id) {
    if (tabela === 'pedidos') { navegarPara('pedidos'); verDetalhes(id); } else { fecharModal(); verDetalhesOS(id); }
  }

  async function desfazer(id, b) {
    const l = vistas[id], saiu = l.acao === 'apagou';
    const volta = saiu ? '' : (l.mudou || []).slice(0, 6).map(k => `\n${nome(l.tabela, k)}: ${Array.isArray((l.antes || {})[k]) ? 'como estava antes' : valor(l.tabela, k, (l.antes || {})[k])}`).join('');
    if (!confirmar(saiu ? `Trazer de volta: ${titulo(l)}?` : `Desfazer esta mudança em ${titulo(l)}?\nVolta para:${volta}`)) return;
    b.disabled = true;
    try {
      const r = await Storage.desfazerHistorico(id);
      const os = l.tabela === 'ordens_servico' && !saiu && Storage.getOrdemServico(r.id);
      if (os) await _sincronizarAssistenciaOS(os);   // mudou valor, cliente ou técnico: a comissão acompanha
      RCM.toast(saiu ? 'Está de volta.' : 'Desfeito.', 'success');
      const onde = b.closest('#hi-registro, #hi-lista');
      if (onde && onde._refaz) onde._refaz();
    } catch (e) { b.disabled = false; RCM.toast(e.message, 'error'); }
  }

  window.RCM_PAGINAS.historico = pagina;
  return { nome, valor, titulo, mudancas, so, botao, registro, abrir, desfazer };
})();
