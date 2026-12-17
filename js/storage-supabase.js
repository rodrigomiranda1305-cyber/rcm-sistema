// ============================================================
// storage-supabase.js — a mesma camada do storage.js, com o banco no Supabase (15/12/2026)
// O app.js não muda: os mesmos nomes (Storage.getPedidos, savePedido...) e o mesmo jeito
// (tudo na memória, a tela se atualiza sozinha quando alguém muda algo).
//
// Para ligar (dia da virada), no index.html:
//   tirar  firebase-app-compat.js, firebase-firestore-compat.js e js/storage.js
//   pôr    js/storage-supabase.js  (config.js e entrar.js já vêm antes)
//   e em js/config.js: banco 'supabase' + URL + chave pública.
// Espera o login (RCM_ENTRAR.pronto) antes de ler qualquer coisa.
// ============================================================

// Corrige o nome histórico "Marcos" para "Marco" (igual ao storage.js).
function _normalizarTecnicos(data) {
  if (Array.isArray(data.tecnicos)) {
    data.tecnicos = data.tecnicos.map(t => t === 'Marcos' ? 'Marco' : t);
  }
  return data;
}

// Valores gravados como texto ("1.234,56") viram número (igual ao storage.js; NÃO remover).
const _CAMPO_NUMERICO = /^(valor|quantidade|qtd|preco|total|custo|desconto|comissao|percentual|saldo)/i;

function _paraNumero(v) {
  let s = v.trim().replace(/[R$\s]/g, '');
  if (s === '') return 0;
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  const n = Number(s);
  return isNaN(n) ? v : n;
}

function _normalizarNumeros(obj) {
  if (Array.isArray(obj)) return obj.map(_normalizarNumeros);
  if (!obj || typeof obj !== 'object') return obj;
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) return obj;
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (typeof v === 'string' && _CAMPO_NUMERICO.test(k)) obj[k] = _paraNumero(v);
    else if (v && typeof v === 'object') obj[k] = _normalizarNumeros(v);
  }
  return obj;
}

// Coleção do Firebase -> tabela no Supabase.
const _TABELA = {
  pedidos: 'pedidos', ordensServico: 'ordens_servico', fornecedores: 'fornecedores',
  estoqueProdutos: 'estoque_produtos', estoqueUsados: 'estoque_usados', tarefas: 'tarefas',
  clientesCRM: 'clientes_crm', comissoesVendas: 'comissoes_vendas',
  comissoesAssistencias: 'comissoes_assistencias', comissoesMontagens: 'comissoes_montagens',
  balancos: 'balancos', maquinas: 'maquinas', locacoes: 'locacoes', finContas: 'fin_contas',
  finTransacoes: 'fin_transacoes', finBeneficiarios: 'fin_beneficiarios',
  finPlanoContas: 'fin_plano_contas', finContasPagar: 'fin_contas_pagar',
  finContasReceber: 'fin_contas_receber',
};

