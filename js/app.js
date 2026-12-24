// ============================================================
// app.js — Lógica principal do sistema RCM Distribuidora
// ============================================================

// ── Estado global ────────────────────────────────────────
let paginaAtual = 'dashboard';
let itensPedidoTemp = [];
let itensEdicaoTemp  = [];
let editandoPedidoId = null;
let filtros = { mes: '', status: '', nf: '', busca: '' };
let itensOSTemp = [];
let itensEdicaoOSTemp = [];
let editandoOSId = null;
let editandoEstoqueId = null;
let sortState = {
  finPedidos:      { col: 'data', dir: 'desc' },
  finPedidosQ:     { col: 'quitadoEm', dir: 'desc' },
  pedidos:         { col: null, dir: 'asc' },
  pedidosFin:      { col: null, dir: 'asc' },
  os:              { col: null, dir: 'asc' },
  osFin:           { col: null, dir: 'asc' },
  estoque:         { col: null, dir: 'asc' },
  crm:             { col: null, dir: 'asc' },
  maqServico:      { col: null, dir: 'asc' },
  maqConcluidas:   { col: null, dir: 'asc' },
  relAssist:       { col: 'data', dir: 'asc' },
  relMont:         { col: 'data', dir: 'asc' },
  relVendas:       { col: 'data', dir: 'asc' },
  relAssistG:      { col: 'data', dir: 'asc' },
  relVendasAR:     { col: 'data', dir: 'asc' },
  relAssistAR:     { col: 'data', dir: 'asc' },
  relV:            { col: 'data', dir: 'asc' },
  relA:            { col: 'data', dir: 'asc' },
  relPP:           { col: 'quantidade', dir: 'desc' },
  crmFin:          { col: null,   dir: 'asc'  },
  forn_Krebs:      { col: 'data', dir: 'desc' },
  forn_Rota:       { col: 'data', dir: 'desc' },
  forn_Engecass:   { col: 'data', dir: 'desc' },
  forn_Prodmaster: { col: 'data', dir: 'desc' },
  forn_Cartech:    { col: 'data', dir: 'desc' },
  locacoes:        { col: null, dir: 'asc' },
  finTransacoes:   { col: 'data', dir: 'desc' },
  finPagar:        { col: 'vencimento', dir: 'asc' },
  finReceber:      { col: 'vencimento', dir: 'asc' },
};
let _subtarefasTemp = [];
let tipoRelatorioAtivo = 'comissoes';
let _calendarioSemanaOffset = 0;
let _calMobileDiaOffset = 0;
let _calendarioVisivel = false;

const FORNECEDORES_LISTA = ['Krebs', 'Rota', 'Engecass', 'Prodmaster', 'Cartech'];
let fornecedorAtivoTab = 'Krebs';
let fornFiltros = {};
FORNECEDORES_LISTA.forEach(f => { fornFiltros[f] = { mes: '', tipo: '' }; });

// ── Financeiro — estado ───────────────────────────────────
let finTabAtiva = 'pedidos';
let finFiltrosTransacoes = { mes: '', tipo: '', conta: '', categoria: '', status: '' };
let finFiltrosPagar   = { mes: '', status: '' };
let finFiltrosReceber = { mes: '', status: '' };
let editandoFinContaId  = null;
let editandoFinBeneficiarioId = null;
let editandoFinTransacaoId = null;
let editandoFinPagarId = null;
let editandoFinReceberId = null;
let finFluxoMesAno = '';
let finDreMesAno = '';
let finDreModoPeriodo = 'mes';
let _finPlanoContasSeeded = false;
let _finCategoriaTipoAtual = 'receita';
let _finPagarIdMarcando = null;
let _finReceberIdMarcando = null;

// ── Rastreamento do carregamento inicial ─────────────────
let _pedidosCarregados = false;
let _estoqueCarregado  = false;
let _tarefasCarregado  = false;
let _crmCarregado      = false;
let _locacoesCarregado = false;
let _osCarregado       = false;
let _inicializado      = false;

// ── Inicialização ────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  atualizarDataAtual();
  configurarNavegacao();
  configurarUpload();
  configurarUploadOS();
  configurarFiltros();
  configurarFiltrosProdutos();
  configurarFiltrosOS();

  Storage.init((tipo) => {
    if (tipo === 'pedidos')      _pedidosCarregados = true;
    if (tipo === 'estoque')      _estoqueCarregado  = true;
    if (tipo === 'tarefas')      _tarefasCarregado  = true;
    if (tipo === 'crm')          _crmCarregado      = true;
    if (tipo === 'locacoes')     _locacoesCarregado = true;
    if (tipo === 'ordensServico') _osCarregado      = true;

    if (_pedidosCarregados && _estoqueCarregado && _tarefasCarregado && _crmCarregado && _locacoesCarregado && _osCarregado && !_inicializado) {
      _inicializado = true;
      document.getElementById('loading-overlay').style.display = 'none';
      Storage.migrarItens();           // corrige campos legados no Firestore (fire-and-forget)
      Storage.migrarItensPorUnidade(); // expande itens com quantidade > 1 em linhas individuais
    }

    popularSelectMeses();
    switch (paginaAtual) {
      case 'dashboard':    renderizarDashboard();     break;
      case 'pedidos':      renderizarPedidos();       break;
      case 'assistencia-tecnica': renderizarAssistenciaTecnica(); break;
      case 'produtos':     renderizarProdutos();      break;
      case 'resumo':       renderizarResumo();        break;
      case 'estoque':      renderizarEstoqueUsados(); break;
      case 'tarefas':      renderizarTarefas();       break;
      case 'crm':          renderizarCRM();           break;
      case 'comissoes':    renderizarComissoes();     break;
      case 'relatorios':   renderizarRelatorios();    break;
      case 'fornecedores':     renderizarFornecedores();    break;
      case 'maquinas':         renderizarMaquinas();        break;
      case 'estoque-catalogo': renderizarEstoqueCatalogo(); break;
      case 'locacoes':         renderizarLocacoes();        break;
      case 'financeiro':       renderizarFinanceiro();      break;
    }
  });
});

function atualizarDataAtual() {
  const el = document.getElementById('current-date');
  if (el) {
    el.textContent = new Date().toLocaleDateString('pt-BR', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
  }
}

// ── Navegação ────────────────────────────────────────────
function configurarNavegacao() {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    if (btn.dataset.page) btn.addEventListener('click', () => navegarPara(btn.dataset.page));
  });
}

function toggleMenu() {
  const menu = document.getElementById('side-menu');
  const overlay = document.getElementById('side-overlay');
  const btn = document.getElementById('hamburger-btn');
  if (!menu) return;
  const aberto = menu.classList.toggle('menu-open');
  if (overlay) overlay.classList.toggle('overlay-open', aberto);
  if (btn) btn.innerHTML = aberto ? '&#10005;' : '&#9776;';
}

function fecharMenu() {
  const menu = document.getElementById('side-menu');
  const overlay = document.getElementById('side-overlay');
  const btn = document.getElementById('hamburger-btn');
  if (menu) menu.classList.remove('menu-open');
  if (overlay) overlay.classList.remove('overlay-open');
  if (btn) btn.innerHTML = '&#9776;';
}

function toggleFiltros(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle('filtros-open');
  const btn = el.previousElementSibling;
  if (btn && btn.classList.contains('btn-filtrar')) {
    const aberto = el.classList.contains('filtros-open');
    btn.textContent = aberto ? 'Ocultar Filtros' : 'Filtros';
    btn.innerHTML   = aberto ? 'Ocultar Filtros' : 'Filtros';
  }
}

function navegarPara(pagina) {
  if (!pagina) return;
  paginaAtual = pagina;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  const pageEl = document.getElementById(`page-${pagina}`);
  if (pageEl) pageEl.classList.add('active');
  const btnEl = document.querySelector(`[data-page="${pagina}"]`);
  if (btnEl) btnEl.classList.add('active');

  fecharMenu();

  switch (pagina) {
    case 'dashboard':    renderizarDashboard();     break;
    case 'pedidos':      renderizarPedidos();       break;
    case 'assistencia-tecnica': renderizarAssistenciaTecnica(); break;
    case 'produtos':     renderizarProdutos();      break;
    case 'resumo':       renderizarResumo();        break;
    case 'estoque':      renderizarEstoqueUsados(); break;
    case 'tarefas':      renderizarTarefas();       break;
    case 'crm':          renderizarCRM();           break;
    case 'comissoes':    renderizarComissoes();     break;
    case 'relatorios':   renderizarRelatorios();    break;
    case 'fornecedores':     renderizarFornecedores();    break;
    case 'maquinas':         renderizarMaquinas();        break;
    case 'estoque-catalogo': renderizarEstoqueCatalogo(); break;
    case 'locacoes':         renderizarLocacoes();        break;
    case 'financeiro':       renderizarFinanceiro();      break;
    case 'upload':           resetarUpload();             break;
    case 'upload-os':        resetarUploadOS();           break;
    default:  // abas novas (Bloco 1 em diante): clientes, funcionarios, fila, catalogo, orcamentos...
      if (window.RCM_PAGINAS && typeof RCM_PAGINAS[pagina] === 'function') RCM_PAGINAS[pagina]();
  }
}

function _ativarPagina(pagina) {
  paginaAtual = pagina;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  const pageEl = document.getElementById(`page-${pagina}`);
  if (pageEl) pageEl.classList.add('active');
  const btnEl = document.querySelector(`[data-page="${pagina}"]`);
  if (btnEl) btnEl.classList.add('active');
}

function navegarParaPedidosMes() {
  _ativarPagina('pedidos');
  popularSelectMeses();
  const agora = new Date();
  const mesAtual = `${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()}`;
  const mesEl = document.getElementById('filter-mes');
  if (mesEl) mesEl.value = mesAtual;
  ['filter-status', 'filter-nf', 'filter-cidade', 'filter-fin'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const buscaEl = document.getElementById('filter-busca');
  if (buscaEl) buscaEl.value = '';
  renderizarPedidos();
}

function navegarParaPedidosAbertos() {
  _ativarPagina('pedidos');
  popularSelectMeses();
  const statusEl = document.getElementById('filter-status');
  if (statusEl) statusEl.value = 'aberto';
  ['filter-mes', 'filter-nf', 'filter-cidade', 'filter-fin'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const buscaEl = document.getElementById('filter-busca');
  if (buscaEl) buscaEl.value = '';
  renderizarPedidos();
}

// ═══════════════════════════════════════════════════════════
// CÁLCULO DE STATUS
// ═══════════════════════════════════════════════════════════
function calcularStatusPedido(pedido) {
  const itens = pedido.itens || [];
  if (itens.length === 0) return pedido.status || 'aberto';
  const entregues = itens.filter(it => it.entregue).length;
  if (entregues === 0) return 'aberto';
  if (entregues === itens.length) return 'entregue';
  return 'parcial';
}

function calcularNFPedido(pedido) {
  const itens = pedido.itens || [];
  if (itens.length === 0) return pedido.nfEmitida || false;
  return itens.every(it => it.nfEmitida === true);
}

// ═══════════════════════════════════════════════════════════
// DASHBOARD
// ═══════════════════════════════════════════════════════════
function renderizarDashboard() {
  const pedidos = Storage.getPedidos();
  const agora = new Date();
  const mesAtual = `${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()}`;
  const pedidosMes = pedidos.filter(p => obterMesAno(p.data) === mesAtual);

  const tarefas = Storage.getTarefas();
  const totalPendencias = tarefas.filter(t => t.status !== 'finalizado').length;
  const totalVendidoMes = pedidosMes.reduce((s, p) => s + (Number(p.valorTotal) || 0), 0);
  const pendente = pedidos.reduce((s, p) => {
    const itens = p.itens || [];
    if (itens.length === 0) return s + (calcularStatusPedido(p) !== 'entregue' ? (Number(p.valorTotal) || 0) : 0);
    return s + itens.reduce((sum, it) => sum + (!it.entregue ? (Number(it.valorTotal) || 0) : 0), 0);
  }, 0);
  const recebimentoEntrega = pedidos
    .filter(p => calcularStatusPedido(p) !== 'entregue')
    .reduce((s, p) => {
      const v = typeof p.recebimentoEntrega === 'number'
        ? p.recebimentoEntrega
        : parseBR(p.recebimentoEntrega || '');
      return s + (v || 0);
    }, 0);

  const estoqueUsados = Storage.getEstoqueUsados();
  const valorEstoqueUsados = estoqueUsados
    .filter(i => i.status !== 'vendido')
    .reduce((s, i) => s + (Number(i.valor) || 0), 0);

  const totalClientes = Storage.getClientes().length;

  setText('dash-total-pendencias', totalPendencias);
  setText('dash-total-mes', formatarMoeda(totalVendidoMes));
  setText('dash-pendente-entrega', formatarMoeda(pendente));
  setText('dash-recebimento-entrega', formatarMoeda(recebimentoEntrega));
  setText('dash-estoque-usados', formatarMoeda(valorEstoqueUsados));
  setText('dash-total-crm', totalClientes);

  const ordensOS = Storage.getOrdensServico();
  const osAndamento = ordensOS.filter(o => (o.status || 'em_andamento') === 'em_andamento').length;
  const osAReceber = ordensOS
    .filter(o => o.recebimento !== 'recebido')
    .reduce((s, o) => s + (Number(o.valorTotal) || 0), 0);
  setText('dash-os-andamento', osAndamento);
  setText('dash-os-a-receber', `A receber: ${formatarMoeda(osAReceber)}`);

  const saldoForn = FORNECEDORES_LISTA.reduce((s, f) => s + calcularSaldoFornecedor(f), 0);
  setText('dash-saldo-fornecedores', formatarMoeda(saldoForn));
  if (window.RCM_ESTOQUE) RCM_ESTOQUE.cartao();  // estoque a preço de custo: só aparece com produto contado
  const cardForn = document.getElementById('dash-forn-card');
  if (cardForn) {
    cardForn.classList.toggle('card-green', saldoForn >= 0);
    cardForn.classList.toggle('card-red',   saldoForn < 0);
  }

  const META = 500000;
  const pct = Math.min((totalVendidoMes / META) * 100, 100);
  const container = document.getElementById('dash-meta-container');
  const batida    = document.getElementById('dash-meta-batida');
  if (totalVendidoMes >= META) {
    if (container) container.style.display = 'none';
    if (batida)    batida.style.display = '';
  } else {
    if (container) container.style.display = '';
    if (batida)    batida.style.display = 'none';
    const bar = document.getElementById('dash-meta-bar');
    if (bar) {
      bar.style.width = pct + '%';
      bar.classList.toggle('meta-bar-quase', pct >= 75);
    }
    setText('dash-meta-percent', Math.floor(pct) + '%');
    setText('dash-meta-info', `${formatarMoeda(totalVendidoMes)} de ${formatarMoeda(META)}`);
  }
}

// ═══════════════════════════════════════════════════════════
// PEDIDOS (lista com filtros)
// ═══════════════════════════════════════════════════════════
function configurarFiltros() {
  ['filter-mes', 'filter-status', 'filter-nf', 'filter-fin'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', renderizarPedidos);
  });
  const cidadeEl = document.getElementById('filter-cidade');
  if (cidadeEl) cidadeEl.addEventListener('input', renderizarPedidos);
  const busca = document.getElementById('filter-busca');
  if (busca) {
    busca.addEventListener('input', () => {
      filtros.busca = busca.value.toLowerCase();
      renderizarPedidos();
    });
  }

  const mesFin = document.getElementById('filter-mes-fin');
  if (mesFin) mesFin.addEventListener('change', renderizarPedidosFinalizados);
  const buscaFin = document.getElementById('filter-busca-fin');
  if (buscaFin) buscaFin.addEventListener('input', renderizarPedidosFinalizados);

  document.querySelectorAll('th.sortable').forEach(th => {
    th.addEventListener('click', () => {
      const tabela = th.dataset.table;
      const col    = th.dataset.col;
      if (sortState[tabela].col === col) {
        sortState[tabela].dir = sortState[tabela].dir === 'asc' ? 'desc' : 'asc';
      } else {
        sortState[tabela].col = col;
        sortState[tabela].dir = 'asc';
      }
      if (tabela === 'pedidos')      renderizarPedidos();
      if (tabela === 'pedidosFin')   renderizarPedidosFinalizados();
      if (tabela === 'os' || tabela === 'osFin') renderizarAssistenciaTecnica();
      if (tabela === 'estoque')      renderizarEstoqueUsados();
      if (tabela === 'crm')          renderizarCRM();
      if (tabela === 'crmFin')       renderizarCRM();
      if (tabela === 'maqServico' || tabela === 'maqConcluidas') renderizarMaquinas();
      if (tabela === 'locacoes')    renderizarLocacoes();
    });
  });
}

function aplicarSortHeader(tableId, tabela) {
  const { col, dir } = sortState[tabela];
  document.querySelectorAll(`#${tableId} th.sortable`).forEach(th => {
    th.classList.remove('sort-asc', 'sort-desc');
    if (th.dataset.col === col) th.classList.add(dir === 'asc' ? 'sort-asc' : 'sort-desc');
  });
}

function sortarArray(arr, tabela, getValue) {
  const { col, dir } = sortState[tabela];
  if (!col) return arr;
  return [...arr].sort((a, b) => {
    let va = getValue(a, col);
    let vb = getValue(b, col);
    if (typeof va === 'string') va = va.toLowerCase();
    if (typeof vb === 'string') vb = vb.toLowerCase();
    if (va < vb) return dir === 'asc' ? -1 : 1;
    if (va > vb) return dir === 'asc' ?  1 : -1;
    return 0;
  });
}

function popularSelectMeses() {
  const pedidos = Storage.getPedidos();
  const meses = new Set();
  const agora = new Date();
  meses.add(`${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()}`);
  pedidos.forEach(p => { if (p.data) meses.add(obterMesAno(p.data)); });

  const opcoes = [...meses].sort((a, b) => {
    const [ma, ya] = a.split('/'); const [mb, yb] = b.split('/');
    return (parseInt(yb) * 12 + parseInt(mb)) - (parseInt(ya) * 12 + parseInt(ma));
  });

  const htmlOpts = `<option value="">Todos os meses</option>` +
    opcoes.map(m => `<option value="${m}">${nomeMes(m)}</option>`).join('');

  ['filter-mes', 'filter-mes-fin', 'resumo-mes-select'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      const valorAtual = el.value;
      el.innerHTML = htmlOpts;
      el.value = valorAtual;
    }
  });
}

function renderizarPedidos() {
  popularSelectMeses();
  const mesSel  = document.getElementById('filter-mes')?.value    || '';
  const statusS = document.getElementById('filter-status')?.value || '';
  const nfS     = document.getElementById('filter-nf')?.value     || '';
  const buscaS  = document.getElementById('filter-busca')?.value?.toLowerCase() || '';

  let pedidos = Storage.getPedidos();

  // Pedidos 100% finalizados (entregue + NF emitida) ficam na tabela separada
  pedidos = pedidos.filter(p => !(calcularStatusPedido(p) === 'entregue' && calcularNFPedido(p)));

  if (mesSel)   pedidos = pedidos.filter(p => obterMesAno(p.data) === mesSel);
  if (statusS)  pedidos = pedidos.filter(p => calcularStatusPedido(p) === statusS);
  if (nfS === 'sim') pedidos = pedidos.filter(p => calcularNFPedido(p));
  if (nfS === 'nao') pedidos = pedidos.filter(p => !calcularNFPedido(p));
  pedidos = filtrarEntradaFinanceiro(pedidos);
  if (buscaS)   pedidos = pedidos.filter(p =>
    (p.numeroPedido || '').toLowerCase().includes(buscaS) ||
    (p.numeroSistema || '').toLowerCase().includes(buscaS) ||
    (p.cliente?.nome || '').toLowerCase().includes(buscaS) ||
    (p.cliente?.codigo || '').toLowerCase().includes(buscaS)
  );

  pedidos = sortarArray(pedidos, 'pedidos', (p, col) => {
    if (col === 'numeroPedido')       return p.numeroPedido || '';
    if (col === 'data')               return p.data || '';
    if (col === 'cliente')            return p.cliente?.nome || '';
    if (col === 'cidade')             return p.cidade || '';
    if (col === 'valorTotal')         return p.valorTotal || 0;
    if (col === 'recebimentoEntrega') return p.recebimentoEntrega || 0;
    if (col === 'status')             return calcularStatusPedido(p);
    if (col === 'nf')                 return calcularNFPedido(p) ? 1 : 0;
    if (col === 'entrada')            return temEntrada(p) ? valorEntradaPedido(p) || 0.01 : 0;
    if (col === 'financeiro')         return p.pastaFinanceira ? 1 : 0;
    return '';
  });

  const tbody = document.getElementById('pedidos-tbody');
  const empty = document.getElementById('pedidos-empty');
  const table = document.getElementById('pedidos-table');

  aplicarSortHeader('pedidos-table', 'pedidos');
  if (pedidos.length === 0) {
    table.style.display = 'none';
    empty.style.display = 'block';
    renderizarPedidosFinalizados();
    return;
  }
  table.style.display = '';
  empty.style.display = 'none';

  tbody.innerHTML = pedidos.map(p => {
    const status = calcularStatusPedido(p);
    const nfEmitida = calcularNFPedido(p);
    let rowClass = status === 'entregue' ? 'row-entregue' : status === 'parcial' ? 'row-parcial' : '';
    if (!temEntrada(p)) rowClass += ' row-sem-entrada'; // nenhum pagamento (baixa) registrado
    if (!p.pastaFinanceira) rowClass += ' row-sem-fin';
    return `
    <tr class="${rowClass}">
      <td data-label="Nº Pedido"><strong style="white-space:nowrap">#${RCM.esc(p.numeroPedido || '—')}</strong>${RCM_PED.selo(p)}</td>
      <td data-label="Data">${formatarData(p.data)}</td>
      <td data-label="Cliente">
        <div class="cliente-cell" onclick="verDetalhes('${p.id}')" style="cursor:pointer" title="Ver detalhes do pedido">
          <span class="cliente-nome">${RCM.esc(p.cliente?.nome || '—')}</span>
          ${p.cliente?.codigo ? `<span class="cliente-cod">Cód: ${RCM.esc(p.cliente.codigo)}</span>` : ''}
        </div>
      </td>
      <td data-label="Cidade">${RCM.esc(p.cidade || '—')}</td>
      <td data-label="Valor Total"><strong>${formatarMoeda(p.valorTotal)}</strong></td>
      <td data-label="Status">${badgeStatus(status)}</td>
      <td data-label="NF">${nfEmitida
        ? `<span class="badge badge-nf">NF Emitida<br><small>${formatarData(p.dataNF)}</small></span>`
        : '<span class="badge badge-pendente">Pendente</span>'}</td>
      <td data-label="Financeiro" class="td-check" title="Marque quando o financeiro deste pedido já foi gerado">
        <label class="check-label">
          <input type="checkbox"
            ${p.pastaFinanceira ? 'checked' : ''}
            onchange="togglePastaFinanceira('${p.id}', this.checked)">
          <span class="check-custom check-orange"></span>
        </label>
      </td>
      <td class="acoes">
        <button class="btn-icon btn-info" title="Ver detalhes" onclick="verDetalhes('${p.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg></button>
        ${status !== 'entregue'
          ? `<button class="btn-icon btn-success" title="Marcar todos como Entregue" onclick="marcarEntregue('${p.id}')">&#10003; Entregar</button>`
          : `<button class="btn-icon btn-warning" title="Desfazer Entregue" onclick="desfazerEntregue('${p.id}')">&#8635;</button>`}
        ${!nfEmitida
          ? `<button class="btn-icon btn-nf" title="Marcar NF Emitida" onclick="marcarNF('${p.id}')">NF</button>`
          : `<button class="btn-icon btn-warning-sm" title="Desfazer NF" onclick="desfazerNF('${p.id}')">&#8635; NF</button>`}
        <button class="btn-icon btn-danger" title="Excluir pedido" onclick="deletarPedido('${p.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
      </td>
    </tr>`;
  }).join('');

  renderizarPedidosFinalizados();
}

// ═══════════════════════════════════════════════════════════
// TABELA: PEDIDOS 100% FINALIZADOS
// ═══════════════════════════════════════════════════════════
function renderizarPedidosFinalizados() {
  const mesSel  = document.getElementById('filter-mes')?.value    || '';
  const statusS = document.getElementById('filter-status')?.value || '';
  const nfS     = document.getElementById('filter-nf')?.value     || '';
  const buscaS  = document.getElementById('filter-busca')?.value?.toLowerCase() || '';

  let pedidos = Storage.getPedidos();
  pedidos = pedidos.filter(p => calcularStatusPedido(p) === 'entregue' && calcularNFPedido(p));

  if (mesSel)   pedidos = pedidos.filter(p => obterMesAno(p.data) === mesSel);
  if (statusS)  pedidos = pedidos.filter(p => calcularStatusPedido(p) === statusS);
  if (nfS === 'sim') pedidos = pedidos.filter(p => calcularNFPedido(p));
  if (nfS === 'nao') pedidos = pedidos.filter(p => !calcularNFPedido(p));
  pedidos = filtrarEntradaFinanceiro(pedidos);
  if (buscaS)   pedidos = pedidos.filter(p =>
    (p.numeroPedido || '').toLowerCase().includes(buscaS) ||
    (p.numeroSistema || '').toLowerCase().includes(buscaS) ||
    (p.cliente?.nome || '').toLowerCase().includes(buscaS) ||
    (p.cliente?.codigo || '').toLowerCase().includes(buscaS)
  );

  pedidos = sortarArray(pedidos, 'pedidosFin', (p, col) => {
    if (col === 'numeroPedido')       return p.numeroPedido || '';
    if (col === 'data')               return p.data || '';
    if (col === 'cliente')            return p.cliente?.nome || '';
    if (col === 'cidade')             return p.cidade || '';
    if (col === 'valorTotal')         return p.valorTotal || 0;
    if (col === 'recebimentoEntrega') return p.recebimentoEntrega || 0;
    if (col === 'status')             return calcularStatusPedido(p);
    if (col === 'nf')                 return calcularNFPedido(p) ? 1 : 0;
    if (col === 'entrada')            return temEntrada(p) ? valorEntradaPedido(p) || 0.01 : 0;
    if (col === 'financeiro')         return p.pastaFinanceira ? 1 : 0;
    return '';
  });

  const tbody = document.getElementById('pedidos-fin-tbody');
  const empty = document.getElementById('pedidos-fin-empty');
  const table = document.getElementById('pedidos-fin-table');
  if (!tbody) return;

  aplicarSortHeader('pedidos-fin-table', 'pedidosFin');

  if (pedidos.length === 0) {
    table.style.display = 'none';
    empty.style.display = 'block';
    return;
  }
  table.style.display = '';
  empty.style.display = 'none';

  tbody.innerHTML = pedidos.map(p => {
    const nfEmitida = calcularNFPedido(p);
    return `
    <tr class="${p.pastaFinanceira ? '' : 'row-sem-fin'}${temEntrada(p) ? '' : ' row-sem-entrada'}">
      <td data-label="Nº Pedido"><strong style="white-space:nowrap">#${RCM.esc(p.numeroPedido || '—')}</strong>${RCM_PED.selo(p)}</td>
      <td data-label="Data">${formatarData(p.data)}</td>
      <td data-label="Cliente">
        <div class="cliente-cell" onclick="verDetalhes('${p.id}')" style="cursor:pointer" title="Ver detalhes do pedido">
          <span class="cliente-nome">${RCM.esc(p.cliente?.nome || '—')}</span>
          ${p.cliente?.codigo ? `<span class="cliente-cod">Cód: ${RCM.esc(p.cliente.codigo)}</span>` : ''}
        </div>
      </td>
      <td data-label="Cidade">${RCM.esc(p.cidade || '—')}</td>
      <td data-label="Valor Total"><strong>${formatarMoeda(p.valorTotal)}</strong></td>
      <td data-label="Status">${badgeStatus('entregue')}</td>
      <td data-label="NF">${nfEmitida
        ? `<span class="badge badge-nf">NF Emitida<br><small>${formatarData(p.dataNF)}</small></span>`
        : '<span class="badge badge-pendente">Pendente</span>'}</td>
      <td data-label="Financeiro" class="td-check" title="Marque quando o financeiro deste pedido já foi gerado">
        <label class="check-label">
          <input type="checkbox"
            ${p.pastaFinanceira ? 'checked' : ''}
            onchange="togglePastaFinanceira('${p.id}', this.checked)">
          <span class="check-custom check-orange"></span>
        </label>
      </td>
      <td class="acoes">
        <button class="btn-icon btn-info" title="Ver detalhes" onclick="verDetalhes('${p.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg></button>
        <button class="btn-icon btn-reabrir" title="Voltar para tabela principal (desfaz NF)" onclick="voltarParaPrincipal('${p.id}')">&#8635; Reabrir</button>
        <button class="btn-icon btn-danger" title="Excluir pedido" onclick="deletarPedido('${p.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
      </td>
    </tr>`;
  }).join('');
}

async function voltarParaPrincipal(id) {
  if (!confirmar('Isso vai remover a marcação de NF Emitida deste pedido e devolvê-lo à tabela principal. Confirmar?')) return;
  const p = Storage.getPedido(id);
  if (!p) return;
  (p.itens || []).forEach(it => { it.nfEmitida = false; });
  p.nfEmitida = false;
  p.dataNF = null;
  try {
    await Storage.savePedido(p);
    mostrarToast('Pedido retornado à tabela principal.', 'info');
    renderizarPedidos();
    renderizarDashboard();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

// ── Entrada (sinal) e financeiro gerado ────────────────────
// Entrada = soma das baixas do pedido (aba Financeiro > Pedidos a Receber).
// entradaPaga: pedidos antigos marcados como "com entrada" sem valor informado.
// pastaFinanceira: financeiro do pedido já foi gerado.
function valorEntradaPedido(p) {
  return totalBaixasPedido(p) || Number(p.valorEntrada) || 0;
}

function temEntrada(p) {
  return valorEntradaPedido(p) > 0 || p.entradaPaga === true;
}

function _normCidade(c) {
  return (c || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function _semAcento(t) {
  return (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function _popularFiltroCidade() {
  const dl = document.getElementById('lista-cidades-filtro');
  if (!dl) return;
  const cidades = [...new Set(Storage.getPedidos().map(p => _normCidade(p.cidade)).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const html = cidades.map(c => `<option value="${esc(c)}"></option>`).join('');
  if (dl.dataset.opts !== html) { dl.innerHTML = html; dl.dataset.opts = html; }
}

function filtrarEntradaFinanceiro(pedidos) {
  _popularFiltroCidade();
  const cidS = _semAcento(_normCidade(document.getElementById('filter-cidade')?.value));
  const finS = document.getElementById('filter-fin')?.value     || '';
  if (cidS) pedidos = pedidos.filter(p => _semAcento(_normCidade(p.cidade)).includes(cidS));
  if (finS === 'sim') pedidos = pedidos.filter(p => p.pastaFinanceira);
  if (finS === 'nao') pedidos = pedidos.filter(p => !p.pastaFinanceira);
  return pedidos;
}

function celulaEntrada(p) {
  const v = valorEntradaPedido(p);
  let html;
  if (v > 0) {
    const falta = Math.max(0, (Number(p.valorTotal) || 0) - v);
    html = `<span class="badge badge-entrada-ok">${formatarMoeda(v)}</span>` +
      (falta > 0.009 ? `<small class="entrada-falta">falta ${formatarMoeda(falta)}</small>` : '');
  } else if (p.entradaPaga) {
    html = '<span class="badge badge-entrada-ok">Paga</span>';
  } else {
    html = '<span class="badge badge-entrada-sem">100% na entrega</span>';
  }
  return `<button type="button" class="entrada-cell" title="Clique para dar baixa / ver pagamentos" onclick="event.stopPropagation();abrirBaixasPedido('${p.id}')">${html}</button>`;
}

async function togglePastaFinanceira(id, checked) {
  const p = Storage.getPedido(id);
  if (!p) return;
  p.pastaFinanceira = checked;
  try {
    await Storage.savePedido(p);
    renderizarPedidos();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

function limparFiltros() {
  ['filter-mes', 'filter-status', 'filter-nf', 'filter-cidade', 'filter-fin'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const b = document.getElementById('filter-busca');
  if (b) b.value = '';
  filtros = { mes: '', status: '', nf: '', busca: '' };
  renderizarPedidos();
}

// ═══════════════════════════════════════════════════════════
// AÇÕES DE PEDIDO (nível de pedido — afetam todos os itens)
// ═══════════════════════════════════════════════════════════
async function marcarEntregue(id) {
  if (!confirmar('Confirma marcar TODOS os itens deste pedido como ENTREGUES?')) return;
  const p = Storage.getPedido(id);
  if (!p) return;
  (p.itens || []).forEach(it => { it.entregue = true; });
  p.status = 'entregue';
  p.dataEntrega = RCM.hoje();
  try {
    await Storage.savePedido(p);
    mostrarToast('Pedido marcado como Entregue!', 'success');
    if (window.RCM_ESTOQUE) RCM_ESTOQUE.aposEntrega(p);
    renderizarPedidos();
    renderizarDashboard();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

async function desfazerEntregue(id) {
  if (!confirmar('Desfazer entrega de TODOS os itens deste pedido?')) return;
  const p = Storage.getPedido(id);
  if (!p) return;
  (p.itens || []).forEach(it => { it.entregue = false; });
  p.status = 'aberto';
  p.dataEntrega = null;
  try {
    await Storage.savePedido(p);
    mostrarToast('Pedido voltou para Em Aberto.', 'info');
    if (window.RCM_ESTOQUE) RCM_ESTOQUE.aposEntrega(p);
    renderizarPedidos();
    renderizarDashboard();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

async function marcarNF(id) {
  if (!confirmar('Confirma marcar Nota Fiscal como EMITIDA para todos os itens?')) return;
  const p = Storage.getPedido(id);
  if (!p) return;
  (p.itens || []).forEach(it => { it.nfEmitida = true; });
  p.nfEmitida = true;
  p.dataNF = RCM.hoje();
  try {
    await Storage.savePedido(p);
    mostrarToast('NF marcada como Emitida!', 'success');
    renderizarPedidos();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

async function desfazerNF(id) {
  if (!confirmar('Desfazer a marcação de NF emitida?')) return;
  const p = Storage.getPedido(id);
  if (!p) return;
  (p.itens || []).forEach(it => { it.nfEmitida = false; });
  p.nfEmitida = false;
  p.dataNF = null;
  try {
    await Storage.savePedido(p);
    mostrarToast('Marcação de NF removida.', 'info');
    renderizarPedidos();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

async function deletarPedido(id) {
  const p = Storage.getPedido(id);
  if (!p) return;
  if (!confirmar(`Excluir permanentemente o pedido #${p.numeroPedido || id}?\n${RCM_PED.avisoExcluir(p)}Esta ação não pode ser desfeita.`)) return;
  try {
    // Primeiro o pedido: se o banco recusar (robô levando ao Syndata), a comissão dele continua.
    await Storage.deletePedido(id);
    const vendaVinculada = Storage.getVendas().find(v => v.pedidoId === id);
    if (vendaVinculada) await Storage.deleteVenda(vendaVinculada.id);
    mostrarToast('Pedido excluído.', 'warning');
    fecharModal();
    renderizarPedidos();
    renderizarDashboard();
  } catch (e) {
    mostrarToast('Erro ao excluir: ' + e.message, 'error');
  }
}

// ═══════════════════════════════════════════════════════════
// AÇÕES DE ITEM (nível individual — aba Produtos)
// ═══════════════════════════════════════════════════════════
async function marcarItemEntregue(pedidoId, itemIdx, valor) {
  const p = Storage.getPedido(pedidoId);
  if (!p || !p.itens || p.itens[itemIdx] === undefined) return;
  const it = p.itens[itemIdx];

  p.itens[itemIdx].entregue = valor;
  const novoStatus = calcularStatusPedido(p);
  p.status = novoStatus;
  if (novoStatus === 'entregue' && !p.dataEntrega) {
    p.dataEntrega = RCM.hoje();
  } else if (novoStatus !== 'entregue') {
    p.dataEntrega = null;
  }

  try {
    await Storage.savePedido(p);

    // A baixa do estoque é feita pelo banco (gatilho estoque_do_pedido), só em produto já contado.
    mostrarToast(valor ? 'Item marcado como entregue.' : 'Entrega do item desfeita.', valor ? 'success' : 'info');
    if (window.RCM_ESTOQUE) RCM_ESTOQUE.aposEntrega({ itens: [it] });

    renderizarProdutos();
    renderizarDashboard();
    if (paginaAtual === 'pedidos') renderizarPedidos();
    if (paginaAtual === 'estoque-catalogo') renderizarEstoqueCatalogo();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

async function marcarItemNF(pedidoId, itemIdx, valor) {
  const p = Storage.getPedido(pedidoId);
  if (!p || !p.itens || p.itens[itemIdx] === undefined) return;
  p.itens[itemIdx].nfEmitida = valor;
  p.nfEmitida = calcularNFPedido(p);
  if (p.nfEmitida && !p.dataNF) {
    p.dataNF = RCM.hoje();
  } else if (!p.nfEmitida) {
    p.dataNF = null;
  }
  try {
    await Storage.savePedido(p);
    mostrarToast(valor ? 'NF marcada para o item.' : 'NF do item desfeita.', valor ? 'success' : 'info');
    renderizarProdutos();
    if (paginaAtual === 'pedidos') renderizarPedidos();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

// ═══════════════════════════════════════════════════════════
// PRODUTOS (itens com entrega pendente)
// ═══════════════════════════════════════════════════════════
const _produtosSort = { col: null, asc: true };
const _rpSort = { col: 'quantidade', asc: false };

const STATUS_COMPRA_OPCOES = ['', 'Em Estoque', 'Pedido Feito', 'Falta Pedir', 'Em Trânsito'];

function configurarFiltrosProdutos() {
  ['prod-filter-mes', 'prod-filter-status-compra', 'prod-filter-entregue', 'prod-filter-nf'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', renderizarProdutos);
  });
  ['prod-filter-cliente', 'prod-filter-descricao'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', renderizarProdutos);
  });
}

function popularSelectMesesProdutos() {
  const pedidos = Storage.getPedidos();
  const meses = new Set();
  const agora = new Date();
  meses.add(`${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()}`);
  pedidos.forEach(p => { if (p.data) meses.add(obterMesAno(p.data)); });
  const opcoes = [...meses].sort((a, b) => {
    const [ma, ya] = a.split('/'); const [mb, yb] = b.split('/');
    return (parseInt(yb) * 12 + parseInt(mb)) - (parseInt(ya) * 12 + parseInt(ma));
  });
  const el = document.getElementById('prod-filter-mes');
  if (el) el.innerHTML = `<option value="">Todos os meses</option>` +
    opcoes.map(m => `<option value="${m}">${nomeMes(m)}</option>`).join('');
}

function limparFiltrosProdutos() {
  ['prod-filter-mes', 'prod-filter-status-compra', 'prod-filter-entregue', 'prod-filter-nf'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  ['prod-filter-cliente', 'prod-filter-descricao'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  renderizarProdutos();
}

function ordenarProdutos(col) {
  if (_produtosSort.col === col) {
    _produtosSort.asc = !_produtosSort.asc;
  } else {
    _produtosSort.col = col;
    _produtosSort.asc = true;
  }
  renderizarProdutos();
}

function _produtosValorOrdenacao(linha, col) {
  const { p, it } = linha;
  switch (col) {
    case 'numeroPedido': return p.numeroPedido || '';
    case 'data':         return p.data || '';
    case 'cliente':      return (p.cliente?.nome || '').toLowerCase();
    case 'cidade':       return (p.cidade || '').toLowerCase();
    case 'codigo':       return (it.codigo || '').toLowerCase();
    case 'descricao':    return (it.descricao || '').toLowerCase();
    case 'quantidade':   return it.quantidade || 0;
    case 'pendente':     return !it.entregue ? (Number(it.quantidade) || 0) : 0;
    case 'statusCompra': return STATUS_COMPRA_OPCOES.indexOf(it.statusCompra || '') ;
    case 'entregue':     return it.entregue ? 1 : 0;
    case 'nfEmitida':    return it.nfEmitida ? 1 : 0;
    default:             return '';
  }
}

function renderizarProdutos() {
  renderizarResumoProdutos();
  popularSelectMesesProdutos();
  const pedidos = Storage.getPedidos();
  const tbody = document.getElementById('produtos-tbody');
  const empty = document.getElementById('produtos-empty');
  const table = document.getElementById('produtos-table');
  const counter = document.getElementById('produtos-count');

  const mesSel       = document.getElementById('prod-filter-mes')?.value          || '';
  const clienteSel   = document.getElementById('prod-filter-cliente')?.value?.toLowerCase().trim() || '';
  const statusSel    = document.getElementById('prod-filter-status-compra')?.value || '';
  const descricaoSel = document.getElementById('prod-filter-descricao')?.value?.toLowerCase().trim() || '';
  const entregueSel  = document.getElementById('prod-filter-entregue')?.value      || '';
  const nfSel        = document.getElementById('prod-filter-nf')?.value            || '';

  const linhas = [];
  pedidos.forEach(p => {
    if (mesSel && obterMesAno(p.data) !== mesSel) return;
    if (clienteSel && !(
      (p.cliente?.nome || '').toLowerCase().includes(clienteSel) ||
      (p.numeroPedido || '').toLowerCase().includes(clienteSel)
    )) return;
    (p.itens || []).forEach((it, idx) => {
      if (it.entregue && it.nfEmitida) return;
      if (statusSel && (it.statusCompra || '') !== statusSel) return;
      if (descricaoSel && !(it.descricao || '').toLowerCase().includes(descricaoSel)) return;
      if (entregueSel === 'sim' && !it.entregue) return;
      if (entregueSel === 'nao' && it.entregue) return;
      if (nfSel === 'sim' && !it.nfEmitida) return;
      if (nfSel === 'nao' && it.nfEmitida) return;
      linhas.push({ p, it, idx });
    });
  });

  if (_produtosSort.col) {
    linhas.sort((a, b) => {
      const va = _produtosValorOrdenacao(a, _produtosSort.col);
      const vb = _produtosValorOrdenacao(b, _produtosSort.col);
      const cmp = typeof va === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), 'pt-BR', { numeric: true });
      return _produtosSort.asc ? cmp : -cmp;
    });
  }

  ['numeroPedido','data','cliente','cidade','codigo','descricao','quantidade','pendente','statusCompra','entregue','nfEmitida'].forEach(c => {
    const el = document.getElementById(`sort-arrow-${c}`);
    if (!el) return;
    if (_produtosSort.col !== c) { el.textContent = ''; return; }
    el.textContent = _produtosSort.asc ? ' ▲' : ' ▼';
  });

  if (counter) counter.textContent = linhas.length > 0
    ? `${linhas.length} item(s) pendente(s)`
    : '';

  if (linhas.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
    return;
  }
  if (table) table.style.display = '';
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = linhas.map(({ p, it, idx }) => {
    const statusSel = it.statusCompra || '';
    const faltaPedir = statusSel === 'Falta Pedir';
    const opcoesHtml = STATUS_COMPRA_OPCOES.map(o =>
      `<option value="${o}" ${statusSel === o ? 'selected' : ''}>${o || '—'}</option>`
    ).join('');
    return `
    <tr${faltaPedir ? ' class="row-falta-pedir"' : ''}>
      <td data-label="Nº Pedido"><strong>#${RCM.esc(p.numeroPedido || '—')}</strong></td>
      <td data-label="Data">${formatarData(p.data)}</td>
      <td data-label="Cliente">${RCM.esc(p.cliente?.nome || '—')}</td>
      <td data-label="Cidade">${RCM.esc(p.cidade || '—')}</td>
      <td data-label="Código">${RCM.esc(it.codigo || '—')}</td>
      <td data-label="Descrição">${RCM.esc(it.descricao || '—')}</td>
      <td data-label="Qtde" class="td-num">${it.quantidade} ${it.unidade || 'UN'}</td>
      <td data-label="Pendente" class="td-num td-pendente">${!it.entregue ? it.quantidade : 0} ${it.unidade || 'UN'}</td>
      <td data-label="Status Compra">
        <select class="select-status-compra${faltaPedir ? ' select-falta-pedir' : ''}" onchange="salvarStatusCompra('${p.id}', ${idx}, this.value)">
          ${opcoesHtml}
        </select>
      </td>
      <td data-label="Entregue" class="td-check">
        <label class="check-label">
          <input type="checkbox"
            ${it.entregue ? 'checked' : ''}
            onchange="marcarItemEntregue('${p.id}', ${idx}, this.checked)">
          <span class="check-custom check-green"></span>
        </label>
      </td>
      <td data-label="NF Emitida" class="td-check">
        <label class="check-label">
          <input type="checkbox"
            ${it.nfEmitida ? 'checked' : ''}
            onchange="marcarItemNF('${p.id}', ${idx}, this.checked)">
          <span class="check-custom check-purple"></span>
        </label>
      </td>
    </tr>`;
  }).join('');
}

function toggleResumoProdutos() {
  const body = document.getElementById('resumo-produto-body');
  const btn  = document.getElementById('resumo-produto-toggle-btn');
  if (!body) return;
  const aberto = body.style.display === 'none';
  body.style.display = aberto ? '' : 'none';
  if (btn) btn.textContent = aberto ? '▲ Ocultar' : '▼ Mostrar';
}

function ordenarResumoProdutos(col) {
  if (_rpSort.col === col) {
    _rpSort.asc = !_rpSort.asc;
  } else {
    _rpSort.col = col;
    _rpSort.asc = !(col === 'quantidade' || col === 'valor');
  }
  renderizarResumoProdutos();
}

function renderizarResumoProdutos() {
  const tbody = document.getElementById('resumo-produto-tbody');
  const empty = document.getElementById('resumo-produto-empty');
  const table = document.getElementById('resumo-produto-table');
  const badge = document.getElementById('resumo-produto-badge');
  if (!tbody) return;

  const mapa = new Map();
  Storage.getPedidos().forEach(p => {
    (p.itens || []).forEach(it => {
      if (it.entregue) return;
      const cod = it.codigo || '';
      if (!mapa.has(cod)) {
        mapa.set(cod, { codigo: it.codigo || '—', descricao: it.descricao || '—', quantidade: 0, valor: 0 });
      }
      const g = mapa.get(cod);
      g.quantidade += (Number(it.quantidade) || 0);
      g.valor      += (Number(it.valorTotal) || 0);
    });
  });

  let grupos = [...mapa.values()];

  grupos.sort((a, b) => {
    const va = a[_rpSort.col] ?? '';
    const vb = b[_rpSort.col] ?? '';
    const cmp = typeof va === 'number'
      ? va - vb
      : String(va).localeCompare(String(vb), 'pt-BR', { numeric: true });
    return _rpSort.asc ? cmp : -cmp;
  });

  ['codigo', 'descricao', 'quantidade', 'valor'].forEach(c => {
    const el = document.getElementById(`rp-sort-${c}`);
    if (!el) return;
    el.textContent = _rpSort.col === c ? (_rpSort.asc ? ' ▲' : ' ▼') : '';
  });

  if (badge) badge.textContent = grupos.length > 0 ? `${grupos.length} produto(s)` : '';

  const totalQtd   = grupos.reduce((s, g) => s + g.quantidade, 0);
  const totalValor = grupos.reduce((s, g) => s + g.valor, 0);
  const tfoot      = document.getElementById('resumo-produto-tfoot');

  if (grupos.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
    tbody.innerHTML = '';
    if (tfoot) tfoot.innerHTML = '';
    return;
  }
  if (table) table.style.display = '';
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = grupos.map(g => `
    <tr>
      <td data-label="Código"><strong>${esc(g.codigo)}</strong></td>
      <td data-label="Descrição">${esc(g.descricao)}</td>
      <td data-label="Qtde Pendente" class="td-num"><strong>${g.quantidade}</strong></td>
      <td data-label="Valor Total" class="td-num">${formatarMoeda(g.valor)}</td>
    </tr>`).join('');

  if (tfoot) tfoot.innerHTML = `
    <tr>
      <td colspan="2" data-label="Total"><strong>TOTAL</strong></td>
      <td class="td-num" data-label="Qtde Total"><strong>${totalQtd}</strong></td>
      <td class="td-num" data-label="Valor Total"><strong>${formatarMoeda(totalValor)}</strong></td>
    </tr>`;
}

async function salvarStatusCompra(pedidoId, itemIdx, valor) {
  const p = Storage.getPedido(pedidoId);
  if (!p || !p.itens || p.itens[itemIdx] === undefined) return;
  p.itens[itemIdx].statusCompra = valor;
  try {
    await Storage.savePedido(p);
  } catch (e) {
    mostrarToast('Erro ao salvar status: ' + e.message, 'error');
  }
}

// ═══════════════════════════════════════════════════════════
// MODAL DE DETALHES
// ═══════════════════════════════════════════════════════════
function verDetalhes(id) {
  const p = Storage.getPedido(id);
  if (!p) return;
  const status = calcularStatusPedido(p);
  const nfEmitida = calcularNFPedido(p);

  const itensHTML = (p.itens || []).length > 0
    ? `<table class="data-table itens-modal">
        <thead><tr>
          <th>Código</th><th>Descrição</th><th>Marca</th>
          <th>Qtde</th><th>UN</th><th>Vr Unit</th><th>Total</th>
          <th>Entregue</th><th>NF</th>
        </tr></thead>
        <tbody>
          ${p.itens.map(it => `
            <tr>
              <td>${RCM.esc(it.codigo || '—')}</td>
              <td>${RCM.esc(it.descricao || '—')}</td>
              <td>${RCM.esc(it.marca || '—')}</td>
              <td>${(Number(it.quantidade) || 0).toLocaleString('pt-BR')}</td>
              <td>${RCM.esc(it.unidade || 'UN')}</td>
              <td>${formatarMoeda(it.valorUnitario)}</td>
              <td><strong>${formatarMoeda(it.valorTotal)}</strong></td>
              <td>${it.entregue ? '<span class="badge badge-entregue">Sim</span>' : '<span class="badge badge-pendente">Não</span>'}</td>
              <td>${it.nfEmitida ? '<span class="badge badge-nf">Sim</span>' : '<span class="badge badge-pendente">Não</span>'}</td>
            </tr>`).join('')}
        </tbody>
      </table>`
    : '<p class="empty-state">Nenhum item registrado.</p>';

  const corpo = `
    <div class="modal-info-grid">
      <div class="info-item"><span class="info-label">Nº Pedido</span><span class="info-value">#${RCM.esc(p.numeroPedido || '—')}</span></div>
      <div class="info-item"><span class="info-label">Data</span><span class="info-value">${formatarData(p.data)}</span></div>
      <div class="info-item"><span class="info-label">Cliente</span><span class="info-value">${RCM.esc(p.cliente?.nome || '—')}</span></div>
      <div class="info-item"><span class="info-label">Cód. Cliente</span><span class="info-value">${RCM.esc(p.cliente?.codigo || '—')}</span></div>
      ${p.cliente?.cnpj ? `<div class="info-item"><span class="info-label">CNPJ</span><span class="info-value">${RCM.esc(p.cliente.cnpj)}</span></div>` : ''}
      <div class="info-item"><span class="info-label">Recebimento na Entrega</span><span class="info-value">${formatarRecebimento(p.recebimentoEntrega)}</span></div>
      <div class="info-item"><span class="info-label">Valor Total</span><span class="info-value valor-destaque">${formatarMoeda(p.valorTotal)}</span></div>
      <div class="info-item"><span class="info-label">Entrada</span><span class="info-value">${celulaEntrada(p)}</span></div>
      <div class="info-item"><span class="info-label">Financeiro</span><span class="info-value">${p.pastaFinanceira ? '<span class="badge badge-entregue">Gerado</span>' : '<span class="badge badge-receb-aberto">Não gerado</span>'}</span></div>
      <div class="info-item"><span class="info-label">Status</span><span class="info-value">${badgeStatus(status)}${p.dataEntrega ? ` <small>(${formatarData(p.dataEntrega)})</small>` : ''}</span></div>
      <div class="info-item"><span class="info-label">Nota Fiscal</span><span class="info-value">${nfEmitida ? `<span class="badge badge-nf">Emitida em ${formatarData(p.dataNF)}</span>` : '<span class="badge badge-pendente">Pendente</span>'}${RCM_NOTAS.numero(p)}</span></div>
    </div>
    ${RCM_PED.info(p)}
    <h3 style="margin:20px 0 10px">Itens do Pedido (${(p.itens||[]).length})</h3>
    ${itensHTML}`;

  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Fechar</button>
    ${RCM_PED.botoes(p)}
    <button class="btn-edit" onclick="habilitarEdicaoPedido('${p.id}')">Editar Pedido</button>
    ${status !== 'entregue'
      ? `<button class="btn-success" onclick="fecharModal();marcarEntregue('${p.id}')">&#10003; Marcar Entregue</button>`
      : ''}
    ${RCM_NOTAS.botao(p)}
    ${!nfEmitida
      ? `<button class="btn-nf" onclick="fecharModal();marcarNF('${p.id}')">Marcar NF Emitida</button>`
      : ''}
    <button class="btn-danger" onclick="deletarPedido('${p.id}')">Excluir</button>`;

  abrirModal(`Pedido #${p.numeroPedido || id}`, corpo, rodape);
  RCM_PED.aoAbrir(p);
}

function abrirModal(titulo, corpo, rodape) {
  document.getElementById('modal-title').textContent = titulo;
  document.getElementById('modal-body').innerHTML = corpo;
  document.getElementById('modal-footer').innerHTML = rodape;
  document.getElementById('modal-overlay').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function fecharModal() {
  document.getElementById('modal-overlay').style.display = 'none';
  document.body.style.overflow = '';
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('modal-overlay')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('modal-overlay')) fecharModal();
  });
});

// ═══════════════════════════════════════════════════════════
// EDIÇÃO DE PEDIDO (modo edição no modal)
// ═══════════════════════════════════════════════════════════
function habilitarEdicaoPedido(id) {
  const p = Storage.getPedido(id);
  if (!p) return;
  editandoPedidoId = id;
  itensEdicaoTemp = (p.itens || []).map(it => ({ ...it }));
  // Desconto, frete ou acréscimo: a diferença entre o total do pedido e a soma dos itens. Vale para o total continuar certo.
  ajusteEdicaoPedido = itensEdicaoTemp.length && Number(p.valorTotal) > 0
    ? Math.round((Number(p.valorTotal) - somaItensEdicao()) * 100) / 100 : 0;
  // Pedido antigo com total maior que os itens: pode ser frete ou item que não foi lido do PDF. Não soma sozinho.
  const sobraAntiga = p.origem !== 'sistema' && ajusteEdicaoPedido > 0 ? ajusteEdicaoPedido : 0;
  if (sobraAntiga) ajusteEdicaoPedido = 0;
  // Pedido do sistema com cliente do cadastro: o cliente muda no orçamento (o robô leva pelo código, não pelo nome).
  const clienteFixo = p.origem === 'sistema' && p.cliente?.codigo ? 'readonly style="background:var(--bg)"' : '';

  const recVal = typeof p.recebimentoEntrega === 'number'
    ? (p.recebimentoEntrega > 0 ? formatarMoedaInput(p.recebimentoEntrega) : '')
    : (p.recebimentoEntrega || '');

  const corpo = `
    <div class="modal-info-grid" style="margin-bottom:16px">
      <div class="info-item"><span class="info-label">Nº Pedido</span><span class="info-value">#${esc(p.numeroPedido || '—')}</span></div>
      <div class="info-item">
        <label class="edit-label" style="margin-bottom:4px;display:block">Data</label>
        <input type="date" id="edit-data" class="edit-input" value="${esc((p.data || '').slice(0, 10))}">
      </div>
      <div class="info-item" style="grid-column:1/-1">
        <label class="edit-label" style="margin-bottom:4px;display:block">Nome do Cliente</label>
        <input type="text" id="edit-cliente-nome" class="edit-input" value="${esc(p.cliente?.nome || '')}" placeholder="Nome do cliente" ${clienteFixo}>
        ${clienteFixo ? '<small style="color:var(--text-light)">Para trocar o cliente: exclua o pedido, mude no orçamento e gere de novo.</small>' : ''}
      </div>
      <div class="info-item">
        <label class="edit-label" style="margin-bottom:4px;display:block">CNPJ do Cliente</label>
        <input type="text" id="edit-cliente-cnpj" class="edit-input" value="${esc(p.cliente?.cnpj || '')}" placeholder="Ex: 51.935.398/0001-99" ${clienteFixo}>
      </div>
      <div class="info-item">
        <label class="edit-label" style="margin-bottom:4px;display:block">Cidade</label>
        <input type="text" id="edit-cidade" class="edit-input" value="${esc(p.cidade || '')}" placeholder="Ex: CANARANA - MT">
      </div>
      <div class="info-item"><span class="info-label">Status</span><span class="info-value">${badgeStatus(calcularStatusPedido(p))}</span></div>
    </div>
    <div class="edit-fields-row">
      <div class="form-group">
        <label class="edit-label">Recebimento na Entrega (R$)</label>
        <input type="text" id="edit-recebimento" class="edit-input"
          value="${esc(recVal)}" placeholder="Ex: 8.000,00">
      </div>
      <div class="form-group">
        <label class="edit-label">Valor Total Líquido (R$)
          <small style="font-weight:400;color:var(--text-light)">${ajusteEdicaoPedido
            ? `(itens ${ajusteEdicaoPedido < 0 ? 'menos' : 'mais'} ${formatarMoeda(Math.abs(ajusteEdicaoPedido))} de ${ajusteEdicaoPedido < 0 ? 'desconto' : 'frete ou acréscimo'})`
            : sobraAntiga ? `(os itens somam ${formatarMoeda(somaItensEdicao())}: a diferença é frete ou item que faltou? Confira o total)`
            : '(acompanha os itens; dá para digitar outro valor)'}</small>
        </label>
        <input type="text" id="edit-valor-total" class="edit-input"
          value="${formatarMoedaInput(Number(p.valorTotal) || 0)}" placeholder="Ex: 12.500,00">
      </div>
    </div>
    <div class="itens-section" style="margin-top:16px;padding:16px">
      <div class="itens-header">
        <h3>Itens do Pedido</h3>
        <button class="btn-secondary" onclick="adicionarItemEdicao()">&#43; Adicionar Item</button>
      </div>
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>Código</th><th>Descrição</th><th>Marca</th>
              <th>Qtde</th><th>UN</th><th>Vr Unit</th><th>Total Item</th><th></th>
            </tr>
          </thead>
          <tbody id="itens-edicao-tbody"></tbody>
        </table>
      </div>
    </div>
    <div class="montagem-row" style="margin-top:16px;padding:12px 16px;background:var(--bg);border-radius:var(--radius);border:1px solid var(--border)">
      <label class="montagem-checkbox-label">
        <input type="checkbox" id="edit-agendar-montagem" onchange="toggleCampoMontagemEdit()">
        Agendar Montagem
      </label>
      <div id="edit-montagem-wrapper" class="form-group montagem-data-group" style="display:none">
        <label class="edit-label">Data da Montagem *</label>
        <input type="date" id="edit-data-montagem" class="edit-input">
      </div>
    </div>`;

  const rodape = `
    <button class="btn-secondary" onclick="verDetalhes('${id}')">&#8592; Cancelar</button>
    <button class="btn-primary" onclick="salvarEdicaoPedido('${id}')">Salvar Alterações</button>`;

  document.getElementById('modal-title').textContent = `Editando Pedido #${p.numeroPedido || id}`;
  document.getElementById('modal-body').innerHTML = corpo;
  document.getElementById('modal-footer').innerHTML = rodape;
  renderizarItensEdicao();
}

function renderizarItensEdicao() {
  const tbody = document.getElementById('itens-edicao-tbody');
  if (!tbody) return;
  if (itensEdicaoTemp.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state" style="padding:14px">
      Nenhum item. Clique em "+ Adicionar Item".
    </td></tr>`;
    return;
  }
  tbody.innerHTML = itensEdicaoTemp.map((it, idx) => `
    <tr>
      <td><input class="input-sm" value="${esc(it.codigo||'')}" onchange="atualizarItemEdicao(${idx},'codigo',this.value)" placeholder="Código"></td>
      <td><input class="input-sm input-desc" value="${esc(it.descricao||'')}" onchange="atualizarItemEdicao(${idx},'descricao',this.value)" placeholder="Descrição"></td>
      <td><input class="input-sm" value="${esc(it.marca||'')}" onchange="atualizarItemEdicao(${idx},'marca',this.value)" placeholder="Marca"></td>
      <td><input class="input-sm input-num" type="number" min="1" step="1" value="${it.quantidade||0}" onchange="atualizarItemEdicao(${idx},'quantidade',lerQuantidade(this));recalcularItemEdicao(${idx})"></td>
      <td><input class="input-sm input-un" value="${esc(it.unidade||'UN')}" onchange="atualizarItemEdicao(${idx},'unidade',this.value)"></td>
      <td><input class="input-sm input-num" value="${formatarMoedaInput(Number(it.valorUnitario) || 0)}" onchange="atualizarItemEdicao(${idx},'valorUnitario',parseBR(this.value));recalcularItemEdicao(${idx})"></td>
      <td><input class="input-sm input-num" value="${formatarMoedaInput(Number(it.valorTotal) || 0)}" onchange="mudarTotalItemEdicao(${idx},parseBR(this.value))"></td>
      <td><button class="btn-icon btn-danger-sm" onclick="removerItemEdicao(${idx})" title="Remover">✕</button></td>
    </tr>`).join('');
}

function atualizarItemEdicao(idx, campo, valor) {
  if (itensEdicaoTemp[idx]) itensEdicaoTemp[idx][campo] = valor;
}

function recalcularItemEdicao(idx) {
  const it = itensEdicaoTemp[idx];
  if (it && it.quantidade && it.valorUnitario) {
    it.valorTotal = Math.round(it.quantidade * it.valorUnitario * 100 + 1e-6) / 100;
    renderizarItensEdicao();
    atualizarTotalEdicao();
  }
}

// Pedido do sistema: quantidade x unitário tem de dar o total do item (é o que o PDF mostra e o robô confere).
function mudarTotalItemEdicao(idx, valor) {
  atualizarItemEdicao(idx, 'valorTotal', valor);
  const it = itensEdicaoTemp[idx], qtd = Number(it?.quantidade) || 0;
  if (it && qtd && valor > 0 && Storage.getPedido(editandoPedidoId)?.origem === 'sistema') {
    const unit = Math.round(valor / qtd * 100) / 100;
    if (Math.round(unit * qtd * 100 + 1e-6) === Math.round(valor * 100)) { it.valorUnitario = unit; renderizarItensEdicao(); }
    else mostrarToast('Esse total não dá um preço por unidade em centavos certos. Mude o Vr Unit, ou o Valor Total do pedido.', 'warning');
  }
  atualizarTotalEdicao();
}

let ajusteEdicaoPedido = 0;

function somaItensEdicao() {
  return itensEdicaoTemp.reduce((s, it) => s + (Number(it.valorTotal) || 0), 0);
}

function atualizarTotalEdicao() {
  const total = Math.round((somaItensEdicao() + ajusteEdicaoPedido) * 100) / 100;
  const el = document.getElementById('edit-valor-total');
  if (el && total > 0) el.value = formatarMoedaInput(total);
}

function adicionarItemEdicao() {
  itensEdicaoTemp.push({
    codigo: '', descricao: '', marca: '', quantidade: 1,
    unidade: 'UN', valorUnitario: 0, valorTotal: 0,
    entregue: false, nfEmitida: false,
  });
  renderizarItensEdicao();
}

function removerItemEdicao(idx) {
  itensEdicaoTemp.splice(idx, 1);
  renderizarItensEdicao();
  atualizarTotalEdicao();
}

async function salvarEdicaoPedido(id) {
  const atual = Storage.getPedido(id);
  if (!atual) return;
  const p = JSON.parse(JSON.stringify(atual));  // cópia: se o banco recusar, a tela continua com o pedido certo

  // Vale o total que está no campo: ele acompanha os itens e guarda o desconto/frete (antes a soma dos itens apagava).
  const totalItens  = Math.round((somaItensEdicao() + ajusteEdicaoPedido) * 100) / 100;
  const valorManual = parseBR(document.getElementById('edit-valor-total')?.value || '');

  p.itens = expandirItens(itensEdicaoTemp.map(it => ({
    ...it,
    entregue:  it.entregue  !== undefined ? it.entregue  : false,
    nfEmitida: it.nfEmitida !== undefined ? it.nfEmitida : false,
  })));
  p.valorTotal = valorManual > 0 ? valorManual : (totalItens > 0 ? totalItens : p.valorTotal);
  if (p.origem === 'sistema') RCM_PED.acertarConta(p);
  p.recebimentoEntrega = parseBR(document.getElementById('edit-recebimento')?.value || '');
  const nomeClienteEditado = document.getElementById('edit-cliente-nome')?.value?.trim();
  const cnpjClienteEditado = document.getElementById('edit-cliente-cnpj')?.value?.trim();
  if (!(p.origem === 'sistema' && p.cliente?.codigo) && (nomeClienteEditado || cnpjClienteEditado !== undefined)) {
    p.cliente = { ...(p.cliente || {}), nome: nomeClienteEditado || p.cliente?.nome, cnpj: cnpjClienteEditado };
  }
  const cidadeEditada = document.getElementById('edit-cidade')?.value?.trim();
  if (cidadeEditada !== undefined) p.cidade = cidadeEditada;
  // Data do pedido (Rodrigo, 17/12): muda o mês na lista, no PDF e, no pedido do sistema, na comissão (gatilho do banco).
  const dataEditada = document.getElementById('edit-data')?.value || '';
  if (dataEditada && dataEditada !== (atual.data || '').slice(0, 10)) {
    if (dataEditada < FIN_PEDIDOS_INICIO && (atual.data || '') >= FIN_PEDIDOS_INICIO
        && !confirm(`Com data antes de ${formatarData(FIN_PEDIDOS_INICIO)} o pedido sai do Financeiro (Pedidos a Receber). Mudar mesmo assim?`)) return;
    p.data = dataEditada;
  }
  p.status    = calcularStatusPedido(p);
  p.nfEmitida = calcularNFPedido(p);

  try {
    await Storage.savePedido(p);

    const agendarMontagem = document.getElementById('edit-agendar-montagem')?.checked;
    const dataMontagem    = document.getElementById('edit-data-montagem')?.value;
    if (agendarMontagem && dataMontagem) {
      const nomeCliente = p.cliente?.nome || '';
      await Storage.saveTarefa({
        id:          Storage.generateId(),
        titulo:      `Montagem ${nomeCliente}`,
        descricao:   `Pedido #${p.numeroPedido} — ${nomeCliente}`,
        categoria:   'Montagem',
        status:      'em_aberto',
        responsavel: 'Augusto',
        dataLimite:  dataMontagem,
        dataCriacao: new Date().toISOString(),
      });
      mostrarToast('Pedido atualizado e montagem agendada!', 'success');
    } else {
      mostrarToast('Pedido atualizado com sucesso!', 'success');
    }

    editandoPedidoId = null;
    itensEdicaoTemp  = [];
    verDetalhes(id);
    if (paginaAtual === 'pedidos')  renderizarPedidos();
    if (paginaAtual === 'produtos') renderizarProdutos();
    renderizarDashboard();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

// ═══════════════════════════════════════════════════════════
// RESUMO FINANCEIRO
// ═══════════════════════════════════════════════════════════
function renderizarResumo() {
  popularSelectMeses();
  const sel = document.getElementById('resumo-mes-select');
  const mesEscolhido = sel?.value || '';

  let pedidos = Storage.getPedidos();
  if (mesEscolhido) pedidos = pedidos.filter(p => obterMesAno(p.data) === mesEscolhido);

  const total    = pedidos.reduce((s, p) => s + (Number(p.valorTotal) || 0), 0);
  const totalNF  = pedidos.filter(p => calcularNFPedido(p)).reduce((s, p) => s + (Number(p.valorTotal) || 0), 0);
  const pendente = pedidos.filter(p => calcularStatusPedido(p) !== 'entregue').reduce((s, p) => s + (Number(p.valorTotal) || 0), 0);
  const entregue = pedidos.filter(p => calcularStatusPedido(p) === 'entregue').reduce((s, p) => s + (Number(p.valorTotal) || 0), 0);

  setText('res-total-pedidos', pedidos.length);
  setText('res-total-vendido', formatarMoeda(total));
  setText('res-total-nf', formatarMoeda(totalNF));
  setText('res-pendente', formatarMoeda(pendente));

  const totalPc    = pedidos.length || 1;
  const abertos    = pedidos.filter(p => calcularStatusPedido(p) === 'aberto').length;
  const parciais   = pedidos.filter(p => calcularStatusPedido(p) === 'parcial').length;
  const entregues  = pedidos.filter(p => calcularStatusPedido(p) === 'entregue').length;
  document.getElementById('status-bars').innerHTML = `
    <div class="stat-bar-row">
      <span class="stat-bar-label">Em Aberto</span>
      <div class="stat-bar-track"><div class="stat-bar-fill bar-blue" style="width:${(abertos/totalPc*100).toFixed(1)}%"></div></div>
      <span class="stat-bar-val">${abertos} pedidos</span>
    </div>
    <div class="stat-bar-row">
      <span class="stat-bar-label">Parcial</span>
      <div class="stat-bar-track"><div class="stat-bar-fill bar-orange" style="width:${(parciais/totalPc*100).toFixed(1)}%"></div></div>
      <span class="stat-bar-val">${parciais} pedidos</span>
    </div>
    <div class="stat-bar-row">
      <span class="stat-bar-label">Entregues</span>
      <div class="stat-bar-track"><div class="stat-bar-fill bar-green" style="width:${(entregues/totalPc*100).toFixed(1)}%"></div></div>
      <span class="stat-bar-val">${entregues} pedidos (${formatarMoeda(entregue)})</span>
    </div>
    <div class="stat-bar-row">
      <span class="stat-bar-label">NF Emitida</span>
      <div class="stat-bar-track"><div class="stat-bar-fill bar-purple" style="width:${(pedidos.filter(p=>calcularNFPedido(p)).length/totalPc*100).toFixed(1)}%"></div></div>
      <span class="stat-bar-val">${pedidos.filter(p=>calcularNFPedido(p)).length} pedidos (${formatarMoeda(totalNF)})</span>
    </div>`;

  const porCliente = {};
  pedidos.forEach(p => {
    const nome = p.cliente?.nome || 'Desconhecido';
    if (!porCliente[nome]) porCliente[nome] = { total: 0, qtd: 0 };
    porCliente[nome].total += p.valorTotal || 0;
    porCliente[nome].qtd++;
  });
  const topClientes = Object.entries(porCliente)
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 8);

  const maxVal = topClientes[0]?.[1].total || 1;
  document.getElementById('top-clientes').innerHTML = topClientes.length
    ? topClientes.map(([nome, d]) => `
        <div class="top-cliente-row">
          <span class="top-nome" title="${esc(nome)}">${esc(nome)}</span>
          <div class="stat-bar-track"><div class="stat-bar-fill bar-blue" style="width:${(d.total/maxVal*100).toFixed(1)}%"></div></div>
          <span class="top-valor">${formatarMoeda(d.total)} <small>(${d.qtd} ped.)</small></span>
        </div>`).join('')
    : '<div class="empty-state">Nenhum pedido no período</div>';

  sel?.removeEventListener('change', renderizarResumo);
  sel?.addEventListener('change', renderizarResumo);
}

// ═══════════════════════════════════════════════════════════
// UPLOAD / FORMULÁRIO DE NOVO PEDIDO
// ═══════════════════════════════════════════════════════════
function configurarUpload() {
  const area = document.getElementById('upload-area');
  const input = document.getElementById('pdf-input');

  if (!area || !input) return;

  area.addEventListener('dragover', (e) => {
    e.preventDefault();
    area.classList.add('drag-over');
  });
  area.addEventListener('dragleave', () => area.classList.remove('drag-over'));
  area.addEventListener('drop', (e) => {
    e.preventDefault();
    area.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file?.type === 'application/pdf') processarPDF(file);
    else mostrarToast('Por favor, selecione um arquivo PDF.', 'error');
  });

  input.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) processarPDF(file);
  });
}

async function processarPDF(file) {
  mostrarProcessando(true);
  try {
    const dados = await PDFExtractor.extrair(file);
    preencherFormulario(dados);
    mostrarToast('PDF processado! Verifique os dados extraídos.', 'success');
  } catch (e) {
    console.error('Erro ao processar PDF:', e);
    mostrarToast('Erro ao ler PDF: ' + e.message + '. Preencha manualmente.', 'error');
    preencherFormulario({});
  } finally {
    mostrarProcessando(false);
  }
}

function mostrarProcessando(sim) {
  document.getElementById('upload-area').style.display = sim ? 'none' : 'flex';
  document.getElementById('pdf-processing').style.display = sim ? 'flex' : 'none';
  if (!sim) document.getElementById('pedido-form').style.display = 'block';
}

function preencherFormulario(dados) {
  setVal('f-numero', dados.numeroPedido || '');
  setVal('f-data', dados.data || '');
  setVal('f-cliente-codigo', dados.cliente?.codigo || '');
  setVal('f-cliente-nome', dados.cliente?.nome || '');
  setVal('f-cliente-cnpj', dados.cliente?.cnpj || '');
  setVal('f-cidade', dados.cidade || '');
  setVal('f-pagamento', '');
  setVal('f-valor-total', dados.valorTotal ? formatarMoedaInput(dados.valorTotal) : '');

  itensPedidoTemp = dados.itens ? [...dados.itens] : [];
  renderizarItensFormulario();

  document.getElementById('upload-area').style.display = 'none';
  document.getElementById('pdf-processing').style.display = 'none';
  document.getElementById('pedido-form').style.display = 'block';
}

function renderizarItensFormulario() {
  const tbody = document.getElementById('itens-tbody');
  if (!tbody) return;

  if (itensPedidoTemp.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state" style="padding:16px">
      Nenhum item. Clique em "+ Adicionar Item" ou faça upload do PDF.
    </td></tr>`;
    return;
  }

  tbody.innerHTML = itensPedidoTemp.map((it, idx) => `
    <tr>
      <td><input class="input-sm" value="${esc(it.codigo||'')}" onchange="atualizarItem(${idx},'codigo',this.value)" placeholder="Código"></td>
      <td><input class="input-sm input-desc" value="${esc(it.descricao||'')}" onchange="atualizarItem(${idx},'descricao',this.value)" placeholder="Descrição"></td>
      <td><input class="input-sm" value="${esc(it.marca||'')}" onchange="atualizarItem(${idx},'marca',this.value)" placeholder="Marca"></td>
      <td><input class="input-sm input-num" type="number" min="1" step="1" value="${it.quantidade||0}" onchange="atualizarItem(${idx},'quantidade',lerQuantidade(this))"></td>
      <td><input class="input-sm input-un" value="${esc(it.unidade||'UN')}" onchange="atualizarItem(${idx},'unidade',this.value)"></td>
      <td><input class="input-sm input-num" value="${formatarMoedaInput(Number(it.valorUnitario) || 0)}" onchange="atualizarItem(${idx},'valorUnitario',parseBR(this.value));recalcularItem(${idx})"></td>
      <td><input class="input-sm input-num" value="${formatarMoedaInput(Number(it.valorTotal) || 0)}" onchange="atualizarItem(${idx},'valorTotal',parseBR(this.value))"></td>
      <td><button class="btn-icon btn-danger-sm" onclick="removerItem(${idx})" title="Remover">✕</button></td>
    </tr>`).join('');
}

function atualizarItem(idx, campo, valor) {
  if (itensPedidoTemp[idx]) itensPedidoTemp[idx][campo] = valor;
}

function recalcularItem(idx) {
  const it = itensPedidoTemp[idx];
  if (it && it.quantidade && it.valorUnitario) {
    it.valorTotal = it.quantidade * it.valorUnitario;
    renderizarItensFormulario();
  }
}

function adicionarItemManual() {
  itensPedidoTemp.push({
    codigo: '', descricao: '', marca: '', quantidade: 1,
    unidade: 'UN', valorUnitario: 0, valorTotal: 0
  });
  renderizarItensFormulario();
}

function removerItem(idx) {
  itensPedidoTemp.splice(idx, 1);
  renderizarItensFormulario();
}

function expandirItens(itens) {
  const resultado = [];
  for (const it of itens) {
    const qtd = Number(it.quantidade) || 1;
    if (!separaPorUnidade(qtd)) {  // 1 unidade, quantidade quebrada (2,5 m) ou muito grande: uma linha só
      resultado.push({ ...it, quantidade: qtd });
    } else {
      const valorUnit = it.valorUnitario || (it.valorTotal ? it.valorTotal / qtd : 0);
      for (let i = 0; i < qtd; i++) {
        resultado.push({ ...it, quantidade: 1, valorUnitario: valorUnit, valorTotal: valorUnit });
      }
    }
  }
  return resultado;
}

async function salvarPedido() {
  const numero   = getVal('f-numero').trim();
  const dataStr  = getVal('f-data').trim();
  const cliNome  = getVal('f-cliente-nome').trim();
  const valorStr = getVal('f-valor-total').trim();

  if (!numero)  { mostrarToast('Informe o número do pedido.', 'error'); return; }
  if (!dataStr) { mostrarToast('Informe a data do pedido.', 'error');   return; }
  if (!cliNome) { mostrarToast('Informe o nome do cliente.', 'error'); return; }

  const existente = Storage.getPedidos().find(p => p.numeroPedido === numero);
  if (existente && existente.origem === 'sistema') {
    mostrarToast(`O pedido ${numero} já está no sistema: nasceu do orçamento O-${String(existente.orcamento).padStart(4, '0')}. Não precisa importar.`, 'warning');
    return;
  }
  if (existente) {
    if (!confirmar(`Já existe um pedido com número ${numero}. Deseja substituí-lo?`)) return;
    try {
      const vendaAntiga = Storage.getVendas().find(v => v.pedidoId === existente.id);
      if (vendaAntiga) await Storage.deleteVenda(vendaAntiga.id);
      await Storage.deletePedido(existente.id);
    } catch (e) {
      mostrarToast('Erro ao substituir pedido: ' + e.message, 'error');
      return;
    }
  }

  const itens = expandirItens(itensPedidoTemp.map(it => ({
    ...it,
    entregue:  it.entregue  !== undefined ? it.entregue  : false,
    nfEmitida: it.nfEmitida !== undefined ? it.nfEmitida : false,
  })));

  const pedido = {
    id:                 Storage.generateId(),
    numeroPedido:       numero,
    data:               dataStr,
    cliente:            { codigo: getVal('f-cliente-codigo').trim(), nome: cliNome, cnpj: getVal('f-cliente-cnpj').trim() },
    cidade:             getVal('f-cidade').trim(),
    itens,
    valorTotal:         parseBR(valorStr) || itens.reduce((s, it) => s + (Number(it.valorTotal) || 0), 0),
    recebimentoEntrega: parseBR(getVal('f-pagamento').trim()),
    status:             'aberto',
    nfEmitida:          false,
    dataEntrega:        null,
    dataNF:             null,
    dataCriacao:        new Date().toISOString(),
  };

  try {
    await Storage.savePedido(pedido);
    const mesAno = dataStr.substring(0, 7);
    await Storage.saveVenda({
      id: Storage.generateId(),
      mesAno,
      numeroPedido: numero,
      cliente: cliNome,
      data: dataStr,
      valorVendas: pedido.valorTotal,
      pedidoId: pedido.id,
      dataCriacao: new Date().toISOString()
    });

    const agendarMontagem = document.getElementById('f-agendar-montagem')?.checked;
    const dataMontagem    = document.getElementById('f-data-montagem')?.value;
    if (agendarMontagem && dataMontagem) {
      await Storage.saveTarefa({
        id:          Storage.generateId(),
        titulo:      `Montagem ${cliNome}`,
        descricao:   `Pedido #${numero} — ${cliNome}`,
        categoria:   'Montagem',
        status:      'em_aberto',
        responsavel: 'Augusto',
        dataLimite:  dataMontagem,
        dataCriacao: new Date().toISOString(),
      });
    }

    mostrarToast(`Pedido #${numero} salvo com sucesso!`, 'success');
    resetarUpload();
    setTimeout(() => navegarPara('pedidos'), 500);
  } catch (e) {
    mostrarToast('Erro ao salvar pedido: ' + e.message, 'error');
  }
}

function cancelarUpload() {
  resetarUpload();
  navegarPara('dashboard');
}

function toggleCampoMontagem() {
  const checked = document.getElementById('f-agendar-montagem')?.checked;
  const wrapper = document.getElementById('f-montagem-wrapper');
  if (wrapper) wrapper.style.display = checked ? '' : 'none';
}

function toggleCampoMontagemEdit() {
  const checked = document.getElementById('edit-agendar-montagem')?.checked;
  const wrapper = document.getElementById('edit-montagem-wrapper');
  if (wrapper) wrapper.style.display = checked ? '' : 'none';
}

function resetarUpload() {
  itensPedidoTemp = [];
  const fields = ['f-numero','f-data','f-cliente-codigo','f-cliente-nome','f-cliente-cnpj','f-cidade','f-pagamento','f-valor-total'];
  fields.forEach(id => setVal(id, ''));
  renderizarItensFormulario();

  const chk = document.getElementById('f-agendar-montagem');
  if (chk) { chk.checked = true; toggleCampoMontagem(); }
  const dataMont = document.getElementById('f-data-montagem');
  if (dataMont) dataMont.value = '';

  document.getElementById('upload-area').style.display = 'flex';
  document.getElementById('pdf-processing').style.display = 'none';
  document.getElementById('pedido-form').style.display = 'none';

  const input = document.getElementById('pdf-input');
  if (input) input.value = '';
}

function preencherManualmente() {
  preencherFormulario({});
}

// ═══════════════════════════════════════════════════════════
// ASSISTÊNCIA TÉCNICA (Ordens de Serviço)
// ═══════════════════════════════════════════════════════════
const TECNICOS_OS_LISTA = ['Leonardo', 'Luiz', 'Cássio', 'Osmildo', 'Marco', 'Rodrigo', 'RCM'];

function badgeStatusOS(status) {
  return status === 'concluido'
    ? '<span class="badge badge-os-concluido">Concluído</span>'
    : '<span class="badge badge-os-andamento">Em Andamento</span>';
}

function badgeRecebimentoOS(recebimento) {
  if (recebimento === 'recebido') return '<span class="badge badge-receb-recebido">Recebido</span>';
  if (recebimento === 'parcial')  return '<span class="badge badge-receb-parcial">Recebido Parcial</span>';
  if (recebimento === 'deve_cobrar') return '<span class="badge badge-receb-cobrar">&#9888; Deve Cobrar</span>';
  return '<span class="badge badge-receb-aberto">Em Aberto</span>';
}

function popularSelectMesesOS() {
  const ordens = Storage.getOrdensServico();
  const meses = new Set();
  const agora = new Date();
  meses.add(`${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()}`);
  ordens.forEach(o => { if (o.dataAbertura) meses.add(obterMesAno(o.dataAbertura)); });

  const opcoes = [...meses].sort((a, b) => {
    const [ma, ya] = a.split('/'); const [mb, yb] = b.split('/');
    return (parseInt(yb) * 12 + parseInt(mb)) - (parseInt(ya) * 12 + parseInt(ma));
  });

  const el = document.getElementById('filter-os-mes');
  if (el) {
    const valorAtual = el.value;
    el.innerHTML = `<option value="">Todos os meses</option>` +
      opcoes.map(m => `<option value="${m}">${nomeMes(m)}</option>`).join('');
    el.value = valorAtual;
  }
}

function configurarFiltrosOS() {
  ['filter-os-mes', 'filter-os-status', 'filter-os-recebimento'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', renderizarAssistenciaTecnica);
  });
  const busca = document.getElementById('filter-os-busca');
  if (busca) busca.addEventListener('input', renderizarAssistenciaTecnica);
}

function limparFiltrosOS() {
  ['filter-os-mes', 'filter-os-status', 'filter-os-recebimento'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const b = document.getElementById('filter-os-busca');
  if (b) b.value = '';
  renderizarAssistenciaTecnica();
}

function renderizarAssistenciaTecnica() {
  popularSelectMesesOS();
  const mesSel  = document.getElementById('filter-os-mes')?.value    || '';
  const statusS = document.getElementById('filter-os-status')?.value || '';
  const recebS  = document.getElementById('filter-os-recebimento')?.value || '';
  const buscaS  = document.getElementById('filter-os-busca')?.value?.toLowerCase() || '';

  let ordens = Storage.getOrdensServico();

  // OS 100% finalizadas (concluída + recebida) ficam na tabela separada
  ordens = ordens.filter(o => !(o.status === 'concluido' && o.recebimento === 'recebido'));

  if (mesSel)  ordens = ordens.filter(o => obterMesAno(o.dataAbertura) === mesSel);
  if (statusS) ordens = ordens.filter(o => (o.status || 'em_andamento') === statusS);
  if (recebS)  ordens = ordens.filter(o => (o.recebimento || 'aberto') === recebS);
  if (buscaS)  ordens = ordens.filter(o =>
    (o.numeroOS || '').toLowerCase().includes(buscaS) ||
    (o.cliente?.nome || '').toLowerCase().includes(buscaS) ||
    (o.cliente?.codigo || '').toLowerCase().includes(buscaS)
  );

  ordens = sortarArray(ordens, 'os', (o, col) => {
    if (col === 'numeroOS')           return o.numeroOS || '';
    if (col === 'data')               return o.dataAbertura || '';
    if (col === 'cliente')            return o.cliente?.nome || '';
    if (col === 'cidade')             return o.cidade || '';
    if (col === 'valorTotal')         return o.valorTotal || 0;
    if (col === 'recebimentoEntrega') return o.recebimentoEntrega || 0;
    if (col === 'status')             return o.status || 'em_andamento';
    if (col === 'recebimento')        return o.recebimento || 'aberto';
    return '';
  });

  // Ordem da lista (21/12, Rodrigo): só por grupo, a data não conta; dentro do grupo a ordem não importa.
  // 1 Deve Cobrar · 2 Em Aberto concluída · 3 Em Aberto em andamento · 4 Recebido Parcial · 5 Recebido
  const grupoOS = o => {
    const r = o.recebimento || 'aberto';
    if (r === 'deve_cobrar') return 1;
    if (r === 'aberto') return o.status === 'concluido' ? 2 : 3;
    if (r === 'parcial') return 4;
    if (r === 'recebido') return 5;
    return 3;
  };
  ordens = ordens.map((o, i) => [o, i]).sort((a, b) => (grupoOS(a[0]) - grupoOS(b[0])) || (a[1] - b[1])).map(x => x[0]);

  const tbody = document.getElementById('os-tbody');
  const empty = document.getElementById('os-empty');
  const table = document.getElementById('os-table');

  if (tbody && table && empty) {
    aplicarSortHeader('os-table', 'os');
    if (ordens.length === 0) {
      table.style.display = 'none';
      empty.style.display = 'block';
    } else {
      table.style.display = '';
      empty.style.display = 'none';
      tbody.innerHTML = ordens.map(o => `
        <tr${o.recebimento === 'deve_cobrar' ? ' class="row-deve-cobrar" title="DEVE COBRAR: o cliente já deve pagar"' : ''}>
          <td data-label="Nº OS"><strong>#${o.numeroOS || '—'}</strong></td>
          <td data-label="Data">${formatarData(o.dataAbertura)}</td>
          <td data-label="Cliente">
            <div class="cliente-cell" onclick="verDetalhesOS('${o.id}')" style="cursor:pointer" title="Ver detalhes da OS">
              <span class="cliente-nome">${RCM.esc(o.cliente?.nome || '—')}</span>
              ${o.cliente?.codigo ? `<span class="cliente-cod">Cód: ${o.cliente.codigo}</span>` : ''}
            </div>
          </td>
          <td data-label="Cidade">${RCM.esc(o.cidade || '—')}</td>
          <td data-label="Valor Total"><strong>${formatarMoeda(o.valorTotal)}</strong></td>
          <td data-label="Receb. Entrega">${formatarRecebimento(o.recebimentoEntrega)}</td>
          <td data-label="Status">${badgeStatusOS(o.status)}</td>
          <td data-label="Recebimento">${badgeRecebimentoOS(o.recebimento)}</td>
          <td class="acoes">
            <button class="btn-icon btn-info" title="Ver detalhes" onclick="verDetalhesOS('${o.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg></button>
            <button class="btn-icon btn-info" title="Ver PDF / imprimir" onclick="RCM_OS.pdf('${o.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/></svg></button>
            <button class="btn-icon btn-danger" title="Excluir OS" onclick="deletarOS('${o.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
          </td>
        </tr>`).join('');
    }
  }

  renderizarOSFinalizadas();
  renderizarResumoOS();
}

function renderizarOSFinalizadas() {
  const mesSel = document.getElementById('filter-os-mes')?.value    || '';
  const buscaS = document.getElementById('filter-os-busca')?.value?.toLowerCase() || '';

  let ordens = Storage.getOrdensServico();
  ordens = ordens.filter(o => o.status === 'concluido' && o.recebimento === 'recebido');

  if (mesSel) ordens = ordens.filter(o => obterMesAno(o.dataAbertura) === mesSel);
  if (buscaS) ordens = ordens.filter(o =>
    (o.numeroOS || '').toLowerCase().includes(buscaS) ||
    (o.cliente?.nome || '').toLowerCase().includes(buscaS) ||
    (o.cliente?.codigo || '').toLowerCase().includes(buscaS)
  );

  ordens = sortarArray(ordens, 'osFin', (o, col) => {
    if (col === 'numeroOS')    return o.numeroOS || '';
    if (col === 'data')        return o.dataAbertura || '';
    if (col === 'cliente')     return o.cliente?.nome || '';
    if (col === 'cidade')      return o.cidade || '';
    if (col === 'valorTotal')  return o.valorTotal || 0;
    if (col === 'status')      return o.status || '';
    if (col === 'recebimento') return o.recebimento || '';
    return '';
  });

  const tbody = document.getElementById('os-fin-tbody');
  const empty = document.getElementById('os-fin-empty');
  const table = document.getElementById('os-fin-table');
  if (!tbody) return;

  aplicarSortHeader('os-fin-table', 'osFin');

  if (ordens.length === 0) {
    table.style.display = 'none';
    empty.style.display = 'block';
    return;
  }
  table.style.display = '';
  empty.style.display = 'none';

  tbody.innerHTML = ordens.map(o => `
    <tr>
      <td data-label="Nº OS"><strong>#${o.numeroOS || '—'}</strong></td>
      <td data-label="Data">${formatarData(o.dataAbertura)}</td>
      <td data-label="Cliente">
        <div class="cliente-cell" onclick="verDetalhesOS('${o.id}')" style="cursor:pointer" title="Ver detalhes da OS">
          <span class="cliente-nome">${RCM.esc(o.cliente?.nome || '—')}</span>
          ${o.cliente?.codigo ? `<span class="cliente-cod">Cód: ${o.cliente.codigo}</span>` : ''}
        </div>
      </td>
      <td data-label="Cidade">${RCM.esc(o.cidade || '—')}</td>
      <td data-label="Valor Total"><strong>${formatarMoeda(o.valorTotal)}</strong></td>
      <td data-label="Status">${badgeStatusOS(o.status)}</td>
      <td data-label="Recebimento">${badgeRecebimentoOS(o.recebimento)}</td>
      <td class="acoes">
        <button class="btn-icon btn-info" title="Ver detalhes" onclick="verDetalhesOS('${o.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg></button>
        <button class="btn-icon btn-info" title="Ver PDF / imprimir" onclick="RCM_OS.pdf('${o.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/></svg></button>
        <button class="btn-icon btn-reabrir" title="Reabrir OS" onclick="reabrirOS('${o.id}')">&#8635; Reabrir</button>
        <button class="btn-icon btn-danger" title="Excluir OS" onclick="deletarOS('${o.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
      </td>
    </tr>`).join('');
}

function renderizarResumoOS() {
  const ordens = Storage.getOrdensServico();
  const agora = new Date();
  const mesAtual = `${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()}`;

  const emAndamento  = ordens.filter(o => (o.status || 'em_andamento') === 'em_andamento');
  const aReceber     = ordens.filter(o => ['aberto', 'deve_cobrar'].includes(o.recebimento || 'aberto'))
                              .reduce((s, o) => s + (Number(o.valorTotal) || 0), 0);
  const concluidasMes = ordens.filter(o => o.status === 'concluido' && obterMesAno(o.dataAbertura) === mesAtual);

  setText('os-res-andamento', emAndamento.length);
  setText('os-res-a-receber', formatarMoeda(aReceber));
  setText('os-res-concluidas-mes', concluidasMes.length);
}

// ── Modal de detalhes da OS ──────────────────────────────

function verDetalhesOS(id) {
  const o = Storage.getOrdemServico(id);
  if (!o) return;

  const itensHTML = (o.itens || []).length > 0
    ? `<table class="data-table itens-modal">
        <thead><tr>
          <th>Código</th><th>Descrição</th><th>UN</th><th>Qtde</th><th>Vr Unit</th><th>Total</th>
        </tr></thead>
        <tbody>
          ${o.itens.map(it => `
            <tr>
              <td>${RCM.esc(it.codigo || '—')}</td>
              <td>${RCM.esc(it.descricao || '—')}</td>
              <td>${RCM.esc(it.unidade || 'UN')}</td>
              <td>${it.quantidade}</td>
              <td>${formatarMoeda(it.valorUnitario)}</td>
              <td><strong>${formatarMoeda(it.valorTotal)}</strong></td>
            </tr>`).join('')}
        </tbody>
      </table>`
    : '<p class="empty-state">Nenhum item registrado.</p>';

  const corpo = `
    <div class="modal-info-grid">
      <div class="info-item"><span class="info-label">Nº OS</span><span class="info-value">#${o.numeroOS || '—'}</span></div>
      <div class="info-item"><span class="info-label">Data de Abertura</span><span class="info-value">${formatarData(o.dataAbertura)}</span></div>
      <div class="info-item"><span class="info-label">Cliente</span><span class="info-value">${RCM.esc(o.cliente?.nome || '—')}</span></div>
      <div class="info-item"><span class="info-label">Cód. Cliente</span><span class="info-value">${o.cliente?.codigo || '—'}</span></div>
      ${o.cliente?.cnpj ? `<div class="info-item"><span class="info-label">CNPJ</span><span class="info-value">${o.cliente.cnpj}</span></div>` : ''}
      <div class="info-item"><span class="info-label">Cidade</span><span class="info-value">${RCM.esc(o.cidade || '—')}</span></div>
      <div class="info-item"><span class="info-label">Técnicos</span><span class="info-value">${RCM.esc((o.tecnicos || []).join(', ') || '—')}</span></div>
      <div class="info-item"><span class="info-label">Recebimento na Entrega</span><span class="info-value">${formatarRecebimento(o.recebimentoEntrega)}</span></div>
      <div class="info-item"><span class="info-label">Valor Total</span><span class="info-value valor-destaque">${formatarMoeda(o.valorTotal)}</span></div>
      <div class="info-item"><span class="info-label">Status</span><span class="info-value">${badgeStatusOS(o.status)}</span></div>
      <div class="info-item"><span class="info-label">Recebimento</span><span class="info-value">${badgeRecebimentoOS(o.recebimento)}</span></div>
      ${[['Pagamento', o.pagamento], ['Garantia', o.garantia]].filter(([, v]) => v).map(([k, v]) => `<div class="info-item"><span class="info-label">${k}</span><span class="info-value">${RCM.esc(v)}</span></div>`).join('')}
      ${window.RCM_OS ? RCM_OS.seloNota(o) : ''}
    </div>
    <h3 style="margin:20px 0 10px">Serviço(s) Solicitado(s) / Descrição</h3>
    <p>${esc(o.descricaoServico || '') || '—'}</p>
    <h3 style="margin:20px 0 10px">Itens da OS (${(o.itens || []).length})</h3>
    ${itensHTML}`;

  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Fechar</button>
    <button class="btn-secondary" onclick="RCM_OS.pdf('${o.id}')">Ver PDF / imprimir</button>
    <button class="btn-edit" onclick="${o.origem === 'sistema' ? 'RCM_OS.abrir' : 'habilitarEdicaoOS'}('${o.id}')">Editar OS</button>
    ${o.nfse && o.nfse.numero ? '' : `<button class="btn-secondary" onclick="RCM_OS.nota('${o.id}')">Emitir NFS-e</button>`}
    ${o.status !== 'concluido'
      ? `<button class="btn-success" onclick="fecharModal();marcarConcluidoOS('${o.id}')">&#10003; Concluído</button>`
      : `<button class="btn-warning" onclick="fecharModal();desfazerConcluidoOS('${o.id}')">&#8635; Desfazer Concluído</button>`}
    ${o.recebimento === 'deve_cobrar'
      ? `<button class="btn-secondary" onclick="fecharModal();marcarDeveCobrarOS('${o.id}', false)">Tirar Deve Cobrar</button>`
      : o.recebimento !== 'recebido'
        ? `<button class="btn-danger" onclick="fecharModal();marcarDeveCobrarOS('${o.id}', true)">&#9888; Deve Cobrar</button>`
        : ''}
    ${o.recebimento !== 'recebido'
      ? `<button class="btn-nf" onclick="fecharModal();marcarRecebidoOS('${o.id}')">Recebido</button>`
      : `<button class="btn-warning" onclick="fecharModal();desfazerRecebidoOS('${o.id}')">&#8635; Desfazer Recebido</button>`}
    <button class="btn-danger" onclick="deletarOS('${o.id}')">Excluir</button>`;

  abrirModal(`OS #${o.numeroOS || id}`, corpo, rodape);
}

// ── Ações de status / recebimento ────────────────────────

async function marcarConcluidoOS(id) {
  if (!confirmar('Confirma marcar esta OS como CONCLUÍDA?')) return;
  const o = Storage.getOrdemServico(id);
  if (!o) return;
  o.status = 'concluido';
  o.dataConclusao = RCM.hoje();
  try {
    await Storage.saveOrdemServico(o);
    mostrarToast('OS marcada como Concluída!', 'success');
    renderizarAssistenciaTecnica();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function desfazerConcluidoOS(id) {
  if (!confirmar('Voltar esta OS para "Em Andamento"?')) return;
  const o = Storage.getOrdemServico(id);
  if (!o) return;
  o.status = 'em_andamento';
  o.dataConclusao = null;
  try {
    await Storage.saveOrdemServico(o);
    mostrarToast('OS voltou para Em Andamento.', 'info');
    renderizarAssistenciaTecnica();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function marcarRecebidoOS(id) {
  if (!confirmar('Confirma marcar o Recebimento desta OS como RECEBIDO?')) return;
  const o = Storage.getOrdemServico(id);
  if (!o) return;
  o.recebimento = 'recebido';
  o.dataRecebimento = RCM.hoje();
  try {
    await Storage.saveOrdemServico(o);
    mostrarToast('Recebimento marcado como Recebido!', 'success');
    renderizarAssistenciaTecnica();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

// DEVE COBRAR: o cliente já deve pagar (combinado vencido ou atrasado). Linha vermelha no topo da lista até receber.
async function marcarDeveCobrarOS(id, ligar) {
  const o = Storage.getOrdemServico(id);
  if (!o) return;
  o.recebimento = ligar ? 'deve_cobrar' : 'aberto';
  try {
    await Storage.saveOrdemServico(o);
    mostrarToast(ligar ? 'OS marcada como DEVE COBRAR.' : 'OS voltou para Em Aberto.', ligar ? 'warning' : 'info');
    renderizarAssistenciaTecnica();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function desfazerRecebidoOS(id) {
  if (!confirmar('Desfazer a marcação de recebimento desta OS?')) return;
  const o = Storage.getOrdemServico(id);
  if (!o) return;
  o.recebimento = 'aberto';
  o.dataRecebimento = null;
  try {
    await Storage.saveOrdemServico(o);
    mostrarToast('Marcação de recebimento removida.', 'info');
    renderizarAssistenciaTecnica();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function reabrirOS(id) {
  if (!confirmar('Isso vai reabrir a OS e devolvê-la à tabela principal. Confirmar?')) return;
  const o = Storage.getOrdemServico(id);
  if (!o) return;
  o.status = 'em_andamento';
  o.dataConclusao = null;
  try {
    await Storage.saveOrdemServico(o);
    mostrarToast('OS reaberta.', 'info');
    renderizarAssistenciaTecnica();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function deletarOS(id) {
  const o = Storage.getOrdemServico(id);
  if (!o) return;
  if (o.nfse && o.nfse.numero) { mostrarToast(`Esta OS tem a NFS-e nº ${o.nfse.numero} e não pode ser excluída.`, 'error'); return; }
  if (!confirmar(`Excluir permanentemente a OS #${o.numeroOS || id}?\nEsta ação não pode ser desfeita.`)) return;
  try {
    const assistVinculada = Storage.getAssistencias().find(a => a.osId === id);
    if (assistVinculada) await Storage.deleteAssistencia(assistVinculada.id);
    await Storage.deleteOrdemServico(id);
    mostrarToast('OS excluída.', 'warning');
    fecharModal();
    renderizarAssistenciaTecnica();
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

// ── Lançamento automático em Comissões → Assistências ────

async function _sincronizarAssistenciaOS(o) {
  const existente = Storage.getAssistencias().find(a => a.osId === o.id);
  const payload = {
    osId:       o.id,
    mesAno:     (o.dataAbertura || '').substring(0, 7),
    numeroOS:   o.numeroOS || '',
    cliente:    o.cliente?.nome || '',
    data:       o.dataAbertura || '',
    descricao:  o.descricaoServico || '',
    valorBruto: o.valorTotal || 0,
    tecnicos:   o.tecnicos || [],
  };
  if (existente) {
    await Storage.updateAssistencia(existente.id, payload);
  } else {
    await Storage.saveAssistencia({ id: Storage.generateId(), ...payload, dataCriacao: new Date().toISOString() });
  }
}

// ── Edição de OS (modo edição no modal) ──────────────────

function habilitarEdicaoOS(id) {
  const o = Storage.getOrdemServico(id);
  if (!o) return;
  editandoOSId = id;
  itensEdicaoOSTemp = (o.itens || []).map(it => ({ ...it }));

  const recVal = typeof o.recebimentoEntrega === 'number'
    ? (o.recebimentoEntrega > 0 ? formatarMoedaInput(o.recebimentoEntrega) : '')
    : (o.recebimentoEntrega || '');

  const tecs = o.tecnicos || [];
  const tecCheckboxes = TECNICOS_OS_LISTA.map(t =>
    `<label class="checkbox-label"><input type="checkbox" name="edit-os-tec" value="${t}" ${tecs.includes(t) ? 'checked' : ''}> ${t}</label>`
  ).join('');

  const corpo = `
    <div class="modal-info-grid" style="margin-bottom:16px">
      <div class="info-item"><span class="info-label">Nº OS</span><span class="info-value">#${o.numeroOS || '—'}</span></div>
      <div class="info-item"><span class="info-label">Data de Abertura</span><span class="info-value">${formatarData(o.dataAbertura)}</span></div>
      <div class="info-item" style="grid-column:1/-1">
        <label class="edit-label" style="margin-bottom:4px;display:block">Nome do Cliente</label>
        <input type="text" id="edit-os-cliente-nome" class="edit-input" value="${esc(o.cliente?.nome || '')}" placeholder="Nome do cliente">
      </div>
      <div class="info-item">
        <label class="edit-label" style="margin-bottom:4px;display:block">CNPJ do Cliente</label>
        <input type="text" id="edit-os-cliente-cnpj" class="edit-input" value="${esc(o.cliente?.cnpj || '')}" placeholder="Ex: 51.935.398/0001-99">
      </div>
      <div class="info-item">
        <label class="edit-label" style="margin-bottom:4px;display:block">Cidade</label>
        <input type="text" id="edit-os-cidade" class="edit-input" value="${esc(o.cidade || '')}" placeholder="Ex: CANARANA - MT">
      </div>
    </div>
    <div class="form-group">
      <label class="edit-label">Serviço(s) Solicitado(s) / Descrição</label>
      <input type="text" id="edit-os-descricao" class="edit-input" value="${esc(o.descricaoServico || '')}" placeholder="Descrição do serviço">
    </div>
    <div class="edit-fields-row">
      <div class="form-group">
        <label class="edit-label">Recebimento na Entrega (R$)</label>
        <input type="text" id="edit-os-recebimento" class="edit-input" value="${esc(recVal)}" placeholder="Ex: 500,00">
      </div>
      <div class="form-group">
        <label class="edit-label">Valor Total (R$)
          <small style="font-weight:400;color:var(--text-light)">(recalculado dos itens ao salvar)</small>
        </label>
        <input type="text" id="edit-os-valor-total" class="edit-input" value="${formatarMoedaInput(Number(o.valorTotal) || 0)}" placeholder="Ex: 1.234,56">
      </div>
    </div>
    <div class="form-grid">
      <div class="form-group">
        <label class="edit-label">Status</label>
        <select id="edit-os-status" class="edit-input">
          <option value="em_andamento" ${o.status !== 'concluido' ? 'selected' : ''}>Em Andamento</option>
          <option value="concluido" ${o.status === 'concluido' ? 'selected' : ''}>Concluído</option>
        </select>
      </div>
      <div class="form-group">
        <label class="edit-label">Recebimento</label>
        <select id="edit-os-status-recebimento" class="edit-input">
          <option value="aberto"   ${(o.recebimento || 'aberto') === 'aberto'   ? 'selected' : ''}>Em Aberto</option>
          <option value="deve_cobrar" ${o.recebimento === 'deve_cobrar' ? 'selected' : ''}>Deve Cobrar</option>
          <option value="parcial"  ${o.recebimento === 'parcial'  ? 'selected' : ''}>Recebido Parcial</option>
          <option value="recebido" ${o.recebimento === 'recebido' ? 'selected' : ''}>Recebido</option>
        </select>
      </div>
    </div>
    <div class="form-group">
      <label class="edit-label">Técnicos que Realizaram</label>
      <div class="com-checkboxes">${tecCheckboxes}</div>
    </div>
    <div class="itens-section" style="margin-top:16px;padding:16px">
      <div class="itens-header">
        <h3>Itens da OS</h3>
        <button class="btn-secondary" onclick="adicionarItemEdicaoOS()">&#43; Adicionar Item</button>
      </div>
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr><th>Código</th><th>Descrição</th><th>UN</th><th>Qtde</th><th>Vr Unit</th><th>Total Item</th><th></th></tr>
          </thead>
          <tbody id="itens-edicao-os-tbody"></tbody>
        </table>
      </div>
    </div>`;

  const rodape = `
    <button class="btn-secondary" onclick="verDetalhesOS('${id}')">&#8592; Cancelar</button>
    <button class="btn-primary" onclick="salvarEdicaoOS('${id}')">Salvar Alterações</button>`;

  document.getElementById('modal-title').textContent = `Editando OS #${o.numeroOS || id}`;
  document.getElementById('modal-body').innerHTML = corpo;
  document.getElementById('modal-footer').innerHTML = rodape;
  renderizarItensEdicaoOS();
}

function renderizarItensEdicaoOS() {
  const tbody = document.getElementById('itens-edicao-os-tbody');
  if (!tbody) return;
  if (itensEdicaoOSTemp.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state" style="padding:14px">
      Nenhum item. Clique em "+ Adicionar Item".
    </td></tr>`;
    return;
  }
  tbody.innerHTML = itensEdicaoOSTemp.map((it, idx) => `
    <tr>
      <td><input class="input-sm" value="${esc(it.codigo||'')}" onchange="atualizarItemEdicaoOS(${idx},'codigo',this.value)" placeholder="Código"></td>
      <td><input class="input-sm input-desc" value="${esc(it.descricao||'')}" onchange="atualizarItemEdicaoOS(${idx},'descricao',this.value)" placeholder="Descrição"></td>
      <td><input class="input-sm input-un" value="${esc(it.unidade||'UN')}" onchange="atualizarItemEdicaoOS(${idx},'unidade',this.value)"></td>
      <td><input class="input-sm input-num" type="number" min="1" step="1" value="${it.quantidade||0}" onchange="atualizarItemEdicaoOS(${idx},'quantidade',lerQuantidade(this))"></td>
      <td><input class="input-sm input-num" value="${formatarMoedaInput(Number(it.valorUnitario) || 0)}" onchange="atualizarItemEdicaoOS(${idx},'valorUnitario',parseBR(this.value));recalcularItemEdicaoOS(${idx})"></td>
      <td><input class="input-sm input-num" value="${formatarMoedaInput(Number(it.valorTotal) || 0)}" onchange="atualizarItemEdicaoOS(${idx},'valorTotal',parseBR(this.value));atualizarTotalEdicaoOS()"></td>
      <td><button class="btn-icon btn-danger-sm" onclick="removerItemEdicaoOS(${idx})" title="Remover">✕</button></td>
    </tr>`).join('');
}

function atualizarItemEdicaoOS(idx, campo, valor) {
  if (itensEdicaoOSTemp[idx]) itensEdicaoOSTemp[idx][campo] = valor;
}

function recalcularItemEdicaoOS(idx) {
  const it = itensEdicaoOSTemp[idx];
  if (it && it.quantidade && it.valorUnitario) {
    it.valorTotal = it.quantidade * it.valorUnitario;
    renderizarItensEdicaoOS();
    atualizarTotalEdicaoOS();
  }
}

function atualizarTotalEdicaoOS() {
  const total = itensEdicaoOSTemp.reduce((s, it) => s + (Number(it.valorTotal) || 0), 0);
  const el = document.getElementById('edit-os-valor-total');
  if (el && total > 0) el.value = formatarMoedaInput(total);
}

function adicionarItemEdicaoOS() {
  itensEdicaoOSTemp.push({ codigo: '', descricao: '', unidade: 'UN', quantidade: 1, valorUnitario: 0, valorTotal: 0 });
  renderizarItensEdicaoOS();
}

function removerItemEdicaoOS(idx) {
  itensEdicaoOSTemp.splice(idx, 1);
  renderizarItensEdicaoOS();
  atualizarTotalEdicaoOS();
}

async function salvarEdicaoOS(id) {
  const o = Storage.getOrdemServico(id);
  if (!o) return;

  const totalItens  = itensEdicaoOSTemp.reduce((s, it) => s + (Number(it.valorTotal) || 0), 0);
  const valorManual = parseBR(document.getElementById('edit-os-valor-total')?.value || '');

  o.itens = itensEdicaoOSTemp.map(it => ({ ...it }));
  o.valorTotal = totalItens > 0 ? totalItens : (valorManual || o.valorTotal);
  o.recebimentoEntrega = parseBR(document.getElementById('edit-os-recebimento')?.value || '');

  const nomeClienteEditado = document.getElementById('edit-os-cliente-nome')?.value?.trim();
  const cnpjClienteEditado = document.getElementById('edit-os-cliente-cnpj')?.value?.trim();
  if (nomeClienteEditado || cnpjClienteEditado !== undefined) {
    o.cliente = { ...(o.cliente || {}), nome: nomeClienteEditado || o.cliente?.nome, cnpj: cnpjClienteEditado };
  }
  const cidadeEditada = document.getElementById('edit-os-cidade')?.value?.trim();
  if (cidadeEditada !== undefined) o.cidade = cidadeEditada;
  const descricaoEditada = document.getElementById('edit-os-descricao')?.value?.trim();
  if (descricaoEditada !== undefined) o.descricaoServico = descricaoEditada;

  o.status      = document.getElementById('edit-os-status')?.value || o.status || 'em_andamento';
  o.recebimento = document.getElementById('edit-os-status-recebimento')?.value || o.recebimento || 'aberto';
  o.tecnicos    = Array.from(document.querySelectorAll('input[name="edit-os-tec"]:checked')).map(cb => cb.value);

  try {
    await Storage.saveOrdemServico(o);
    await _sincronizarAssistenciaOS(o);
    mostrarToast('OS atualizada com sucesso!', 'success');
    editandoOSId = null;
    itensEdicaoOSTemp = [];
    verDetalhesOS(id);
    renderizarAssistenciaTecnica();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

// ── Upload / formulário de nova OS ───────────────────────

function configurarUploadOS() {
  const area  = document.getElementById('upload-os-area');
  const input = document.getElementById('pdf-os-input');
  if (!area || !input) return;

  area.addEventListener('dragover', (e) => {
    e.preventDefault();
    area.classList.add('drag-over');
  });
  area.addEventListener('dragleave', () => area.classList.remove('drag-over'));
  area.addEventListener('drop', (e) => {
    e.preventDefault();
    area.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file?.type === 'application/pdf') processarPDFOS(file);
    else mostrarToast('Por favor, selecione um arquivo PDF.', 'error');
  });

  input.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) processarPDFOS(file);
  });
}

async function processarPDFOS(file) {
  mostrarProcessandoOS(true);
  try {
    const dados = await PDFExtractor.extrairOS(file);
    preencherFormularioOS(dados);
    mostrarToast('PDF processado! Verifique os dados extraídos.', 'success');
  } catch (e) {
    console.error('Erro ao processar PDF da OS:', e);
    mostrarToast('Erro ao ler PDF: ' + e.message + '. Preencha manualmente.', 'error');
    preencherFormularioOS({});
  } finally {
    mostrarProcessandoOS(false);
  }
}

function mostrarProcessandoOS(sim) {
  document.getElementById('upload-os-area').style.display = sim ? 'none' : 'flex';
  document.getElementById('pdf-os-processing').style.display = sim ? 'flex' : 'none';
  if (!sim) document.getElementById('os-form').style.display = 'block';
}

function preencherFormularioOS(dados) {
  setVal('f-os-numero', dados.numeroOS || '');
  setVal('f-os-data', dados.dataAbertura || '');
  setVal('f-os-cliente-codigo', dados.cliente?.codigo || '');
  setVal('f-os-cliente-nome', dados.cliente?.nome || '');
  setVal('f-os-cliente-cnpj', dados.cliente?.cnpj || '');
  setVal('f-os-cidade', dados.cidade || '');
  setVal('f-os-valor-total', dados.valorTotal ? formatarMoedaInput(dados.valorTotal) : '');
  setVal('f-os-recebimento', '');
  setVal('f-os-descricao', dados.descricaoServico || '');
  setVal('f-os-status', 'em_andamento');
  setVal('f-os-status-recebimento', 'aberto');
  document.querySelectorAll('input[name="os-tec"]').forEach(cb => cb.checked = false);

  itensOSTemp = dados.itens ? [...dados.itens] : [];
  renderizarItensFormularioOS();

  document.getElementById('upload-os-area').style.display = 'none';
  document.getElementById('pdf-os-processing').style.display = 'none';
  document.getElementById('os-form').style.display = 'block';
}

function preencherManualmenteOS() {
  preencherFormularioOS({});
}

function renderizarItensFormularioOS() {
  const tbody = document.getElementById('itens-os-tbody');
  if (!tbody) return;

  if (itensOSTemp.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state" style="padding:16px">
      Nenhum item. Clique em "+ Adicionar Item" ou faça upload do PDF.
    </td></tr>`;
    return;
  }

  tbody.innerHTML = itensOSTemp.map((it, idx) => `
    <tr>
      <td><input class="input-sm" value="${esc(it.codigo||'')}" onchange="atualizarItemOS(${idx},'codigo',this.value)" placeholder="Código"></td>
      <td><input class="input-sm input-desc" value="${esc(it.descricao||'')}" onchange="atualizarItemOS(${idx},'descricao',this.value)" placeholder="Descrição"></td>
      <td><input class="input-sm input-un" value="${esc(it.unidade||'UN')}" onchange="atualizarItemOS(${idx},'unidade',this.value)"></td>
      <td><input class="input-sm input-num" type="number" min="1" step="1" value="${it.quantidade||0}" onchange="atualizarItemOS(${idx},'quantidade',lerQuantidade(this))"></td>
      <td><input class="input-sm input-num" value="${formatarMoedaInput(Number(it.valorUnitario) || 0)}" onchange="atualizarItemOS(${idx},'valorUnitario',parseBR(this.value));recalcularItemOS(${idx})"></td>
      <td><input class="input-sm input-num" value="${formatarMoedaInput(Number(it.valorTotal) || 0)}" onchange="atualizarItemOS(${idx},'valorTotal',parseBR(this.value))"></td>
      <td><button class="btn-icon btn-danger-sm" onclick="removerItemOS(${idx})" title="Remover">✕</button></td>
    </tr>`).join('');
}

function atualizarItemOS(idx, campo, valor) {
  if (itensOSTemp[idx]) itensOSTemp[idx][campo] = valor;
}

function recalcularItemOS(idx) {
  const it = itensOSTemp[idx];
  if (it && it.quantidade && it.valorUnitario) {
    it.valorTotal = it.quantidade * it.valorUnitario;
    renderizarItensFormularioOS();
  }
}

function adicionarItemManualOS() {
  itensOSTemp.push({ codigo: '', descricao: '', unidade: 'UN', quantidade: 1, valorUnitario: 0, valorTotal: 0 });
  renderizarItensFormularioOS();
}

function removerItemOS(idx) {
  itensOSTemp.splice(idx, 1);
  renderizarItensFormularioOS();
}

async function salvarOS() {
  const numero   = getVal('f-os-numero').trim();
  const dataStr  = getVal('f-os-data').trim();
  const cliNome  = getVal('f-os-cliente-nome').trim();
  const valorStr = getVal('f-os-valor-total').trim();

  if (!numero)  { mostrarToast('Informe o número da OS.', 'error'); return; }
  if (!dataStr) { mostrarToast('Informe a data de abertura.', 'error'); return; }
  if (!cliNome) { mostrarToast('Informe o nome do cliente.', 'error'); return; }

  const existente = Storage.getOrdensServico().find(o => o.numeroOS === numero);
  if (existente) {
    if (!confirmar(`Já existe uma OS com número ${numero}. Deseja substituí-la?`)) return;
    try {
      const assistAntiga = Storage.getAssistencias().find(a => a.osId === existente.id);
      if (assistAntiga) await Storage.deleteAssistencia(assistAntiga.id);
      await Storage.deleteOrdemServico(existente.id);
    } catch (e) {
      mostrarToast('Erro ao substituir OS: ' + e.message, 'error');
      return;
    }
  }

  const itens    = itensOSTemp.map(it => ({ ...it }));
  const tecnicos = Array.from(document.querySelectorAll('input[name="os-tec"]:checked')).map(cb => cb.value);

  const os = {
    id:                 Storage.generateId(),
    numeroOS:           numero,
    dataAbertura:       dataStr,
    cliente:            { codigo: getVal('f-os-cliente-codigo').trim(), nome: cliNome, cnpj: getVal('f-os-cliente-cnpj').trim() },
    cidade:             getVal('f-os-cidade').trim(),
    descricaoServico:   getVal('f-os-descricao').trim(),
    itens,
    valorTotal:         parseBR(valorStr) || itens.reduce((s, it) => s + (Number(it.valorTotal) || 0), 0),
    recebimentoEntrega: parseBR(getVal('f-os-recebimento').trim()),
    tecnicos,
    status:             getVal('f-os-status') || 'em_andamento',
    recebimento:        getVal('f-os-status-recebimento') || 'aberto',
    dataConclusao:      null,
    dataRecebimento:    null,
    dataCriacao:        new Date().toISOString(),
  };

  try {
    await Storage.saveOrdemServico(os);
    await _sincronizarAssistenciaOS(os);
    mostrarToast(`OS #${numero} salva com sucesso!`, 'success');
    resetarUploadOS();
    setTimeout(() => navegarPara('assistencia-tecnica'), 500);
  } catch (e) {
    mostrarToast('Erro ao salvar OS: ' + e.message, 'error');
  }
}

function cancelarUploadOS() {
  resetarUploadOS();
  navegarPara('assistencia-tecnica');
}

function resetarUploadOS() {
  itensOSTemp = [];
  const fields = ['f-os-numero','f-os-data','f-os-cliente-codigo','f-os-cliente-nome','f-os-cliente-cnpj','f-os-cidade','f-os-valor-total','f-os-recebimento','f-os-descricao'];
  fields.forEach(id => setVal(id, ''));
  setVal('f-os-status', 'em_andamento');
  setVal('f-os-status-recebimento', 'aberto');
  document.querySelectorAll('input[name="os-tec"]').forEach(cb => cb.checked = false);
  renderizarItensFormularioOS();

  document.getElementById('upload-os-area').style.display = 'flex';
  document.getElementById('pdf-os-processing').style.display = 'none';
  document.getElementById('os-form').style.display = 'none';

  const input = document.getElementById('pdf-os-input');
  if (input) input.value = '';
}

// ═══════════════════════════════════════════════════════════
// ESTOQUE DE USADOS
// ═══════════════════════════════════════════════════════════
function renderizarEstoqueUsados() {
  const todos = Storage.getEstoqueUsados();
  const filtroStatus = document.getElementById('est-filter-status')?.value || '';

  const totalItens   = todos.length;
  const valorTotal   = todos.filter(i => i.status !== 'vendido').reduce((s, i) => s + (Number(i.valor) || 0), 0);
  const valorPronto  = todos.filter(i => i.status === 'pronto').reduce((s, i) => s + (Number(i.valor) || 0), 0);
  const qtdArrumar   = todos.filter(i => i.status === 'arrumar').length;

  setText('est-total-itens',  totalItens);
  setText('est-valor-total',  formatarMoeda(valorTotal));
  setText('est-valor-pronto', formatarMoeda(valorPronto));
  setText('est-qtd-arrumar',  qtdArrumar);

  let itens = filtroStatus ? todos.filter(i => i.status === filtroStatus) : todos;
  itens = sortarArray(itens, 'estoque', (item, col) => {
    if (col === 'descricao')   return item.descricao  || '';
    if (col === 'status')      return item.status      || '';
    if (col === 'localizacao') return item.localizacao || '';
    if (col === 'valor')       return item.valor       || 0;
    return '';
  });
  const tbody  = document.getElementById('estoque-tbody');
  const empty  = document.getElementById('estoque-empty');
  const table  = document.getElementById('estoque-table');

  aplicarSortHeader('estoque-table', 'estoque');
  if (itens.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
    return;
  }
  if (table) table.style.display = '';
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = itens.map(item => `
    <tr>
      <td data-label="Descrição"><strong>${esc(item.descricao || '—')}</strong></td>
      <td data-label="Status">${badgeEstoqueStatus(item.status)}</td>
      <td data-label="Localização">${esc(item.localizacao || '—')}</td>
      <td data-label="Valor"><strong>${formatarMoeda(item.valor)}</strong></td>
      <td class="acoes">
        <button class="btn-icon btn-info" onclick="abrirFormEstoque('${item.id}')" title="Editar">Editar</button>
        <button class="btn-icon btn-danger" onclick="deletarItemEstoque('${item.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
      </td>
    </tr>`).join('');
}

function badgeEstoqueStatus(status) {
  if (status === 'pronto')  return '<span class="badge badge-est-pronto">Pronto para Venda</span>';
  if (status === 'vendido') return '<span class="badge badge-est-vendido">Vendido</span>';
  if (status === 'arrumar') return '<span class="badge badge-est-arrumar">Precisa Arrumar</span>';
  return '<span class="badge badge-pendente">—</span>';
}

function abrirFormEstoque(id) {
  editandoEstoqueId = id || null;
  const item = id ? Storage.getEstoqueUsados().find(i => i.id === id) : null;

  const corpo = `
    <div class="form-grid" style="background:transparent;box-shadow:none;padding:0;margin:0">
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Descrição do Item *</label>
        <input type="text" id="est-f-descricao" class="edit-input"
          value="${esc(item?.descricao || '')}" placeholder="Ex: Geladeira 2 portas, Mesa de escritório...">
      </div>
      <div class="form-group">
        <label class="edit-label">Status *</label>
        <select id="est-f-status" class="edit-input">
          <option value="pronto"  ${(!item || item.status === 'pronto')  ? 'selected' : ''}>Pronto para Venda</option>
          <option value="vendido" ${item?.status === 'vendido' ? 'selected' : ''}>Vendido</option>
          <option value="arrumar" ${item?.status === 'arrumar' ? 'selected' : ''}>Precisa Arrumar</option>
        </select>
      </div>
      <div class="form-group">
        <label class="edit-label">Valor (R$)</label>
        <input type="text" id="est-f-valor" class="edit-input"
          value="${item?.valor ? formatarMoedaInput(item.valor) : ''}" placeholder="Ex: 1.500,00">
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Localização</label>
        <input type="text" id="est-f-localizacao" class="edit-input"
          value="${esc(item?.localizacao || '')}" placeholder="Ex: Depósito B, Prateleira 3...">
      </div>
    </div>`;

  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary" onclick="salvarItemEstoque()">Salvar</button>`;

  abrirModal(id ? 'Editar Item' : 'Adicionar Item ao Estoque', corpo, rodape);
}

async function salvarItemEstoque() {
  const descricao = document.getElementById('est-f-descricao')?.value?.trim();
  if (!descricao) { mostrarToast('Informe a descrição do item.', 'error'); return; }

  const existente = editandoEstoqueId
    ? Storage.getEstoqueUsados().find(i => i.id === editandoEstoqueId)
    : null;

  const item = {
    id:           editandoEstoqueId || Storage.generateId(),
    descricao,
    status:       document.getElementById('est-f-status')?.value || 'pronto',
    localizacao:  document.getElementById('est-f-localizacao')?.value?.trim() || '',
    valor:        parseBR(document.getElementById('est-f-valor')?.value || ''),
    dataCriacao:  existente?.dataCriacao || new Date().toISOString(),
  };

  try {
    await Storage.saveEstoqueUsado(item);
    mostrarToast(editandoEstoqueId ? 'Item atualizado!' : 'Item adicionado!', 'success');
    editandoEstoqueId = null;
    fecharModal();
    renderizarEstoqueUsados();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

async function deletarItemEstoque(id) {
  const item = Storage.getEstoqueUsados().find(i => i.id === id);
  if (!item) return;
  if (!confirmar(`Excluir permanentemente "${item.descricao}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteEstoqueUsado(id);
    mostrarToast('Item excluído.', 'warning');
    renderizarEstoqueUsados();
  } catch (e) {
    mostrarToast('Erro ao excluir: ' + e.message, 'error');
  }
}

// ═══════════════════════════════════════════════════════════
// ESTOQUE DE PRODUTOS — Catálogo
// ═══════════════════════════════════════════════════════════

function renderizarEstoqueCatalogo() {
  const produtos = Storage.getEstoqueProdutos();
  const zeradosNeg = produtos.filter(p => p.quantidade <= 0).length;
  setText('cat-total-produtos',   produtos.length);
  setText('cat-zerado-negativo',  zeradosNeg);

  const tbody = document.getElementById('cat-tbody');
  const table = document.getElementById('cat-table');
  const empty = document.getElementById('cat-empty');
  if (!tbody) return;

  if (produtos.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
    return;
  }
  if (table) table.style.display = '';
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = produtos.map(p => {
    const qtdCls = p.quantidade <= 0
      ? 'td-num cat-qty-neg'
      : 'td-num';
    return `
    <tr>
      <td data-label="Código"><strong>${esc(p.codigo)}</strong></td>
      <td data-label="Descrição">${esc(p.descricao)}</td>
      <td data-label="Qtde em Estoque" class="${qtdCls}"><strong>${p.quantidade}</strong></td>
      <td class="acoes">
        <button class="btn-icon btn-info"      onclick="abrirFormCatalogoProduto('${p.id}')" title="Editar descrição">Editar</button>
        <button class="btn-icon btn-accent"    onclick="abrirModalEntradaEstoque('${p.id}')" title="Lançar entrada">&#43; Entrada</button>
        <button class="btn-icon btn-secondary" onclick="abrirHistoricoProduto('${p.id}')" title="Ver histórico">Histórico</button>
        <button class="btn-icon btn-danger"    onclick="deletarCatalogoProduto('${p.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
      </td>
    </tr>`;
  }).join('');
}

function abrirFormCatalogoProduto(id) {
  const produto = id ? Storage.getEstoqueProdutos().find(p => p.id === id) : null;
  const titulo  = produto ? 'Editar Produto' : '+ Novo Produto';
  const corpo = `
    <div class="form-grid">
      <div class="form-group">
        <label>Código *</label>
        <input type="text" id="cat-f-codigo" value="${esc(produto?.codigo || '')}"
          ${produto ? 'readonly style="background:#f1f5f9;color:var(--text-muted)"' : ''}
          placeholder="Ex: ELV-001">
      </div>
      <div class="form-group">
        <label>Descrição *</label>
        <input type="text" id="cat-f-descricao" value="${esc(produto?.descricao || '')}" placeholder="Descrição do produto">
      </div>
      ${!produto ? `
      <div class="form-group">
        <label>Quantidade inicial em estoque *</label>
        <input type="number" id="cat-f-qtd-inicial" value="0" min="0">
      </div>` : ''}
    </div>`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary"   onclick="salvarCatalogoProduto('${id || ''}')">Salvar</button>`;
  abrirModal(titulo, corpo, rodape);
}

async function salvarCatalogoProduto(id) {
  const codigo    = (document.getElementById('cat-f-codigo')?.value || '').trim().toUpperCase();
  const descricao = (document.getElementById('cat-f-descricao')?.value || '').trim();
  const qtdEl     = document.getElementById('cat-f-qtd-inicial');
  const qtdInicial = qtdEl ? (parseInt(qtdEl.value) || 0) : 0;

  if (!codigo)    { mostrarToast('Informe o código do produto.', 'warning'); return; }
  if (!descricao) { mostrarToast('Informe a descrição.', 'warning'); return; }

  const produtos = Storage.getEstoqueProdutos();

  if (!id) {
    // Novo produto — verificar unicidade do código
    if (produtos.find(p => p.codigo.toUpperCase() === codigo)) {
      mostrarToast(`Já existe um produto com o código "${codigo}".`, 'error');
      return;
    }
    const hoje = RCM.hoje();
    const novo = {
      id: Storage.generateId(),
      codigo,
      descricao,
      quantidade: qtdInicial,
      movimentacoes: qtdInicial > 0
        ? [{ data: hoje, quantidade: qtdInicial, motivo: 'Estoque inicial' }]
        : [],
      dataCriacao: new Date().toISOString()
    };
    try {
      await Storage.saveEstoqueProduto(novo);
      fecharModal();
      mostrarToast('Produto cadastrado com sucesso.', 'success');
    } catch (e) {
      mostrarToast('Erro ao salvar: ' + e.message, 'error');
    }
  } else {
    const produto = produtos.find(p => p.id === id);
    if (!produto) return;
    produto.descricao = descricao;
    try {
      await Storage.saveEstoqueProduto(produto);
      fecharModal();
      mostrarToast('Produto atualizado.', 'success');
    } catch (e) {
      mostrarToast('Erro ao salvar: ' + e.message, 'error');
    }
  }
}

function abrirModalEntradaEstoque(prodId) {
  const hoje = RCM.hoje();
  const corpo = `
    <div class="form-grid">
      <div class="form-group">
        <label>Quantidade *</label>
        <input type="number" id="cat-entrada-qtd" min="1" value="1">
      </div>
      <div class="form-group">
        <label>Data *</label>
        <input type="date" id="cat-entrada-data" value="${hoje}">
      </div>
      <div class="form-group" style="grid-column: 1 / -1">
        <label>Observação</label>
        <input type="text" id="cat-entrada-obs" placeholder="Ex: Compra fornecedor X">
      </div>
    </div>`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary"   onclick="salvarEntradaEstoque('${prodId}')">Lançar Entrada</button>`;
  abrirModal('+ Lançar Entrada de Estoque', corpo, rodape);
}

async function salvarEntradaEstoque(prodId) {
  const qtd  = parseInt(document.getElementById('cat-entrada-qtd')?.value);
  const data = document.getElementById('cat-entrada-data')?.value;
  const obs  = (document.getElementById('cat-entrada-obs')?.value || '').trim();

  if (!qtd || qtd <= 0) { mostrarToast('Informe uma quantidade válida.', 'warning'); return; }
  if (!data)             { mostrarToast('Informe a data.', 'warning'); return; }

  const produto = Storage.getEstoqueProdutos().find(p => p.id === prodId);
  if (!produto) return;

  produto.quantidade += qtd;
  produto.movimentacoes = [...(produto.movimentacoes || []), {
    data,
    quantidade: qtd,
    motivo: obs || 'Entrada de estoque'
  }];

  try {
    await Storage.saveEstoqueProduto(produto);
    fecharModal();
    mostrarToast(`Entrada de ${qtd} unidade(s) registrada.`, 'success');
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

function abrirHistoricoProduto(prodId) {
  const produto = Storage.getEstoqueProdutos().find(p => p.id === prodId);
  if (!produto) return;
  const movs = [...(produto.movimentacoes || [])].reverse();
  const rows = movs.length === 0
    ? `<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:20px">Sem movimentações registradas.</td></tr>`
    : movs.map(m => {
        const cor   = m.quantidade < 0 ? 'color:var(--danger)' : 'color:var(--accent-dark)';
        const sinal = m.quantidade > 0 ? '+' : '';
        return `<tr>
          <td data-label="Data">${m.data ? formatarData(m.data) : '—'}</td>
          <td data-label="Qtde" style="${cor}"><strong>${sinal}${m.quantidade}</strong></td>
          <td data-label="Motivo">${esc(m.motivo || '—')}</td>
        </tr>`;
      }).join('');
  const corpo = `
    <p style="margin-bottom:12px;color:var(--text-light)">
      <strong>${esc(produto.codigo)}</strong> — ${esc(produto.descricao)}
      &nbsp;|&nbsp; Saldo atual: <strong>${produto.quantidade}</strong>
    </p>
    <div class="table-wrapper">
      <table class="data-table">
        <thead><tr><th>Data</th><th>Qtde</th><th>Motivo</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  abrirModal('Histórico de Movimentações', corpo,
    '<button class="btn-secondary" onclick="fecharModal()">Fechar</button>');
}

async function deletarCatalogoProduto(id) {
  const produto = Storage.getEstoqueProdutos().find(p => p.id === id);
  if (!produto) return;
  if (!confirmar(`Excluir o produto "${produto.codigo} — ${produto.descricao}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteEstoqueProduto(id);
    mostrarToast('Produto excluído.', 'info');
  } catch (e) {
    mostrarToast('Erro ao excluir: ' + e.message, 'error');
  }
}

// ═══════════════════════════════════════════════════════════
// EXPORTAR / IMPORTAR
// ═══════════════════════════════════════════════════════════
function exportarDados() {
  Storage.exportarJSON();
  mostrarToast('Arquivo JSON exportado!', 'success');
}

async function importarDados(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    mostrarToast('Importando dados para o Firestore...', 'info');
    const resultado = await Storage.importarJSON(file);
    await Storage.migrarItens();
    mostrarToast(`Importação concluída: ${resultado.novos} novos pedidos adicionados.`, 'success');
  } catch (e) {
    mostrarToast('Erro na importação: ' + e.message, 'error');
  }
  event.target.value = '';
}

// ═══════════════════════════════════════════════════════════
// TAREFAS
// ═══════════════════════════════════════════════════════════
const _tarefasSort = { col: null, asc: true };

function _classeLinhaTarefa(t) {
  const hoje = RCM.hoje();
  if (t.status === 'finalizado') return 'row-tarefa-finalizada';
  if (t.dataLimite && t.dataLimite < hoje) return 'row-tarefa-vencida';
  if (!t.dataLimite) return 'row-tarefa-sem-limite';
  return '';
}

function _valorOrdenacaoTarefa(t, col) {
  const STATUS_ORDER = { em_aberto: 0, em_andamento: 1, finalizado: 2 };
  switch (col) {
    case 'titulo':      return (t.titulo      || '').toLowerCase();
    case 'categoria':   return (t.categoria   || '').toLowerCase();
    case 'status':      return STATUS_ORDER[t.status] ?? 3;
    case 'responsavel': return (t.responsavel || '').toLowerCase();
    case 'dataLimite':  return t.dataLimite   || 'zzzz';
    default:            return '';
  }
}

// ── Calendário Semanal ────────────────────────────────────
function toggleCalendario() {
  _calendarioVisivel = !_calendarioVisivel;
  const el   = document.getElementById('cal-section');
  const icon = document.getElementById('cal-toggle-icon');
  if (el)   el.style.display   = _calendarioVisivel ? '' : 'none';
  if (icon) icon.textContent   = _calendarioVisivel ? '▲' : '▼';
  if (_calendarioVisivel) renderizarCalendarioSemanal();
}

function navegarSemanaCalendario(delta) {
  _calendarioSemanaOffset += delta;
  renderizarCalendarioSemanal();
}

function navegarDiaCalendario(delta) {
  _calMobileDiaOffset += delta;
  renderizarCalendarioSemanal();
}

function voltarHojeCalendario() {
  _calendarioSemanaOffset = 0;
  _calMobileDiaOffset     = 0;
  renderizarCalendarioSemanal();
}

function _getSegundaDaSemana(offset) {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const dow  = hoje.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  const seg  = new Date(hoje);
  seg.setDate(hoje.getDate() + diff + offset * 7);
  return seg;
}

function renderizarCalendarioSemanal() {
  const grid = document.getElementById('cal-grid');
  if (!grid || !_calendarioVisivel) return;

  const filtroResp   = document.getElementById('cal-filter-responsavel')?.value || '';
  const filtroCateg  = document.getElementById('cal-filter-categoria')?.value   || '';
  const filtroStatus = document.getElementById('cal-filter-status')?.value      || '';

  const tarefas = Storage.getTarefas().filter(t => {
    if (!t.dataLimite) return false;
    if (filtroResp   && t.responsavel !== filtroResp)   return false;
    if (filtroCateg  && t.categoria   !== filtroCateg)  return false;
    if (filtroStatus && t.status      !== filtroStatus) return false;
    return true;
  });

  const hoje     = new Date();
  hoje.setHours(0, 0, 0, 0);
  const isMobile = window.innerWidth < 640;

  let dias = [];
  if (isMobile) {
    for (let i = -1; i <= 1; i++) {
      const d = new Date(hoje);
      d.setDate(hoje.getDate() + i + _calMobileDiaOffset);
      dias.push(d);
    }
  } else {
    const seg = _getSegundaDaSemana(_calendarioSemanaOffset);
    for (let i = 0; i < 7; i++) {
      const d = new Date(seg);
      d.setDate(seg.getDate() + i);
      dias.push(d);
    }
  }

  const nomeDias  = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  const nomeMeses = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];

  const labelEl = document.getElementById('cal-periodo-label');
  if (labelEl && dias.length > 0) {
    const pr = dias[0], ul = dias[dias.length - 1];
    labelEl.textContent = pr.getMonth() === ul.getMonth()
      ? `${pr.getDate()} a ${ul.getDate()} de ${nomeMeses[ul.getMonth()]} ${ul.getFullYear()}`
      : `${pr.getDate()}/${nomeMeses[pr.getMonth()]} a ${ul.getDate()}/${nomeMeses[ul.getMonth()]} ${ul.getFullYear()}`;
  }

  grid.className = 'cal-grid' + (isMobile ? ' cal-grid-mobile' : '');

  grid.innerHTML = dias.map(dia => {
    const dateStr = `${dia.getFullYear()}-${String(dia.getMonth()+1).padStart(2,'0')}-${String(dia.getDate()).padStart(2,'0')}`;
    const tarefasDia = tarefas.filter(t => t.dataLimite === dateStr);
    const ehHoje     = dia.getTime() === hoje.getTime();

    return `
      <div class="cal-dia${ehHoje ? ' cal-dia-hoje' : ''}">
        <div class="cal-dia-header">
          <span class="cal-dia-nome">${nomeDias[dia.getDay()]}</span>
          <span class="cal-dia-num${ehHoje ? ' cal-dia-num-hoje' : ''}">${dia.getDate()}</span>
        </div>
        <div class="cal-dia-tarefas">
          ${tarefasDia.length === 0
            ? '<span class="cal-sem-tarefas">—</span>'
            : tarefasDia.map(t => `
              <div class="cal-tarefa cal-tarefa-${t.status}" onclick="verEditarTarefa('${t.id}')" title="${esc(t.titulo)}">
                <span class="cal-tarefa-titulo">${esc(t.titulo)}</span>
                ${t.responsavel ? `<span class="cal-tarefa-resp">${esc(t.responsavel)}</span>` : ''}
              </div>`).join('')}
        </div>
      </div>`;
  }).join('');
}

function ordenarTarefas(col) {
  if (_tarefasSort.col === col) {
    _tarefasSort.asc = !_tarefasSort.asc;
  } else {
    _tarefasSort.col = col;
    _tarefasSort.asc = true;
  }
  renderizarTarefas();
}

function renderizarTarefas() {
  const statusFiltro      = document.getElementById('tarefa-filter-status')?.value      || '';
  const categoriaFiltro   = document.getElementById('tarefa-filter-categoria')?.value   || '';
  const responsavelFiltro = document.getElementById('tarefa-filter-responsavel')?.value || '';

  let tarefas = Storage.getTarefas().filter(t => t.status !== 'finalizado');
  if (statusFiltro)      tarefas = tarefas.filter(t => t.status      === statusFiltro);
  if (categoriaFiltro)   tarefas = tarefas.filter(t => t.categoria   === categoriaFiltro);
  if (responsavelFiltro) tarefas = tarefas.filter(t => t.responsavel === responsavelFiltro);

  if (_tarefasSort.col) {
    tarefas = [...tarefas].sort((a, b) => {
      const va = _valorOrdenacaoTarefa(a, _tarefasSort.col);
      const vb = _valorOrdenacaoTarefa(b, _tarefasSort.col);
      const cmp = typeof va === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), 'pt-BR');
      return _tarefasSort.asc ? cmp : -cmp;
    });
  }

  ['titulo','categoria','status','responsavel','dataLimite'].forEach(col => {
    const el = document.getElementById(`tarefa-sort-${col}`);
    if (!el) return;
    el.textContent = _tarefasSort.col === col ? (_tarefasSort.asc ? ' ▲' : ' ▼') : '';
  });

  const tbody = document.getElementById('tarefas-tbody');
  const empty = document.getElementById('tarefas-empty');
  const table = document.getElementById('tarefas-table');

  if (tarefas.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
    renderizarCalendarioSemanal();
    renderizarTarefasFinalizadas();
    return;
  }
  if (table) table.style.display = '';
  if (empty) empty.style.display = 'none';

  renderizarCalendarioSemanal();
  tbody.innerHTML = tarefas.map(t => {
    const rowClass = _classeLinhaTarefa(t);
    const subs       = t.subtarefas || [];
    const subTotal   = subs.length;
    const subDone    = subs.filter(s => s.concluida).length;
    const subPct     = subTotal > 0 ? Math.round((subDone / subTotal) * 100) : 0;
    return `
    <tr class="${rowClass}">
      <td data-label="Título">
        <span class="tarefa-titulo-link"
              onclick="verEditarTarefa('${t.id}')">${esc(t.titulo)}</span>
        ${subTotal > 0 ? `
        <div class="sub-progresso-tabela">
          <div class="sub-barra-mini-wrap">
            <div class="sub-barra-mini-fill" style="width:${subPct}%"></div>
          </div>
          <span class="sub-contagem-mini">${subDone}/${subTotal}</span>
        </div>` : ''}
      </td>
      <td data-label="Categoria">${badgeCategoriaTarefa(t.categoria)}</td>
      <td data-label="Status">
        <select class="select-inline-status status-${t.status}"
                onchange="salvarInlineStatusTarefa('${t.id}',this.value);this.className='select-inline-status status-'+this.value">
          <option value="em_aberto"    ${t.status==='em_aberto'    ?'selected':''}>Em Aberto</option>
          <option value="em_andamento" ${t.status==='em_andamento' ?'selected':''}>Em Andamento</option>
          <option value="finalizado"   ${t.status==='finalizado'   ?'selected':''}>Finalizado</option>
        </select>
      </td>
      <td data-label="Responsável">${t.responsavel ? `<span class="badge badge-responsavel">${esc(t.responsavel)}</span>` : '<span class="text-muted-dash">—</span>'}</td>
      <td data-label="Data Limite">
        <input type="date" class="input-inline-data"
               value="${t.dataLimite || ''}"
               onchange="salvarInlineDataTarefa('${t.id}',this.value)">
      </td>
      <td class="acoes">
        <button class="btn-icon btn-info"   onclick="verEditarTarefa('${t.id}')" title="Ver / Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg></button>
        <button class="btn-icon btn-danger" onclick="deletarTarefa('${t.id}')"   title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
      </td>
    </tr>`;
  }).join('');
  renderizarTarefasFinalizadas();
}

function badgeCategoriaTarefa(categoria) {
  if (!categoria) return '<span class="text-muted-dash">—</span>';
  return `<span class="badge badge-categoria">${esc(categoria)}</span>`;
}

// ── Tarefas Finalizadas ───────────────────────────────────
const _tarefasFinSort = { col: null, asc: true };

function ordenarTarefasFinalizadas(col) {
  if (_tarefasFinSort.col === col) {
    _tarefasFinSort.asc = !_tarefasFinSort.asc;
  } else {
    _tarefasFinSort.col = col;
    _tarefasFinSort.asc = true;
  }
  renderizarTarefasFinalizadas();
}

function renderizarTarefasFinalizadas() {
  const secao = document.getElementById('tarefas-fin-secao');
  if (!secao) return;

  const todas = Storage.getTarefas().filter(t => t.status === 'finalizado');
  if (todas.length === 0) {
    secao.style.display = 'none';
    return;
  }
  secao.style.display = '';

  const categoriaFiltro   = document.getElementById('tarefa-fin-filter-categoria')?.value   || '';
  const responsavelFiltro = document.getElementById('tarefa-fin-filter-responsavel')?.value || '';
  const buscaTitulo       = (document.getElementById('tarefa-fin-busca')?.value || '').toLowerCase().trim();

  let tarefas = [...todas];
  if (categoriaFiltro)   tarefas = tarefas.filter(t => t.categoria   === categoriaFiltro);
  if (responsavelFiltro) tarefas = tarefas.filter(t => t.responsavel === responsavelFiltro);
  if (buscaTitulo)       tarefas = tarefas.filter(t => (t.titulo || '').toLowerCase().includes(buscaTitulo));

  if (_tarefasFinSort.col) {
    tarefas = tarefas.sort((a, b) => {
      const va = _valorOrdenacaoTarefa(a, _tarefasFinSort.col);
      const vb = _valorOrdenacaoTarefa(b, _tarefasFinSort.col);
      const cmp = typeof va === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), 'pt-BR');
      return _tarefasFinSort.asc ? cmp : -cmp;
    });
  }

  ['titulo', 'categoria', 'responsavel', 'dataLimite'].forEach(col => {
    const el = document.getElementById(`tarefa-fin-sort-${col}`);
    if (!el) return;
    el.textContent = _tarefasFinSort.col === col ? (_tarefasFinSort.asc ? ' ▲' : ' ▼') : '';
  });

  const tbody = document.getElementById('tarefas-fin-tbody');
  const empty = document.getElementById('tarefas-fin-empty');
  const table = document.getElementById('tarefas-fin-table');

  if (tarefas.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
    return;
  }
  if (table) table.style.display = '';
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = tarefas.map(t => {
    const subs     = t.subtarefas || [];
    const subTotal = subs.length;
    const subDone  = subs.filter(s => s.concluida).length;
    const subPct   = subTotal > 0 ? Math.round((subDone / subTotal) * 100) : 0;
    return `
    <tr>
      <td data-label="Título">
        <span class="tarefa-titulo-link tarefa-concluida-text"
              onclick="verEditarTarefa('${t.id}')">${esc(t.titulo)}</span>
        ${subTotal > 0 ? `
        <div class="sub-progresso-tabela">
          <div class="sub-barra-mini-wrap">
            <div class="sub-barra-mini-fill" style="width:${subPct}%"></div>
          </div>
          <span class="sub-contagem-mini">${subDone}/${subTotal}</span>
        </div>` : ''}
      </td>
      <td data-label="Categoria">${badgeCategoriaTarefa(t.categoria)}</td>
      <td data-label="Status"><span class="select-inline-status status-finalizado tarefas-fin-status-badge">Finalizado</span></td>
      <td data-label="Responsável">${t.responsavel ? `<span class="badge badge-responsavel">${esc(t.responsavel)}</span>` : '<span class="text-muted-dash">—</span>'}</td>
      <td data-label="Data Limite">${t.dataLimite || '<span class="text-muted-dash">—</span>'}</td>
      <td class="acoes">
        <button class="btn-icon btn-success" onclick="reabrirTarefa('${t.id}')" title="Reabrir tarefa">&#8635;</button>
        <button class="btn-icon btn-danger"  onclick="deletarTarefa('${t.id}')"  title="Excluir permanentemente"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
      </td>
    </tr>`;
  }).join('');
}

async function reabrirTarefa(id) {
  const t = Storage.getTarefas().find(t => t.id === id);
  if (!t) return;
  try {
    await Storage.saveTarefa({ ...t, status: 'em_aberto', dataConclusao: null });
    mostrarToast('Tarefa reaberta!', 'success');
    renderizarTarefas();
    renderizarDashboard();
  } catch (e) {
    mostrarToast('Erro ao reabrir tarefa: ' + e.message, 'error');
  }
}

// ── Edição inline ────────────────────────────────────────
async function salvarInlineStatusTarefa(id, novoStatus) {
  const t = Storage.getTarefas().find(t => t.id === id);
  if (!t) return;
  const atualizado = {
    ...t,
    status: novoStatus,
    dataConclusao: novoStatus === 'finalizado' && !t.dataConclusao
      ? new Date().toISOString() : t.dataConclusao,
  };
  try {
    await Storage.saveTarefa(atualizado);
    renderizarTarefas();
    renderizarDashboard();
  } catch (e) {
    mostrarToast('Erro ao salvar status: ' + e.message, 'error');
  }
}

async function salvarInlineDataTarefa(id, novaData) {
  const t = Storage.getTarefas().find(t => t.id === id);
  if (!t) return;
  try {
    await Storage.saveTarefa({ ...t, dataLimite: novaData });
    renderizarTarefas();
  } catch (e) {
    mostrarToast('Erro ao salvar data: ' + e.message, 'error');
  }
}

// ── Ver / Editar tarefa (modal) ──────────────────────────
function verEditarTarefa(id) {
  const t = Storage.getTarefas().find(t => t.id === id);
  if (!t) return;

  _subtarefasTemp = (t.subtarefas || []).map(s => ({ ...s }));

  const opt = (val, label, sel) =>
    `<option value="${val}" ${sel===val?'selected':''}>${label}</option>`;

  const corpo = `
    <div class="form-grid" style="background:transparent;box-shadow:none;padding:0;margin:0">
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Título *</label>
        <input type="text" id="et-titulo" class="edit-input" value="${esc(t.titulo)}">
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Descrição</label>
        <textarea id="et-descricao" class="edit-input" rows="3"
          style="resize:vertical;min-height:72px;font-family:inherit">${esc(t.descricao || '')}</textarea>
      </div>
      <div class="form-group">
        <label class="edit-label">Categoria *</label>
        <select id="et-categoria" class="edit-input">
          <option value="">Selecione...</option>
          ${opt('Escritório','Escritório',t.categoria)}
          ${opt('Assistência','Assistência',t.categoria)}
          ${opt('Garantia','Garantia',t.categoria)}
          ${opt('Montagem','Montagem',t.categoria)}
        </select>
      </div>
      <div class="form-group">
        <label class="edit-label">Status</label>
        <select id="et-status" class="edit-input">
          ${opt('em_aberto','Em Aberto',t.status)}
          ${opt('em_andamento','Em Andamento',t.status)}
          ${opt('finalizado','Finalizado',t.status)}
        </select>
      </div>
      <div class="form-group">
        <label class="edit-label">Responsável</label>
        <select id="et-responsavel" class="edit-input">
          <option value="" ${!t.responsavel?'selected':''}>—</option>
          ${opt('Augusto','Augusto',t.responsavel)}
          ${opt('Riguel','Riguel',t.responsavel)}
          ${opt('Rodrigo','Rodrigo',t.responsavel)}
        </select>
      </div>
      <div class="form-group">
        <label class="edit-label">Data Limite</label>
        <input type="date" id="et-datalimite" class="edit-input" value="${t.dataLimite || ''}">
      </div>
    </div>

    <div class="subtarefas-secao">
      <div class="subtarefas-header">
        <span class="subtarefas-titulo">Subtarefas</span>
        <span id="sub-contador" class="subtarefas-contador"></span>
      </div>
      <div class="subtarefas-add-row">
        <input type="text" id="sub-novo-texto" class="edit-input"
               placeholder="Digite uma subtarefa e pressione Enter..."
               onkeydown="if(event.key==='Enter'){adicionarSubtarefa();event.preventDefault()}">
        <button class="btn-secondary" onclick="adicionarSubtarefa()">&#43; Adicionar</button>
      </div>
      <div id="subtarefas-lista"></div>
    </div>`;

  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Fechar</button>
    <button class="btn-primary"   onclick="salvarEdicaoTarefa('${id}')">Salvar Alterações</button>`;

  abrirModal('Editar Tarefa', corpo, rodape);
  _renderizarSubtarefasModal();
  setTimeout(() => document.getElementById('et-titulo')?.focus(), 100);
}

// ── Subtarefas ───────────────────────────────────────────
function _renderizarSubtarefasModal() {
  const lista = document.getElementById('subtarefas-lista');
  if (!lista) return;

  const total = _subtarefasTemp.length;
  const done  = _subtarefasTemp.filter(s => s.concluida).length;

  const contador = document.getElementById('sub-contador');
  if (contador) contador.textContent = total > 0 ? `${done}/${total} concluídas` : '';

  if (total === 0) {
    lista.innerHTML = '<p class="sub-vazio">Nenhuma subtarefa ainda.</p>';
    return;
  }

  lista.innerHTML = `<div class="sub-lista">${
    _subtarefasTemp.map((s, idx) => `
      <div class="sub-item">
        <label class="check-label">
          <input type="checkbox" ${s.concluida ? 'checked' : ''}
                 onchange="_toggleSubtarefa(${idx})">
          <span class="check-custom check-green"></span>
        </label>
        <span class="sub-texto${s.concluida ? ' sub-concluida' : ''}">${esc(s.texto)}</span>
        <button class="btn-icon btn-danger-sm" onclick="_removerSubtarefa(${idx})"
                title="Remover subtarefa">&#10005;</button>
      </div>`).join('')
  }</div>`;
}

function adicionarSubtarefa() {
  const input = document.getElementById('sub-novo-texto');
  const texto = input?.value?.trim();
  if (!texto) { input?.focus(); return; }
  _subtarefasTemp.push({
    id:          Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    texto,
    concluida:   false,
    dataCriacao: new Date().toISOString(),
  });
  if (input) input.value = '';
  _renderizarSubtarefasModal();
  input?.focus();
}

function _toggleSubtarefa(idx) {
  if (_subtarefasTemp[idx]) {
    _subtarefasTemp[idx].concluida = !_subtarefasTemp[idx].concluida;
    _renderizarSubtarefasModal();
  }
}

function _removerSubtarefa(idx) {
  _subtarefasTemp.splice(idx, 1);
  _renderizarSubtarefasModal();
}

async function salvarEdicaoTarefa(id) {
  const t = Storage.getTarefas().find(t => t.id === id);
  if (!t) return;
  const titulo    = document.getElementById('et-titulo')?.value?.trim();
  const categoria = document.getElementById('et-categoria')?.value;
  if (!titulo)    { mostrarToast('Informe o título.', 'error');       return; }
  if (!categoria) { mostrarToast('Selecione a categoria.', 'error');  return; }

  const novoStatus = document.getElementById('et-status')?.value || t.status;
  const atualizado = {
    ...t,
    titulo,
    descricao:    document.getElementById('et-descricao')?.value?.trim()  || '',
    categoria,
    status:       novoStatus,
    responsavel:  document.getElementById('et-responsavel')?.value || '',
    dataLimite:   document.getElementById('et-datalimite')?.value  || '',
    dataConclusao: novoStatus === 'finalizado' && !t.dataConclusao
      ? new Date().toISOString() : t.dataConclusao,
    subtarefas:   _subtarefasTemp,
  };

  try {
    await Storage.saveTarefa(atualizado);
    mostrarToast('Tarefa atualizada!', 'success');
    fecharModal();
    renderizarTarefas();
    renderizarDashboard();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

// ── Formulário nova tarefa ───────────────────────────────
function abrirFormTarefa() {
  const corpo = `
    <div class="form-grid" style="background:transparent;box-shadow:none;padding:0;margin:0">
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Título *</label>
        <input type="text" id="tarefa-f-titulo" class="edit-input" placeholder="Digite o título da tarefa...">
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Descrição (opcional)</label>
        <textarea id="tarefa-f-descricao" class="edit-input" rows="3"
          placeholder="Detalhes da tarefa..." style="resize:vertical;min-height:72px;font-family:inherit"></textarea>
      </div>
      <div class="form-group">
        <label class="edit-label">Categoria *</label>
        <select id="tarefa-f-categoria" class="edit-input">
          <option value="">Selecione...</option>
          <option value="Escritório">Escritório</option>
          <option value="Assistência">Assistência</option>
          <option value="Garantia">Garantia</option>
          <option value="Montagem">Montagem</option>
        </select>
      </div>
      <div class="form-group">
        <label class="edit-label">Status</label>
        <select id="tarefa-f-status" class="edit-input">
          <option value="em_aberto" selected>Em Aberto</option>
          <option value="em_andamento">Em Andamento</option>
          <option value="finalizado">Finalizado</option>
        </select>
      </div>
      <div class="form-group">
        <label class="edit-label">Responsável (opcional)</label>
        <select id="tarefa-f-responsavel" class="edit-input">
          <option value="">—</option>
          <option value="Augusto">Augusto</option>
          <option value="Riguel">Riguel</option>
          <option value="Rodrigo">Rodrigo</option>
        </select>
      </div>
      <div class="form-group">
        <label class="edit-label">Data Limite (opcional)</label>
        <input type="date" id="tarefa-f-datalimite" class="edit-input">
      </div>
    </div>`;

  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary"   onclick="salvarTarefa()">Salvar Tarefa</button>`;

  abrirModal('Nova Tarefa', corpo, rodape);
  setTimeout(() => document.getElementById('tarefa-f-titulo')?.focus(), 100);
}

async function salvarTarefa() {
  const titulo    = document.getElementById('tarefa-f-titulo')?.value?.trim();
  const categoria = document.getElementById('tarefa-f-categoria')?.value;
  if (!titulo)    { mostrarToast('Informe o título da tarefa.', 'error'); return; }
  if (!categoria) { mostrarToast('Selecione a categoria.', 'error');      return; }

  const tarefa = {
    id:           Storage.generateId(),
    titulo,
    descricao:    document.getElementById('tarefa-f-descricao')?.value?.trim()   || '',
    categoria,
    status:       document.getElementById('tarefa-f-status')?.value              || 'em_aberto',
    responsavel:  document.getElementById('tarefa-f-responsavel')?.value          || '',
    dataLimite:   document.getElementById('tarefa-f-datalimite')?.value           || '',
    dataCriacao:  new Date().toISOString(),
  };

  try {
    await Storage.saveTarefa(tarefa);
    mostrarToast('Tarefa criada com sucesso!', 'success');
    fecharModal();
    renderizarTarefas();
    renderizarDashboard();
  } catch (e) {
    mostrarToast('Erro ao salvar tarefa: ' + e.message, 'error');
  }
}

async function deletarTarefa(id) {
  const t = Storage.getTarefas().find(t => t.id === id);
  if (!t) return;
  if (!confirmar(`Excluir permanentemente a tarefa "${t.titulo}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteTarefa(id);
    mostrarToast('Tarefa excluída.', 'warning');
    renderizarTarefas();
    renderizarDashboard();
  } catch (e) {
    mostrarToast('Erro ao excluir tarefa: ' + e.message, 'error');
  }
}

// ═══════════════════════════════════════════════════════════
// UTILITÁRIOS
// ═══════════════════════════════════════════════════════════
function formatarMoeda(valor) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor || 0);
}

function formatarMoedaInput(valor) {
  if (!valor) return '';
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function parseBR(str) {
  if (!str) return 0;
  str = str.toString().trim().replace(/\s/g, '');
  if (str.includes(',') && str.includes('.')) str = str.replace(/\./g, '').replace(',', '.');
  else if (str.includes(',')) str = str.replace(',', '.');
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(str)) str = str.replace(/\./g, '');  // "9.000" é nove mil
  return parseFloat(str) || 0;
}

function formatarData(isoDate) {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

function obterMesAno(isoDate) {
  if (!isoDate) return '';
  const [y, m] = isoDate.split('-');
  return `${m}/${y}`;
}

function nomeMes(mesAno) {
  const [m, y] = mesAno.split('/');
  const meses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  return `${meses[parseInt(m)-1]}/${y}`;
}

function formatarRecebimento(val) {
  if (val === undefined || val === null || val === '') return '—';
  const n = typeof val === 'number' ? val : parseBR(val);
  return n > 0 ? formatarMoeda(n) : '—';
}

function badgeStatus(status) {
  if (status === 'entregue') return '<span class="badge badge-entregue">Entregue</span>';
  if (status === 'parcial')  return '<span class="badge badge-parcial">Entrega Parcial</span>';
  return '<span class="badge badge-aberto">Em Aberto</span>';
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}
function setVal(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}
function getVal(id) {
  return document.getElementById(id)?.value || '';
}
function esc(str) {
  return (str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function confirmar(msg) {
  return window.confirm(msg);
}

// ═══════════════════════════════════════════════════════════
// CRM — Gestão de Clientes
// ═══════════════════════════════════════════════════════════

function _calcularProximaTarefaCRM(tarefas) {
  const datas = (tarefas || [])
    .filter(t => !t.concluida && t.dataTarefa)
    .map(t => t.dataTarefa)
    .sort();
  return datas[0] || '';
}

function renderizarCRM() {
  const clientes = Storage.getClientes();

  const total      = clientes.length;
  const quentes    = clientes.filter(c => c.status === 'Quente').length;
  const fechados   = clientes.filter(c => c.status === 'Fechado').length;
  const valorTotal = clientes.reduce((s, c) => s + (Number(c.valor) || 0), 0);

  setText('crm-total-clientes', total);
  setText('crm-total-quentes',  quentes);
  setText('crm-total-fechados', fechados);
  setText('crm-valor-total',    formatarMoeda(valorTotal));

  const statusF = document.getElementById('crm-filter-status')?.value || '';
  const respF   = document.getElementById('crm-filter-resp')?.value   || '';
  const buscaF  = document.getElementById('crm-filter-busca')?.value?.toLowerCase() || '';

  // Tabela principal: apenas Quente e Frio (Fechado/Perdido ficam na seção abaixo)
  let filtrado = clientes.filter(c => c.status !== 'Fechado' && c.status !== 'Perdido');
  if (statusF) filtrado = filtrado.filter(c => c.status === statusF);
  if (respF)   filtrado = filtrado.filter(c => c.responsavel === respF);
  if (buscaF)  filtrado = filtrado.filter(c => (c.nome || '').toLowerCase().includes(buscaF));

  filtrado = sortarArray(filtrado, 'crm', (c, col) => {
    if (col === 'nome')          return c.nome || '';
    if (col === 'cidade')        return c.cidade || '';
    if (col === 'telefone')      return c.telefone || '';
    if (col === 'valor')         return c.valor || 0;
    if (col === 'responsavel')   return c.responsavel || '';
    if (col === 'dataCadastro')  return c.dataCadastro || '';
    if (col === 'proximaTarefa') return c.proximaTarefa || '';
    if (col === 'status')        return c.status || '';
    return '';
  });

  const tbody = document.getElementById('crm-tbody');
  const empty = document.getElementById('crm-empty');
  const table = document.getElementById('crm-table');
  if (!tbody) return;

  aplicarSortHeaderCRM();

  if (filtrado.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
    tbody.innerHTML = '';
    _renderizarCRMMobile([]);
    _renderizarCRMFechados();
    return;
  }

  if (table) table.style.display = '';
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = filtrado.map(c => {
    const rowClass  = _classeLinhaCRM(c);
    const statusKey = (c.status || 'frio').toLowerCase();
    const respHTML  = c.responsavel
      ? `<span class="badge badge-responsavel">${esc(c.responsavel)}</span>`
      : '<span class="text-muted-dash">—</span>';
    const ptHTML    = (() => {
      if (!c.proximaTarefa) return '<span class="text-muted-dash crm-sem-tarefa-aviso" title="Sem tarefas agendadas">Sem tarefa</span>';
      const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
      const vencida = new Date(c.proximaTarefa + 'T00:00:00') < hoje;
      return `<span class="crm-tarefa-data${vencida ? ' crm-tarefa-vencida' : ''}">${formatarData(c.proximaTarefa)}</span>`;
    })();

    return `
    <tr class="${rowClass}">
      <td>
        <span class="crm-nome-link" onclick="verEditarClienteCRM('${c.id}')">${esc(c.nome || '—')}</span>
      </td>
      <td>${esc(c.cidade || '—')}</td>
      <td class="crm-td-editable" onclick="ativarEdicaoTelefoneCRM(this,'${c.id}')">${esc(c.telefone || '—')}</td>
      <td class="td-num crm-td-editable" onclick="ativarEdicaoValorCRM(this,'${c.id}')">
        <strong>${formatarMoeda(Number(c.valor) || 0)}</strong>
      </td>
      <td class="crm-td-editable" onclick="ativarEdicaoRespCRM(this,'${c.id}')">
        ${respHTML}
      </td>
      <td class="crm-td-editable" onclick="ativarEdicaoProximaTarefaCRM(this,'${c.id}')">${ptHTML}</td>
      <td>
        <select class="select-inline-status crm-status-${statusKey}"
                onchange="salvarInlineStatusCRM('${c.id}',this.value);this.className='select-inline-status crm-status-'+this.value.toLowerCase()">
          <option value="Quente"  ${c.status==='Quente' ?'selected':''}>Quente</option>
          <option value="Frio"    ${c.status==='Frio'   ?'selected':''}>Frio</option>
          <option value="Fechado" ${c.status==='Fechado'?'selected':''}>Fechado</option>
          <option value="Perdido" ${c.status==='Perdido'?'selected':''}>Perdido</option>
        </select>
      </td>
      <td class="acoes">
        <button class="btn-icon btn-info"   onclick="verEditarClienteCRM('${c.id}')" title="Ver / Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg></button>
        <button class="btn-icon btn-danger" onclick="deletarClienteCRM('${c.id}')"   title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
      </td>
    </tr>`;
  }).join('');

  _renderizarCRMMobile(filtrado);
  _renderizarCRMFechados();
}

function _renderizarCRMFechados() {
  const clientes = Storage.getClientes();

  const statusF = document.getElementById('crm-fin-filter-status')?.value || '';
  const respF   = document.getElementById('crm-fin-filter-resp')?.value   || '';
  const buscaF  = document.getElementById('crm-fin-filter-busca')?.value?.toLowerCase() || '';

  let filtrado = clientes.filter(c => c.status === 'Fechado' || c.status === 'Perdido');
  if (statusF) filtrado = filtrado.filter(c => c.status === statusF);
  if (respF)   filtrado = filtrado.filter(c => c.responsavel === respF);
  if (buscaF)  filtrado = filtrado.filter(c => (c.nome || '').toLowerCase().includes(buscaF));

  filtrado = sortarArray(filtrado, 'crmFin', (c, col) => {
    if (col === 'nome')          return c.nome || '';
    if (col === 'cidade')        return c.cidade || '';
    if (col === 'telefone')      return c.telefone || '';
    if (col === 'valor')         return c.valor || 0;
    if (col === 'responsavel')   return c.responsavel || '';
    if (col === 'dataCadastro')  return c.dataCadastro || '';
    if (col === 'proximaTarefa') return c.proximaTarefa || '';
    if (col === 'status')        return c.status || '';
    return '';
  });

  const tbody = document.getElementById('crm-fin-tbody');
  const empty = document.getElementById('crm-fin-empty');
  const table = document.getElementById('crm-fin-table');
  if (!tbody) return;

  aplicarSortHeaderCRMFin();

  if (filtrado.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
    tbody.innerHTML = '';
    _renderizarCRMFinMobile([]);
    return;
  }

  if (table) table.style.display = '';
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = filtrado.map(c => {
    const isFechado = c.status === 'Fechado';
    const rowClass  = isFechado ? 'row-crm-fin-fechado' : 'row-crm-fin-perdido';
    const statusBadgeClass = isFechado ? 'crm-fin-badge-fechado' : 'crm-fin-badge-perdido';
    const statusIcon       = isFechado ? '✓' : '✕';
    const respHTML = c.responsavel
      ? `<span class="badge badge-responsavel">${esc(c.responsavel)}</span>`
      : '<span class="text-muted-dash">—</span>';
    const ptHTML = c.proximaTarefa
      ? `<span class="crm-tarefa-data">${formatarData(c.proximaTarefa)}</span>`
      : '<span class="text-muted-dash">—</span>';

    return `
    <tr class="${rowClass}">
      <td>
        <span class="crm-nome-link" onclick="verEditarClienteCRM('${c.id}')">${esc(c.nome || '—')}</span>
      </td>
      <td>${esc(c.cidade || '—')}</td>
      <td>${esc(c.telefone || '—')}</td>
      <td class="td-num"><strong>${formatarMoeda(Number(c.valor) || 0)}</strong></td>
      <td>${respHTML}</td>
      <td>${ptHTML}</td>
      <td><span class="crm-fin-status-badge ${statusBadgeClass}">${statusIcon} ${esc(c.status)}</span></td>
      <td class="acoes" style="white-space:nowrap">
        <button class="btn-icon btn-info"   onclick="verEditarClienteCRM('${c.id}')"  title="Ver / Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg></button>
        <button class="btn-icon btn-success" onclick="reativarClienteCRM('${c.id}')" title="Reativar como Frio"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg></button>
        <button class="btn-icon btn-danger"  onclick="deletarClienteCRM('${c.id}')"  title="Excluir definitivamente"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
      </td>
    </tr>`;
  }).join('');
  _renderizarCRMFinMobile(filtrado);
}

function aplicarSortHeaderCRMFin() {
  const { col, dir } = sortState.crmFin;
  document.querySelectorAll('#crm-fin-table th.sortable').forEach(th => {
    th.classList.remove('sort-asc', 'sort-desc');
    if (th.dataset.col === col) th.classList.add(dir === 'asc' ? 'sort-asc' : 'sort-desc');
  });
}

// ── Mobile CRM: renderização de cards ────────────────────

function _htmlNomeCidadeMobileCRM(c) {
  return `<div class="crm-mc-nome-wrap">
          <span class="crm-mc-nome" onclick="verEditarClienteCRM('${c.id}')">${esc(c.nome || '—')}</span>
          ${c.cidade ? `<span class="crm-mc-cidade">${esc(c.cidade)}</span>` : ''}
        </div>`;
}

function _renderizarCRMMobile(filtrado) {
  const container = document.getElementById('crm-mobile-cards');
  const emptyEl   = document.getElementById('crm-mobile-empty');
  if (!container) return;

  if (filtrado.length === 0) {
    container.innerHTML = '';
    if (emptyEl) emptyEl.style.display = '';
    return;
  }
  if (emptyEl) emptyEl.style.display = 'none';

  container.innerHTML = filtrado.map(c => {
    const statusKey  = (c.status || 'frio').toLowerCase();
    const statusIcon = { quente: '●', frio: '○', fechado: '✓', perdido: '✕' }[statusKey] || '○';
    const tel        = (c.telefone || '').replace(/\D/g, '');
    const telLink    = tel
      ? `<a href="tel:+55${tel}" class="crm-mc-btn crm-mc-btn-tel" title="Ligar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg></a>`
      : '';
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    let ptTexto = '<span class="crm-mc-pt-sem">Sem tarefa</span>';
    if (c.proximaTarefa) {
      const vencida = new Date(c.proximaTarefa + 'T00:00:00') < hoje;
      ptTexto = `<span class="${vencida ? 'crm-mc-pt-vencida' : 'crm-mc-pt-ok'}">${formatarData(c.proximaTarefa)}</span>`;
    }

    return `
    <div class="crm-mc crm-mc-${statusKey}">
      <div class="crm-mc-header">
        ${_htmlNomeCidadeMobileCRM(c)}
        <div class="crm-mc-status-wrap">
          <button class="crm-mc-status-btn crm-mc-sbtn-${statusKey}" onclick="toggleStatusDropdownMobileCRM('${c.id}')">${statusIcon} ${esc(c.status || 'Frio')} &#9660;</button>
          <div class="crm-mc-status-dd" id="crm-mc-status-dd-${c.id}" style="display:none">
            <button onclick="mudarStatusMobileCRM('${c.id}','Quente')">Quente</button>
            <button onclick="mudarStatusMobileCRM('${c.id}','Frio')">Frio</button>
            <button onclick="mudarStatusMobileCRM('${c.id}','Fechado')">Fechado</button>
            <button onclick="mudarStatusMobileCRM('${c.id}','Perdido')">Perdido</button>
          </div>
        </div>
      </div>
      <div class="crm-mc-meta">
        <span>${esc(c.responsavel || '—')}</span>
        ${ptTexto}
      </div>
      <div class="crm-mc-valor">${formatarMoeda(Number(c.valor) || 0)}</div>
      <div class="crm-mc-actions">
        ${telLink}
        <button class="crm-mc-btn crm-mc-btn-tarefa" onclick="abrirMiniTarefaMobile('${c.id}')">Tarefa</button>
        <button class="crm-mc-btn crm-mc-btn-contato" onclick="abrirContatoMobile('${c.id}')">Contato</button>
        <button class="crm-mc-btn crm-mc-btn-ver" onclick="verEditarClienteCRM('${c.id}')">Ver</button>
      </div>
      <div class="crm-mc-mini-form" id="crm-mc-tarefa-${c.id}" style="display:none">
        <input type="text" id="crm-mc-t-texto-${c.id}" class="crm-mc-mini-input" placeholder="Texto da tarefa...">
        <input type="date" id="crm-mc-t-data-${c.id}" class="crm-mc-mini-date">
        <div class="crm-mc-mini-btns">
          <button class="btn-icon btn-success" onclick="salvarMiniTarefaMobile('${c.id}')">&#10003;</button>
          <button class="btn-icon btn-secondary" onclick="fecharMiniTarefaMobile('${c.id}')">&#10005;</button>
        </div>
      </div>
      <div class="crm-mc-mini-form" id="crm-mc-contato-${c.id}" style="display:none">
        <input type="text" id="crm-mc-contato-nota-${c.id}" class="crm-mc-mini-input" placeholder="Nota r&#225;pida (opcional)...">
        <div class="crm-mc-mini-btns">
          <button class="btn-icon btn-success" onclick="salvarContatoMobile('${c.id}')">&#10003;</button>
          <button class="btn-icon btn-secondary" onclick="fecharContatoMobile('${c.id}')">&#10005;</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function _renderizarCRMFinMobile(filtrado) {
  const container = document.getElementById('crm-fin-mobile-cards');
  const emptyEl   = document.getElementById('crm-fin-mobile-empty');
  if (!container) return;

  if (filtrado.length === 0) {
    container.innerHTML = '';
    if (emptyEl) emptyEl.style.display = '';
    return;
  }
  if (emptyEl) emptyEl.style.display = 'none';

  container.innerHTML = filtrado.map(c => {
    const isFechado  = c.status === 'Fechado';
    const statusIcon = isFechado ? '✓' : '✕';
    const badgeCls   = isFechado ? 'crm-mc-fin-fechado' : 'crm-mc-fin-perdido';
    const ptTexto    = c.proximaTarefa ? `${formatarData(c.proximaTarefa)}` : '—';

    return `
    <div class="crm-mc ${badgeCls}">
      <div class="crm-mc-header">
        ${_htmlNomeCidadeMobileCRM(c)}
        <span class="crm-mc-status-badge ${badgeCls}-badge">${statusIcon} ${esc(c.status)}</span>
      </div>
      <div class="crm-mc-meta">
        <span>${esc(c.responsavel || '—')}</span>
        <span>${ptTexto}</span>
      </div>
      <div class="crm-mc-valor">${formatarMoeda(Number(c.valor) || 0)}</div>
      <div class="crm-mc-actions">
        <button class="crm-mc-btn crm-mc-btn-ver"     onclick="verEditarClienteCRM('${c.id}')">Ver</button>
        <button class="crm-mc-btn crm-mc-btn-reativar" onclick="reativarClienteCRM('${c.id}')">Reativar</button>
        <button class="crm-mc-btn crm-mc-btn-danger"  onclick="deletarClienteCRM('${c.id}')">Excluir</button>
      </div>
    </div>`;
  }).join('');
}

// ── Mobile CRM: filtros toggle ────────────────────────────

function toggleFiltrosCRM() {
  const wrapper = document.getElementById('crm-filters-wrapper');
  if (!wrapper) return;
  wrapper.classList.toggle('crm-filters-open');
  const arrow = document.getElementById('crm-filtro-arrow');
  if (arrow) arrow.textContent = wrapper.classList.contains('crm-filters-open') ? '▲' : '▼';
}

function toggleFiltrosCRMFin() {
  const wrapper = document.getElementById('crm-fin-filters-wrapper');
  if (!wrapper) return;
  wrapper.classList.toggle('crm-filters-open');
  const arrow = document.getElementById('crm-fin-filtro-arrow');
  if (arrow) arrow.textContent = wrapper.classList.contains('crm-filters-open') ? '▲' : '▼';
}

// ── Mobile CRM: status dropdown ───────────────────────────

function toggleStatusDropdownMobileCRM(id) {
  document.querySelectorAll('.crm-mc-status-dd').forEach(dd => {
    if (dd.id !== `crm-mc-status-dd-${id}`) dd.style.display = 'none';
  });
  const dd = document.getElementById(`crm-mc-status-dd-${id}`);
  if (!dd) return;
  dd.style.display = dd.style.display === 'none' ? 'flex' : 'none';
}

async function mudarStatusMobileCRM(id, novoStatus) {
  const dd = document.getElementById(`crm-mc-status-dd-${id}`);
  if (dd) dd.style.display = 'none';
  await salvarInlineStatusCRM(id, novoStatus);
}

// ── Mobile CRM: mini formulário de tarefa ────────────────

function abrirMiniTarefaMobile(id) {
  document.querySelectorAll('.crm-mc-mini-form').forEach(el => el.style.display = 'none');
  const form = document.getElementById(`crm-mc-tarefa-${id}`);
  if (!form) return;
  form.style.display = 'flex';
  const input = document.getElementById(`crm-mc-t-texto-${id}`);
  if (input) input.focus();
}

function fecharMiniTarefaMobile(id) {
  const form = document.getElementById(`crm-mc-tarefa-${id}`);
  if (form) form.style.display = 'none';
}

async function salvarMiniTarefaMobile(id) {
  const textoEl = document.getElementById(`crm-mc-t-texto-${id}`);
  const dataEl  = document.getElementById(`crm-mc-t-data-${id}`);
  const texto   = textoEl?.value?.trim();
  if (!texto) { textoEl?.focus(); return; }

  const c = Storage.getCliente(id);
  if (!c) return;

  const novaTarefa = {
    id:          Storage.generateId(),
    texto,
    dataTarefa:  dataEl?.value || '',
    dataCriacao: new Date().toISOString(),
    concluida:   false,
  };

  const tarefas      = [...(c.tarefas || []), novaTarefa];
  const proximaTarefa = _calcularProximaTarefaCRM(tarefas);

  try {
    await Storage.saveCliente({ ...c, tarefas, proximaTarefa });
    mostrarToast('Tarefa adicionada!', 'success');
  } catch (e) {
    mostrarToast('Erro ao salvar tarefa: ' + e.message, 'error');
  }
}

// ── Mobile CRM: registrar contato rápido ─────────────────

function abrirContatoMobile(id) {
  document.querySelectorAll('.crm-mc-mini-form').forEach(el => el.style.display = 'none');
  const form = document.getElementById(`crm-mc-contato-${id}`);
  if (!form) return;
  form.style.display = 'flex';
  const input = document.getElementById(`crm-mc-contato-nota-${id}`);
  if (input) input.focus();
}

function fecharContatoMobile(id) {
  const form = document.getElementById(`crm-mc-contato-${id}`);
  if (form) form.style.display = 'none';
}

async function salvarContatoMobile(id) {
  const c = Storage.getCliente(id);
  if (!c) return;

  const noteEl  = document.getElementById(`crm-mc-contato-nota-${id}`);
  const nota    = noteEl?.value?.trim() || '';
  const agora   = new Date();
  const dataHora = agora.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const texto   = nota ? `Contato realizado em ${dataHora} — ${nota}` : `Contato realizado em ${dataHora}`;

  const novaEntrada = { id: Storage.generateId(), texto, data: agora.toISOString() };

  try {
    await Storage.saveCliente({ ...c, historico: [...(c.historico || []), novaEntrada] });
    mostrarToast('Contato registrado!', 'success');
  } catch (e) {
    mostrarToast('Erro ao registrar contato: ' + e.message, 'error');
  }
}

async function reativarClienteCRM(id) {
  const c = Storage.getCliente(id);
  if (!c) return;
  if (!confirmar(`Reativar "${c.nome}"?\nO cliente voltará para a tabela principal com status "Frio".`)) return;
  try {
    await Storage.saveCliente({ ...c, status: 'Frio' });
    mostrarToast('Cliente reativado como Frio!', 'success');
  } catch (e) { mostrarToast('Erro ao reativar: ' + e.message, 'error'); }
}

function limparFiltrosCRMFin() {
  ['crm-fin-filter-status', 'crm-fin-filter-resp'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const busca = document.getElementById('crm-fin-filter-busca');
  if (busca) busca.value = '';
  renderizarCRM();
}

function _classeLinhaCRM(c) {
  if (!c.proximaTarefa) return 'row-crm-sem-tarefa';
  if (c.status === 'Quente')  return 'row-crm-quente';
  if (c.status === 'Frio')    return 'row-crm-frio';
  if (c.status === 'Fechado') return 'row-crm-fechado';
  if (c.status === 'Perdido') return 'row-crm-perdido';
  return '';
}

function aplicarSortHeaderCRM() {
  const { col, dir } = sortState.crm;
  document.querySelectorAll('#crm-table th.sortable').forEach(th => {
    th.classList.remove('sort-asc', 'sort-desc');
    if (th.dataset.col === col) th.classList.add(dir === 'asc' ? 'sort-asc' : 'sort-desc');
  });
}

function _formatarDataCRM(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR');
}

function _formatarDataHoraCRM(iso) {
  if (!iso) return '—';
  const d    = new Date(iso);
  const data = d.toLocaleDateString('pt-BR');
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${data} às ${hora}`;
}

function limparFiltrosCRM() {
  ['crm-filter-status', 'crm-filter-resp'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const busca = document.getElementById('crm-filter-busca');
  if (busca) busca.value = '';
  renderizarCRM();
}

// ── Edição inline na tabela ──────────────────────────────

function ativarEdicaoValorCRM(cell, id) {
  if (cell.querySelector('input')) return;
  const c = Storage.getCliente(id);
  if (!c) return;
  const valorAtual = c.valor ? formatarMoedaInput(c.valor) : '';
  cell.innerHTML = `<input type="text" class="crm-inline-input"
    value="${valorAtual}" placeholder="0,00"
    onblur="salvarInlineValorCRM(this,'${id}')"
    onkeydown="if(event.key==='Enter')this.blur();if(event.key==='Escape'){event.preventDefault();renderizarCRM()}"
    onclick="event.stopPropagation()"
    style="width:110px;text-align:right">`;
  const inp = cell.querySelector('input');
  inp.focus();
  inp.select();
}

async function salvarInlineValorCRM(input, id) {
  const c = Storage.getCliente(id);
  if (!c) return;
  try {
    await Storage.saveCliente({ ...c, valor: parseBR(input.value) });
  } catch (e) {
    mostrarToast('Erro ao salvar valor: ' + e.message, 'error');
    renderizarCRM();
  }
}

function ativarEdicaoRespCRM(cell, id) {
  if (cell.querySelector('select')) return;
  const c = Storage.getCliente(id);
  if (!c) return;
  const resp = c.responsavel || '';
  cell.innerHTML = `<select class="select-status-compra"
    onchange="salvarInlineRespCRM(this,'${id}')"
    onblur="renderizarCRM()"
    onclick="event.stopPropagation()">
    <option value="" ${!resp?'selected':''}>—</option>
    <option value="Augusto" ${resp==='Augusto'?'selected':''}>Augusto</option>
    <option value="Riguel"  ${resp==='Riguel' ?'selected':''}>Riguel</option>
    <option value="Rodrigo" ${resp==='Rodrigo'?'selected':''}>Rodrigo</option>
  </select>`;
  cell.querySelector('select').focus();
}

async function salvarInlineRespCRM(select, id) {
  const c = Storage.getCliente(id);
  if (!c) return;
  try {
    await Storage.saveCliente({ ...c, responsavel: select.value });
  } catch (e) {
    mostrarToast('Erro ao salvar responsável: ' + e.message, 'error');
    renderizarCRM();
  }
}

// ── Telefone: padrão "62 8129-6227" / "62 98129-6227" ─────
const MSG_TELEFONE_INVALIDO_CRM = 'Telefone em formato inválido, confira o número';

// Apenas dígitos, sem o "55" do início (quando o número tem 12 ou 13 dígitos)
function _digitosTelefoneCRM(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  return d;
}

// Retorna o telefone no padrão, ou null se não for possível converter
function formatarTelefoneCRM(tel) {
  const d = _digitosTelefoneCRM(tel);
  if (!/^[1-9]\d/.test(d)) return null;
  if (d.length === 10) return `${d.slice(0, 2)} ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length === 11 && d[2] === '9') return `${d.slice(0, 2)} ${d.slice(2, 7)}-${d.slice(7)}`;
  return null;
}

// Valida o campo: '' (vazio é permitido), telefone formatado, ou null se inválido
function _lerTelefoneCRM(valor) {
  if (!String(valor || '').trim()) return '';
  return formatarTelefoneCRM(valor);
}

// Formata o campo ao colar, digitar (com o cursor no fim) e ao sair do campo
function mascaraTelefoneCRM(input, evento) {
  if (evento === 'input' && input.selectionStart !== input.value.length) return;
  const fmt = formatarTelefoneCRM(input.value);
  if (fmt && fmt !== input.value) input.value = fmt;
  if (evento === 'blur' && input.value.trim() && !fmt) mostrarToast(MSG_TELEFONE_INVALIDO_CRM, 'warning');
}

function _attrsTelefoneCRM() {
  return `type="tel" inputmode="tel" autocomplete="off" placeholder="62 98129-6227"
    oninput="if(!(event.inputType||'').startsWith('delete'))mascaraTelefoneCRM(this,'input')"
    onpaste="setTimeout(()=>mascaraTelefoneCRM(this,'paste'),0)"`;
}

// ── Duplicados: mesmo nome ou mesmo telefone (DDD + últimos 8 dígitos) ──
function _chaveNomeCRM(nome) {
  return String(nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .trim().replace(/\s+/g, ' ').toLowerCase();
}

// ── Cidade: sugestões a partir das cidades já cadastradas no CRM ──
function _listaCidadesCRM() {
  const porChave = new Map(); // chave normalizada -> Map(grafia -> quantidade)
  Storage.getClientes().forEach(c => {
    const nome = String(c.cidade || '').trim().replace(/\s+/g, ' ');
    if (!nome) return;
    const k = _chaveNomeCRM(nome);
    const grafias = porChave.get(k) || new Map();
    grafias.set(nome, (grafias.get(nome) || 0) + 1);
    porChave.set(k, grafias);
  });
  // Uma grafia por cidade (a mais usada), em ordem alfabética
  return [...porChave.values()]
    .map(g => [...g.entries()].sort((a, b) => b[1] - a[1])[0][0])
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

// Se a cidade já existe escrita de outro jeito, usa a grafia já cadastrada
function _cidadeCanonicaCRM(valor) {
  const nome = String(valor || '').trim().replace(/\s+/g, ' ');
  if (!nome) return '';
  const k = _chaveNomeCRM(nome);
  return _listaCidadesCRM().find(c => _chaveNomeCRM(c) === k) || nome;
}

function _htmlCampoCidadeCRM(id, valor, proximoId) {
  return `<div class="crm-cidade-wrap">
          <input type="text" id="${id}" class="edit-input" value="${esc(valor || '')}" placeholder="Ex: Goiânia"
                 autocomplete="off" autocapitalize="words"
                 onfocus="abrirSugestoesCidadeCRM(this,true)" onclick="abrirSugestoesCidadeCRM(this,true)"
                 oninput="abrirSugestoesCidadeCRM(this,false)"
                 onkeydown="teclaCidadeCRM(event,this,'${proximoId}')"
                 onblur="sairCidadeCRM(this)">
          <ul class="crm-cidade-sugestoes" style="display:none"></ul>
        </div>`;
}

// todas=true: ao clicar/entrar no campo mostra todas; false: filtra pelo que foi digitado
function abrirSugestoesCidadeCRM(input, todas) {
  const ul = input.nextElementSibling;
  if (todas && ul.style.display !== 'none') return;
  const termo = todas ? '' : _chaveNomeCRM(input.value);
  const itens = _listaCidadesCRM().filter(c => _chaveNomeCRM(c).includes(termo));
  ul.dataset.ativo = '-1';
  if (!itens.length) { ul.style.display = 'none'; ul.innerHTML = ''; return; }
  ul.innerHTML = itens.map(c =>
    `<li onmousedown="event.preventDefault()" onclick="escolherCidadeCRM(this)">${esc(c)}</li>`).join('');
  ul.style.display = '';
  ul.scrollTop = 0;
}

function escolherCidadeCRM(li) {
  const ul = li.parentElement;
  ul.previousElementSibling.value = li.textContent;
  ul.style.display = 'none';
}

function _marcarCidadeAtivaCRM(ul, idx) {
  ul.dataset.ativo = String(idx);
  [...ul.children].forEach((li, i) => li.classList.toggle('ativo', i === idx));
  ul.children[idx]?.scrollIntoView({ block: 'nearest' });
}

function teclaCidadeCRM(e, input, proximoId) {
  const ul     = input.nextElementSibling;
  const itens  = [...ul.children];
  const aberta = ul.style.display !== 'none' && itens.length > 0;
  const ativo  = parseInt(ul.dataset.ativo || '-1', 10);

  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!aberta) { abrirSugestoesCidadeCRM(input, false); return; }
    const novo = e.key === 'ArrowDown' ? Math.min(ativo + 1, itens.length - 1) : Math.max(ativo - 1, 0);
    _marcarCidadeAtivaCRM(ul, novo);
  } else if (e.key === 'Enter') {
    if (aberta && ativo >= 0) input.value = itens[ativo].textContent;
    ul.style.display = 'none';
    navegarEnter(e, proximoId);
  } else if (e.key === 'Escape' && aberta) {
    e.preventDefault();
    e.stopPropagation();
    ul.style.display = 'none';
  }
}

function sairCidadeCRM(input) {
  setTimeout(() => {
    if (document.activeElement === input) return;
    input.nextElementSibling.style.display = 'none';
    input.value = _cidadeCanonicaCRM(input.value);
  }, 200);
}

function _chaveTelefoneCRM(tel) {
  const d = _digitosTelefoneCRM(tel);
  return d.length === 10 || d.length === 11 ? d.slice(0, 2) + d.slice(-8) : '';
}

function _buscarDuplicadoCRM(nome, telefone, ignorarId) {
  const kNome = _chaveNomeCRM(nome);
  const kTel  = _chaveTelefoneCRM(telefone);
  const outros = Storage.getClientes().filter(c => c.id !== ignorarId);
  const porTel = kTel && outros.find(c => _chaveTelefoneCRM(c.telefone) === kTel);
  if (porTel) return { cliente: porTel, motivo: 'telefone' };
  const porNome = kNome && outros.find(c => _chaveNomeCRM(c.nome) === kNome);
  if (porNome) return { cliente: porNome, motivo: 'nome' };
  return null;
}

function _htmlAvisoDuplicadoCRM(dup) {
  const c = dup.cliente;
  return `Já existe um cliente cadastrado com este ${dup.motivo}:
    <strong>${esc(c.nome || '—')}</strong> - Status: ${esc(c.status || '—')} - Responsável: ${esc(c.responsavel || '—')}`;
}

// Mostra o aviso dentro do modal aberto (cadastro/edição), sem perder o que foi digitado
function _mostrarAvisoDuplicadoNoModalCRM(dup) {
  const body = document.getElementById('modal-body');
  if (!body) return;
  body.querySelector('.crm-dup-aviso')?.remove();
  body.insertAdjacentHTML('afterbegin', `
    <div class="crm-dup-aviso">
      <div class="crm-dup-aviso-texto">${_htmlAvisoDuplicadoCRM(dup)}</div>
      <button class="btn-secondary" onclick="verEditarClienteCRM('${dup.cliente.id}')">Abrir cliente existente</button>
    </div>`);
  body.scrollTop = 0;
}

// Mostra o aviso em um modal próprio (edição inline na tabela)
function _mostrarAvisoDuplicadoModalCRM(dup) {
  abrirModal('Cliente duplicado',
    `<div class="crm-dup-aviso"><div class="crm-dup-aviso-texto">${_htmlAvisoDuplicadoCRM(dup)}</div></div>`,
    `<button class="btn-secondary" onclick="fecharModal()">Fechar</button>
     <button class="btn-primary" onclick="verEditarClienteCRM('${dup.cliente.id}')">Abrir cliente existente</button>`);
}

function ativarEdicaoTelefoneCRM(cell, id) {
  if (cell.querySelector('input')) return;
  const c = Storage.getCliente(id);
  if (!c) return;
  cell.innerHTML = `<input class="crm-inline-input" ${_attrsTelefoneCRM()}
    value="${esc(c.telefone || '')}"
    onblur="salvarInlineTelefoneCRM(this,'${id}')"
    onkeydown="if(event.key==='Enter')this.blur();if(event.key==='Escape'){event.preventDefault();this.onblur=null;renderizarCRM()}"
    onclick="event.stopPropagation()"
    style="width:130px">`;
  const inp = cell.querySelector('input');
  inp.focus();
  inp.select();
}

async function salvarInlineTelefoneCRM(input, id) {
  const c = Storage.getCliente(id);
  if (!c) return;
  const telefone = _lerTelefoneCRM(input.value);
  if (telefone === null) {
    mostrarToast(MSG_TELEFONE_INVALIDO_CRM, 'warning');
    renderizarCRM();
    return;
  }
  if (telefone === (c.telefone || '')) { renderizarCRM(); return; }
  const dup = _buscarDuplicadoCRM('', telefone, id);
  if (dup) {
    renderizarCRM();
    _mostrarAvisoDuplicadoModalCRM(dup);
    return;
  }
  try {
    await Storage.saveCliente({ ...c, telefone });
  } catch (e) {
    mostrarToast('Erro ao salvar telefone: ' + e.message, 'error');
    renderizarCRM();
  }
}

function ativarEdicaoProximaTarefaCRM(cell, id) {
  if (cell.querySelector('.crm-inline-tarefa-form')) return;
  const hoje = RCM.hoje();
  cell.innerHTML = `
    <div class="crm-inline-tarefa-form" onclick="event.stopPropagation()">
      <input type="text" id="crm-it-texto-${id}" class="crm-inline-input"
             placeholder="Texto da tarefa" style="width:140px;display:block;margin-bottom:4px">
      <input type="date" id="crm-it-data-${id}" class="crm-inline-input"
             value="${hoje}" style="width:130px;display:block;margin-bottom:4px">
      <div style="display:flex;gap:4px">
        <button class="btn-icon btn-success" onclick="salvarInlineNovaTarefaCRM('${id}')" title="Salvar">&#10003;</button>
        <button class="btn-icon btn-secondary" onclick="renderizarCRM()" title="Cancelar">&#10005;</button>
      </div>
    </div>`;
  document.getElementById(`crm-it-texto-${id}`)?.focus();
}

async function salvarInlineNovaTarefaCRM(id) {
  const c = Storage.getCliente(id);
  if (!c) return;
  const textoEl = document.getElementById(`crm-it-texto-${id}`);
  const dataEl  = document.getElementById(`crm-it-data-${id}`);
  const texto   = textoEl?.value?.trim();
  if (!texto) { textoEl?.focus(); return; }

  const novaTarefa = {
    id:          Storage.generateId(),
    texto,
    dataTarefa:  dataEl?.value || '',
    dataCriacao: new Date().toISOString(),
    concluida:   false,
  };

  const tarefasAtualizadas = [...(c.tarefas || []), novaTarefa];
  const proximaTarefa      = _calcularProximaTarefaCRM(tarefasAtualizadas);

  try {
    await Storage.saveCliente({ ...c, tarefas: tarefasAtualizadas, proximaTarefa });
    mostrarToast('Tarefa adicionada!', 'success');
  } catch (e) {
    mostrarToast('Erro ao salvar tarefa: ' + e.message, 'error');
    renderizarCRM();
  }
}

async function salvarInlineStatusCRM(id, novoStatus) {
  const c = Storage.getCliente(id);
  if (!c) return;
  try {
    await Storage.saveCliente({ ...c, status: novoStatus });
  } catch (e) {
    mostrarToast('Erro ao salvar status: ' + e.message, 'error');
  }
}

async function salvarInlineProximaTarefaCRM(id, novaData) {
  const c = Storage.getCliente(id);
  if (!c) return;
  try {
    await Storage.saveCliente({ ...c, proximaTarefa: novaData });
  } catch (e) {
    mostrarToast('Erro ao salvar data: ' + e.message, 'error');
  }
}

// ── Formulário novo cliente ───────────────────────────────
function abrirFormClienteCRM() {
  const corpo = `
    <div class="form-grid crm-form-grid" style="background:transparent;box-shadow:none;padding:0;margin:0">
      <div class="form-group">
        <label class="edit-label">Nome do Cliente *</label>
        <input type="text" id="crm-f-nome" class="edit-input" placeholder="Nome completo"
               onkeydown="navegarEnter(event,'crm-f-telefone')">
      </div>
      <div class="form-group">
        <label class="edit-label">Telefone</label>
        <input id="crm-f-telefone" class="edit-input" ${_attrsTelefoneCRM()} onblur="mascaraTelefoneCRM(this,'blur')"
               onkeydown="navegarEnter(event,'crm-f-valor')">
      </div>
      <div class="form-group">
        <label class="edit-label">Valor Potencial (R$)</label>
        <input type="text" id="crm-f-valor" class="edit-input" placeholder="Ex: 15.000,00"
               onkeydown="navegarEnter(event,'crm-f-cidade')">
      </div>
      <div class="form-group">
        <label class="edit-label">Cidade</label>
        ${_htmlCampoCidadeCRM('crm-f-cidade', '', 'crm-f-responsavel')}
      </div>
      <div class="form-group">
        <label class="edit-label">Responsável</label>
        <select id="crm-f-responsavel" class="edit-input" onkeydown="navegarEnter(event,'crm-f-status')">
          <option value="">—</option>
          <option value="Augusto">Augusto</option>
          <option value="Riguel">Riguel</option>
          <option value="Rodrigo">Rodrigo</option>
        </select>
      </div>
      <div class="form-group">
        <label class="edit-label">Status</label>
        <select id="crm-f-status" class="edit-input" onkeydown="navegarEnter(event,'crm-f-observacoes')">
          <option value="Quente">Quente</option>
          <option value="Frio" selected>Frio</option>
          <option value="Fechado">Fechado</option>
          <option value="Perdido">Perdido</option>
        </select>
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Observações</label>
        <textarea id="crm-f-observacoes" class="edit-input" rows="3"
          style="resize:vertical;min-height:72px;font-family:inherit"
          placeholder="Informações adicionais sobre o cliente..."></textarea>
      </div>
    </div>`;

  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary"   onclick="salvarNovoClienteCRM()">Salvar Cliente</button>`;

  abrirModal('Novo Cliente CRM', corpo, rodape);
  setTimeout(() => document.getElementById('crm-f-nome')?.focus(), 100);
}

async function salvarNovoClienteCRM() {
  const nome = document.getElementById('crm-f-nome')?.value?.trim();
  if (!nome) {
    mostrarToast('Informe o nome do cliente.', 'warning');
    document.getElementById('crm-f-nome')?.focus();
    return;
  }

  const telInput = document.getElementById('crm-f-telefone');
  const telefone = _lerTelefoneCRM(telInput?.value);
  if (telefone === null) {
    mostrarToast(MSG_TELEFONE_INVALIDO_CRM, 'warning');
    telInput?.focus();
    return;
  }

  const dup = _buscarDuplicadoCRM(nome, telefone, null);
  if (dup) {
    _mostrarAvisoDuplicadoNoModalCRM(dup);
    return;
  }

  const cliente = {
    id:            Storage.generateId(),
    nome,
    telefone,
    cidade:        _cidadeCanonicaCRM(document.getElementById('crm-f-cidade')?.value),
    valor:         parseBR(document.getElementById('crm-f-valor')?.value || ''),
    responsavel:   document.getElementById('crm-f-responsavel')?.value || '',
    dataCadastro:  new Date().toISOString(),
    proximaTarefa: '',
    status:        document.getElementById('crm-f-status')?.value || 'Frio',
    observacoes:   document.getElementById('crm-f-observacoes')?.value?.trim() || '',
    historico:     [],
    tarefas:       [],
  };

  try {
    await Storage.saveCliente(cliente);
    mostrarToast('Cliente cadastrado com sucesso!', 'success');
    fecharModal();
  } catch (e) {
    mostrarToast('Erro ao salvar cliente: ' + e.message, 'error');
  }
}

// ── Ver / Editar cliente (modal) ──────────────────────────
function verEditarClienteCRM(id, semFoco = false) {
  const c = Storage.getCliente(id);
  if (!c) return;

  const hoje = RCM.hoje();
  const opt = (val, label, sel) =>
    `<option value="${val}" ${sel===val?'selected':''}>${label}</option>`;

  // ── Próxima tarefa calculada automaticamente
  const proximaCalculada = _calcularProximaTarefaCRM(c.tarefas);
  const proximaDisplay   = proximaCalculada
    ? `<strong style="color:var(--primary)">${formatarData(proximaCalculada)}</strong>`
    : `<span style="color:var(--text-muted)">Sem tarefas agendadas</span>`;

  // ── Tarefas pendentes
  const tarefas    = (c.tarefas || []).filter(t => !t.concluida);
  const tarefasHTML = tarefas.length === 0
    ? '<p class="sub-vazio">Nenhuma tarefa pendente.</p>'
    : `<div class="sub-lista">${
        tarefas.map(t => `
          <div class="sub-item" id="crm-tarefa-${t.id}">
            <label class="check-label" title="Marcar como concluída">
              <input type="checkbox" onchange="concluirTarefaCRM('${id}','${t.id}')">
              <span class="check-custom check-green"></span>
            </label>
            <div class="sub-texto-wrap">
              <span class="sub-texto">${esc(t.texto)}</span>
              ${t.dataTarefa ? `<span class="crm-tarefa-data">${formatarData(t.dataTarefa)}</span>` : ''}
              <span class="crm-historico-data">Criada: ${_formatarDataHoraCRM(t.dataCriacao)}</span>
            </div>
            <div class="acoes" style="flex-shrink:0">
              <button class="btn-icon btn-warning" onclick="editarTarefaCRM('${id}','${t.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
              <button class="btn-icon btn-info"    onclick="copiarTarefaCRM('${id}','${t.id}')"  title="Copiar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg></button>
              <button class="btn-icon btn-danger"  onclick="excluirTarefaCRM('${id}','${t.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
            </div>
          </div>`).join('')
      }</div>`;

  // ── Histórico de interações
  const historico    = c.historico || [];
  const historicoHTML = historico.length === 0
    ? '<p class="sub-vazio">Nenhuma anotação ainda.</p>'
    : `<div class="crm-historico-lista">${
        [...historico].reverse().map(h => `
          <div class="crm-historico-item">
            <div class="crm-historico-data">${_formatarDataHoraCRM(h.data)}</div>
            <div class="crm-historico-texto">${esc(h.texto)}</div>
          </div>`).join('')
      }</div>`;

  const corpo = `
    <div class="form-grid crm-form-grid" style="background:transparent;box-shadow:none;padding:0;margin:0">
      <div class="form-group">
        <label class="edit-label">Nome do Cliente *</label>
        <input type="text" id="crm-e-nome" class="edit-input" value="${esc(c.nome || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Telefone</label>
        <input id="crm-e-telefone" class="edit-input" ${_attrsTelefoneCRM()} onblur="mascaraTelefoneCRM(this,'blur')" value="${esc(c.telefone || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Valor Potencial (R$)</label>
        <input type="text" id="crm-e-valor" class="edit-input"
               value="${c.valor ? formatarMoedaInput(c.valor) : ''}">
      </div>
      <div class="form-group">
        <label class="edit-label">Cidade</label>
        ${_htmlCampoCidadeCRM('crm-e-cidade', c.cidade, 'crm-e-responsavel')}
      </div>
      <div class="form-group">
        <label class="edit-label">Responsável</label>
        <select id="crm-e-responsavel" class="edit-input">
          <option value="" ${!c.responsavel?'selected':''}>—</option>
          ${opt('Augusto','Augusto',c.responsavel)}
          ${opt('Riguel','Riguel',c.responsavel)}
          ${opt('Rodrigo','Rodrigo',c.responsavel)}
        </select>
      </div>
      <div class="form-group">
        <label class="edit-label">Status</label>
        <select id="crm-e-status" class="edit-input">
          ${opt('Quente','Quente',c.status)}
          ${opt('Frio','Frio',c.status)}
          ${opt('Fechado','Fechado',c.status)}
          ${opt('Perdido','Perdido',c.status)}
        </select>
      </div>
      <div class="form-group" style="grid-column:1">
        <label class="edit-label">Próxima Tarefa <span style="font-weight:400;font-size:10px;color:var(--text-muted)">(automático)</span></label>
        <div class="crm-proxima-display">${proximaDisplay}</div>
      </div>
      <div class="form-group">
        <label class="edit-label">Data de Cadastro</label>
        <div class="crm-proxima-display">${_formatarDataCRM(c.dataCadastro)}</div>
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Observações</label>
        <textarea id="crm-e-observacoes" class="edit-input" rows="3"
          style="resize:vertical;min-height:72px;font-family:inherit">${esc(c.observacoes || '')}</textarea>
      </div>
    </div>

    <div class="subtarefas-secao">
      <div class="subtarefas-header">
        <span class="subtarefas-titulo">Tarefas</span>
        <span class="subtarefas-contador">${tarefas.length > 0 ? tarefas.length + ' pendente' + (tarefas.length > 1 ? 's' : '') : ''}</span>
      </div>
      <div class="crm-tarefa-add-row">
        <input type="text" id="crm-tarefa-novo" class="edit-input" style="flex:1"
               placeholder="Descreva a tarefa..."
               onkeydown="if(event.key==='Enter'){adicionarTarefaCRM('${id}');event.preventDefault()}">
        <input type="date" id="crm-tarefa-novo-data" class="edit-input" style="width:150px;flex:none" value="${hoje}">
        <button class="btn-secondary" onclick="adicionarTarefaCRM('${id}')">&#43; Adicionar</button>
      </div>
      ${tarefasHTML}
    </div>

    <div class="subtarefas-secao">
      <div class="subtarefas-header">
        <span class="subtarefas-titulo">Histórico de Interações</span>
        <span class="subtarefas-contador">${historico.length > 0 ? historico.length + ' anotaç' + (historico.length===1?'ão':'ões') : ''}</span>
      </div>
      <div class="subtarefas-add-row">
        <input type="text" id="crm-historico-novo" class="edit-input"
               placeholder="Adicionar anotação..."
               onkeydown="if(event.key==='Enter'){adicionarHistoricoCRM('${id}');event.preventDefault()}">
        <button class="btn-secondary" onclick="adicionarHistoricoCRM('${id}')">&#43; Adicionar</button>
      </div>
      ${historicoHTML}
    </div>`;

  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Fechar</button>
    <button class="btn-primary"   onclick="salvarEdicaoClienteCRM('${id}')">Salvar Alterações</button>`;

  abrirModal(`Cliente: ${esc(c.nome)}`, corpo, rodape);
  if (!semFoco) setTimeout(() => document.getElementById('crm-e-nome')?.focus(), 100);
}

// ── Tarefas do cliente ───────────────────────────────────

async function adicionarTarefaCRM(clienteId) {
  const input     = document.getElementById('crm-tarefa-novo');
  const inputData = document.getElementById('crm-tarefa-novo-data');
  const texto     = input?.value?.trim();
  if (!texto) { input?.focus(); return; }

  const c = Storage.getCliente(clienteId);
  if (!c) return;

  const novaTarefa = {
    id:          Storage.generateId(),
    texto,
    dataTarefa:  inputData?.value || '',
    dataCriacao: new Date().toISOString(),
    concluida:   false,
  };

  const tarefasAtualizadas = [...(c.tarefas || []), novaTarefa];
  const proximaTarefa      = _calcularProximaTarefaCRM(tarefasAtualizadas);

  try {
    await Storage.saveCliente({ ...c, tarefas: tarefasAtualizadas, proximaTarefa });
    verEditarClienteCRM(clienteId, true);
  } catch (e) {
    mostrarToast('Erro ao salvar tarefa: ' + e.message, 'error');
  }
}

async function concluirTarefaCRM(clienteId, tarefaId) {
  const c = Storage.getCliente(clienteId);
  if (!c) return;

  const tarefa = (c.tarefas || []).find(t => t.id === tarefaId);
  if (!tarefa) return;

  const entradaHistorico = {
    id:    Storage.generateId(),
    texto: `Tarefa concluída: ${tarefa.texto}`,
    data:  new Date().toISOString(),
  };

  const tarefasAtualizadas  = (c.tarefas || []).filter(t => t.id !== tarefaId);
  const historicoAtualizado = [...(c.historico || []), entradaHistorico];
  const proximaTarefa       = _calcularProximaTarefaCRM(tarefasAtualizadas);

  try {
    await Storage.saveCliente({ ...c, tarefas: tarefasAtualizadas, historico: historicoAtualizado, proximaTarefa });
    verEditarClienteCRM(clienteId, true);
  } catch (e) {
    mostrarToast('Erro ao concluir tarefa: ' + e.message, 'error');
  }
}

function editarTarefaCRM(clienteId, tarefaId) {
  const c = Storage.getCliente(clienteId);
  if (!c) return;
  const t = (c.tarefas || []).find(t => t.id === tarefaId);
  if (!t) return;

  const itemEl = document.getElementById(`crm-tarefa-${tarefaId}`);
  if (!itemEl) return;

  itemEl.innerHTML = `
    <div class="crm-tarefa-edit-row">
      <input type="text" id="crm-te-texto-${tarefaId}" class="edit-input"
             value="${esc(t.texto)}" style="flex:1" placeholder="Texto da tarefa">
      <input type="date" id="crm-te-data-${tarefaId}" class="edit-input"
             value="${t.dataTarefa || ''}" style="width:150px;flex:none">
      <button class="btn-icon btn-success" onclick="salvarEdicaoTarefaCRM('${clienteId}','${tarefaId}')" title="Salvar">&#10003;</button>
      <button class="btn-icon btn-secondary" onclick="verEditarClienteCRM('${clienteId}')" title="Cancelar">&#10005;</button>
    </div>`;
  document.getElementById(`crm-te-texto-${tarefaId}`)?.focus();
}

async function salvarEdicaoTarefaCRM(clienteId, tarefaId) {
  const novoTexto = document.getElementById(`crm-te-texto-${tarefaId}`)?.value?.trim();
  if (!novoTexto) { mostrarToast('Informe o texto da tarefa.', 'warning'); return; }
  const novaData  = document.getElementById(`crm-te-data-${tarefaId}`)?.value || '';

  const c = Storage.getCliente(clienteId);
  if (!c) return;

  const tarefasAtualizadas = (c.tarefas || []).map(t =>
    t.id === tarefaId ? { ...t, texto: novoTexto, dataTarefa: novaData } : t
  );
  const proximaTarefa = _calcularProximaTarefaCRM(tarefasAtualizadas);

  try {
    await Storage.saveCliente({ ...c, tarefas: tarefasAtualizadas, proximaTarefa });
    verEditarClienteCRM(clienteId);
  } catch (e) {
    mostrarToast('Erro ao salvar tarefa: ' + e.message, 'error');
  }
}

async function copiarTarefaCRM(clienteId, tarefaId) {
  const c = Storage.getCliente(clienteId);
  if (!c) return;
  const t = (c.tarefas || []).find(t => t.id === tarefaId);
  if (!t) return;

  const copia = { ...t, id: Storage.generateId(), dataCriacao: new Date().toISOString() };
  const tarefasAtualizadas = [...(c.tarefas || []), copia];
  const proximaTarefa      = _calcularProximaTarefaCRM(tarefasAtualizadas);

  try {
    await Storage.saveCliente({ ...c, tarefas: tarefasAtualizadas, proximaTarefa });
    mostrarToast('Tarefa copiada!', 'success');
    verEditarClienteCRM(clienteId);
  } catch (e) {
    mostrarToast('Erro ao copiar tarefa: ' + e.message, 'error');
  }
}

async function excluirTarefaCRM(clienteId, tarefaId) {
  const c = Storage.getCliente(clienteId);
  if (!c) return;

  const tarefasAtualizadas = (c.tarefas || []).filter(t => t.id !== tarefaId);
  const proximaTarefa      = _calcularProximaTarefaCRM(tarefasAtualizadas);

  try {
    await Storage.saveCliente({ ...c, tarefas: tarefasAtualizadas, proximaTarefa });
    verEditarClienteCRM(clienteId);
  } catch (e) {
    mostrarToast('Erro ao excluir tarefa: ' + e.message, 'error');
  }
}

// ── Histórico de interações ──────────────────────────────

async function adicionarHistoricoCRM(clienteId) {
  const input = document.getElementById('crm-historico-novo');
  const texto = input?.value?.trim();
  if (!texto) { input?.focus(); return; }

  const c = Storage.getCliente(clienteId);
  if (!c) return;

  const novaEntrada = {
    id:   Storage.generateId(),
    texto,
    data: new Date().toISOString(),
  };

  try {
    await Storage.saveCliente({ ...c, historico: [...(c.historico || []), novaEntrada] });
    verEditarClienteCRM(clienteId);
  } catch (e) {
    mostrarToast('Erro ao salvar anotação: ' + e.message, 'error');
  }
}

async function salvarEdicaoClienteCRM(id) {
  const c = Storage.getCliente(id);
  if (!c) return;

  const nome = document.getElementById('crm-e-nome')?.value?.trim();
  if (!nome) {
    mostrarToast('Informe o nome do cliente.', 'warning');
    document.getElementById('crm-e-nome')?.focus();
    return;
  }

  const telInput = document.getElementById('crm-e-telefone');
  const telefone = _lerTelefoneCRM(telInput?.value);
  if (telefone === null) {
    mostrarToast(MSG_TELEFONE_INVALIDO_CRM, 'warning');
    telInput?.focus();
    return;
  }

  const dup = _buscarDuplicadoCRM(nome, telefone, id);
  if (dup) {
    _mostrarAvisoDuplicadoNoModalCRM(dup);
    return;
  }

  const tarefasPendentes = (c.tarefas || []).filter(t => !t.concluida);
  if (tarefasPendentes.length === 0) {
    if (!confirmar('Este cliente não possui nenhuma tarefa pendente. Deseja salvar mesmo assim?')) return;
  }

  const atualizado = {
    ...c,
    nome,
    telefone,
    cidade:        _cidadeCanonicaCRM(document.getElementById('crm-e-cidade')?.value),
    valor:         parseBR(document.getElementById('crm-e-valor')?.value || ''),
    responsavel:   document.getElementById('crm-e-responsavel')?.value || '',
    proximaTarefa: _calcularProximaTarefaCRM(c.tarefas),
    status:        document.getElementById('crm-e-status')?.value || 'Frio',
    observacoes:   document.getElementById('crm-e-observacoes')?.value?.trim() || '',
  };

  try {
    await Storage.saveCliente(atualizado);
    mostrarToast('Cliente atualizado com sucesso!', 'success');
    fecharModal();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

async function deletarClienteCRM(id) {
  const c = Storage.getCliente(id);
  if (!c) return;
  if (!confirmar(`Excluir permanentemente o cliente "${c.nome}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteCliente(id);
    mostrarToast('Cliente excluído.', 'warning');
  } catch (e) {
    mostrarToast('Erro ao excluir: ' + e.message, 'error');
  }
}

// ═══════════════════════════════════════════════════════════
// COMISSÕES
// ═══════════════════════════════════════════════════════════

const EQUIPAMENTOS_MONTAGEM = {
  'Elevador 4ton': 70,
  'Elevador 2,5ton': 50,
  'Alinhamento digital': 60,
  'Alinhamento computadorizado': 80,
  'Alinhamento 3d': 100,
  'Rampa': 100,
  'Balanceadora': 30,
  'Desmontadora': 50,
  'RTO': 70,
  'Rede de Ar': null, // valor livre: preenchido manualmente no lançamento
};

const TECNICOS_LISTA = ['Leonardo', 'Luiz', 'Cássio', 'Osmildo', 'Marco'];

function popularSelectComissoes() {
  const select = document.getElementById('com-mes-select');
  if (!select) return;
  const now = new Date();
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const set = new Set([current]);
  Storage.getVendas().forEach(v => { if (v.mesAno) set.add(v.mesAno); });
  Storage.getAssistencias().forEach(a => { if (a.mesAno) set.add(a.mesAno); });
  Storage.getMontagens().forEach(m => { if (m.mesAno) set.add(m.mesAno); });
  const sorted = [...set].sort((a, b) => b.localeCompare(a));
  const prev = select.value || current;
  select.innerHTML = sorted.map(m => {
    const [y, mo] = m.split('-');
    const d = new Date(parseInt(y), parseInt(mo) - 1, 1);
    const label = d.toLocaleString('pt-BR', { month: 'long', year: 'numeric' });
    const cap = label.charAt(0).toUpperCase() + label.slice(1);
    return `<option value="${m}">${cap}</option>`;
  }).join('');
  if (sorted.includes(prev)) select.value = prev;
}

function renderizarComissoes() {
  popularSelectComissoes();
  const mesAno = document.getElementById('com-mes-select')?.value;

  if (mesAno) {
    const [y, m] = mesAno.split('-');
    const d = new Date(parseInt(y), parseInt(m) - 1, 1);
    const label = d.toLocaleString('pt-BR', { month: 'long', year: 'numeric' });
    setText('com-resumo-mes-label', label.charAt(0).toUpperCase() + label.slice(1));
  }

  _renderizarResumoComissoes(mesAno);
  _renderizarTabelaVendas(mesAno);
  _renderizarTabelaAssistencias(mesAno);
  _renderizarTabelaMontagens(mesAno);
}

function _calcComissoes(mesAno) {
  const vendas   = Storage.getVendas().filter(v => v.mesAno === mesAno);
  const assists  = Storage.getAssistencias().filter(a => a.mesAno === mesAno);
  const monts    = Storage.getMontagens().filter(m => m.mesAno === mesAno);

  const totalVendas    = vendas.reduce((s, v) => s + (Number(v.valorVendas) || 0), 0);
  const totalLiqAssist = assists.reduce((s, a) => s + (Number(a.valorBruto) || 0) * 0.8, 0);

  const comAugVendas = totalVendas * 0.02;
  const comRodVendas = totalVendas * 0.01;
  const comAugAssist = totalLiqAssist * 0.05;
  const comRodAssist = totalLiqAssist * 0.10;

  // Técnicos ativos + quaisquer técnicos históricos com lançamentos no mês
  // (ex.: técnicos removidos da lista continuam aparecendo em meses passados)
  const tecnicos = new Set(TECNICOS_LISTA);
  assists.forEach(a => (a.tecnicos || []).forEach(t => tecnicos.add(t)));
  monts.forEach(m => (m.tecnicos || []).forEach(t => tecnicos.add(t)));

  // Acumula o valor líquido de cada técnico por assistência
  const tecLiq = {};
  tecnicos.forEach(t => tecLiq[t] = 0);
  assists.forEach(a => {
    const tecs = a.tecnicos || [];
    const liq  = (Number(a.valorBruto) || 0) * 0.8;
    const parte = tecs.length > 0 ? liq / tecs.length : liq;
    tecs.forEach(t => { if (tecLiq[t] !== undefined) tecLiq[t] += parte; });
  });
  const comTecAssist = {};
  tecnicos.forEach(t => {
    const liq = tecLiq[t];
    comTecAssist[t] = liq >= 5000 ? liq * 0.15 : liq >= 2500 ? liq * 0.125 : liq > 0 ? liq * 0.10 : 0;
  });

  // Montagens: valor fixo dividido por técnicos da OS
  const comTecMont = {};
  tecnicos.forEach(t => comTecMont[t] = 0);
  monts.forEach(m => {
    const val  = m.valorFixo || EQUIPAMENTOS_MONTAGEM[m.tipoEquipamento] || 0;
    const tecs = m.tecnicos || [];
    if (tecs.length > 0) {
      const pp = val / tecs.length;
      tecs.forEach(t => { if (comTecMont[t] !== undefined) comTecMont[t] += pp; });
    }
  });

  return {
    comAugVendas, comRodVendas,
    comAugAssist, comRodAssist,
    augTotal: comAugVendas + comAugAssist,
    rodTotal: comRodVendas + comRodAssist,
    tecnicos: [...tecnicos],
    tecLiq, comTecAssist, comTecMont,
  };
}

function _renderizarResumoComissoes(mesAno) {
  const gb = document.getElementById('com-gerentes-tbody');
  const tb = document.getElementById('com-tecnicos-tbody');
  if (!gb || !tb) return;

  if (!mesAno) {
    const empty = '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:16px">Selecione um mês.</td></tr>';
    gb.innerHTML = empty;
    tb.innerHTML = empty;
    return;
  }

  const d = _calcComissoes(mesAno);

  gb.innerHTML = `
    <tr>
      <td><strong>Augusto</strong></td>
      <td>${formatarMoeda(d.comAugVendas)}</td>
      <td>${formatarMoeda(d.comAugAssist)}</td>
      <td class="com-total">${formatarMoeda(d.augTotal)}</td>
    </tr>
    <tr>
      <td><strong>Rodrigo</strong></td>
      <td>${formatarMoeda(d.comRodVendas)}</td>
      <td>${formatarMoeda(d.comRodAssist)}</td>
      <td class="com-total">${formatarMoeda(d.rodTotal)}</td>
    </tr>`;

  tb.innerHTML = d.tecnicos.map(t => {
    const mont   = d.comTecMont[t]   || 0;
    const assist = d.comTecAssist[t] || 0;
    const total  = mont + assist;
    const abaixo = _hintTecnico(d.tecLiq[t]);
    return `
      <tr>
        <td><strong>${esc(t)}</strong></td>
        <td>${formatarMoeda(mont)}</td>
        <td>${formatarMoeda(assist)}${abaixo}</td>
        <td class="com-total">${formatarMoeda(total)}</td>
      </tr>`;
  }).join('');
}

function _hintTecnico(liq) {
  if (liq <= 0) return '';
  if (liq >= 5000) return `<small class="com-hint">${formatarMoeda(liq)} líquido — faixa 15% (≥ R$&nbsp;5.000)</small>`;
  if (liq >= 2500) return `<small class="com-hint">${formatarMoeda(liq)} líquido — faixa 12,5% (R$&nbsp;2.500–R$&nbsp;4.999,99)</small>`;
  return `<small class="com-hint">${formatarMoeda(liq)} líquido — faixa 10% (até R$&nbsp;2.499,99)</small>`;
}

function navegarEnter(e, nextId, saveFunc) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (nextId) {
    const next = document.getElementById(nextId);
    if (next) { next.focus(); return; }
  }
  if (saveFunc) saveFunc();
}

function _mesAnoLabel(mesAno) {
  if (!mesAno) return '—';
  const [y, m] = mesAno.split('-');
  if (!y || !m) return mesAno;
  const d = new Date(parseInt(y), parseInt(m) - 1, 1);
  const l = d.toLocaleString('pt-BR', { month: 'short', year: 'numeric' });
  return l.charAt(0).toUpperCase() + l.slice(1).replace('.', '');
}

function _renderizarTabelaVendas(mesAno) {
  const todas  = Storage.getVendas();
  const vendas = [...(mesAno ? todas.filter(v => v.mesAno === mesAno) : todas)]
    .sort((a, b) => (b.mesAno || '').localeCompare(a.mesAno || ''));
  const tbody  = document.getElementById('vendas-tbody');
  const empty  = document.getElementById('vendas-empty');
  if (!tbody || !empty) return;
  if (vendas.length === 0) { tbody.innerHTML = ''; empty.style.display = 'block'; return; }
  empty.style.display = 'none';
  tbody.innerHTML = vendas.map(v => {
    const isAuto = !!v.pedidoId;
    const acoes = isAuto
      ? `<span class="badge-auto" title="Lançado automaticamente via Pedido #${esc(v.numeroPedido || '')}">Auto</span>`
      : `<button class="btn-icon btn-edit" onclick="abrirEditarVenda('${v.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
         <button class="btn-icon btn-danger" onclick="deletarVendaComissao('${v.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>`;
    return `
    <tr>
      <td data-label="Mês">${esc(_mesAnoLabel(v.mesAno))}</td>
      <td data-label="Nº Pedido">${esc(v.numeroPedido || '—')}</td>
      <td data-label="Cliente">${esc(v.cliente || '—')}</td>
      <td data-label="Data">${v.data ? formatarData(v.data) : '—'}</td>
      <td data-label="Valor Vendas">${formatarMoeda(Number(v.valorVendas) || 0)}</td>
      <td data-label="Com. Augusto">${formatarMoeda((Number(v.valorVendas) || 0) * 0.02)}</td>
      <td data-label="Com. Rodrigo">${formatarMoeda((Number(v.valorVendas) || 0) * 0.01)}</td>
      <td class="acoes">${acoes}</td>
    </tr>`;
  }).join('');
}

function _renderizarTabelaAssistencias(mesAno) {
  const todas = Storage.getAssistencias();
  const lista = [...(mesAno ? todas.filter(a => a.mesAno === mesAno) : todas)]
    .sort((a, b) => (b.mesAno || '').localeCompare(a.mesAno || ''));
  const tbody = document.getElementById('assistencias-tbody');
  const empty = document.getElementById('assistencias-empty');
  if (!tbody || !empty) return;
  if (lista.length === 0) { tbody.innerHTML = ''; empty.style.display = 'block'; return; }
  empty.style.display = 'none';
  tbody.innerHTML = lista.map(a => {
    const liq = (Number(a.valorBruto) || 0) * 0.8;
    const isAuto = !!a.osId;
    const acoes = isAuto
      ? `<span class="badge-auto" title="Lançado automaticamente via OS #${esc(a.numeroOS || '')}">Auto</span>`
      : `<button class="btn-icon btn-edit" onclick="abrirEditarAssistencia('${a.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
         <button class="btn-icon btn-danger" onclick="deletarAssistenciaComissao('${a.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>`;
    return `
      <tr>
        <td data-label="Mês">${esc(_mesAnoLabel(a.mesAno))}</td>
        <td data-label="Nº OS">${esc(a.numeroOS || '—')}</td>
        <td data-label="Cliente">${esc(a.cliente || '—')}</td>
        <td data-label="Data">${a.data ? formatarData(a.data) : '—'}</td>
        <td data-label="Descrição">${esc(a.descricao || '')}</td>
        <td data-label="Valor Bruto">${formatarMoeda(Number(a.valorBruto) || 0)}</td>
        <td data-label="Líquido (80%)">${formatarMoeda(liq)}</td>
        <td data-label="Técnicos">${esc((a.tecnicos || []).join(', ') || '—')}</td>
        <td class="acoes">${acoes}</td>
      </tr>`;
  }).join('');
}

function _renderizarTabelaMontagens(mesAno) {
  const todas = Storage.getMontagens();
  const lista = [...(mesAno ? todas.filter(m => m.mesAno === mesAno) : todas)]
    .sort((a, b) => (b.mesAno || '').localeCompare(a.mesAno || ''));
  const tbody = document.getElementById('montagens-tbody');
  const empty = document.getElementById('montagens-empty');
  if (!tbody || !empty) return;
  if (lista.length === 0) { tbody.innerHTML = ''; empty.style.display = 'block'; return; }
  empty.style.display = 'none';
  tbody.innerHTML = lista.map(m => {
    const val  = m.valorFixo || EQUIPAMENTOS_MONTAGEM[m.tipoEquipamento] || 0;
    const tecs = m.tecnicos || [];
    const pp   = tecs.length > 0 ? val / tecs.length : 0;
    return `
      <tr>
        <td data-label="Mês">${esc(_mesAnoLabel(m.mesAno))}</td>
        <td data-label="Cliente">${esc(m.cliente || '—')}</td>
        <td data-label="Data">${m.data ? formatarData(m.data) : '—'}</td>
        <td data-label="Equipamento">${esc(m.tipoEquipamento || '')}</td>
        <td data-label="Valor Fixo">${formatarMoeda(val)}</td>
        <td data-label="Técnicos">${esc(tecs.join(', ') || '—')}</td>
        <td data-label="Por Técnico">${formatarMoeda(pp)}</td>
        <td class="acoes">
          <button class="btn-icon btn-edit" onclick="abrirEditarMontagem('${m.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
          <button class="btn-icon btn-danger" onclick="deletarMontagemComissao('${m.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
        </td>
      </tr>`;
  }).join('');
}

// ── Salvar ────────────────────────────────────────────────

async function salvarVendaComissao() {
  const data     = getVal('venda-data');
  const valorStr = getVal('venda-valor');
  if (!data)     { mostrarToast('Informe a data.', 'warning'); return; }
  if (!valorStr) { mostrarToast('Informe o valor total de vendas.', 'warning'); return; }
  const valorVendas = parseBR(valorStr);
  if (valorVendas === 0) { mostrarToast('Valor de vendas inválido.', 'warning'); return; }
  const mesAno       = data.substring(0, 7);
  const numeroPedido = getVal('venda-num-pedido').trim();
  const cliente      = getVal('venda-cliente').trim();
  try {
    await Storage.saveVenda({ id: Storage.generateId(), mesAno, numeroPedido, cliente, data, valorVendas, dataCriacao: new Date().toISOString() });
    mostrarToast('Lançamento de vendas salvo!', 'success');
    ['venda-num-pedido', 'venda-cliente', 'venda-data', 'venda-valor'].forEach(id => setVal(id, ''));
    document.getElementById('venda-preview').style.display = 'none';
    renderizarComissoes();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function salvarAssistenciaComissao() {
  const data      = getVal('assist-data');
  const descricao = getVal('assist-descricao').trim();
  const valorStr  = getVal('assist-valor-bruto');
  if (!data || !descricao || !valorStr) { mostrarToast('Preencha todos os campos obrigatórios.', 'warning'); return; }
  const valorBruto = parseBR(valorStr);
  if (valorBruto <= 0) { mostrarToast('Valor bruto inválido.', 'warning'); return; }
  const mesAno   = data.substring(0, 7);
  const numeroOS = getVal('assist-num-os').trim();
  const cliente  = getVal('assist-cliente').trim();
  const tecnicos = Array.from(document.querySelectorAll('input[name="assist-tec"]:checked')).map(cb => cb.value);
  try {
    await Storage.saveAssistencia({ id: Storage.generateId(), mesAno, numeroOS, cliente, data, descricao, valorBruto, tecnicos, dataCriacao: new Date().toISOString() });
    mostrarToast('OS de assistência salva!', 'success');
    ['assist-num-os', 'assist-cliente', 'assist-data', 'assist-descricao', 'assist-valor-bruto'].forEach(id => setVal(id, ''));
    document.querySelectorAll('input[name="assist-tec"]').forEach(cb => cb.checked = false);
    document.getElementById('assist-preview').style.display = 'none';
    renderizarComissoes();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

function adicionarLinhaEquipamento() {
  const tbody = document.getElementById('mont-equip-tbody');
  if (!tbody) return;
  const opts = Object.keys(EQUIPAMENTOS_MONTAGEM).map(k =>
    `<option value="${esc(k)}">${esc(k)}</option>`
  ).join('');
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td><select class="mont-equip-sel" onchange="atualizarLinhaMontagem(this.closest('tr'))">
      <option value="">Selecione...</option>${opts}
    </select></td>
    <td><input type="number" class="mont-equip-qty" min="1" value="1" oninput="atualizarLinhaMontagem(this.closest('tr'))"></td>
    <td><input type="text" class="mont-equip-unit-input" value="R$ 0,00" readonly oninput="atualizarLinhaMontagem(this.closest('tr'))"></td>
    <td class="mont-equip-total">R$ 0,00</td>
    <td><button type="button" class="btn-icon btn-danger" onclick="removerLinhaEquipamento(this)" title="Remover"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button></td>`;
  tbody.appendChild(tr);
  atualizarTotaisMontagem();
}

function removerLinhaEquipamento(btn) {
  btn.closest('tr').remove();
  atualizarTotaisMontagem();
}

function atualizarLinhaMontagem(tr) {
  const sel       = tr.querySelector('.mont-equip-sel');
  const qty       = parseInt(tr.querySelector('.mont-equip-qty').value) || 0;
  const unitInput = tr.querySelector('.mont-equip-unit-input');
  const fixo      = sel.value ? EQUIPAMENTOS_MONTAGEM[sel.value] : undefined;
  const valorLivre = sel.value && fixo === null;
  let unit;
  if (valorLivre) {
    if (unitInput.readOnly) unitInput.value = '';
    unitInput.readOnly = false;
    unit = parseBR(unitInput.value);
  } else {
    unitInput.readOnly = true;
    unit = fixo || 0;
    unitInput.value = formatarMoeda(unit);
  }
  tr.querySelector('.mont-equip-total').textContent = formatarMoeda(unit * qty);
  atualizarTotaisMontagem();
}

function atualizarTotaisMontagem() {
  let totalGeral = 0;
  document.querySelectorAll('#mont-equip-tbody tr').forEach(tr => {
    const sel  = tr.querySelector('.mont-equip-sel');
    const qty  = parseInt(tr.querySelector('.mont-equip-qty')?.value) || 0;
    const fixo = sel?.value ? EQUIPAMENTOS_MONTAGEM[sel.value] : undefined;
    const unit = fixo === null ? parseBR(tr.querySelector('.mont-equip-unit-input')?.value) : (fixo || 0);
    totalGeral += unit * qty;
  });
  const tecs = document.querySelectorAll('input[name="mont-tec"]:checked').length;
  const pp   = tecs > 0 ? totalGeral / tecs : totalGeral;
  const elT  = document.getElementById('mont-total-geral');
  const elP  = document.getElementById('mont-valor-por-tec');
  if (elT) elT.textContent = formatarMoeda(totalGeral);
  if (elP) elP.textContent = tecs > 0
    ? `${formatarMoeda(pp)} (${tecs} técnico${tecs > 1 ? 's' : ''})`
    : formatarMoeda(pp);
}

async function salvarMontagemComissao() {
  const data = getVal('mont-data');
  if (!data) { mostrarToast('Informe a data.', 'warning'); return; }
  const mesAno   = data.substring(0, 7);
  const tecnicos = Array.from(document.querySelectorAll('input[name="mont-tec"]:checked')).map(cb => cb.value);
  if (tecnicos.length === 0) { mostrarToast('Selecione ao menos um técnico.', 'warning'); return; }
  const rows = document.querySelectorAll('#mont-equip-tbody tr');
  const items = [];
  for (const tr of rows) {
    const tipo = tr.querySelector('.mont-equip-sel')?.value;
    const qty  = parseInt(tr.querySelector('.mont-equip-qty')?.value) || 0;
    if (!tipo || qty <= 0) continue;
    const fixo = EQUIPAMENTOS_MONTAGEM[tipo];
    const valorFixo = fixo === null ? parseBR(tr.querySelector('.mont-equip-unit-input')?.value) : (fixo || 0);
    if (fixo === null && valorFixo <= 0) { mostrarToast(`Informe o valor unitário de "${tipo}".`, 'warning'); return; }
    items.push({ tipo, qty, valorFixo });
  }
  if (items.length === 0) { mostrarToast('Adicione ao menos um equipamento.', 'warning'); return; }
  const cliente = getVal('mont-cliente').trim();
  try {
    let totalSalvos = 0;
    for (const { tipo, qty, valorFixo } of items) {
      for (let i = 0; i < qty; i++) {
        await Storage.saveMontagem({ id: Storage.generateId(), mesAno, cliente, data, tipoEquipamento: tipo, valorFixo, tecnicos, dataCriacao: new Date().toISOString() });
        totalSalvos++;
      }
    }
    mostrarToast(`${totalSalvos} montagem(ns) salva(s)!`, 'success');
    ['mont-cliente', 'mont-data'].forEach(id => setVal(id, ''));
    document.querySelectorAll('input[name="mont-tec"]').forEach(cb => cb.checked = false);
    document.getElementById('mont-equip-tbody').innerHTML = '';
    atualizarTotaisMontagem();
    renderizarComissoes();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

// ── Excluir ───────────────────────────────────────────────

async function deletarVendaComissao(id) {
  const venda = Storage.getVendas().find(v => v.id === id);
  if (venda && venda.pedidoId) {
    mostrarToast('Lançamento automático — para removê-lo, exclua o pedido correspondente.', 'warning');
    return;
  }
  if (!confirmar('Excluir este lançamento de vendas? Esta ação não pode ser desfeita.')) return;
  try {
    await Storage.deleteVenda(id);
    mostrarToast('Lançamento excluído.', 'warning');
    renderizarComissoes();
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

async function deletarAssistenciaComissao(id) {
  const assist = Storage.getAssistencias().find(a => a.id === id);
  if (assist && assist.osId) {
    mostrarToast('Lançamento automático — para removê-lo, exclua a OS correspondente na aba Assistência Técnica.', 'warning');
    return;
  }
  if (!confirmar('Excluir esta OS de assistência? Esta ação não pode ser desfeita.')) return;
  try {
    await Storage.deleteAssistencia(id);
    mostrarToast('OS excluída.', 'warning');
    renderizarComissoes();
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

async function deletarMontagemComissao(id) {
  if (!confirmar('Excluir esta montagem? Esta ação não pode ser desfeita.')) return;
  try {
    await Storage.deleteMontagem(id);
    mostrarToast('Montagem excluída.', 'warning');
    renderizarComissoes();
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

// ── Edição de Vendas ──────────────────────────────────────

function abrirEditarVenda(id) {
  const v = Storage.getVendas().find(x => x.id === id);
  if (!v) return;
  document.getElementById('edit-venda-id').value = id;
  setVal('edit-venda-data', v.data || '');
  setVal('edit-venda-num-pedido', v.numeroPedido || '');
  setVal('edit-venda-cliente', v.cliente || '');
  setVal('edit-venda-valor', v.valorVendas != null ? formatarMoedaInput(v.valorVendas) : '');
  document.getElementById('modal-edit-venda').style.display = 'flex';
}

function fecharEditarVenda() {
  document.getElementById('modal-edit-venda').style.display = 'none';
}

async function salvarEdicaoVenda() {
  const id       = document.getElementById('edit-venda-id').value;
  const data     = getVal('edit-venda-data');
  const valorStr = getVal('edit-venda-valor');
  if (!data || !valorStr) { mostrarToast('Preencha todos os campos obrigatórios.', 'warning'); return; }
  const valorVendas = parseBR(valorStr);
  if (valorVendas === 0) { mostrarToast('Valor de vendas inválido.', 'warning'); return; }
  const mesAno       = data.substring(0, 7);
  const numeroPedido = getVal('edit-venda-num-pedido').trim();
  const cliente      = getVal('edit-venda-cliente').trim();
  try {
    await Storage.updateVenda(id, { mesAno, numeroPedido, cliente, data, valorVendas });
    mostrarToast('Lançamento atualizado!', 'success');
    fecharEditarVenda();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

// ── Preview em tempo real ─────────────────────────────────

function atualizarPreviewVenda() {
  const preview = document.getElementById('venda-preview');
  if (!preview) return;
  const val = parseBR(getVal('venda-valor'));
  if (val === 0) { preview.style.display = 'none'; return; }
  preview.style.display = 'flex';
  setText('prev-venda-augusto', formatarMoeda(val * 0.02));
  setText('prev-venda-rodrigo', formatarMoeda(val * 0.01));
}

function atualizarPreviewAssistencia() {
  const preview = document.getElementById('assist-preview');
  if (!preview) return;
  const val = parseBR(getVal('assist-valor-bruto'));
  if (val <= 0) { preview.style.display = 'none'; return; }
  preview.style.display = 'flex';
  setText('prev-assist-liquido', formatarMoeda(val * 0.8));
}

function atualizarPreviewMontagem() {
  atualizarTotaisMontagem();
}

// ── Edição de Montagens ───────────────────────────────────

function abrirEditarMontagem(id) {
  const m = Storage.getMontagens().find(x => x.id === id);
  if (!m) return;
  document.getElementById('edit-mont-id').value = id;
  setVal('edit-mont-data', m.data || '');
  setVal('edit-mont-cliente', m.cliente || '');
  setVal('edit-mont-equip', m.tipoEquipamento || '');
  const tecs = m.tecnicos || [];
  document.querySelectorAll('input[name="edit-mont-tec"]').forEach(cb => { cb.checked = tecs.includes(cb.value); });
  atualizarValorEdicaoMontagem(m.valorFixo);
  document.getElementById('modal-edit-montagem').style.display = 'flex';
}

function atualizarValorEdicaoMontagem(valorAtual) {
  const tipo    = getVal('edit-mont-equip');
  const grupo   = document.getElementById('edit-mont-valor-group');
  const livre   = tipo && EQUIPAMENTOS_MONTAGEM[tipo] === null;
  grupo.style.display = livre ? '' : 'none';
  setVal('edit-mont-valor', livre && valorAtual != null ? formatarMoedaInput(valorAtual) : '');
}

function fecharEditarMontagem() {
  document.getElementById('modal-edit-montagem').style.display = 'none';
}

async function salvarEdicaoMontagem() {
  const id   = document.getElementById('edit-mont-id').value;
  const data = getVal('edit-mont-data');
  const tipo = getVal('edit-mont-equip');
  if (!data || !tipo) { mostrarToast('Preencha todos os campos obrigatórios.', 'warning'); return; }
  const tecnicos = Array.from(document.querySelectorAll('input[name="edit-mont-tec"]:checked')).map(cb => cb.value);
  if (tecnicos.length === 0) { mostrarToast('Selecione ao menos um técnico.', 'warning'); return; }
  const mesAno = data.substring(0, 7);
  const cliente = getVal('edit-mont-cliente').trim();
  const fixo = EQUIPAMENTOS_MONTAGEM[tipo];
  const valorFixo = fixo === null ? parseBR(getVal('edit-mont-valor')) : (fixo || 0);
  if (fixo === null && valorFixo <= 0) { mostrarToast('Informe o valor unitário.', 'warning'); return; }
  try {
    await Storage.updateMontagem(id, { mesAno, cliente, data, tipoEquipamento: tipo, valorFixo, tecnicos });
    mostrarToast('Montagem atualizada!', 'success');
    fecharEditarMontagem();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

// ── Edição de Assistências ────────────────────────────────

function abrirEditarAssistencia(id) {
  const a = Storage.getAssistencias().find(x => x.id === id);
  if (!a) return;
  document.getElementById('edit-assist-id').value = id;
  setVal('edit-assist-data', a.data || '');
  setVal('edit-assist-num-os', a.numeroOS || '');
  setVal('edit-assist-cliente', a.cliente || '');
  setVal('edit-assist-descricao', a.descricao || '');
  setVal('edit-assist-valor-bruto', a.valorBruto != null ? formatarMoedaInput(a.valorBruto) : '');
  const tecs = a.tecnicos || [];
  document.querySelectorAll('input[name="edit-assist-tec"]').forEach(cb => { cb.checked = tecs.includes(cb.value); });
  document.getElementById('modal-edit-assistencia').style.display = 'flex';
}

function fecharEditarAssistencia() {
  document.getElementById('modal-edit-assistencia').style.display = 'none';
}

async function salvarEdicaoAssistencia() {
  const id        = document.getElementById('edit-assist-id').value;
  const data      = getVal('edit-assist-data');
  const descricao = getVal('edit-assist-descricao').trim();
  const valorStr  = getVal('edit-assist-valor-bruto');
  if (!data || !descricao || !valorStr) { mostrarToast('Preencha todos os campos obrigatórios.', 'warning'); return; }
  const valorBruto = parseBR(valorStr);
  if (valorBruto <= 0) { mostrarToast('Valor bruto inválido.', 'warning'); return; }
  const mesAno   = data.substring(0, 7);
  const numeroOS = getVal('edit-assist-num-os').trim();
  const cliente  = getVal('edit-assist-cliente').trim();
  const tecnicos = Array.from(document.querySelectorAll('input[name="edit-assist-tec"]:checked')).map(cb => cb.value);
  try {
    await Storage.updateAssistencia(id, { mesAno, numeroOS, cliente, data, descricao, valorBruto, tecnicos });
    mostrarToast('Assistência atualizada!', 'success');
    fecharEditarAssistencia();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

// ═══════════════════════════════════════════════════════════
// GRÁFICOS COMPARATIVOS
// ═══════════════════════════════════════════════════════════

let _chartInstance = null;

function _destroyChart() {
  if (_chartInstance) { _chartInstance.destroy(); _chartInstance = null; }
}

function _ultimos6Meses() {
  const now = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}

function _mesLabel(mesAno) {
  const [y, m] = mesAno.split('-');
  const ab = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  return `${ab[parseInt(m, 10) - 1]}/${String(y).slice(2)}`;
}

function _fmtK(val) {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return 'R$ ' + (val / 1_000_000).toFixed(1) + 'M';
  if (abs >= 1_000)     return 'R$ ' + (val / 1_000).toFixed(0) + 'k';
  return 'R$ ' + val.toFixed(0);
}

const _CHART_COLORS = {
  azul:    { border: '#1a3a5c', bg: 'rgba(26,58,92,0.82)' },
  verde:   { border: '#27ae60', bg: 'rgba(46,204,113,0.78)' },
  vermelho:{ border: '#e74c3c', bg: 'rgba(231,76,60,0.78)' },
  laranja: { border: '#f39c12', bg: 'rgba(243,156,18,0.78)' },
};

function _chartBaseOptions(extraOptions) {
  return Object.assign({
    responsive: true,
    maintainAspectRatio: true,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { position: 'top', labels: { font: { size: 12 } } },
      tooltip: {
        callbacks: {
          label: ctx => `${ctx.dataset.label}: ${formatarMoeda(ctx.raw)}`
        }
      }
    },
    scales: {
      y: {
        beginAtZero: true,
        ticks: { callback: _fmtK, font: { size: 11 } },
        grid: { color: 'rgba(0,0,0,.06)' }
      },
      x: { ticks: { font: { size: 12 } } }
    }
  }, extraOptions || {});
}

function _chartContainer(id, titulo, dica) {
  return `<div class="rel-container">
    <h2 class="rel-title">${titulo}</h2>
    ${dica ? `<p class="rel-chart-hint">${dica}</p>` : ''}
    <div class="rel-chart-wrapper"><canvas id="${id}"></canvas></div>
  </div>`;
}

// ── Gráfico de Vendas ────────────────────────────────────

function _renderGraficoVendas() {
  _destroyChart();
  const output = document.getElementById('rel-output');
  if (!output) return;
  const META = 500000;
  const meses = _ultimos6Meses();
  const totais = meses.map(m =>
    Storage.getPedidos()
      .filter(p => p.data && p.data.startsWith(m))
      .reduce((s, p) => s + (Number(p.valorTotal) || 0), 0)
  );
  output.innerHTML = _chartContainer(
    'grafico-vendas',
    'Evolução de Vendas — Últimos 6 Meses',
    'Selecione um mês e clique em "Gerar Relatório" para ver o detalhamento.'
  );
  _chartInstance = new Chart(document.getElementById('grafico-vendas'), {
    type: 'bar',
    data: {
      labels: meses.map(_mesLabel),
      datasets: [
        {
          label: 'Valor Total',
          data: totais,
          backgroundColor: _CHART_COLORS.azul.bg,
          borderColor: _CHART_COLORS.azul.border,
          borderWidth: 1,
          borderRadius: 4,
          order: 2,
        },
        {
          label: 'Meta (R$ 500.000)',
          data: meses.map(() => META),
          type: 'line',
          borderColor: _CHART_COLORS.vermelho.border,
          borderWidth: 2,
          borderDash: [7, 4],
          pointRadius: 0,
          fill: false,
          order: 1,
          tension: 0,
        }
      ]
    },
    options: _chartBaseOptions()
  });
}

// ── Gráfico de Assistências ──────────────────────────────

function _renderGraficoAssistencias() {
  _destroyChart();
  const output = document.getElementById('rel-output');
  if (!output) return;
  const meses = _ultimos6Meses();
  const brutos = meses.map(m =>
    Storage.getAssistencias()
      .filter(a => a.mesAno === m)
      .reduce((s, a) => s + (Number(a.valorBruto) || 0), 0)
  );
  const liquidos = brutos.map(b => b * 0.8);
  output.innerHTML = _chartContainer(
    'grafico-assistencias',
    'Evolução de Assistências — Últimos 6 Meses',
    'Selecione um mês e clique em "Gerar Relatório" para ver o detalhamento.'
  );
  _chartInstance = new Chart(document.getElementById('grafico-assistencias'), {
    type: 'bar',
    data: {
      labels: meses.map(_mesLabel),
      datasets: [
        {
          label: 'Valor Bruto',
          data: brutos,
          backgroundColor: _CHART_COLORS.azul.bg,
          borderColor: _CHART_COLORS.azul.border,
          borderWidth: 1,
          borderRadius: 4,
        },
        {
          label: 'Valor Líquido (80%)',
          data: liquidos,
          backgroundColor: _CHART_COLORS.verde.bg,
          borderColor: _CHART_COLORS.verde.border,
          borderWidth: 1,
          borderRadius: 4,
        }
      ]
    },
    options: _chartBaseOptions()
  });
}

// ── Gráfico de Balanço Patrimonial ───────────────────────

async function _renderGraficoBalanco() {
  _destroyChart();
  const output = document.getElementById('rel-output');
  if (!output) return;
  output.innerHTML = `<div class="rel-container"><p class="rel-chart-hint" style="margin-top:24px;text-align:center">Carregando balanços...</p></div>`;
  let balancos;
  try {
    balancos = await Storage.getUltimosBalancos(6);
  } catch (e) {
    output.innerHTML = `<div class="rel-container"><p style="color:var(--danger);margin-top:16px">Erro ao carregar balanços: ${esc(e.message)}</p></div>`;
    return;
  }
  if (!balancos.length) {
    output.innerHTML = `<div class="rel-container"><p class="rel-chart-hint" style="text-align:center;margin-top:24px">Nenhum balanço registrado ainda. Use "+ Novo Balanço" para criar o primeiro.</p></div>`;
    return;
  }
  const mesAnosData = balancos.map(b => b.mesAno);
  const calcAtivos = b => {
    const cb = b.contasBancarias   || {};
    const sf = b.saldoFornecedores || {};
    const cr = b.contasReceber     || {};
    return (cb.sicoob || 0) + (cb.bradescoServicos || 0) + (cb.bradescoDistribuidora || 0)
      + FORNECEDORES_LISTA.reduce((s, f) => s + (sf[f.toLowerCase()] || 0), 0)
      + (b.estoqueUsados || []).reduce((s, i) => s + (Number(i.valor) || 0), 0)
      + (b.estoqueNovos  || []).reduce((s, i) => s + (Number(i.valor) || 0), 0)
      + (b.patrimonio    || []).reduce((s, i) => s + (Number(i.valor) || 0), 0)
      + (cr.mes1 || 0) + (cr.mes2 || 0) + (cr.mes3 || 0);
  };
  const calcPassivos = b => {
    const cp = b.contasPagar || {};
    return (cp.mes1 || 0) + (cp.mes2 || 0) + (cp.mes3 || 0) + (b.vendasPendentes || 0);
  };
  const ativos   = balancos.map(calcAtivos);
  const passivos = balancos.map(calcPassivos);
  const pls      = balancos.map((_, i) => ativos[i] - passivos[i]);
  output.innerHTML = _chartContainer(
    'grafico-balanco',
    `Evolução Patrimonial — Últimos ${balancos.length} Balanços`,
    'Clique em um ponto do gráfico para carregar o balanço daquele mês.'
  );
  _chartInstance = new Chart(document.getElementById('grafico-balanco'), {
    type: 'line',
    data: {
      labels: mesAnosData.map(_mesLabel),
      datasets: [
        {
          label: 'Total Ativos',
          data: ativos,
          borderColor: _CHART_COLORS.azul.border,
          backgroundColor: 'rgba(26,58,92,0.08)',
          borderWidth: 2,
          pointRadius: 6,
          pointHoverRadius: 9,
          pointBackgroundColor: _CHART_COLORS.azul.border,
          fill: false,
          tension: 0.3,
        },
        {
          label: 'Total Passivos',
          data: passivos,
          borderColor: _CHART_COLORS.vermelho.border,
          backgroundColor: 'rgba(231,76,60,0.08)',
          borderWidth: 2,
          pointRadius: 6,
          pointHoverRadius: 9,
          pointBackgroundColor: _CHART_COLORS.vermelho.border,
          fill: false,
          tension: 0.3,
        },
        {
          label: 'Patrimônio Líquido',
          data: pls,
          borderColor: _CHART_COLORS.verde.border,
          backgroundColor: 'rgba(39,174,96,0.08)',
          borderWidth: 2.5,
          pointRadius: 7,
          pointHoverRadius: 10,
          pointBackgroundColor: _CHART_COLORS.verde.border,
          fill: false,
          tension: 0.3,
        }
      ]
    },
    options: _chartBaseOptions({
      scales: {
        y: {
          ticks: { callback: _fmtK, font: { size: 11 } },
          grid: { color: 'rgba(0,0,0,.06)' }
        },
        x: { ticks: { font: { size: 12 } } }
      },
      onClick: (_evt, elements) => {
        if (!elements.length) return;
        const idx = elements[0].index;
        setVal('bp-mes-seletor', mesAnosData[idx]);
        selecionarMesBalanco();
      },
      plugins: {
        legend: { position: 'top', labels: { font: { size: 12 } } },
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.dataset.label}: ${formatarMoeda(ctx.raw)}`
          }
        }
      }
    })
  });
}

// ═══════════════════════════════════════════════════════════
// RELATÓRIOS
// ═══════════════════════════════════════════════════════════

const GERENTES_LISTA = ['Augusto', 'Rodrigo'];
const COMISSAO_GERENTE = {
  'Augusto': { vendas: 0.02, assist: 0.05 },
  'Rodrigo': { vendas: 0.01, assist: 0.10 },
};

function renderizarRelatorios() {
  const now = new Date();
  const mesAtual = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  ['rel-mes', 'rel-vendas-mes', 'rel-assist-mes', 'bp-mes-seletor'].forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.value) el.value = mesAtual;
  });
}

function selecionarTipoRelatorio(tipo) {
  tipoRelatorioAtivo = tipo;
  ['comissoes', 'vendas', 'assistencias', 'produtos-pendentes', 'balanco'].forEach(t => {
    const filtros = document.getElementById('filtros-' + t);
    const btn = document.getElementById('btn-rel-' + t);
    if (filtros) filtros.style.display = t === tipo ? 'block' : 'none';
    if (btn) btn.classList.toggle('active', t === tipo);
  });
  _destroyChart();
  document.getElementById('rel-output').innerHTML = '';
  if (tipo === 'vendas') _renderGraficoVendas();
  else if (tipo === 'assistencias') _renderGraficoAssistencias();
  else if (tipo === 'balanco') {
    _balancoAtual = null;
    const btnEditar   = document.getElementById('bp-btn-editar');
    const btnImprimir = document.getElementById('bp-btn-imprimir');
    const statusMsg   = document.getElementById('bp-status-msg');
    if (btnEditar)   btnEditar.style.display   = 'none';
    if (btnImprimir) btnImprimir.style.display = 'none';
    if (statusMsg)   statusMsg.textContent     = '';
    _renderGraficoBalanco();
  }
}

function gerarRelatorio() {
  const mesAno = getVal('rel-mes');
  const pessoa = getVal('rel-pessoa');
  const output = document.getElementById('rel-output');
  if (!output) return;
  if (!mesAno || !pessoa) { mostrarToast('Selecione o mês e a pessoa.', 'warning'); return; }
  ['relAssist', 'relMont', 'relVendas', 'relAssistG', 'relVendasAR', 'relAssistAR'].forEach(k => {
    sortState[k] = { col: 'data', dir: 'asc' };
  });
  if (pessoa === 'Augusto + Rodrigo') {
    output.innerHTML = _htmlRelatorioAugustoRodrigo(mesAno);
  } else {
    output.innerHTML = GERENTES_LISTA.includes(pessoa)
      ? _htmlRelatorioGerente(mesAno, pessoa)
      : _htmlRelatorioTecnico(mesAno, pessoa);
  }
}

function sortRelatorio(tabela, col) {
  if (!sortState[tabela]) sortState[tabela] = { col: 'data', dir: 'asc' };
  if (sortState[tabela].col === col) {
    sortState[tabela].dir = sortState[tabela].dir === 'asc' ? 'desc' : 'asc';
  } else {
    sortState[tabela].col = col;
    sortState[tabela].dir = 'asc';
  }
  const output = document.getElementById('rel-output');
  if (!output) return;
  if (tabela === 'relV') {
    output.innerHTML = _htmlRelatorioVendas(getVal('rel-vendas-mes'), getVal('rel-vendas-status'));
    return;
  }
  if (tabela === 'relA') {
    output.innerHTML = _htmlRelatorioAssistencias(getVal('rel-assist-mes'), getVal('rel-assist-tecnico'));
    return;
  }
  if (tabela === 'relPP') {
    output.innerHTML = _htmlRelatorioProdutosPendentes();
    return;
  }
  const mesAno = getVal('rel-mes');
  const pessoa = getVal('rel-pessoa');
  if (!mesAno || !pessoa) return;
  if (pessoa === 'Augusto + Rodrigo') {
    output.innerHTML = _htmlRelatorioAugustoRodrigo(mesAno);
    return;
  }
  output.innerHTML = GERENTES_LISTA.includes(pessoa)
    ? _htmlRelatorioGerente(mesAno, pessoa)
    : _htmlRelatorioTecnico(mesAno, pessoa);
}

function _relTh(tabela, col, label) {
  const s   = sortState[tabela];
  const cls = s.col === col
    ? (s.dir === 'asc' ? 'sortable sort-asc' : 'sortable sort-desc')
    : 'sortable';
  return `<th class="${cls}" onclick="sortRelatorio('${tabela}','${col}')">${label}</th>`;
}

function _relMesTexto(mesAno) {
  const [y, m] = mesAno.split('-');
  const d = new Date(parseInt(y), parseInt(m) - 1, 1);
  const l = d.toLocaleString('pt-BR', { month: 'long', year: 'numeric' });
  return l.charAt(0).toUpperCase() + l.slice(1);
}

function _htmlRelatorioTecnico(mesAno, nome) {
  const assists = Storage.getAssistencias().filter(a => a.mesAno === mesAno && (a.tecnicos || []).includes(nome));
  const monts   = Storage.getMontagens().filter(m => m.mesAno === mesAno && (m.tecnicos || []).includes(nome));

  // Totals computed before sorting (order-independent)
  const totalBruto    = assists.reduce((s, a) => s + (Number(a.valorBruto) || 0), 0);
  const totalLiqFull  = totalBruto * 0.8;
  const totalLiq      = assists.reduce((s, a) => {
    const tecs = (a.tecnicos || []).length || 1;
    return s + (Number(a.valorBruto) || 0) * 0.8 / tecs;
  }, 0);
  const totalMont  = monts.reduce((s, m) => {
    const val  = m.valorFixo || EQUIPAMENTOS_MONTAGEM[m.tipoEquipamento] || 0;
    const tecs = (m.tecnicos || []).length;
    return s + (tecs > 0 ? val / tecs : val);
  }, 0);

  const assistsSorted = sortarArray(assists, 'relAssist', (a, col) => {
    if (col === 'data')       return a.data || '';
    if (col === 'cliente')    return (a.cliente || '').toLowerCase();
    if (col === 'descricao')  return (a.descricao || '').toLowerCase();
    if (col === 'valorBruto')    return a.valorBruto || 0;
    if (col === 'valorLiq')      return (Number(a.valorBruto) || 0) * 0.8;
    if (col === 'valorLiqParte') return (Number(a.valorBruto) || 0) * 0.8 / ((a.tecnicos || []).length || 1);
    return '';
  });

  const montsSorted = sortarArray(monts, 'relMont', (m, col) => {
    if (col === 'data')        return m.data || '';
    if (col === 'cliente')     return (m.cliente || '').toLowerCase();
    if (col === 'equipamento') return (m.tipoEquipamento || '').toLowerCase();
    if (col === 'valor') {
      const val  = m.valorFixo || EQUIPAMENTOS_MONTAGEM[m.tipoEquipamento] || 0;
      const tecs = (m.tecnicos || []).length;
      return tecs > 0 ? val / tecs : val;
    }
    return '';
  });

  const assistRows = assistsSorted.map(a => {
    const bruto = a.valorBruto || 0;
    const tecs  = (a.tecnicos || []).length || 1;
    const liq   = bruto * 0.8;
    const parte = liq / tecs;
    return `<tr>
      <td>${a.data ? formatarData(a.data) : '—'}</td>
      <td>${esc(a.cliente || '—')}</td>
      <td>${esc(a.descricao || '—')}</td>
      <td>${formatarMoeda(bruto)}</td>
      <td>${formatarMoeda(liq)}</td>
      <td>${formatarMoeda(parte)}</td>
    </tr>`;
  }).join('');

  const montRows = montsSorted.map(m => {
    const val  = m.valorFixo || EQUIPAMENTOS_MONTAGEM[m.tipoEquipamento] || 0;
    const tecs = (m.tecnicos || []).length;
    const pp   = tecs > 0 ? val / tecs : val;
    return `<tr>
      <td>${m.data ? formatarData(m.data) : '—'}</td>
      <td>${esc(m.cliente || '—')}</td>
      <td>${esc(m.tipoEquipamento || '—')}</td>
      <td>${formatarMoeda(pp)}</td>
    </tr>`;
  }).join('');

  const comAssist = totalLiq >= 5000 ? totalLiq * 0.15 : totalLiq >= 2500 ? totalLiq * 0.125 : totalLiq > 0 ? totalLiq * 0.10 : 0;
  const total     = comAssist + totalMont;
  const hintAssist = totalLiq > 0
    ? `<p class="rel-hint">Líquido total: ${formatarMoeda(totalLiq)} — ${totalLiq >= 5000 ? 'faixa 15% (≥ R$ 5.000)' : totalLiq >= 2500 ? 'faixa 12,5% (R$ 2.500–R$ 4.999,99)' : 'faixa 10% (até R$ 2.499,99)'}</p>`
    : '';

  return `<div class="rel-container">
    <h2 class="rel-title">RELATÓRIO DO TÉCNICO — ${esc(nome)} — ${_relMesTexto(mesAno)}</h2>

    <div class="rel-section">
      <h3 class="rel-section-title">${esc(nome)} Assistências</h3>
      <div class="table-wrapper">
        <table class="data-table rel-table">
          <thead><tr>
            ${_relTh('relAssist','data','Data')}
            ${_relTh('relAssist','cliente','Cliente')}
            ${_relTh('relAssist','descricao','Item/Descrição')}
            ${_relTh('relAssist','valorBruto','Valor Bruto')}
            ${_relTh('relAssist','valorLiq','Valor Líquido')}
            ${_relTh('relAssist','valorLiqParte','Valor Líquido (Parte do Técnico)')}
          </tr></thead>
          <tbody>${assistRows || '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:12px">Nenhuma assistência no período</td></tr>'}</tbody>
          <tfoot><tr>
            <td colspan="3" style="text-align:right;font-weight:700;padding:8px 12px">Total</td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalBruto)}</strong></td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalLiqFull)}</strong></td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalLiq)}</strong></td>
          </tr></tfoot>
        </table>
      </div>
    </div>

    <div class="rel-section">
      <h3 class="rel-section-title">${esc(nome)} Montagens</h3>
      <div class="table-wrapper">
        <table class="data-table rel-table">
          <thead><tr>
            ${_relTh('relMont','data','Data')}
            ${_relTh('relMont','cliente','Cliente')}
            ${_relTh('relMont','equipamento','Item/Equipamento')}
            ${_relTh('relMont','valor','Valor Recebido')}
          </tr></thead>
          <tbody>${montRows || '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:12px">Nenhuma montagem no período</td></tr>'}</tbody>
          <tfoot><tr>
            <td colspan="3" style="text-align:right;font-weight:700;padding:8px 12px">Total</td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalMont)}</strong></td>
          </tr></tfoot>
        </table>
      </div>
    </div>

    <div class="rel-resumo">
      <h3>Resumo Final</h3>
      <div class="rel-resumo-grid">
        <div class="rel-resumo-item">
          <span>Assistências</span>
          <strong>${formatarMoeda(comAssist)}</strong>
        </div>
        <div class="rel-resumo-item">
          <span>Montagens</span>
          <strong>${formatarMoeda(totalMont)}</strong>
        </div>
        <div class="rel-resumo-total">
          <span>Total</span>
          <strong>${formatarMoeda(total)}</strong>
        </div>
      </div>
      ${hintAssist}
    </div>

    <div class="rel-actions no-print">
      <button class="btn-primary" onclick="window.print()">Imprimir Relatório</button>
    </div>
  </div>`;
}

function _htmlRelatorioGerente(mesAno, nome) {
  const taxas   = COMISSAO_GERENTE[nome];
  const pctV    = (taxas.vendas * 100).toFixed(0);
  const pctA    = (taxas.assist * 100).toFixed(0);
  const vendas  = Storage.getVendas().filter(v => v.mesAno === mesAno);
  const assists = Storage.getAssistencias().filter(a => a.mesAno === mesAno);

  // Totals computed before sorting
  const totalVendas      = vendas.reduce((s, v) => s + (Number(v.valorVendas) || 0), 0);
  const totalComVendas   = totalVendas * taxas.vendas;
  const totalBrutoAssist = assists.reduce((s, a) => s + (Number(a.valorBruto) || 0), 0);
  const totalComAssist   = totalBrutoAssist * 0.8 * taxas.assist;
  const total            = totalComVendas + totalComAssist;

  const vendasSorted = sortarArray(vendas, 'relVendas', (v, col) => {
    if (col === 'data')    return v.data || '';
    if (col === 'cliente') return (v.cliente || '').toLowerCase();
    if (col === 'pedido')  return (v.numeroPedido || '').toLowerCase();
    if (col === 'valor')   return v.valorVendas || 0;
    if (col === 'com')     return (Number(v.valorVendas) || 0) * taxas.vendas;
    return '';
  });

  const assistsSorted = sortarArray(assists, 'relAssistG', (a, col) => {
    if (col === 'data')       return a.data || '';
    if (col === 'cliente')    return (a.cliente || '').toLowerCase();
    if (col === 'os')         return (a.numeroOS || '').toLowerCase();
    if (col === 'valorBruto') return a.valorBruto || 0;
    if (col === 'valorLiq')   return (Number(a.valorBruto) || 0) * 0.8;
    if (col === 'com')        return (Number(a.valorBruto) || 0) * 0.8 * taxas.assist;
    return '';
  });

  const vendasRows = vendasSorted.map(v => {
    const val = v.valorVendas || 0;
    return `<tr>
      <td>${esc(v.numeroPedido || '—')}</td>
      <td>${esc(v.cliente || '—')}</td>
      <td>${v.data ? formatarData(v.data) : '—'}</td>
      <td>${formatarMoeda(val)}</td>
      <td>${formatarMoeda(val * taxas.vendas)}</td>
    </tr>`;
  }).join('');

  const assistRows = assistsSorted.map(a => {
    const bruto = a.valorBruto || 0;
    const liq   = bruto * 0.8;
    return `<tr>
      <td>${esc(a.numeroOS || '—')}</td>
      <td>${esc(a.cliente || '—')}</td>
      <td>${a.data ? formatarData(a.data) : '—'}</td>
      <td>${formatarMoeda(bruto)}</td>
      <td>${formatarMoeda(liq)}</td>
      <td>${formatarMoeda(liq * taxas.assist)}</td>
    </tr>`;
  }).join('');

  return `<div class="rel-container">
    <h2 class="rel-title">RELATÓRIO — ${esc(nome)} — ${_relMesTexto(mesAno)}</h2>

    <div class="rel-section">
      <h3 class="rel-section-title">Vendas</h3>
      <div class="table-wrapper">
        <table class="data-table rel-table">
          <thead><tr>
            ${_relTh('relVendas','pedido','Nº Pedido')}
            ${_relTh('relVendas','cliente','Cliente')}
            ${_relTh('relVendas','data','Data')}
            ${_relTh('relVendas','valor','Valor Venda')}
            ${_relTh('relVendas','com',`Comissão (${pctV}%)`)}
          </tr></thead>
          <tbody>${vendasRows || '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:12px">Nenhuma venda no período</td></tr>'}</tbody>
          <tfoot><tr>
            <td colspan="3" style="text-align:right;font-weight:700;padding:8px 12px">Total</td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalVendas)}</strong></td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalComVendas)}</strong></td>
          </tr></tfoot>
        </table>
      </div>
    </div>

    <div class="rel-section">
      <h3 class="rel-section-title">Assistências</h3>
      <div class="table-wrapper">
        <table class="data-table rel-table">
          <thead><tr>
            ${_relTh('relAssistG','os','Nº OS')}
            ${_relTh('relAssistG','cliente','Cliente')}
            ${_relTh('relAssistG','data','Data')}
            ${_relTh('relAssistG','valorBruto','Valor Bruto')}
            ${_relTh('relAssistG','valorLiq','Valor Líquido')}
            ${_relTh('relAssistG','com',`Comissão (${pctA}%)`)}
          </tr></thead>
          <tbody>${assistRows || '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:12px">Nenhuma assistência no período</td></tr>'}</tbody>
          <tfoot><tr>
            <td colspan="3" style="text-align:right;font-weight:700;padding:8px 12px">Total</td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalBrutoAssist)}</strong></td>
            <td></td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalComAssist)}</strong></td>
          </tr></tfoot>
        </table>
      </div>
    </div>

    <div class="rel-resumo">
      <h3>Resumo Final</h3>
      <div class="rel-resumo-grid">
        <div class="rel-resumo-item">
          <span>Comissão Vendas</span>
          <strong>${formatarMoeda(totalComVendas)}</strong>
        </div>
        <div class="rel-resumo-item">
          <span>Comissão Assistências</span>
          <strong>${formatarMoeda(totalComAssist)}</strong>
        </div>
        <div class="rel-resumo-total">
          <span>Total</span>
          <strong>${formatarMoeda(total)}</strong>
        </div>
      </div>
    </div>

    <div class="rel-actions no-print">
      <button class="btn-primary" onclick="window.print()">Imprimir Relatório</button>
    </div>
  </div>`;
}

// ── Relatório Combinado Augusto + Rodrigo ────────────────
function _htmlRelatorioAugustoRodrigo(mesAno) {
  const vendas  = Storage.getVendas().filter(v => v.mesAno === mesAno);
  const assists = Storage.getAssistencias().filter(a => a.mesAno === mesAno);

  const totalVendas      = vendas.reduce((s, v) => s + (Number(v.valorVendas) || 0), 0);
  const comVendasAugusto = totalVendas * 0.02;
  const comVendasRodrigo = totalVendas * 0.01;

  const totalBrutoAssist = assists.reduce((s, a) => s + (Number(a.valorBruto) || 0), 0);
  const totalLiqAssist   = totalBrutoAssist * 0.8;
  const comAssistAugusto = totalLiqAssist * 0.05;
  const comAssistRodrigo = totalLiqAssist * 0.10;

  const totalAugusto = comVendasAugusto + comAssistAugusto;
  const totalRodrigo = comVendasRodrigo + comAssistRodrigo;

  const vendasSorted = sortarArray(vendas, 'relVendasAR', (v, col) => {
    if (col === 'data')    return v.data || '';
    if (col === 'cliente') return (v.cliente || '').toLowerCase();
    if (col === 'pedido')  return (v.numeroPedido || '').toLowerCase();
    if (col === 'valor')   return v.valorVendas || 0;
    return '';
  });

  const assistsSorted = sortarArray(assists, 'relAssistAR', (a, col) => {
    if (col === 'data')       return a.data || '';
    if (col === 'cliente')    return (a.cliente || '').toLowerCase();
    if (col === 'os')         return (a.numeroOS || '').toLowerCase();
    if (col === 'valorBruto') return a.valorBruto || 0;
    if (col === 'valorLiq')   return (Number(a.valorBruto) || 0) * 0.8;
    return '';
  });

  const vendasRows = vendasSorted.map(v => {
    const val = v.valorVendas || 0;
    return `<tr>
      <td>${esc(v.numeroPedido || '—')}</td>
      <td>${esc(v.cliente || '—')}</td>
      <td>${v.data ? formatarData(v.data) : '—'}</td>
      <td>${formatarMoeda(val)}</td>
    </tr>`;
  }).join('');

  const assistRows = assistsSorted.map(a => {
    const bruto = a.valorBruto || 0;
    const liq   = bruto * 0.8;
    return `<tr>
      <td>${esc(a.numeroOS || '—')}</td>
      <td>${esc(a.cliente || '—')}</td>
      <td>${a.data ? formatarData(a.data) : '—'}</td>
      <td>${formatarMoeda(bruto)}</td>
      <td>${formatarMoeda(liq)}</td>
    </tr>`;
  }).join('');

  const noTop = 'border-top:none';

  return `<div class="rel-container">
    <h2 class="rel-title">RELATÓRIO — AUGUSTO + RODRIGO — ${_relMesTexto(mesAno)}</h2>

    <div class="rel-section">
      <h3 class="rel-section-title">Vendas</h3>
      <div class="table-wrapper">
        <table class="data-table rel-table">
          <thead><tr>
            ${_relTh('relVendasAR','pedido','Nº Pedido')}
            ${_relTh('relVendasAR','cliente','Cliente')}
            ${_relTh('relVendasAR','data','Data')}
            ${_relTh('relVendasAR','valor','Valor Venda')}
          </tr></thead>
          <tbody>${vendasRows || '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:12px">Nenhuma venda no período</td></tr>'}</tbody>
          <tfoot>
            <tr>
              <td colspan="3" style="text-align:right;font-weight:700;padding:8px 12px">Total Vendas</td>
              <td style="padding:8px 12px"><strong>${formatarMoeda(totalVendas)}</strong></td>
            </tr>
            <tr>
              <td colspan="3" style="text-align:right;padding:6px 12px;color:var(--text-muted);${noTop}">Comissão Augusto (2%)</td>
              <td style="padding:6px 12px;font-weight:600;${noTop}">${formatarMoeda(comVendasAugusto)}</td>
            </tr>
            <tr>
              <td colspan="3" style="text-align:right;padding:6px 12px;color:var(--text-muted);${noTop}">Comissão Rodrigo (1%)</td>
              <td style="padding:6px 12px;font-weight:600;${noTop}">${formatarMoeda(comVendasRodrigo)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>

    <div class="rel-section">
      <h3 class="rel-section-title">Assistências</h3>
      <div class="table-wrapper">
        <table class="data-table rel-table">
          <thead><tr>
            ${_relTh('relAssistAR','os','Nº OS')}
            ${_relTh('relAssistAR','cliente','Cliente')}
            ${_relTh('relAssistAR','data','Data')}
            ${_relTh('relAssistAR','valorBruto','Valor Bruto')}
            ${_relTh('relAssistAR','valorLiq','Valor Líquido')}
          </tr></thead>
          <tbody>${assistRows || '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:12px">Nenhuma assistência no período</td></tr>'}</tbody>
          <tfoot>
            <tr>
              <td colspan="3" style="text-align:right;font-weight:700;padding:8px 12px">Total</td>
              <td style="padding:8px 12px"><strong>${formatarMoeda(totalBrutoAssist)}</strong></td>
              <td style="padding:8px 12px"><strong>${formatarMoeda(totalLiqAssist)}</strong></td>
            </tr>
            <tr>
              <td colspan="3" style="text-align:right;padding:6px 12px;color:var(--text-muted);${noTop}">Comissão Augusto (5% líq.)</td>
              <td style="padding:6px 12px;${noTop}"></td>
              <td style="padding:6px 12px;font-weight:600;${noTop}">${formatarMoeda(comAssistAugusto)}</td>
            </tr>
            <tr>
              <td colspan="3" style="text-align:right;padding:6px 12px;color:var(--text-muted);${noTop}">Comissão Rodrigo (10% líq.)</td>
              <td style="padding:6px 12px;${noTop}"></td>
              <td style="padding:6px 12px;font-weight:600;${noTop}">${formatarMoeda(comAssistRodrigo)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>

    <div class="rel-resumo">
      <h3>Resumo Final</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:32px">
        <div>
          <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:var(--primary);margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid var(--border)">Augusto</div>
          <div class="rel-resumo-grid">
            <div class="rel-resumo-item">
              <span>Comissão Vendas (2%)</span>
              <strong>${formatarMoeda(comVendasAugusto)}</strong>
            </div>
            <div class="rel-resumo-item">
              <span>Comissão Assist. (5%)</span>
              <strong>${formatarMoeda(comAssistAugusto)}</strong>
            </div>
            <div class="rel-resumo-total">
              <span>Total Augusto</span>
              <strong>${formatarMoeda(totalAugusto)}</strong>
            </div>
          </div>
        </div>
        <div>
          <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:var(--primary);margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid var(--border)">Rodrigo</div>
          <div class="rel-resumo-grid">
            <div class="rel-resumo-item">
              <span>Comissão Vendas (1%)</span>
              <strong>${formatarMoeda(comVendasRodrigo)}</strong>
            </div>
            <div class="rel-resumo-item">
              <span>Comissão Assist. (10%)</span>
              <strong>${formatarMoeda(comAssistRodrigo)}</strong>
            </div>
            <div class="rel-resumo-total">
              <span>Total Rodrigo</span>
              <strong>${formatarMoeda(totalRodrigo)}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="rel-actions no-print">
      <button class="btn-primary" onclick="window.print()">Imprimir Relatório</button>
    </div>
  </div>`;
}

// ── Relatório de Produtos Pendentes ─────────────────────
function gerarRelatorioProdutosPendentes() {
  const output = document.getElementById('rel-output');
  if (!output) return;
  sortState.relPP = { col: 'quantidade', dir: 'desc' };
  output.innerHTML = _htmlRelatorioProdutosPendentes();
}

function _htmlRelatorioProdutosPendentes() {
  if (!sortState.relPP) sortState.relPP = { col: 'quantidade', dir: 'desc' };

  const dataGeracao = new Date().toLocaleDateString('pt-BR');

  const mapa = new Map();
  Storage.getPedidos().forEach(p => {
    (p.itens || []).forEach(it => {
      if (it.entregue) return;
      const cod = it.codigo || '';
      if (!mapa.has(cod)) {
        mapa.set(cod, { codigo: it.codigo || '—', descricao: it.descricao || '—', quantidade: 0, valor: 0 });
      }
      const g = mapa.get(cod);
      g.quantidade += (Number(it.quantidade) || 0);
      g.valor      += (Number(it.valorTotal) || 0);
    });
  });

  const grupos = sortarArray([...mapa.values()], 'relPP', (g, col) => {
    if (col === 'codigo')     return (g.codigo     || '').toLowerCase();
    if (col === 'descricao')  return (g.descricao  || '').toLowerCase();
    if (col === 'quantidade') return g.quantidade;
    if (col === 'valor')      return g.valor;
    return '';
  });

  const totalQtd   = grupos.reduce((s, g) => s + g.quantidade, 0);
  const totalValor = grupos.reduce((s, g) => s + g.valor, 0);

  const rows = grupos.length === 0
    ? `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:20px">Nenhum item pendente de entrega.</td></tr>`
    : grupos.map(g => `
      <tr>
        <td>${esc(g.codigo)}</td>
        <td>${esc(g.descricao)}</td>
        <td class="td-num"><strong>${g.quantidade}</strong></td>
        <td class="td-num">${formatarMoeda(g.valor)}</td>
      </tr>`).join('');

  return `<div class="rel-container">
    <h2 class="rel-title">PRODUTOS PENDENTES DE ENTREGA — ${dataGeracao}</h2>

    <div class="rel-section">
      <div class="table-wrapper">
        <table class="data-table rel-table">
          <thead>
            <tr>
              ${_relTh('relPP', 'codigo',     'Código')}
              ${_relTh('relPP', 'descricao',  'Descrição')}
              ${_relTh('relPP', 'quantidade', 'Qtde Pendente')}
              ${_relTh('relPP', 'valor',      'Valor Total')}
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td colspan="2"><strong>TOTAL</strong></td>
              <td class="td-num"><strong>${totalQtd}</strong></td>
              <td class="td-num"><strong>${formatarMoeda(totalValor)}</strong></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>

    <div class="rel-actions no-print">
      <button class="btn-primary" onclick="window.print()">Imprimir Relatório</button>
    </div>
  </div>`;
}

// ── Relatório de Vendas ──────────────────────────────────
function gerarRelatorioVendas() {
  const mesAno = getVal('rel-vendas-mes');
  const statusFil = getVal('rel-vendas-status');
  const output = document.getElementById('rel-output');
  if (!output) return;
  if (!mesAno) { _renderGraficoVendas(); return; }
  _destroyChart();
  sortState.relV = { col: 'data', dir: 'asc' };
  output.innerHTML = _htmlRelatorioVendas(mesAno, statusFil);
}

function _statusRelLabel(p) {
  const s = calcularStatusPedido(p);
  if (s !== 'entregue') return s === 'parcial' ? 'Entrega Parcial' : 'Em Aberto';
  return calcularNFPedido(p) ? 'Finalizado' : 'Entregue';
}

function _htmlRelatorioVendas(mesAno, statusFil) {
  let pedidos = Storage.getPedidos().filter(p => p.data && p.data.startsWith(mesAno));

  if (statusFil === 'aberto') {
    pedidos = pedidos.filter(p => calcularStatusPedido(p) !== 'entregue');
  } else if (statusFil === 'entregue') {
    pedidos = pedidos.filter(p => calcularStatusPedido(p) === 'entregue' && !calcularNFPedido(p));
  } else if (statusFil === 'finalizado') {
    pedidos = pedidos.filter(p => calcularStatusPedido(p) === 'entregue' && calcularNFPedido(p));
  }

  const totalValor  = pedidos.reduce((s, p) => s + (Number(p.valorTotal) || 0), 0);
  const totalReceb  = pedidos.reduce((s, p) => s + (p.recebimentoEntrega || 0), 0);

  const sorted = sortarArray(pedidos, 'relV', (p, col) => {
    if (col === 'data')    return p.data || '';
    if (col === 'cliente') return (p.cliente?.nome || '').toLowerCase();
    if (col === 'pedido')  return p.numeroPedido || '';
    if (col === 'valor')   return p.valorTotal || 0;
    if (col === 'receb')   return p.recebimentoEntrega || 0;
    if (col === 'status')  return _statusRelLabel(p);
    if (col === 'nf')      return calcularNFPedido(p) ? 1 : 0;
    return '';
  });

  const rows = sorted.map(p => `<tr>
    <td>${esc(p.numeroPedido || '—')}</td>
    <td>${formatarData(p.data)}</td>
    <td>${esc(p.cliente?.nome || '—')}</td>
    <td>${formatarMoeda(Number(p.valorTotal) || 0)}</td>
    <td>${formatarRecebimento(p.recebimentoEntrega)}</td>
    <td>${_statusRelLabel(p)}</td>
    <td>${calcularNFPedido(p) ? 'Sim' : 'Não'}</td>
  </tr>`).join('');

  return `<div class="rel-container">
    <h2 class="rel-title">RELATÓRIO DE VENDAS — ${_relMesTexto(mesAno)}</h2>
    <div class="rel-section">
      <div class="table-wrapper">
        <table class="data-table rel-table">
          <thead><tr>
            ${_relTh('relV','pedido','Nº Pedido')}
            ${_relTh('relV','data','Data')}
            ${_relTh('relV','cliente','Cliente')}
            ${_relTh('relV','valor','Valor Total')}
            ${_relTh('relV','receb','Receb. Entrega')}
            ${_relTh('relV','status','Status')}
            ${_relTh('relV','nf','NF')}
          </tr></thead>
          <tbody>${rows || '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:12px">Nenhum pedido no período</td></tr>'}</tbody>
          <tfoot><tr>
            <td colspan="3" style="text-align:right;font-weight:700;padding:8px 12px">Total</td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalValor)}</strong></td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalReceb)}</strong></td>
            <td colspan="2"></td>
          </tr></tfoot>
        </table>
      </div>
    </div>
    <div class="rel-actions no-print">
      <button class="btn-primary" onclick="window.print()">Imprimir Relatório</button>
    </div>
  </div>`;
}

// ── Relatório de Assistências ────────────────────────────
function gerarRelatorioAssistencias() {
  const mesAno = getVal('rel-assist-mes');
  const tecnico = getVal('rel-assist-tecnico');
  const output = document.getElementById('rel-output');
  if (!output) return;
  if (!mesAno) { _renderGraficoAssistencias(); return; }
  _destroyChart();
  sortState.relA = { col: 'data', dir: 'asc' };
  output.innerHTML = _htmlRelatorioAssistencias(mesAno, tecnico);
}

function _htmlRelatorioAssistencias(mesAno, tecnico) {
  let assists = Storage.getAssistencias().filter(a => a.mesAno === mesAno);

  if (tecnico) {
    assists = assists.filter(a => (a.tecnicos || []).includes(tecnico));
  }

  const totalBruto = assists.reduce((s, a) => s + (Number(a.valorBruto) || 0), 0);
  const totalLiq   = assists.reduce((s, a) => s + (Number(a.valorBruto) || 0) * 0.8, 0);

  const sorted = sortarArray(assists, 'relA', (a, col) => {
    if (col === 'data')       return a.data || '';
    if (col === 'os')         return (a.numeroOS || '').toLowerCase();
    if (col === 'cliente')    return (a.cliente || '').toLowerCase();
    if (col === 'descricao')  return (a.descricao || '').toLowerCase();
    if (col === 'tecnicos')   return (a.tecnicos || []).join(', ').toLowerCase();
    if (col === 'valorBruto') return a.valorBruto || 0;
    if (col === 'valorLiq')   return (Number(a.valorBruto) || 0) * 0.8;
    return '';
  });

  const rows = sorted.map(a => {
    const bruto = a.valorBruto || 0;
    return `<tr>
      <td>${formatarData(a.data)}</td>
      <td>${esc(a.numeroOS || '—')}</td>
      <td>${esc(a.cliente || '—')}</td>
      <td>${esc(a.descricao || '—')}</td>
      <td>${esc((a.tecnicos || []).join(', ') || '—')}</td>
      <td>${formatarMoeda(bruto)}</td>
      <td>${formatarMoeda(bruto * 0.8)}</td>
    </tr>`;
  }).join('');

  const titulo = tecnico ? `${tecnico} — ` : '';
  return `<div class="rel-container">
    <h2 class="rel-title">RELATÓRIO DE ASSISTÊNCIAS — ${titulo}${_relMesTexto(mesAno)}</h2>
    <div class="rel-section">
      <div class="table-wrapper">
        <table class="data-table rel-table">
          <thead><tr>
            ${_relTh('relA','data','Data')}
            ${_relTh('relA','os','Nº OS')}
            ${_relTh('relA','cliente','Cliente')}
            ${_relTh('relA','descricao','Descrição')}
            ${_relTh('relA','tecnicos','Técnicos')}
            ${_relTh('relA','valorBruto','Valor Bruto')}
            ${_relTh('relA','valorLiq','Valor Líquido')}
          </tr></thead>
          <tbody>${rows || '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:12px">Nenhuma assistência no período</td></tr>'}</tbody>
          <tfoot><tr>
            <td colspan="5" style="text-align:right;font-weight:700;padding:8px 12px">Total</td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalBruto)}</strong></td>
            <td style="padding:8px 12px"><strong>${formatarMoeda(totalLiq)}</strong></td>
          </tr></tfoot>
        </table>
      </div>
    </div>
    <div class="rel-actions no-print">
      <button class="btn-primary" onclick="window.print()">Imprimir Relatório</button>
    </div>
  </div>`;
}

// ═══════════════════════════════════════════════════════════
// BALANÇO PATRIMONIAL
// ═══════════════════════════════════════════════════════════

let _balancoAtual = null;

const _BP_MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

function _bpProxMeses(mesAno) {
  const [y, m] = mesAno.split('-').map(Number);
  return [1, 2, 3].map(i => {
    const d = new Date(y, m - 1 + i, 1);
    return _BP_MESES[d.getMonth()];
  });
}

async function selecionarMesBalanco() {
  _destroyChart();
  const mesAno = getVal('bp-mes-seletor');
  document.getElementById('rel-output').innerHTML = '';
  const btnEditar   = document.getElementById('bp-btn-editar');
  const btnImprimir = document.getElementById('bp-btn-imprimir');
  const statusMsg   = document.getElementById('bp-status-msg');
  if (!mesAno) {
    if (btnEditar)   btnEditar.style.display   = 'none';
    if (btnImprimir) btnImprimir.style.display = 'none';
    if (statusMsg)   statusMsg.textContent     = '';
    _renderGraficoBalanco();
    return;
  }
  try {
    const balanco = await Storage.getBalanco(mesAno);
    _balancoAtual = balanco;
    if (balanco) {
      if (btnEditar)   btnEditar.style.display   = '';
      if (btnImprimir) btnImprimir.style.display = '';
      if (statusMsg)   statusMsg.textContent     = `Balanço de ${_relMesTexto(mesAno)} encontrado. Clique em "Editar" para alterar ou "Imprimir" para imprimir.`;
      _renderizarVisualizacaoBalanco(balanco);
    } else {
      if (btnEditar)   btnEditar.style.display   = 'none';
      if (btnImprimir) btnImprimir.style.display = 'none';
      if (statusMsg)   statusMsg.textContent     = `Nenhum balanço registrado para ${_relMesTexto(mesAno)}. Clique em "+ Novo Balanço" para criar.`;
    }
  } catch (e) {
    mostrarToast('Erro ao verificar balanço: ' + e.message, 'error');
  }
}

function abrirFormBalanco(dados) {
  const mesAno = getVal('bp-mes-seletor');
  if (!mesAno) { mostrarToast('Selecione o mês/ano primeiro.', 'warning'); return; }
  const d = dados || {};
  const tituloMes = _relMesTexto(mesAno).toUpperCase();
  const proxMeses = _bpProxMeses(mesAno);
  const cb = d.contasBancarias    || {};
  const sf = d.saldoFornecedores  || {};
  const cr = d.contasReceber      || {};
  const cp = d.contasPagar        || {};
  const usados    = d.estoqueUsados || [{ descricao: '', valor: 0 }];
  const novos     = d.estoqueNovos  || [{ descricao: '', valor: 0 }];
  const patrim    = d.patrimonio    || [{ descricao: '', valor: 0 }];

  const fv = (v) => formatarMoedaInput(v) || '';

  document.getElementById('rel-output').innerHTML = `
    <div class="rel-container bp-form">
      <div class="rel-title">BALANÇO PATRIMONIAL — RCM DISTRIBUIDORA — ${tituloMes}</div>

      <div class="bp-section">
        <div class="bp-section-title">1 — SALDO DAS CONTAS BANCÁRIAS</div>
        <div class="bp-field-row">
          <label class="bp-label">Sicoob</label>
          <input type="text" class="bp-input" id="bp-sicoob" value="${fv(cb.sicoob)}" placeholder="0,00" oninput="bp_calcular()">
        </div>
        <div class="bp-field-row">
          <label class="bp-label">Bradesco Serviços</label>
          <input type="text" class="bp-input" id="bp-bradesco-servicos" value="${fv(cb.bradescoServicos)}" placeholder="0,00" oninput="bp_calcular()">
        </div>
        <div class="bp-field-row">
          <label class="bp-label">Bradesco Distribuidora</label>
          <input type="text" class="bp-input" id="bp-bradesco-distribuidora" value="${fv(cb.bradescoDistribuidora)}" placeholder="0,00" oninput="bp_calcular()">
        </div>
        <div class="bp-total-row">
          <span>Total Contas Bancárias</span><strong id="bp-total-contas">R$ 0,00</strong>
        </div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">2 — SALDO NOS FORNECEDORES</div>
        ${FORNECEDORES_LISTA.map(f => `
        <div class="bp-field-row">
          <label class="bp-label">${esc(f)}</label>
          <input type="text" class="bp-input" id="bp-forn-${f.toLowerCase()}" value="${fv(sf[f.toLowerCase()])}" placeholder="0,00" oninput="bp_calcular()">
        </div>`).join('')}
        <div class="bp-total-row">
          <span>Total Fornecedores</span><strong id="bp-total-fornecedores">R$ 0,00</strong>
        </div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">3 — ESTOQUE</div>
        <div class="bp-subsection">
          <div class="bp-subsection-title">Estoque de Usados</div>
          <div id="bp-estoque-usados-list">${usados.map(it => _bpItemRow(it)).join('')}</div>
          <button class="bp-add-btn no-print" onclick="bp_addItem('bp-estoque-usados-list')">&#43; Adicionar item</button>
          <div class="bp-subtotal-row"><span>Subtotal Usados</span><strong id="bp-subtotal-usados">R$ 0,00</strong></div>
        </div>
        <div class="bp-subsection">
          <div class="bp-subsection-title">Estoque de Novos</div>
          <div id="bp-estoque-novos-list">${novos.map(it => _bpItemRow(it)).join('')}</div>
          <button class="bp-add-btn no-print" onclick="bp_addItem('bp-estoque-novos-list')">&#43; Adicionar item</button>
          <div class="bp-subtotal-row"><span>Subtotal Novos</span><strong id="bp-subtotal-novos">R$ 0,00</strong></div>
        </div>
        <div class="bp-total-row">
          <span>Total Estoque</span><strong id="bp-total-estoque">R$ 0,00</strong>
        </div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">4 — PATRIMÔNIO</div>
        <div id="bp-patrimonio-list">${patrim.map(it => _bpItemRow(it)).join('')}</div>
        <button class="bp-add-btn no-print" onclick="bp_addItem('bp-patrimonio-list')">&#43; Adicionar item</button>
        <div class="bp-total-row">
          <span>Total Patrimônio</span><strong id="bp-total-patrimonio">R$ 0,00</strong>
        </div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">5 — CONTAS A RECEBER</div>
        <div class="bp-three-cols">
          <div class="bp-field-col"><label class="bp-label">${proxMeses[0]}</label><input type="text" class="bp-input" id="bp-receber-1" value="${fv(cr.mes1)}" placeholder="0,00" oninput="bp_calcular()"></div>
          <div class="bp-field-col"><label class="bp-label">${proxMeses[1]}</label><input type="text" class="bp-input" id="bp-receber-2" value="${fv(cr.mes2)}" placeholder="0,00" oninput="bp_calcular()"></div>
          <div class="bp-field-col"><label class="bp-label">${proxMeses[2]}</label><input type="text" class="bp-input" id="bp-receber-3" value="${fv(cr.mes3)}" placeholder="0,00" oninput="bp_calcular()"></div>
        </div>
        <div class="bp-total-row">
          <span>Total Contas a Receber</span><strong id="bp-total-receber">R$ 0,00</strong>
        </div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">6 — CONTAS A PAGAR</div>
        <div class="bp-three-cols">
          <div class="bp-field-col"><label class="bp-label">${proxMeses[0]}</label><input type="text" class="bp-input" id="bp-pagar-1" value="${fv(cp.mes1)}" placeholder="0,00" oninput="bp_calcular()"></div>
          <div class="bp-field-col"><label class="bp-label">${proxMeses[1]}</label><input type="text" class="bp-input" id="bp-pagar-2" value="${fv(cp.mes2)}" placeholder="0,00" oninput="bp_calcular()"></div>
          <div class="bp-field-col"><label class="bp-label">${proxMeses[2]}</label><input type="text" class="bp-input" id="bp-pagar-3" value="${fv(cp.mes3)}" placeholder="0,00" oninput="bp_calcular()"></div>
        </div>
        <div class="bp-total-row">
          <span>Total Contas a Pagar</span><strong id="bp-total-pagar">R$ 0,00</strong>
        </div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">7 — VENDAS PENDENTES DE ENTREGA</div>
        <div class="bp-field-row">
          <label class="bp-label">Valor total vendido ainda não entregue</label>
          <input type="text" class="bp-input" id="bp-vendas-pendentes" value="${fv(d.vendasPendentes)}" placeholder="0,00" oninput="bp_calcular()">
        </div>
      </div>

      <div class="bp-section bp-resumo-section">
        <div class="bp-section-title">RESUMO DO BALANÇO</div>

        <div class="bp-resumo-bloco-title">ATIVOS</div>
        <div class="bp-resumo-detail"><span>Contas Bancárias</span><span id="bp-res-d-contas">R$ 0,00</span></div>
        <div class="bp-resumo-detail"><span>Fornecedores</span><span id="bp-res-d-forn">R$ 0,00</span></div>
        <div class="bp-resumo-detail"><span>Estoque</span><span id="bp-res-d-estoque">R$ 0,00</span></div>
        <div class="bp-resumo-detail"><span>Patrimônio</span><span id="bp-res-d-patrim">R$ 0,00</span></div>
        <div class="bp-resumo-detail"><span>Contas a Receber</span><span id="bp-res-d-receber">R$ 0,00</span></div>
        <div class="bp-resumo-row"><span>= TOTAL ATIVOS</span><strong id="bp-res-ativos">R$ 0,00</strong></div>

        <div class="bp-resumo-bloco-title" style="margin-top:14px">PASSIVOS</div>
        <div class="bp-resumo-detail"><span>Contas a Pagar</span><span id="bp-res-d-pagar">R$ 0,00</span></div>
        <div class="bp-resumo-detail"><span>Vendas Pendentes de Entrega</span><span id="bp-res-d-vend-pend">R$ 0,00</span></div>
        <div class="bp-resumo-row"><span>= TOTAL PASSIVOS</span><strong id="bp-res-passivos">R$ 0,00</strong></div>

        <div class="bp-resumo-row bp-resumo-pl-row" style="margin-top:14px;padding-top:14px;border-top:2px solid var(--border-dark)">
          <span>PATRIMÔNIO LÍQUIDO</span>
          <strong id="bp-res-pl">R$ 0,00</strong>
        </div>
      </div>

      <div class="rel-actions no-print" style="display:flex;justify-content:flex-end;gap:8px;margin-top:24px">
        <button class="btn-secondary" onclick="selecionarMesBalanco()">Cancelar</button>
        <button class="btn-primary" onclick="salvarBalanco()">Salvar Balanço</button>
      </div>
    </div>`;
  bp_calcular();
}

function _bpItemRow(item) {
  return `<div class="bp-item-row">
    <input type="text" class="bp-item-desc" placeholder="Descrição" value="${esc(item.descricao || '')}" oninput="bp_calcular()">
    <input type="text" class="bp-item-val" placeholder="0,00" value="${formatarMoedaInput(item.valor) || ''}" oninput="bp_calcular()">
    <button class="bp-item-del no-print" onclick="bp_removeItem(this)" title="Remover">&#10005;</button>
  </div>`;
}

function bp_addItem(listId) {
  const list = document.getElementById(listId);
  if (!list) return;
  const div = document.createElement('div');
  div.className = 'bp-item-row';
  div.innerHTML = `
    <input type="text" class="bp-item-desc" placeholder="Descrição" oninput="bp_calcular()">
    <input type="text" class="bp-item-val" placeholder="0,00" oninput="bp_calcular()">
    <button class="bp-item-del no-print" onclick="bp_removeItem(this)" title="Remover">&#10005;</button>`;
  list.appendChild(div);
  div.querySelector('.bp-item-desc').focus();
}

function bp_removeItem(btn) {
  btn.closest('.bp-item-row').remove();
  bp_calcular();
}

function _bpListaItens(listId) {
  const list = document.getElementById(listId);
  if (!list) return { items: [], total: 0 };
  const items = Array.from(list.querySelectorAll('.bp-item-row')).map(r => ({
    descricao: r.querySelector('.bp-item-desc').value.trim(),
    valor: parseBR(r.querySelector('.bp-item-val').value),
  }));
  return { items, total: items.reduce((s, i) => s + i.valor, 0) };
}

function bp_calcular() {
  const v = (id) => parseBR(document.getElementById(id)?.value || '0');

  const totalContas  = v('bp-sicoob') + v('bp-bradesco-servicos') + v('bp-bradesco-distribuidora');
  const totalForn    = FORNECEDORES_LISTA.reduce((s, f) => s + v('bp-forn-' + f.toLowerCase()), 0);
  const { total: totUsados } = _bpListaItens('bp-estoque-usados-list');
  const { total: totNovos  } = _bpListaItens('bp-estoque-novos-list');
  const totalEstoque  = totUsados + totNovos;
  const { total: totPatrim } = _bpListaItens('bp-patrimonio-list');
  const totalReceber  = v('bp-receber-1') + v('bp-receber-2') + v('bp-receber-3');
  const totalPagar    = v('bp-pagar-1')   + v('bp-pagar-2')   + v('bp-pagar-3');
  const vendPendentes = v('bp-vendas-pendentes');

  const totalAtivos   = totalContas + totalForn + totalEstoque + totPatrim + totalReceber;
  const totalPassivos = totalPagar + vendPendentes;
  const pl            = totalAtivos - totalPassivos;

  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = formatarMoeda(val); };
  set('bp-total-contas',       totalContas);
  set('bp-total-fornecedores', totalForn);
  set('bp-subtotal-usados',    totUsados);
  set('bp-subtotal-novos',     totNovos);
  set('bp-total-estoque',      totalEstoque);
  set('bp-total-patrimonio',   totPatrim);
  set('bp-total-receber',      totalReceber);
  set('bp-total-pagar',        totalPagar);
  set('bp-res-d-contas',       totalContas);
  set('bp-res-d-forn',         totalForn);
  set('bp-res-d-estoque',      totalEstoque);
  set('bp-res-d-patrim',       totPatrim);
  set('bp-res-d-receber',      totalReceber);
  set('bp-res-d-pagar',        totalPagar);
  set('bp-res-d-vend-pend',    vendPendentes);
  set('bp-res-ativos',         totalAtivos);
  set('bp-res-passivos',       totalPassivos);
  set('bp-res-pl',             pl);

  const plEl = document.getElementById('bp-res-pl');
  if (plEl) plEl.style.color = pl >= 0 ? 'var(--accent-dark)' : 'var(--danger)';
}

async function salvarBalanco() {
  const mesAno = getVal('bp-mes-seletor');
  if (!mesAno) { mostrarToast('Mês/ano inválido.', 'error'); return; }

  const v = (id) => parseBR(document.getElementById(id)?.value || '0');

  const cb = {
    sicoob:                v('bp-sicoob'),
    bradescoServicos:      v('bp-bradesco-servicos'),
    bradescoDistribuidora: v('bp-bradesco-distribuidora'),
  };
  const sf = {};
  FORNECEDORES_LISTA.forEach(f => { sf[f.toLowerCase()] = v('bp-forn-' + f.toLowerCase()); });

  const { items: estoqueUsados } = _bpListaItens('bp-estoque-usados-list');
  const { items: estoqueNovos  } = _bpListaItens('bp-estoque-novos-list');
  const { items: patrimonio    } = _bpListaItens('bp-patrimonio-list');

  const cr = { mes1: v('bp-receber-1'), mes2: v('bp-receber-2'), mes3: v('bp-receber-3') };
  const cp = { mes1: v('bp-pagar-1'),   mes2: v('bp-pagar-2'),   mes3: v('bp-pagar-3') };
  const vendasPendentes = v('bp-vendas-pendentes');

  const balanco = {
    id: mesAno, mesAno,
    contasBancarias: cb,
    saldoFornecedores: sf,
    estoqueUsados, estoqueNovos, patrimonio,
    contasReceber: cr, contasPagar: cp, vendasPendentes,
    dataSalvo: new Date().toISOString(),
  };

  try {
    await Storage.saveBalanco(balanco);
    _balancoAtual = balanco;
    mostrarToast('Balanço salvo com sucesso!', 'success');
    const btnEditar   = document.getElementById('bp-btn-editar');
    const btnImprimir = document.getElementById('bp-btn-imprimir');
    const statusMsg   = document.getElementById('bp-status-msg');
    if (btnEditar)   btnEditar.style.display   = '';
    if (btnImprimir) btnImprimir.style.display = '';
    if (statusMsg)   statusMsg.textContent     = `Balanço de ${_relMesTexto(mesAno)} salvo.`;
    _renderizarVisualizacaoBalanco(balanco);
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

function editarBalanco() {
  if (!_balancoAtual) { mostrarToast('Nenhum balanço carregado.', 'warning'); return; }
  abrirFormBalanco(_balancoAtual);
}

function imprimirBalancoAtual() {
  if (!_balancoAtual) { mostrarToast('Nenhum balanço carregado.', 'warning'); return; }
  _renderizarVisualizacaoBalanco(_balancoAtual);
  setTimeout(() => window.print(), 150);
}

function _renderizarVisualizacaoBalanco(d) {
  const mesAno    = d.mesAno;
  const tituloMes = _relMesTexto(mesAno).toUpperCase();
  const proxMeses = _bpProxMeses(mesAno);
  const cb = d.contasBancarias   || {};
  const sf = d.saldoFornecedores || {};
  const cr = d.contasReceber     || {};
  const cp = d.contasPagar       || {};

  const totalContas   = (cb.sicoob || 0) + (cb.bradescoServicos || 0) + (cb.bradescoDistribuidora || 0);
  const totalForn     = FORNECEDORES_LISTA.reduce((s, f) => s + (sf[f.toLowerCase()] || 0), 0);
  const totUsados     = (d.estoqueUsados || []).reduce((s, i) => s + (Number(i.valor) || 0), 0);
  const totNovos      = (d.estoqueNovos  || []).reduce((s, i) => s + (Number(i.valor) || 0), 0);
  const totalEstoque  = totUsados + totNovos;
  const totPatrim     = (d.patrimonio    || []).reduce((s, i) => s + (Number(i.valor) || 0), 0);
  const totalReceber  = (cr.mes1 || 0) + (cr.mes2 || 0) + (cr.mes3 || 0);
  const totalPagar    = (cp.mes1 || 0) + (cp.mes2 || 0) + (cp.mes3 || 0);
  const vendPendentes = d.vendasPendentes || 0;
  const totalAtivos   = totalContas + totalForn + totalEstoque + totPatrim + totalReceber;
  const totalPassivos = totalPagar + vendPendentes;
  const pl            = totalAtivos - totalPassivos;
  const plCor         = pl >= 0 ? 'var(--accent-dark)' : 'var(--danger)';

  const itemRows = (items) => (items || []).filter(i => i.descricao || i.valor)
    .map(i => `<div class="bp-view-item"><span>${esc(i.descricao || '—')}</span><span>${formatarMoeda(Number(i.valor) || 0)}</span></div>`)
    .join('') || '<div class="bp-view-item bp-view-empty"><span>—</span><span>R$ 0,00</span></div>';

  document.getElementById('rel-output').innerHTML = `
    <div class="rel-container bp-view">
      <div class="rel-title">BALANÇO PATRIMONIAL — RCM DISTRIBUIDORA — ${tituloMes}</div>

      <div class="rel-actions no-print" style="display:flex;gap:8px;justify-content:flex-end;margin-bottom:16px">
        <button class="btn-secondary" onclick="abrirFormBalanco(_balancoAtual)">Editar</button>
        <button class="btn-primary" onclick="window.print()">Imprimir PDF</button>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">1 — SALDO DAS CONTAS BANCÁRIAS</div>
        <div class="bp-view-item"><span>Sicoob</span><span>${formatarMoeda(cb.sicoob || 0)}</span></div>
        <div class="bp-view-item"><span>Bradesco Serviços</span><span>${formatarMoeda(cb.bradescoServicos || 0)}</span></div>
        <div class="bp-view-item"><span>Bradesco Distribuidora</span><span>${formatarMoeda(cb.bradescoDistribuidora || 0)}</span></div>
        <div class="bp-total-view"><span>Total</span><strong>${formatarMoeda(totalContas)}</strong></div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">2 — SALDO NOS FORNECEDORES</div>
        ${FORNECEDORES_LISTA.map(f => `<div class="bp-view-item"><span>${esc(f)}</span><span>${formatarMoeda(sf[f.toLowerCase()] || 0)}</span></div>`).join('')}
        <div class="bp-total-view"><span>Total</span><strong>${formatarMoeda(totalForn)}</strong></div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">3 — ESTOQUE</div>
        <div class="bp-subsection-title">Estoque de Usados</div>
        ${itemRows(d.estoqueUsados)}
        <div class="bp-subtotal-view"><span>Subtotal Usados</span><span>${formatarMoeda(totUsados)}</span></div>
        <div class="bp-subsection-title" style="margin-top:14px">Estoque de Novos</div>
        ${itemRows(d.estoqueNovos)}
        <div class="bp-subtotal-view"><span>Subtotal Novos</span><span>${formatarMoeda(totNovos)}</span></div>
        <div class="bp-total-view"><span>Total Estoque</span><strong>${formatarMoeda(totalEstoque)}</strong></div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">4 — PATRIMÔNIO</div>
        ${itemRows(d.patrimonio)}
        <div class="bp-total-view"><span>Total Patrimônio</span><strong>${formatarMoeda(totPatrim)}</strong></div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">5 — CONTAS A RECEBER</div>
        <div class="bp-view-item"><span>${proxMeses[0]}</span><span>${formatarMoeda(cr.mes1 || 0)}</span></div>
        <div class="bp-view-item"><span>${proxMeses[1]}</span><span>${formatarMoeda(cr.mes2 || 0)}</span></div>
        <div class="bp-view-item"><span>${proxMeses[2]}</span><span>${formatarMoeda(cr.mes3 || 0)}</span></div>
        <div class="bp-total-view"><span>Total</span><strong>${formatarMoeda(totalReceber)}</strong></div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">6 — CONTAS A PAGAR</div>
        <div class="bp-view-item"><span>${proxMeses[0]}</span><span>${formatarMoeda(cp.mes1 || 0)}</span></div>
        <div class="bp-view-item"><span>${proxMeses[1]}</span><span>${formatarMoeda(cp.mes2 || 0)}</span></div>
        <div class="bp-view-item"><span>${proxMeses[2]}</span><span>${formatarMoeda(cp.mes3 || 0)}</span></div>
        <div class="bp-total-view"><span>Total</span><strong>${formatarMoeda(totalPagar)}</strong></div>
      </div>

      <div class="bp-section">
        <div class="bp-section-title">7 — VENDAS PENDENTES DE ENTREGA</div>
        <div class="bp-view-item"><span>Valor total vendido ainda não entregue</span><span>${formatarMoeda(vendPendentes)}</span></div>
      </div>

      <div class="bp-section bp-resumo-final">
        <div class="bp-section-title">RESUMO DO BALANÇO</div>

        <div class="bp-resumo-bloco-title">ATIVOS</div>
        <div class="bp-resumo-detail"><span>Contas Bancárias</span><span>${formatarMoeda(totalContas)}</span></div>
        <div class="bp-resumo-detail"><span>Fornecedores</span><span>${formatarMoeda(totalForn)}</span></div>
        <div class="bp-resumo-detail"><span>Estoque</span><span>${formatarMoeda(totalEstoque)}</span></div>
        <div class="bp-resumo-detail"><span>Patrimônio</span><span>${formatarMoeda(totPatrim)}</span></div>
        <div class="bp-resumo-detail"><span>Contas a Receber</span><span>${formatarMoeda(totalReceber)}</span></div>
        <div class="bp-resumo-row"><span>= TOTAL ATIVOS</span><strong>${formatarMoeda(totalAtivos)}</strong></div>

        <div class="bp-resumo-bloco-title" style="margin-top:14px">PASSIVOS</div>
        <div class="bp-resumo-detail"><span>Contas a Pagar</span><span>${formatarMoeda(totalPagar)}</span></div>
        <div class="bp-resumo-detail"><span>Vendas Pendentes de Entrega</span><span>${formatarMoeda(vendPendentes)}</span></div>
        <div class="bp-resumo-row"><span>= TOTAL PASSIVOS</span><strong>${formatarMoeda(totalPassivos)}</strong></div>

        <div class="bp-resumo-row bp-resumo-pl-view" style="border-top:2px solid var(--border-dark);margin-top:14px;padding-top:14px">
          <span>PATRIMÔNIO LÍQUIDO</span>
          <strong style="font-size:22px;color:${plCor}">${formatarMoeda(pl)}</strong>
        </div>
      </div>

      <div class="rel-actions no-print" style="display:flex;gap:8px;justify-content:flex-end;margin-top:20px">
        <button class="btn-secondary" onclick="abrirFormBalanco(_balancoAtual)">Editar</button>
        <button class="btn-primary" onclick="window.print()">Imprimir PDF</button>
      </div>
    </div>`;
}

// ═══════════════════════════════════════════════════════════
// FORNECEDORES
// ═══════════════════════════════════════════════════════════

function calcularSaldoFornecedor(fornecedor) {
  const items = Storage.getFornecedores().filter(i => i.fornecedor === fornecedor);
  const pagamentos  = items.filter(i => i.tipo === 'pagamento').reduce((s, i) => s + (Number(i.valorConsiderado) || 0), 0);
  const abatimentos = items.filter(i => i.tipo === 'abatimento').reduce((s, i) => s + (Number(i.valorAbatimento) || 0), 0);
  return pagamentos - abatimentos;
}

function renderizarFornecedores() {
  _renderizarSaldoCardsForn();
  _renderizarFornPanel(fornecedorAtivoTab);
}

function _renderizarSaldoCardsForn() {
  const container = document.getElementById('forn-saldo-cards');
  if (!container) return;
  let totalGeral = 0;
  let html = FORNECEDORES_LISTA.map(f => {
    const saldo = calcularSaldoFornecedor(f);
    totalGeral += saldo;
    const cor = saldo >= 0 ? 'forn-card-positivo' : 'forn-card-negativo';
    return `<div class="forn-saldo-card ${cor}" onclick="ativarFornTab('${esc(f)}')">
      <div class="forn-saldo-nome">${esc(f)}</div>
      <div class="forn-saldo-valor">${formatarMoeda(saldo)}</div>
    </div>`;
  }).join('');
  const corTotal = totalGeral >= 0 ? 'forn-card-positivo' : 'forn-card-negativo';
  html += `<div class="forn-saldo-card forn-card-total ${corTotal}">
    <div class="forn-saldo-nome">&#931; Total Geral</div>
    <div class="forn-saldo-valor">${formatarMoeda(totalGeral)}</div>
  </div>`;
  container.innerHTML = html;
}

function ativarFornTab(fornecedor) {
  fornecedorAtivoTab = fornecedor;
  document.querySelectorAll('.forn-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.forn === fornecedor);
  });
  _renderizarFornPanel(fornecedor);
  _renderizarSaldoCardsForn();
}

function _renderizarFornPanel(fornecedor) {
  const container = document.getElementById('forn-panels-container');
  if (!container) return;

  const filtro = fornFiltros[fornecedor] || { mes: '', tipo: '' };
  const todos  = Storage.getFornecedores().filter(i => i.fornecedor === fornecedor);

  let items = todos;
  if (filtro.mes) {
    items = items.filter(i => i.data && obterMesAno(i.data) === filtro.mes);
  }
  if (filtro.tipo) {
    items = items.filter(i => i.tipo === filtro.tipo);
  }

  const sk = 'forn_' + fornecedor;
  if (!sortState[sk]) sortState[sk] = { col: 'data', dir: 'desc' };
  items = sortarArray(items, sk, (item, col) => {
    if (col === 'data')           return item.data || '';
    if (col === 'tipo')           return item.tipo || '';
    if (col === 'cliente')        return (item.cliente || '').toLowerCase();
    if (col === 'formaPagamento') return (item.formaPagamento || '').toLowerCase();
    if (col === 'valorPago')      return item.tipo === 'pagamento' ? (Number(item.valorPago) || 0) : -(Number(item.valorAbatimento) || 0);
    if (col === 'valorConsiderado') return item.tipo === 'pagamento' ? (Number(item.valorConsiderado) || 0) : -(Number(item.valorAbatimento) || 0);
    if (col === 'observacoes')    return (item.observacoes || '').toLowerCase();
    return '';
  });

  // Opções de mês a partir dos dados do fornecedor
  const mesesSet = new Set();
  todos.forEach(i => { if (i.data) mesesSet.add(obterMesAno(i.data)); });
  const mesesArr = Array.from(mesesSet).sort((a, b) => {
    const [ma, ya] = a.split('/'), [mb, yb] = b.split('/');
    return (`${yb}-${mb}`).localeCompare(`${ya}-${ma}`);
  });
  const mesesOpts = `<option value="">Todos os meses</option>` +
    mesesArr.map(m => `<option value="${esc(m)}" ${filtro.mes === m ? 'selected' : ''}>${esc(nomeMes(m))}</option>`).join('');

  const saldo    = calcularSaldoFornecedor(fornecedor);
  const corSaldo = saldo >= 0 ? 'color:#16a34a;font-weight:800' : 'color:#dc2626;font-weight:800';

  const thS = (col, label) => {
    const s = sortState[sk];
    const cls = s.col === col ? (s.dir === 'asc' ? 'sortable sort-asc' : 'sortable sort-desc') : 'sortable';
    return `<th class="${cls}" onclick="sortarFornecedor('${esc(fornecedor)}','${col}')">${label}</th>`;
  };

  const rows = items.map(item => {
    const isPag = item.tipo === 'pagamento';
    if (isPag) {
      return `<tr class="forn-row-pagamento">
        <td data-label="Data">${item.data ? formatarData(item.data) : '—'}</td>
        <td data-label="Tipo"><span class="forn-badge-pag">Pagamento</span></td>
        <td data-label="Cliente">${esc(item.cliente || '—')}</td>
        <td data-label="Forma Pag.">${esc(item.formaPagamento || '—')}</td>
        <td data-label="Valor Pago">${formatarMoeda(Number(item.valorPago) || 0)}</td>
        <td data-label="Considerado">${formatarMoeda(Number(item.valorConsiderado) || 0)}</td>
        <td data-label="Observações" class="forn-obs-cell">${esc(item.observacoes || '—')}</td>
        <td class="acoes">
          <button class="btn-icon btn-edit"   onclick="editarFornPagamento('${item.id}')"  title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
          <button class="btn-icon btn-danger" onclick="deletarFornItem('${item.id}')"      title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
        </td>
      </tr>`;
    } else {
      return `<tr class="forn-row-abatimento">
        <td data-label="Data">${item.data ? formatarData(item.data) : '—'}</td>
        <td data-label="Tipo"><span class="forn-badge-abt">Abatimento</span></td>
        <td data-label="Cliente">—</td>
        <td data-label="Forma Pag.">—</td>
        <td data-label="Valor Pago">—</td>
        <td data-label="Considerado" class="forn-val-negativo">-${formatarMoeda(Number(item.valorAbatimento) || 0)}</td>
        <td data-label="Observações" class="forn-obs-cell">${esc(item.observacoes || '—')}</td>
        <td class="acoes">
          <button class="btn-icon btn-edit"   onclick="editarFornAbatimento('${item.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
          <button class="btn-icon btn-danger" onclick="deletarFornItem('${item.id}')"      title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
        </td>
      </tr>`;
    }
  }).join('');

  const emptyRow = items.length === 0
    ? `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px">Nenhum lançamento encontrado.</td></tr>`
    : '';

  container.innerHTML = `
    <div class="forn-panel-actions">
      <button class="btn-primary"   onclick="abrirModalFornPagamento('${esc(fornecedor)}')">&#43; Novo Pagamento</button>
      <button class="btn-forn-abt"  onclick="abrirModalFornAbatimento('${esc(fornecedor)}')">&#43; Novo Abatimento</button>
    </div>

    <div class="filters-bar">
      <div class="filter-group">
        <label>Mês/Ano</label>
        <select onchange="filtrarFornecedor('${esc(fornecedor)}','mes',this.value)">${mesesOpts}</select>
      </div>
      <div class="filter-group">
        <label>Tipo</label>
        <select onchange="filtrarFornecedor('${esc(fornecedor)}','tipo',this.value)">
          <option value=""          ${filtro.tipo === ''           ? 'selected' : ''}>Todos</option>
          <option value="pagamento" ${filtro.tipo === 'pagamento'  ? 'selected' : ''}>Pagamento</option>
          <option value="abatimento"${filtro.tipo === 'abatimento' ? 'selected' : ''}>Abatimento</option>
        </select>
      </div>
      <button class="btn-secondary" onclick="limparFiltrosForn('${esc(fornecedor)}')">&#10005; Limpar</button>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            ${thS('data','Data')}
            ${thS('tipo','Tipo')}
            ${thS('cliente','Cliente')}
            ${thS('formaPagamento','Forma de Pagamento')}
            ${thS('valorPago','Valor Pago')}
            ${thS('valorConsiderado','Valor Considerado')}
            ${thS('observacoes','Observações')}
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>${rows || emptyRow}</tbody>
        <tfoot>
          <tr class="forn-tfoot-row">
            <td colspan="5" style="text-align:right;padding:10px 12px;font-weight:700">Saldo Acumulado</td>
            <td style="padding:10px 12px;${corSaldo}">${formatarMoeda(saldo)}</td>
            <td colspan="2"></td>
          </tr>
        </tfoot>
      </table>
    </div>`;
}

function sortarFornecedor(fornecedor, col) {
  const sk = 'forn_' + fornecedor;
  if (!sortState[sk]) sortState[sk] = { col: null, dir: 'asc' };
  if (sortState[sk].col === col) {
    sortState[sk].dir = sortState[sk].dir === 'asc' ? 'desc' : 'asc';
  } else {
    sortState[sk].col = col;
    sortState[sk].dir = 'asc';
  }
  _renderizarFornPanel(fornecedor);
}

function filtrarFornecedor(fornecedor, campo, valor) {
  if (!fornFiltros[fornecedor]) fornFiltros[fornecedor] = { mes: '', tipo: '' };
  fornFiltros[fornecedor][campo] = valor;
  _renderizarFornPanel(fornecedor);
}

function limparFiltrosForn(fornecedor) {
  fornFiltros[fornecedor] = { mes: '', tipo: '' };
  _renderizarFornPanel(fornecedor);
}

// ── Modal de Pagamento ────────────────────────────────────

function abrirModalFornPagamento(fornecedor, id) {
  document.getElementById('forn-pag-fornecedor').value = fornecedor;
  if (id) {
    const item = Storage.getFornecedores().find(x => x.id === id);
    if (!item) return;
    document.getElementById('forn-pag-id').value = id;
    document.getElementById('modal-forn-pag-title').textContent = 'Editar Pagamento — ' + fornecedor;
    setVal('forn-pag-data',               item.data            || '');
    setVal('forn-pag-cliente',            item.cliente         || '');
    setVal('forn-pag-forma',              item.formaPagamento   || '');
    setVal('forn-pag-valor-pago',         item.valorPago        != null ? formatarMoedaInput(item.valorPago)        : '');
    setVal('forn-pag-valor-considerado',  item.valorConsiderado != null ? formatarMoedaInput(item.valorConsiderado) : '');
    setVal('forn-pag-obs',                item.observacoes      || '');
  } else {
    document.getElementById('forn-pag-id').value = '';
    document.getElementById('modal-forn-pag-title').textContent = '+ Novo Pagamento — ' + fornecedor;
    ['forn-pag-data','forn-pag-cliente','forn-pag-forma','forn-pag-valor-pago','forn-pag-valor-considerado','forn-pag-obs']
      .forEach(id => setVal(id, ''));
    setVal('forn-pag-data', RCM.hoje());
  }
  document.getElementById('modal-forn-pagamento').style.display = 'flex';
}

function fecharModalFornPagamento() {
  document.getElementById('modal-forn-pagamento').style.display = 'none';
}

async function salvarFornPagamento() {
  const id         = getVal('forn-pag-id');
  const fornecedor = getVal('forn-pag-fornecedor');
  const data       = getVal('forn-pag-data');
  const cliente    = getVal('forn-pag-cliente').trim();
  const forma      = getVal('forn-pag-forma');
  const vpStr      = getVal('forn-pag-valor-pago');
  const vcStr      = getVal('forn-pag-valor-considerado');
  const obs        = getVal('forn-pag-obs').trim();

  if (!data)    { mostrarToast('Informe a data.', 'warning'); return; }
  if (!cliente) { mostrarToast('Informe o cliente.', 'warning'); return; }
  if (!forma)   { mostrarToast('Selecione a forma de pagamento.', 'warning'); return; }
  if (!vpStr)   { mostrarToast('Informe o valor pago.', 'warning'); return; }
  if (!vcStr)   { mostrarToast('Informe o valor considerado.', 'warning'); return; }

  const valorPago        = parseBR(vpStr);
  const valorConsiderado = parseBR(vcStr);
  if (valorPago <= 0)        { mostrarToast('Valor pago inválido.', 'warning'); return; }
  if (valorConsiderado <= 0) { mostrarToast('Valor considerado inválido.', 'warning'); return; }

  try {
    if (id) {
      await Storage.updateFornecedor(id, { data, cliente, formaPagamento: forma, valorPago, valorConsiderado, observacoes: obs });
      mostrarToast('Pagamento atualizado!', 'success');
    } else {
      await Storage.saveFornecedor({ id: Storage.generateId(), fornecedor, tipo: 'pagamento', data, cliente, formaPagamento: forma, valorPago, valorConsiderado, observacoes: obs, dataCriacao: new Date().toISOString() });
      mostrarToast('Pagamento salvo!', 'success');
    }
    fecharModalFornPagamento();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

function editarFornPagamento(id) {
  const item = Storage.getFornecedores().find(x => x.id === id);
  if (item) abrirModalFornPagamento(item.fornecedor, id);
}

// ── Modal de Abatimento ───────────────────────────────────

function abrirModalFornAbatimento(fornecedor, id) {
  document.getElementById('forn-abt-fornecedor').value = fornecedor;
  if (id) {
    const item = Storage.getFornecedores().find(x => x.id === id);
    if (!item) return;
    document.getElementById('forn-abt-id').value = id;
    document.getElementById('modal-forn-abt-title').textContent = 'Editar Abatimento — ' + fornecedor;
    setVal('forn-abt-data',  item.data           || '');
    setVal('forn-abt-valor', item.valorAbatimento != null ? formatarMoedaInput(item.valorAbatimento) : '');
    setVal('forn-abt-obs',   item.observacoes     || '');
  } else {
    document.getElementById('forn-abt-id').value = '';
    document.getElementById('modal-forn-abt-title').textContent = '+ Novo Abatimento — ' + fornecedor;
    ['forn-abt-data','forn-abt-valor','forn-abt-obs'].forEach(id => setVal(id, ''));
    setVal('forn-abt-data', RCM.hoje());
  }
  document.getElementById('modal-forn-abatimento').style.display = 'flex';
}

function fecharModalFornAbatimento() {
  document.getElementById('modal-forn-abatimento').style.display = 'none';
}

async function salvarFornAbatimento() {
  const id         = getVal('forn-abt-id');
  const fornecedor = getVal('forn-abt-fornecedor');
  const data       = getVal('forn-abt-data');
  const valStr     = getVal('forn-abt-valor');
  const obs        = getVal('forn-abt-obs').trim();

  if (!data)   { mostrarToast('Informe a data.', 'warning'); return; }
  if (!valStr) { mostrarToast('Informe o valor do abatimento.', 'warning'); return; }
  if (!obs)    { mostrarToast('Observações são obrigatórias — descreva o que foi abatido.', 'warning'); return; }

  const valorAbatimento = parseBR(valStr);
  if (valorAbatimento <= 0) { mostrarToast('Valor do abatimento inválido.', 'warning'); return; }

  try {
    if (id) {
      await Storage.updateFornecedor(id, { data, valorAbatimento, observacoes: obs });
      mostrarToast('Abatimento atualizado!', 'success');
    } else {
      await Storage.saveFornecedor({ id: Storage.generateId(), fornecedor, tipo: 'abatimento', data, valorAbatimento, observacoes: obs, dataCriacao: new Date().toISOString() });
      mostrarToast('Abatimento salvo!', 'success');
    }
    fecharModalFornAbatimento();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

function editarFornAbatimento(id) {
  const item = Storage.getFornecedores().find(x => x.id === id);
  if (item) abrirModalFornAbatimento(item.fornecedor, id);
}

// ── Excluir ───────────────────────────────────────────────

async function deletarFornItem(id) {
  if (!confirmar('Excluir este lançamento? Esta ação não pode ser desfeita.')) return;
  try {
    await Storage.deleteFornecedor(id);
    mostrarToast('Lançamento excluído.', 'warning');
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

// ═══════════════════════════════════════════════════════════
// MÁQUINAS — Controle de Máquinas em Serviço
// ═══════════════════════════════════════════════════════════

function _calcDiasFora(dataEnvioISO) {
  if (!dataEnvioISO) return 0;
  const envio = new Date(dataEnvioISO + 'T00:00:00');
  const hoje  = new Date();
  hoje.setHours(0, 0, 0, 0);
  return Math.max(0, Math.floor((hoje - envio) / 86400000));
}

function _calcDiasEntre(dataInicioISO, dataFimISO) {
  if (!dataInicioISO || !dataFimISO) return 0;
  const inicio = new Date(dataInicioISO + 'T00:00:00');
  const fim    = new Date(dataFimISO    + 'T00:00:00');
  return Math.max(0, Math.floor((fim - inicio) / 86400000));
}

function _badgeTipoMaq(tipo) {
  const map = {
    'Assistência': 'badge-maq-assistencia',
    'RCM':         'badge-maq-rcm',
    'Garantia':    'badge-maq-garantia',
  };
  return `<span class="badge ${map[tipo] || 'badge-auto'}">${esc(tipo)}</span>`;
}

function renderizarMaquinas() {
  const todas      = Storage.getMaquinas();
  const emServico  = todas.filter(m => !m.concluida);
  const concluidas = todas.filter(m =>  m.concluida);

  // ── Cards de resumo ──────────────────────────────────────
  setText('maq-total-servico',    emServico.length);
  setText('maq-total-assistencia', emServico.filter(m => m.tipo === 'Assistência').length);
  setText('maq-total-rcm',         emServico.filter(m => m.tipo === 'RCM').length);
  setText('maq-total-garantia',    emServico.filter(m => m.tipo === 'Garantia').length);

  if (emServico.length > 0) {
    const maisTempo = emServico.reduce((acc, m) =>
      _calcDiasFora(m.dataEnvio) > _calcDiasFora(acc.dataEnvio) ? m : acc
    );
    const dias = _calcDiasFora(maisTempo.dataEnvio);
    setText('maq-mais-tempo-dias', `${dias} dias`);
    setText('maq-mais-tempo-desc', maisTempo.descricao.length > 28
      ? maisTempo.descricao.slice(0, 26) + '…'
      : maisTempo.descricao);
  } else {
    setText('maq-mais-tempo-dias', '—');
    setText('maq-mais-tempo-desc', 'Mais tempo fora');
  }

  // ── Tabela Em Serviço ────────────────────────────────────
  const ss = sortState.maqServico;
  const emServicoSorted = ss.col
    ? [...emServico].sort((a, b) => {
        let va = ss.col === 'diasFora' ? _calcDiasFora(a.dataEnvio) : (a[ss.col] || '');
        let vb = ss.col === 'diasFora' ? _calcDiasFora(b.dataEnvio) : (b[ss.col] || '');
        if (typeof va === 'string') va = va.toLowerCase();
        if (typeof vb === 'string') vb = vb.toLowerCase();
        if (va < vb) return ss.dir === 'asc' ? -1 :  1;
        if (va > vb) return ss.dir === 'asc' ?  1 : -1;
        return 0;
      })
    : emServico;

  const tbody = document.getElementById('maquinas-servico-tbody');
  if (tbody) {
    if (emServicoSorted.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhuma máquina em serviço no momento.</td></tr>`;
    } else {
      tbody.innerHTML = emServicoSorted.map(m => {
        const dias = _calcDiasFora(m.dataEnvio);
        const dCls = dias > 30 ? 'maq-dias-alerta' : dias > 14 ? 'maq-dias-aviso' : '';
        return `<tr>
          <td>${esc(m.descricao)}</td>
          <td>${_badgeTipoMaq(m.tipo)}</td>
          <td>${esc(m.fornecedor)}</td>
          <td>${esc(m.clienteOrigem || '—')}</td>
          <td>${formatarData(m.dataEnvio)}</td>
          <td><span class="${dCls}" style="font-weight:${dCls ? 700 : 400}">${dias} dias</span></td>
          <td>
            <div class="acoes">
              <button class="btn-icon btn-info"    title="Ver detalhes" onclick="verDetalhesMaquina('${m.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg></button>
              <button class="btn-icon btn-warning"  title="Editar"       onclick="editarMaquina('${m.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
              <button class="btn-icon btn-success"  title="Concluído"    onclick="abrirModalConcluirMaquina('${m.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></button>
            </div>
          </td>
        </tr>`;
      }).join('');
    }
  }

  aplicarSortHeader('maquinas-servico-table', 'maqServico');

  // ── Tabela Concluídas ────────────────────────────────────
  const de         = document.getElementById('maq-filtro-de')?.value || '';
  const ate        = document.getElementById('maq-filtro-ate')?.value || '';
  const fornFiltro = document.getElementById('maq-filtro-fornecedor')?.value || '';

  let filtradas = concluidas;
  if (de)         filtradas = filtradas.filter(m => (m.dataRetorno || '') >= de);
  if (ate)        filtradas = filtradas.filter(m => (m.dataRetorno || '') <= ate);
  if (fornFiltro) filtradas = filtradas.filter(m => m.fornecedor === fornFiltro);

  const sc = sortState.maqConcluidas;
  const concluidasSorted = sc.col
    ? [...filtradas].sort((a, b) => {
        let va = sc.col === 'diasFornecedor' ? _calcDiasEntre(a.dataEnvio, a.dataRetorno) : (a[sc.col] || '');
        let vb = sc.col === 'diasFornecedor' ? _calcDiasEntre(b.dataEnvio, b.dataRetorno) : (b[sc.col] || '');
        if (typeof va === 'string') va = va.toLowerCase();
        if (typeof vb === 'string') vb = vb.toLowerCase();
        if (va < vb) return sc.dir === 'asc' ? -1 :  1;
        if (va > vb) return sc.dir === 'asc' ?  1 : -1;
        return 0;
      })
    : filtradas;

  const tbodyC = document.getElementById('maquinas-concluidas-tbody');
  if (tbodyC) {
    if (concluidasSorted.length === 0) {
      tbodyC.innerHTML = `<tr><td colspan="8" class="empty-state">Nenhuma máquina concluída.</td></tr>`;
    } else {
      tbodyC.innerHTML = concluidasSorted.map(m => {
        const diasForn = _calcDiasEntre(m.dataEnvio, m.dataRetorno);
        return `<tr>
          <td>${esc(m.descricao)}</td>
          <td>${_badgeTipoMaq(m.tipo)}</td>
          <td>${esc(m.fornecedor)}</td>
          <td>${esc(m.clienteOrigem || '—')}</td>
          <td>${formatarData(m.dataEnvio)}</td>
          <td>${formatarData(m.dataRetorno)}</td>
          <td>${diasForn} dias</td>
          <td>
            <div class="acoes">
              <button class="btn-icon btn-info"    title="Ver detalhes" onclick="verDetalhesMaquina('${m.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg></button>
              <button class="btn-icon btn-warning"  title="Reabrir"      onclick="reabrirMaquina('${m.id}')">&#8634;</button>
              <button class="btn-icon btn-danger"   title="Excluir"      onclick="deletarMaquina('${m.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
            </div>
          </td>
        </tr>`;
      }).join('');
    }
  }

  aplicarSortHeader('maquinas-concluidas-table', 'maqConcluidas');
}

// ── Modal Nova / Editar ──────────────────────────────────

let _maqFotoBase64 = null;

function abrirModalNovaMaquina() {
  document.getElementById('modal-maquina-title').textContent = '+ Nova Máquina';
  document.getElementById('maq-edit-id').value        = '';
  document.getElementById('maq-descricao').value      = '';
  document.getElementById('maq-tipo').value           = '';
  document.getElementById('maq-fornecedor').value     = '';
  document.getElementById('maq-cliente-origem').value = '';
  document.getElementById('maq-data-envio').value     = '';
  document.getElementById('maq-custo-servico').value  = '';
  document.getElementById('maq-valor-cobrado').value  = '';
  document.getElementById('maq-observacoes').value    = '';
  document.getElementById('maq-foto-input').value     = '';
  document.getElementById('maq-foto-preview').style.display = 'none';
  document.getElementById('maq-edit-anotacoes-section').innerHTML = '';
  _maqFotoBase64 = null;
  document.getElementById('modal-nova-maquina').style.display = 'flex';
}

function fecharModalNovaMaquina() {
  document.getElementById('modal-nova-maquina').style.display = 'none';
}

function previewFotoMaquina(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const MAX = 900;
      let w = img.width, h = img.height;
      if (w > MAX || h > MAX) {
        if (w > h) { h = Math.round(h * MAX / w); w = MAX; }
        else       { w = Math.round(w * MAX / h); h = MAX; }
      }
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      _maqFotoBase64 = canvas.toDataURL('image/jpeg', 0.75);
      document.getElementById('maq-foto-img').src = _maqFotoBase64;
      document.getElementById('maq-foto-preview').style.display = 'block';
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

async function salvarMaquina() {
  const id            = getVal('maq-edit-id');
  const descricao     = getVal('maq-descricao').trim();
  const tipo          = getVal('maq-tipo');
  const fornecedor    = getVal('maq-fornecedor');
  const clienteOrigem = getVal('maq-cliente-origem').trim();
  const dataEnvio     = getVal('maq-data-envio');
  const custoServico  = parseBR(getVal('maq-custo-servico'))  || null;
  const valorCobrado  = parseBR(getVal('maq-valor-cobrado'))  || null;
  const observacoes   = getVal('maq-observacoes').trim();

  if (!descricao)  { mostrarToast('Informe a descrição da máquina.', 'warning'); document.getElementById('maq-descricao')?.focus(); return; }
  if (!tipo)       { mostrarToast('Selecione o tipo.', 'warning'); return; }
  if (!fornecedor) { mostrarToast('Selecione o fornecedor.', 'warning'); return; }
  if (!dataEnvio)  { mostrarToast('Informe a data de envio.', 'warning'); return; }

  const isEdicao = !!id;

  try {
    if (isEdicao) {
      const existente = Storage.getMaquinas().find(m => m.id === id);
      const updates = {
        descricao, tipo, fornecedor,
        clienteOrigem: clienteOrigem || '',
        dataEnvio, custoServico, valorCobrado,
        observacoes: observacoes || '',
      };
      if (_maqFotoBase64) updates.foto = _maqFotoBase64;
      await Storage.saveMaquina({ ...existente, ...updates });
      mostrarToast('Máquina atualizada!', 'success');
    } else {
      await Storage.saveMaquina({
        id: Storage.generateId(),
        descricao, tipo, fornecedor,
        clienteOrigem: clienteOrigem || '',
        dataEnvio, custoServico, valorCobrado,
        observacoes: observacoes || '',
        foto: _maqFotoBase64 || null,
        anotacoes: [],
        concluida: false,
        dataRetorno: '',
        dataCriacao: new Date().toISOString(),
      });
      mostrarToast('Máquina cadastrada!', 'success');
    }
    fecharModalNovaMaquina();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

// ── Modal Detalhes ───────────────────────────────────────

function verDetalhesMaquina(id) {
  const m = Storage.getMaquinas().find(x => x.id === id);
  if (!m) return;

  const dias = m.concluida
    ? _calcDiasEntre(m.dataEnvio, m.dataRetorno)
    : _calcDiasFora(m.dataEnvio);

  const body = document.getElementById('modal-detalhes-maquina-body');
  const footer = document.getElementById('modal-detalhes-maquina-footer');
  if (!body || !footer) return;

  body.innerHTML = `
    ${m.foto ? `<div style="text-align:center;margin-bottom:18px"><img src="${m.foto}" alt="Foto" style="max-width:100%;max-height:300px;border-radius:10px;border:1px solid var(--border);object-fit:contain"></div>` : ''}
    <div class="modal-info-grid">
      <div class="info-item">
        <span class="info-label">Descrição</span>
        <span class="info-value">${esc(m.descricao)}</span>
      </div>
      <div class="info-item">
        <span class="info-label">Tipo</span>
        <span class="info-value">${_badgeTipoMaq(m.tipo)}</span>
      </div>
      <div class="info-item">
        <span class="info-label">Fornecedor</span>
        <span class="info-value">${esc(m.fornecedor)}</span>
      </div>
      <div class="info-item">
        <span class="info-label">Cliente de Origem</span>
        <span class="info-value">${esc(m.clienteOrigem || '—')}</span>
      </div>
      <div class="info-item">
        <span class="info-label">Data de Envio</span>
        <span class="info-value">${formatarData(m.dataEnvio)}</span>
      </div>
      ${m.concluida ? `
      <div class="info-item">
        <span class="info-label">Data de Retorno</span>
        <span class="info-value">${formatarData(m.dataRetorno)}</span>
      </div>
      <div class="info-item">
        <span class="info-label">Dias no Fornecedor</span>
        <span class="info-value valor-destaque">${dias} dias</span>
      </div>` : `
      <div class="info-item">
        <span class="info-label">Dias Fora</span>
        <span class="info-value ${dias > 30 ? 'maq-dias-alerta' : dias > 14 ? 'maq-dias-aviso' : ''}" style="font-size:18px;font-weight:800">${dias} dias</span>
      </div>`}
      <div class="info-item">
        <span class="info-label">Status</span>
        <span class="info-value">${m.concluida ? '<span class="badge badge-entregue">Concluída</span>' : '<span class="badge badge-aberto">Em Serviço</span>'}</span>
      </div>
      ${m.custoServico ? `
      <div class="info-item">
        <span class="info-label">Custo do Serviço</span>
        <span class="info-value" style="color:var(--danger-dark);font-weight:700">${formatarMoeda(m.custoServico)}</span>
      </div>` : ''}
      ${m.valorCobrado ? `
      <div class="info-item">
        <span class="info-label">Valor Cobrado do Cliente</span>
        <span class="info-value" style="color:var(--accent-dark);font-weight:700">${formatarMoeda(m.valorCobrado)}</span>
      </div>` : ''}
    </div>
    ${m.observacoes ? `<div style="margin-top:14px"><span class="info-label">Observações</span><div style="margin-top:4px;font-size:13px;color:var(--text);background:#f8fafc;padding:10px;border-radius:6px;border:1px solid var(--border)">${esc(m.observacoes)}</div></div>` : ''}

    <div class="subtarefas-secao" style="margin-top:20px">
      <div class="subtarefas-header">
        <span class="subtarefas-titulo">Anotações</span>
        <span class="subtarefas-contador" id="maq-anotacoes-contador-${m.id}">${(m.anotacoes||[]).length > 0 ? (m.anotacoes.length) + ' anotaç' + (m.anotacoes.length===1?'ão':'ões') : ''}</span>
      </div>
      <div class="subtarefas-add-row">
        <input type="text" id="maq-anotacao-input-${m.id}" class="edit-input"
               placeholder="Ex: Cobrei o fornecedor, ficou de entregar amanhã..."
               onkeydown="if(event.key==='Enter'){adicionarAnotacaoMaquina('${m.id}');event.preventDefault()}">
        <button class="btn-secondary" onclick="adicionarAnotacaoMaquina('${m.id}')">&#43; Adicionar</button>
      </div>
      <div id="maq-anotacoes-lista-${m.id}" class="crm-historico-lista">
        ${_renderAnotacoesMaq(m.anotacoes || [])}
      </div>
    </div>
  `;

  footer.innerHTML = `
    ${!m.concluida ? `<button class="btn-warning btn-icon" onclick="fecharModalDetalhesMaquina();editarMaquina('${m.id}')">Editar</button>` : ''}
    <button class="btn-secondary" onclick="fecharModalDetalhesMaquina()">Fechar</button>
  `;

  document.getElementById('modal-detalhes-maquina').style.display = 'flex';
  setTimeout(() => document.getElementById(`maq-anotacao-input-${m.id}`)?.focus(), 80);
}

function fecharModalDetalhesMaquina() {
  document.getElementById('modal-detalhes-maquina').style.display = 'none';
}

function _renderAnotacoesMaq(anotacoes) {
  if (!anotacoes || anotacoes.length === 0) {
    return '<p class="sub-vazio" style="margin-top:8px">Nenhuma anotação ainda.</p>';
  }
  return [...anotacoes].reverse().map(a => `
    <div class="crm-historico-item">
      <div class="crm-historico-data">${_formatarDataHoraCRM(a.data)}</div>
      <div class="crm-historico-texto">${esc(a.texto)}</div>
    </div>`).join('');
}

async function adicionarAnotacaoMaquina(maquinaId) {
  const input = document.getElementById(`maq-anotacao-input-${maquinaId}`);
  const texto = input?.value?.trim();
  if (!texto) { input?.focus(); return; }

  const m = Storage.getMaquinas().find(x => x.id === maquinaId);
  if (!m) return;

  const novaAnotacao = { id: Storage.generateId(), texto, data: new Date().toISOString() };
  const anotacoesAtualizadas = [...(m.anotacoes || []), novaAnotacao];

  try {
    await Storage.saveMaquina({ ...m, anotacoes: anotacoesAtualizadas });
    input.value = '';

    // Atualiza a lista inline sem fechar o modal
    const lista = document.getElementById(`maq-anotacoes-lista-${maquinaId}`);
    if (lista) lista.innerHTML = _renderAnotacoesMaq(anotacoesAtualizadas);
    const contador = document.getElementById(`maq-anotacoes-contador-${maquinaId}`);
    if (contador) contador.textContent = anotacoesAtualizadas.length + ' anotaç' + (anotacoesAtualizadas.length === 1 ? 'ão' : 'ões');
    input.focus();
  } catch (e) {
    mostrarToast('Erro ao salvar anotação: ' + e.message, 'error');
  }
}

// ── Editar ───────────────────────────────────────────────

function editarMaquina(id) {
  const m = Storage.getMaquinas().find(x => x.id === id);
  if (!m) return;

  document.getElementById('modal-maquina-title').textContent = 'Editar Máquina';
  setVal('maq-edit-id',        m.id);
  setVal('maq-descricao',      m.descricao || '');
  setVal('maq-tipo',           m.tipo || '');
  setVal('maq-fornecedor',     m.fornecedor || '');
  setVal('maq-cliente-origem', m.clienteOrigem || '');
  setVal('maq-data-envio',     m.dataEnvio || '');
  setVal('maq-custo-servico',  m.custoServico  ? formatarMoedaInput(m.custoServico)  : '');
  setVal('maq-valor-cobrado',  m.valorCobrado  ? formatarMoedaInput(m.valorCobrado)  : '');
  setVal('maq-observacoes',    m.observacoes || '');
  document.getElementById('maq-foto-input').value = '';
  _maqFotoBase64 = null;

  const preview = document.getElementById('maq-foto-preview');
  const img     = document.getElementById('maq-foto-img');
  if (m.foto) {
    img.src = m.foto;
    preview.style.display = 'block';
  } else {
    preview.style.display = 'none';
  }

  // Seção de anotações no modal de edição
  const anotacoesSection = document.getElementById('maq-edit-anotacoes-section');
  if (anotacoesSection) {
    const anotacoes = m.anotacoes || [];
    anotacoesSection.innerHTML = `
      <div class="subtarefas-secao">
        <div class="subtarefas-header">
          <span class="subtarefas-titulo">Anotações</span>
          <span class="subtarefas-contador" id="maq-anotacoes-contador-${m.id}">${anotacoes.length > 0 ? anotacoes.length + ' anotaç' + (anotacoes.length === 1 ? 'ão' : 'ões') : ''}</span>
        </div>
        <div class="subtarefas-add-row">
          <input type="text" id="maq-anotacao-input-${m.id}" class="edit-input"
                 placeholder="Ex: Cobrei o fornecedor, ficou de entregar amanhã..."
                 onkeydown="if(event.key==='Enter'){adicionarAnotacaoMaquina('${m.id}');event.preventDefault()}">
          <button class="btn-secondary" onclick="adicionarAnotacaoMaquina('${m.id}')">&#43; Adicionar</button>
        </div>
        <div id="maq-anotacoes-lista-${m.id}" class="crm-historico-lista" style="margin-top:8px">
          ${_renderAnotacoesMaq(anotacoes)}
        </div>
      </div>`;
  }

  document.getElementById('modal-nova-maquina').style.display = 'flex';
}

// ── Concluir ─────────────────────────────────────────────

function abrirModalConcluirMaquina(id) {
  setVal('maq-concluir-id', id);
  setVal('maq-data-retorno', RCM.hoje());
  document.getElementById('modal-concluir-maquina').style.display = 'flex';
}

function fecharModalConcluirMaquina() {
  document.getElementById('modal-concluir-maquina').style.display = 'none';
}

async function confirmarConcluirMaquina() {
  const id          = getVal('maq-concluir-id');
  const dataRetorno = getVal('maq-data-retorno');
  if (!dataRetorno) { mostrarToast('Informe a data de retorno.', 'warning'); return; }

  const m = Storage.getMaquinas().find(x => x.id === id);
  if (!m) return;

  try {
    await Storage.saveMaquina({ ...m, concluida: true, dataRetorno });
    mostrarToast('Máquina marcada como concluída!', 'success');
    fecharModalConcluirMaquina();
  } catch (e) {
    mostrarToast('Erro ao concluir: ' + e.message, 'error');
  }
}

// ── Reabrir ──────────────────────────────────────────────

async function reabrirMaquina(id) {
  if (!confirmar('Reabrir esta máquina e movê-la de volta para "Em Serviço"?')) return;
  const m = Storage.getMaquinas().find(x => x.id === id);
  if (!m) return;
  try {
    await Storage.saveMaquina({ ...m, concluida: false, dataRetorno: '' });
    mostrarToast('Máquina reaberta.', 'info');
  } catch (e) {
    mostrarToast('Erro ao reabrir: ' + e.message, 'error');
  }
}

// ── Excluir ──────────────────────────────────────────────

async function deletarMaquina(id) {
  if (!confirmar('Excluir esta máquina? Esta ação não pode ser desfeita.')) return;
  try {
    await Storage.deleteMaquina(id);
    mostrarToast('Máquina excluída.', 'warning');
  } catch (e) {
    mostrarToast('Erro ao excluir: ' + e.message, 'error');
  }
}

// ── Filtros ──────────────────────────────────────────────

function limparFiltrosMaquinas() {
  setVal('maq-filtro-de', '');
  setVal('maq-filtro-ate', '');
  setVal('maq-filtro-fornecedor', '');
  renderizarMaquinas();
}

// ── Toast notifications ───────────────────────────────────
// Quantidade de produto: só número inteiro, 1 no mínimo e sem máximo (Rodrigo, 23/12/2026). Fora disso avisa e fica a de antes.
// Não bloquear a vírgula no teclado: "1,93" viraria 193.
function lerQuantidade(campo) {
  const n = Number(campo.value);
  if (Number.isInteger(n) && n >= 1) { campo.defaultValue = String(n); return n; }
  mostrarToast('A quantidade tem que ser um número inteiro, de 1 para cima.', 'error');
  campo.value = campo.defaultValue;
  return Number(campo.defaultValue) || 0;
}

function mostrarToast(msg, tipo = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${tipo}`;
  toast.innerHTML = `<span>${msg}</span><button onclick="this.parentElement.remove()">✕</button>`;
  container.appendChild(toast);
  setTimeout(() => toast.classList.add('toast-show'), 10);
  setTimeout(() => {
    toast.classList.remove('toast-show');
    setTimeout(() => toast.remove(), 400);
  }, 4000);
}

// ═══════════════════════════════════════════════════════════
// LOCAÇÕES
// ═══════════════════════════════════════════════════════════

const TECNICOS_LOCACAO = ['Carlos', 'Leonardo', 'Luiz', 'Cássio', 'Osmildo', 'Rodrigo', 'Augusto'];
const FORMAS_PAGAMENTO_LOCACAO = ['PIX', 'Boleto', 'Transferência', 'Cartão', 'Dinheiro'];

let itensLocacaoTemp = [];
let itensLocacaoEdicaoTemp = [];
let _locacaoPdfBase64 = null;
let _locacaoPdfNome = '';

// ── Status e mensalidades (cálculo automático) ────────────

function calcularStatusLocacao(loc) {
  const hoje = RCM.hoje();
  if (loc.dataTermino && loc.dataTermino < hoje) return 'Encerrado';
  const mensalidades = gerarMensalidadesLocacao(loc);
  if (mensalidades.some(m => m.status === 'Em Atraso')) return 'Em Atraso';
  return 'Ativo';
}

function gerarMensalidadesLocacao(loc) {
  if (!loc.dataInicio) return [];
  const hoje = RCM.hoje();
  const dia  = Math.min(Math.max(parseInt(loc.diaVencimento) || 1, 1), 31);
  const fim  = (loc.dataTermino && loc.dataTermino < hoje) ? loc.dataTermino : hoje;

  const [anoIni, mesIni] = loc.dataInicio.split('-').map(Number);
  const [anoFim, mesFim] = fim.split('-').map(Number);
  if (anoIni > anoFim || (anoIni === anoFim && mesIni > mesFim)) return [];

  const meses = [];
  let ano = anoIni, mes = mesIni;
  while (ano < anoFim || (ano === anoFim && mes <= mesFim)) {
    meses.push({ ano, mes });
    mes++;
    if (mes > 12) { mes = 1; ano++; }
  }

  return meses.map(({ ano, mes }) => {
    const ultimoDia  = new Date(ano, mes, 0).getDate();
    const diaVenc    = Math.min(dia, ultimoDia);
    const vencimento = `${ano}-${String(mes).padStart(2, '0')}-${String(diaVenc).padStart(2, '0')}`;
    const mesAno     = `${String(mes).padStart(2, '0')}/${ano}`;
    const pagamento  = (loc.pagamentos || []).find(p => p.mesAno === mesAno) || null;
    let status = 'Pendente';
    if (pagamento) status = 'Pago';
    else if (vencimento < hoje) status = 'Em Atraso';
    return { mesAno, vencimento, valor: loc.valorMensal || 0, status, pagamento };
  });
}

function resumoItensLocacao(itens) {
  if (!itens || itens.length === 0) return '—';
  return itens.map(it => `${it.quantidade || 1}x ${it.descricao}`).join(', ');
}

function classeBadgeStatusLocacao(status) {
  if (status === 'Ativo')     return 'badge-locacao-ativo';
  if (status === 'Em Atraso') return 'badge-locacao-atraso';
  return 'badge-locacao-encerrado';
}

// ── Tabela principal ───────────────────────────────────────

function renderizarLocacoes() {
  const comStatus = Storage.getLocacoes().map(l => ({ loc: l, status: calcularStatusLocacao(l) }));

  const ativos        = comStatus.filter(x => x.status !== 'Encerrado');
  const receitaMensal  = ativos.reduce((s, x) => s + (x.loc.valorMensal || 0), 0);
  const emAtraso       = comStatus.filter(x => x.status === 'Em Atraso');

  let valorAtraso = 0;
  emAtraso.forEach(x => {
    gerarMensalidadesLocacao(x.loc).forEach(m => { if (m.status === 'Em Atraso') valorAtraso += m.valor; });
  });

  setText('loc-total-ativos',   ativos.length);
  setText('loc-receita-mensal', formatarMoeda(receitaMensal));
  setText('loc-total-atraso',   emAtraso.length);
  setText('loc-valor-atraso',   formatarMoeda(valorAtraso));

  const statusF = document.getElementById('loc-filter-status')?.value || '';
  const buscaF  = document.getElementById('loc-filter-busca')?.value?.toLowerCase() || '';

  let filtrado = comStatus;
  if (statusF) filtrado = filtrado.filter(x => x.status === statusF);
  if (buscaF) {
    filtrado = filtrado.filter(x =>
      (x.loc.clienteRazaoSocial || '').toLowerCase().includes(buscaF) ||
      (x.loc.numeroContrato     || '').toLowerCase().includes(buscaF)
    );
  }

  filtrado = sortarArray(filtrado, 'locacoes', (x, col) => {
    if (col === 'numeroContrato')     return x.loc.numeroContrato || '';
    if (col === 'clienteRazaoSocial') return x.loc.clienteRazaoSocial || '';
    if (col === 'cidade')             return x.loc.endereco?.cidade || '';
    if (col === 'dataInicio')         return x.loc.dataInicio || '';
    if (col === 'dataTermino')        return x.loc.dataTermino || '';
    if (col === 'valorMensal')        return x.loc.valorMensal || 0;
    if (col === 'status')             return x.status || '';
    return '';
  });

  const tbody = document.getElementById('locacoes-tbody');
  const empty = document.getElementById('locacoes-empty');
  const table = document.getElementById('locacoes-table');
  if (!tbody) return;

  aplicarSortHeader('locacoes-table', 'locacoes');

  if (filtrado.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
    tbody.innerHTML = '';
    return;
  }
  if (table) table.style.display = '';
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = filtrado.map(({ loc, status }) => `
    <tr>
      <td><span class="crm-nome-link" onclick="verLocacao('${loc.id}')">${esc(loc.numeroContrato || '—')}</span></td>
      <td>${esc(loc.clienteRazaoSocial || '—')}</td>
      <td>${esc(loc.endereco?.cidade || '—')}</td>
      <td>${formatarData(loc.dataInicio)}</td>
      <td>${loc.dataTermino ? formatarData(loc.dataTermino) : 'Indeterminado'}</td>
      <td>${esc(resumoItensLocacao(loc.itens))}</td>
      <td class="td-num"><strong>${formatarMoeda(Number(loc.valorMensal) || 0)}</strong></td>
      <td><span class="badge ${classeBadgeStatusLocacao(status)}">${esc(status)}</span></td>
      <td class="acoes">
        <button class="btn-icon btn-info"   onclick="verLocacao('${loc.id}')"     title="Ver Contrato"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg></button>
        <button class="btn-icon btn-danger" onclick="excluirLocacao('${loc.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
      </td>
    </tr>`).join('');
}

function limparFiltrosLocacoes() {
  ['loc-filter-status', 'loc-filter-busca'].forEach(id => setVal(id, ''));
  renderizarLocacoes();
}

// ── Itens alugados: lista dinâmica (novo contrato) ────────

function renderizarItensLocacaoFormulario() {
  const container = document.getElementById('loc-itens-lista');
  if (!container) return;
  if (itensLocacaoTemp.length === 0) {
    container.innerHTML = '<p class="sub-vazio">Nenhum item adicionado.</p>';
    return;
  }
  container.innerHTML = itensLocacaoTemp.map((it, idx) => `
    <div class="sub-item">
      <input type="text" class="edit-input" style="flex:2" placeholder="Descrição do item"
             value="${esc(it.descricao)}" onchange="atualizarItemLocacao(${idx},'descricao',this.value)">
      <input type="number" class="edit-input" style="flex:0 0 90px" min="1" placeholder="Qtd"
             value="${it.quantidade}" onchange="atualizarItemLocacao(${idx},'quantidade',this.value)">
      <button class="btn-icon btn-danger-sm" onclick="removerItemLocacao(${idx})" title="Remover">&#10005;</button>
    </div>`).join('');
}
function adicionarItemLocacao() {
  itensLocacaoTemp.push({ id: Storage.generateId(), descricao: '', quantidade: 1 });
  renderizarItensLocacaoFormulario();
}
function atualizarItemLocacao(idx, campo, valor) {
  if (!itensLocacaoTemp[idx]) return;
  itensLocacaoTemp[idx][campo] = campo === 'quantidade' ? (parseInt(valor) || 1) : valor;
}
function removerItemLocacao(idx) {
  itensLocacaoTemp.splice(idx, 1);
  renderizarItensLocacaoFormulario();
}

function previewPdfLocacao(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  const reader = new FileReader();
  reader.onload = (e) => {
    _locacaoPdfBase64 = e.target.result;
    _locacaoPdfNome   = file.name;
    const info = document.getElementById('loc-pdf-info');
    if (info) info.textContent = 'Arquivo selecionado: ' + file.name;
  };
  reader.readAsDataURL(file);
}

// ── Novo contrato ──────────────────────────────────────────

function abrirFormLocacao() {
  itensLocacaoTemp   = [];
  _locacaoPdfBase64  = null;
  _locacaoPdfNome    = '';
  const hoje = RCM.hoje();

  const corpo = `
    <div class="form-grid" style="background:transparent;box-shadow:none;padding:0;margin:0">
      <div class="form-group">
        <label class="edit-label">Nº do Contrato *</label>
        <input type="text" id="loc-f-numero" class="edit-input" placeholder="Ex: 0001/2026">
      </div>
      <div class="form-group">
        <label class="edit-label">Razão Social do Cliente *</label>
        <input type="text" id="loc-f-razao" class="edit-input" placeholder="Razão social">
      </div>
      <div class="form-group">
        <label class="edit-label">Nome Fantasia</label>
        <input type="text" id="loc-f-fantasia" class="edit-input" placeholder="Nome fantasia">
      </div>
      <div class="form-group">
        <label class="edit-label">CNPJ</label>
        <input type="text" id="loc-f-cnpj" class="edit-input" placeholder="00.000.000/0000-00">
      </div>
      <div class="form-group">
        <label class="edit-label">Rua</label>
        <input type="text" id="loc-f-rua" class="edit-input">
      </div>
      <div class="form-group">
        <label class="edit-label">Número</label>
        <input type="text" id="loc-f-numero-end" class="edit-input">
      </div>
      <div class="form-group">
        <label class="edit-label">Bairro</label>
        <input type="text" id="loc-f-bairro" class="edit-input">
      </div>
      <div class="form-group">
        <label class="edit-label">Cidade</label>
        <input type="text" id="loc-f-cidade" class="edit-input">
      </div>
      <div class="form-group">
        <label class="edit-label">UF</label>
        <input type="text" id="loc-f-uf" class="edit-input" maxlength="2" style="text-transform:uppercase">
      </div>
      <div class="form-group">
        <label class="edit-label">CEP</label>
        <input type="text" id="loc-f-cep" class="edit-input" placeholder="00000-000">
      </div>
      <div class="form-group">
        <label class="edit-label">Telefone</label>
        <input type="text" id="loc-f-telefone" class="edit-input" placeholder="(99) 99999-9999">
      </div>
      <div class="form-group">
        <label class="edit-label">Email</label>
        <input type="email" id="loc-f-email" class="edit-input" placeholder="email@cliente.com">
      </div>
      <div class="form-group">
        <label class="edit-label">Data de Início *</label>
        <input type="date" id="loc-f-data-inicio" class="edit-input" value="${hoje}">
      </div>
      <div class="form-group">
        <label class="edit-label">Data de Término <small style="font-weight:400;color:var(--text-muted)">(opcional)</small></label>
        <input type="date" id="loc-f-data-termino" class="edit-input">
      </div>
      <div class="form-group">
        <label class="edit-label">Dia de Vencimento</label>
        <input type="number" id="loc-f-dia-vencimento" class="edit-input" min="1" max="31" placeholder="Ex: 10">
      </div>
      <div class="form-group">
        <label class="edit-label">Valor Mensal (R$) *</label>
        <input type="text" id="loc-f-valor-mensal" class="edit-input" placeholder="Ex: 1.500,00">
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Contrato em PDF <small style="font-weight:400;color:var(--text-muted)">(opcional)</small></label>
        <input type="file" id="loc-f-pdf-input" accept="application/pdf" onchange="previewPdfLocacao(this)">
        <span id="loc-pdf-info" style="font-size:12px;color:var(--text-muted)"></span>
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Observações Gerais</label>
        <textarea id="loc-f-observacoes" class="edit-input" rows="3" style="resize:vertical;min-height:72px;font-family:inherit"></textarea>
      </div>
    </div>

    <div class="subtarefas-secao">
      <div class="subtarefas-header">
        <span class="subtarefas-titulo">Itens Alugados</span>
        <button class="btn-secondary" onclick="adicionarItemLocacao()">&#43; Adicionar Item</button>
      </div>
      <div id="loc-itens-lista" class="sub-lista"></div>
    </div>`;

  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary"   onclick="salvarNovaLocacao()">Salvar Contrato</button>`;

  abrirModal('+ Novo Contrato de Locação', corpo, rodape);
  renderizarItensLocacaoFormulario();
  setTimeout(() => document.getElementById('loc-f-numero')?.focus(), 100);
}

async function salvarNovaLocacao() {
  const numeroContrato     = getVal('loc-f-numero').trim();
  const clienteRazaoSocial = getVal('loc-f-razao').trim();
  const dataInicio         = getVal('loc-f-data-inicio');
  const valorMensal        = parseBR(getVal('loc-f-valor-mensal'));

  if (!numeroContrato)     { mostrarToast('Informe o número do contrato.', 'warning'); document.getElementById('loc-f-numero')?.focus(); return; }
  if (!clienteRazaoSocial) { mostrarToast('Informe a razão social do cliente.', 'warning'); document.getElementById('loc-f-razao')?.focus(); return; }
  if (!dataInicio)         { mostrarToast('Informe a data de início.', 'warning'); return; }
  if (!valorMensal)        { mostrarToast('Informe o valor mensal.', 'warning'); return; }

  const itens = itensLocacaoTemp
    .filter(it => (it.descricao || '').trim())
    .map(it => ({ ...it, descricao: it.descricao.trim() }));

  const locacao = {
    id: Storage.generateId(),
    numeroContrato,
    clienteRazaoSocial,
    clienteFantasia: getVal('loc-f-fantasia').trim(),
    cnpj: getVal('loc-f-cnpj').trim(),
    endereco: {
      rua:    getVal('loc-f-rua').trim(),
      numero: getVal('loc-f-numero-end').trim(),
      bairro: getVal('loc-f-bairro').trim(),
      cidade: getVal('loc-f-cidade').trim(),
      uf:     getVal('loc-f-uf').trim().toUpperCase(),
      cep:    getVal('loc-f-cep').trim(),
    },
    telefone: getVal('loc-f-telefone').trim(),
    email: getVal('loc-f-email').trim(),
    dataInicio,
    dataTermino: getVal('loc-f-data-termino'),
    diaVencimento: parseInt(getVal('loc-f-dia-vencimento')) || 1,
    valorMensal,
    itens,
    observacoes: getVal('loc-f-observacoes').trim(),
    pdfBase64: _locacaoPdfBase64 || '',
    pdfNome: _locacaoPdfNome || '',
    pagamentos: [],
    visitas: [],
    anotacoes: [],
    dataCriacao: new Date().toISOString(),
  };

  try {
    await Storage.saveLocacao(locacao);
    mostrarToast('Contrato de locação cadastrado com sucesso!', 'success');
    fecharModal();
  } catch (e) {
    mostrarToast('Erro ao salvar contrato: ' + e.message, 'error');
  }
}

// ── Ver / Editar contrato (modal) ─────────────────────────

function _renderCamposLocacao(loc) {
  return `
    <div class="form-grid" style="background:transparent;box-shadow:none;padding:0;margin:0">
      <div class="form-group">
        <label class="edit-label">Nº do Contrato *</label>
        <input type="text" id="loc-e-numero" class="edit-input" value="${esc(loc.numeroContrato || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Razão Social do Cliente *</label>
        <input type="text" id="loc-e-razao" class="edit-input" value="${esc(loc.clienteRazaoSocial || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Nome Fantasia</label>
        <input type="text" id="loc-e-fantasia" class="edit-input" value="${esc(loc.clienteFantasia || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">CNPJ</label>
        <input type="text" id="loc-e-cnpj" class="edit-input" value="${esc(loc.cnpj || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Rua</label>
        <input type="text" id="loc-e-rua" class="edit-input" value="${esc(loc.endereco?.rua || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Número</label>
        <input type="text" id="loc-e-numero-end" class="edit-input" value="${esc(loc.endereco?.numero || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Bairro</label>
        <input type="text" id="loc-e-bairro" class="edit-input" value="${esc(loc.endereco?.bairro || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Cidade</label>
        <input type="text" id="loc-e-cidade" class="edit-input" value="${esc(loc.endereco?.cidade || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">UF</label>
        <input type="text" id="loc-e-uf" class="edit-input" maxlength="2" style="text-transform:uppercase" value="${esc(loc.endereco?.uf || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">CEP</label>
        <input type="text" id="loc-e-cep" class="edit-input" value="${esc(loc.endereco?.cep || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Telefone</label>
        <input type="text" id="loc-e-telefone" class="edit-input" value="${esc(loc.telefone || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Email</label>
        <input type="email" id="loc-e-email" class="edit-input" value="${esc(loc.email || '')}">
      </div>
      <div class="form-group">
        <label class="edit-label">Data de Início *</label>
        <input type="date" id="loc-e-data-inicio" class="edit-input" value="${loc.dataInicio || ''}">
      </div>
      <div class="form-group">
        <label class="edit-label">Data de Término</label>
        <input type="date" id="loc-e-data-termino" class="edit-input" value="${loc.dataTermino || ''}">
      </div>
      <div class="form-group">
        <label class="edit-label">Dia de Vencimento</label>
        <input type="number" id="loc-e-dia-vencimento" class="edit-input" min="1" max="31" value="${loc.diaVencimento || ''}">
      </div>
      <div class="form-group">
        <label class="edit-label">Valor Mensal (R$) *</label>
        <input type="text" id="loc-e-valor-mensal" class="edit-input" value="${formatarMoedaInput(Number(loc.valorMensal) || 0)}">
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label class="edit-label">Observações Gerais</label>
        <textarea id="loc-e-observacoes" class="edit-input" rows="3" style="resize:vertical;min-height:72px;font-family:inherit">${esc(loc.observacoes || '')}</textarea>
      </div>
    </div>`;
}

function _renderItensLocacaoView(loc) {
  const itens = loc.itens || [];
  const lista = itens.length === 0
    ? '<p class="sub-vazio">Nenhum item cadastrado.</p>'
    : `<div class="sub-lista">${itens.map(it => `
        <div class="sub-item">
          <span class="sub-texto"><strong>${it.quantidade || 1}x</strong> ${esc(it.descricao)}</span>
        </div>`).join('')}</div>`;

  return `
    <div class="subtarefas-secao" id="loc-itens-secao-${loc.id}">
      <div class="subtarefas-header">
        <span class="subtarefas-titulo">Itens Alugados</span>
        <button class="btn-secondary" onclick="editarItensLocacao('${loc.id}')">Editar Itens</button>
      </div>
      ${lista}
    </div>`;
}

function editarItensLocacao(id) {
  const loc = Storage.getLocacao(id);
  if (!loc) return;
  itensLocacaoEdicaoTemp = (loc.itens || []).map(it => ({ ...it }));
  const secao = document.getElementById(`loc-itens-secao-${id}`);
  if (!secao) return;
  secao.innerHTML = `
    <div class="subtarefas-header">
      <span class="subtarefas-titulo">Itens Alugados</span>
      <button class="btn-secondary" onclick="adicionarItemLocacaoEdicao()">&#43; Adicionar Item</button>
    </div>
    <div id="loc-itens-edicao-lista" class="sub-lista"></div>
    <div class="form-actions">
      <button class="btn-secondary" onclick="verLocacao('${id}', true)">Cancelar</button>
      <button class="btn-primary"   onclick="salvarItensLocacao('${id}')">Salvar Itens</button>
    </div>`;
  renderizarItensLocacaoEdicao();
}

function renderizarItensLocacaoEdicao() {
  const container = document.getElementById('loc-itens-edicao-lista');
  if (!container) return;
  if (itensLocacaoEdicaoTemp.length === 0) {
    container.innerHTML = '<p class="sub-vazio">Nenhum item adicionado.</p>';
    return;
  }
  container.innerHTML = itensLocacaoEdicaoTemp.map((it, idx) => `
    <div class="sub-item">
      <input type="text" class="edit-input" style="flex:2" placeholder="Descrição do item"
             value="${esc(it.descricao)}" onchange="atualizarItemLocacaoEdicao(${idx},'descricao',this.value)">
      <input type="number" class="edit-input" style="flex:0 0 90px" min="1" placeholder="Qtd"
             value="${it.quantidade}" onchange="atualizarItemLocacaoEdicao(${idx},'quantidade',this.value)">
      <button class="btn-icon btn-danger-sm" onclick="removerItemLocacaoEdicao(${idx})" title="Remover">&#10005;</button>
    </div>`).join('');
}
function adicionarItemLocacaoEdicao() {
  itensLocacaoEdicaoTemp.push({ id: Storage.generateId(), descricao: '', quantidade: 1 });
  renderizarItensLocacaoEdicao();
}
function atualizarItemLocacaoEdicao(idx, campo, valor) {
  if (!itensLocacaoEdicaoTemp[idx]) return;
  itensLocacaoEdicaoTemp[idx][campo] = campo === 'quantidade' ? (parseInt(valor) || 1) : valor;
}
function removerItemLocacaoEdicao(idx) {
  itensLocacaoEdicaoTemp.splice(idx, 1);
  renderizarItensLocacaoEdicao();
}
async function salvarItensLocacao(id) {
  const loc = Storage.getLocacao(id);
  if (!loc) return;
  const itens = itensLocacaoEdicaoTemp
    .filter(it => (it.descricao || '').trim())
    .map(it => ({ ...it, descricao: it.descricao.trim() }));
  try {
    await Storage.saveLocacao({ ...loc, itens });
    mostrarToast('Itens atualizados!', 'success');
    verLocacao(id, true);
  } catch (e) {
    mostrarToast('Erro ao salvar itens: ' + e.message, 'error');
  }
}

// ── Controle de mensalidades ───────────────────────────────

function _renderMensalidadesLocacao(loc) {
  const mensalidades = gerarMensalidadesLocacao(loc);
  if (mensalidades.length === 0) {
    return `
      <div class="subtarefas-secao">
        <div class="subtarefas-header"><span class="subtarefas-titulo">Controle de Mensalidades</span></div>
        <p class="sub-vazio">Nenhuma mensalidade gerada ainda.</p>
      </div>`;
  }

  const linhas = mensalidades.map(m => {
    const classe = m.status === 'Pago' ? 'mensalidade-pago' : (m.status === 'Em Atraso' ? 'mensalidade-atraso' : 'mensalidade-pendente');
    const acao = m.status === 'Pago'
      ? `<span style="font-size:12px;color:var(--text-muted)">${esc(m.pagamento.formaPagamento)} em ${formatarData(m.pagamento.dataPagamento)}</span>`
      : `<button class="btn-secondary" onclick="marcarPagoMensalidade('${loc.id}','${m.mesAno}')">Marcar como Pago</button>`;
    return `
      <tr class="${classe}" id="loc-mens-row-${loc.id}-${m.mesAno.replace('/', '-')}">
        <td>${m.mesAno}</td>
        <td>${formatarData(m.vencimento)}</td>
        <td class="td-num">${formatarMoeda(m.valor)}</td>
        <td>${esc(m.status)}</td>
        <td class="acoes">${acao}</td>
      </tr>`;
  }).join('');

  return `
    <div class="subtarefas-secao">
      <div class="subtarefas-header"><span class="subtarefas-titulo">Controle de Mensalidades</span></div>
      <div class="table-wrapper">
        <table class="data-table">
          <thead><tr><th>Mês/Ano</th><th>Vencimento</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead>
          <tbody>${linhas}</tbody>
        </table>
      </div>
    </div>`;
}

function marcarPagoMensalidade(id, mesAno) {
  const loc = Storage.getLocacao(id);
  if (!loc) return;
  const row = document.getElementById(`loc-mens-row-${id}-${mesAno.replace('/', '-')}`);
  if (!row) return;
  const hoje = RCM.hoje();

  row.innerHTML = `
    <td colspan="5">
      <div class="crm-tarefa-edit-row">
        <input type="date" id="loc-pag-data-${id}"  class="edit-input" style="width:150px;flex:none" value="${hoje}">
        <input type="text" id="loc-pag-valor-${id}" class="edit-input" style="width:130px;flex:none" value="${formatarMoedaInput(Number(loc.valorMensal) || 0)}" placeholder="Valor recebido">
        <select id="loc-pag-forma-${id}" class="edit-input" style="width:160px;flex:none">
          ${FORMAS_PAGAMENTO_LOCACAO.map(f => `<option value="${f}">${f}</option>`).join('')}
        </select>
        <input type="text" id="loc-pag-obs-${id}" class="edit-input" style="flex:1" placeholder="Observação (opcional)">
        <button class="btn-icon btn-success"   onclick="confirmarPagamentoMensalidade('${id}','${mesAno}')" title="Confirmar">&#10003;</button>
        <button class="btn-icon btn-secondary" onclick="verLocacao('${id}', true)" title="Cancelar">&#10005;</button>
      </div>
    </td>`;
}

async function confirmarPagamentoMensalidade(id, mesAno) {
  const loc = Storage.getLocacao(id);
  if (!loc) return;

  const dataPagamento  = getVal(`loc-pag-data-${id}`);
  const valorRecebido  = parseBR(getVal(`loc-pag-valor-${id}`));
  const formaPagamento = getVal(`loc-pag-forma-${id}`);
  const observacao     = getVal(`loc-pag-obs-${id}`).trim();

  if (!dataPagamento)   { mostrarToast('Informe a data do pagamento.', 'warning'); return; }
  if (!valorRecebido)   { mostrarToast('Informe o valor recebido.', 'warning'); return; }

  const novoPagamento = {
    id: Storage.generateId(),
    mesAno,
    dataPagamento,
    valorRecebido,
    formaPagamento,
    observacao,
    dataCriacao: new Date().toISOString(),
  };

  const pagamentos = [...(loc.pagamentos || []).filter(p => p.mesAno !== mesAno), novoPagamento];

  try {
    await Storage.saveLocacao({ ...loc, pagamentos });
    mostrarToast('Mensalidade marcada como paga!', 'success');
    verLocacao(id, true);
  } catch (e) {
    mostrarToast('Erro ao registrar pagamento: ' + e.message, 'error');
  }
}

// ── Histórico de visitas ───────────────────────────────────

function _renderVisitasLocacao(loc) {
  const visitas = loc.visitas || [];
  const lista = visitas.length === 0
    ? '<p class="sub-vazio">Nenhuma visita registrada.</p>'
    : `<div class="sub-lista">${
        [...visitas].sort((a, b) => (b.data || '').localeCompare(a.data || '')).map(v => `
          <div class="sub-item">
            <div class="sub-texto-wrap">
              <span class="crm-tarefa-data">${formatarData(v.data)} — <strong>${esc(v.tecnico)}</strong></span>
              <span class="sub-texto">${esc(v.descricao)}</span>
            </div>
          </div>`).join('')
      }</div>`;

  const hoje = RCM.hoje();
  return `
    <div class="subtarefas-secao">
      <div class="subtarefas-header">
        <span class="subtarefas-titulo">Histórico de Visitas</span>
        <span class="subtarefas-contador">${visitas.length > 0 ? visitas.length + ' visita' + (visitas.length === 1 ? '' : 's') : ''}</span>
      </div>
      <div class="crm-tarefa-edit-row" style="margin-bottom:12px">
        <input type="date" id="loc-visita-data-${loc.id}" class="edit-input" style="width:150px;flex:none" value="${hoje}">
        <select id="loc-visita-tecnico-${loc.id}" class="edit-input" style="width:150px;flex:none">
          ${TECNICOS_LOCACAO.map(t => `<option value="${t}">${t}</option>`).join('')}
        </select>
        <input type="text" id="loc-visita-desc-${loc.id}" class="edit-input" style="flex:1" placeholder="Descrição do que foi feito...">
        <button class="btn-secondary" onclick="adicionarVisitaLocacao('${loc.id}')">&#43; Registrar Visita</button>
      </div>
      ${lista}
    </div>`;
}

async function adicionarVisitaLocacao(id) {
  const loc = Storage.getLocacao(id);
  if (!loc) return;

  const data      = getVal(`loc-visita-data-${id}`);
  const tecnico   = getVal(`loc-visita-tecnico-${id}`);
  const descricao = getVal(`loc-visita-desc-${id}`).trim();

  if (!data)      { mostrarToast('Informe a data da visita.', 'warning'); return; }
  if (!descricao) { mostrarToast('Descreva o que foi feito na visita.', 'warning'); document.getElementById(`loc-visita-desc-${id}`)?.focus(); return; }

  const novaVisita = { id: Storage.generateId(), data, tecnico, descricao, dataCriacao: new Date().toISOString() };

  try {
    await Storage.saveLocacao({ ...loc, visitas: [...(loc.visitas || []), novaVisita] });
    verLocacao(id, true);
  } catch (e) {
    mostrarToast('Erro ao registrar visita: ' + e.message, 'error');
  }
}

// ── Histórico de anotações ─────────────────────────────────

function _renderAnotacoesLocacao(loc) {
  const anotacoes = loc.anotacoes || [];
  const lista = anotacoes.length === 0
    ? '<p class="sub-vazio">Nenhuma anotação ainda.</p>'
    : `<div class="crm-historico-lista">${
        [...anotacoes].reverse().map(a => `
          <div class="crm-historico-item">
            <div class="crm-historico-data">${_formatarDataHoraCRM(a.data)}</div>
            <div class="crm-historico-texto">${esc(a.texto)}</div>
          </div>`).join('')
      }</div>`;

  return `
    <div class="subtarefas-secao">
      <div class="subtarefas-header">
        <span class="subtarefas-titulo">Histórico de Anotações</span>
        <span class="subtarefas-contador">${anotacoes.length > 0 ? anotacoes.length + ' anotaç' + (anotacoes.length === 1 ? 'ão' : 'ões') : ''}</span>
      </div>
      <div class="subtarefas-add-row">
        <input type="text" id="loc-anotacao-novo-${loc.id}" class="edit-input"
               placeholder="Adicionar anotação..."
               onkeydown="if(event.key==='Enter'){adicionarAnotacaoLocacao('${loc.id}');event.preventDefault()}">
        <button class="btn-secondary" onclick="adicionarAnotacaoLocacao('${loc.id}')">&#43; Adicionar</button>
      </div>
      ${lista}
    </div>`;
}

async function adicionarAnotacaoLocacao(id) {
  const input = document.getElementById(`loc-anotacao-novo-${id}`);
  const texto = input?.value?.trim();
  if (!texto) { input?.focus(); return; }

  const loc = Storage.getLocacao(id);
  if (!loc) return;

  const novaAnotacao = { id: Storage.generateId(), texto, data: new Date().toISOString() };

  try {
    await Storage.saveLocacao({ ...loc, anotacoes: [...(loc.anotacoes || []), novaAnotacao] });
    verLocacao(id, true);
  } catch (e) {
    mostrarToast('Erro ao salvar anotação: ' + e.message, 'error');
  }
}

// ── Contrato em PDF ─────────────────────────────────────────

function _renderPdfLocacao(loc) {
  const visualizacao = loc.pdfBase64
    ? `<iframe src="${loc.pdfBase64}" style="width:100%;height:420px;border:1px solid var(--border);border-radius:8px;margin-top:10px"></iframe>
       <div class="form-actions" style="margin-top:10px">
         <a class="btn-secondary" href="${loc.pdfBase64}" download="${esc(loc.pdfNome || 'contrato.pdf')}">Baixar PDF</a>
       </div>`
    : '<p class="sub-vazio">Nenhum PDF anexado.</p>';

  return `
    <div class="subtarefas-secao">
      <div class="subtarefas-header"><span class="subtarefas-titulo">Contrato em PDF</span></div>
      ${visualizacao}
      <div class="form-group" style="margin-top:12px">
        <label class="edit-label">${loc.pdfBase64 ? 'Substituir PDF' : 'Anexar PDF'}</label>
        <input type="file" id="loc-pdf-substituir-${loc.id}" accept="application/pdf" onchange="substituirPdfLocacao(this,'${loc.id}')">
      </div>
    </div>`;
}

async function substituirPdfLocacao(input, id) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  const loc  = Storage.getLocacao(id);
  if (!loc) return;

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      await Storage.saveLocacao({ ...loc, pdfBase64: e.target.result, pdfNome: file.name });
      mostrarToast('PDF atualizado!', 'success');
      verLocacao(id, true);
    } catch (err) {
      mostrarToast('Erro ao salvar PDF: ' + err.message, 'error');
    }
  };
  reader.readAsDataURL(file);
}

// ── Modal principal: ver / editar contrato ────────────────

function verLocacao(id, semFoco = false) {
  const loc = Storage.getLocacao(id);
  if (!loc) return;

  const corpo = `
    ${_renderCamposLocacao(loc)}
    ${_renderItensLocacaoView(loc)}
    ${_renderMensalidadesLocacao(loc)}
    ${_renderVisitasLocacao(loc)}
    ${_renderAnotacoesLocacao(loc)}
    ${_renderPdfLocacao(loc)}`;

  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Fechar</button>
    <button class="btn-danger"    onclick="excluirLocacao('${id}')">Excluir Contrato</button>
    <button class="btn-primary"   onclick="salvarEdicaoLocacao('${id}')">Salvar Alterações</button>`;

  abrirModal(`Contrato: ${esc(loc.numeroContrato || '')} — ${esc(loc.clienteRazaoSocial || '')}`, corpo, rodape);
  if (!semFoco) setTimeout(() => document.getElementById('loc-e-numero')?.focus(), 100);
}

async function salvarEdicaoLocacao(id) {
  const loc = Storage.getLocacao(id);
  if (!loc) return;

  const numeroContrato     = getVal('loc-e-numero').trim();
  const clienteRazaoSocial = getVal('loc-e-razao').trim();
  const dataInicio         = getVal('loc-e-data-inicio');
  const valorMensal        = parseBR(getVal('loc-e-valor-mensal'));

  if (!numeroContrato)     { mostrarToast('Informe o número do contrato.', 'warning'); return; }
  if (!clienteRazaoSocial) { mostrarToast('Informe a razão social do cliente.', 'warning'); return; }
  if (!dataInicio)         { mostrarToast('Informe a data de início.', 'warning'); return; }
  if (!valorMensal)        { mostrarToast('Informe o valor mensal.', 'warning'); return; }

  const atualizado = {
    ...loc,
    numeroContrato,
    clienteRazaoSocial,
    clienteFantasia: getVal('loc-e-fantasia').trim(),
    cnpj: getVal('loc-e-cnpj').trim(),
    endereco: {
      rua:    getVal('loc-e-rua').trim(),
      numero: getVal('loc-e-numero-end').trim(),
      bairro: getVal('loc-e-bairro').trim(),
      cidade: getVal('loc-e-cidade').trim(),
      uf:     getVal('loc-e-uf').trim().toUpperCase(),
      cep:    getVal('loc-e-cep').trim(),
    },
    telefone: getVal('loc-e-telefone').trim(),
    email: getVal('loc-e-email').trim(),
    dataInicio,
    dataTermino: getVal('loc-e-data-termino'),
    diaVencimento: parseInt(getVal('loc-e-dia-vencimento')) || 1,
    valorMensal,
    observacoes: getVal('loc-e-observacoes').trim(),
  };

  try {
    await Storage.saveLocacao(atualizado);
    mostrarToast('Contrato atualizado com sucesso!', 'success');
    fecharModal();
  } catch (e) {
    mostrarToast('Erro ao salvar: ' + e.message, 'error');
  }
}

async function excluirLocacao(id) {
  const loc = Storage.getLocacao(id);
  if (!loc) return;
  if (!confirmar(`Excluir permanentemente o contrato "${loc.numeroContrato}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteLocacao(id);
    mostrarToast('Contrato excluído.', 'warning');
    fecharModal();
  } catch (e) {
    mostrarToast('Erro ao excluir: ' + e.message, 'error');
  }
}

// ═══════════════════════════════════════════════════════════
// FINANCEIRO
// ═══════════════════════════════════════════════════════════

const FIN_PLANO_PADRAO = [
  { tipo: 'receita', grupo: '',            nome: 'Vendas de Equipamentos' },
  { tipo: 'receita', grupo: '',            nome: 'Assistências Técnicas' },
  { tipo: 'receita', grupo: '',            nome: 'Locações' },
  { tipo: 'receita', grupo: '',            nome: 'Outras Receitas' },
  { tipo: 'despesa', grupo: 'custo',       nome: 'CMV' },
  { tipo: 'despesa', grupo: 'operacional', nome: 'Salários e Comissões' },
  { tipo: 'despesa', grupo: 'operacional', nome: 'Aluguel' },
  { tipo: 'despesa', grupo: 'operacional', nome: 'Contas de Consumo' },
  { tipo: 'despesa', grupo: 'operacional', nome: 'Fretes e Transportes' },
  { tipo: 'despesa', grupo: 'operacional', nome: 'Impostos e Taxas' },
  { tipo: 'despesa', grupo: 'operacional', nome: 'Marketing' },
  { tipo: 'despesa', grupo: 'operacional', nome: 'Outras Despesas' },
];

const FIN_FORMAS_PAGAMENTO = ['PIX', 'Boleto', 'Transferência', 'Cartão', 'Dinheiro', 'Cheque'];

async function _finSeedPlanoContasSePreciso() {
  if (_finPlanoContasSeeded) return;
  _finPlanoContasSeeded = true;
  if (localStorage.getItem('finPlanoContasSeeded')) return;
  try {
    const existentes = new Set(Storage.getFinPlanoContas().map(c => c.nome));
    for (const c of FIN_PLANO_PADRAO) {
      if (existentes.has(c.nome)) continue;
      await Storage.saveFinCategoria({ id: Storage.generateId(), ...c, dataCriacao: new Date().toISOString() });
    }
    localStorage.setItem('finPlanoContasSeeded', '1');
  } catch (e) { console.error('Erro ao semear plano de contas:', e); }
}

function renderizarFinanceiro() {
  _finSeedPlanoContasSePreciso();
  _renderizarFinCards();
  switch (finTabAtiva) {
    case 'transacoes': _renderFinTransacoes(); break;
    case 'cadastros':  _renderFinCadastros();  break;
    case 'pagar':      _renderFinPagar();      break;
    case 'pedidos':    _renderFinPedidos();    break;
    case 'receber':    _renderFinReceber();    break;
    case 'fluxo':       _renderFinFluxo();      break;
    case 'dre':        _renderFinDre();        break;
  }
}

function ativarFinTab(tab) {
  finTabAtiva = tab;
  document.querySelectorAll('.fin-tabs-bar .forn-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.fin === tab);
  });
  document.querySelectorAll('.fin-panel').forEach(p => {
    p.style.display = p.id === `fin-panel-${tab}` ? '' : 'none';
  });
  renderizarFinanceiro();
}

function _finMesAtual() {
  const now = new Date();
  return `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
}

function _finOpcoesMesesRelativas(selecionado) {
  const now = new Date();
  const opts = [];
  for (let i = -12; i <= 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    opts.push(`${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`);
  }
  return opts.map(m => `<option value="${m}" ${selecionado === m ? 'selected' : ''}>${esc(nomeMes(m))}</option>`).join('');
}

function _finMesesComDados(lista, campo) {
  const set = new Set();
  lista.forEach(i => { if (i[campo]) set.add(obterMesAno(i[campo])); });
  return Array.from(set).sort((a, b) => {
    const [ma, ya] = a.split('/'), [mb, yb] = b.split('/');
    return (`${yb}-${mb}`).localeCompare(`${ya}-${ma}`);
  });
}

function _renderizarFinCards() {
  const contas = Storage.getFinContas();
  const saldoContas = contas.reduce((s, c) => s + (c.saldoInicial || 0), 0);
  const efetivadas = Storage.getFinTransacoes().filter(t => t.status === 'efetivado');
  const saldoTransacoes = efetivadas.reduce((s, t) => s + (t.tipo === 'entrada' ? t.valor : -t.valor), 0);
  const saldoTotal = saldoContas + saldoTransacoes;

  const mesAtual = _finMesAtual();
  const doMes = efetivadas.filter(t => t.data && obterMesAno(t.data) === mesAtual);
  const entradasMes = doMes.filter(t => t.tipo === 'entrada').reduce((s, t) => s + t.valor, 0);
  const saidasMes   = doMes.filter(t => t.tipo === 'saida').reduce((s, t) => s + t.valor, 0);

  setText('fin-card-saldo-total',   formatarMoeda(saldoTotal));
  setText('fin-card-entradas-mes',  formatarMoeda(entradasMes));
  setText('fin-card-saidas-mes',    formatarMoeda(saidasMes));
  setText('fin-card-resultado-mes', formatarMoeda(entradasMes - saidasMes));
}

// ── Helpers de nomes/opções ───────────────────────────────

function _finContaNome(id) {
  const c = Storage.getFinConta(id);
  return c ? c.nome : '—';
}
function _finCategoriaNome(id) {
  const c = Storage.getFinCategoria(id);
  return c ? c.nome : '—';
}
function _finBeneficiarioNome(id) {
  const b = Storage.getFinBeneficiario(id);
  return b ? b.nome : '—';
}
function _finTipoContaLabel(tipo) {
  if (tipo === 'poupanca') return 'Conta Poupança';
  if (tipo === 'caixa') return 'Caixa';
  return 'Conta Corrente';
}
function _finOptsContas(selecionado) {
  return '<option value="">Selecione...</option>' + Storage.getFinContas().map(c =>
    `<option value="${c.id}" ${selecionado === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
}
function _finOptsBeneficiarios(selecionado) {
  return '<option value="">Nenhum</option>' + Storage.getFinBeneficiarios().map(b =>
    `<option value="${b.id}" ${selecionado === b.id ? 'selected' : ''}>${esc(b.nome)}</option>`).join('');
}
function _finOptsCategorias(tipo, selecionado) {
  const cats = Storage.getFinPlanoContas().filter(c => c.tipo === tipo);
  return '<option value="">Selecione...</option>' + cats.map(c =>
    `<option value="${c.id}" ${selecionado === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
}
function _finOptsFormaPagamento(selecionado) {
  return FIN_FORMAS_PAGAMENTO.map(f => `<option value="${f}" ${selecionado === f ? 'selected' : ''}>${f}</option>`).join('');
}

// ─────────────────────────────────────────────────────────
// CADASTROS
// ─────────────────────────────────────────────────────────

function _renderFinCadastros() {
  const el = document.getElementById('fin-panel-cadastros');
  if (!el) return;

  const contas = Storage.getFinContas();
  const benefs = Storage.getFinBeneficiarios();
  const receitas = Storage.getFinPlanoContas().filter(c => c.tipo === 'receita');
  const despesas = Storage.getFinPlanoContas().filter(c => c.tipo === 'despesa');

  el.innerHTML = `
    <div class="fin-cad-section">
      <div class="fin-cad-header">
        <h2>Contas Bancárias</h2>
        <button class="btn-primary" onclick="abrirFormFinConta()">&#43; Nova Conta</button>
      </div>
      <div class="table-wrapper">
        <table class="data-table">
          <thead><tr><th>Nome</th><th>Banco</th><th>Tipo</th><th>Saldo Inicial</th><th>Ações</th></tr></thead>
          <tbody>
            ${contas.length ? contas.map(c => `
              <tr>
                <td data-label="Nome"><strong>${esc(c.nome)}</strong></td>
                <td data-label="Banco">${esc(c.banco || '—')}</td>
                <td data-label="Tipo">${esc(_finTipoContaLabel(c.tipo))}</td>
                <td data-label="Saldo Inicial">${formatarMoeda(c.saldoInicial || 0)}</td>
                <td class="acoes">
                  <button class="btn-icon btn-edit"   onclick="abrirFormFinConta('${c.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
                  <button class="btn-icon btn-danger" onclick="excluirFinConta('${c.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
                </td>
              </tr>`).join('') : `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:16px">Nenhuma conta cadastrada.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="fin-cad-section">
      <div class="fin-cad-header">
        <h2>Fornecedores/Beneficiários</h2>
        <button class="btn-primary" onclick="abrirFormFinBeneficiario()">&#43; Novo Beneficiário</button>
      </div>
      <div class="table-wrapper">
        <table class="data-table">
          <thead><tr><th>Nome</th><th>CNPJ/CPF</th><th>Categoria</th><th>Ações</th></tr></thead>
          <tbody>
            ${benefs.length ? benefs.map(b => `
              <tr>
                <td data-label="Nome"><strong>${esc(b.nome)}</strong></td>
                <td data-label="CNPJ/CPF">${esc(b.documento || '—')}</td>
                <td data-label="Categoria">${esc(b.categoria || '—')}</td>
                <td class="acoes">
                  <button class="btn-icon btn-edit"   onclick="abrirFormFinBeneficiario('${b.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
                  <button class="btn-icon btn-danger" onclick="excluirFinBeneficiario('${b.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
                </td>
              </tr>`).join('') : `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:16px">Nenhum beneficiário cadastrado.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="fin-cad-section">
      <div class="fin-cad-header">
        <h2>Plano de Contas</h2>
      </div>
      <div class="fin-plano-cols">
        <div class="fin-plano-col">
          <div class="fin-plano-col-header">
            <h3 class="fin-plano-receita">Receitas</h3>
            <button class="btn-secondary" onclick="abrirFormFinCategoria('receita')">&#43; Categoria</button>
          </div>
          <ul class="fin-plano-list">
            ${receitas.length ? receitas.map(c => `
              <li>${esc(c.nome)}
                <span class="fin-plano-acoes">
                  <button class="btn-icon btn-edit"   onclick="abrirFormFinCategoria('receita','${c.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
                  <button class="btn-icon btn-danger" onclick="excluirFinCategoria('${c.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
                </span>
              </li>`).join('') : '<li class="fin-plano-vazio">Nenhuma categoria.</li>'}
          </ul>
        </div>
        <div class="fin-plano-col">
          <div class="fin-plano-col-header">
            <h3 class="fin-plano-despesa">Despesas</h3>
            <button class="btn-secondary" onclick="abrirFormFinCategoria('despesa')">&#43; Categoria</button>
          </div>
          <ul class="fin-plano-list">
            ${despesas.length ? despesas.map(c => `
              <li>${esc(c.nome)} ${(c.grupo === 'custo') ? '<span class="fin-plano-tag">Custo</span>' : ''}
                <span class="fin-plano-acoes">
                  <button class="btn-icon btn-edit"   onclick="abrirFormFinCategoria('despesa','${c.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
                  <button class="btn-icon btn-danger" onclick="excluirFinCategoria('${c.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
                </span>
              </li>`).join('') : '<li class="fin-plano-vazio">Nenhuma categoria.</li>'}
          </ul>
        </div>
      </div>
    </div>`;
}

function abrirFormFinConta(id) {
  editandoFinContaId = id || null;
  const c = id ? Storage.getFinConta(id) : null;
  const corpo = `
    <div class="form-grid">
      <div class="form-group" style="grid-column:1/-1">
        <label>Nome da Conta *</label>
        <input type="text" id="fc-nome" value="${esc(c?.nome || '')}" placeholder="Ex: Sicoob">
      </div>
      <div class="form-group">
        <label>Banco</label>
        <input type="text" id="fc-banco" value="${esc(c?.banco || '')}" placeholder="Ex: Sicoob">
      </div>
      <div class="form-group">
        <label>Tipo *</label>
        <select id="fc-tipo">
          <option value="corrente" ${(!c || c.tipo === 'corrente') ? 'selected' : ''}>Conta Corrente</option>
          <option value="poupanca" ${c?.tipo === 'poupanca' ? 'selected' : ''}>Conta Poupança</option>
          <option value="caixa"    ${c?.tipo === 'caixa' ? 'selected' : ''}>Caixa</option>
        </select>
      </div>
      <div class="form-group">
        <label>Saldo Inicial (R$)</label>
        <input type="text" id="fc-saldo" value="${c?.saldoInicial ? formatarMoedaInput(c.saldoInicial) : ''}" placeholder="Ex: 1.000,00">
      </div>
    </div>`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary" onclick="salvarFinConta()">Salvar</button>`;
  abrirModal(id ? 'Editar Conta Bancária' : '+ Nova Conta Bancária', corpo, rodape);
}

async function salvarFinConta() {
  const nome = getVal('fc-nome').trim();
  if (!nome) { mostrarToast('Informe o nome da conta.', 'warning'); return; }
  const existente = editandoFinContaId ? Storage.getFinConta(editandoFinContaId) : null;
  const item = {
    id: editandoFinContaId || Storage.generateId(),
    nome,
    banco: getVal('fc-banco').trim(),
    tipo: getVal('fc-tipo'),
    saldoInicial: parseBR(getVal('fc-saldo')),
    dataCriacao: existente?.dataCriacao || new Date().toISOString(),
  };
  try {
    await Storage.saveFinConta(item);
    mostrarToast(editandoFinContaId ? 'Conta atualizada!' : 'Conta cadastrada!', 'success');
    editandoFinContaId = null;
    fecharModal();
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function excluirFinConta(id) {
  const c = Storage.getFinConta(id);
  if (!c) return;
  if (!confirmar(`Excluir a conta "${c.nome}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteFinConta(id);
    mostrarToast('Conta excluída.', 'warning');
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

function abrirFormFinBeneficiario(id) {
  editandoFinBeneficiarioId = id || null;
  const b = id ? Storage.getFinBeneficiario(id) : null;
  const corpo = `
    <div class="form-grid">
      <div class="form-group" style="grid-column:1/-1">
        <label>Nome *</label>
        <input type="text" id="fb-nome" value="${esc(b?.nome || '')}" placeholder="Nome do fornecedor/beneficiário">
      </div>
      <div class="form-group">
        <label>CNPJ/CPF</label>
        <input type="text" id="fb-doc" value="${esc(b?.documento || '')}" placeholder="00.000.000/0000-00">
      </div>
      <div class="form-group">
        <label>Categoria</label>
        <input type="text" id="fb-categoria" value="${esc(b?.categoria || '')}" placeholder="Ex: Fornecedor de peças">
      </div>
    </div>`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary" onclick="salvarFinBeneficiario()">Salvar</button>`;
  abrirModal(id ? 'Editar Beneficiário' : '+ Novo Beneficiário', corpo, rodape);
}

async function salvarFinBeneficiario() {
  const nome = getVal('fb-nome').trim();
  if (!nome) { mostrarToast('Informe o nome.', 'warning'); return; }
  const existente = editandoFinBeneficiarioId ? Storage.getFinBeneficiario(editandoFinBeneficiarioId) : null;
  const item = {
    id: editandoFinBeneficiarioId || Storage.generateId(),
    nome,
    documento: getVal('fb-doc').trim(),
    categoria: getVal('fb-categoria').trim(),
    dataCriacao: existente?.dataCriacao || new Date().toISOString(),
  };
  try {
    await Storage.saveFinBeneficiario(item);
    mostrarToast(editandoFinBeneficiarioId ? 'Beneficiário atualizado!' : 'Beneficiário cadastrado!', 'success');
    editandoFinBeneficiarioId = null;
    fecharModal();
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function excluirFinBeneficiario(id) {
  const b = Storage.getFinBeneficiario(id);
  if (!b) return;
  if (!confirmar(`Excluir "${b.nome}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteFinBeneficiario(id);
    mostrarToast('Beneficiário excluído.', 'warning');
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

function abrirFormFinCategoria(tipo, id) {
  _finCategoriaTipoAtual = tipo;
  const c = id ? Storage.getFinCategoria(id) : null;
  const corpo = `
    <div class="form-grid">
      <div class="form-group" style="grid-column:1/-1">
        <label>Nome da Categoria *</label>
        <input type="text" id="fcat-nome" value="${esc(c?.nome || '')}" placeholder="Ex: Outras Receitas">
      </div>
      ${tipo === 'despesa' ? `
      <div class="form-group" style="grid-column:1/-1">
        <label>Grupo *</label>
        <select id="fcat-grupo">
          <option value="operacional" ${(!c || (c.grupo || 'operacional') === 'operacional') ? 'selected' : ''}>Despesa Operacional</option>
          <option value="custo" ${c?.grupo === 'custo' ? 'selected' : ''}>Custo (CMV)</option>
        </select>
      </div>` : ''}
    </div>`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary" onclick="salvarFinCategoria('${id || ''}')">Salvar</button>`;
  abrirModal(id ? 'Editar Categoria' : `+ Nova Categoria (${tipo === 'receita' ? 'Receita' : 'Despesa'})`, corpo, rodape);
}

async function salvarFinCategoria(id) {
  const nome = getVal('fcat-nome').trim();
  if (!nome) { mostrarToast('Informe o nome da categoria.', 'warning'); return; }
  const existente = id ? Storage.getFinCategoria(id) : null;
  const item = {
    id: id || Storage.generateId(),
    tipo: existente?.tipo || _finCategoriaTipoAtual,
    grupo: (existente?.tipo || _finCategoriaTipoAtual) === 'despesa' ? (getVal('fcat-grupo') || 'operacional') : '',
    nome,
    dataCriacao: existente?.dataCriacao || new Date().toISOString(),
  };
  try {
    await Storage.saveFinCategoria(item);
    mostrarToast(id ? 'Categoria atualizada!' : 'Categoria cadastrada!', 'success');
    fecharModal();
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function excluirFinCategoria(id) {
  const c = Storage.getFinCategoria(id);
  if (!c) return;
  if (!confirmar(`Excluir a categoria "${c.nome}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteFinCategoria(id);
    mostrarToast('Categoria excluída.', 'warning');
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

// ─────────────────────────────────────────────────────────
// TRANSAÇÕES
// ─────────────────────────────────────────────────────────

function _renderFinTransacoes() {
  const el = document.getElementById('fin-panel-transacoes');
  if (!el) return;

  const todas = Storage.getFinTransacoes();
  const mesesArr = _finMesesComDados(todas, 'data');
  const f = finFiltrosTransacoes;

  let items = todas;
  if (f.mes)       items = items.filter(t => t.data && obterMesAno(t.data) === f.mes);
  if (f.tipo)      items = items.filter(t => t.tipo === f.tipo);
  if (f.conta)     items = items.filter(t => t.contaId === f.conta);
  if (f.categoria) items = items.filter(t => t.categoriaId === f.categoria);
  if (f.status)    items = items.filter(t => t.status === f.status);

  items = sortarArray(items, 'finTransacoes', (item, col) => {
    if (col === 'data')      return item.data || '';
    if (col === 'descricao') return (item.descricao || '').toLowerCase();
    if (col === 'categoria') return _finCategoriaNome(item.categoriaId).toLowerCase();
    if (col === 'conta')     return _finContaNome(item.contaId).toLowerCase();
    if (col === 'valor')     return item.valor || 0;
    if (col === 'tipo')      return item.tipo || '';
    if (col === 'status')    return item.status || '';
    return '';
  });

  const saldoPeriodo = items.filter(t => t.status === 'efetivado')
    .reduce((s, t) => s + (t.tipo === 'entrada' ? t.valor : -t.valor), 0);

  const sk = sortState.finTransacoes;
  const thS = (col, label) => {
    const cls = sk.col === col ? (sk.dir === 'asc' ? 'sortable sort-asc' : 'sortable sort-desc') : 'sortable';
    return `<th class="${cls}" onclick="sortarFinTransacoes('${col}')">${label}</th>`;
  };

  el.innerHTML = `
    <div class="fin-actions-row">
      <button class="btn-primary" onclick="abrirFormFinTransacao()">&#43; Nova Transação</button>
    </div>

    <div class="filters-bar">
      <div class="filter-group">
        <label>Mês/Ano</label>
        <select onchange="finFiltrosTransacoes.mes=this.value;_renderFinTransacoes()">
          <option value="">Todos os meses</option>
          ${mesesArr.map(m => `<option value="${esc(m)}" ${f.mes === m ? 'selected' : ''}>${esc(nomeMes(m))}</option>`).join('')}
        </select>
      </div>
      <div class="filter-group">
        <label>Tipo</label>
        <select onchange="finFiltrosTransacoes.tipo=this.value;_renderFinTransacoes()">
          <option value="">Todos</option>
          <option value="entrada" ${f.tipo === 'entrada' ? 'selected' : ''}>Entrada</option>
          <option value="saida"   ${f.tipo === 'saida' ? 'selected' : ''}>Saída</option>
        </select>
      </div>
      <div class="filter-group">
        <label>Conta</label>
        <select onchange="finFiltrosTransacoes.conta=this.value;_renderFinTransacoes()">
          <option value="">Todas</option>
          ${Storage.getFinContas().map(c => `<option value="${c.id}" ${f.conta === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}
        </select>
      </div>
      <div class="filter-group">
        <label>Categoria</label>
        <select onchange="finFiltrosTransacoes.categoria=this.value;_renderFinTransacoes()">
          <option value="">Todas</option>
          ${Storage.getFinPlanoContas().map(c => `<option value="${c.id}" ${f.categoria === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}
        </select>
      </div>
      <div class="filter-group">
        <label>Status</label>
        <select onchange="finFiltrosTransacoes.status=this.value;_renderFinTransacoes()">
          <option value="">Todos</option>
          <option value="efetivado" ${f.status === 'efetivado' ? 'selected' : ''}>Efetivado</option>
          <option value="previsto"  ${f.status === 'previsto' ? 'selected' : ''}>Previsto</option>
        </select>
      </div>
      <button class="btn-secondary" onclick="finFiltrosTransacoes={mes:'',tipo:'',conta:'',categoria:'',status:''};_renderFinTransacoes()" style="align-self:flex-end">&#10005; Limpar</button>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead><tr>
          ${thS('data', 'Data')}${thS('descricao', 'Descrição')}${thS('categoria', 'Categoria')}${thS('conta', 'Conta')}${thS('valor', 'Valor')}${thS('tipo', 'Tipo')}${thS('status', 'Status')}<th>Ações</th>
        </tr></thead>
        <tbody>
          ${items.length ? items.map(t => `
            <tr>
              <td data-label="Data">${formatarData(t.data)}</td>
              <td data-label="Descrição">${esc(t.descricao)}</td>
              <td data-label="Categoria">${esc(_finCategoriaNome(t.categoriaId))}</td>
              <td data-label="Conta">${esc(_finContaNome(t.contaId))}</td>
              <td data-label="Valor" class="${t.tipo === 'entrada' ? 'fin-valor-entrada' : 'fin-valor-saida'}">${t.tipo === 'entrada' ? '+ ' : '- '}${formatarMoeda(t.valor)}</td>
              <td data-label="Tipo">${t.tipo === 'entrada' ? '<span class="badge fin-badge-entrada">Entrada</span>' : '<span class="badge fin-badge-saida">Saída</span>'}</td>
              <td data-label="Status">${t.status === 'efetivado' ? '<span class="badge fin-badge-efetivado">Efetivado</span>' : '<span class="badge fin-badge-previsto">Previsto</span>'}</td>
              <td class="acoes">
                <button class="btn-icon btn-edit"   onclick="abrirFormFinTransacao('${t.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
                <button class="btn-icon btn-danger" onclick="excluirFinTransacao('${t.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
              </td>
            </tr>`).join('') : `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:16px">Nenhuma transação encontrada.</td></tr>`}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="4" style="text-align:right;font-weight:700">Saldo do período (efetivado):</td>
            <td colspan="4" style="font-weight:800;color:${saldoPeriodo >= 0 ? '#16a34a' : '#dc2626'}">${formatarMoeda(saldoPeriodo)}</td>
          </tr>
        </tfoot>
      </table>
    </div>`;
}

function sortarFinTransacoes(col) {
  const sk = sortState.finTransacoes;
  sk.dir = sk.col === col ? (sk.dir === 'asc' ? 'desc' : 'asc') : 'asc';
  sk.col = col;
  _renderFinTransacoes();
}

function abrirFormFinTransacao(id) {
  editandoFinTransacaoId = id || null;
  const t = id ? Storage.getFinTransacao(id) : null;
  const tipo = t?.tipo || 'entrada';
  const corpo = `
    <div class="form-grid">
      <div class="form-group">
        <label>Tipo *</label>
        <select id="ft-tipo" onchange="_finAtualizarCategoriaOptions()">
          <option value="entrada" ${tipo === 'entrada' ? 'selected' : ''}>Entrada</option>
          <option value="saida"   ${tipo === 'saida' ? 'selected' : ''}>Saída</option>
        </select>
      </div>
      <div class="form-group">
        <label>Data *</label>
        <input type="date" id="ft-data" value="${t?.data || RCM.hoje()}">
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label>Descrição *</label>
        <input type="text" id="ft-descricao" value="${esc(t?.descricao || '')}" placeholder="Descrição da transação">
      </div>
      <div class="form-group">
        <label>Valor (R$) *</label>
        <input type="text" id="ft-valor" value="${t?.valor ? formatarMoedaInput(t.valor) : ''}" placeholder="Ex: 1.500,00">
      </div>
      <div class="form-group">
        <label>Conta Bancária *</label>
        <select id="ft-conta">${_finOptsContas(t?.contaId)}</select>
      </div>
      <div class="form-group">
        <label>Categoria *</label>
        <select id="ft-categoria">${_finOptsCategorias(tipo === 'entrada' ? 'receita' : 'despesa', t?.categoriaId)}</select>
      </div>
      <div class="form-group">
        <label>Beneficiário/Fornecedor</label>
        <select id="ft-beneficiario">${_finOptsBeneficiarios(t?.beneficiarioId)}</select>
      </div>
      <div class="form-group">
        <label>Forma de Pagamento</label>
        <select id="ft-forma">${_finOptsFormaPagamento(t?.formaPagamento)}</select>
      </div>
      <div class="form-group">
        <label>Status *</label>
        <select id="ft-status">
          <option value="efetivado" ${(!t || t.status === 'efetivado') ? 'selected' : ''}>Efetivado</option>
          <option value="previsto"  ${t?.status === 'previsto' ? 'selected' : ''}>Previsto</option>
        </select>
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label>Observações</label>
        <input type="text" id="ft-obs" value="${esc(t?.observacoes || '')}" placeholder="Observações (opcional)">
      </div>
    </div>`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary" onclick="salvarFinTransacao()">Salvar</button>`;
  abrirModal(id ? 'Editar Transação' : '+ Nova Transação', corpo, rodape);
}

function _finAtualizarCategoriaOptions() {
  const tipo = getVal('ft-tipo');
  const sel = document.getElementById('ft-categoria');
  if (sel) sel.innerHTML = _finOptsCategorias(tipo === 'entrada' ? 'receita' : 'despesa');
}

async function salvarFinTransacao() {
  const descricao = getVal('ft-descricao').trim();
  const data = getVal('ft-data');
  const valor = parseBR(getVal('ft-valor'));
  if (!data)       { mostrarToast('Informe a data.', 'warning'); return; }
  if (!descricao)  { mostrarToast('Informe a descrição.', 'warning'); return; }
  if (!valor)      { mostrarToast('Informe o valor.', 'warning'); return; }
  if (!getVal('ft-conta')) { mostrarToast('Selecione a conta bancária.', 'warning'); return; }

  const existente = editandoFinTransacaoId ? Storage.getFinTransacao(editandoFinTransacaoId) : null;
  const item = {
    id: editandoFinTransacaoId || Storage.generateId(),
    tipo: getVal('ft-tipo'),
    data,
    descricao,
    valor,
    contaId: getVal('ft-conta'),
    categoriaId: getVal('ft-categoria') || undefined,
    beneficiarioId: getVal('ft-beneficiario') || undefined,
    formaPagamento: getVal('ft-forma'),
    observacoes: getVal('ft-obs').trim(),
    status: getVal('ft-status'),
    dataCriacao: existente?.dataCriacao || new Date().toISOString(),
  };
  try {
    await Storage.saveFinTransacao(item);
    mostrarToast(editandoFinTransacaoId ? 'Transação atualizada!' : 'Transação lançada!', 'success');
    editandoFinTransacaoId = null;
    fecharModal();
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function excluirFinTransacao(id) {
  const t = Storage.getFinTransacao(id);
  if (!t) return;
  if (!confirmar(`Excluir a transação "${t.descricao}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteFinTransacao(id);
    mostrarToast('Transação excluída.', 'warning');
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

// ─────────────────────────────────────────────────────────
// CONTAS A PAGAR
// ─────────────────────────────────────────────────────────

function _finProximaData(dataISO, frequencia) {
  const [y, m, d] = dataISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (frequencia === 'anual') dt.setFullYear(dt.getFullYear() + 1);
  else dt.setMonth(dt.getMonth() + 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function _finHojeISO() {
  return RCM.hoje();
}

function _finStatusPagarComputado(c) {
  if (c.status === 'pago') return 'pago';
  if (c.vencimento && c.vencimento < _finHojeISO()) return 'vencido';
  return 'pendente';
}

function _finBadgeStatusContaFin(st, tipoQuitado) {
  if (st === 'pago' || st === 'recebido') return `<span class="badge fin-badge-pago">${tipoQuitado}</span>`;
  if (st === 'vencido') return '<span class="badge fin-badge-vencido">Vencido</span>';
  return '<span class="badge fin-badge-pendente-fin">Pendente</span>';
}

function _renderFinPagar() {
  const el = document.getElementById('fin-panel-pagar');
  if (!el) return;

  const todos = Storage.getFinContasPagar();
  const mesesArr = _finMesesComDados(todos, 'vencimento');
  const f = finFiltrosPagar;

  let items = todos;
  if (f.mes)    items = items.filter(c => c.vencimento && obterMesAno(c.vencimento) === f.mes);
  if (f.status) items = items.filter(c => _finStatusPagarComputado(c) === f.status);

  items = sortarArray(items, 'finPagar', (item, col) => {
    if (col === 'descricao')  return (item.descricao || '').toLowerCase();
    if (col === 'fornecedor') return _finBeneficiarioNome(item.beneficiarioId).toLowerCase();
    if (col === 'vencimento') return item.vencimento || '';
    if (col === 'valor')      return item.valor || 0;
    if (col === 'categoria')  return _finCategoriaNome(item.categoriaId).toLowerCase();
    if (col === 'status')     return _finStatusPagarComputado(item);
    return '';
  });

  const totalPendente = todos.filter(c => _finStatusPagarComputado(c) === 'pendente').reduce((s, c) => s + (Number(c.valor) || 0), 0);
  const totalVencido  = todos.filter(c => _finStatusPagarComputado(c) === 'vencido').reduce((s, c) => s + (Number(c.valor) || 0), 0);

  const sk = sortState.finPagar;
  const thS = (col, label) => {
    const cls = sk.col === col ? (sk.dir === 'asc' ? 'sortable sort-asc' : 'sortable sort-desc') : 'sortable';
    return `<th class="${cls}" onclick="sortarFinPagar('${col}')">${label}</th>`;
  };

  el.innerHTML = `
    <div class="cards-grid fin-sub-cards">
      <div class="card card-orange"><div class="card-icon"></div><div class="card-info">
        <span class="card-value">${formatarMoeda(totalPendente)}</span><span class="card-label">Total Pendente</span></div></div>
      <div class="card card-red"><div class="card-icon"></div><div class="card-info">
        <span class="card-value">${formatarMoeda(totalVencido)}</span><span class="card-label">Total Vencido</span></div></div>
    </div>

    <div class="fin-actions-row">
      <button class="btn-primary" onclick="abrirFormFinPagar()">&#43; Nova Conta a Pagar</button>
    </div>

    <div class="filters-bar">
      <div class="filter-group">
        <label>Mês/Ano (Vencimento)</label>
        <select onchange="finFiltrosPagar.mes=this.value;_renderFinPagar()">
          <option value="">Todos</option>
          ${mesesArr.map(m => `<option value="${esc(m)}" ${f.mes === m ? 'selected' : ''}>${esc(nomeMes(m))}</option>`).join('')}
        </select>
      </div>
      <div class="filter-group">
        <label>Status</label>
        <select onchange="finFiltrosPagar.status=this.value;_renderFinPagar()">
          <option value="">Todos</option>
          <option value="pendente" ${f.status === 'pendente' ? 'selected' : ''}>Pendente</option>
          <option value="pago"     ${f.status === 'pago' ? 'selected' : ''}>Pago</option>
          <option value="vencido"  ${f.status === 'vencido' ? 'selected' : ''}>Vencido</option>
        </select>
      </div>
      <button class="btn-secondary" onclick="finFiltrosPagar={mes:'',status:''};_renderFinPagar()" style="align-self:flex-end">&#10005; Limpar</button>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead><tr>
          ${thS('descricao', 'Descrição')}${thS('fornecedor', 'Fornecedor')}${thS('vencimento', 'Vencimento')}${thS('valor', 'Valor')}${thS('categoria', 'Categoria')}${thS('status', 'Status')}<th>Ações</th>
        </tr></thead>
        <tbody>
          ${items.length ? items.map(c => {
            const st = _finStatusPagarComputado(c);
            return `<tr>
              <td data-label="Descrição">${esc(c.descricao)}${c.recorrente ? ' <span class="badge-auto">&#8635; recorrente</span>' : ''}</td>
              <td data-label="Fornecedor">${esc(_finBeneficiarioNome(c.beneficiarioId))}</td>
              <td data-label="Vencimento">${formatarData(c.vencimento)}</td>
              <td data-label="Valor">${formatarMoeda(c.valor)}</td>
              <td data-label="Categoria">${esc(_finCategoriaNome(c.categoriaId))}</td>
              <td data-label="Status">${_finBadgeStatusContaFin(st, 'Pago')}</td>
              <td class="acoes">
                ${st !== 'pago' ? `<button class="btn-icon btn-success" onclick="abrirModalMarcarPago('${c.id}')" title="Marcar como Pago">&#10003; Pago</button>` : ''}
                <button class="btn-icon btn-edit"   onclick="abrirFormFinPagar('${c.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
                <button class="btn-icon btn-danger" onclick="excluirFinPagar('${c.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
              </td>
            </tr>`;
          }).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:16px">Nenhuma conta a pagar encontrada.</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

function sortarFinPagar(col) {
  const sk = sortState.finPagar;
  sk.dir = sk.col === col ? (sk.dir === 'asc' ? 'desc' : 'asc') : 'asc';
  sk.col = col;
  _renderFinPagar();
}

function abrirFormFinPagar(id) {
  editandoFinPagarId = id || null;
  const c = id ? Storage.getFinContaPagar(id) : null;
  const corpo = `
    <div class="form-grid">
      <div class="form-group" style="grid-column:1/-1">
        <label>Descrição *</label>
        <input type="text" id="fp-descricao" value="${esc(c?.descricao || '')}" placeholder="Descrição da conta">
      </div>
      <div class="form-group">
        <label>Fornecedor/Beneficiário</label>
        <select id="fp-beneficiario">${_finOptsBeneficiarios(c?.beneficiarioId)}</select>
      </div>
      <div class="form-group">
        <label>Valor (R$) *</label>
        <input type="text" id="fp-valor" value="${c?.valor ? formatarMoedaInput(c.valor) : ''}" placeholder="Ex: 500,00">
      </div>
      <div class="form-group">
        <label>Data de Vencimento *</label>
        <input type="date" id="fp-vencimento" value="${c?.vencimento || ''}">
      </div>
      <div class="form-group">
        <label>Categoria</label>
        <select id="fp-categoria">${_finOptsCategorias('despesa', c?.categoriaId)}</select>
      </div>
      <div class="form-group">
        <label>Recorrente?</label>
        <select id="fp-recorrente" onchange="document.getElementById('fp-freq-wrap').style.display=this.value==='sim'?'':'none'">
          <option value="nao" ${(!c || !c.recorrente) ? 'selected' : ''}>Não</option>
          <option value="sim" ${c?.recorrente ? 'selected' : ''}>Sim</option>
        </select>
      </div>
      <div class="form-group" id="fp-freq-wrap" style="${c?.recorrente ? '' : 'display:none'}">
        <label>Frequência</label>
        <select id="fp-frequencia">
          <option value="mensal" ${(!c || c.frequencia === 'mensal') ? 'selected' : ''}>Mensal</option>
          <option value="anual"  ${c?.frequencia === 'anual' ? 'selected' : ''}>Anual</option>
        </select>
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label>Observações</label>
        <input type="text" id="fp-obs" value="${esc(c?.observacoes || '')}" placeholder="Observações (opcional)">
      </div>
    </div>`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary" onclick="salvarFinPagar()">Salvar</button>`;
  abrirModal(id ? 'Editar Conta a Pagar' : '+ Nova Conta a Pagar', corpo, rodape);
}

async function salvarFinPagar() {
  const descricao = getVal('fp-descricao').trim();
  const vencimento = getVal('fp-vencimento');
  const valor = parseBR(getVal('fp-valor'));
  if (!descricao)  { mostrarToast('Informe a descrição.', 'warning'); return; }
  if (!vencimento) { mostrarToast('Informe a data de vencimento.', 'warning'); return; }
  if (!valor)       { mostrarToast('Informe o valor.', 'warning'); return; }

  const existente = editandoFinPagarId ? Storage.getFinContaPagar(editandoFinPagarId) : null;
  const recorrente = getVal('fp-recorrente') === 'sim';
  const item = {
    id: editandoFinPagarId || Storage.generateId(),
    descricao,
    beneficiarioId: getVal('fp-beneficiario') || undefined,
    valor,
    vencimento,
    categoriaId: getVal('fp-categoria') || undefined,
    recorrente,
    frequencia: recorrente ? getVal('fp-frequencia') : undefined,
    observacoes: getVal('fp-obs').trim(),
    status: existente?.status || 'pendente',
    dataCriacao: existente?.dataCriacao || new Date().toISOString(),
  };
  try {
    await Storage.saveFinContaPagar(item);
    mostrarToast(editandoFinPagarId ? 'Conta atualizada!' : 'Conta a pagar cadastrada!', 'success');
    editandoFinPagarId = null;
    fecharModal();
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function excluirFinPagar(id) {
  const c = Storage.getFinContaPagar(id);
  if (!c) return;
  if (!confirmar(`Excluir a conta "${c.descricao}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteFinContaPagar(id);
    mostrarToast('Conta excluída.', 'warning');
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

function abrirModalMarcarPago(id) {
  _finPagarIdMarcando = id;
  const c = Storage.getFinContaPagar(id);
  if (!c) return;
  const corpo = `
    <div class="form-grid">
      <div class="form-group">
        <label>Data do Pagamento *</label>
        <input type="date" id="mp-data" value="${_finHojeISO()}">
      </div>
      <div class="form-group">
        <label>Conta Bancária Debitada *</label>
        <select id="mp-conta">${_finOptsContas()}</select>
      </div>
    </div>`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-success" onclick="confirmarMarcarPago()">&#10003; Confirmar Pagamento</button>`;
  abrirModal(`Marcar "${esc(c.descricao)}" como Pago`, corpo, rodape);
}

async function confirmarMarcarPago() {
  const id = _finPagarIdMarcando;
  const c = Storage.getFinContaPagar(id);
  if (!c) return;
  const dataPagamento = getVal('mp-data');
  const contaId = getVal('mp-conta');
  if (!dataPagamento) { mostrarToast('Informe a data do pagamento.', 'warning'); return; }
  if (!contaId)        { mostrarToast('Selecione a conta bancária.', 'warning'); return; }

  try {
    const transacaoId = Storage.generateId();
    await Storage.saveFinTransacao({
      id: transacaoId,
      tipo: 'saida',
      data: dataPagamento,
      descricao: c.descricao,
      valor: c.valor,
      contaId,
      categoriaId: c.categoriaId,
      beneficiarioId: c.beneficiarioId,
      formaPagamento: 'Transferência',
      observacoes: `Pagamento de conta a pagar: ${c.descricao}`,
      status: 'efetivado',
      origem: { tipo: 'contaPagar', id: c.id },
      dataCriacao: new Date().toISOString(),
    });

    await Storage.saveFinContaPagar({
      ...c, status: 'pago', dataPagamento, contaId, transacaoId,
    });

    if (c.recorrente) {
      await Storage.saveFinContaPagar({
        id: Storage.generateId(),
        descricao: c.descricao,
        beneficiarioId: c.beneficiarioId,
        valor: c.valor,
        vencimento: _finProximaData(c.vencimento, c.frequencia),
        categoriaId: c.categoriaId,
        recorrente: true,
        frequencia: c.frequencia,
        observacoes: c.observacoes,
        status: 'pendente',
        dataCriacao: new Date().toISOString(),
      });
    }

    mostrarToast('Conta marcada como paga!', 'success');
    _finPagarIdMarcando = null;
    fecharModal();
    renderizarFinanceiro();
  } catch (e) {
    mostrarToast('Erro ao marcar como pago: ' + e.message, 'error');
  }
}

// ─────────────────────────────────────────────────────────
// CONTAS A RECEBER
// ─────────────────────────────────────────────────────────

function _finStatusReceberComputado(c) {
  if (c.status === 'recebido') return 'recebido';
  if (c.vencimento && c.vencimento < _finHojeISO()) return 'vencido';
  return 'pendente';
}

function _renderFinReceber() {
  const el = document.getElementById('fin-panel-receber');
  if (!el) return;

  const todos = Storage.getFinContasReceber();
  const mesesArr = _finMesesComDados(todos, 'vencimento');
  const f = finFiltrosReceber;

  let items = todos;
  if (f.mes)    items = items.filter(c => c.vencimento && obterMesAno(c.vencimento) === f.mes);
  if (f.status) items = items.filter(c => _finStatusReceberComputado(c) === f.status);

  items = sortarArray(items, 'finReceber', (item, col) => {
    if (col === 'descricao')  return (item.descricao || '').toLowerCase();
    if (col === 'cliente')    return (item.cliente || '').toLowerCase();
    if (col === 'vencimento') return item.vencimento || '';
    if (col === 'valor')      return item.valor || 0;
    if (col === 'categoria')  return _finCategoriaNome(item.categoriaId).toLowerCase();
    if (col === 'status')     return _finStatusReceberComputado(item);
    return '';
  });

  const totalPendente = todos.filter(c => _finStatusReceberComputado(c) === 'pendente').reduce((s, c) => s + (Number(c.valor) || 0), 0);
  const totalVencido  = todos.filter(c => _finStatusReceberComputado(c) === 'vencido').reduce((s, c) => s + (Number(c.valor) || 0), 0);

  const sk = sortState.finReceber;
  const thS = (col, label) => {
    const cls = sk.col === col ? (sk.dir === 'asc' ? 'sortable sort-asc' : 'sortable sort-desc') : 'sortable';
    return `<th class="${cls}" onclick="sortarFinReceber('${col}')">${label}</th>`;
  };

  el.innerHTML = `
    <div class="cards-grid fin-sub-cards">
      <div class="card card-orange"><div class="card-icon"></div><div class="card-info">
        <span class="card-value">${formatarMoeda(totalPendente)}</span><span class="card-label">Total Pendente</span></div></div>
      <div class="card card-red"><div class="card-icon"></div><div class="card-info">
        <span class="card-value">${formatarMoeda(totalVencido)}</span><span class="card-label">Total Vencido</span></div></div>
    </div>

    <div class="fin-actions-row">
      <button class="btn-primary" onclick="abrirFormFinReceber()">&#43; Nova Conta a Receber</button>
    </div>

    <div class="filters-bar">
      <div class="filter-group">
        <label>Mês/Ano (Vencimento)</label>
        <select onchange="finFiltrosReceber.mes=this.value;_renderFinReceber()">
          <option value="">Todos</option>
          ${mesesArr.map(m => `<option value="${esc(m)}" ${f.mes === m ? 'selected' : ''}>${esc(nomeMes(m))}</option>`).join('')}
        </select>
      </div>
      <div class="filter-group">
        <label>Status</label>
        <select onchange="finFiltrosReceber.status=this.value;_renderFinReceber()">
          <option value="">Todos</option>
          <option value="pendente" ${f.status === 'pendente' ? 'selected' : ''}>Pendente</option>
          <option value="recebido" ${f.status === 'recebido' ? 'selected' : ''}>Recebido</option>
          <option value="vencido"  ${f.status === 'vencido' ? 'selected' : ''}>Vencido</option>
        </select>
      </div>
      <button class="btn-secondary" onclick="finFiltrosReceber={mes:'',status:''};_renderFinReceber()" style="align-self:flex-end">&#10005; Limpar</button>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead><tr>
          ${thS('descricao', 'Descrição')}${thS('cliente', 'Cliente')}${thS('vencimento', 'Vencimento')}${thS('valor', 'Valor')}${thS('categoria', 'Categoria')}${thS('status', 'Status')}<th>Ações</th>
        </tr></thead>
        <tbody>
          ${items.length ? items.map(c => {
            const st = _finStatusReceberComputado(c);
            return `<tr>
              <td data-label="Descrição">${esc(c.descricao)}${c.recorrente ? ' <span class="badge-auto">&#8635; recorrente</span>' : ''}</td>
              <td data-label="Cliente">${esc(c.cliente || '—')}</td>
              <td data-label="Vencimento">${formatarData(c.vencimento)}</td>
              <td data-label="Valor">${formatarMoeda(c.valor)}</td>
              <td data-label="Categoria">${esc(_finCategoriaNome(c.categoriaId))}</td>
              <td data-label="Status">${_finBadgeStatusContaFin(st, 'Recebido')}</td>
              <td class="acoes">
                ${st !== 'recebido' ? `<button class="btn-icon btn-success" onclick="abrirModalMarcarRecebido('${c.id}')" title="Marcar como Recebido">&#10003; Recebido</button>` : ''}
                <button class="btn-icon btn-edit"   onclick="abrirFormFinReceber('${c.id}')" title="Editar"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/></svg></button>
                <button class="btn-icon btn-danger" onclick="excluirFinReceber('${c.id}')" title="Excluir"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
              </td>
            </tr>`;
          }).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:16px">Nenhuma conta a receber encontrada.</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

function sortarFinReceber(col) {
  const sk = sortState.finReceber;
  sk.dir = sk.col === col ? (sk.dir === 'asc' ? 'desc' : 'asc') : 'asc';
  sk.col = col;
  _renderFinReceber();
}

function abrirFormFinReceber(id) {
  editandoFinReceberId = id || null;
  const c = id ? Storage.getFinContaReceber(id) : null;
  const corpo = `
    <div class="form-grid">
      <div class="form-group" style="grid-column:1/-1">
        <label>Descrição *</label>
        <input type="text" id="fr-descricao" value="${esc(c?.descricao || '')}" placeholder="Descrição da conta">
      </div>
      <div class="form-group">
        <label>Cliente</label>
        <input type="text" id="fr-cliente" value="${esc(c?.cliente || '')}" placeholder="Nome do cliente">
      </div>
      <div class="form-group">
        <label>Valor (R$) *</label>
        <input type="text" id="fr-valor" value="${c?.valor ? formatarMoedaInput(c.valor) : ''}" placeholder="Ex: 500,00">
      </div>
      <div class="form-group">
        <label>Data de Vencimento *</label>
        <input type="date" id="fr-vencimento" value="${c?.vencimento || ''}">
      </div>
      <div class="form-group">
        <label>Categoria</label>
        <select id="fr-categoria">${_finOptsCategorias('receita', c?.categoriaId)}</select>
      </div>
      <div class="form-group">
        <label>Recorrente?</label>
        <select id="fr-recorrente" onchange="document.getElementById('fr-freq-wrap').style.display=this.value==='sim'?'':'none'">
          <option value="nao" ${(!c || !c.recorrente) ? 'selected' : ''}>Não</option>
          <option value="sim" ${c?.recorrente ? 'selected' : ''}>Sim</option>
        </select>
      </div>
      <div class="form-group" id="fr-freq-wrap" style="${c?.recorrente ? '' : 'display:none'}">
        <label>Frequência</label>
        <select id="fr-frequencia">
          <option value="mensal" ${(!c || c.frequencia === 'mensal') ? 'selected' : ''}>Mensal</option>
          <option value="anual"  ${c?.frequencia === 'anual' ? 'selected' : ''}>Anual</option>
        </select>
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label>Observações</label>
        <input type="text" id="fr-obs" value="${esc(c?.observacoes || '')}" placeholder="Observações (opcional)">
      </div>
    </div>`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-primary" onclick="salvarFinReceber()">Salvar</button>`;
  abrirModal(id ? 'Editar Conta a Receber' : '+ Nova Conta a Receber', corpo, rodape);
}

async function salvarFinReceber() {
  const descricao = getVal('fr-descricao').trim();
  const vencimento = getVal('fr-vencimento');
  const valor = parseBR(getVal('fr-valor'));
  if (!descricao)  { mostrarToast('Informe a descrição.', 'warning'); return; }
  if (!vencimento) { mostrarToast('Informe a data de vencimento.', 'warning'); return; }
  if (!valor)       { mostrarToast('Informe o valor.', 'warning'); return; }

  const existente = editandoFinReceberId ? Storage.getFinContaReceber(editandoFinReceberId) : null;
  const recorrente = getVal('fr-recorrente') === 'sim';
  const item = {
    id: editandoFinReceberId || Storage.generateId(),
    descricao,
    cliente: getVal('fr-cliente').trim(),
    valor,
    vencimento,
    categoriaId: getVal('fr-categoria') || undefined,
    recorrente,
    frequencia: recorrente ? getVal('fr-frequencia') : undefined,
    observacoes: getVal('fr-obs').trim(),
    status: existente?.status || 'pendente',
    dataCriacao: existente?.dataCriacao || new Date().toISOString(),
  };
  try {
    await Storage.saveFinContaReceber(item);
    mostrarToast(editandoFinReceberId ? 'Conta atualizada!' : 'Conta a receber cadastrada!', 'success');
    editandoFinReceberId = null;
    fecharModal();
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao salvar: ' + e.message, 'error'); }
}

async function excluirFinReceber(id) {
  const c = Storage.getFinContaReceber(id);
  if (!c) return;
  if (!confirmar(`Excluir a conta "${c.descricao}"?\nEsta ação não pode ser desfeita.`)) return;
  try {
    await Storage.deleteFinContaReceber(id);
    mostrarToast('Conta excluída.', 'warning');
    renderizarFinanceiro();
  } catch (e) { mostrarToast('Erro ao excluir: ' + e.message, 'error'); }
}

function abrirModalMarcarRecebido(id) {
  _finReceberIdMarcando = id;
  const c = Storage.getFinContaReceber(id);
  if (!c) return;
  const corpo = `
    <div class="form-grid">
      <div class="form-group">
        <label>Data do Recebimento *</label>
        <input type="date" id="mr-data" value="${_finHojeISO()}">
      </div>
      <div class="form-group">
        <label>Conta Bancária Creditada *</label>
        <select id="mr-conta">${_finOptsContas()}</select>
      </div>
    </div>`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
    <button class="btn-success" onclick="confirmarMarcarRecebido()">&#10003; Confirmar Recebimento</button>`;
  abrirModal(`Marcar "${esc(c.descricao)}" como Recebido`, corpo, rodape);
}

async function confirmarMarcarRecebido() {
  const id = _finReceberIdMarcando;
  const c = Storage.getFinContaReceber(id);
  if (!c) return;
  const dataRecebimento = getVal('mr-data');
  const contaId = getVal('mr-conta');
  if (!dataRecebimento) { mostrarToast('Informe a data do recebimento.', 'warning'); return; }
  if (!contaId)          { mostrarToast('Selecione a conta bancária.', 'warning'); return; }

  try {
    const transacaoId = Storage.generateId();
    await Storage.saveFinTransacao({
      id: transacaoId,
      tipo: 'entrada',
      data: dataRecebimento,
      descricao: c.descricao,
      valor: c.valor,
      contaId,
      categoriaId: c.categoriaId,
      formaPagamento: 'Transferência',
      observacoes: `Recebimento de conta a receber: ${c.descricao}${c.cliente ? ' — ' + c.cliente : ''}`,
      status: 'efetivado',
      origem: { tipo: 'contaReceber', id: c.id },
      dataCriacao: new Date().toISOString(),
    });

    await Storage.saveFinContaReceber({
      ...c, status: 'recebido', dataRecebimento, contaId, transacaoId,
    });

    if (c.recorrente) {
      await Storage.saveFinContaReceber({
        id: Storage.generateId(),
        descricao: c.descricao,
        cliente: c.cliente,
        valor: c.valor,
        vencimento: _finProximaData(c.vencimento, c.frequencia),
        categoriaId: c.categoriaId,
        recorrente: true,
        frequencia: c.frequencia,
        observacoes: c.observacoes,
        status: 'pendente',
        dataCriacao: new Date().toISOString(),
      });
    }

    mostrarToast('Conta marcada como recebida!', 'success');
    _finReceberIdMarcando = null;
    fecharModal();
    renderizarFinanceiro();
  } catch (e) {
    mostrarToast('Erro ao marcar como recebido: ' + e.message, 'error');
  }
}

// ─────────────────────────────────────────────────────────
// PEDIDOS A RECEBER (baixas parciais dos pedidos de venda)
// ─────────────────────────────────────────────────────────
// Todo pedido importado a partir de FIN_PEDIDOS_INICIO vira automaticamente
// uma pendência no valor do pedido. Cada pagamento do cliente é uma "baixa"
// guardada no próprio pedido (p.baixas). Baixa num banco gera uma transação
// de entrada no Financeiro; baixa num fornecedor gera um lançamento de
// pagamento na aba Fornecedores.

const FIN_PEDIDOS_INICIO = '2026-11-01';
const FORMAS_BAIXA_PEDIDO = ['Cartão de Crédito', 'Link de Pagamento', 'PIX', 'Dinheiro', 'Cheque', 'Boleto'];

let finFiltrosPedidos = { status: 'aberto', mes: '', busca: '' };

function baixasPedido(p) {
  return Array.isArray(p.baixas) ? p.baixas : [];
}
function totalBaixasPedido(p) {
  return baixasPedido(p).reduce((s, b) => s + (Number(b.valor) || 0), 0);
}
function saldoPedido(p) {
  return Math.max(0, (Number(p.valorTotal) || 0) - totalBaixasPedido(p));
}
function previstosPedido(p) {
  return Array.isArray(p.previstos) ? p.previstos : [];
}
function totalPrevistosPedido(p) {
  return previstosPedido(p).reduce((s, v) => s + (Number(v.valor) || 0), 0);
}
// O que de fato vai ser cobrado na entrega: falta receber menos o que já está lançado (ex.: boletos)
function receberNaEntregaPedido(p) {
  return Math.max(0, saldoPedido(p) - totalPrevistosPedido(p));
}
function pedidoNoControleFin(p) {
  return (p.data || '') >= FIN_PEDIDOS_INICIO;
}
function statusFinPedido(p) {
  if (totalBaixasPedido(p) <= 0) return 'sem';
  if (saldoPedido(p) <= 0.009) return 'quitado';
  return 'parcial';
}
function badgeStatusFinPedido(st) {
  if (st === 'quitado') return '<span class="badge badge-entregue">Quitado</span>';
  if (st === 'parcial') return '<span class="badge badge-receb-parcial">Parcial</span>';
  return '<span class="badge badge-entrada-sem">Sem pagamento</span>';
}
function _nomeBanco(c) {
  const banco = (c.banco || '').trim(), nome = (c.nome || '').trim();
  return !banco || nome.toLowerCase().includes(banco.toLowerCase()) ? nome : `${banco} ${nome}`;
}
function _nomeDestinoBaixa(b) {
  if (b.fornecedor) return `Fornecedor: ${b.fornecedor}`;
  const c = Storage.getFinConta(b.contaId);
  return c ? _nomeBanco(c) : '—';
}
function _optsDestinoBaixa() {
  const bancos = Storage.getFinContas().map(c =>
    `<option value="conta:${c.id}">${esc(_nomeBanco(c))}</option>`).join('');
  const forns = FORNECEDORES_LISTA.map(f => `<option value="forn:${esc(f)}">${esc(f)}</option>`).join('');
  return `<option value="">Selecione...</option>
    <optgroup label="Bancos">${bancos}</optgroup>
    <optgroup label="Fornecedores (cliente pagou direto)">${forns}</optgroup>`;
}

function dataQuitacaoPedido(p) {
  return baixasPedido(p).reduce((m, b) => (b.data || '') > m ? b.data : m, '');
}
function resumoPagamentosPedido(p) {
  return [...baixasPedido(p)].sort((a, b) => (a.data || '').localeCompare(b.data || ''))
    .map(b => `<div><strong>${formatarMoeda(Number(b.valor) || 0)}</strong> · ${esc(b.forma || '—')} · ${esc(_nomeDestinoBaixa(b))} <small>(${formatarData(b.data)})</small></div>`).join('');
}

function _renderFinPedidos() {
  const el = document.getElementById('fin-panel-pedidos');
  if (!el) return;

  const todos = Storage.getPedidos().filter(pedidoNoControleFin);
  const f = finFiltrosPedidos;

  let base = todos;
  if (f.mes)   base = base.filter(p => obterMesAno(p.data) === f.mes);
  if (f.busca) base = base.filter(p =>
    (p.numeroPedido || '').toLowerCase().includes(f.busca) ||
    (p.cliente?.nome || '').toLowerCase().includes(f.busca));

  let items = base.filter(p => statusFinPedido(p) !== 'quitado');
  if (f.status && f.status !== 'aberto') items = items.filter(p => statusFinPedido(p) === f.status);

  let quitados = base.filter(p => statusFinPedido(p) === 'quitado');
  quitados = sortarArray(quitados, 'finPedidosQ', (p, col) => {
    if (col === 'numero')    return p.numeroPedido || '';
    if (col === 'data')      return p.data || '';
    if (col === 'cliente')   return (p.cliente?.nome || '').toLowerCase();
    if (col === 'valor')     return Number(p.valorTotal) || 0;
    if (col === 'quitadoEm') return dataQuitacaoPedido(p);
    return '';
  });

  items = sortarArray(items, 'finPedidos', (p, col) => {
    if (col === 'numero')   return p.numeroPedido || '';
    if (col === 'data')     return p.data || '';
    if (col === 'cliente')  return (p.cliente?.nome || '').toLowerCase();
    if (col === 'valor')    return Number(p.valorTotal) || 0;
    if (col === 'recebido') return totalBaixasPedido(p);
    if (col === 'falta')    return saldoPedido(p);
    if (col === 'previsto') return totalPrevistosPedido(p);
    if (col === 'entrega')  return receberNaEntregaPedido(p);
    if (col === 'status')   return statusFinPedido(p);
    return '';
  });

  const abertos      = todos.filter(p => statusFinPedido(p) !== 'quitado');
  const totalReceber = abertos.reduce((s, p) => s + saldoPedido(p), 0);
  const semPag       = todos.filter(p => statusFinPedido(p) === 'sem');
  const totalSemPag  = semPag.reduce((s, p) => s + saldoPedido(p), 0);
  const naEntregaPeds = abertos.filter(p => receberNaEntregaPedido(p) > 0.009);
  const totalNaEntrega = naEntregaPeds.reduce((s, p) => s + receberNaEntregaPedido(p), 0);

  const mesesArr = _finMesesComDados(todos, 'data');
  const sk = sortState.finPedidos;
  const thS = (col, label) => {
    const cls = sk.col === col ? (sk.dir === 'asc' ? 'sortable sort-asc' : 'sortable sort-desc') : 'sortable';
    return `<th class="${cls}" onclick="sortarFinPedidos('${col}')">${label}</th>`;
  };
  const skQ = sortState.finPedidosQ;
  const thQ = (col, label) => {
    const cls = skQ.col === col ? (skQ.dir === 'asc' ? 'sortable sort-asc' : 'sortable sort-desc') : 'sortable';
    return `<th class="${cls}" onclick="sortarFinPedidos('${col}','finPedidosQ')">${label}</th>`;
  };

  el.innerHTML = `
    <div class="cards-grid fin-sub-cards">
      <div class="card card-orange"><div class="card-icon"></div><div class="card-info">
        <span class="card-value">${formatarMoeda(totalReceber)}</span><span class="card-label">Total a Receber de Pedidos (${abertos.length})</span></div></div>
      <div class="card card-red card-link" onclick="finFiltrosPedidos.status='sem';_renderFinPedidos()" title="Ver pedidos sem nenhum pagamento"><div class="card-icon"></div><div class="card-info">
        <span class="card-value">${formatarMoeda(totalSemPag)}</span><span class="card-label">Sem Nenhum Pagamento (${semPag.length})</span></div></div>
      <div class="card card-green"><div class="card-icon"></div><div class="card-info">
        <span class="card-value">${formatarMoeda(totalNaEntrega)}</span><span class="card-label">A Receber na Entrega (${naEntregaPeds.length})</span></div></div>
    </div>

    <div class="filters-bar">
      <div class="filter-group">
        <label>Situação</label>
        <select onchange="finFiltrosPedidos.status=this.value;_renderFinPedidos()">
          <option value="aberto"  ${f.status === 'aberto'  ? 'selected' : ''}>Em aberto (sem pagamento + parcial)</option>
          <option value="sem"     ${f.status === 'sem'     ? 'selected' : ''}>Sem nenhum pagamento</option>
          <option value="parcial" ${f.status === 'parcial' ? 'selected' : ''}>Pagamento parcial</option>
        </select>
      </div>
      <div class="filter-group">
        <label>Mês do Pedido</label>
        <select onchange="finFiltrosPedidos.mes=this.value;_renderFinPedidos()">
          <option value="">Todos</option>
          ${mesesArr.map(m => `<option value="${esc(m)}" ${f.mes === m ? 'selected' : ''}>${esc(nomeMes(m))}</option>`).join('')}
        </select>
      </div>
      <div class="filter-group">
        <label>Buscar</label>
        <input type="text" class="search-input" id="fin-ped-busca" value="${esc(f.busca)}" placeholder="Cliente ou nº do pedido..."
          oninput="finFiltrosPedidos.busca=this.value.toLowerCase();_renderFinPedidos();const i=document.getElementById('fin-ped-busca');i.focus();i.setSelectionRange(i.value.length,i.value.length)">
      </div>
      <button class="btn-secondary" onclick="finFiltrosPedidos={status:'aberto',mes:'',busca:''};_renderFinPedidos()" style="align-self:flex-end">&#10005; Limpar</button>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead><tr>
          ${thS('numero', 'Nº Pedido')}${thS('data', 'Data')}${thS('cliente', 'Cliente')}${thS('valor', 'Valor do Pedido')}${thS('recebido', 'Recebido')}${thS('falta', 'Falta Receber')}${thS('entrega', 'Receber na Entrega')}${thS('status', 'Situação')}<th>Ações</th>
        </tr></thead>
        <tbody>
          ${items.length ? items.map(p => {
            const st = statusFinPedido(p);
            return `<tr class="${st === 'sem' ? 'row-sem-entrada' : ''}">
              <td data-label="Nº Pedido"><strong>#${esc(p.numeroPedido || '—')}</strong></td>
              <td data-label="Data">${formatarData(p.data)}</td>
              <td data-label="Cliente">${esc(p.cliente?.nome || '—')}</td>
              <td data-label="Valor do Pedido">${formatarMoeda(Number(p.valorTotal) || 0)}</td>
              <td data-label="Recebido">${formatarMoeda(totalBaixasPedido(p))}</td>
              <td data-label="Falta Receber">${formatarMoeda(saldoPedido(p))}</td>
              <td data-label="Receber na Entrega"><strong>${formatarMoeda(receberNaEntregaPedido(p))}</strong></td>
              <td data-label="Situação">${badgeStatusFinPedido(st)}</td>
              <td class="acoes">
                <button class="btn-icon btn-success" onclick="abrirBaixasPedido('${p.id}')" title="Dar baixa / ver pagamentos">&#36; Dar baixa</button>
              </td>
            </tr>`;
          }).join('') : `<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:16px">Nenhum pedido em aberto.</td></tr>`}
        </tbody>
      </table>
    </div>

    <div class="finalizados-divider">
      <span>&#10003; Pedidos Quitados (${quitados.length})</span>
    </div>

    <div class="table-wrapper">
      <table class="data-table table-finalizados">
        <thead><tr>
          ${thQ('numero', 'Nº Pedido')}${thQ('data', 'Data')}${thQ('cliente', 'Cliente')}${thQ('valor', 'Valor')}${thQ('quitadoEm', 'Quitado em')}<th>Como pagou</th><th>Ações</th>
        </tr></thead>
        <tbody>
          ${quitados.length ? quitados.map(p => `<tr>
              <td data-label="Nº Pedido"><strong>#${esc(p.numeroPedido || '—')}</strong></td>
              <td data-label="Data">${formatarData(p.data)}</td>
              <td data-label="Cliente">${esc(p.cliente?.nome || '—')}</td>
              <td data-label="Valor">${formatarMoeda(Number(p.valorTotal) || 0)}</td>
              <td data-label="Quitado em">${formatarData(dataQuitacaoPedido(p))}</td>
              <td data-label="Como pagou" class="fin-como-pagou">${resumoPagamentosPedido(p)}</td>
              <td class="acoes">
                <button class="btn-icon btn-info" onclick="abrirBaixasPedido('${p.id}')" title="Ver pagamentos">Pagamentos</button>
              </td>
            </tr>`).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:16px">Nenhum pedido quitado encontrado.</td></tr>`}
        </tbody>
      </table>
    </div>

    <p class="fin-ped-nota">Pedidos de ${formatarData(FIN_PEDIDOS_INICIO)} em diante. Os anteriores já estão quitados no processo antigo.</p>`;
}

function sortarFinPedidos(col, tabela = 'finPedidos') {
  const sk = sortState[tabela];
  sk.dir = sk.col === col ? (sk.dir === 'asc' ? 'desc' : 'asc') : 'asc';
  sk.col = col;
  _renderFinPedidos();
}

function abrirBaixasPedido(id) {
  const p = Storage.getPedido(id);
  if (!p) return;
  const total     = Number(p.valorTotal) || 0;
  const recebido  = totalBaixasPedido(p);
  const falta     = saldoPedido(p);
  const previsto  = totalPrevistosPedido(p);
  const naEntrega = receberNaEntregaPedido(p);
  const baixas    = [...baixasPedido(p)].sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  const previstos = previstosPedido(p);

  const lista = baixas.length ? `
    <div class="table-wrapper" style="margin-bottom:16px">
      <table class="data-table">
        <thead><tr><th>Data</th><th>Valor</th><th>Recebido em</th><th>Forma</th><th></th></tr></thead>
        <tbody>${baixas.map(b => `<tr>
          <td>${formatarData(b.data)}</td>
          <td><strong>${formatarMoeda(Number(b.valor) || 0)}</strong></td>
          <td>${esc(_nomeDestinoBaixa(b))}</td>
          <td>${esc(b.forma || '—')}</td>
          <td><button class="btn-icon btn-danger" title="Excluir esta baixa" onclick="excluirBaixaPedido('${p.id}','${b.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button></td>
        </tr>`).join('')}</tbody>
      </table>
    </div>` : '<p class="fin-ped-sem-baixa">Nenhum pagamento com baixa ainda.</p>';

  const listaPrev = previstos.length ? `
    <h3 style="margin:16px 0 10px">Lançado, aguardando baixa</h3>
    <div class="table-wrapper fin-prev-box" style="margin-bottom:16px">
      <table class="data-table">
        <thead><tr><th>Valor</th><th>Forma</th><th>Vencimento</th><th>Obs.</th><th></th></tr></thead>
        <tbody>${previstos.map(v => `<tr>
          <td><strong>${formatarMoeda(Number(v.valor) || 0)}</strong></td>
          <td>${esc(v.forma || '—')}</td>
          <td>${v.data ? formatarData(v.data) : '—'}</td>
          <td>${esc(v.obs || '—')}</td>
          <td class="acoes">
            <button class="btn-icon btn-success" title="Financeiro confirmou: dar baixa" onclick="usarPrevistoParaBaixa('${p.id}','${v.id}')">&#10003; Dar baixa</button>
            <button class="btn-icon btn-danger" title="Excluir lançamento" onclick="excluirPrevistoPedido('${p.id}','${v.id}')"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
          </td>
        </tr>`).join('')}</tbody>
      </table>
    </div>` : '';

  const form = falta > 0.009 ? `
    <h3 style="margin:8px 0 4px" id="bx-form-titulo">Novo pagamento</h3>
    <p class="fin-ped-ajuda">Recebeu? Preencha tudo e clique em <strong>Dar baixa</strong>.
      Vai ser boleto e ainda não tem o ok do financeiro? Preencha valor e forma e clique em <strong>Só lançar</strong>.</p>
    <input type="hidden" id="bx-previsto-id" value="">
    <div class="form-grid">
      <div class="form-group">
        <label>Valor (R$) *</label>
        <input type="text" id="bx-valor" value="${formatarMoedaInput(naEntrega > 0.009 ? naEntrega : falta)}" oninput="_bxSincronizarConsiderado()">
      </div>
      <div class="form-group">
        <label id="bx-data-label">Data do pagamento / vencimento</label>
        <input type="date" id="bx-data" value="${_finHojeISO()}">
      </div>
      <div class="form-group">
        <label>Recebido em (banco) — só para baixa</label>
        <select id="bx-destino" onchange="_bxToggleConsiderado()">${_optsDestinoBaixa()}</select>
      </div>
      <div class="form-group">
        <label>Forma de pagamento *</label>
        <select id="bx-forma"><option value="">Selecione...</option>${FORMAS_BAIXA_PEDIDO.map(f => `<option>${f}</option>`).join('')}</select>
      </div>
      <div class="form-group" id="bx-considerado-wrap" style="display:none">
        <label>Valor considerado pelo fornecedor (R$)</label>
        <input type="text" id="bx-considerado" value="${formatarMoedaInput(naEntrega > 0.009 ? naEntrega : falta)}" data-manual="">
      </div>
      <div class="form-group">
        <label>Observação (opcional)</label>
        <input type="text" id="bx-obs" placeholder="Ex.: 3 boletos 30/60/90">
      </div>
    </div>` : '<p class="fin-ped-quitado">&#10003; Pedido quitado.</p>';

  const corpo = `
    <div class="modal-info-grid">
      <div class="info-item"><span class="info-label">Cliente</span><span class="info-value">${esc(p.cliente?.nome || '—')}</span></div>
      <div class="info-item"><span class="info-label">Valor do pedido</span><span class="info-value">${formatarMoeda(total)}</span></div>
      <div class="info-item"><span class="info-label">Recebido (com baixa)</span><span class="info-value" style="color:#15803d">${formatarMoeda(recebido)}</span></div>
      <div class="info-item"><span class="info-label">Lançado sem baixa</span><span class="info-value" style="color:#1d4ed8">${formatarMoeda(previsto)}</span></div>
      <div class="info-item"><span class="info-label">Receber na entrega</span><span class="info-value valor-destaque">${formatarMoeda(naEntrega)}</span></div>
    </div>
    <h3 style="margin:16px 0 10px">Pagamentos com baixa</h3>
    ${lista}
    ${listaPrev}
    ${form}`;
  const rodape = `
    <button class="btn-secondary" onclick="fecharModal()">Fechar</button>
    ${falta > 0.009 ? `
      <button class="btn-primary" id="bx-btn-lancar" onclick="lancarPrevistoPedido('${p.id}')" title="Registra o valor sem dar baixa">Só lançar (sem baixa)</button>
      <button class="btn-success" onclick="confirmarBaixaPedido('${p.id}')">&#10003; Dar baixa</button>` : ''}`;
  abrirModal(`Pedido #${p.numeroPedido || ''} — Recebimentos`, corpo, rodape);
}

async function lancarPrevistoPedido(id) {
  const p = Storage.getPedido(id);
  if (!p) return;
  const valor = parseBR(getVal('bx-valor'));
  const forma = getVal('bx-forma');
  const data  = getVal('bx-data');
  const obs   = (getVal('bx-obs') || '').trim();
  const livre = receberNaEntregaPedido(p);

  if (!(valor > 0))          { mostrarToast('Informe o valor.', 'warning'); return; }
  if (valor > livre + 0.009) { mostrarToast(`O valor passa do que falta receber na entrega (${formatarMoeda(livre)}).`, 'warning'); return; }
  if (!forma)                { mostrarToast('Escolha a forma de pagamento (ex.: Boleto).', 'warning'); return; }

  const prev = { id: Storage.generateId(), valor, forma, data: data || '', obs, dataCriacao: new Date().toISOString() };
  p.previstos = [...previstosPedido(p), prev];
  try {
    await Storage.savePedido(p);
    mostrarToast('Lançado! Dê baixa quando o financeiro confirmar.', 'success');
    abrirBaixasPedido(p.id);
    if (paginaAtual === 'financeiro') renderizarFinanceiro();
  } catch (e) {
    mostrarToast('Erro ao lançar: ' + e.message, 'error');
  }
}

function usarPrevistoParaBaixa(pedidoId, prevId) {
  const p = Storage.getPedido(pedidoId);
  const v = p && previstosPedido(p).find(x => x.id === prevId);
  if (!v) return;
  setVal('bx-previsto-id', prevId);
  setVal('bx-valor', formatarMoedaInput(Number(v.valor) || 0));
  setVal('bx-considerado', formatarMoedaInput(Number(v.valor) || 0));
  setVal('bx-forma', v.forma || '');
  setVal('bx-obs', v.obs || '');
  setVal('bx-data', _finHojeISO());
  const t = document.getElementById('bx-form-titulo');
  if (t) t.innerHTML = `Dar baixa do lançamento de ${formatarMoeda(Number(v.valor) || 0)} (${esc(v.forma || '')})`;
  const btn = document.getElementById('bx-btn-lancar');
  if (btn) btn.style.display = 'none';
  const dest = document.getElementById('bx-destino');
  if (dest) { dest.scrollIntoView({ behavior: 'smooth', block: 'center' }); dest.focus(); }
  mostrarToast('Escolha o banco e clique em Dar baixa.', 'info');
}

async function excluirPrevistoPedido(pedidoId, prevId) {
  const p = Storage.getPedido(pedidoId);
  const v = p && previstosPedido(p).find(x => x.id === prevId);
  if (!v) return;
  if (!confirmar(`Excluir o lançamento de ${formatarMoeda(Number(v.valor) || 0)} (${v.forma || ''})?`)) return;
  p.previstos = previstosPedido(p).filter(x => x.id !== prevId);
  try {
    await Storage.savePedido(p);
    mostrarToast('Lançamento excluído.', 'warning');
    abrirBaixasPedido(p.id);
    if (paginaAtual === 'financeiro') renderizarFinanceiro();
  } catch (e) {
    mostrarToast('Erro ao excluir: ' + e.message, 'error');
  }
}

function _bxToggleConsiderado() {
  const ehForn = (getVal('bx-destino') || '').startsWith('forn:');
  // Caixa = dinheiro em espécie: já seleciona a forma Dinheiro
  const dest = getVal('bx-destino') || '';
  if (dest.startsWith('conta:')) {
    const c = Storage.getFinConta(dest.slice(6));
    if (c && _nomeBanco(c).toLowerCase() === 'caixa') setVal('bx-forma', 'Dinheiro');
  }
  const w = document.getElementById('bx-considerado-wrap');
  if (w) w.style.display = ehForn ? '' : 'none';
}
function _bxSincronizarConsiderado() {
  const c = document.getElementById('bx-considerado');
  if (c && !c.dataset.manual) c.value = getVal('bx-valor');
}
document.addEventListener('input', e => {
  if (e.target && e.target.id === 'bx-considerado') e.target.dataset.manual = '1';
});

async function confirmarBaixaPedido(id) {
  const p = Storage.getPedido(id);
  if (!p) return;
  const valor   = parseBR(getVal('bx-valor'));
  const data    = getVal('bx-data');
  const destino = getVal('bx-destino');
  const forma   = getVal('bx-forma');
  const falta   = saldoPedido(p);

  if (!(valor > 0))           { mostrarToast('Informe o valor recebido.', 'warning'); return; }
  if (valor > falta + 0.009)  { mostrarToast(`O valor passa do que falta receber (${formatarMoeda(falta)}).`, 'warning'); return; }
  if (!data)                  { mostrarToast('Informe a data do pagamento.', 'warning'); return; }
  if (!destino)               { mostrarToast('Escolha o banco onde foi recebido.', 'warning'); return; }
  if (!forma)                 { mostrarToast('Escolha a forma de pagamento.', 'warning'); return; }

  const previstoId = getVal('bx-previsto-id') || '';
  const obsBaixa = (getVal('bx-obs') || '').trim();
  const baixa = { id: Storage.generateId(), valor, data, forma, obs: obsBaixa, dataCriacao: new Date().toISOString() };
  const cliente = p.cliente?.nome || '';
  const desc = `Pedido #${p.numeroPedido || ''}${cliente ? ' — ' + cliente : ''}`;

  try {
    if (destino.startsWith('forn:')) {
      const fornecedor = destino.slice(5);
      const valorConsiderado = parseBR(getVal('bx-considerado')) || valor;
      const lancId = Storage.generateId();
      await Storage.saveFornecedor({
        id: lancId, fornecedor, tipo: 'pagamento', data, cliente,
        formaPagamento: forma, valorPago: valor, valorConsiderado,
        observacoes: `${desc} (baixa do pedido)`,
        origem: { tipo: 'pedido', id: p.id, baixaId: baixa.id },
        dataCriacao: new Date().toISOString(),
      });
      Object.assign(baixa, { fornecedor, fornecedorLancId: lancId, valorConsiderado });
    } else {
      const contaId = destino.slice(6);
      const cat = Storage.getFinPlanoContas().find(c => c.tipo === 'receita' && c.nome === 'Vendas de Equipamentos');
      const transacaoId = Storage.generateId();
      await Storage.saveFinTransacao({
        id: transacaoId, tipo: 'entrada', data, descricao: desc, valor, contaId,
        categoriaId: cat ? cat.id : undefined,
        formaPagamento: forma,
        observacoes: 'Baixa de pedido de venda',
        status: 'efetivado',
        origem: { tipo: 'pedido', id: p.id, baixaId: baixa.id },
        dataCriacao: new Date().toISOString(),
      });
      Object.assign(baixa, { contaId, transacaoId });
    }

    p.baixas = [...baixasPedido(p), baixa];
    if (previstoId) p.previstos = previstosPedido(p).filter(x => x.id !== previstoId);
    await Storage.savePedido(p);
    mostrarToast('Baixa registrada!', 'success');
    abrirBaixasPedido(p.id);
    if (paginaAtual === 'financeiro') renderizarFinanceiro();
    if (paginaAtual === 'pedidos') renderizarPedidos();
  } catch (e) {
    mostrarToast('Erro ao dar baixa: ' + e.message, 'error');
  }
}

async function excluirBaixaPedido(pedidoId, baixaId) {
  const p = Storage.getPedido(pedidoId);
  if (!p) return;
  const b = baixasPedido(p).find(x => x.id === baixaId);
  if (!b) return;
  const onde = b.fornecedor ? `e o lançamento no fornecedor ${b.fornecedor}` : 'e a transação no Financeiro';
  if (!confirmar(`Excluir a baixa de ${formatarMoeda(Number(b.valor) || 0)} em ${formatarData(b.data)} ${onde}?\nEsta ação não pode ser desfeita.`)) return;
  try {
    if (b.transacaoId)      await Storage.deleteFinTransacao(b.transacaoId);
    if (b.fornecedorLancId) await Storage.deleteFornecedor(b.fornecedorLancId);
    p.baixas = baixasPedido(p).filter(x => x.id !== baixaId);
    await Storage.savePedido(p);
    mostrarToast('Baixa excluída.', 'warning');
    abrirBaixasPedido(p.id);
    if (paginaAtual === 'financeiro') renderizarFinanceiro();
    if (paginaAtual === 'pedidos') renderizarPedidos();
  } catch (e) {
    mostrarToast('Erro ao excluir: ' + e.message, 'error');
  }
}

// ─────────────────────────────────────────────────────────
// FLUXO DE CAIXA
// ─────────────────────────────────────────────────────────

function _finSaldoInicialAte(dataLimiteISO) {
  const contas = Storage.getFinContas();
  const saldoContas = contas.reduce((s, c) => s + (c.saldoInicial || 0), 0);
  const transacoesAntes = Storage.getFinTransacoes().filter(t =>
    t.status === 'efetivado' && t.data && t.data < dataLimiteISO);
  const saldoTransacoes = transacoesAntes.reduce((s, t) => s + (t.tipo === 'entrada' ? t.valor : -t.valor), 0);
  return saldoContas + saldoTransacoes;
}

function _renderFinFluxo() {
  const el = document.getElementById('fin-panel-fluxo');
  if (!el) return;
  if (!finFluxoMesAno) finFluxoMesAno = _finMesAtual();

  el.innerHTML = `
    <div class="filters-bar">
      <div class="filter-group">
        <label>Mês/Ano</label>
        <select onchange="finFluxoMesAno=this.value;_renderFinFluxo()">${_finOpcoesMesesRelativas(finFluxoMesAno)}</select>
      </div>
    </div>
    <div id="fluxo-conteudo"></div>`;

  _renderFinFluxoConteudo();
}

function _renderFinFluxoConteudo() {
  const cont = document.getElementById('fluxo-conteudo');
  if (!cont) return;

  const [mes, ano] = finFluxoMesAno.split('/').map(Number);
  const primeiroDiaISO = `${ano}-${String(mes).padStart(2, '0')}-01`;
  const diasNoMes = new Date(ano, mes, 0).getDate();

  const saldoInicial = _finSaldoInicialAte(primeiroDiaISO);
  const transacoesMes = Storage.getFinTransacoes().filter(t => t.data && obterMesAno(t.data) === finFluxoMesAno);

  let acumulado = saldoInicial;
  let totalEntradasEfetivadas = 0;
  let totalSaidasEfetivadas = 0;
  const linhas = [];
  const pontosGrafico = [];

  for (let dia = 1; dia <= diasNoMes; dia++) {
    const dataISO = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    const doDia = transacoesMes.filter(t => t.data === dataISO);
    const entPrev = doDia.filter(t => t.tipo === 'entrada' && t.status === 'previsto').reduce((s, t) => s + t.valor, 0);
    const entEfe  = doDia.filter(t => t.tipo === 'entrada' && t.status === 'efetivado').reduce((s, t) => s + t.valor, 0);
    const saiPrev = doDia.filter(t => t.tipo === 'saida'   && t.status === 'previsto').reduce((s, t) => s + t.valor, 0);
    const saiEfe  = doDia.filter(t => t.tipo === 'saida'   && t.status === 'efetivado').reduce((s, t) => s + t.valor, 0);
    const saldoDia = entEfe - saiEfe;
    acumulado += saldoDia;
    totalEntradasEfetivadas += entEfe;
    totalSaidasEfetivadas   += saiEfe;

    linhas.push({ dia, entPrev, entEfe, saiPrev, saiEfe, saldoDia, acumulado, vazio: !(entPrev || entEfe || saiPrev || saiEfe) });
    pontosGrafico.push({ dia, acumulado });
  }

  const saldoFinal = acumulado;

  cont.innerHTML = `
    <div class="cards-grid fin-sub-cards">
      <div class="card card-blue"><div class="card-icon"></div><div class="card-info">
        <span class="card-value">${formatarMoeda(saldoInicial)}</span><span class="card-label">Saldo Inicial</span></div></div>
      <div class="card card-green"><div class="card-icon">&#8593;</div><div class="card-info">
        <span class="card-value">${formatarMoeda(totalEntradasEfetivadas)}</span><span class="card-label">Total Entradas</span></div></div>
      <div class="card card-red"><div class="card-icon">&#8595;</div><div class="card-info">
        <span class="card-value">${formatarMoeda(totalSaidasEfetivadas)}</span><span class="card-label">Total Saídas</span></div></div>
      <div class="card card-purple"><div class="card-icon"></div><div class="card-info">
        <span class="card-value">${formatarMoeda(saldoFinal)}</span><span class="card-label">Saldo Final</span></div></div>
    </div>

    <div class="rel-container">
      <h2 class="rel-title">Evolução do Saldo — ${esc(nomeMes(finFluxoMesAno))}</h2>
      <div class="rel-chart-wrapper"><canvas id="fluxo-chart"></canvas></div>
    </div>

    <div class="table-wrapper">
      <table class="data-table fin-fluxo-table">
        <thead><tr>
          <th>Dia</th><th>Entradas Previstas</th><th>Entradas Efetivadas</th>
          <th>Saídas Previstas</th><th>Saídas Efetivadas</th><th>Saldo do Dia</th><th>Saldo Acumulado</th>
        </tr></thead>
        <tbody>
          ${linhas.map(l => `
            <tr class="${l.vazio ? 'fin-fluxo-linha-vazia' : ''}">
              <td data-label="Dia">${String(l.dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}</td>
              <td data-label="Entradas Previstas">${l.entPrev ? formatarMoeda(l.entPrev) : '—'}</td>
              <td data-label="Entradas Efetivadas">${l.entEfe ? formatarMoeda(l.entEfe) : '—'}</td>
              <td data-label="Saídas Previstas">${l.saiPrev ? formatarMoeda(l.saiPrev) : '—'}</td>
              <td data-label="Saídas Efetivadas">${l.saiEfe ? formatarMoeda(l.saiEfe) : '—'}</td>
              <td data-label="Saldo do Dia" style="color:${l.saldoDia >= 0 ? '#16a34a' : '#dc2626'};font-weight:600">${formatarMoeda(l.saldoDia)}</td>
              <td data-label="Saldo Acumulado" style="font-weight:700">${formatarMoeda(l.acumulado)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  _destroyChart();
  _chartInstance = new Chart(document.getElementById('fluxo-chart'), {
    type: 'line',
    data: {
      labels: pontosGrafico.map(p => String(p.dia)),
      datasets: [{
        label: 'Saldo Acumulado',
        data: pontosGrafico.map(p => p.acumulado),
        borderColor: _CHART_COLORS.azul.border,
        backgroundColor: 'rgba(26,58,92,0.08)',
        borderWidth: 2,
        pointRadius: 2,
        fill: true,
        tension: 0.25,
      }]
    },
    options: _chartBaseOptions()
  });
}

// ─────────────────────────────────────────────────────────
// DRE
// ─────────────────────────────────────────────────────────

function _finMesAnterior(mesAno) {
  const [m, y] = mesAno.split('/').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function _finCalcularDre(dataIniISO, dataFimISO) {
  const transacoes = Storage.getFinTransacoes().filter(t =>
    t.status === 'efetivado' && t.data && t.data >= dataIniISO && t.data <= dataFimISO);

  const categorias = Storage.getFinPlanoContas();
  const receitasCats = categorias.filter(c => c.tipo === 'receita');
  const custoCats    = categorias.filter(c => c.tipo === 'despesa' && c.grupo === 'custo');
  const opCats        = categorias.filter(c => c.tipo === 'despesa' && (c.grupo || 'operacional') === 'operacional');

  const somaPorCategoria = (catId) => transacoes
    .filter(t => t.categoriaId === catId)
    .reduce((s, t) => s + (Number(t.valor) || 0), 0);

  const receitas = receitasCats.map(c => ({ nome: c.nome, valor: somaPorCategoria(c.id) }));
  const receitaTotal = receitas.reduce((s, r) => s + r.valor, 0);

  const custos = custoCats.map(c => ({ nome: c.nome, valor: somaPorCategoria(c.id) }));
  const custoTotal = custos.reduce((s, c) => s + c.valor, 0);

  const lucroBruto = receitaTotal - custoTotal;

  const opDespesas = opCats.map(c => ({ nome: c.nome, valor: somaPorCategoria(c.id) }));
  const opTotal = opDespesas.reduce((s, c) => s + c.valor, 0);

  const resultadoOperacional = lucroBruto - opTotal;

  return { receitas, receitaTotal, custos, custoTotal, lucroBruto, opDespesas, opTotal, resultadoOperacional, lucroLiquido: resultadoOperacional };
}

function _renderFinDre() {
  const el = document.getElementById('fin-panel-dre');
  if (!el) return;
  if (!finDreMesAno) finDreMesAno = _finMesAtual();

  el.innerHTML = `
    <div class="filters-bar no-print">
      <div class="filter-group">
        <label>Período</label>
        <select onchange="finDreModoPeriodo=this.value;_renderFinDre()">
          <option value="mes"    ${finDreModoPeriodo === 'mes' ? 'selected' : ''}>Mês/Ano</option>
          <option value="custom" ${finDreModoPeriodo === 'custom' ? 'selected' : ''}>Período Personalizado</option>
        </select>
      </div>
      ${finDreModoPeriodo === 'mes' ? `
      <div class="filter-group">
        <label>Mês/Ano</label>
        <select onchange="finDreMesAno=this.value;_renderFinDreConteudo()">${_finOpcoesMesesRelativas(finDreMesAno)}</select>
      </div>` : `
      <div class="filter-group">
        <label>Data Início</label>
        <input type="date" id="dre-data-ini" onchange="_renderFinDreConteudo()">
      </div>
      <div class="filter-group">
        <label>Data Fim</label>
        <input type="date" id="dre-data-fim" onchange="_renderFinDreConteudo()">
      </div>`}
      <button class="btn-secondary" onclick="window.print()" style="align-self:flex-end">Imprimir</button>
    </div>
    <div id="dre-conteudo"></div>`;

  _renderFinDreConteudo();
}

function _renderFinDreConteudo() {
  const cont = document.getElementById('dre-conteudo');
  if (!cont) return;

  let dataIni, dataFim, dataIniAnt, dataFimAnt, tituloPeriodo, tituloAnterior;

  if (finDreModoPeriodo === 'mes') {
    const [m, y] = finDreMesAno.split('/').map(Number);
    dataIni = `${y}-${String(m).padStart(2, '0')}-01`;
    dataFim = `${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    const mesAnt = _finMesAnterior(finDreMesAno);
    const [ma, ya] = mesAnt.split('/').map(Number);
    dataIniAnt = `${ya}-${String(ma).padStart(2, '0')}-01`;
    dataFimAnt = `${ya}-${String(ma).padStart(2, '0')}-${String(new Date(ya, ma, 0).getDate()).padStart(2, '0')}`;
    tituloPeriodo = nomeMes(finDreMesAno);
    tituloAnterior = nomeMes(mesAnt);
  } else {
    dataIni = getVal('dre-data-ini');
    dataFim = getVal('dre-data-fim');
    if (!dataIni || !dataFim) {
      cont.innerHTML = `<div class="empty-state">Selecione a data de início e fim do período.</div>`;
      return;
    }
    const dIni = new Date(dataIni + 'T00:00:00'), dFim = new Date(dataFim + 'T00:00:00');
    const diasPeriodo = Math.round((dFim - dIni) / 86400000) + 1;
    const dFimAnt = new Date(dIni); dFimAnt.setDate(dFimAnt.getDate() - 1);
    const dIniAnt = new Date(dFimAnt); dIniAnt.setDate(dIniAnt.getDate() - diasPeriodo + 1);
    dataIniAnt = dIniAnt.toISOString().slice(0, 10);
    dataFimAnt = dFimAnt.toISOString().slice(0, 10);
    tituloPeriodo  = `${formatarData(dataIni)} a ${formatarData(dataFim)}`;
    tituloAnterior = `${formatarData(dataIniAnt)} a ${formatarData(dataFimAnt)}`;
  }

  const atual    = _finCalcularDre(dataIni, dataFim);
  const anterior = _finCalcularDre(dataIniAnt, dataFimAnt);

  const mapAnt = (arr) => Object.fromEntries(arr.map(i => [i.nome, i.valor]));
  const recAntMap   = mapAnt(anterior.receitas);
  const custoAntMap = mapAnt(anterior.custos);
  const opAntMap     = mapAnt(anterior.opDespesas);

  const linhaItem = (nome, atualVal, anteriorVal) => `
    <div class="dre-row dre-row-item">
      <span class="dre-row-label">${esc(nome)}</span>
      <span class="dre-row-val">${formatarMoeda(atualVal)}</span>
      <span class="dre-row-val dre-row-val-ant">${formatarMoeda(anteriorVal)}</span>
    </div>`;

  const linhaTotal = (label, atualVal, anteriorVal, cls) => `
    <div class="dre-row ${cls || ''}">
      <span class="dre-row-label">${label}</span>
      <span class="dre-row-val">${formatarMoeda(atualVal)}</span>
      <span class="dre-row-val dre-row-val-ant">${formatarMoeda(anteriorVal)}</span>
    </div>`;

  cont.innerHTML = `
    <div class="rel-container dre-container">
      <div class="dre-header-print">DRE — DEMONSTRATIVO DE RESULTADO — RCM DISTRIBUIDORA</div>
      <div class="dre-cols-header">
        <span></span><span>${esc(tituloPeriodo)}</span><span class="dre-row-val-ant">${esc(tituloAnterior)}</span>
      </div>

      <div class="dre-section-title">RECEITA BRUTA</div>
      ${atual.receitas.map(r => linhaItem(r.nome, r.valor, recAntMap[r.nome] || 0)).join('') || '<div class="dre-row dre-row-item dre-row-vazio">Nenhuma categoria de receita cadastrada.</div>'}
      ${linhaTotal('= RECEITA TOTAL', atual.receitaTotal, anterior.receitaTotal, 'dre-row-total')}

      <div class="dre-section-title">(-) CUSTOS</div>
      ${atual.custos.map(c => linhaItem(c.nome, c.valor, custoAntMap[c.nome] || 0)).join('') || '<div class="dre-row dre-row-item dre-row-vazio">Nenhuma categoria de custo cadastrada.</div>'}
      ${linhaTotal('= LUCRO BRUTO', atual.lucroBruto, anterior.lucroBruto, 'dre-row-total')}

      <div class="dre-section-title">(-) DESPESAS OPERACIONAIS</div>
      ${atual.opDespesas.map(d => linhaItem(d.nome, d.valor, opAntMap[d.nome] || 0)).join('') || '<div class="dre-row dre-row-item dre-row-vazio">Nenhuma categoria de despesa cadastrada.</div>'}
      ${linhaTotal('= RESULTADO OPERACIONAL (EBITDA)', atual.resultadoOperacional, anterior.resultadoOperacional, 'dre-row-total')}

      ${linhaTotal('= LUCRO/PREJUÍZO LÍQUIDO', atual.lucroLiquido, anterior.lucroLiquido, 'dre-row-final')}
    </div>`;
}
