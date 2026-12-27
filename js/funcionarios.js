// funcionarios.js — aba Funcionários (Bloco 1) e aba Robôs (a fila do PC da RCM), 16/12/2026.
(function () {
  async function pagina() {
    const el = document.getElementById('page-funcionarios');
    el.innerHTML = `
      <div class="page-header">
        <h1>Funcionários</h1>
        <button class="btn-primary" onclick="RCM_FUNC.editar()">&#43; Novo funcionário</button>
      </div>
      <p class="form-note">Técnicos aparecem nas OS; vendedores, nos orçamentos e pedidos. A comissão dos técnicos segue por faixa (aba Comissões).</p>
      <div class="table-wrapper"><table class="data-table">
        <thead><tr><th>Nome</th><th>Cargo</th><th>Faz</th><th>Telefone</th><th>Comissão</th><th>Vendedor no Syndata</th></tr></thead>
        <tbody id="func-lista"><tr><td colspan="6">Carregando...</td></tr></tbody></table></div>`;
    try {
      const lista = await RCM.q(RCM.sb().from('funcionarios').select('*').order('ativo', { ascending: false }).order('nome'));
      document.getElementById('func-lista').innerHTML = lista.map(f => `
        <tr style="cursor:pointer${f.ativo ? '' : ';opacity:.5'}" onclick="RCM_FUNC.editar(${f.id})">
          <td><strong>${RCM.esc(f.nome)}</strong>${f.ativo ? '' : ' <span class="badge">inativo</span>'}</td>
          <td>${RCM.esc(f.cargo || '')}</td>
          <td>${[f.tecnico && 'OS', f.vendedor && 'vendas'].filter(Boolean).join(' e ')}</td>
          <td>${RCM.esc(RCM.fone(f.telefone))}</td>
          <td>${[f.comissao_venda_pct != null && `vendas ${f.comissao_venda_pct}%`, f.comissao_servico_pct != null && `serviços ${f.comissao_servico_pct}%`].filter(Boolean).join(' · ') || (f.tecnico ? 'por faixa' : '')}</td>
          <td>${f.codigo_vendedor_syndata ?? ''}</td>
        </tr>`).join('');
    } catch (e) {
      document.getElementById('func-lista').innerHTML = `<tr><td colspan="6">Erro: ${RCM.esc(e.message)}</td></tr>`;
    }
  }

  let aberto = {};   // como o funcionário estava quando a janela abriu
  async function editar(id) {
    let f = { ativo: true };
    if (id) f = await RCM.q(RCM.sb().from('funcionarios').select('*').eq('id', id).single());
    aberto = f;
    const corpo = `<form id="func-form" class="form-grid">
        ${RCM.campo('Nome *', 'nome', f.nome)}
        ${RCM.campo('Cargo', 'cargo', f.cargo, 'placeholder="técnico, vendedor, escritório"')}
        ${RCM.campo('Telefone', 'telefone', RCM.fone(f.telefone))}
        ${RCM.campo('E-mail', 'email', f.email)}
        ${RCM.campo('Código de vendedor no Syndata', 'codigo_vendedor_syndata', f.codigo_vendedor_syndata)}
        ${RCM.campo('Comissão de vendas (%)', 'comissao_venda_pct', f.comissao_venda_pct)}
        ${RCM.campo('Comissão de serviços (%)', 'comissao_servico_pct', f.comissao_servico_pct, 'placeholder="vazio = por faixa"')}
        <div class="form-group" style="grid-column:1/-1;display:flex;gap:18px;flex-wrap:wrap">
          <label><input type="checkbox" name="tecnico" ${f.tecnico ? 'checked' : ''}> Técnico (aparece nas OS)</label>
          <label><input type="checkbox" name="vendedor" ${f.vendedor ? 'checked' : ''}> Vendedor (orçamentos e pedidos)</label>
          <label><input type="checkbox" name="ativo" ${f.ativo ? 'checked' : ''}> Ativo</label>
        </div>
        <div class="form-group" style="grid-column:1/-1"><label>Observações</label><textarea name="observacoes" rows="2">${RCM.esc(f.observacoes || '')}</textarea></div>
      </form>`;
    abrirModal(id ? f.nome : 'Novo funcionário', corpo, `
      <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
      <button class="btn-primary" onclick="RCM_FUNC.salvar(${id || 0})">Salvar</button>`);
  }

  async function salvar(id) {
    try {
      const d = RCM.ler(document.getElementById('func-form'));
      if (!d.nome) throw new Error('Falta o nome.');
      d.telefone = d.telefone ? RCM.so(d.telefone) : null;
      for (const k of ['codigo_vendedor_syndata', 'comissao_venda_pct', 'comissao_servico_pct']) d[k] = d[k] == null ? null : RCM.num(d[k]);
      if (id) await RCM.mudar('funcionarios', 'id', id, d, aberto);
      else await RCM.q(RCM.sb().from('funcionarios').insert(d));
      fecharModal();
      RCM.toast('Funcionário salvo', 'success');
      pagina();
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // Lista para os selects das abas novas (OS e orçamentos).
  let cache = null;
  async function lista(forcar = false) {
    if (!cache || forcar) cache = await RCM.q(RCM.sb().from('funcionarios').select('id, nome, tecnico, vendedor, codigo_vendedor_syndata, ativo').order('nome'));
    return cache;
  }

  // ── Aba Robôs: o que a tela pediu aos robôs do PC da RCM ──────
  const NOMES = { cliente_para_syndata: 'Copiar cliente para o Syndata', produto_para_syndata: 'Cadastrar item no Syndata',
                  orcamento_enviar: 'Enviar orçamento ao cliente', pedido_para_syndata: 'Levar pedido ao Syndata', os_para_syndata: 'Levar OS ao Syndata', nfse_emitir: 'Emitir NFS-e',
                  nfe_emitir: 'Emitir NF-e', nfe_cancelar: 'Cancelar NF-e', nfe_buscar_entradas: 'Buscar notas de fornecedor', financeiro_syndata: 'Ler o financeiro do Syndata' };
  async function paginaFila() {
    const el = document.getElementById('page-fila');
    el.innerHTML = `
      <div class="page-header"><h1>Robôs</h1><button class="btn-secondary" onclick="RCM_PAGINAS.fila()">Atualizar</button></div>
      <p class="form-note">O que o sistema pediu aos robôs do PC da RCM. "Fazer à mão" = o robô não consegue (ex.: cliente com CPF): faça no Syndata e marque como feito.</p>
      <div class="table-wrapper"><table class="data-table">
        <thead><tr><th>Quando</th><th>O quê</th><th>De quem</th><th>Situação</th><th>Resultado</th><th></th></tr></thead>
        <tbody id="fila-lista"><tr><td colspan="6">Carregando...</td></tr></tbody></table></div>`;
    try {
      const l = await RCM.q(RCM.sb().from('fila').select('*').order('criado_em', { ascending: false }).limit(100));
      document.getElementById('fila-lista').innerHTML = l.length ? l.map(x => `
        <tr>
          <td>${RCM.dataHora(x.criado_em)}</td>
          <td>${NOMES[x.tipo] || x.tipo} <strong>${RCM.esc((x.dados && x.dados.os) ? 'OS ' + x.dados.os : (x.dados && x.dados.pedido) || x.ref)}</strong>${x.dados && x.dados.nome ? '<br><small>' + RCM.esc(x.dados.nome) + '</small>' : ''}</td>
          <td><small>${RCM.esc(x.pedido_por || '')}</small></td>
          <td>${RCM.seloFila(x)}</td>
          <td><small>${RCM.esc(x.resultado || '')}</small></td>
          <td>${x.tipo.startsWith('nfe_') ? '' : `${['manual', 'erro'].includes(x.situacao) ? `<button class="btn-success" onclick="${/^(pedido|os)_para_syndata$/.test(x.tipo) ? `RCM_PED.informar('${RCM.esc(x.ref)}')` : `RCM_FUNC.filaFeito(${x.id})`}">Já fiz</button>` : ''}
              ${['pendente', 'erro', 'manual'].includes(x.situacao) ? `<button class="btn-danger-sm" onclick="RCM_FUNC.filaCancelar(${x.id})">Cancelar</button>` : ''}`}</td>
        </tr>`).join('') : '<tr><td colspan="6" class="empty-state">Nada pedido aos robôs ainda.</td></tr>';
    } catch (e) {
      document.getElementById('fila-lista').innerHTML = `<tr><td colspan="6">Erro: ${RCM.esc(e.message)}</td></tr>`;
    }
  }
  async function filaMudar(id, situacao, resultado) {
    try {
      await RCM.q(RCM.sb().from('fila').update({ situacao, resultado, feito_em: situacao === 'feito' ? new Date().toISOString() : null }).eq('id', id));
      paginaFila();
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  window.RCM_FUNC = {
    editar, salvar, lista,
    filaFeito: id => filaMudar(id, 'feito', 'Feito à mão por ' + ((window.RCM_ENTRAR || {}).usuario || {}).nome),
    filaCancelar: id => filaMudar(id, 'cancelado', 'Cancelado por ' + ((window.RCM_ENTRAR || {}).usuario || {}).nome),
  };
  RCM_PAGINAS['funcionarios'] = pagina;
  RCM_PAGINAS['fila'] = paginaFila;
})();
