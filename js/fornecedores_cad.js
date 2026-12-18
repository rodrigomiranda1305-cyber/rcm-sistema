// fornecedores_cad.js — aba Fornecedores (cadastro), 17/12/2026.
// Por enquanto fornecedor e marca são a mesma coisa (Rodrigo): o produto guarda o nome em produtos.marca.
// A lista nasceu das marcas do Syndata (a API de lá não tem cadastro de fornecedor: CNPJ e contato entram aqui).
// O SALDO dos fornecedores é outra aba (Financeiro › Saldo Fornecedores) e outra tabela.
(function () {
  let todos = [];
  const el = id => document.getElementById(id);
  const limpo = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

  async function pagina() {
    const pg = el('page-cad-fornecedores');
    if (!pg.dataset.montada) {
      pg.dataset.montada = '1';
      pg.innerHTML = `
        <div class="page-header">
          <h1>Fornecedores</h1>
          <button class="btn-primary" onclick="RCM_FORN.editar()">&#43; Novo fornecedor</button>
        </div>
        <input id="forn-busca" class="search-input" style="width:100%;max-width:640px;font-size:16px;padding:12px 14px"
               placeholder="Buscar por nome, CNPJ, cidade ou contato" autocomplete="off">
        <div id="forn-info" class="form-note" style="margin:8px 0 12px"></div>
        <div class="table-wrapper"><table class="data-table">
          <thead><tr><th>Fornecedor / marca</th><th>CNPJ</th><th>Contato</th><th>Cidade</th><th>Produtos</th></tr></thead>
          <tbody id="forn-lista"></tbody></table></div>`;
      el('forn-busca').addEventListener('input', RCM.esperar(mostrar, 150));
    }
    await carregar();
  }

  async function carregar() {
    try {
      todos = await RCM.q(RCM.sb().from('fornecedores_lista').select('*').order('ativo', { ascending: false }).order('nome').limit(2000));
      mostrar();
    } catch (e) { el('forn-info').textContent = 'Erro: ' + e.message; }
  }

  function mostrar() {
    const palavras = limpo(el('forn-busca').value).split(/\s+/).filter(Boolean);
    const lista = todos.filter(f => {
      const t = limpo([f.nome, f.razao_social, f.documento, f.cidade, f.contato, f.telefone, f.whatsapp].join(' '));
      return palavras.every(p => t.includes(p));
    });
    const semDados = todos.filter(f => f.ativo && !f.documento && !f.telefone && !f.whatsapp).length;
    el('forn-info').textContent = `${lista.length} de ${todos.length} fornecedor(es).` + (semDados ? ` ${semDados} ainda sem CNPJ nem telefone: clique para completar.` : '');
    el('forn-lista').innerHTML = lista.length ? lista.map(f => `
      <tr style="cursor:pointer${f.ativo ? '' : ';opacity:.55'}" onclick="RCM_FORN.editar(${f.codigo})">
        <td><strong>${RCM.esc(f.nome)}</strong>${f.ativo ? '' : ' <span class="badge">inativo</span>'}${f.razao_social ? `<br><small style="color:var(--text-light)">${RCM.esc(f.razao_social)}</small>` : ''}</td>
        <td>${f.documento ? RCM.esc(RCM.doc(f.documento)) : '<span style="color:var(--text-light)">-</span>'}</td>
        <td>${[f.contato, RCM.fone(f.whatsapp) || RCM.fone(f.telefone)].filter(Boolean).map(RCM.esc).join(' · ') || '<span style="color:var(--text-light)">-</span>'}</td>
        <td>${RCM.esc([f.cidade, f.uf].filter(Boolean).join('/'))}</td>
        <td>${f.produtos || '<span style="color:var(--text-light)">0</span>'}</td>
      </tr>`).join('') : '<tr><td colspan="5" class="empty-state">Nenhum fornecedor com esse texto.</td></tr>';
  }

  function editar(codigo) {
    const f = codigo ? todos.find(x => x.codigo === codigo) : { ativo: true };
    if (!f) return;
    const c = RCM.campo;
    abrirModal(codigo ? f.nome : 'Novo fornecedor', `
      <form id="forn-form" data-codigo="${codigo || ''}" data-nome="${RCM.esc(f.nome || '')}">
        <div class="form-grid">
          <div class="form-group" style="grid-column:1/-1"><label>Nome (como aparece no produto) *</label>
            <input name="nome" value="${RCM.esc(f.nome || '')}" style="text-transform:uppercase"></div>
          <div class="form-group"><label>CNPJ</label>
            <div style="display:flex;gap:6px"><input name="documento" value="${RCM.esc(RCM.doc(f.documento))}" inputmode="numeric" style="flex:1">
              <button type="button" class="btn-secondary" onclick="RCM_FORN.receita()">Buscar na Receita</button></div></div>
          ${c('Razão social', 'razao_social', f.razao_social)}
          ${c('Contato (pessoa)', 'contato', f.contato)}
          ${c('Telefone', 'telefone', RCM.fone(f.telefone) || f.telefone, 'inputmode="tel"')}
          ${c('WhatsApp', 'whatsapp', RCM.fone(f.whatsapp) || f.whatsapp, 'inputmode="tel"')}
          ${c('E-mail', 'email', f.email, 'type="email"')}
          ${c('Cidade', 'cidade', f.cidade, 'style="text-transform:uppercase"')}
          ${c('UF', 'uf', f.uf, 'maxlength="2" style="text-transform:uppercase"')}
          <div class="form-group" style="grid-column:1/-1"><label>Observações (prazo, pedido mínimo, frete...)</label>
            <textarea name="observacoes" rows="3">${RCM.esc(f.observacoes || '')}</textarea></div>
        </div>
        <label style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" name="ativo" ${f.ativo === false ? '' : 'checked'}> Fornecedor ativo</label>
        ${codigo ? `<p class="form-note" style="margin-top:10px">${f.produtos || 0} produto(s) com este fornecedor${f.marca_syndata ? ' · marca ' + f.marca_syndata + ' no Syndata' : ''}.</p>` : ''}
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
      por('cidade', d.cidade); por('uf', d.uf); por('telefone', RCM.fone(d.telefone)); por('email', d.email);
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
      if (codigo) {
        await RCM.q(RCM.sb().from('fornecedores_cadastro').update(d).eq('codigo', codigo));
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
  window.RCM_FORN = { editar, receita, salvar };
})();
