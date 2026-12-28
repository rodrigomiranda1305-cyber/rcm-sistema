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
    throw RCM_ERROS.banco(error, onde);
  }
}

// Tira os campos "undefined" (o Firebase recusava; aqui só some) e o próprio id.
function _limpo(obj) {
  const { id, ...resto } = obj;
  return JSON.parse(JSON.stringify(resto));
}

// ── Dois mexendo no mesmo registro (26/12/2026) ─────────────────────────────
// Cada registro da memória lembra como estava no banco quando foi lido: registro[_DE] = { id, cru }. O {...p, x: 1} leva isso junto; o JSON, não.
// Ao gravar vai só o que mudou em relação a ele, pela função gravar_junto do banco: o que outra pessoa mudou em outro campo fica, e se foi no
// mesmo campo o banco avisa (RC409) em vez de um apagar o do outro.
const _DE = Symbol('como estava no banco');
const _copia = v => Array.isArray(v) ? v.map(_copia)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, _copia(x)])) : v;

function _igual(a, b) {   // como o banco compara: a ordem dos campos não conta
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every(k => k in b && _igual(a[k], b[k]));
}
const _vazio = v => v === undefined || v === null || v === '';

function _com(d, chaves, depois) {   // d com os campos trocados
  const r = { ...d };
  for (const k of chaves) if (k in depois) r[k] = depois[k]; else delete r[k];
  return r;
}

