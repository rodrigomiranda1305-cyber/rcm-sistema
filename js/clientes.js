// clientes.js — aba Clientes (Bloco 1, 16/12/2026).
// Busca única (nome, fantasia, código, CNPJ/CPF, telefone, cidade), ficha completa com contatos,
// "Novo cliente" pelo CNPJ (Receita, com IE) ou pelo CPF (endereço pelo CEP).
// Cliente novo vai sozinho para a fila "copiar para o Syndata" (gatilho no banco).
// 25/12 (plano 5.6): clicar no cliente abre a ficha com tudo (js/cliente_ficha.js); a janela daqui ficou só para o cadastro.
(function () {
  const CAMPOS = 'codigo, codigo_syndata, tipo, documento, nome, fantasia, ie, ie_indicador, situacao_receita, cep, logradouro, numero, complemento, bairro, cidade, uf, ibge, telefone, celular, email, email_nfe, observacoes, ativo, origem, criado_em, atualizado_em';
  let ultimaBusca = '';

  function pagina() {
    const el = document.getElementById('page-clientes');
    if (!el.dataset.montada) {
      el.dataset.montada = '1';
      el.innerHTML = `
        <div id="cli-lista-tela">
        <div class="page-header">
          <h1>Clientes</h1>
          <button class="btn-primary" onclick="RCM_CLIENTES.novo()">&#43; Novo cliente</button>
        </div>
        <input id="cli-busca" class="search-input" style="width:100%;max-width:640px;font-size:16px;padding:12px 14px"
               placeholder="Buscar por nome, fantasia, CNPJ/CPF, código, telefone ou cidade" autocomplete="off">
        <div id="cli-info" class="form-note" style="margin:8px 0 12px"></div>
        <div class="table-wrapper"><table class="data-table">
          <thead><tr><th>Código</th><th>Cliente</th><th>CNPJ/CPF</th><th>Cidade</th><th>Telefone</th><th>Syndata</th></tr></thead>
          <tbody id="cli-lista"></tbody></table></div>
        </div>
        <div id="cli-ficha" style="display:none"></div>`;
      const busca = document.getElementById('cli-busca');
      busca.addEventListener('input', RCM.esperar(() => listar(busca.value), 250));
    }
    if (RCM_FICHA.mostrar()) return;
    document.getElementById('cli-ficha').style.display = 'none';
    document.getElementById('cli-lista-tela').style.display = '';
    listar(document.getElementById('cli-busca').value);
    setTimeout(() => document.getElementById('cli-busca').focus(), 50);
  }

  async function listar(texto) {
    texto = (texto || '').trim();
    ultimaBusca = texto;
    const info = document.getElementById('cli-info');
    const corpo = document.getElementById('cli-lista');
    const t0 = performance.now();
    try {
      let lista;
      if (texto) {
        lista = await RCM.q(RCM.sb().rpc('buscar_clientes', { texto, limite: 50 }));
      } else {
        lista = await RCM.q(RCM.sb().from('clientes').select(CAMPOS).order('atualizado_em', { ascending: false }).limit(30));
      }
      if (texto !== ultimaBusca) return;  // chegou resposta de uma busca antiga
      const fila = await RCM.fila('cliente_para_syndata', lista.filter(c => !c.codigo_syndata).map(c => c.codigo));
      const ms = Math.round(performance.now() - t0);
      info.textContent = texto ? `${lista.length} achado(s) em ${ms} ms` : 'Os 30 mexidos por último. Digite para buscar entre todos.';
      corpo.innerHTML = lista.length ? lista.map(c => `
        <tr style="cursor:pointer${c.ativo ? '' : ';opacity:.55'}" onclick="RCM_FICHA.abrir(${c.codigo})">
          <td><strong>${c.codigo}</strong></td>
          <td>${RCM.esc(c.nome)}${c.fantasia && c.fantasia !== c.nome ? `<br><small style="color:var(--text-light)">${RCM.esc(c.fantasia)}</small>` : ''}${c.ativo ? '' : ' <span class="badge">inativo</span>'}</td>
          <td>${RCM.esc(RCM.doc(c.documento))}</td>
          <td>${RCM.esc(c.cidade || '')}${c.uf ? '/' + RCM.esc(c.uf) : ''}</td>
          <td>${RCM.esc(RCM.fone(c.celular || c.telefone))}</td>
          <td>${RCM.seloFila(fila[String(c.codigo)], c.codigo_syndata)}</td>
        </tr>`).join('') : '<tr><td colspan="6" class="empty-state">Nenhum cliente achado. Use "+ Novo cliente".</td></tr>';
    } catch (e) {
      info.textContent = 'Erro: ' + e.message;
    }
  }

  function formulario(c) {
    const pj = (c.tipo || 'PJ') === 'PJ';
    return `
      <div class="form-grid">
        ${RCM.campo(pj ? 'Razão social *' : 'Nome *', 'nome', c.nome)}
        ${pj ? RCM.campo('Nome fantasia', 'fantasia', c.fantasia) : ''}
        ${RCM.campo(pj ? 'CNPJ' : 'CPF', 'documento', RCM.doc(c.documento))}
        ${pj ? RCM.campo('Inscrição estadual', 'ie', c.ie) : ''}
        ${pj ? `<div class="form-group"><label>Contribuinte do ICMS</label><select name="ie_indicador">
            <option value="">-</option>
            <option value="1" ${c.ie_indicador == 1 ? 'selected' : ''}>1 · contribuinte</option>
            <option value="2" ${c.ie_indicador == 2 ? 'selected' : ''}>2 · isento</option>
            <option value="9" ${c.ie_indicador == 9 ? 'selected' : ''}>9 · não contribuinte</option></select></div>` : ''}
        ${RCM.campo('CEP', 'cep', RCM.cep(c.cep), 'onblur="RCM_CLIENTES.cepPreencher(this)"')}
        ${RCM.campo('Endereço', 'logradouro', c.logradouro)}
        ${RCM.campo('Número', 'numero', c.numero)}
        ${RCM.campo('Complemento', 'complemento', c.complemento)}
        ${RCM.campo('Bairro', 'bairro', c.bairro)}
        ${RCM.campo('Cidade', 'cidade', c.cidade)}
        ${RCM.campo('UF', 'uf', c.uf, 'maxlength="2" style="text-transform:uppercase"')}
        ${RCM.campo('Telefone', 'telefone', RCM.fone(c.telefone))}
        ${RCM.campo('Celular / WhatsApp', 'celular', RCM.fone(c.celular))}
        ${RCM.campo('E-mail', 'email', c.email)}
        ${RCM.campo('E-mail para NF', 'email_nfe', c.email_nfe)}
        <div class="form-group" style="grid-column:1/-1"><label>Observações</label>
          <textarea name="observacoes" rows="2">${RCM.esc(c.observacoes || '')}</textarea></div>
        <input type="hidden" name="ibge" value="${RCM.esc(c.ibge || '')}">
        <input type="hidden" name="situacao_receita" value="${RCM.esc(c.situacao_receita || '')}">
      </div>`;
  }

  // Campos do formulário -> registro do banco (números limpos, UF maiúscula).
  function limpar(d) {
    const r = { ...d };
    for (const k of ['documento', 'cep', 'telefone', 'celular']) r[k] = r[k] ? RCM.so(r[k]) || null : null;
    if (r.uf) r.uf = r.uf.toUpperCase();
    r.ie_indicador = r.ie_indicador ? Number(r.ie_indicador) : null;
    r.ibge = r.ibge ? Number(r.ibge) : null;
    if (!r.nome) throw new Error('Falta o nome.');
    return r;
  }

  let aberto = {};   // como o cliente estava quando a janela abriu
  async function ficha(codigo) {
    try {
      const c = await RCM.q(RCM.sb().from('clientes').select(CAMPOS).eq('codigo', codigo).single());
      aberto = c;
      const contatos = await RCM.q(RCM.sb().from('cliente_contatos').select('*').eq('cliente', codigo).order('principal', { ascending: false }));
      const fila = (await RCM.fila('cliente_para_syndata', [codigo]))[String(codigo)];
      const origem = { syndata: 'veio do Syndata', cnpj: 'cadastrado pelo CNPJ', manual: 'cadastrado à mão', whatsapp: 'cadastrado pelo WhatsApp', robo: 'cadastrado por robô' }[c.origem] || c.origem;
      const corpo = `
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
          <span class="badge">Código ${c.codigo}</span>
          ${RCM.seloFila(fila, c.codigo_syndata)}
          ${c.situacao_receita ? `<span class="badge ${/ativa/i.test(c.situacao_receita) ? 'badge-entregue' : 'badge-aberto'}">Receita: ${RCM.esc(c.situacao_receita)}</span>` : ''}
          <span class="form-note">${RCM.esc(origem)} · mudou em ${RCM.dataHora(c.atualizado_em)}</span>
          ${RCM.so(c.documento).length === 14 ? '<button type="button" class="btn-secondary" style="margin-left:auto" onclick="RCM_CLIENTES.completar(this)">Completar pela Receita</button>' : ''}
        </div>
        ${fila && fila.situacao !== 'feito' && fila.resultado ? `<p class="form-note">Robô: ${RCM.esc(fila.resultado)}</p>` : ''}
        <form id="cli-form">${formulario(c)}
          <label style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" name="ativo" ${c.ativo ? 'checked' : ''}> Cliente ativo</label>
        </form>
        <h3 style="margin:18px 0 8px">Contatos</h3>
        <div id="cli-contatos">${contatos.length ? contatos.map(k => `
          <div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--border,#eee)">
            <span style="flex:1"><strong>${RCM.esc(k.nome || '')}</strong>${k.funcao ? ' · ' + RCM.esc(k.funcao) : ''}${k.principal ? ' <span class="badge">principal</span>' : ''}<br>
            <small>${RCM.esc(RCM.fone(k.telefone))}${k.whatsapp && k.telefone ? ' (WhatsApp)' : ''}${k.email ? ' · ' + RCM.esc(k.email) : ''}</small></span>
            <button class="btn-danger-sm" onclick="RCM_CLIENTES.tirarContato(${k.id}, ${c.codigo})">Tirar</button>
          </div>`).join('') : '<p class="form-note">Nenhum contato.</p>'}</div>
        <form id="cli-contato-novo" class="form-grid" style="margin-top:8px">
          ${RCM.campo('Nome', 'nome', '')}${RCM.campo('Função', 'funcao', '', 'placeholder="comprador, dono..."')}
          ${RCM.campo('Telefone', 'telefone', '')}${RCM.campo('E-mail', 'email', '')}
          <div class="form-group"><label>&nbsp;</label><button type="button" class="btn-secondary" onclick="RCM_CLIENTES.addContato(${c.codigo})">&#43; Contato</button></div>
        </form>`;
      const rodape = `
        ${fila && ['erro', 'manual'].includes(fila.situacao) ? `<button class="btn-warning" onclick="RCM_CLIENTES.refila(${c.codigo})">Tentar o Syndata de novo</button>` : ''}
        <button class="btn-secondary" onclick="fecharModal()">Fechar</button>
        <button class="btn-primary" onclick="RCM_CLIENTES.salvar(${c.codigo})">Salvar</button>`;
      abrirModal(`${c.nome}`, corpo, rodape);
    } catch (e) {
      RCM.toast('Erro ao abrir o cliente: ' + e.message, 'error');
    }
  }

  async function salvar(codigo) {
    try {
      const d = limpar(RCM.ler(document.getElementById('cli-form')));
      await RCM.mudar('clientes', 'codigo', codigo, d, aberto);
      RCM.toast('Cliente ' + codigo + ' salvo', 'success');
      fecharModal();
      RCM_FICHA.atualizar();
      listar(document.getElementById('cli-busca').value);
    } catch (e) {
      RCM.toast(e.message, 'error');
    }
  }

  async function addContato(codigo) {
    const d = RCM.ler(document.getElementById('cli-contato-novo'));
    if (!d.nome && !d.telefone) return RCM.toast('Ponha pelo menos o nome ou o telefone.', 'error');
    try {
      await RCM.q(RCM.sb().from('cliente_contatos').insert({ cliente: codigo, ...d, telefone: d.telefone ? RCM.so(d.telefone) : null }));
      RCM_FICHA.atualizar();
      ficha(codigo);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  async function tirarContato(id, codigo) {
    try {
      await RCM.q(RCM.sb().from('cliente_contatos').delete().eq('id', id));
      RCM_FICHA.atualizar();
      ficha(codigo);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  async function refila(codigo) {
    try {
      const c = await RCM.q(RCM.sb().from('clientes').select('codigo, documento, nome, tipo').eq('codigo', codigo).single());
      await RCM.q(RCM.sb().from('fila').insert({ tipo: 'cliente_para_syndata', ref: String(codigo), dados: { documento: c.documento, nome: c.nome, tipo: c.tipo } }));
      RCM.toast('Pedido de novo ao robô', 'success');
      ficha(codigo);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // ── Novo cliente ──────────────────────────────────────────────
  function novo(tipo = 'PJ') {
    const corpo = `
      <div style="display:flex;gap:16px;margin-bottom:12px">
        <label><input type="radio" name="cli-tipo" ${tipo === 'PJ' ? 'checked' : ''} onclick="RCM_CLIENTES.novo('PJ')"> Empresa (CNPJ)</label>
        <label><input type="radio" name="cli-tipo" ${tipo === 'PF' ? 'checked' : ''} onclick="RCM_CLIENTES.novo('PF')"> Pessoa (CPF)</label>
      </div>
      ${tipo === 'PJ' ? `
      <div style="display:flex;gap:8px;align-items:flex-end;margin-bottom:6px">
        <div class="form-group" style="flex:1;margin:0"><label>CNPJ</label>
          <input id="cli-novo-cnpj" placeholder="só os números ou com pontos" onkeydown="if(event.key==='Enter'){event.preventDefault();RCM_CLIENTES.receita()}"></div>
        <button class="btn-primary" onclick="RCM_CLIENTES.receita()">Buscar na Receita</button>
      </div>
      <p class="form-note" id="cli-novo-fonte">Digite o CNPJ e busque: os dados vêm da Receita, com a inscrição estadual.</p>` :
      '<p class="form-note">CPF não tem consulta pública: preencha à mão. O CEP completa o endereço.</p>'}
      <form id="cli-form" data-tipo="${tipo}">${formulario({ tipo })}</form>`;
    abrirModal('Novo cliente', corpo, `
      <button class="btn-secondary" onclick="fecharModal()">Cancelar</button>
      <button class="btn-primary" onclick="RCM_CLIENTES.cadastrar()">Cadastrar</button>`);
    setTimeout(() => (document.getElementById('cli-novo-cnpj') || document.querySelector('#cli-form [name=nome]')).focus(), 50);
  }

  async function receita() {
    const campo = document.getElementById('cli-novo-cnpj');
    const fonte = document.getElementById('cli-novo-fonte');
    fonte.textContent = 'Buscando na Receita...';
    const t0 = performance.now();
    try {
      const doc = RCM.so(campo.value);
      const ja = await RCM.q(RCM.sb().from('clientes').select('codigo, nome').eq('documento', doc).limit(1));
      if (ja.length) {
        fonte.innerHTML = `<strong>Já é cliente: código ${ja[0].codigo} · ${RCM.esc(ja[0].nome)}</strong> <button class="btn-link" onclick="RCM_FICHA.abrir(${ja[0].codigo})">abrir a ficha</button>`;
        return;
      }
      const f = await RCM.cnpj(doc);
      document.getElementById('cli-form').innerHTML = formulario(f);
      const s = (f.situacao_receita || '').toUpperCase();
      fonte.innerHTML = `${RCM.esc(f._fonte)} em ${Math.round(performance.now() - t0)} ms · situação <strong>${RCM.esc(s || '?')}</strong>` +
        (s && s !== 'ATIVA' ? ' <span class="badge badge-aberto">empresa não está ativa</span>' : '') +
        (f.ie ? '' : ' · <strong>sem IE achada: conferir antes da nota</strong>');
    } catch (e) {
      fonte.textContent = 'Erro: ' + e.message;
    }
  }

  async function cepPreencher(el) {
    const form = el.closest('form');
    if (!form || RCM.so(el.value).length !== 8) return;
    const vazio = n => !form.querySelector(`[name=${n}]`)?.value;
    if (!vazio('logradouro') && !vazio('cidade')) return;  // não apaga o que já está preenchido
    try {
      const e = await RCM.cepBusca(el.value);
      for (const [k, v] of Object.entries(e)) {
        const f = form.querySelector(`[name=${k}]`);
        if (f && v && !f.value) f.value = k === 'cep' ? RCM.cep(v) : v;
      }
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // Ficha de cliente antigo: busca o CNPJ na Receita e preenche SÓ os campos vazios (não troca o que já tem).
  async function completar(btn) {
    const form = document.getElementById('cli-form');
    const doc = form.querySelector('[name=documento]').value;
    btn.disabled = true; btn.textContent = 'Buscando...';
    try {
      const r = await RCM.cnpj(doc);
      let n = 0;
      for (const [k, v] of Object.entries(r)) {
        const f = form.querySelector(`[name=${k}]`);
        if (!f || v == null || v === '' || f.value) continue;
        f.value = k === 'cep' ? RCM.cep(v) : (k === 'telefone' || k === 'celular') ? RCM.fone(v) : v;
        f.style.background = '#fff8d6'; n++;
      }
      RCM.toast(n ? `Preenchi ${n} campo(s) vazio(s), em amarelo. Confira e aperte Salvar.` : 'A Receita não tinha nada além do que já está aqui.', n ? 'success' : 'info');
    } catch (e) { RCM.toast(e.message, 'error'); }
    btn.disabled = false; btn.textContent = 'Completar pela Receita';
  }

  async function cadastrar() {
    const form = document.getElementById('cli-form');
    try {
      const d = limpar(RCM.ler(form));
      const tipo = document.querySelector('input[name=cli-tipo]:checked')?.parentElement.textContent.includes('CPF') ? 'PF' : 'PJ';
      d.tipo = tipo;
      d.origem = tipo === 'PJ' && d.situacao_receita ? 'cnpj' : 'manual';
      if (tipo === 'PJ' && d.documento && d.documento.length !== 14) throw new Error('CNPJ precisa de 14 números.');
      if (tipo === 'PF' && d.documento && d.documento.length !== 11) throw new Error('CPF precisa de 11 números.');
      const r = await RCM.q(RCM.sb().from('clientes').insert(d).select('codigo, nome').single());
      fecharModal();
      RCM.toast(`Cliente ${r.codigo} cadastrado. O robô copia para o Syndata.`, 'success');
      document.getElementById('cli-busca').value = String(r.codigo);
      listar(String(r.codigo));
    } catch (e) {
      const m = /CLIENTE JÁ CADASTRADO: código (\d+)/.exec(e.message);
      if (m) return RCM.toast(`Já é cliente: código ${m[1]}`, 'error');
      RCM.toast(e.message, 'error');
    }
  }

  window.RCM_CLIENTES = { completar, ficha, salvar, novo, receita, cadastrar, cepPreencher, addContato, tirarContato, refila, listar };
  RCM_PAGINAS['clientes'] = pagina;
})();
