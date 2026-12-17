// catalogo.js — aba Catálogo (Bloco 2, 16/12/2026).
// Catálogo sob demanda: começa vazio e cresce conforme o uso (decisão do Rodrigo). Três divisões: Máquinas, Peças, Serviços.
// "Copiar do Syndata": procura na consulta syndata_produtos (nome, NCM e preços, sem estoque) e preenche o item;
// o item copiado mantém o código do Syndata. Item novo ganha código de 100001 em diante (o banco dá).
(function () {
  const DIV = { maquina: 'Máquinas', peca: 'Peças', servico: 'Serviços' };
  const UMA = { maquina: 'Máquina', peca: 'Peça', servico: 'Serviço' };
  let divisao = 'maquina';
  let ultima = '';

  function pagina() {
    const el = document.getElementById('page-catalogo');
    if (!el.dataset.montada) {
      el.dataset.montada = '1';
      el.innerHTML = `
        <div class="page-header">
          <h1>Catálogo</h1>
          <button class="btn-primary" onclick="RCM_CATALOGO.editar()">&#43; Novo item</button>
        </div>
        <div id="ctl-divs" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"></div>
        <input id="ctl-busca" class="search-input" style="width:100%;max-width:640px;font-size:16px;padding:12px 14px"
               placeholder="Buscar por nome, código, referência, marca ou apelido (ex.: elevador 4t)" autocomplete="off">
        <div id="ctl-info" class="form-note" style="margin:8px 0 12px"></div>
        <div class="table-wrapper"><table class="data-table">
          <thead><tr><th>Código</th><th>Item</th><th>Preço</th><th>NCM / NFS-e</th><th>Syndata</th></tr></thead>
          <tbody id="ctl-lista"></tbody></table></div>
        <div id="ctl-falta" class="orc-res"></div>`;
      const b = document.getElementById('ctl-busca');
      b.addEventListener('input', RCM.esperar(() => listar(), 250));
    }
    botoes();
    listar();
    setTimeout(() => document.getElementById('ctl-busca').focus(), 50);
  }

  function botoes() {
    const ops = [...Object.entries(DIV), ['', 'Tudo']];
    document.getElementById('ctl-divs').innerHTML = ops.map(([k, n]) =>
      `<button class="${divisao === k ? 'btn-primary' : 'btn-secondary'}" onclick="RCM_CATALOGO.dividir('${k}')">${n}</button>`).join('');
  }

  function dividir(k) { divisao = k; botoes(); listar(); }

  async function listar() {
    const texto = document.getElementById('ctl-busca').value.trim();
    const chave = divisao + '|' + texto;
    ultima = chave;
    const t0 = performance.now();
    try {
      const busca = cat => RCM.q(RCM.sb().rpc('buscar_produtos', { texto, limite: 60, cat: cat || null }));
      let lista = await busca(divisao), fora = '';
      if (!lista.length && texto && divisao) {  // nada nesta divisão: mostra o que houver nas outras
        lista = await busca('');
        if (lista.length) fora = ` (em ${DIV[divisao]}, nada)`;
      }
      if (ultima !== chave) return;
      const cores = lista.length ? await RCM.q(RCM.sb().from('produto_cores').select('produto, cor, padrao')
        .in('produto', lista.map(p => p.codigo)).eq('ativo', true).order('padrao', { ascending: false })) : [];
      const porProd = {};
      for (const c of cores) (porProd[c.produto] = porProd[c.produto] || []).push(c.cor + (c.padrao ? '*' : ''));
      const ms = Math.round(performance.now() - t0);
      const onde = divisao && !fora ? DIV[divisao] : 'todo o catálogo' + fora;
      document.getElementById('ctl-info').textContent = texto
        ? `${lista.length} achado(s) em ${onde}, ${ms} ms`
        : `${lista.length} item(ns) em ${onde}. O catálogo cresce conforme o uso: use "+ Novo item" (dá para copiar do Syndata).`;
      document.getElementById('ctl-lista').innerHTML = lista.length ? lista.map(p => linha(p, porProd[p.codigo])).join('')
        : `<tr><td colspan="5" class="empty-state">${texto ? 'Não está no catálogo.' : 'Nada aqui ainda. Use "+ Novo item".'}</td></tr>`;
      const falta = texto.length > 1 ? await noSyndata(texto, 8) : [];
      if (ultima === chave) document.getElementById('ctl-falta').innerHTML = htmlSyndata(falta);
    } catch (e) {
      document.getElementById('ctl-info').textContent = 'Erro: ' + e.message;
    }
  }

  function linha(p, cores) {
    const sub = [p.referencia && p.referencia !== String(p.codigo) ? 'ref ' + p.referencia : '', p.marca, cores ? 'cores: ' + cores.join(', ') : '']
      .filter(Boolean).map(RCM.esc).join(' · ');
    const tres = p.categoria === 'servico' ? '' :
      `<br><small style="color:var(--text-light)">var ${RCM.moeda(p.preco_varejo)} · atac ${RCM.moeda(p.preco_atacado)} · dist ${RCM.moeda(p.preco_distrib)}</small>`;
    const fiscal = p.categoria === 'servico' ? `NFS-e ${RCM.esc(p.nfse_ctribnac || '')}` : (p.ncm ? 'NCM ' + RCM.esc(p.ncm) : '<span class="badge badge-pendente">sem NCM</span>');
    return `
      <tr style="cursor:pointer${p.ativo ? '' : ';opacity:.55'}" onclick="RCM_CATALOGO.editar(${p.codigo})">
        <td><strong>${p.codigo}</strong><br><small style="color:var(--text-light)">${UMA[p.categoria]}</small></td>
        <td>${RCM.esc(p.nome)}${p.ativo ? '' : ' <span class="badge">inativo</span>'}${sub ? `<br><small style="color:var(--text-light)">${sub}</small>` : ''}
            ${p.atacado_fora ? '<br><span class="badge badge-pendente" title="O atacado não está entre a distribuidora e o varejo">conferir preços</span>' : ''}</td>
        <td><strong>${p.preco_padrao != null ? RCM.moeda(p.preco_padrao) : '-'}</strong>${tres}</td>
        <td>${fiscal}</td>
        <td>${p.codigo_syndata ? `<span class="badge badge-entregue">Syndata ${p.codigo_syndata}</span>` : '<span class="badge" title="Vai para o Syndata pelo robô quando um pedido com ele for levado para lá">só aqui</span>'}</td>
      </tr>`;
  }

  // ── Ficha do item (novo ou editar) ─────────────────────────────────────────
  function formulario(p) {
    const cat = p.categoria;
    const srv = cat === 'servico';
    const precos = srv
      ? RCM.campo('Valor do serviço (R$)', 'preco_varejo', num(p.preco_varejo), 'inputmode="decimal"')
      : RCM.campo('Preço varejo (R$)', 'preco_varejo', num(p.preco_varejo), 'inputmode="decimal"') +
        RCM.campo('Preço atacado (R$)', 'preco_atacado', num(p.preco_atacado), 'inputmode="decimal"') +
        RCM.campo('Preço distribuidora (R$)', 'preco_distrib', num(p.preco_distrib), 'inputmode="decimal"');
    return `
      <div class="form-grid">
        <div class="form-group" style="grid-column:1/-1"><label>Nome *</label>
          <input name="nome" value="${RCM.esc(p.nome || '')}" style="text-transform:uppercase"></div>
        ${RCM.campo('Referência', 'referencia', p.referencia)}
        ${srv ? '' : RCM.campo('Marca', 'marca', p.marca)}
        ${RCM.campo('Unidade', 'unidade', p.unidade || 'UN', 'maxlength="6" style="text-transform:uppercase"')}
        ${srv ? RCM.campo('Código NFS-e (nacional)', 'nfse_ctribnac', p.nfse_ctribnac || '140201', 'maxlength="8"')
              : RCM.campo('NCM (8 números)', 'ncm', p.ncm, 'maxlength="10" inputmode="numeric"')}
        ${precos}
        ${srv ? '' : RCM.campo('Custo (R$)', 'custo', num(p.custo), 'inputmode="decimal"')}
        <div class="form-group" style="grid-column:1/-1"><label>Apelidos (como a RCM chama; ajudam a busca)</label>
          <input name="apelidos" value="${RCM.esc(p.apelidos || '')}" placeholder="ex.: elevador 4t, elevador grande"></div>
        <div class="form-group" style="grid-column:1/-1"><label>Observações</label>
          <textarea name="observacoes" rows="2">${RCM.esc(p.observacoes || '')}</textarea></div>
      </div>
      <label style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" name="ativo" ${p.ativo === false ? '' : 'checked'}> Item ativo</label>`;
  }

  function num(v) { return v == null ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  function blocoCores(cores) {
    return `
      <h3 style="margin:18px 0 6px">Cores</h3>
      <p class="form-note" style="margin:0 0 6px">Para máquina com grade. A marcada é a padrão (vale quando o cliente não diz a cor). O Cód Grade do Syndata é usado quando o pedido vai para lá.</p>
      <div id="ctl-cores">${(cores.length ? cores : []).map(corLinha).join('')}</div>
      <button type="button" class="btn-secondary" onclick="RCM_CATALOGO.maisCor()">+ cor</button>`;
  }

  function corLinha(c = {}) {
    return `
      <div class="ctl-cor" style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
        <input type="radio" name="ctl-cor-padrao" ${c.padrao ? 'checked' : ''} title="cor padrão">
        <input class="ctl-cor-nome" placeholder="cor (ex.: VERMELHO)" value="${RCM.esc(c.cor || '')}" style="flex:1;text-transform:uppercase">
        <input class="ctl-cor-grade" placeholder="Cód Grade no Syndata" value="${RCM.esc(c.codigo_grade_syndata || '')}" style="flex:1" inputmode="numeric">
        <button type="button" class="btn-danger-sm" onclick="this.parentElement.remove()">Tirar</button>
      </div>`;
  }

  function maisCor() {
    const box = document.getElementById('ctl-cores');
    box.insertAdjacentHTML('beforeend', corLinha({ padrao: !box.children.length }));
  }

  async function editar(codigo, cat) {
    aoSalvar = null;
    try {
      let p = { categoria: cat || divisao || 'maquina', ativo: true };
      let cores = [];
      if (codigo) {
        p = await RCM.q(RCM.sb().from('produtos').select('*').eq('codigo', codigo).single());
        cores = await RCM.q(RCM.sb().from('produto_cores').select('*').eq('produto', codigo).eq('ativo', true).order('padrao', { ascending: false }));
      }
      const novo = !codigo;
      const corpo = `
        ${novo ? `
        <div style="display:flex;gap:16px;margin-bottom:10px">
          ${Object.entries(UMA).map(([k, n]) => `<label><input type="radio" name="ctl-cat" ${p.categoria === k ? 'checked' : ''} onclick="RCM_CATALOGO.trocarTipo('${k}')"> ${n}</label>`).join('')}
        </div>
        <div style="background:var(--bg-light,#f6f6f6);padding:10px 12px;border-radius:8px;margin-bottom:12px">
          <label style="font-weight:600">Copiar do Syndata (nome, NCM e preços; sem estoque)</label>
          <input id="ctl-syn-busca" placeholder="código ou nome no Syndata (ex.: 809, chave de roda)" autocomplete="off" style="width:100%;margin-top:6px">
          <div id="ctl-syn-res" style="margin-top:6px"></div>
        </div>` : `
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
          <span class="badge">Código ${p.codigo}</span><span class="badge">${UMA[p.categoria]}</span>
          ${p.codigo_syndata ? `<span class="badge badge-entregue">Syndata ${p.codigo_syndata}</span>` : '<span class="badge">só aqui</span>'}
          <span class="form-note">mudou em ${RCM.dataHora(p.atualizado_em)}</span>
        </div>`}
        <form id="ctl-form" data-codigo="${codigo || ''}" data-cat="${p.categoria}">
          <input type="hidden" name="codigo_syndata" value="${p.codigo_syndata || ''}">
          ${formulario(p)}
        </form>
        ${p.categoria === 'servico' ? '' : blocoCores(cores)}`;
      abrirModal(novo ? `Novo item · ${UMA[p.categoria]}` : p.nome, corpo, `
        <button class="btn-secondary" onclick="fecharModal()">Fechar</button>
        <button class="btn-primary" onclick="RCM_CATALOGO.salvar()">${novo ? 'Cadastrar' : 'Salvar'}</button>`);
      if (novo) {
        const b = document.getElementById('ctl-syn-busca');
        b.addEventListener('input', RCM.esperar(() => procurarSyndata(b.value), 250));
        setTimeout(() => b.focus(), 50);
      }
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // ── Puxar do Syndata (catálogo, orçamento e OS) ────────────────────────────
  // Um clique no item abre a ficha já preenchida; a pessoa confere, muda o que quiser e cadastra.
  let aoSalvar = null;  // o que fazer com o item novo: pôr no orçamento ou na OS de onde ele foi puxado
  const MAQUINA = /^(ELEVADOR|DESMONTADORA|BALANCEADORA|ALINHADOR|COMPRESSOR|PRENSA|GUINCHO|GIRAFA|MACACO|LAVADORA|RAMPA|GERADOR|PROPULSORA|CALIBRADOR|M[AÁ]QUINA)/i;
  const tipoDe = s => s.natureza === 'S' ? 'servico' : MAQUINA.test(s.nome || '') ? 'maquina' : 'peca';

  async function noSyndata(texto, limite = 5) {  // o que está lá e ainda não está no catálogo
    const l = (await RCM.q(RCM.sb().rpc('buscar_syndata_produtos', { texto, limite: limite + 12 }))).filter(s => !s.bloqueado);
    if (!l.length) return [];
    const ja = await RCM.q(RCM.sb().from('produtos').select('codigo_syndata').in('codigo_syndata', l.map(s => s.codigo)));
    const tem = new Set(ja.map(j => j.codigo_syndata));
    return l.filter(s => !tem.has(s.codigo)).slice(0, limite);
  }

  function htmlSyndata(l, depois = 'null') {
    if (!l.length) return '';
    const preco = s => { const v = [s.preco_varejo, s.preco_atacado, s.preco_distrib].map(Number).filter(x => x > 0); return v.length ? RCM.moeda(Math.min(...v)) : 'sem preço'; };
    return '<p class="form-note" style="margin:10px 0 2px">Só no Syndata. Clique para puxar; dá para mudar antes de salvar:</p>' + l.map(s =>
      `<div style="padding:6px 4px;border-bottom:1px solid var(--border,#eee);cursor:pointer" onclick="RCM_CATALOGO.puxar(${s.codigo}, ${depois})">
        <strong>${s.codigo}</strong> · ${RCM.esc(s.nome)} · <strong>${preco(s)}</strong></div>`).join('');
  }

  async function puxar(codigo, depois, cat) {
    try {
      const s = await RCM.q(RCM.sb().from('syndata_produtos').select('*').eq('codigo', codigo).single());
      await editar(null, cat || tipoDe(s));
      aoSalvar = depois || null;
      achadosSyn = [s];
      usarSyndata(0);
      focarNome(true);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  async function criar(nome, depois, cat = 'peca') {  // não existe nem no Syndata: ficha nova com o que a pessoa digitou
    await editar(null, cat);
    aoSalvar = depois || null;
    document.querySelector('#ctl-form [name=nome]').value = (nome || '').toUpperCase();
    focarNome();
  }

  function focarNome(copiado) {  // já copiado: a caixa de copiar não serve mais, fica só o aviso
    const b = document.getElementById('ctl-syn-busca');
    if (copiado) b.style.display = b.previousElementSibling.style.display = 'none';
    setTimeout(() => document.querySelector('#ctl-form [name=nome]')?.focus(), 120);
  }

  async function trocarTipo(k) {  // máquina, peça ou serviço, sem perder o que já está na ficha
    const antes = [...document.querySelectorAll('#ctl-form [name]')].filter(c => c.type !== 'checkbox' && c.value).map(c => [c.name, c.value]);
    const { codigo_syndata: cod, nome } = Object.fromEntries(antes);
    await (cod ? puxar(Number(cod), aoSalvar, k) : criar(nome, aoSalvar, k));
    for (const [n, v] of antes) { const c = document.querySelector(`#ctl-form [name=${n}]`); if (c) c.value = v; }
  }

  let achadosSyn = [];
  async function procurarSyndata(texto) {
    const res = document.getElementById('ctl-syn-res');
    texto = (texto || '').trim();
    if (!texto) { res.innerHTML = ''; return; }
    try {
      achadosSyn = await RCM.q(RCM.sb().rpc('buscar_syndata_produtos', { texto, limite: 8 }));
      const ja = achadosSyn.length ? await RCM.q(RCM.sb().from('produtos').select('codigo, codigo_syndata')
        .in('codigo_syndata', achadosSyn.map(s => s.codigo))) : [];
      const noCat = Object.fromEntries(ja.map(j => [j.codigo_syndata, j.codigo]));
      res.innerHTML = achadosSyn.length ? achadosSyn.map((s, i) => `
        <div style="display:flex;gap:8px;align-items:center;padding:5px 0;border-bottom:1px solid var(--border,#e5e5e5)">
          <span style="flex:1"><strong>${s.codigo}</strong> · ${RCM.esc(s.nome)}${s.bloqueado ? ' <span class="badge">bloqueado lá</span>' : ''}<br>
            <small style="color:var(--text-light)">${[s.marca, s.ncm ? 'NCM ' + s.ncm : '', s.natureza === 'S' ? 'serviço' : '', s.tem_grade ? 'tem cor' : '',
              s.preco_varejo != null ? 'var ' + RCM.moeda(s.preco_varejo) + ' · dist ' + RCM.moeda(s.preco_distrib) : 'sem preço'].filter(Boolean).map(RCM.esc).join(' · ')}</small></span>
          ${noCat[s.codigo] ? `<button type="button" class="btn-secondary" onclick="RCM_CATALOGO.editar(${noCat[s.codigo]})">já está: abrir</button>`
                            : `<button type="button" class="btn-primary" onclick="RCM_CATALOGO.usarSyndata(${i})">usar</button>`}
        </div>`).join('') : '<p class="form-note">Não achei no Syndata. Preencha à mão abaixo.</p>';
    } catch (e) { res.innerHTML = `<p class="form-note">Erro: ${RCM.esc(e.message)}</p>`; }
  }

  function usarSyndata(i) {
    const s = achadosSyn[i];
    const form = document.getElementById('ctl-form');
    const cat = form.dataset.cat;
    const por = (n, v) => { const f = form.querySelector(`[name=${n}]`); if (f && v != null && v !== '') { f.value = v; f.style.background = '#fff8d6'; } };
    por('nome', s.nome); por('referencia', s.referencia); por('marca', s.marca); por('unidade', s.unidade);
    if (cat !== 'servico') { por('ncm', s.ncm); por('custo', num(s.custo)); por('preco_atacado', num(s.preco_atacado)); por('preco_distrib', num(s.preco_distrib)); }
    por('preco_varejo', num(s.preco_varejo));
    form.querySelector('[name=codigo_syndata]').value = s.codigo;
    form.dataset.syndata = s.codigo;
    document.getElementById('ctl-syn-res').innerHTML = `<p class="form-note">Copiado do Syndata <strong>${s.codigo}</strong> (fica com o mesmo código). ${s.tem_grade ? '<strong>Tem cor no Syndata: ponha as cores e o Cód Grade abaixo.</strong> ' : ''}Confira e aperte Cadastrar.</p>`;
    if (s.natureza === 'S' && cat !== 'servico') RCM.toast('No Syndata isso é serviço. Se for, marque "Serviço" lá em cima.', 'info');
  }

  async function salvar() {
    const form = document.getElementById('ctl-form');
    const codigo = Number(form.dataset.codigo) || null;
    const d = RCM.ler(form);
    try {
      if (!d.nome) throw new Error('Falta o nome.');
      const reg = { ...d, categoria: form.dataset.cat };
      for (const k of ['preco_varejo', 'preco_atacado', 'preco_distrib', 'custo']) if (k in reg) reg[k] = reg[k] == null ? null : RCM.num(reg[k]);
      reg.codigo_syndata = reg.codigo_syndata ? Number(reg.codigo_syndata) : null;
      if (reg.unidade) reg.unidade = reg.unidade.toUpperCase();
      if (reg.ncm && RCM.so(reg.ncm).length !== 8) throw new Error('O NCM tem 8 números.');
      let cod = codigo;
      if (codigo) {
        await RCM.q(RCM.sb().from('produtos').update(reg).eq('codigo', codigo));
      } else {
        if (reg.codigo_syndata) { reg.codigo = reg.codigo_syndata; reg.origem = 'syndata'; }
        const r = await RCM.q(RCM.sb().from('produtos').insert(reg).select('codigo').single());
        cod = r.codigo;
      }
      await salvarCores(cod);
      const depois = aoSalvar;
      aoSalvar = null;
      fecharModal();
      RCM.toast(codigo ? 'Item salvo' : `Item ${cod} cadastrado`, 'success');
      if (depois) return depois(cod);
      if (!document.getElementById('ctl-busca')) return;
      if (!codigo) {  // mostra o item que acabou de entrar
        document.getElementById('ctl-busca').value = String(cod);
        if (divisao && divisao !== reg.categoria) { dividir(reg.categoria); return; }
      }
      listar();
    } catch (e) {
      RCM.toast(/duplicate key|23505/.test(e.message) ? 'Esse código do Syndata já está no catálogo.' : e.message, 'error');
    }
  }

  async function salvarCores(produto) {
    const box = document.getElementById('ctl-cores');
    if (!box) return;
    const linhas = [...box.querySelectorAll('.ctl-cor')].map(l => ({
      cor: l.querySelector('.ctl-cor-nome').value.trim().toUpperCase(),
      codigo_grade_syndata: RCM.so(l.querySelector('.ctl-cor-grade').value) || null,
      padrao: l.querySelector('input[type=radio]').checked,
    })).filter(c => c.cor);
    if (linhas.length && !linhas.some(c => c.padrao)) linhas[0].padrao = true;
    const atuais = await RCM.q(RCM.sb().from('produto_cores').select('id, cor, ativo').eq('produto', produto));
    const ficam = new Set(linhas.map(c => c.cor));
    // primeiro tira o "padrão" de todas (o banco só aceita uma padrão), depois grava
    if (atuais.length) await RCM.q(RCM.sb().from('produto_cores').update({ padrao: false }).eq('produto', produto));
    for (const a of atuais) if (a.ativo && !ficam.has(a.cor)) await RCM.q(RCM.sb().from('produto_cores').update({ ativo: false }).eq('id', a.id));
    if (linhas.length) await RCM.q(RCM.sb().from('produto_cores').upsert(linhas.map(c => ({ produto, ...c, ativo: true })), { onConflict: 'produto,cor' }));
  }

  window.RCM_PAGINAS['catalogo'] = pagina;
  window.RCM_CATALOGO = { dividir, listar, editar, salvar, maisCor, usarSyndata, puxar, criar, trocarTipo, noSyndata, htmlSyndata };
})();