const _desc = campo => (a, b) => (b[campo] || '').localeCompare(a[campo] || '');
const _asc = campo => (a, b) => (a[campo] || '').localeCompare(b[campo] || '');
const _nome = (a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR');

// [coleção, lista na memória, aviso para a tela, ordem, corrige técnicos] — igual aos onSnapshot do storage.js
const _LISTAS = [
  ['pedidos', '_pedidos', 'pedidos', (a, b) => (b.dataCriacao || b.data || '').localeCompare(a.dataCriacao || a.data || '')],
  ['estoqueUsados', '_estoque', 'estoque', _desc('dataCriacao')],
  ['tarefas', '_tarefas', 'tarefas', _desc('dataCriacao')],
  ['clientesCRM', '_clientes', 'crm', _desc('dataCadastro')],
  ['comissoesVendas', '_vendas', 'comissoes', _desc('dataCriacao')],
  ['comissoesAssistencias', '_assistencias', 'comissoes', _desc('dataCriacao'), true],
  ['comissoesMontagens', '_montagens', 'comissoes', _desc('dataCriacao'), true],
  ['ordensServico', '_ordensServico', 'ordensServico',
    (a, b) => (b.dataCriacao || b.dataAbertura || '').localeCompare(a.dataCriacao || a.dataAbertura || ''), true],
  ['fornecedores', '_fornecedores', 'fornecedores', _desc('dataCriacao')],
  ['maquinas', '_maquinas', 'maquinas', _desc('dataCriacao')],
  ['estoqueProdutos', '_estoqueProdutos', 'estoque-catalogo', (a, b) => (a.codigo || '').localeCompare(b.codigo || '', 'pt-BR')],
  ['locacoes', '_locacoes', 'locacoes', _desc('dataCriacao')],
  ['finContas', '_finContas', 'financeiro', _nome],
  ['finBeneficiarios', '_finBeneficiarios', 'financeiro', _nome],
  ['finPlanoContas', '_finPlanoContas', 'financeiro', _nome],
  ['finTransacoes', '_finTransacoes', 'financeiro', _desc('data')],
  ['finContasPagar', '_finContasPagar', 'financeiro', _asc('vencimento')],
  ['finContasReceber', '_finContasReceber', 'financeiro', _asc('vencimento')],
];
const _LISTA_DA = Object.fromEntries(_LISTAS.map(l => [l[0], l]));
const _COLECAO_DA_TABELA = Object.fromEntries(Object.entries(_TABELA).map(([c, t]) => [t, c]));

// Entrega e NF são marcadas por unidade: 2 a 60 unidades viram uma linha para cada. Quantidade quebrada (2,5 m) ou
// muito grande fica numa linha só. (A mesma regra está em orcamento_vira_pedido, no bloco5.sql.)
function separaPorUnidade(q) { return Number.isInteger(q) && q >= 2 && q <= 60; }

function _sb() {
  const c = window.RCM_ENTRAR && window.RCM_ENTRAR.cliente;
  if (!c) throw new Error('Sem login no banco. Aperte F5 e entre de novo.');
  return c;
}

function _erro(error, onde) {
  if (error) {
    console.error('[banco] ' + onde + ':', error);
    throw new Error(error.message || String(error));
  }
}

// Tira os campos "undefined" (o Firebase recusava; aqui só some) e o próprio id.
function _limpo(obj) {
  const { id, ...resto } = obj;
  return JSON.parse(JSON.stringify(resto));
}

const Storage = {
  _pedidos: [],
  _estoque: [],
  _tarefas: [],
  _clientes: [],
  _vendas: [],
  _assistencias: [],
  _montagens: [],
  _ordensServico: [],
  _fornecedores: [],
  _maquinas: [],
  _estoqueProdutos: [],
  _locacoes: [],
  _finContas: [],
  _finBeneficiarios: [],
  _finPlanoContas: [],
  _finTransacoes: [],
  _finContasPagar: [],
  _finContasReceber: [],
  _onUpdate: () => {},
  _caiu: false,

  // ── Carrega tudo e fica ouvindo as mudanças ───────────────
  init(onUpdate) {
    this._onUpdate = onUpdate;
    window.RCM_ENTRAR.pronto
      .then(() => this._carregarTudo())
      .then(() => this._ouvir())
      .catch(e => console.error('[banco] não carregou:', e));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this._escondidoEm && Date.now() - this._escondidoEm > 5 * 60 * 1000) {
        this._carregarTudo();  // ficou muito tempo em segundo plano: relê para não perder nada
      }
      this._escondidoEm = document.visibilityState === 'hidden' ? Date.now() : null;
    });
  },

  async _lerTabela(tabela) {
    const todos = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await _sb().from(tabela).select('id,dados').range(de, de + 999);
      _erro(error, 'ler ' + tabela);
      todos.push(...data);
      if (data.length < 1000) break;
    }
    return todos;
  },

  _montar(colecao, linha) {
    const def = _LISTA_DA[colecao];
    const obj = { id: linha.id, ..._normalizarNumeros(linha.dados || {}) };
    return def && def[4] ? _normalizarTecnicos(obj) : obj;
  },

  async _carregarTudo() {
    await Promise.all(_LISTAS.map(async ([colecao, campo, aviso, ordem]) => {
      try {
        const linhas = await this._lerTabela(_TABELA[colecao]);
        this[campo] = linhas.map(l => this._montar(colecao, l)).sort(ordem);
      } catch (e) {
        console.error('[banco] lista ' + colecao + ':', e);
      }
      this._onUpdate(aviso);  // avisa mesmo vazia: a tela espera todas para tirar o "Conectando..."
    }));
  },

  _ouvir() {
    let canal = _sb().channel('rcm-tudo');
    for (const [colecao] of _LISTAS) {
      canal = canal.on('postgres_changes', { event: '*', schema: 'public', table: _TABELA[colecao] }, (p) => {
        const col = _COLECAO_DA_TABELA[p.table];
        if (p.eventType === 'DELETE') this._aplicar(col, p.old.id, null);
        else this._aplicar(col, p.new.id, p.new.dados);
      });
    }
    canal.subscribe((status) => {
      if (status === 'SUBSCRIBED' && this._caiu) {
        this._caiu = false;
        this._carregarTudo();  // voltou a conexão: relê para pegar o que mudou enquanto estava fora
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') this._caiu = true;
    });
  },

  // Põe na memória na hora (a tela não espera o eco do banco) e avisa a tela.
  _aplicar(colecao, id, dados) {
    const def = _LISTA_DA[colecao];
    if (!def) return;
    const [, campo, aviso, ordem] = def;
    const lista = this[campo].filter(x => x.id !== id);
    if (dados) lista.push(this._montar(colecao, { id, dados: JSON.parse(JSON.stringify(dados)) }));
    this[campo] = lista.sort(ordem);
    this._onUpdate(aviso);
  },

  async _gravar(colecao, obj) {
    const id = obj.id;
    const dados = _limpo(obj);
    const { data, error } = await _sb().from(_TABELA[colecao]).upsert({ id, dados }).select('dados').single();
    _erro(error, 'gravar ' + colecao);
    this._aplicar(colecao, id, data.dados);  // o que o banco gravou: as regras de lá podem ter acertado algo
  },

  async _mesclar(colecao, id, parcial) {
    const p = JSON.parse(JSON.stringify(parcial));
    const { error } = await _sb().rpc('mesclar', { tabela: _TABELA[colecao], registro: id, parcial: p });
    _erro(error, 'mudar ' + colecao);
    const def = _LISTA_DA[colecao];
    const atual = def && this[def[1]].find(x => x.id === id);
    if (atual) {
      const { id: _, ...resto } = atual;
      this._aplicar(colecao, id, { ...resto, ...p });
    }
  },

  async _apagar(colecao, id) {
    const { error } = await _sb().from(_TABELA[colecao]).delete().eq('id', id);
    _erro(error, 'apagar ' + colecao);
    this._aplicar(colecao, id, null);
  },

  // ── Pedidos ──────────────────────────────────────────────
  getPedidos() { return this._pedidos; },
  getPedido(id) { return this._pedidos.find(p => p.id === id) || null; },
  async savePedido(pedido) { await this._gravar('pedidos', pedido); },
  async deletePedido(id) { await this._apagar('pedidos', id); },

  // ── Tarefas ──────────────────────────────────────────────
  getTarefas() { return this._tarefas; },
  async saveTarefa(tarefa) { await this._gravar('tarefas', tarefa); },
  async deleteTarefa(id) { await this._apagar('tarefas', id); },

  // ── Estoque de Usados ────────────────────────────────────
  getEstoqueUsados() { return this._estoque; },
  async saveEstoqueUsado(item) { await this._gravar('estoqueUsados', item); },
  async deleteEstoqueUsado(id) { await this._apagar('estoqueUsados', id); },

  // ── CRM ──────────────────────────────────────────────────
  getClientes() { return this._clientes; },
  getCliente(id) { return this._clientes.find(c => c.id === id) || null; },
  async saveCliente(cliente) { await this._gravar('clientesCRM', cliente); },
  async deleteCliente(id) { await this._apagar('clientesCRM', id); },

  // ── Exportar JSON (lê da memória local) ──────────────────
  exportarJSON() {
    const json = JSON.stringify({ pedidos: this._pedidos, estoqueUsados: this._estoque }, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rcm-pedidos-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  // ── Importar JSON (só o que ainda não existe) ────────────
  async importarJSON(file) {
    const texto = await file.text();
    let data;
    try { data = JSON.parse(texto); } catch (e) { throw new Error('Erro ao importar: arquivo não é JSON.'); }
    if (!data || !Array.isArray(data.pedidos)) throw new Error('Arquivo JSON inválido — estrutura não reconhecida.');
    const idsPedidos = new Set(this._pedidos.map(p => p.id));
    const idsEstoque = new Set(this._estoque.map(i => i.id));
    const pedidosNovos = data.pedidos.filter(p => !idsPedidos.has(p.id));
    const estoqueNovos = (data.estoqueUsados || []).filter(i => !idsEstoque.has(i.id));
    for (const [colecao, lista] of [['pedidos', pedidosNovos], ['estoqueUsados', estoqueNovos]]) {
      for (let i = 0; i < lista.length; i += 500) {
        const linhas = lista.slice(i, i + 500).map(o => ({ id: o.id, dados: _limpo(o) }));
        const { error } = await _sb().from(_TABELA[colecao]).upsert(linhas);
        _erro(error, 'importar ' + colecao);
        linhas.forEach(l => this._aplicar(colecao, l.id, l.dados));
      }
    }
    return { total: data.pedidos.length, novos: pedidosNovos.length };
  },

  // ── Migração de campos legados (roda ao abrir; só grava o que mudou) ──
  async migrarItens() {
    for (const p of this._pedidos) {
      let mudou = false;
      const itens = (p.itens || []).map(it => {
        const n = { ...it };
        if (n.entregue === undefined) { n.entregue = p.status === 'entregue'; mudou = true; }
        if (n.nfEmitida !== true && n.nfEmitida !== false) { n.nfEmitida = false; mudou = true; }
        return n;
      });
      if (mudou) await this._mesclar('pedidos', p.id, { itens });
    }
  },

  async migrarItensPorUnidade() {
    for (const p of [...this._pedidos]) {
      if (!(p.itens || []).some(it => separaPorUnidade(Number(it.quantidade)))) continue;
      const expandidos = [];
      for (const it of p.itens) {
        const qtd = Number(it.quantidade) || 1;
        if (!separaPorUnidade(qtd)) {
          expandidos.push({ ...it, quantidade: qtd });
        } else {
          const valorUnit = it.valorUnitario || (it.valorTotal ? it.valorTotal / qtd : 0);
          for (let i = 0; i < qtd; i++) expandidos.push({ ...it, quantidade: 1, valorUnitario: valorUnit, valorTotal: valorUnit });
        }
      }
      await this._mesclar('pedidos', p.id, { itens: expandidos });
    }
  },

  // ── Comissões ────────────────────────────────────────────
  getVendas() { return this._vendas; },
  async saveVenda(venda) { await this._gravar('comissoesVendas', venda); },
  async deleteVenda(id) { await this._apagar('comissoesVendas', id); },
  async updateVenda(id, data) { await this._mesclar('comissoesVendas', id, data); },

  getAssistencias() { return this._assistencias; },
  async saveAssistencia(item) { await this._gravar('comissoesAssistencias', item); },
  async deleteAssistencia(id) { await this._apagar('comissoesAssistencias', id); },
  async updateAssistencia(id, data) { await this._mesclar('comissoesAssistencias', id, data); },

  getMontagens() { return this._montagens; },
  async saveMontagem(item) { await this._gravar('comissoesMontagens', item); },
  async deleteMontagem(id) { await this._apagar('comissoesMontagens', id); },
  async updateMontagem(id, data) { await this._mesclar('comissoesMontagens', id, data); },

  // ── Ordens de Serviço ────────────────────────────────────
  getOrdensServico() { return this._ordensServico; },
  getOrdemServico(id) { return this._ordensServico.find(o => o.id === id) || null; },
  async saveOrdemServico(os) { await this._gravar('ordensServico', os); },
  async deleteOrdemServico(id) { await this._apagar('ordensServico', id); },

  // ── Fornecedores ─────────────────────────────────────────
  getFornecedores() { return this._fornecedores; },
  async saveFornecedor(item) { await this._gravar('fornecedores', item); },
  async deleteFornecedor(id) { await this._apagar('fornecedores', id); },
  async updateFornecedor(id, data) { await this._mesclar('fornecedores', id, data); },

  // ── Estoque de Produtos ──────────────────────────────────
  getEstoqueProdutos() { return this._estoqueProdutos; },
  getEstoqueProdutoByCodigo(codigo) {
    const cod = (codigo || '').trim().toUpperCase();
    return this._estoqueProdutos.find(p => (p.codigo || '').toUpperCase() === cod) || null;
  },
  async saveEstoqueProduto(produto) { await this._gravar('estoqueProdutos', produto); },
  async deleteEstoqueProduto(id) { await this._apagar('estoqueProdutos', id); },

  // ── Máquinas ─────────────────────────────────────────────
  getMaquinas() { return this._maquinas; },
  async saveMaquina(item) { await this._gravar('maquinas', item); },
  async updateMaquina(id, data) { await this._mesclar('maquinas', id, data); },
  async deleteMaquina(id) { await this._apagar('maquinas', id); },

  // ── Locações ─────────────────────────────────────────────
  getLocacoes() { return this._locacoes; },
  getLocacao(id) { return this._locacoes.find(l => l.id === id) || null; },
  async saveLocacao(locacao) { await this._gravar('locacoes', locacao); },
  async deleteLocacao(id) { await this._apagar('locacoes', id); },

  // ── Balanços (lidos na hora, não ficam na memória; o id é o mês, ex. 2026-10) ──
  async getBalanco(mesAno) {
    const { data, error } = await _sb().from('balancos').select('id,dados').eq('id', mesAno).maybeSingle();
    _erro(error, 'ler balanço');
    return data ? { id: data.id, ..._normalizarNumeros(data.dados || {}) } : null;
  },
  async getUltimosBalancos(n = 6) {
    const { data, error } = await _sb().from('balancos').select('id,dados').order('id', { ascending: false }).limit(n);
    _erro(error, 'ler balanços');
    return data.map(d => ({ id: d.id, ..._normalizarNumeros(d.dados || {}) })).reverse();
  },
  async saveBalanco(balanco) {
    const { error } = await _sb().from('balancos').upsert({ id: balanco.id, dados: _limpo(balanco) });
    _erro(error, 'gravar balanço');
  },
  async deleteBalanco(mesAno) {
    const { error } = await _sb().from('balancos').delete().eq('id', mesAno);
    _erro(error, 'apagar balanço');
  },

  // ── Financeiro ───────────────────────────────────────────
  getFinContas() { return this._finContas; },
  getFinConta(id) { return this._finContas.find(c => c.id === id) || null; },
  async saveFinConta(item) { await this._gravar('finContas', item); },
  async deleteFinConta(id) { await this._apagar('finContas', id); },

  getFinBeneficiarios() { return this._finBeneficiarios; },
  getFinBeneficiario(id) { return this._finBeneficiarios.find(b => b.id === id) || null; },
  async saveFinBeneficiario(item) { await this._gravar('finBeneficiarios', item); },
  async deleteFinBeneficiario(id) { await this._apagar('finBeneficiarios', id); },

  getFinPlanoContas() { return this._finPlanoContas; },
  getFinCategoria(id) { return this._finPlanoContas.find(c => c.id === id) || null; },
  async saveFinCategoria(item) { await this._gravar('finPlanoContas', item); },
  async deleteFinCategoria(id) { await this._apagar('finPlanoContas', id); },

  getFinTransacoes() { return this._finTransacoes; },
  getFinTransacao(id) { return this._finTransacoes.find(t => t.id === id) || null; },
  async saveFinTransacao(item) { await this._gravar('finTransacoes', item); },
  async deleteFinTransacao(id) { await this._apagar('finTransacoes', id); },

  getFinContasPagar() { return this._finContasPagar; },
  getFinContaPagar(id) { return this._finContasPagar.find(c => c.id === id) || null; },
  async saveFinContaPagar(item) { await this._gravar('finContasPagar', item); },
  async deleteFinContaPagar(id) { await this._apagar('finContasPagar', id); },

  getFinContasReceber() { return this._finContasReceber; },
  getFinContaReceber(id) { return this._finContasReceber.find(c => c.id === id) || null; },
  async saveFinContaReceber(item) { await this._gravar('finContasReceber', item); },
  async deleteFinContaReceber(id) { await this._apagar('finContasReceber', id); },

  // Igual ao do Firebase: 20 letras e números, gerado no navegador (não precisa do banco).
  generateId() {
    const letras = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const sorte = crypto.getRandomValues(new Uint8Array(20));
    return Array.from(sorte, n => letras[n % letras.length]).join('');
  },
};
