// notas_entrada.js — aba Notas fiscais › Compras: dar entrada nas notas que os fornecedores emitiram para a RCM (24/12/2026).
// As notas chegam pelo robô (API, de hora em hora) ou pelo XML escolhido aqui. Dar entrada é a rpc entrada_lancar: soma o
// estoque do produto já contado, atualiza o custo, aprende a origem e o NCM e lembra qual é o nosso produto.
// O A pagar continua vindo do Syndata: as parcelas da nota ficam aqui só para conferir com o boleto.
(function () {
  const el = id => document.getElementById(id);
  const esc = t => RCM.esc(t);
  const br = v => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const TIPOS = { revenda: 'Para revender', uso: 'Uso e consumo da RCM', ativo: 'Máquina ou móvel da RCM (imobilizado)', bonificacao: 'Bonificação ou brinde', garantia: 'Garantia ou remessa', devolucao: 'Cliente devolveu', outro: 'Outra entrada' };
  const COM_PRODUTO = ['revenda', 'bonificacao', 'devolucao'];
  const SITUACAO = { nova: ['falta dar entrada', 'badge-pendente'], lancada: ['entrada feita', 'badge-entregue'], syndata: ['entrada pelo Syndata', 'badge-est-vendido'], ignorada: ['sem entrada', 'badge-est-vendido'] };
  const { aviso, linha } = RCM_NOTAS;
  let lista = [], d = null, buscaN = 0;

  async function contar() {
    try {
      const { count, error } = await RCM.sb().from('notas_entrada').select('chave', { count: 'exact', head: true }).eq('situacao', 'nova').eq('cancelada', false);
      if (!error && el('nf-novas')) el('nf-novas').textContent = count ? `(${count})` : '';
    } catch (e) { /* sem internet: fica sem o número */ }
  }

  // ── Lista ──────────────────────────────────────────────────────────────────
  function montar() {
    el('nf-acoes').innerHTML = `<label class="btn-secondary nf-arquivo">Abrir XML do fornecedor<input type="file" accept=".xml,text/xml" multiple onchange="RCM_ENTRADA.importar(this)"></label>
      <button class="btn-primary" onclick="RCM_ENTRADA.buscar(this)">Buscar notas novas</button>`;
    el('nf-corpo').innerHTML = `<div class="filters-bar"><select id="ne-sit" aria-label="Situação"><option value="nova">Falta dar entrada</option><option value="lancada">Entrada feita aqui</option><option value="syndata">Pelo Syndata (2026)</option><option value="ignorada">Sem entrada</option><option value="">Todas</option></select>
        <input type="text" id="ne-busca" class="search-input" placeholder="Fornecedor ou número" autocomplete="off"></div>
      <div id="ne-info" class="nf-obs"></div>
      <div class="table-wrapper"><table class="data-table"><thead><tr><th>Nota</th><th>Emissão</th><th>Fornecedor</th><th class="nf-num">Valor</th><th>Situação</th><th></th></tr></thead><tbody id="ne-lista"><tr><td colspan="6">Carregando...</td></tr></tbody></table></div>`;
    el('ne-sit').addEventListener('change', carregar);
    el('ne-busca').addEventListener('input', RCM.esperar(mostrar, 150));
    carregar();
  }

  async function carregar() {
    if (!el('ne-lista')) return;
    const s = el('ne-sit').value;
    try {
      const monta = () => { const q = RCM.sb().from('notas_entrada').select('chave, numero, serie, emitente_nome, emitente_uf, emissao, valor, situacao, tipo, data_entrada, cancelada, motivo').order('emissao', { ascending: false }).order('chave'); return s ? q.eq('situacao', s) : q; };
      lista = await RCM.todos(monta);
      mostrar();
    } catch (e) { el('ne-lista').innerHTML = `<tr><td colspan="6">Erro: ${esc(e.message)}</td></tr>`; }
  }

  function mostrar() {
    const limpo = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), b = limpo(el('ne-busca').value);
    const l = lista.filter(x => !b || limpo(`${x.emitente_nome} ${x.numero}`).includes(b));
    el('ne-info').textContent = l.length ? `${l.length} nota(s), ${RCM.moeda(l.reduce((s, x) => s + Number(x.valor), 0))}.` : '';
    el('ne-lista').innerHTML = l.length ? l.map(x => {
      const [t, c] = SITUACAO[x.situacao];
      return `<tr><td><strong>${x.numero}</strong></td><td>${RCM.dataBr(x.emissao)}</td><td>${esc(x.emitente_nome)} <small>${esc(x.emitente_uf || '')}</small></td><td class="nf-num">${br(x.valor)}</td>
        <td><span class="badge ${c}">${t}</span>${x.cancelada ? ' <span class="badge badge-receb-aberto">fornecedor cancelou</span>' : ''}${x.data_entrada ? `<br><small>${TIPOS[x.tipo] || ''}, ${RCM.dataBr(x.data_entrada)}</small>` : x.situacao === 'ignorada' ? `<br><small>${esc(x.motivo || '')}</small>` : ''}</td>
        <td><button class="${x.situacao === 'nova' ? 'btn-primary' : 'btn-secondary'} nf-peq" onclick="RCM_ENTRADA.abrir('${x.chave}')">${x.situacao === 'nova' ? 'Dar entrada' : 'Ver'}</button></td></tr>`;
    }).join('') : `<tr><td colspan="6" class="empty-state">${el('ne-sit').value === 'nova' ? 'Nenhuma nota esperando entrada. Clique em Buscar notas novas ou abra o XML que o fornecedor mandou.' : 'Nada aqui.'}</td></tr>`;
  }

  // ── Trazer notas (quem faz é o robô) ───────────────────────────────────────
  async function pedir(ref, dados) {
    const f = await RCM.q(RCM.sb().from('fila').insert({ tipo: 'nfe_buscar_entradas', ref, dados }).select('id').single());
    for (let k = 0; k < 60; k++) {
      await new Promise(ok => setTimeout(ok, 2000));
      const l = await RCM.q(RCM.sb().from('fila').select('situacao, resultado').eq('id', f.id).single());
      if (['feito', 'erro', 'manual', 'cancelado'].includes(l.situacao)) return l;
    }
    return { situacao: 'erro', resultado: 'O robô ainda não respondeu. O PC da RCM está ligado?' };
  }

  async function buscar(b) {
    b.disabled = true; b.textContent = 'Buscando...';
    try { const l = await pedir('entradas', {}); RCM.toast(l.resultado, l.situacao === 'feito' ? 'success' : 'error'); }
    catch (e) { RCM.toast(/duplicate|fila_uma_aberta/.test(e.message) ? 'O robô já está buscando.' : e.message, 'error'); }
    if (document.body.contains(b)) { b.disabled = false; b.textContent = 'Buscar notas novas'; }
    carregar(); contar();
  }

  async function importar(campo) {
    const arquivos = [...campo.files];
    campo.value = '';
    for (const a of arquivos) {
      if (a.size > 2e6) { RCM.toast(`${a.name}: grande demais para ser o XML de uma nota.`, 'error'); continue; }
      const xml = await a.text(), chave = (/Id="NFe(\d{44})"/.exec(xml) || [])[1];
      if (!chave) { RCM.toast(`${a.name}: não é o XML de uma NF-e.`, 'error'); continue; }
      RCM.toast(`Lendo ${a.name}...`, 'info');
      try { const l = await pedir(chave, { xml, nome: a.name }); RCM.toast(l.resultado, l.situacao === 'feito' ? 'success' : 'error'); }
      catch (e) { RCM.toast(e.message, 'error'); }
    }
    if (el('ne-sit')) { el('ne-sit').value = 'nova'; carregar(); contar(); }
  }

  // ── Dar entrada ────────────────────────────────────────────────────────────
  async function abrir(chave) {
    abrirModal('Nota de compra', '<p>Abrindo...</p>', '<button class="btn-secondary" onclick="fecharModal()">Fechar</button>');
    try {
      const x = await RCM.q(RCM.sb().from('notas_entrada').select('*').eq('chave', chave).single());
      const memoria = await RCM.q(RCM.sb().from('fornecedor_produto').select('codigo_fornecedor, produto, fator').eq('documento', x.emitente_doc));
      const m = Object.fromEntries(memoria.map(i => [i.codigo_fornecedor, i]));
      const codigos = [...new Set([...memoria.map(i => i.produto), ...x.itens.map(i => i.produto).filter(Boolean)])];
      const nomes = codigos.length ? Object.fromEntries((await RCM.q(RCM.sb().from('produto_fiscal').select('codigo, nome').in('codigo', codigos))).map(i => [i.codigo, i.nome])) : {};
      d = { x, tipo: x.tipo || RCM_NF.tipoEntrada(x.itens, x.emitente_uf, x.itens.some(i => m[i.codigo])), data: x.data_entrada || RCM.hoje(), custo: true,
        itens: x.itens.map(i => { const j = m[i.codigo] || {}, produto = i.produto || j.produto || ''; return { ...i, produto, nomeNosso: nomes[produto] || '', fator: Number(i.fator || j.fator) || 1, cfop_entrada: i.cfop_entrada || '', cfopMeu: !!i.cfop_entrada }; }) };
      desenhar();
    } catch (e) { el('modal-body').innerHTML = aviso(`Erro: ${esc(e.message)}`, 'ruim'); }
  }

  const cfop = i => i.cfopMeu ? i.cfop_entrada : RCM_NF.cfopEntrada(d.tipo, d.x.emitente_uf, i);
  const custoDe = i => ((i.valor || 0) - (i.desconto || 0) + (i.frete || 0) + (i.seguro || 0) + (i.outras || 0) + (i.ipi || 0) + (i.icms_st || 0)) / ((i.quantidade || 1) * (i.fator || 1));

  function desenhar(falta = []) {
    const { x } = d, nova = x.situacao === 'nova' && !x.cancelada, liga = COM_PRODUTO.includes(d.tipo), dis = nova ? '' : 'disabled';
    const rolagem = el('modal-body').scrollTop;
    const produto = (i, k) => !liga ? '' : `<td class="ne-nosso">${i.produto ? `<strong>${esc(i.produto)}</strong> ${i.nomeNosso ? esc(i.nomeNosso) : '<small>(o nome ainda não está aqui)</small>'}${nova ? ` <a href="#" onclick="RCM_ENTRADA.trocarProduto(${k});return false">trocar</a>` : ''}`
      : `<input id="ne-p${k}" placeholder="nome, código ou apelido" autocomplete="off" aria-label="Nosso produto" ${dis} oninput="RCM_ENTRADA.procurar(${k}, this.value)"><div id="ne-r${k}" class="ne-res"></div>`}</td>
      <td class="nf-num"><input class="ne-fator" value="${i.fator}" inputmode="numeric" aria-label="Quantas unidades nossas vêm em cada uma dele" ${dis} onchange="RCM_ENTRADA.fator(${k}, this)"><br><small>${(i.quantidade * i.fator).toLocaleString('pt-BR')} un a ${br(custoDe(i))}</small></td>`;
    abrirModal(`NF ${x.numero} · ${x.emitente_nome}`, `
      ${falta.length ? aviso(`<strong>Falta acertar:</strong><ul>${falta.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`, 'ruim') : ''}
      ${x.cancelada ? aviso('O fornecedor cancelou esta nota: não dê entrada.', 'ruim') : ''}
      ${x.situacao === 'syndata' ? aviso('A entrada desta nota é pelo Syndata (compras até 24/12/2026). Fica aqui só para consulta.') : x.situacao === 'ignorada' ? aviso(`Ficou sem entrada: ${esc(x.motivo || '')}`) : ''}
      <div class="modal-info-grid">${linha('Emissão', RCM.dataBr(x.emissao))}${linha('CNPJ', esc(RCM.doc(x.emitente_doc)))}${linha('Natureza', esc(x.natureza || '-'))}${linha('Total', `<span class="valor-destaque">${RCM.moeda(x.valor)}</span>`)}
        ${x.lancada_em ? linha('Entrada feita por', `${esc(x.lancada_por || '')} em ${RCM.dataHora(x.lancada_em)}`) : ''}</div>
      <div class="form-grid nf-grade"><div class="form-group"><label>Esta compra é</label><select ${dis} onchange="RCM_ENTRADA.campo('tipo', this.value)"><option value="">escolha</option>${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}" ${d.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="form-group"><label>Dia em que a mercadoria chegou</label><input type="date" value="${d.data}" min="${x.emissao}" max="${RCM.hoje()}" ${dis} onchange="RCM_ENTRADA.campo('data', this.value)"></div></div>
      <div class="table-wrapper"><table class="data-table nf-itens ne-itens"><thead><tr><th>Na nota do fornecedor</th><th class="nf-num">Qtd.</th><th class="nf-num">Valor</th>${liga ? '<th>Nosso produto</th><th class="nf-num">1 dele = quantos nossos</th>' : ''}<th>CFOP</th></tr></thead><tbody>
        ${d.itens.map((i, k) => `<tr><td>${esc(i.nome)}<br><small>${esc(i.codigo)} · NCM ${esc(i.ncm || '')}${[1, 2, 3, 6, 7, 8].includes(i.origem) ? ' · <strong>importado</strong>' : ''}</small></td><td class="nf-num">${Number(i.quantidade).toLocaleString('pt-BR')} ${esc(i.unidade || '')}</td><td class="nf-num">${br(i.valor)}</td>
          ${produto(i, k)}<td><input class="ne-cfop" value="${esc(cfop(i))}" inputmode="numeric" maxlength="4" aria-label="CFOP de entrada" ${dis} onchange="RCM_ENTRADA.cfop(${k}, this.value)"></td></tr>`).join('')}</tbody></table></div>
      ${liga && d.tipo === 'revenda' && nova ? `<label class="nf-check"><input type="checkbox" ${d.custo ? 'checked' : ''} onchange="RCM_ENTRADA.campo('custo', this.checked)"> Atualizar o preço de custo na ficha dos produtos</label>` : ''}
      ${x.parcelas.length ? `<h3 class="nf-h3">Parcelas da nota</h3><p class="nf-obs">${x.parcelas.map(p => `${RCM.dataBr(p.data)} ${RCM.moeda(p.valor)}`).join(' · ')}<br>Só para conferir com o boleto. O A pagar continua vindo do Syndata.</p>` : ''}`,
      `<button class="btn-secondary" onclick="fecharModal()">Fechar</button><button class="btn-secondary" onclick="RCM_NOTAS.xml('${x.chave}')">Baixar XML</button>
       ${nova ? '<button class="btn-secondary" onclick="RCM_ENTRADA.semEntrada()">Não vou dar entrada</button><button id="ne-ok" class="btn-primary" onclick="RCM_ENTRADA.lancar()">Dar entrada</button>' : ''}
       ${['lancada', 'ignorada'].includes(x.situacao) ? '<button class="btn-danger" onclick="RCM_ENTRADA.desfazer()">Desfazer</button>' : ''}`, true);
    el('modal-body').scrollTop = falta.length ? 0 : rolagem;
  }

  function campo(k, v) { d[k] = v; if (k === 'tipo') { d.itens.forEach(i => { i.cfopMeu = false; }); desenhar(); } }
  function mudarCfop(k, v) { d.itens[k].cfop_entrada = RCM.so(v); d.itens[k].cfopMeu = true; }
  function fator(k, c) {
    const v = Number(String(c.value).replace(',', '.'));
    if (!(v > 0)) { RCM.toast('Quantas unidades nossas vêm em cada uma dele? Ex.: caixa com 10 = 10.', 'error'); c.value = d.itens[k].fator; return; }
    d.itens[k].fator = v; desenhar();
  }
  function trocarProduto(k) { d.itens[k].produto = ''; d.itens[k].nomeNosso = ''; desenhar(); el(`ne-p${k}`).focus(); }

  // Procura no nosso catálogo e na lista do Syndata; o do catálogo vem na frente.
  const procurar = RCM.esperar(async (k, texto) => {
    const cx = el(`ne-r${k}`), v = ++buscaN;
    if (!cx) return;
    if (texto.trim().length < 2) { cx.innerHTML = ''; return; }
    try {
      const [a, b] = await Promise.all([RCM.q(RCM.sb().rpc('buscar_produtos', { texto, limite: 6 })), RCM.q(RCM.sb().rpc('buscar_syndata_produtos', { texto, limite: 8 }))]);
      if (v !== buscaN || !el(`ne-r${k}`)) return;
      const daqui = a.filter(p => p.categoria !== 'servico'), nossos = new Set(daqui.map(p => String(p.codigo_syndata || '')));
      const r = [...daqui.map(p => [String(p.codigo), p.nome]), ...b.filter(p => !nossos.has(String(p.codigo))).map(p => [String(p.codigo), p.nome])].slice(0, 9);
      cx.innerHTML = r.length ? '' : '<small>Não achei. Cadastre na aba Produtos e volte aqui.</small>';
      r.forEach(([cod, nome]) => {
        const bt = document.createElement('button');
        bt.type = 'button'; bt.textContent = `${cod} · ${nome}`;
        bt.onclick = () => { d.itens[k].produto = cod; d.itens[k].nomeNosso = nome; desenhar(); };
        cx.appendChild(bt);
      });
    } catch (e) { cx.textContent = e.message; }
  }, 250);

  async function lancar() {
    const falta = [], liga = COM_PRODUTO.includes(d.tipo);
    if (!d.tipo) falta.push('Diga o que é esta compra.');
    if (!d.data) falta.push('Ponha o dia em que a mercadoria chegou.');
    d.itens.forEach(i => {
      if (liga && !i.produto) falta.push(`Diga qual é o nosso produto: ${i.nome}.`);
      if (d.tipo && !/^[12]\d{3}$/.test(cfop(i))) falta.push(`CFOP de entrada inválido: ${i.nome}.`);
    });
    if (falta.length) return desenhar(falta);
    const b = el('ne-ok');
    b.disabled = true; b.textContent = 'Gravando...';
    try {
      const t = await RCM.q(RCM.sb().rpc('entrada_lancar', { p_chave: d.x.chave, p_tipo: d.tipo, p_data: d.data, p_custo: d.custo,
        p_itens: d.itens.map(i => ({ n: i.n, produto: liga ? i.produto : '', fator: i.fator, cfop: cfop(i) })) }));
      fecharModal(); RCM.toast(t, 'success'); carregar(); contar();
    } catch (e) { b.disabled = false; b.textContent = 'Dar entrada'; RCM.toast(e.message, 'error'); }
  }

  function semEntrada() {
    abrirModal(`NF ${d.x.numero} sem entrada`, '<div class="form-group"><label for="ne-motivo">Por quê?</label><input id="ne-motivo" maxlength="200" placeholder="Ex.: já lancei no Syndata"></div>',
      '<button class="btn-secondary" onclick="RCM_ENTRADA.voltar()">Voltar</button><button class="btn-primary" onclick="RCM_ENTRADA.confirmarSem()">Tirar da lista</button>', true);
    el('ne-motivo').focus();
  }
  async function confirmarSem() {
    try { await RCM.q(RCM.sb().rpc('entrada_ignorar', { p_chave: d.x.chave, p_motivo: el('ne-motivo').value })); fecharModal(); RCM.toast('Nota tirada da lista.', 'success'); carregar(); contar(); }
    catch (e) { RCM.toast(e.message, 'error'); }
  }
  async function desfazer() {
    if (d.x.situacao === 'lancada' && !confirm('Desfazer a entrada? O estoque que ela somou volta atrás. O preço de custo não volta sozinho.')) return;
    try { await RCM.q(RCM.sb().rpc('entrada_desfazer', { p_chave: d.x.chave })); RCM.toast('Desfeito: a nota voltou para "falta dar entrada".', 'success'); carregar(); contar(); abrir(d.x.chave); }
    catch (e) { RCM.toast(e.message, 'error'); }
  }

  window.RCM_ENTRADA = { contar, montar, buscar, importar, abrir, campo, cfop: mudarCfop, fator, trocarProduto, procurar, lancar, semEntrada, voltar: () => desenhar(), confirmarSem, desfazer };
})();
