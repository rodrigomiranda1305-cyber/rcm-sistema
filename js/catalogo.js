// catalogo.js — aba Produtos (Estoque e compras). Era a aba Catálogo (Bloco 2, 16/12/2026); em 17/12 virou o cadastro
// único de produto: ficha completa (foto, descrição, dados da primeira tela do Syndata sem imposto, preços, estoque).
// Cresce conforme o uso: começa vazio e cada item entra quando é usado. Três divisões: Máquinas, Peças, Serviços.
// "Copiar do Syndata": procura na consulta syndata_produtos (nome, NCM e preços) e preenche o item;
// o item copiado mantém o código do Syndata. Item novo ganha código de 100001 em diante (o banco dá).
// ESTOQUE (regras no banco, ajustes_1712_cd.sql): campo Estoque em branco = produto ainda não contado, e aí a entrega
// de pedido não mexe nele. Contado: item entregue baixa sozinho; desfez a entrega, volta. É o total do produto, sem cor.
// FOTO: reduzida aqui (1200 px, JPEG) antes de subir para o balde "produtos"; só é baixada ao abrir o produto.
(function () {
  const DIV = { maquina: 'Máquinas', peca: 'Peças', servico: 'Serviços' };
  const UMA = { maquina: 'Máquina', peca: 'Peça', servico: 'Serviço' };
  const NUMS = ['preco_varejo', 'preco_atacado', 'preco_distrib', 'custo', 'peso_bruto', 'peso_liquido', 'estoque', 'estoque_minimo'];
  let divisao = 'maquina';
  let ultima = '';

  function pagina() {
    const el = document.getElementById('page-catalogo');
    if (!el.dataset.montada) {
      el.dataset.montada = '1';
      el.innerHTML = `
        <div class="page-header">
          <h1>Produtos</h1>
          <button class="btn-primary" onclick="RCM_CATALOGO.editar()">&#43; Novo item</button>
        </div>
        <div id="ctl-divs" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"></div>
        <input id="ctl-busca" class="search-input" style="width:100%;max-width:640px;font-size:16px;padding:12px 14px"
               placeholder="Buscar por nome, código, referência, fornecedor ou apelido (ex.: elevador 4t)" autocomplete="off">
        <div id="ctl-info" class="form-note" style="margin:8px 0 12px"></div>
        <div class="table-wrapper"><table class="data-table">
          <thead><tr><th>Código</th><th>Item</th><th>Preço</th><th>Estoque</th><th>NCM / NFS-e</th><th>Syndata</th></tr></thead>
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
    const ops = [...Object.entries(DIV), ['', 'Tudo'], ['estoque', 'Com estoque contado']];
    document.getElementById('ctl-divs').innerHTML = ops.map(([k, n]) =>
      `<button class="${divisao === k ? 'btn-primary' : 'btn-secondary'}" onclick="RCM_CATALOGO.dividir('${k}')">${n}</button>`).join('');
  }

  function dividir(k) { divisao = k; botoes(); listar(); }

  const limpo = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

  async function contados(texto) {  // os que já têm estoque contado (o texto filtra aqui mesmo)
    const l = await RCM.todos(() => RCM.sb().from('produtos').select('*').not('estoque', 'is', null).order('nome').order('codigo'));
    const palavras = limpo(texto).split(/\s+/).filter(Boolean);
    return l.filter(p => { const t = limpo([p.codigo, p.nome, p.referencia, p.marca, p.apelidos].join(' ')); return palavras.every(w => t.includes(w)); });
  }

  async function listar() {
    const texto = document.getElementById('ctl-busca').value.trim();
    const chave = divisao + '|' + texto;
    ultima = chave;
    const t0 = performance.now();
    const soEstoque = divisao === 'estoque';
    try {
      const busca = cat => RCM.q(RCM.sb().rpc('buscar_produtos', { texto, limite: 60, cat: cat || null }));
      let lista = soEstoque ? await contados(texto) : await busca(divisao), fora = '';
      if (!lista.length && texto && divisao && !soEstoque) {  // nada nesta divisão: mostra o que houver nas outras
        lista = await busca('');
        if (lista.length) fora = ` (em ${DIV[divisao]}, nada)`;
      }
      if (ultima !== chave) return;
      const cores = lista.length ? await RCM.q(RCM.sb().from('produto_cores').select('produto, cor, padrao')
        .in('produto', lista.map(p => p.codigo)).eq('ativo', true).order('padrao', { ascending: false })) : [];
      const porProd = {};
      for (const c of cores) (porProd[c.produto] = porProd[c.produto] || []).push(c.cor + (c.padrao ? '*' : ''));
      const ms = Math.round(performance.now() - t0);
      const onde = soEstoque ? 'estoque contado' : divisao && !fora ? DIV[divisao] : 'todo o cadastro' + fora;
      const custo = soEstoque ? ' Valor a preço de custo: ' + RCM.moeda(lista.reduce((s, p) => s + Math.max(Number(p.estoque) || 0, 0) * (Number(p.custo) || 0), 0)) + '.' : '';
      document.getElementById('ctl-info').textContent = texto
        ? `${lista.length} achado(s) em ${onde}, ${ms} ms.${custo}`
        : `${lista.length} item(ns) em ${onde}.${custo || ' O cadastro cresce conforme o uso: use "+ Novo item" (dá para copiar do Syndata).'}`;
      const vazio = soEstoque ? 'Nenhum produto contado ainda. Abra o produto e preencha o campo Estoque.'
        : texto ? 'Não está no cadastro.' : 'Nada aqui ainda. Use "+ Novo item".';
      document.getElementById('ctl-lista').innerHTML = lista.length ? lista.map(p => linha(p, porProd[p.codigo])).join('')
        : `<tr><td colspan="6" class="empty-state">${vazio}</td></tr>`;
      const falta = texto.length > 1 && !soEstoque ? await noSyndata(texto, 8) : [];
      if (ultima === chave) document.getElementById('ctl-falta').innerHTML = htmlSyndata(falta);
    } catch (e) {
      document.getElementById('ctl-info').textContent = 'Erro: ' + e.message;
    }
  }

  const qtd = v => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const qtdCampo = v => v == null ? '' : String(Number(v)).replace('.', ',');

  function celEstoque(p) {
    if (p.categoria === 'servico') return '';
    if (p.estoque == null) return '<span style="color:var(--text-light)" title="Ainda não contado">–</span>';
    const baixo = p.estoque_minimo != null && Number(p.estoque) <= Number(p.estoque_minimo);
    return `<strong${Number(p.estoque) < 0 ? ' style="color:#c0392b"' : ''}>${qtd(p.estoque)}</strong>`
      + (Number(p.estoque) < 0 ? ' <span class="badge badge-aberto">negativo</span>' : baixo ? ' <span class="badge badge-pendente">baixo</span>' : '');
  }

  function linha(p, cores) {
    const sub = [p.referencia && p.referencia !== String(p.codigo) ? 'ref ' + p.referencia : '', p.marca, cores ? 'cores: ' + cores.join(', ') : '']
      .filter(Boolean).map(RCM.esc).join(' · ');
    const tres = p.categoria === 'servico' ? '' :
      `<br><small style="color:var(--text-light)">atac ${RCM.moeda(p.preco_atacado)} · dist ${RCM.moeda(p.preco_distrib)}</small>`;
    const fiscal = p.categoria === 'servico' ? `NFS-e ${RCM.esc(p.nfse_ctribnac || '')}` : (p.ncm ? 'NCM ' + RCM.esc(p.ncm) : '<span class="badge badge-pendente">sem NCM</span>');
    return `
      <tr style="cursor:pointer${p.ativo ? '' : ';opacity:.55'}" onclick="RCM_CATALOGO.editar(${p.codigo})">
        <td><strong>${p.codigo}</strong><br><small style="color:var(--text-light)">${UMA[p.categoria]}</small></td>
        <td>${RCM.esc(p.nome)}${p.ativo ? '' : ' <span class="badge">inativo</span>'}${sub ? `<br><small style="color:var(--text-light)">${sub}</small>` : ''}
            </td>
        <td><strong>${p.preco_padrao != null ? RCM.moeda(p.preco_padrao) : '-'}</strong>${tres}</td>
        <td>${celEstoque(p)}</td>
        <td>${fiscal}</td>
        <td>${p.codigo_syndata ? `<span class="badge badge-entregue">Syndata ${p.codigo_syndata}</span>` : '<span class="badge" title="Vai para o Syndata pelo robô quando um pedido com ele for levado para lá">só aqui</span>'}</td>
      </tr>`;
  }

  // ── Ficha do item (novo ou editar) ─────────────────────────────────────────
  function formulario(p) {
    const srv = p.categoria === 'servico';
    const c = RCM.campo;
    const larga = (rotulo, html) => `<div class="form-group" style="grid-column:1/-1"><label>${rotulo}</label>${html}</div>`;
    const nome = larga('Nome *', `<input name="nome" value="${RCM.esc(p.nome || '')}" style="text-transform:uppercase">`);
    const descricao = larga(`Descrição (detalhes do ${srv ? 'serviço' : 'produto'})`, `<textarea name="descricao" rows="${srv ? 2 : 4}">${RCM.esc(p.descricao || '')}</textarea>`);
    const fim = `
      <div class="form-grid" style="margin-top:14px">
        ${larga('Apelidos (como a RCM chama; ajudam a busca)', `<input name="apelidos" value="${RCM.esc(p.apelidos || '')}" placeholder="ex.: elevador 4t, elevador grande">`)}
        ${larga('Observações', `<textarea name="observacoes" rows="2">${RCM.esc(p.observacoes || '')}</textarea>`)}
      </div>
      <label style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" name="ativo" ${p.ativo === false ? '' : 'checked'}> Item ativo</label>`;
    if (srv) return `
      <div class="form-grid">
        ${nome}${descricao}
        ${c('Referência', 'referencia', p.referencia)}
        ${c('Unidade', 'unidade', p.unidade || 'UN', 'maxlength="6" style="text-transform:uppercase"')}
        ${c('Código NFS-e (nacional)', 'nfse_ctribnac', p.nfse_ctribnac || '140201', 'maxlength="8"')}
        ${c('Valor do serviço (R$)', 'preco_varejo', num(p.preco_varejo), 'inputmode="decimal"')}
      </div>${fim}`;
    return `
      <div class="ctl-topo">
        <div class="ctl-foto">
          <div class="ctl-foto-img" id="ctl-foto-img">Sem foto</div>
          <input type="file" id="ctl-foto-arq" accept="image/*" style="display:none" onchange="RCM_CATALOGO.foto(this)">
          <div style="display:flex;gap:6px;justify-content:center;margin-top:6px">
            <button type="button" class="btn-secondary" onclick="document.getElementById('ctl-foto-arq').click()">Escolher foto</button>
            <button type="button" class="btn-danger-sm" id="ctl-foto-tirar" style="display:none" onclick="RCM_CATALOGO.foto(null)">Tirar</button>
          </div>
        </div>
        <div class="form-grid" style="flex:1">${nome}${descricao}</div>
      </div>
      <h3 class="ctl-secao">Dados</h3>
      <div class="form-grid">
        ${c('Referência', 'referencia', p.referencia)}
        ${c('Código de fábrica', 'codigo_fabrica', p.codigo_fabrica)}
        ${c('Código de barras', 'ean', p.ean, 'inputmode="numeric"')}
        ${c('Unidade', 'unidade', p.unidade || 'UN', 'maxlength="6" style="text-transform:uppercase"')}
        ${c('Fornecedor / marca', 'marca', p.marca, 'list="ctl-forn" autocomplete="off" style="text-transform:uppercase"')}
        ${c('Grupo', 'grupo', p.grupo)}
        ${c('Subgrupo', 'subgrupo', p.subgrupo)}
        ${c('NCM (8 números)', 'ncm', p.ncm, 'maxlength="10" inputmode="numeric"')}
        ${c('Peso bruto (kg)', 'peso_bruto', qtdCampo(p.peso_bruto), 'inputmode="decimal"')}
        ${c('Peso líquido (kg)', 'peso_liquido', qtdCampo(p.peso_liquido), 'inputmode="decimal"')}
      </div>
      <datalist id="ctl-forn"></datalist>
      <h3 class="ctl-secao">Preços</h3>
      <div class="form-grid">
        ${RCM_ACESSO.ve('produtos') && !RCM_ACESSO.semCusto('produtos') ? c('Custo (R$)', 'custo', num(p.custo), 'inputmode="decimal"') : ''}
        ${c('Preço atacado (R$)', 'preco_atacado', num(p.preco_atacado), 'inputmode="decimal"')}
        ${c('Preço distribuidora (R$)', 'preco_distrib', num(p.preco_distrib), 'inputmode="decimal"')}
      </div>
      <h3 class="ctl-secao">Estoque</h3>
      <div class="form-grid">
        ${c('Estoque (quantidade contada)', 'estoque', qtdCampo(p.estoque), 'inputmode="decimal" placeholder="em branco = ainda não contado"')}
        ${c('Estoque mínimo (avisa ao chegar nele)', 'estoque_minimo', qtdCampo(p.estoque_minimo), 'inputmode="decimal"')}
        ${c('Onde fica (prateleira, galpão)', 'localizacao', p.localizacao)}
      </div>
      <p class="form-note" style="margin:6px 0 0">${p.estoque == null
        ? 'Ainda não contado: a entrega de pedido não mexe neste produto. Contou? Ponha a quantidade no campo Estoque.'
        : `Contado em ${RCM.dataHora(p.estoque_em)}. Item entregue em pedido baixa sozinho; desfez a entrega, volta. Mudar o número aqui vale como contagem nova.`}
        ${p.codigo ? `<a href="#" onclick="RCM_CATALOGO.movimentos(${p.codigo});return false">Ver movimentos</a>` : ''}</p>
      <div id="ctl-mov"></div>${fim}`;
  }

  function num(v) { return v == null ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  function blocoCores(cores) {
    return `
      <h3 class="ctl-secao">Cores</h3>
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

  let aberto = {};   // como o item estava quando a janela abriu
  async function editar(codigo, cat) {
    aoSalvar = null;
    try {
      let p = { categoria: cat || (DIV[divisao] ? divisao : 'maquina'), ativo: true };
      let cores = [];
      if (codigo) {
        p = await RCM.q(RCM.sb().from('produtos').select('*').eq('codigo', codigo).single());
        cores = await RCM.q(RCM.sb().from('produto_cores').select('*').eq('produto', codigo).eq('ativo', true).order('padrao', { ascending: false }));
      }
      aberto = p;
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
          <span class="badge">Código ${p.codigo}</span>${p.categoria === 'servico' ? `<span class="badge">${UMA.servico}</span>` : ''}
          ${p.codigo_syndata ? `<span class="badge badge-entregue">Syndata ${p.codigo_syndata}</span>` : '<span class="badge">só aqui</span>'}
          <span class="form-note">mudou em ${RCM.dataHora(p.atualizado_em)}</span>
        </div>
        ${p.categoria === 'servico' ? '' : `
        <div style="display:flex;gap:16px;align-items:center;margin-bottom:12px">
          <strong>Tipo:</strong>
          ${['maquina', 'peca'].map(k => `<label><input type="radio" name="ctl-cat" ${p.categoria === k ? 'checked' : ''} onclick="RCM_CATALOGO.mudarTipo('${k}')"> ${UMA[k]}</label>`).join('')}
        </div>`}`}
        <form id="ctl-form" data-codigo="${codigo || ''}" data-cat="${p.categoria}" data-foto="${RCM.esc(p.foto || '')}" data-estoque="${qtdCampo(p.estoque)}">
          <input type="hidden" name="codigo_syndata" value="${p.codigo_syndata || ''}">
          ${formulario(p)}
        </form>
        ${p.categoria === 'servico' ? '' : blocoCores(cores)}`;
      abrirModal(novo ? `Novo item · ${UMA[p.categoria]}` : p.nome, corpo, `
        <button class="btn-secondary" onclick="fecharModal()">Fechar</button>
        <button class="btn-primary" onclick="RCM_CATALOGO.salvar()">${novo ? 'Cadastrar' : 'Salvar'}</button>`);
      fotoNova = undefined;
      if (p.foto) abrirFoto(p.foto);
      listaFornecedores();
      if (novo) {
        const b = document.getElementById('ctl-syn-busca');
        b.addEventListener('input', RCM.esperar(() => procurarSyndata(b.value), 250));
        setTimeout(() => b.focus(), 50);
      }
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // ── Fornecedores (lista de sugestão do campo Fornecedor / marca) ───────────
  let fornNomes = null;
  function esquecerFornecedores() { fornNomes = null; }
  async function listaFornecedores() {
    try {
      if (!fornNomes) fornNomes = (await RCM.todos(() => RCM.sb().from('fornecedores_cadastro').select('nome').eq('ativo', true).in('tipo', ['produto', 'marca']).order('nome').order('codigo'))).map(f => f.nome);
      const dl = document.getElementById('ctl-forn');
      if (dl) dl.innerHTML = fornNomes.map(n => `<option value="${RCM.esc(n)}">`).join('');
    } catch (e) { /* sem a lista o campo continua de digitar */ }
  }
  async function garantirFornecedor(nome) {  // nome novo digitado no produto entra na aba Fornecedores
    if (!nome || (fornNomes && fornNomes.includes(nome))) return;
    const r = await RCM.sb().from('fornecedores_cadastro').insert({ nome, origem: 'produto' });
    if (!r.error) fornNomes = null;  // já existir (inativo ou escrito igual) não é erro
  }

  // ── Foto ───────────────────────────────────────────────────────────────────
  let fotoNova;  // undefined = não mexeu · null = tirar · Blob = foto nova (já reduzida)
  const balde = () => RCM.sb().storage.from('produtos');

  function mostrarFoto(url) {
    const caixa = document.getElementById('ctl-foto-img');
    if (!caixa) return;
    caixa.innerHTML = `<img src="${url}" alt="foto do produto" title="Clique para ver grande" onclick="window.open(this.src, '_blank')">`;
    document.getElementById('ctl-foto-tirar').style.display = '';
  }

  async function abrirFoto(caminho) {
    const caixa = document.getElementById('ctl-foto-img');
    if (caixa) caixa.textContent = 'Abrindo a foto...';
    try {
      const { data, error } = await balde().createSignedUrl(caminho, 3600);
      if (error) throw error;
      mostrarFoto(data.signedUrl);
    } catch (e) { const c = document.getElementById('ctl-foto-img'); if (c) c.textContent = 'A foto não abriu'; }
  }

  // Foto de celular de 5 MB vira ~150 KB: no máximo 1200 px no lado maior, JPEG.
  async function reduzir(arq, lado = 1200) {
    const url = URL.createObjectURL(arq);
    try {
      const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('o arquivo não é uma imagem que o navegador abre')); i.src = url; });
      const f = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.naturalWidth * f)); cv.height = Math.max(1, Math.round(img.naturalHeight * f));
      const cx = cv.getContext('2d');
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);  // fundo transparente vira branco, não preto
      cx.drawImage(img, 0, 0, cv.width, cv.height);
      let q = 0.82, b;
      do { b = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', q)); q -= 0.12; } while (b && b.size > 400 * 1024 && q > 0.3);
      if (!b) throw new Error('o navegador não converteu a imagem');
      return b;
    } finally { URL.revokeObjectURL(url); }
  }

  async function foto(input) {
    if (!input) {
      fotoNova = null;
      document.getElementById('ctl-foto-img').textContent = 'Sem foto';
      document.getElementById('ctl-foto-tirar').style.display = 'none';
      return;
    }
    const arq = input.files && input.files[0];
    input.value = '';
    if (!arq) return;
    try {
      fotoNova = await reduzir(arq);
      mostrarFoto(URL.createObjectURL(fotoNova));
    } catch (e) { RCM.toast('Não consegui usar essa foto: ' + e.message, 'error'); }
  }

  async function salvarFoto(cod, atual) {
    if (fotoNova === undefined) return;
    const nova = fotoNova;
    let caminho = null;
    if (nova) {
      caminho = `${cod}-${Date.now()}.jpg`;  // nome novo a cada troca: o navegador nunca mostra a antiga
      const { error } = await balde().upload(caminho, nova, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (error) throw new Error('O item foi salvo, mas a foto não subiu: ' + error.message);
    }
    await RCM.q(RCM.sb().from('produtos').update({ foto: caminho }).eq('codigo', cod));
    fotoNova = undefined;
    if (atual) await balde().remove([atual]);
  }

  async function movimentos(codigo) {
    const box = document.getElementById('ctl-mov');
    try {
      const l = await RCM.q(RCM.sb().from('estoque_movimentos').select('quando, tipo, quantidade, saldo, obs').eq('produto', codigo).order('id', { ascending: false }).limit(30));
      box.innerHTML = l.length ? `<table class="data-table" style="margin-top:6px"><thead><tr><th>Quando</th><th>O quê</th><th>Qtd</th><th>Ficou</th></tr></thead><tbody>${l.map(m => `
        <tr><td>${RCM.dataHora(m.quando)}</td><td>${RCM.esc(m.obs || m.tipo)}</td><td>${m.quantidade > 0 ? '+' : ''}${qtd(m.quantidade)}</td><td>${m.saldo == null ? '-' : qtd(m.saldo)}</td></tr>`).join('')}</tbody></table>`
        : '<p class="form-note">Nenhum movimento ainda.</p>';
    } catch (e) { box.innerHTML = `<p class="form-note">Erro: ${RCM.esc(e.message)}</p>`; }
  }

  // ── Puxar do Syndata (cadastro, orçamento e OS) ────────────────────────────
  // Um clique no item abre a ficha já preenchida; a pessoa confere, muda o que quiser e cadastra.
  let aoSalvar = null;  // o que fazer com o item novo: pôr no orçamento ou na OS de onde ele foi puxado
  const MAQUINA = /^(ELEVADOR|DESMONTADORA|BALANCEADORA|ALINHADOR|COMPRESSOR|PRENSA|GUINCHO|GIRAFA|MACACO|LAVADORA|RAMPA|GERADOR|PROPULSORA|CALIBRADOR|M[AÁ]QUINA|COMP\.? AR |EQUIP\S* (.* )?TROCA )/i;
  const tipoDe = s => s.natureza === 'S' ? 'servico' : MAQUINA.test(s.nome || '') ? 'maquina' : 'peca';

  async function noSyndata(texto, limite = 5) {  // o que está lá e ainda não está no cadastro
    const l = (await RCM.q(RCM.sb().rpc('buscar_syndata_produtos', { texto, limite: limite + 12 }))).filter(s => !s.bloqueado);
    if (!l.length) return [];
    const ja = await RCM.q(RCM.sb().from('produtos').select('codigo_syndata').in('codigo_syndata', l.map(s => s.codigo)));
    const tem = new Set(ja.map(j => j.codigo_syndata));
    return l.filter(s => !tem.has(s.codigo)).slice(0, limite);
  }

  function htmlSyndata(l, depois = 'null') {
    if (!l.length) return '';
    const preco = s => { const v = (s.natureza === 'S' ? [s.preco_varejo] : [s.preco_atacado, s.preco_distrib]).map(Number).filter(x => x > 0); return v.length ? RCM.moeda(v[0]) : 'sem preço'; };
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

  async function trocarTipo(k) {  // máquina, peça ou serviço, sem perder o que já está na ficha (nem a foto escolhida)
    const antes = [...document.querySelectorAll('#ctl-form [name]')].filter(c => c.type !== 'checkbox' && c.value).map(c => [c.name, c.value]);
    const { codigo_syndata: cod, nome } = Object.fromEntries(antes);
    const depois = aoSalvar, fotoEscolhida = fotoNova;
    await (cod ? puxar(Number(cod), depois, k) : criar(nome, depois, k));
    for (const [n, v] of antes) { const c = document.querySelector(`#ctl-form [name=${n}]`); if (c) c.value = v; }
    if (fotoEscolhida && document.getElementById('ctl-foto-img')) { fotoNova = fotoEscolhida; mostrarFoto(URL.createObjectURL(fotoEscolhida)); }
  }

  // Item já cadastrado: máquina vira peça e vice-versa ao salvar (29/12/2026). Serviço fica de fora: não tem NCM nem estoque.
  function mudarTipo(k) { document.getElementById('ctl-form').dataset.cat = k; }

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
              s.natureza === 'S' ? (s.preco_varejo != null ? 'valor ' + RCM.moeda(s.preco_varejo) : 'sem preço')
                : s.preco_atacado != null || s.preco_distrib != null ? 'atac ' + RCM.moeda(s.preco_atacado) + ' · dist ' + RCM.moeda(s.preco_distrib) : 'sem preço'].filter(Boolean).map(RCM.esc).join(' · ')}</small></span>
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
    else por('preco_varejo', num(s.preco_varejo));   // no serviço, preco_varejo é o valor; produto não usa varejo (Rodrigo, 17/12)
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
      for (const k of NUMS) if (k in reg && reg[k] != null) {
        const n = RCM.num(reg[k]);
        if (n == null) throw new Error(`"${reg[k]}" não é um número (campo ${k.replace(/_/g, ' ')}).`);
        reg[k] = n;
      }
      if ('estoque' in reg) {
        if ((d.estoque ?? '') === (form.dataset.estoque || '')) delete reg.estoque;  // não mexeu no campo: não é contagem nova
        else if (reg.estoque != null && reg.estoque < 0) throw new Error('A quantidade contada não pode ser negativa.');
        else if (reg.estoque != null && !Number.isInteger(reg.estoque)) throw new Error('A quantidade contada tem que ser um número inteiro.');
      }
      reg.codigo_syndata = reg.codigo_syndata ? Number(reg.codigo_syndata) : null;
      if (reg.unidade) reg.unidade = reg.unidade.toUpperCase();
      if (reg.marca) reg.marca = reg.marca.toUpperCase();
      if (reg.ncm && RCM.so(reg.ncm).length !== 8) throw new Error('O NCM tem 8 números.');
      let cod = codigo;
      if (codigo) {
        await RCM.mudar('produtos', 'codigo', codigo, reg, aberto);
      } else {
        if (reg.codigo_syndata) { reg.codigo = reg.codigo_syndata; reg.origem = 'syndata'; }
        const r = await RCM.q(RCM.sb().from('produtos').insert(reg).select('codigo').single());
        cod = r.codigo;
        form.dataset.codigo = cod;  // se a foto falhar e a pessoa salvar de novo, não cadastra duas vezes
      }
      await salvarCores(cod);
      await garantirFornecedor(reg.marca);
      await salvarFoto(cod, form.dataset.foto);
      const depois = aoSalvar;
      aoSalvar = null;
      fecharModal();
      RCM.toast(codigo ? 'Item salvo' : `Item ${cod} cadastrado`, 'success');
      if ('estoque' in reg) cartao(true);
      if (depois) return depois(cod);
      if (!document.getElementById('ctl-busca')) return;
      if (!codigo) {  // mostra o item que acabou de entrar
        document.getElementById('ctl-busca').value = String(cod);
        if (divisao && divisao !== reg.categoria) { dividir(reg.categoria); return; }
      } else if (DIV[divisao] && divisao !== reg.categoria) { dividir(reg.categoria); return; }  // mudou de tipo: vai junto para a lista nova
      listar();
    } catch (e) {
      RCM.toast(/duplicate key|23505/.test(e.message) ? 'Esse código do Syndata já está no cadastro.' : e.message, 'error');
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

  // ── Estoque: cartão da Visão geral e aviso depois de uma entrega ───────────
  // O cartão só aparece quando já existe produto contado (Rodrigo, 17/12). Valor = quantidade x custo.
  let cartaoEm = 0;
  async function cartao(forcar) {
    const card = document.getElementById('dash-estoque-card');
    if (!card || (!forcar && Date.now() - cartaoEm < 20000)) return;
    cartaoEm = Date.now();
    try {
      const r = (await RCM.q(RCM.sb().rpc('estoque_resumo')))[0];
      card.parentElement.classList.toggle('dupla', !!(r && r.contados));
      if (!r || !r.contados) { card.style.display = 'none'; return; }
      document.getElementById('dash-estoque-custo').textContent = RCM.moeda(r.valor_custo);
      document.getElementById('dash-estoque-sub').textContent = [`${r.contados} produto(s) contado(s)`, r.sem_custo ? `${r.sem_custo} sem custo` : '',
        r.negativos ? `${r.negativos} negativo(s)` : '', r.abaixo_minimo ? `${r.abaixo_minimo} no mínimo` : ''].filter(Boolean).join(' · ');
      card.style.display = '';
    } catch (e) { card.style.display = 'none'; }
  }

  // Depois de marcar ou desfazer entrega: diz como ficou o estoque dos produtos contados daquele pedido (o banco já baixou).
  async function aposEntrega(pedido) {
    try {
      const cods = [...new Set((pedido.itens || []).map(i => Number(i.codigo)).filter(n => Number.isInteger(n) && n > 0))];
      if (!cods.length) return;
      const l = await RCM.q(RCM.sb().from('produtos').select('codigo, nome, estoque').in('codigo', cods).not('estoque', 'is', null));
      if (!l.length) return;
      const neg = l.filter(p => Number(p.estoque) < 0);
      RCM.toast('Estoque: ' + l.slice(0, 3).map(p => `${p.nome.slice(0, 28)} ficou com ${qtd(p.estoque)}`).join('; ') + (l.length > 3 ? '...' : '')
        + (neg.length ? '. ATENÇÃO: ficou negativo, confira a contagem.' : ''), neg.length ? 'warning' : 'info');
      cartao(true);
    } catch (e) { /* o aviso é só cortesia: a baixa já foi feita no banco */ }
  }

  window.RCM_PAGINAS['catalogo'] = pagina;
  window.RCM_CATALOGO = { dividir, listar, editar, salvar, maisCor, usarSyndata, puxar, criar, trocarTipo, mudarTipo, noSyndata, htmlSyndata, foto, movimentos, esquecerFornecedores };
  window.RCM_ESTOQUE = { cartao, aposEntrega };
})();
