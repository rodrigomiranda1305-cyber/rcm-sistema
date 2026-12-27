// fornecedores_cad.js — aba Fornecedores (cadastro), 17/12/2026.
// A lista veio inteira do Syndata (planilha de fornecedores) e foi separada por TIPO com a prova do financeiro
// (contas a pagar de 2022 a 2026, por plano de contas), a atividade na Receita e as marcas dos produtos:
//   produto = de quem a RCM compra produto para vender · marca = marca sem fornecedor ligado
//   usado = cliente de quem se comprou máquina usada · assistencia = peça avulsa e serviço de terceiro · outro = o resto
// Fornecedor e marca continuam o mesmo campo no produto (produtos.marca guarda o NOME daqui).
// O SALDO dos fornecedores é outra aba (Financeiro › Saldo Fornecedores) e outra tabela.
(function () {
  const TIPOS = [
    ['produto', 'Produto de venda', 'De quem a RCM compra produto para vender.'],
    ['marca', 'Marcas sem fornecedor', 'Marca dos produtos que ainda não tem fornecedor (CNPJ) ligado.'],
    ['usado', 'Máquina usada', 'Cliente (oficina, borracharia, pessoa) de quem a RCM comprou máquina usada.'],
    ['assistencia', 'Assistência', 'Peça avulsa, material e serviço de terceiro usados na assistência.'],
    ['outro', 'Outros', 'Posto, banco, imposto, transporte, despesa e cadastro sem compra.'],
    ['conferir', 'A conferir', 'A separação ficou em dúvida: abra, acerte o tipo e salve.'],
    ['', 'Todos', ''],
  ];
  const NOME_TIPO = { produto: 'produto de venda', marca: 'marca', usado: 'máquina usada', assistencia: 'assistência', outro: 'outros' };
  let todos = [], tipo = 'produto';
  const el = id => document.getElementById(id);
  const limpo = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const cinza = t => `<span style="color:var(--text-light)">${t}</span>`;
  const dataBR = d => d ? String(d).slice(0, 10).split('-').reverse().join('/') : '';
  const doTipo = (f, t) => t === 'conferir' ? f.conferir : (!t || f.tipo === t);
  // o que conta como "comprado": estoque + assistência no fornecedor de produto e de assistência (frete e juro ficam de fora),
  // só o estoque na máquina usada, tudo no resto
  const comprado = f => (f.tipo === 'produto' || f.tipo === 'assistencia') ? (Number(f.total_estoque) || 0) + (Number(f.total_assistencia) || 0)
    : f.tipo === 'usado' ? Number(f.total_estoque) || 0
    : (Number(f.total_estoque) || 0) + (Number(f.total_assistencia) || 0) + (Number(f.total_outros) || 0);
  const partes = f => [['estoque', f.total_estoque], ['assistência', f.total_assistencia], ['outras despesas', f.total_outros]]
    .filter(p => Number(p[1]) > 0).map(p => p[0] + ' ' + RCM.moeda(p[1])).join(' · ');

  async function pagina() {
    const pg = el('page-cad-fornecedores');
    if (!pg.dataset.montada) {
      pg.dataset.montada = '1';
      pg.innerHTML = `
        <div class="page-header">
          <h1>Fornecedores</h1>
          <button class="btn-primary" onclick="RCM_FORN.editar()">&#43; Novo fornecedor</button>
        </div>
        <div id="forn-tipos" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"></div>
        <input id="forn-busca" class="search-input" style="width:100%;max-width:640px;font-size:16px;padding:12px 14px"
               placeholder="Buscar em todos: nome, CNPJ, cidade, ramo ou contato" autocomplete="off">
        <div id="forn-info" class="form-note" style="margin:8px 0 12px"></div>
        <div class="table-wrapper"><table class="data-table">
          <thead><tr><th>Fornecedor</th><th>CNPJ / CPF</th><th>Cidade</th><th>Telefone</th>
            <th style="text-align:right">Comprado (2022 a 2026)</th><th>Última compra</th><th>Produtos</th></tr></thead>
          <tbody id="forn-lista"></tbody></table></div>`;
      el('forn-busca').addEventListener('input', RCM.esperar(mostrar, 150));
    }
    await carregar();
  }

  async function carregar() {
    try {
      todos = await RCM.todos(() => RCM.sb().from('fornecedores_lista').select('*').order('nome').order('codigo'));
      botoes(); mostrar();
    } catch (e) { el('forn-info').textContent = 'Erro: ' + e.message; }
  }

  function botoes() {
    el('forn-tipos').innerHTML = TIPOS.map(([k, n, dica]) => {
      const q = todos.filter(f => doTipo(f, k)).length;
      if (k === 'conferir' && !q) return '';
      return `<button class="${tipo === k ? 'btn-primary' : 'btn-secondary'}" title="${RCM.esc(dica)}" onclick="RCM_FORN.tipo('${k}')">${n} (${q})</button>`;
    }).join('');
  }
  function trocarTipo(k) { tipo = k; botoes(); mostrar(); }

  function mostrar() {
    const palavras = limpo(el('forn-busca').value).split(/\s+/).filter(Boolean);
    const buscando = palavras.length > 0;   // com texto, procura em todos os tipos
    const lista = todos.filter(f => {
      if (!buscando) return doTipo(f, tipo);
      const t = limpo([f.nome, f.razao_social, f.documento, f.cidade, f.ramo, f.contato, f.telefone, f.whatsapp, f.email].join(' '));
      return palavras.every(p => t.includes(p));
    }).sort((a, b) => (b.ativo - a.ativo) || (comprado(b) - comprado(a)) || a.nome.localeCompare(b.nome));
    const linha = TIPOS.find(t => t[0] === tipo);
    el('forn-info').textContent = buscando
      ? `${lista.length} fornecedor(es) com esse texto, em todos os tipos.`
      : `${lista.length} fornecedor(es). ${linha[2]}${tipo === '' ? '' : ' Os que mais se comprou vêm primeiro.'}`;
    const cols = 7;
    el('forn-lista').innerHTML = lista.length ? lista.slice(0, 1500).map(f => {
      const v = comprado(f);
      const etiqueta = (buscando || tipo === '' || tipo === 'conferir') ? ` <span class="badge">${NOME_TIPO[f.tipo] || f.tipo}</span>` : '';
      const sub = [f.razao_social && f.razao_social !== f.nome ? f.razao_social : '', f.ramo].filter(Boolean).map(RCM.esc).join(' · ');
      return `
      <tr style="cursor:pointer${f.ativo ? '' : ';opacity:.55'}" onclick="RCM_FORN.editar(${f.codigo})">
        <td><strong>${RCM.esc(f.nome)}</strong>${etiqueta}${f.ativo ? '' : ' <span class="badge">inativo</span>'}${f.conferir ? ' <span class="badge badge-pendente">conferir</span>' : ''}${sub ? `<br><small style="color:var(--text-light)">${sub}</small>` : ''}</td>
        <td style="white-space:nowrap">${f.documento ? RCM.esc(RCM.doc(f.documento)) : cinza('-')}</td>
        <td>${RCM.esc([f.cidade, f.uf].filter(Boolean).join('/')) || cinza('-')}</td>
        <td style="white-space:nowrap">${[f.contato, RCM.fone(f.whatsapp) || RCM.fone(f.telefone)].filter(Boolean).map(RCM.esc).join(' · ') || cinza('-')}</td>
        <td style="text-align:right;white-space:nowrap" title="${RCM.esc(partes(f))}">${v ? RCM.moeda(v) : cinza('-')}</td>
        <td style="white-space:nowrap">${dataBR(f.ultima_compra) || cinza('-')}</td>
        <td>${f.produtos || cinza('0')}</td>
      </tr>`;
    }).join('') : `<tr><td colspan="${cols}" class="empty-state">${buscando ? 'Nenhum fornecedor com esse texto.' : 'Nenhum fornecedor neste tipo.'}</td></tr>`;
  }

  let aberto = {};   // como o fornecedor estava quando a janela abriu
  function editar(codigo) {
    const f = codigo ? todos.find(x => x.codigo === codigo) : { ativo: true, tipo: tipo && tipo !== 'conferir' ? tipo : 'produto' };
    if (!f) return;
    aberto = f;
    const c = RCM.campo;
    const info = [];
    if (codigo) {
      info.push(`${f.produtos || 0} produto(s) com este fornecedor`);
      if (f.marca_syndata) info.push('marca ' + f.marca_syndata + ' no Syndata');
      if (f.codigo_syndata) info.push('fornecedor ' + f.codigo_syndata + ' no Syndata');
      if (f.situacao_receita) info.push('Receita: ' + String(f.situacao_receita).toLowerCase());
    }
    const compras = codigo && partes(f);
    abrirModal(codigo ? f.nome : 'Novo fornecedor', `
      <form id="forn-form" data-codigo="${codigo || ''}" data-nome="${RCM.esc(f.nome || '')}">
        <input type="hidden" name="situacao_receita" value="${RCM.esc(f.situacao_receita || '')}">
        <div class="form-grid">
          <div class="form-group" style="grid-column:1/-1"><label>Nome (como aparece no produto) *</label>
            <input name="nome" value="${RCM.esc(f.nome || '')}" style="text-transform:uppercase"></div>
          <div class="form-group"><label>Tipo</label>
            <select name="tipo">${TIPOS.filter(t => NOME_TIPO[t[0]]).map(t => `<option value="${t[0]}"${f.tipo === t[0] ? ' selected' : ''}>${t[1]}</option>`).join('')}</select></div>
          ${c('Ramo (o que ele vende)', 'ramo', f.ramo)}
          <div class="form-group"><label>CNPJ ou CPF</label>
            <div style="display:flex;gap:6px"><input name="documento" value="${RCM.esc(RCM.doc(f.documento))}" inputmode="numeric" style="flex:1">
              <button type="button" class="btn-secondary" onclick="RCM_FORN.receita()">Buscar na Receita</button></div></div>
          ${c('Razão social', 'razao_social', f.razao_social)}
          ${c('Inscrição estadual', 'ie', f.ie)}
          ${c('Contato (pessoa)', 'contato', f.contato)}
          ${c('Telefone', 'telefone', RCM.fone(f.telefone) || f.telefone, 'inputmode="tel"')}
          ${c('WhatsApp', 'whatsapp', RCM.fone(f.whatsapp) || f.whatsapp, 'inputmode="tel"')}
          ${c('E-mail', 'email', f.email, 'type="email"')}
          ${c('CEP', 'cep', RCM.cep(f.cep), 'inputmode="numeric"')}
          ${c('Endereço', 'logradouro', f.logradouro)}
          ${c('Número', 'numero', f.numero)}
          ${c('Complemento', 'complemento', f.complemento)}
          ${c('Bairro', 'bairro', f.bairro)}
          ${c('Cidade', 'cidade', f.cidade, 'style="text-transform:uppercase"')}
          ${c('UF', 'uf', f.uf, 'maxlength="2" style="text-transform:uppercase"')}
          <div class="form-group" style="grid-column:1/-1"><label>Observações (prazo, pedido mínimo, frete...)</label>
            <textarea name="observacoes" rows="3">${RCM.esc(f.observacoes || '')}</textarea></div>
        </div>
        <label style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" name="ativo" ${f.ativo === false ? '' : 'checked'}> Fornecedor ativo</label>
        ${info.length ? `<p class="form-note" style="margin-top:10px">${info.map(RCM.esc).join(' · ')}.</p>` : ''}
        ${f.cnae_descricao ? `<p class="form-note" style="margin-top:4px">Atividade na Receita: ${RCM.esc(f.cnae_descricao)}.</p>` : ''}
        ${compras ? `<p class="form-note" style="margin-top:4px">Pago de 2022 a 2026 (Syndata): ${RCM.esc(compras)}${f.ultima_compra ? ' · última em ' + dataBR(f.ultima_compra) : ''}.</p>` : ''}
        ${f.motivo ? `<p class="form-note" style="margin-top:4px">${f.conferir ? '<strong>A conferir.</strong> ' : ''}Por que está em "${RCM.esc(NOME_TIPO[f.tipo] || f.tipo)}": ${RCM.esc(f.motivo)}.</p>` : ''}
      </form>`, `
      <button class="btn-secondary" onclick="fecharModal()">Fechar</button>
      <button class="btn-primary" onclick="RCM_FORN.salvar()">${codigo ? 'Salvar' : 'Cadastrar'}</button>`);
    if (!codigo) setTimeout(() => document.querySelector('#forn-form [name=nome]').focus(), 50);
  }

  async function receita() {
    const form = el('forn-form');
    const por = (n, v) => { const c = form.querySelector(`[name=${n}]`); if (c && v && !c.value.trim()) { c.value = v; c.style.background = '#fff8d6'; } };
    try {
      const d = await RCM.cnpj(form.querySelector('[name=documento]').value);
      por('razao_social', d.nome); por('nome', d.fantasia || d.nome);
      por('ie', d.ie); por('cep', RCM.cep(d.cep)); por('logradouro', d.logradouro); por('numero', d.numero);
      por('complemento', d.complemento); por('bairro', d.bairro);
      por('cidade', d.cidade); por('uf', d.uf); por('telefone', RCM.fone(d.telefone)); por('email', d.email);
      if (d.situacao_receita) form.querySelector('[name=situacao_receita]').value = d.situacao_receita;
      RCM.toast(`Receita: ${d.nome} (${d.situacao_receita || 'situação não informada'}). Só preenchi o que estava vazio.`, 'success');
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  async function salvar() {
    const form = el('forn-form');
    const codigo = Number(form.dataset.codigo) || null;
    const d = RCM.ler(form);
    try {
      if (!d.nome) throw new Error('Falta o nome.');
      d.nome = d.nome.toUpperCase();
      for (const k of ['telefone', 'whatsapp']) d[k] = RCM.so(d[k]) || null;
      if (d.documento && ![11, 14].includes(RCM.so(d.documento).length)) throw new Error('O CNPJ tem 14 números (CPF, 11).');
      d.conferir = false;  // ele abriu, olhou e salvou: está conferido
      if (codigo) {
        await RCM.mudar('fornecedores_cadastro', 'codigo', codigo, d, aberto);
        const antes = form.dataset.nome;
        if (antes && antes !== d.nome)  // mudou o nome: os produtos dele acompanham
          await RCM.q(RCM.sb().from('produtos').update({ marca: d.nome }).ilike('marca', antes.replace(/[%_\\]/g, '\\$&')));
      } else {
        await RCM.q(RCM.sb().from('fornecedores_cadastro').insert({ ...d, origem: 'tela' }));
      }
      fecharModal();
      RCM.toast(codigo ? 'Fornecedor salvo' : 'Fornecedor cadastrado', 'success');
      if (window.RCM_CATALOGO) RCM_CATALOGO.esquecerFornecedores();
      carregar();
    } catch (e) {
      RCM.toast(/duplicate key|23505/.test(e.message) ? 'Já existe um fornecedor com esse nome.' : e.message, 'error');
    }
  }

  window.RCM_PAGINAS['cad-fornecedores'] = pagina;
  window.RCM_FORN = { editar, receita, salvar, tipo: trocarTipo };
})();
