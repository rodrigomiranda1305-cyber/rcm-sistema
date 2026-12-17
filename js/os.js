// os.js — OS completa (Bloco 4, 16/12/2026): a OS nasce aqui, sem o Syndata.
// Mesma tabela e mesmo formato das OS antigas (ordens_servico), então concluir, recebimento e comissão seguem como
// sempre (app.js). Número próprio a partir de 2001 (bloco4.sql), porque o Syndata ainda abre OS lá.
// NFS-e: a tela só PEDE (fila nfse_emitir); quem confere, emite e grava o número na OS é o robô (nfse_fila.py).
// Quem pode pedir está no banco (perfis.emite_nota), não aqui.
(function () {
  const COM_PO = ['00902073000179'];  // Goiânia Shopping: a descrição é exatamente a da P.O., sem VENC
  const APARECIDA = 5201405;
  const LIMITE_NOTA_MS = 5 * 60 * 1000;
  let r = null;            // rascunho: a OS aberta no editor (só vai ao banco no Salvar)
  let cliTela = null;      // ficha do cliente escolhido (para mostrar endereço)
  let salvando = false;
  let buscaN = 0;          // só a última busca digitada desenha o resultado
  let nf = null;           // pedido de nota aberto no modal

  const el = id => document.getElementById(id);
  const copia = o => JSON.parse(JSON.stringify(o));
  const soma = itens => Math.round(itens.reduce((s, i) => s + (Number(i.valorTotal) || 0), 0) * 100) / 100;
  const br = v => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // ── Editor ─────────────────────────────────────────────────────────────────
  function vazia() {
    return { id: null, numeroOS: null, dataAbertura: RCM.hoje(), cliente: null, cidade: '', descricaoServico: '', itens: [],
             recebimentoEntrega: 0, tecnicos: [], pagamento: '', garantia: '' };
  }

  function temAlgo(o) { return !!(o && (o.cliente || o.descricaoServico || o.itens.length)); }

  function nova() {
    if (!r || r.id || !temAlgo(r)) { r = vazia(); cliTela = null; }
    else RCM.toast('Continuando a OS que ainda não foi salva.', 'info');
    navegarPara('os-editor');
  }

  async function abrir(id) {
    const o = Storage.getOrdemServico(id);
    if (!o) return RCM.toast('Não achei essa OS.', 'error');
    fecharModal();
    r = vazia();
    for (const [k, v] of Object.entries(copia(o))) if (v != null || !(k in r)) r[k] = v;
    cliTela = null;
    navegarPara('os-editor');
    try { cliTela = await clienteDaOS(o); if (r && r.id === id) desenharCliente(); } catch (e) { /* sem ficha: mostra só o nome */ }
  }

  function limpar() { r = vazia(); cliTela = null; pagina(); }

  async function pagina() {
    if (!r) r = vazia();
    const menu = document.querySelector('[data-page="assistencia-tecnica"]');
    if (menu) menu.classList.add('active');
    const p = el('page-os-editor');
    const sec = (n, t) => `<h3 style="margin:18px 0 8px;display:flex;gap:8px;align-items:center"><span class="badge">${n}</span>${t}</h3>`;
    p.innerHTML = `
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:6px">
        <button class="btn-secondary" onclick="navegarPara('assistencia-tecnica')">&larr; Assistência</button>
        <h1 style="margin:0">${r.numeroOS ? 'OS ' + RCM.esc(r.numeroOS) : 'Nova OS'}</h1>
        ${r.id ? '' : '<small class="form-note">o número sai ao salvar</small>'}
        <span id="os-total" style="margin-left:auto;font-size:22px;font-weight:800"></span>
      </div>
      ${sec(1, 'Cliente')}<div id="os-cli"></div>
      ${sec(2, 'Serviço')}
      <div class="form-grid">
        <div class="form-group" style="grid-column:1/-1"><label>O que foi pedido / o que foi feito</label>
          <textarea class="orc-in" rows="3" placeholder="Ex.: troca do motor do elevador 4 ton e nivelamento" oninput="RCM_OS.campo('descricaoServico', this.value)">${RCM.esc(r.descricaoServico)}</textarea></div>
        <div class="form-group" style="grid-column:1/-1"><label>Técnico(s) * (a comissão sai daqui)</label><div id="os-tecs" style="display:flex;gap:8px;flex-wrap:wrap"></div></div>
        <div class="form-group"><label>Data de abertura</label><input type="date" value="${RCM.esc(r.dataAbertura)}" onchange="RCM_OS.campo('dataAbertura', this.value)"></div>
        <div class="form-group"><label>Cidade do serviço</label><input id="os-cidade" value="${RCM.esc(r.cidade)}" placeholder="GOIANIA - GO" oninput="RCM_OS.campo('cidade', this.value)"></div>
      </div>
      ${sec(3, 'Serviços e peças')}
      <input id="os-item-busca" class="orc-in" placeholder="Busque: elevador 4, desmontadora, 680, chave reversora..." autocomplete="off">
      <div id="os-item-res" class="orc-res"></div>
      <div class="table-wrapper" style="margin-top:8px"><table class="data-table">
        <thead><tr><th>Qtd</th><th>Serviço ou peça</th><th>Valor unitário</th><th>Total</th><th></th></tr></thead>
        <tbody id="os-itens"></tbody></table></div>
      ${sec(4, 'Fechamento (opcional)')}
      <div class="form-grid">
        <div class="form-group"><label>Pagamento</label><input value="${RCM.esc(r.pagamento)}" placeholder="PIX, boleto 15 dias..." oninput="RCM_OS.campo('pagamento', this.value)"></div>
        <div class="form-group"><label>Garantia</label><input value="${RCM.esc(r.garantia)}" placeholder="90 dias" oninput="RCM_OS.campo('garantia', this.value)"></div>
        <div class="form-group"><label>Receber na entrega (R$)</label><input value="${Number(r.recebimentoEntrega) ? br(r.recebimentoEntrega) : ''}" inputmode="decimal" onchange="RCM_OS.campo('recebimentoEntrega', RCM.num(this.value) || 0)"></div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:18px 0 30px;padding-top:12px;border-top:1px solid var(--border,#e5e5e5)">
        <button id="os-salvar" class="btn-primary" onclick="RCM_OS.salvar()">Salvar OS</button>
        ${r.id ? '' : '<button class="btn-secondary" onclick="RCM_OS.limpar()">Limpar</button>'}
      </div>`;
    desenharCliente();
    desenharItens();
    const ib = el('os-item-busca');
    ib.addEventListener('input', RCM.esperar(() => buscarItem(ib.value), 250));
    desenharTecnicos();
  }

  function campo(nome, valor) { r[nome] = valor; }

  async function desenharTecnicos() {
    const alvo = el('os-tecs');
    let nomes = [];
    try { nomes = (await RCM_FUNC.lista()).filter(f => f.tecnico && f.ativo).map(f => f.nome); }
    catch (e) { nomes = [...TECNICOS_OS_LISTA]; }  // sem internet na hora: a lista fixa da tela antiga
    nomes = [...new Set([...nomes, 'RCM', ...r.tecnicos])];
    if (!alvo.isConnected) return;
    alvo.innerHTML = nomes.map(n => `<label style="display:inline-flex;gap:6px;align-items:center;border:1px solid #cfcfcf;border-radius:8px;padding:8px 12px;cursor:pointer">
      <input type="checkbox" value="${RCM.esc(n)}" ${r.tecnicos.includes(n) ? 'checked' : ''} onchange="RCM_OS.tecnico(this.value, this.checked)"> ${RCM.esc(n)}</label>`).join('');
  }

  function tecnico(nome, sim) { r.tecnicos = sim ? [...new Set([...r.tecnicos, nome])] : r.tecnicos.filter(t => t !== nome); }

  // ── Cliente ────────────────────────────────────────────────────────────────
  function desenharCliente() {
    const alvo = el('os-cli');
    if (!alvo) return;
    if (r.cliente && r.cliente.nome) {
      const c = cliTela;
      alvo.innerHTML = `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
        <div style="flex:1"><strong>${RCM.esc(r.cliente.nome)}</strong>${r.cliente.codigo ? ` <small>(${RCM.esc(r.cliente.codigo)})</small>` : ' <span class="badge">sem cadastro</span>'}<br>
          <small style="color:var(--text-light)">${RCM.esc([r.cliente.cnpj, c ? RCM.endereco(c) : r.cidade, c ? (RCM.fone(c.celular) || RCM.fone(c.telefone)) : ''].filter(Boolean).join(' · '))}</small></div>
        <button class="btn-secondary" onclick="RCM_OS.trocarCliente()">trocar</button></div>`;
      return;
    }
    alvo.innerHTML = `
      <div style="display:flex;gap:8px">
        <input id="os-cli-busca" class="orc-in" style="flex:1" placeholder="Nome, código, cidade ou CNPJ (cliente novo: digite o CNPJ e aperte Consultar CNPJ)" autocomplete="off">
        <button class="btn-primary" style="white-space:nowrap" onclick="RCM_OS.cnpj()">Consultar CNPJ</button>
      </div>
      <div id="os-cli-res" class="orc-res"></div>
      <div style="display:flex;gap:8px;align-items:center;margin-top:8px">
        <small style="white-space:nowrap">ou sem cadastro:</small>
        <input id="os-cli-nome" class="orc-in" style="flex:1" placeholder="só o nome (depois não dá para tirar nota sem o cadastro)">
      </div>`;
    const cb = el('os-cli-busca');
    cb.addEventListener('input', RCM.esperar(() => buscarCliente(cb.value), 250));
    cb.addEventListener('keydown', e => { if (e.key === 'Enter' && RCM.so(cb.value).length === 14) { e.preventDefault(); cnpj(); } });
    el('os-cli-nome').addEventListener('change', e => {
      const nome = e.target.value.trim();
      if (!nome) return;
      r.cliente = { codigo: '', nome: nome.toUpperCase(), cnpj: '' };
      cliTela = null;
      desenharCliente();
    });
  }

  async function buscarCliente(texto) {
    const res = el('os-cli-res'), n = ++buscaN;
    if (!res) return;
    if (!texto.trim()) { res.innerHTML = ''; return; }
    try {
      const l = await RCM.q(RCM.sb().rpc('buscar_clientes', { texto: texto.trim(), limite: 8 }));
      if (n !== buscaN || !res.isConnected) return;
      res.innerHTML = l.map(c => `<div style="padding:6px 4px;border-bottom:1px solid var(--border,#eee);cursor:pointer" onclick="RCM_OS.escolherCliente(${c.codigo})">
          <strong>${RCM.esc(c.nome)}</strong> <small>(${c.codigo})</small> · <small>${RCM.esc(RCM.doc(c.documento))} · ${RCM.esc(c.cidade || '')}/${RCM.esc(c.uf || '')}</small></div>`).join('')
        || `<p class="form-note">${RCM.so(texto).length === 14 ? 'Esse CNPJ ainda não é cliente: aperte <strong>Consultar CNPJ</strong> (ou Enter).' : 'Não achei. Cliente novo: digite o CNPJ e aperte Consultar CNPJ.'}</p>`;
    } catch (e) { if (res.isConnected) res.innerHTML = `<p class="form-note">Erro: ${RCM.esc(e.message)}</p>`; }
  }

  async function escolherCliente(codigo) {
    try {
      const c = await RCM.q(RCM.sb().from('clientes').select('*').eq('codigo', codigo).single());
      cliTela = c;
      // codigo e cnpj em texto, como nas OS antigas (a busca da lista usa toLowerCase)
      r.cliente = { codigo: String(c.codigo), nome: c.nome, cnpj: RCM.doc(c.documento) };
      r.cidade = [c.cidade, c.uf].filter(Boolean).join(' - ');
      if (el('os-cidade')) el('os-cidade').value = r.cidade;
      desenharCliente();
      if (el('os-item-busca')) el('os-item-busca').focus();
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  function trocarCliente() { r.cliente = null; cliTela = null; desenharCliente(); }

  async function cnpj(forcar) {
    const res = el('os-cli-res');
    res.innerHTML = '<p class="form-note">Consultando a Receita...</p>';
    try {
      const a = await RCM.clientePorCnpj(el('os-cli-busca').value, forcar);
      if (a.inativa) { res.innerHTML = RCM.avisoInativa(a.inativa, 'RCM_OS.cnpj(true)'); return; }
      RCM.toast(a.texto, 'success');
      await escolherCliente(a.codigo);
    } catch (e) { res.innerHTML = `<p class="form-note">${RCM.esc(e.message)}</p>`; }
  }

  // A ficha do cliente de uma OS. Pelo CNPJ/CPF primeiro; pelo código só quando a OS não tem documento:
  // o código das OS importadas é o do Syndata, o das que nascem aqui é o nosso.
  async function clienteDaOS(o) {
    const c = o.cliente || {}, doc = RCM.so(c.cnpj), cod = Number(RCM.so(c.codigo)) || 0;
    const uma = async (col, v) => (await RCM.q(RCM.sb().from('clientes').select('*').eq(col, v).limit(1)))[0] || null;
    if (doc.length === 14 || doc.length === 11) return uma('documento', doc);
    return cod ? uma(o.origem === 'sistema' ? 'codigo' : 'codigo_syndata', cod) : null;
  }

  // ── Serviços e peças ───────────────────────────────────────────────────────
  // Catálogo e Syndata juntos. Na frente vem serviço, e entre eles o mais usado nas OS que já existem.
  // O que só existe no Syndata entra no catálogo com o clique; peça ou máquina, quem diz é a pessoa.
  async function buscarItem(texto) {
    const res = el('os-item-res'), n = ++buscaN;
    if (!texto.trim()) { res.innerHTML = ''; return; }
    try {
      const t = texto.trim();
      const [cat, syn] = await Promise.all([
        RCM.q(RCM.sb().rpc('buscar_produtos', { texto: t, limite: 40, cat: null })),
        RCM.q(RCM.sb().rpc('buscar_syndata_produtos', { texto: t, limite: 60 })),
      ]);
      const codigos = syn.map(s => s.codigo);
      const ja = codigos.length ? (await RCM.q(RCM.sb().from('produtos').select('codigo_syndata').in('codigo_syndata', codigos))).map(x => x.codigo_syndata) : [];
      if (n !== buscaN || !res.isConnected) return;
      const usos = {};
      for (const o of Storage.getOrdensServico()) for (const i of o.itens || []) usos[i.codigo] = (usos[i.codigo] || 0) + 1;
      const lista = [
        ...cat.filter(p => p.ativo).map((p, k) => ({ cod: p.codigo, nome: p.nome, preco: p.preco_padrao, servico: p.categoria === 'servico', nosso: true, k })),
        ...syn.filter(s => !ja.includes(s.codigo) && !s.bloqueado).map((s, k) => ({ cod: s.codigo, nome: s.nome, preco: s.preco_varejo, servico: s.natureza === 'S', nosso: false, k })),
      ].sort((a, b) => (b.servico - a.servico) || ((usos[b.cod] || 0) - (usos[a.cod] || 0)) || (b.nosso - a.nosso) || (a.k - b.k)).slice(0, 10);
      res.innerHTML = lista.map(x => {
        const txt = `<strong>${x.cod}</strong> · ${RCM.esc(x.nome)} · <strong>${Number(x.preco) ? RCM.moeda(x.preco) : 'sem preço'}</strong>`;
        const umClique = x.nosso || x.servico;
        return `<div style="padding:6px 4px;border-bottom:1px solid var(--border,#eee);${umClique ? 'cursor:pointer' : ''}" ${umClique ? `onclick="${x.nosso ? `RCM_OS.addItem(${x.cod})` : `RCM_OS.addSyndata(${x.cod}, 'servico')`}"` : ''}>${txt}
          ${x.nosso ? '' : `<small style="color:var(--text-light)">do Syndata, entra no catálogo${umClique ? '' : ' como:'}</small>`}
          ${umClique ? '' : `<button type="button" class="btn-secondary" style="padding:3px 10px" onclick="RCM_OS.addSyndata(${x.cod}, 'peca')">peça</button>
            <button type="button" class="btn-secondary" style="padding:3px 10px" onclick="RCM_OS.addSyndata(${x.cod}, 'maquina')">máquina</button>`}</div>`;
      }).join('') || '<p class="form-note">Não achei. Use um serviço parecido e mude o texto na linha, ou cadastre na aba Catálogo.</p>';
    } catch (e) { if (res.isConnected) res.innerHTML = `<p class="form-note">Erro: ${RCM.esc(e.message)}</p>`; }
  }

  function porNaOS(p) {
    const preco = Number(p.preco_padrao) || 0;
    r.itens.push({ codigo: String(p.codigo), descricao: p.nome, unidade: p.unidade || (p.categoria === 'servico' ? 'SV' : 'UN'),
                   quantidade: 1, valorUnitario: preco, valorTotal: preco });
    desenharItens();
    const b = el('os-item-busca');
    if (b) { b.value = ''; b.focus(); }
    if (el('os-item-res')) el('os-item-res').innerHTML = '';
    buscaN++;
  }

  async function addItem(codigo) {
    try { porNaOS(await RCM.q(RCM.sb().from('produtos').select('codigo, nome, unidade, categoria, preco_padrao').eq('codigo', codigo).single())); }
    catch (e) { RCM.toast(e.message, 'error'); }
  }

  async function addSyndata(codigo, categoria) {  // o mesmo que o rcm.py copiar_do_syndata faz
    try {
      const s = await RCM.q(RCM.sb().from('syndata_produtos').select('*').eq('codigo', codigo).single());
      const servico = categoria === 'servico';
      const novo = { codigo: s.codigo, codigo_syndata: s.codigo, categoria, origem: 'syndata',
                     referencia: s.referencia, nome: s.nome, unidade: s.unidade || (servico ? 'SV' : 'UN'), preco_varejo: s.preco_varejo };
      if (!servico) Object.assign(novo, { marca: s.marca, ncm: s.ncm, custo: s.custo, preco_atacado: s.preco_atacado, preco_distrib: s.preco_distrib });
      const p = await RCM.q(RCM.sb().from('produtos').insert(novo).select('codigo, nome, unidade, categoria, preco_padrao').single());
      RCM.toast(`${p.nome} entrou no catálogo (${{ servico: 'serviço', peca: 'peça', maquina: 'máquina' }[categoria]}).`, 'success');
      porNaOS(p);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  function desenharItens() {
    const t = el('os-itens');
    if (!t) return;
    t.innerHTML = r.itens.length ? r.itens.map((i, k) => `<tr>
        <td style="width:80px"><input type="number" min="0.01" step="any" value="${Number(i.quantidade)}" style="width:70px" onchange="RCM_OS.item(${k}, 'quantidade', Number(this.value))"></td>
        <td><input value="${RCM.esc(i.descricao)}" style="width:100%;min-width:220px" onchange="RCM_OS.item(${k}, 'descricao', this.value)">${i.codigo ? `<br><small style="color:var(--text-light)">código ${RCM.esc(i.codigo)}</small>` : ''}</td>
        <td><input value="${Number(i.valorUnitario) ? br(i.valorUnitario) : ''}" placeholder="0,00" style="width:110px" inputmode="decimal" onchange="RCM_OS.item(${k}, 'valorUnitario', RCM.num(this.value) || 0)"></td>
        <td style="white-space:nowrap"><strong>${RCM.moeda(i.valorTotal)}</strong></td>
        <td><button class="btn-danger-sm" onclick="RCM_OS.tirar(${k})">Tirar</button></td></tr>`).join('')
      : '<tr><td colspan="5" class="empty-state">Nenhum serviço ou peça ainda.</td></tr>';
    el('os-total').textContent = RCM.moeda(soma(r.itens));
  }

  function item(k, campoItem, valor) {
    const i = r.itens[k];
    if (campoItem === 'quantidade' && !(valor > 0)) RCM.toast('Quantidade precisa ser maior que zero.', 'error');
    else i[campoItem] = valor;
    i.valorTotal = Math.round((Number(i.quantidade) || 0) * (Number(i.valorUnitario) || 0) * 100) / 100;
    desenharItens();
  }

  function tirar(k) { r.itens.splice(k, 1); desenharItens(); }

  // ── Salvar ─────────────────────────────────────────────────────────────────
  async function salvar() {
    if (salvando) return;
    const falta = !(r.cliente && r.cliente.nome) ? 'Escolha o cliente.'
      : !r.dataAbertura ? 'Ponha a data de abertura.'
      : !(r.descricaoServico.trim() || r.itens.length) ? 'Escreva o serviço ou ponha um item.'
      : !r.tecnicos.length ? 'Escolha o técnico (ou RCM, se não for de ninguém).' : null;
    if (falta) return RCM.toast(falta, 'error');
    salvando = true;
    const b = el('os-salvar');
    if (b) { b.disabled = true; b.textContent = 'Salvando...'; }
    const rasc = r;
    try {
      const eraNova = !rasc.id;
      // O número e o id ficam no rascunho antes de gravar: se a internet cair, o próximo Salvar usa os mesmos.
      if (!rasc.numeroOS) rasc.numeroOS = String(await RCM.q(RCM.sb().rpc('proximo_numero_os')));
      const id = rasc.id || rasc._id || (rasc._id = Storage.generateId());
      const { _id, ...campos } = rasc;
      const noBanco = Storage.getOrdemServico(id) || {};  // o que mudou por fora (concluída, recebida, nota) não se perde
      const o = {
        ...noBanco, id,
        origem: noBanco.origem || (eraNova ? 'sistema' : undefined),
        numeroOS: campos.numeroOS, dataAbertura: campos.dataAbertura, cliente: campos.cliente, cidade: campos.cidade.trim(),
        descricaoServico: campos.descricaoServico.trim(), itens: copia(campos.itens), valorTotal: soma(campos.itens),
        recebimentoEntrega: Number(campos.recebimentoEntrega) || 0, tecnicos: [...campos.tecnicos],
        pagamento: campos.pagamento.trim(), garantia: campos.garantia.trim(),
        status: noBanco.status || 'em_andamento', recebimento: noBanco.recebimento || 'aberto',
        dataConclusao: noBanco.dataConclusao || null, dataRecebimento: noBanco.dataRecebimento || null,
        dataCriacao: noBanco.dataCriacao || new Date().toISOString(),
      };
      await Storage.saveOrdemServico(o);
      await _sincronizarAssistenciaOS(o);  // comissão do técnico, igual à OS importada
      r = null; cliTela = null;
      RCM.toast(`OS ${o.numeroOS} salva.`, 'success');
      navegarPara('assistencia-tecnica');
      verDetalhesOS(id);
    } catch (e) {
      RCM.toast('Não salvou: ' + e.message + '. O que você digitou continua aqui.', 'error');
      if (b && b.isConnected) { b.disabled = false; b.textContent = 'Salvar OS'; }
    }
    salvando = false;
  }

  // ── PDF (modelos/os.html, o mesmo do robô os_pdf.py) ────────────────────────
  function dadosPdf(o, c, semValores) {
    c = c || {};
    const doc = RCM.so(c.documento || (o.cliente || {}).cnpj);
    const docTxt = doc.length === 14 ? 'CNPJ ' + RCM.doc(doc) + (c.ie ? ' · IE ' + c.ie : '') : doc.length === 11 ? 'CPF ' + RCM.doc(doc) : '';
    const q = v => { v = Number(v) || 0; return Number.isInteger(v) ? String(v) : v.toLocaleString('pt-BR'); };
    const itens = (o.itens || []).map(i => ({ qtd: q(i.quantidade), cod: i.codigo || '', descricao: String(i.descricao || '').replace(/^-\s*/, ''),
      unit: RCM.moeda(i.valorUnitario), total: RCM.moeda(i.valorTotal) }));
    return {
      numero: o.numeroOS || '', cls_valor: semValores ? 'semvalor' : '', cls_itens: itens.length ? '' : 'vazio', itens,
      cliente_nome: (o.cliente || {}).nome || c.nome || '', cliente_doc: docTxt, cliente_end: RCM.endereco(c) || o.cidade || '',
      cliente_fone: RCM.fone(c.celular) || RCM.fone(c.telefone), data: RCM.dataBr(o.dataAbertura), conclusao: RCM.dataBr(o.dataConclusao) || '___/___/______',
      tecnicos: (o.tecnicos || []).join(', '), descricao: o.descricaoServico || '', total_geral: RCM.moeda(o.valorTotal),
      pagamento: o.pagamento || '', garantia: o.garantia || '', cls_cond: (o.pagamento || o.garantia) ? '' : 'vazio',
      cls_pag: o.pagamento ? '' : 'vazio', cls_gar: o.garantia ? '' : 'vazio',
    };
  }

  async function html(id, semValores) {
    const o = Storage.getOrdemServico(id);
    const [c, modelo] = await Promise.all([clienteDaOS(o), RCM.modelo('os')]);
    return RCM.preencher(modelo, dadosPdf(o, c, semValores));
  }

  async function pdf(id) {
    const janela = window.open('', '_blank');  // abre já no clique (o navegador não bloqueia)
    if (!janela) return RCM.toast('O navegador bloqueou a janela do PDF. Libere os pop-ups deste site.', 'error');
    try {
      const doc = await html(id);
      janela.document.open();
      janela.document.write(doc);
      janela.document.close();
      // Barra só na tela (não sai no papel): com ou sem valores, um clique cada.
      janela.document.body.insertAdjacentHTML('afterbegin', `<div class="so-tela" style="position:sticky;top:0;display:flex;gap:8px;padding:10px;background:#111;margin-bottom:10px">
        <style>@media print{.so-tela{display:none!important}} .so-tela button{font:600 14px sans-serif;padding:9px 14px;border:0;border-radius:7px;cursor:pointer}</style>
        <button id="com">Imprimir / salvar PDF</button><button id="sem">Imprimir sem valores</button></div>`);
      const imprimir = sem => { janela.document.body.classList.toggle('semvalor', sem); janela.print(); };
      janela.document.getElementById('com').onclick = () => imprimir(false);
      janela.document.getElementById('sem').onclick = () => imprimir(true);
    } catch (e) { janela.close(); RCM.toast(e.message, 'error'); }
  }

  // ── NFS-e ──────────────────────────────────────────────────────────────────
  // Passo 1: preencher. Passo 2: conferir como vai sair. Só o "Emitir a nota agora" do passo 2 pede ao robô.
  const VER_NOTA = 'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=';

  function seloNota(o) {  // linha na janela de detalhes da OS (app.js)
    const n = o.nfse;
    if (!n || !(n.numero || n.situacao === 'emitindo')) return '';
    const v = n.numero
      ? `nº ${RCM.esc(n.numero)} · ${RCM.moeda(n.valor)}${/^\d{50}$/.test(n.chave || '') ? ` · <a href="${VER_NOTA}${n.chave}" target="_blank" rel="noopener">ver</a>` : ''}`
      : 'robô emitindo...';
    return `<div class="info-item"><span class="info-label">NFS-e</span><span class="info-value">${v}</span></div>`;
  }

  function textoServico(o) {  // sugestão do "o que foi feito": itens e descrição da OS, numa linha
    const itens = (o.itens || []).map(i => String(i.descricao || '').replace(/^-\s*/, '').replace(/\.\s*$/, '')).filter(Boolean);
    const d = String(o.descricaoServico || '').replace(/\s+/g, ' ').trim();
    return [[...new Set(itens)].join(', ') || 'SERVIÇOS PRESTADOS', d].filter(Boolean).join(' - ').toUpperCase().slice(0, 900);
  }

  async function nota(id) {
    const o = Storage.getOrdemServico(id);
    if (!o) return;
    abrirModal('Nota de serviço (NFS-e)', '<p class="form-note">Abrindo...</p>', '<button class="btn-secondary" onclick="fecharModal()">Fechar</button>');
    try {
      const [c, pedidos] = await Promise.all([clienteDaOS(o),
        RCM.q(RCM.sb().from('fila').select('id, situacao, resultado, criado_em').eq('tipo', 'nfse_emitir').eq('ref', id).order('id', { ascending: false }).limit(1))]);
      const ult = pedidos[0];
      const hoje = RCM.hoje();
      const naCidade = c && o.cidade && semAcento(o.cidade).startsWith(semAcento(c.cidade || '?'));
      const po = !!c && COM_PO.includes(RCM.so(c.documento));
      nf = {
        id, os: o.numeroOS || '', c, ult, po, repetida: false, vencs: [''],
        valor: Number(o.valorTotal) || 0, desc: textoServico(o),
        // data do serviço: a da conclusão se for deste mês; senão hoje (nota com competência de outro mês mexe na contabilidade)
        comp: o.dataConclusao && o.dataConclusao.slice(0, 7) === hoje.slice(0, 7) && o.dataConclusao <= hoje ? o.dataConclusao : hoje,
        local: po ? 'rcm' : (naCidade || !o.cidade) ? 'cliente' : 'outro', outro: o.cidade || '',
      };
      if (ult && ['pendente', 'fazendo'].includes(ult.situacao)) return acompanhar(ult.id);
      formNota();
    } catch (e) { el('modal-body').innerHTML = `<p class="form-note">Erro: ${RCM.esc(e.message)}</p>`; }
  }

  function semAcento(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim(); }

  function faltaNoCadastro(c) {
    const doc = RCM.so(c.documento);
    if (doc.length === 11) return [];  // CPF: a nota aceita sem endereço
    if (doc.length !== 14) return ['CNPJ ou CPF'];
    return [['cep', 'CEP'], ['logradouro', 'rua'], ['bairro', 'bairro'], ['ibge', 'cidade']].filter(([k]) => !c[k]).map(([, n]) => n);
  }

  function descFinal() {
    const d = nf.desc.replace(/\s+/g, ' ').trim();
    const v = nf.vencs.filter(Boolean).sort().map(RCM.dataBr);
    if (nf.po || !v.length) return d;
    return `${d} VENC: ${v.length > 1 ? v.slice(0, -1).join(', ') + ' E ' + v[v.length - 1] : v[0]}`;
  }

  function formNota() {
    const { c, ult } = nf;
    const rodape = (extra = '') => `<button class="btn-secondary" onclick="verDetalhesOS('${nf.id}')">Voltar à OS</button>${extra}`;
    if (!c) return abrirModal('Nota de serviço (NFS-e)', '<p>O cliente desta OS não está no cadastro. Cadastre na aba Clientes (pelo CNPJ) e troque o cliente na OS.</p>', rodape());
    const falta = faltaNoCadastro(c);
    const avisoUlt = ult && ['erro', 'manual'].includes(ult.situacao)
      ? `<div style="border-left:4px solid #d97706;background:#fff8e6;padding:10px 12px;margin-bottom:12px"><strong>O último pedido não saiu:</strong> ${RCM.esc(ult.resultado || '')}
          ${/parecida|já existe/i.test(ult.resultado || '') ? `<br><label style="display:inline-flex;gap:6px;margin-top:6px"><input type="checkbox" ${nf.repetida ? 'checked' : ''} onchange="RCM_OS.nfCampo('repetida', this.checked)"> Não é repetida: é outro serviço, quero a nota mesmo assim</label>` : ''}</div>` : '';
    const avisoFalta = falta.length
      ? `<div style="border-left:4px solid #dc2626;background:#fef2f2;padding:10px 12px;margin-bottom:12px">Falta no cadastro do cliente: <strong>${falta.join(', ')}</strong>. A nota não sai sem isso.
          ${RCM.so(c.documento).length === 14 ? '<br><button class="btn-primary" style="margin-top:8px" onclick="RCM_OS.nfCompletar(this)">Completar pela Receita</button>' : ''}</div>` : '';
    const local = (k, t) => `<label style="display:inline-flex;gap:6px;align-items:center"><input type="radio" name="nf-local" ${nf.local === k ? 'checked' : ''} onclick="RCM_OS.nfCampo('local', '${k}', true)"> ${t}</label>`;
    abrirModal(`Nota de serviço · ${c.nome}`, `${avisoUlt}${avisoFalta}
      <div class="form-grid">
        <div class="form-group" style="grid-column:1/-1"><label>O que foi feito *</label>
          <textarea class="orc-in" rows="3" oninput="RCM_OS.nfCampo('desc', this.value)">${RCM.esc(nf.desc)}</textarea></div>
        <div class="form-group"><label>Valor da nota (R$) *</label><input value="${nf.valor ? br(nf.valor) : ''}" inputmode="decimal" onchange="RCM_OS.nfCampo('valor', RCM.num(this.value) || 0)"></div>
        <div class="form-group"><label>Data do serviço *</label><input type="date" value="${nf.comp}" max="${RCM.hoje()}" onchange="RCM_OS.nfCampo('comp', this.value)"></div>
        <div class="form-group" style="grid-column:1/-1"><label>Vencimento ${nf.po ? '' : '* (vai escrito na nota)'}</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            ${nf.po ? '<small class="form-note">Com P.O. a descrição vai exatamente como está, sem vencimento.</small>' : nf.vencs.map((v, k) => `<input type="date" value="${v}" onchange="RCM_OS.nfVenc(${k}, this.value)" style="width:auto">`).join('')
              + '<button type="button" class="btn-secondary" onclick="RCM_OS.nfVenc(-1)">&#43; parcela</button>'}
            <label style="display:inline-flex;gap:6px;align-items:center;margin-left:auto"><input type="checkbox" ${nf.po ? 'checked' : ''} onchange="RCM_OS.nfCampo('po', this.checked, true)"> cliente com P.O.</label>
          </div></div>
        <div class="form-group" style="grid-column:1/-1"><label>Onde o serviço foi feito *</label>
          <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center">
            ${local('cliente', `no cliente (${RCM.esc(c.cidade || '?')}/${RCM.esc(c.uf || '?')})`)} ${local('rcm', 'na RCM (Aparecida)')} ${local('outro', 'outra cidade')}
            ${nf.local === 'outro' ? `<input value="${RCM.esc(nf.outro)}" placeholder="CALDAS NOVAS - GO" style="width:auto;min-width:220px" oninput="RCM_OS.nfCampo('outro', this.value)">` : ''}
          </div></div>
      </div>`, rodape(falta.length ? '' : '<button class="btn-primary" onclick="RCM_OS.nfConferir()">Conferir a nota</button>'));
  }

  function nfCampo(k, v, redesenhar) { nf[k] = v; if (redesenhar) formNota(); }
  function nfVenc(k, v) { if (k < 0) { nf.vencs.push(''); formNota(); } else nf.vencs[k] = v; }

  // Cliente sem rua no cadastro: o endereço inteiro vem da Receita (é o que a nota exige). Com rua, só o que falta.
  async function nfCompletar(btn) {
    btn.disabled = true; btn.textContent = 'Buscando...';
    try {
      const f = await RCM.cnpj(nf.c.documento);
      const chaves = ['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'ibge'];
      const muda = {};
      for (const k of chaves) if (f[k] != null && (!nf.c.logradouro || !nf.c[k])) muda[k] = f[k];
      for (const k of ['ie', 'ie_indicador', 'telefone', 'email']) if (f[k] != null && (nf.c[k] == null || nf.c[k] === '')) muda[k] = f[k];
      if (!Object.keys(muda).length) throw new Error('A Receita também não tem esse dado. Preencha na ficha do cliente.');
      nf.c = await RCM.q(RCM.sb().from('clientes').update(muda).eq('codigo', nf.c.codigo).select('*').single());
      RCM.toast('Endereço completado pela Receita.', 'success');
      formNota();
    } catch (e) { RCM.toast(e.message, 'error'); btn.disabled = false; btn.textContent = 'Completar pela Receita'; }
  }

  function localNota() {
    if (nf.local === 'rcm') return { ibge: APARECIDA, nome: 'Aparecida de Goiânia/GO' };
    if (nf.local === 'cliente') return { ibge: Number(nf.c.ibge), nome: `${nf.c.cidade}/${nf.c.uf}` };
    return { cidade: nf.outro.trim(), nome: nf.outro.trim() };
  }

  function nfConferir() {
    const falta = !(nf.valor > 0) ? 'Ponha o valor da nota.' : nf.desc.trim().length < 5 ? 'Escreva o que foi feito.'
      : !nf.comp || nf.comp > RCM.hoje() ? 'A data do serviço não pode ser no futuro.'
      : !nf.po && !nf.vencs.some(Boolean) ? 'Ponha o vencimento (pago na hora: a data de hoje).'
      : nf.local === 'cliente' && !nf.c.ibge ? 'O cadastro do cliente está sem cidade: escolha "outra cidade" e escreva.'
      : nf.local === 'outro' && !/\p{L}{3,}.*[-/ ]\s*[A-Za-z]{2}\s*$/u.test(nf.outro) ? 'Escreva a cidade com o estado. Ex.: CALDAS NOVAS - GO' : null;
    if (falta) return RCM.toast(falta, 'error');
    const l = (a, b) => `<div class="info-item"><span class="info-label">${a}</span><span class="info-value">${b}</span></div>`;
    const c = nf.c;
    abrirModal('Confira: é assim que a nota vai sair', `
      <div class="modal-info-grid">
        ${l('Cliente', RCM.esc(c.nome))}${l('CNPJ/CPF', RCM.esc(RCM.doc(c.documento)))}
        ${l('Valor', `<span class="valor-destaque">${RCM.moeda(nf.valor)}</span>`)}${l('Data do serviço', RCM.dataBr(nf.comp))}
        ${l('Serviço feito em', RCM.esc(localNota().nome))}${l('ISS', '3%, não retido')}
      </div>
      <h3 style="margin:16px 0 6px">Descrição</h3><p style="font-weight:600">${RCM.esc(descFinal())}</p>
      <p class="form-note">O robô confere antes se esta nota já existe. Emitida, ela vale como nota fiscal; cancelar só com o Rodrigo.</p>`,
      `<button class="btn-secondary" onclick="RCM_OS.nfVoltar()">Corrigir</button>
       <button id="nf-emitir" class="btn-success" onclick="RCM_OS.nfEmitir()">Emitir a nota agora</button>`);
  }

  async function nfEmitir() {
    const b = el('nf-emitir');
    b.disabled = true; b.textContent = 'Pedindo...';
    const { nome, ...onde } = localNota();
    try {
      const p = await RCM.q(RCM.sb().from('fila').insert({ tipo: 'nfse_emitir', ref: nf.id, dados: {
        os: nf.os, nome: nf.c.nome, cliente: nf.c.codigo, valor: nf.valor.toFixed(2), descricao: descFinal(), po: nf.po,
        vencimentos: nf.po ? [] : nf.vencs.filter(Boolean).sort(), competencia: nf.comp, local: onde, repetida: nf.repetida,
      } }).select('id').single());
      acompanhar(p.id);
    } catch (e) {
      b.disabled = false; b.textContent = 'Emitir a nota agora';
      RCM.toast(/fila_uma_aberta|duplicate/.test(e.message) ? 'Esta nota já foi pedida: o robô está com ela.' : e.message, 'error');
    }
  }

  async function acompanhar(filaId) {
    const meu = nf;
    abrirModal('Nota de serviço (NFS-e)', '<div id="nf-andamento" style="font-size:16px;padding:10px 0">Pedido feito. Esperando o robô...</div><p class="form-note">Pode fechar: o robô continua. O resultado fica na OS e na aba Robôs.</p>',
      '<button class="btn-secondary" onclick="fecharModal()">Fechar</button>');
    const t0 = Date.now();
    while (Date.now() - t0 < LIMITE_NOTA_MS) {
      await new Promise(ok => setTimeout(ok, 2500));
      const a = el('nf-andamento');
      if (!a || nf !== meu || el('modal-overlay').style.display === 'none') return;
      let l;
      try { l = await RCM.q(RCM.sb().from('fila').select('situacao, resultado').eq('id', filaId).single()); } catch (e) { continue; }
      if (l.situacao === 'fazendo') a.textContent = 'O robô está conferindo e emitindo (até 1 minuto)...';
      else if (l.situacao === 'pendente' && Date.now() - t0 > 90 * 1000) a.textContent = 'O robô ainda não pegou o pedido. O PC da RCM está ligado e com internet?';
      else if (l.situacao === 'feito') {
        a.innerHTML = `<strong style="color:#15803d">${RCM.esc(l.resultado || 'Nota emitida.')}</strong>`;
        el('modal-footer').innerHTML = `<button class="btn-primary" onclick="verDetalhesOS('${meu.id}')">Ver a OS</button>`;
        return;
      } else if (l.situacao !== 'pendente') return nota(meu.id);  // erro ou à mão: volta ao formulário com o motivo em cima
    }
  }

  RCM_PAGINAS['os-editor'] = pagina;
  window.RCM_OS = { nova, abrir, limpar, campo, tecnico, escolherCliente, trocarCliente, cnpj, addItem, addSyndata, item, tirar, salvar, html, pdf,
                    seloNota, nota, nfCampo, nfVenc, nfCompletar, nfConferir, nfVoltar: formNota, nfEmitir };
})();