// "2026-12-26T21:00:00.12+00:00" em microssegundos: o Date guarda só milésimos, e duas gravações seguidas cabem num.
function _quando(em) {
  const m = /^(.*?\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(.*)$/.exec(em || '');
  return m ? Date.parse(m[1].replace(' ', 'T') + (m[3] || 'Z').replace(/^([+-]\d\d)$/, '$1:00')) * 1000 + Number((m[2] || '').padEnd(6, '0')) : 0;
}

const _jaMexeram = e => console.warn('[banco] acerto automático não entrou:', e.message);   // outro computador aberto na mesma hora: ele já fez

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
  _reg: Object.fromEntries(_LISTAS.map(l => [l[0], new Map()])),   // por coleção: id -> { cru, em (o que o banco disse por último), pend (o que mandei e não voltou), ... }
  _apagados: new Map(),   // 'coleção/id' -> passo: um aviso atrasado não ressuscita o que saiu
  _fotos: {},             // 'coleção/id' -> como estava quando o formulário abriu
  _passo: 0,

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
    for (let de = 0; ; de += 1000) {   // sem ordem fixa, uma página podia repetir a linha da outra e perder uma
      const { data, error } = await _sb().from(tabela).select('id,dados,atualizado_em').order('id').range(de, de + 999);
      _erro(error, 'ler ' + tabela);
      todos.push(...data);
      if (data.length < 1000) break;
    }
    return todos;
  },

  _montar(colecao, linha) {
    const def = _LISTA_DA[colecao], cru = linha.dados || {};
    let obj = { id: linha.id, ..._normalizarNumeros(_copia(cru)) };
    if (def && def[4]) obj = _normalizarTecnicos(obj);
    obj[_DE] = { id: linha.id, cru };
    return obj;
  },

  _carregarTudo() { return this._carregar(_LISTAS.map(l => l[0])); },

  async _carregar(colecoes) {
    await Promise.all(colecoes.map(async colecao => {
      const [, campo, aviso, ordem] = _LISTA_DA[colecao];
      try {
        const passo = this._passo, reg = this._reg[colecao], vieram = new Set();
        for (const l of await this._lerTabela(_TABELA[colecao])) {
          if (this._apagados.get(colecao + '/' + l.id) > passo) continue;   // saiu enquanto a lista vinha
          vieram.add(l.id);
          const r = reg.get(l.id) || { pend: [], trocas: [] };
          if (r.em && _quando(l.atualizado_em) < _quando(r.em)) continue;   // já tenho uma mais nova
          reg.set(l.id, Object.assign(r, { cru: l.dados || {}, em: l.atualizado_em }));
        }
        for (const [id, r] of reg) if (!vieram.has(id) && !(r.passo > passo)) reg.delete(id);
        this[campo] = [...reg].map(([id, r]) => this._montar(colecao, { id, dados: this._vivo(r) })).sort(ordem);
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
        else if (p.eventType === 'INSERT' || !this._apagados.has(col + '/' + p.new.id)) this._aplicar(col, p.new.id, p.new.dados, p.new.atualizado_em);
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

  // O registro como a pessoa o vê: o que o banco disse por último, mais o que ela mandou e ainda não voltou.
  _vivo(r) { return r.pend.reduce((d, g) => _com(d, g.chaves, g.depois), r.cru); },

  _refazer(colecao, id) {
    const [, campo, , ordem] = _LISTA_DA[colecao];
    const obj = this._montar(colecao, { id, dados: this._vivo(this._reg[colecao].get(id)) });
    this[campo] = [...this[campo].filter(x => x.id !== id), obj].sort(ordem);
    return obj;
  },

  // O que o banco disse (resposta de uma gravação ou aviso dele): põe na memória na hora e avisa a tela. dados nulo = saiu.
  _aplicar(colecao, id, dados, em) {
    const def = _LISTA_DA[colecao];
    if (!def) return;
    const [, campo, aviso] = def, reg = this._reg[colecao];
    if (!dados) {
      reg.delete(id);
      this._apagados.set(colecao + '/' + id, ++this._passo);
      this[campo] = this[campo].filter(x => x.id !== id);
      return this._onUpdate(aviso);
    }
    const r = reg.get(id) || { pend: [], trocas: [] };
    if (em && r.em && _quando(em) < _quando(r.em)) return;   // aviso atrasado, de antes da minha última gravação
    const igual = r.cru && _igual(r.cru, dados);
    this._apagados.delete(colecao + '/' + id);
    reg.set(id, Object.assign(r, { cru: _copia(dados), em: em || r.em, passo: ++this._passo }));
    this._refazer(colecao, id);
    if (!igual) this._onUpdate(aviso);   // o eco do que eu mesmo gravei não redesenha a tela
  },

  // Formulário: guarda como o registro estava ao abrir (fotografar) para, ao salvar, saber o que a pessoa mudou (foto).
  fotografar(colecao, id) {
    const o = this[_LISTA_DA[colecao][1]].find(x => x.id === id);
    this._fotos[colecao + '/' + id] = o && o[_DE];
  },
  foto(colecao, id) { return this._fotos[colecao + '/' + id]; },

  // Grava. Registro novo vai inteiro; o que já existe, só os campos que mudaram (em relação à foto do formulário, ou a como estava quando foi lido).
  async _gravar(colecao, obj, foto) {
    const id = obj.id, chave = colecao + '/' + id, r = this._reg[colecao].get(id);
    const dados = _limpo(obj);
    const de = foto || (obj[_DE] && obj[_DE].id === id ? obj[_DE] : r && { id, cru: this._vivo(r) });
    if (!r && (de || this._apagados.has(chave))) throw new Error('Este registro foi excluído por outra pessoa, e nada foi gravado. Se precisar dele, o Histórico traz de volta.');
    if (!r) {
      const { data, error } = await _sb().from(_TABELA[colecao]).upsert({ id, dados }).select('dados,atualizado_em').single();
      _erro(error, 'gravar ' + colecao);
      this._aplicar(colecao, id, data.dados, data.atualizado_em);  // o que o banco gravou: as regras de lá podem ter acertado algo
      obj[_DE] = { id, cru: data.dados };
      return;
    }
    const como = d => { const o = this._montar(colecao, { id, dados: d }); return _limpo(o); };
    const era = como(de.cru), esta = como(this._vivo(r)), quer = como(dados);
    const chaves = [...new Set([...Object.keys(quer), ...Object.keys(era)])].filter(k =>
      !_igual(quer[k], era[k]) && !_igual(quer[k], esta[k]) && !(foto && _vazio(quer[k]) && _vazio(era[k])));
    if (!chaves.length) return;
    const so = d => Object.fromEntries(chaves.filter(k => k in d).map(k => [k, d[k]]));
    const g = { chaves, antes: so(de.cru), depois: so(dados) };
    r.pend.push(g);
    obj[_DE] = this._refazer(colecao, id)[_DE];   // dois cliques seguidos: o segundo já parte do primeiro
    const minha = (r.fila || Promise.resolve()).then(() => this._mandar(colecao, id, r, g, !!foto));
    r.fila = minha.catch(() => {});               // uma por vez, na ordem dos cliques
    await minha;
    if (foto && this._fotos[chave] === foto) this.fotografar(colecao, id);
  },

  async _mandar(colecao, id, r, g, perguntar) {
    for (const t of r.trocas) if (g.chaves.includes(t.k) && _igual(g.antes[t.k], t.de)) {   // o que eu supunha da gravação anterior saiu diferente
      if (t.para === undefined) delete g.antes[t.k]; else g.antes[t.k] = t.para;
    }
    let data, error;
    try {
      ({ data, error } = await _sb().rpc('gravar_junto', { p_tabela: _TABELA[colecao], p_registro: id, p_chaves: g.chaves, p_antes: g.antes, p_depois: g.depois, p_forcar: !!g.forcar }));
    } catch (e) { error = e; }
    r.pend = r.pend.filter(x => x !== g);
    const ficou = error ? g.antes : data.dados;
    r.trocas = r.pend.length ? [...r.trocas, ...g.chaves.filter(k => !_igual(ficou[k], g.depois[k])).map(k => ({ k, de: g.depois[k], para: ficou[k] }))] : [];
    if (!error) return this._reg[colecao].get(id) === r && this._aplicar(colecao, id, data.dados, data.em);   // se foi excluído enquanto isso, não ressuscita
    if (error.code === 'RC404') this._aplicar(colecao, id, null);
    if (error.code === 'RC409') {
      const c = JSON.parse(error.details);
      this._aplicar(colecao, id, c.dados, c.em);
      const t = this._briga(colecao, c, g);
      if (perguntar && window.confirm(t.pergunta)) {
        g.forcar = true;
        r.pend.unshift(g);
        this._refazer(colecao, id);
        return this._mandar(colecao, id, r, g, false);
      }
      this._onUpdate(_LISTA_DA[colecao][2]);
      throw new Error(perguntar ? 'nada foi gravado, ficou o de ' + t.quem + '. O que você digitou continua aqui.' : t.aviso);
    }
    if (this._reg[colecao].has(id)) { this._refazer(colecao, id); this._onUpdate(_LISTA_DA[colecao][2]); }   // a tela volta a mostrar o que está gravado
    _erro(error, 'gravar ' + colecao);
  },

  _briga(colecao, c, g) {
    const H = window.RCM_HIST, t = _TABELA[colecao], eu = (window.RCM_ENTRAR.usuario || {}).nome;
    const quem = !c.quem ? 'outra pessoa' : c.quem === eu ? 'você, em outra janela' : /^rob/.test(c.quem) ? 'o robô' : c.quem;
    const hora = c.quando ? ' às ' + new Date(c.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
    const nome = k => H ? H.nome(t, k) : k, valor = (k, v) => H ? H.valor(t, k, v) : String(v ?? '');
    const Quem = quem[0].toUpperCase() + quem.slice(1);
    return { quem,
      aviso: `${Quem} mudou isto${hora} (${c.campos.map(nome).join(', ')}) e a sua mudança não entrou. A tela já mostra como ficou: confira e faça de novo.`,
      pergunta: `${Quem} mudou isto${hora}, enquanto você editava.\n\n` + c.campos.slice(0, 6).map(k => `${nome(k)}\n   está: ${valor(k, c.dados[k])}\n   você pôs: ${valor(k, g.depois[k])}`).join('\n')
        + '\n\nOK = fica o que você pôs.\nCancelar = não grava nada, e o que você digitou continua na tela.' };
  },

  async _mesclar(colecao, id, parcial, foto) {
    const atual = this[_LISTA_DA[colecao][1]].find(x => x.id === id);
    if (!atual) throw new Error('Este registro não existe mais. Aperte F5 e confira.');
    await this._gravar(colecao, { ...atual, ...parcial }, foto);
  },

  async _apagar(colecao, id) {
    const { error } = await _sb().from(_TABELA[colecao]).delete().eq('id', id);
    _erro(error, 'apagar ' + colecao);
    this._aplicar(colecao, id, null);
  },

  // ── De uma vez só, no banco (cinco_2612.sql) ─────────────
  _veio(tabela, l) { if (l) this._aplicar(_COLECAO_DA_TABELA[tabela], l.id, l.dados, l.em); },

  // Pedido importado: pedido, comissão e montagem. substitui = o id do que sai.
  async importarPedido(pedido, substitui, montagem) {
    const r = await _sb().rpc('pedido_importar', { p: JSON.parse(JSON.stringify(pedido)), p_substituir: substitui || null, p_montagem: montagem || null });
    _erro(r.error, 'importar pedido');
    if (substitui) this._saiuPedido(substitui);
    this._veio('pedidos', r.data.pedido); this._veio('comissoes_vendas', r.data.comissao); this._veio('tarefas', r.data.tarefa);
  },
  // A baixa e o lançamento no banco (ou no fornecedor). b.id é dado aqui: se a resposta se perder e a pessoa clicar de novo, o banco reconhece.
  async baixarPedido(id, b) {
    const { data, error } = await _sb().rpc('pedido_baixar', { p_pedido: id, p: b });
    _erro(error, 'dar baixa');
    if (data.lancamento) this._veio(data.lancamento.tabela, data.lancamento);
    this._veio('pedidos', data.pedido);
    return data;
  },
  async tirarBaixa(id, baixa) {
    const { data, error } = await _sb().rpc('pedido_tirar_baixa', { p_pedido: id, p_baixa: baixa });
    _erro(error, 'excluir baixa');
    for (const [tabela, qual] of Object.entries(data.tirou)) if (qual) this._aplicar(_COLECAO_DA_TABELA[tabela], qual, null);
    this._veio('pedidos', data.pedido);
  },
  async desfazerHistorico(linha) {
    const { data, error } = await _sb().rpc('historico_desfazer', { p_id: linha });
    _erro(error, 'desfazer');
    this._veio(data.tabela, data);
    if (data.voltou && ['pedidos', 'ordens_servico'].includes(data.tabela)) await this._carregar(['comissoesVendas', 'tarefas']);   // o que voltou junto
    return data;
  },
  // A comissão ligada sai no banco junto com o pedido; aqui, some da tela sem esperar o aviso.
  _saiuPedido(id) {
    this._vendas.filter(v => v.pedidoId === id).forEach(v => this._aplicar('comissoesVendas', v.id, null));
    this._aplicar('pedidos', id, null);
  },

  // ── Pedidos ──────────────────────────────────────────────
  getPedidos() { return this._pedidos; },
  getPedido(id) { return this._pedidos.find(p => p.id === id) || null; },
  async savePedido(pedido, foto) { await this._gravar('pedidos', pedido, foto); },
  async deletePedido(id) { await this._apagar('pedidos', id); this._saiuPedido(id); },

  // ── Tarefas ──────────────────────────────────────────────
  getTarefas() { return this._tarefas; },
  async saveTarefa(tarefa, foto) { await this._gravar('tarefas', tarefa, foto); },
  async deleteTarefa(id) { await this._apagar('tarefas', id); },

  // ── Estoque de Usados ────────────────────────────────────
  getEstoqueUsados() { return this._estoque; },
  async saveEstoqueUsado(item, foto) { await this._gravar('estoqueUsados', item, foto); },
  async deleteEstoqueUsado(id) { await this._apagar('estoqueUsados', id); },

  // ── CRM ──────────────────────────────────────────────────
  getClientes() { return this._clientes; },
  getCliente(id) { return this._clientes.find(c => c.id === id) || null; },
  async saveCliente(cliente, foto) { await this._gravar('clientesCRM', cliente, foto); },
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
      if (mudou) await this._mesclar('pedidos', p.id, { itens }).catch(_jaMexeram);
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
      await this._mesclar('pedidos', p.id, { itens: expandidos }).catch(_jaMexeram);
    }
  },

  // ── Comissões ────────────────────────────────────────────
  getVendas() { return this._vendas; },
  async saveVenda(venda, foto) { await this._gravar('comissoesVendas', venda, foto); },
  async deleteVenda(id) { await this._apagar('comissoesVendas', id); },
  async updateVenda(id, data, foto) { await this._mesclar('comissoesVendas', id, data, foto); },

  // Comissão de assistência é espelho da OS, não cópia (Rodrigo, 28/12/2026): a OS em andamento ou pronta é a própria comissão, com o valor e os
  // técnicos dela. Conta no dia em que foi para "Em andamento" (aprovadaEm); aberta já em andamento, no dia em que abriu. mesComissao: a que já
  // tinha sido contada em outro mês. A tabela guarda só as antigas, lançadas à mão antes de a OS existir aqui. No PC, a mesma regra: rcm.py.
  getAssistencias() {
    if (!RCM_ACESSO.ve('comissoes_assistencias')) return [];
    return this._ordensServico.filter(o => !['orcamento', 'cancelado'].includes(o.status)).map(o => {
      const dia = o.aprovadaEm || o.dataAbertura || '';
      return { id: 'os-' + o.id, osId: o.id, mesAno: o.mesComissao || dia.slice(0, 7), numeroOS: o.numeroOS || '', cliente: o.cliente?.nome || '', data: dia,
        descricao: o.descricaoServico || '', valorBruto: o.valorTotal || 0, tecnicos: o.tecnicos || [], dataCriacao: o.dataCriacao };
    }).concat(this._assistencias.filter(a => !a.osId)).sort(_desc('dataCriacao'));
  },
  async saveAssistencia(item, foto) { await this._gravar('comissoesAssistencias', item, foto); },
  async deleteAssistencia(id) { await this._apagar('comissoesAssistencias', id); },
  async updateAssistencia(id, data, foto) { await this._mesclar('comissoesAssistencias', id, data, foto); },

  getMontagens() { return this._montagens; },
  async saveMontagem(item, foto) { await this._gravar('comissoesMontagens', item, foto); },
  async deleteMontagem(id) { await this._apagar('comissoesMontagens', id); },
  async updateMontagem(id, data, foto) { await this._mesclar('comissoesMontagens', id, data, foto); },

  // ── Ordens de Serviço ────────────────────────────────────
  getOrdensServico() { return this._ordensServico; },
  getOrdemServico(id) { return this._ordensServico.find(o => o.id === id) || null; },
  async saveOrdemServico(os, foto) { await this._gravar('ordensServico', os, foto); },
  async deleteOrdemServico(id) { await this._apagar('ordensServico', id); },

  // ── Fornecedores ─────────────────────────────────────────
  getFornecedores() { return this._fornecedores; },
  async saveFornecedor(item, foto) { await this._gravar('fornecedores', item, foto); },
  async deleteFornecedor(id) { await this._apagar('fornecedores', id); },
  async updateFornecedor(id, data, foto) { await this._mesclar('fornecedores', id, data, foto); },

  // ── Estoque de Produtos ──────────────────────────────────
  getEstoqueProdutos() { return this._estoqueProdutos; },
  getEstoqueProdutoByCodigo(codigo) {
    const cod = (codigo || '').trim().toUpperCase();
    return this._estoqueProdutos.find(p => (p.codigo || '').toUpperCase() === cod) || null;
  },
  async saveEstoqueProduto(produto, foto) { await this._gravar('estoqueProdutos', produto, foto); },
  async deleteEstoqueProduto(id) { await this._apagar('estoqueProdutos', id); },

  // ── Máquinas ─────────────────────────────────────────────
  getMaquinas() { return this._maquinas; },
  async saveMaquina(item, foto) { await this._gravar('maquinas', item, foto); },
  async updateMaquina(id, data, foto) { await this._mesclar('maquinas', id, data, foto); },
  async deleteMaquina(id) { await this._apagar('maquinas', id); },

  // ── Locações ─────────────────────────────────────────────
  getLocacoes() { return this._locacoes; },
  getLocacao(id) { return this._locacoes.find(l => l.id === id) || null; },
  async saveLocacao(locacao, foto) { await this._gravar('locacoes', locacao, foto); },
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
  async saveFinConta(item, foto) { await this._gravar('finContas', item, foto); },
  async deleteFinConta(id) { await this._apagar('finContas', id); },

  getFinBeneficiarios() { return this._finBeneficiarios; },
  getFinBeneficiario(id) { return this._finBeneficiarios.find(b => b.id === id) || null; },
  async saveFinBeneficiario(item, foto) { await this._gravar('finBeneficiarios', item, foto); },
  async deleteFinBeneficiario(id) { await this._apagar('finBeneficiarios', id); },

  getFinPlanoContas() { return this._finPlanoContas; },
  getFinCategoria(id) { return this._finPlanoContas.find(c => c.id === id) || null; },
  async saveFinCategoria(item, foto) { await this._gravar('finPlanoContas', item, foto); },
  async deleteFinCategoria(id) { await this._apagar('finPlanoContas', id); },

  getFinTransacoes() { return this._finTransacoes; },
  getFinTransacao(id) { return this._finTransacoes.find(t => t.id === id) || null; },
  async saveFinTransacao(item, foto) { await this._gravar('finTransacoes', item, foto); },
  async deleteFinTransacao(id) { await this._apagar('finTransacoes', id); },

  getFinContasPagar() { return this._finContasPagar; },
  getFinContaPagar(id) { return this._finContasPagar.find(c => c.id === id) || null; },
  async saveFinContaPagar(item, foto) { await this._gravar('finContasPagar', item, foto); },
  async deleteFinContaPagar(id) { await this._apagar('finContasPagar', id); },

  getFinContasReceber() { return this._finContasReceber; },
  getFinContaReceber(id) { return this._finContasReceber.find(c => c.id === id) || null; },
  async saveFinContaReceber(item, foto) { await this._gravar('finContasReceber', item, foto); },
  async deleteFinContaReceber(id) { await this._apagar('finContasReceber', id); },

  // Igual ao do Firebase: 20 letras e números, gerado no navegador (não precisa do banco).
  generateId() {
    const letras = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const sorte = crypto.getRandomValues(new Uint8Array(20));
    return Array.from(sorte, n => letras[n % letras.length]).join('');
  },
};
