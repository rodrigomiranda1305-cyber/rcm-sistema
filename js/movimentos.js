// movimentos.js — aba Histórico de Produtos (Estoque e compras, 29/12/2026): tudo o que mexeu no estoque de cada produto, com a data,
// de quanto para quanto e quem fez. Só lê: quem grava é o banco, na tabela estoque_movimentos (ajuste na ficha, entrega de pedido, entrega
// desfeita, entrada de nota de compra). Produto ainda não contado não tem movimento: o histórico dele começa na primeira contagem.
window.RCM_MOV = (() => {
  const el = id => document.getElementById(id), esc = t => RCM.esc(t);
  const qtd = v => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const quando = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  const POR_VEZ = 100;
  const TIPOS = { contagem: 'Ajustes de estoque', entrega: 'Vendas entregues', volta: 'Vendas desfeitas', compra: 'Entradas de mercadoria' };
  let produto = null;    // a aba mostrando um produto só
  let pessoas = null;    // id do usuário -> nome

  async function nomes() {
    if (!pessoas) {
      try { pessoas = Object.fromEntries((await RCM.q(RCM.sb().from('perfis').select('id, nome'))).map(p => [p.id, p.nome])); }
      catch (e) { console.error('nomes de quem mexeu no estoque', e); return {}; }
    }
    return pessoas;
  }

  function oQue(m) {
    const q = Number(m.quantidade);
    if (m.tipo === 'entrega') return 'Venda entregue';
    if (m.tipo === 'volta') return 'Venda desfeita';
    if (m.tipo === 'compra') return q < 0 ? 'Entrada desfeita' : 'Entrada de mercadoria';
    return m.saldo == null ? 'Deixou de ser contado' : m.obs === 'primeira contagem' ? 'Primeira contagem' : 'Ajuste de estoque';
  }

  function deParaQuanto(m) {   // o banco guarda quanto mudou e quanto ficou; o "antes" é a conta entre os dois
    const antes = m.obs === 'primeira contagem' ? 'não contado' : qtd(m.saldo == null ? -Number(m.quantidade) : Number(m.saldo) - Number(m.quantidade));
    return `${antes} &rarr; <strong${Number(m.saldo) < 0 ? ' style="color:#c0392b"' : ''}>${m.saldo == null ? 'não contado' : qtd(m.saldo)}</strong>`;
  }

  function detalhe(m) {
    if (m.tipo === 'contagem' || !m.obs) return '';
    const abre = (m.tipo === 'entrega' || m.tipo === 'volta') && Storage.getPedido(m.pedido);
    return '<br>' + (abre ? `<button type="button" class="hi-abre mv-obs" onclick="fecharModal();RCM_HIST.abrir('pedidos', '${esc(m.pedido)}')">${esc(m.obs)}</button>` : `<small class="mv-obs">${esc(m.obs)}</small>`);
  }

  // prods = os produtos das linhas; null = tabela de um produto só, sem a coluna do nome
  const linhas = (ls, quem, prods) => ls.map(m => {
    const q = Number(m.quantidade), p = prods && prods[m.produto];
    return `<tr>
      <td class="mv-quando">${quando(m.quando)}</td>
      ${prods ? `<td><button type="button" class="hi-abre" onclick="RCM_MOV.ver(${m.produto})">${esc(p ? p.nome : 'produto ' + m.produto)}</button><br><small class="mv-obs">código ${m.produto}</small></td>` : ''}
      <td>${oQue(m)}${detalhe(m)}</td>
      <td class="mv-n ${q < 0 ? 'mv-saiu' : q > 0 ? 'mv-entrou' : ''}">${q > 0 ? '+' : ''}${qtd(q)}</td>
      <td class="mv-n">${deParaQuanto(m)}</td>
      <td>${m.quem ? esc(quem[m.quem] || 'usuário') : 'Robô'}</td></tr>`;
  }).join('');
  const cabeca = comNome => `<thead><tr><th>Quando</th>${comNome ? '<th>Produto</th>' : ''}<th>O que aconteceu</th><th class="mv-n">Quantidade</th><th class="mv-n">Estoque</th><th>Quem</th></tr></thead>`;
  const CAMPOS = 'id, produto, quando, tipo, quantidade, saldo, pedido, obs, quem';

  // ── A aba ──────────────────────────────────────────────────────────────────
  function pagina() {
    const pg = el('page-movimentos');
    if (!pg.dataset.montada) {
      pg.dataset.montada = '1';
      pg.innerHTML = `
        <div class="page-header"><h1>Histórico de Produtos</h1></div>
        <p class="hi-nota">Tudo o que mexeu no estoque: ajuste, venda entregue e entrada de mercadoria. O histórico de cada produto começa na primeira contagem.</p>
        <div class="hi-filtros">
          <input type="text" id="mv-busca" class="search-input" placeholder="Buscar produto: nome, código ou apelido" autocomplete="off" aria-label="Buscar produto">
          <select id="mv-tipo" aria-label="O que aconteceu"><option value="">Tudo</option>${Object.entries(TIPOS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
          <select id="mv-quem" aria-label="Quem"><option value="">Todos</option></select>
          <label class="mv-data">De <input type="date" id="mv-de"></label>
          <label class="mv-data">até <input type="date" id="mv-ate"></label>
        </div>
        <div id="mv-produto"></div>
        <div class="table-wrapper"><table class="data-table"><thead></thead><tbody id="mv-lista"></tbody></table></div>
        <button type="button" class="btn-secondary hi-mais" id="mv-mais" style="display:none">Mostrar mais</button>`;
      el('mv-busca').addEventListener('input', RCM.esperar(() => { produto = null; listar(); }, 300));
      ['mv-tipo', 'mv-quem', 'mv-de', 'mv-ate'].forEach(i => el(i).addEventListener('change', () => listar()));
      nomes().then(n => el('mv-quem').insertAdjacentHTML('beforeend', Object.entries(n).map(([id, nome]) => `<option value="${esc(id)}">${esc(nome)}</option>`).join('') + '<option value="robo">Robô</option>'));
    }
    listar();
  }

  let vez = 0;
  async function listar(antesDe) {
    const minha = ++vez, texto = el('mv-busca').value.trim(), tipo = el('mv-tipo').value, quem = el('mv-quem').value, de = el('mv-de').value, ate = el('mv-ate').value;
    const lista = el('mv-lista'), mais = el('mv-mais'), um = produto;
    try {
      let achados = null;
      if (um) achados = [um];
      else if (texto) achados = (await RCM.q(RCM.sb().rpc('buscar_produtos', { texto, limite: 200, cat: null }))).map(p => p.codigo);
      let ls = [];
      if (!achados || achados.length) {
        let c = RCM.sb().from('estoque_movimentos').select(CAMPOS);
        if (achados) c = c.in('produto', achados);
        if (tipo) c = c.eq('tipo', tipo);
        if (quem) c = quem === 'robo' ? c.is('quem', null) : c.eq('quem', quem);
        if (de) c = c.gte('quando', new Date(de + 'T00:00:00').toISOString());
        if (ate) { const d = new Date(ate + 'T00:00:00'); d.setDate(d.getDate() + 1); c = c.lt('quando', d.toISOString()); }
        if (antesDe) c = c.lt('id', antesDe);
        ls = await RCM.q(c.order('id', { ascending: false }).limit(POR_VEZ));
      }
      const cods = [...new Set(um ? [um] : ls.map(m => m.produto))];
      const [prods, n] = await Promise.all([cods.length ? RCM.q(RCM.sb().from('produtos').select('codigo, nome, estoque').in('codigo', cods)) : [], nomes()]);
      if (minha !== vez) return;
      const por = Object.fromEntries(prods.map(p => [p.codigo, p]));
      el('page-movimentos').querySelector('thead').outerHTML = cabeca(!um);
      el('mv-produto').innerHTML = um ? quadro(por[um] || { codigo: um, nome: 'produto ' + um }) : '';
      const h = linhas(ls, n, um ? null : por);
      if (antesDe) lista.insertAdjacentHTML('beforeend', h);
      else lista.innerHTML = h || `<tr><td colspan="6" class="empty-state">${tipo || quem || de || ate ? 'Nada no histórico com esse filtro.' : achados && !achados.length ? 'Esse produto não está no cadastro.' : 'Nenhum movimento ainda. O histórico do produto começa quando o estoque dele é contado.'}</td></tr>`;
      mais.style.display = ls.length === POR_VEZ ? '' : 'none';
      mais.onclick = () => listar(ls[ls.length - 1].id);
    } catch (e) {
      console.error('histórico de produtos', e);
      if (minha === vez) lista.innerHTML = `<tr><td colspan="6" class="empty-state">Não consegui abrir o histórico: ${esc(e.message)}</td></tr>`;
    }
  }

  const quadro = p => `<div class="mv-quadro"><div><strong>${esc(p.nome)}</strong><br><small class="mv-obs">código ${p.codigo}</small></div>
    <div>Estoque agora<br><strong>${p.estoque == null ? 'não contado' : qtd(p.estoque)}</strong></div>
    <div class="mv-botoes"><button type="button" class="btn-secondary" onclick="RCM_CATALOGO.editar(${p.codigo})">Abrir ficha</button><button type="button" class="btn-secondary" onclick="RCM_MOV.ver(null)">Ver todos os produtos</button></div></div>`;

  function ver(codigo) {   // o histórico de um produto só (ou de todos, com null)
    fecharModal();
    produto = codigo;
    if (el('mv-busca')) ['mv-busca', 'mv-tipo', 'mv-quem', 'mv-de', 'mv-ate'].forEach(i => { el(i).value = ''; });
    navegarPara('movimentos');
  }

  // ── Na ficha do produto (js/catalogo.js) ───────────────────────────────────
  async function naFicha(codigo, box) {
    try {
      const [ls, n] = await Promise.all([RCM.q(RCM.sb().from('estoque_movimentos').select(CAMPOS).eq('produto', codigo).order('id', { ascending: false }).limit(30)), nomes()]);
      box.innerHTML = ls.length ? `<div class="table-wrapper" style="margin-top:6px"><table class="data-table">${cabeca(false)}<tbody>${linhas(ls, n, null)}</tbody></table></div>` : '<p class="form-note">Nenhum movimento ainda.</p>';
    } catch (e) { console.error('movimentos na ficha', e); box.innerHTML = `<p class="form-note">Erro: ${esc(e.message)}</p>`; }
  }

  window.RCM_PAGINAS.movimentos = pagina;
  return { ver, naFicha };
})();
