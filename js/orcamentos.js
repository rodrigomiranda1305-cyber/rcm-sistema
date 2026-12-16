// orcamentos.js — aba Orçamentos (Bloco 3, 16/12/2026).
// As regras da RCM estão no BANCO (bloco3.sql): preço mais barato sem preço dito, preço dito vira "combinado",
// cor padrão, observação do elevador, não envia sem pagamento. Esta tela só grava e mostra o que o banco devolve.
// PDF: modelos/orcamento.html (o mesmo do robô orcamento_pdf.py). "Enviar ao cliente": fila orcamento_enviar
// (robô: PDF + WhatsApp 8515 + aviso no Pendências; ALÇADAS linha 11).
(function () {
  const SIT = { rascunho: 'rascunho', enviado: 'enviado', aprovado: 'aprovado', perdido: 'perdido', virou_pedido: 'virou pedido', cancelado: 'cancelado' };
  const COR_SIT = { rascunho: 'badge-pendente', enviado: 'badge-aberto', aprovado: 'badge-entregue', perdido: '', virou_pedido: 'badge-nf', cancelado: '' };
  const PAGTOS = ['PIX', 'Boleto', 'Cartão de crédito', 'Link de pagamento', 'Dinheiro'];
  let filtro = 'abertos';
  let atual = null;      // número do orçamento aberto no editor
  let meuVendedor;       // funcionário do login (vendedor padrão do orçamento novo)

  const el = id => document.getElementById(id);

  function pagina() {
    const p = el('page-orcamentos');
    if (!p.dataset.montada) {
      p.dataset.montada = '1';
      if (!el('orc-estilo')) document.head.insertAdjacentHTML('beforeend', `<style id="orc-estilo">
        .orc-in{width:100%;padding:11px 13px;font-size:15px;border:1px solid #cfcfcf;border-radius:8px;background:#fff;box-sizing:border-box}
        .orc-in:focus{outline:none;border-color:#111;box-shadow:0 0 0 3px rgba(0,0,0,.08)}
        .orc-res>div:hover{background:#f4f4f4}</style>`);
      p.innerHTML = `
        <div id="orc-lista-tela">
          <div class="page-header">
            <h1>Orçamentos</h1>
            <button class="btn-primary" onclick="RCM_ORC.novo()">&#43; Novo orçamento</button>
          </div>
          <div id="orc-cards" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
            <span id="orc-filtros" style="display:flex;gap:8px"></span>
            <input id="orc-busca" class="orc-in" style="flex:1;min-width:240px" placeholder="Cliente ou número do orçamento (12 ou ORC-0012) · Enter abre para alterar">
          </div>
          <div class="table-wrapper"><table class="data-table">
            <thead><tr><th>Nº</th><th>Cliente</th><th>Vendedor</th><th>Total</th><th>Situação</th><th>Quando</th></tr></thead>
            <tbody id="orc-lista"></tbody></table></div>
        </div>
        <div id="orc-editor" style="display:none"></div>`;
      el('orc-busca').addEventListener('input', RCM.esperar(() => lista(), 200));
      el('orc-busca').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); abrirPeloNumero(); } });
    }
    if (atual) abrir(atual); else lista();
  }

  // ── Lista ──────────────────────────────────────────────────────────────────
  async function lista() {
    atual = null;
    el('orc-editor').style.display = 'none';
    el('orc-lista-tela').style.display = '';
    el('orc-filtros').innerHTML = [['abertos', 'Em aberto'], ['aprovados', 'Aprovados'], ['todos', 'Todos']].map(([k, n]) =>
      `<button class="${filtro === k ? 'btn-primary' : 'btn-secondary'}" onclick="RCM_ORC.filtrar('${k}')">${n}</button>`).join('');
    try {
      const todos = await RCM.q(RCM.sb().from('orcamentos')
        .select('numero, codigo, situacao, total, cliente, cliente_nome, enviado_em, criado_em, atualizado_em, validade, clientes(nome, cidade, uf), funcionarios(nome)')
        .order('numero', { ascending: false }).limit(300));
      cards(todos);
      const txt = RCM.so(el('orc-busca').value) ? null : el('orc-busca').value.trim().toLowerCase();
      const num = RCM.so(el('orc-busca').value);
      const ok = num ? null : { abertos: ['rascunho', 'enviado'], aprovados: ['aprovado', 'virou_pedido'], todos: null }[filtro];  // número: acha em qualquer situação
      const l = todos.filter(o => (!ok || ok.includes(o.situacao))
        && (!num || String(o.numero) === String(Number(num)))
        && (!txt || nomeCli(o).toLowerCase().includes(txt)));
      el('orc-lista').innerHTML = l.length ? l.map(o => {
        const dias = o.enviado_em ? Math.floor((Date.now() - new Date(o.enviado_em)) / 864e5) : null;
        const quando = o.situacao === 'enviado' && dias != null
          ? `enviado há ${dias} dia(s)${dias >= 2 ? ' <span class="badge badge-pendente">sem resposta</span>' : ''}`
          : RCM.dataHora(o.atualizado_em);
        return `<tr style="cursor:pointer" onclick="RCM_ORC.abrir(${o.numero})">
          <td><strong>${o.codigo}</strong></td>
          <td>${RCM.esc(nomeCli(o))}${o.clientes && o.clientes.cidade ? `<br><small style="color:var(--text-light)">${RCM.esc(o.clientes.cidade)}/${RCM.esc(o.clientes.uf || '')}</small>` : ''}</td>
          <td>${RCM.esc((o.funcionarios || {}).nome || '-')}</td>
          <td><strong>${RCM.moeda(o.total)}</strong></td>
          <td><span class="badge ${COR_SIT[o.situacao]}">${SIT[o.situacao]}</span></td>
          <td>${quando}</td></tr>`;
      }).join('') : '<tr><td colspan="6" class="empty-state">Nenhum orçamento aqui. Use "+ Novo orçamento".</td></tr>';
    } catch (e) {
      el('orc-lista').innerHTML = `<tr><td colspan="6">Erro: ${RCM.esc(e.message)}</td></tr>`;
    }
  }

  // Enter na busca: número abre direto; texto com 1 resultado só também abre.
  async function abrirPeloNumero() {
    const v = el('orc-busca').value.trim();
    const n = Number(RCM.so(v));
    if (n && /^(orc-?)?\s*\d+$/i.test(v)) {
      const r = await RCM.q(RCM.sb().from('orcamentos').select('numero').eq('numero', n).limit(1));
      if (r.length) return abrir(n);
      return RCM.toast(`Não existe o ORC-${String(n).padStart(4, '0')}.`, 'error');
    }
    const linhas = el('orc-lista').querySelectorAll('tr[onclick]');
    if (linhas.length === 1) linhas[0].click();
  }

  function nomeCli(o) { return (o.clientes && o.clientes.nome) || o.cliente_nome || 'CONSUMIDOR FINAL'; }

  function cards(todos) {
    const mes = new Date().toISOString().slice(0, 7);
    const soma = l => l.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const rasc = todos.filter(o => o.situacao === 'rascunho');
    const env = todos.filter(o => o.situacao === 'enviado');
    const sem = env.filter(o => o.enviado_em && (Date.now() - new Date(o.enviado_em)) / 864e5 >= 2);
    const apr = todos.filter(o => ['aprovado', 'virou_pedido'].includes(o.situacao) && (o.atualizado_em || '').slice(0, 7) === mes);
    const card = (t, v, s) => `<div style="flex:1;min-width:150px;border:1px solid var(--border,#e5e5e5);border-radius:10px;padding:10px 14px">
      <div style="font-size:12px;color:var(--text-light)">${t}</div><div style="font-size:20px;font-weight:700">${v}</div><div style="font-size:12px;color:var(--text-light)">${s}</div></div>`;
    el('orc-cards').innerHTML = card('Rascunhos', rasc.length, RCM.moeda(soma(rasc))) + card('Enviados', env.length, RCM.moeda(soma(env)))
      + card('Sem resposta (2+ dias)', sem.length, 'lembrar o cliente') + card('Aprovados no mês', apr.length, RCM.moeda(soma(apr)));
  }

  function filtrar(k) { filtro = k; lista(); }

  // ── Novo ───────────────────────────────────────────────────────────────────
  async function vendedorDoLogin() {
    if (meuVendedor) return meuVendedor;  // só guarda quando achou (internet ruim não deixa o vendedor vazio para sempre)
    try {
      const { data } = await RCM.sb().auth.getUser();
      const p = await RCM.q(RCM.sb().from('perfis').select('nome').eq('id', data.user.id).single());
      const f = await RCM.q(RCM.sb().from('funcionarios').select('id').ilike('nome', p.nome).eq('ativo', true).limit(1));
      if (f.length) meuVendedor = f[0].id;
    } catch (e) { /* sem vendedor padrão: escolhe na tela */ }
    return meuVendedor || null;
  }

  async function novo() {
    try {
      const r = await RCM.q(RCM.sb().from('orcamentos').insert({ vendedor: await vendedorDoLogin() }).select('numero').single());
      abrir(r.numero, true);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // ── Editor ─────────────────────────────────────────────────────────────────
  async function carregar(numero) {
    const o = await RCM.q(RCM.sb().from('orcamentos').select('*').eq('numero', numero).single());
    const itens = await RCM.q(RCM.sb().from('orcamento_itens').select('*').eq('orcamento', numero).order('ordem').order('id'));
    const cli = o.cliente ? await RCM.q(RCM.sb().from('clientes').select('*').eq('codigo', o.cliente).single()) : null;
    const prods = [...new Set(itens.map(i => i.produto))];
    const cores = prods.length ? await RCM.q(RCM.sb().from('produto_cores').select('id, produto, cor, padrao').in('produto', prods).eq('ativo', true).order('padrao', { ascending: false })) : [];
    const precos = prods.length ? await RCM.q(RCM.sb().from('produtos').select('codigo, categoria, preco_varejo, preco_atacado, preco_distrib, preco_padrao').in('codigo', prods)) : [];
    const vendedores = (await RCM_FUNC.lista()).filter(f => f.vendedor && f.ativo);
    const fila = (await RCM.fila('orcamento_enviar', [numero]))[String(numero)];
    return { o, itens, cli, cores, precos: Object.fromEntries(precos.map(p => [p.codigo, p])), vendedores, fila };
  }

  async function abrir(numero, focoCliente) {
    atual = numero;
    el('orc-lista-tela').style.display = 'none';
    const ed = el('orc-editor');
    ed.style.display = '';
    try {
      const d = await carregar(numero);
      if (atual !== numero) return;
      ed.innerHTML = editorHtml(d);
      ligar(d);
      if (focoCliente && !d.o.cliente) setTimeout(() => el('orc-cli-busca') && el('orc-cli-busca').focus(), 50);
    } catch (e) { ed.innerHTML = `<p>Erro: ${RCM.esc(e.message)}</p><button class="btn-secondary" onclick="RCM_ORC.lista()">Voltar</button>`; }
  }

  function editorHtml({ o, itens, cli, cores, precos, vendedores, fila }) {
    const travado = ['virou_pedido', 'cancelado'].includes(o.situacao);
    const dis = travado ? 'disabled' : '';
    const corDe = {};
    for (const c of cores) (corDe[c.produto] = corDe[c.produto] || []).push(c);
    const sec = (n, t) => `<h3 style="margin:18px 0 8px;display:flex;gap:8px;align-items:center"><span class="badge">${n}</span>${t}</h3>`;
    const cliHtml = o.cliente && cli
      ? `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
           <div style="flex:1"><strong>${RCM.esc(cli.nome)}</strong> <small>(${cli.codigo})</small><br>
           <small style="color:var(--text-light)">${RCM.esc(RCM.doc(cli.documento))} · ${RCM.esc(cli.cidade || '')}/${RCM.esc(cli.uf || '')}</small></div>
           ${travado ? '' : '<button class="btn-secondary" onclick="RCM_ORC.trocarCliente()">trocar</button>'}</div>`
      : `<div style="display:flex;gap:8px">
           <input id="orc-cli-busca" class="orc-in" style="flex:1" placeholder="Nome, código, cidade ou CNPJ (cliente novo: digite o CNPJ e aperte Consultar CNPJ)" autocomplete="off" ${dis}>
           <button class="btn-primary" style="white-space:nowrap" ${dis} onclick="RCM_ORC.cnpj()">Consultar CNPJ</button>
         </div>
         <div id="orc-cli-res" class="orc-res"></div>
         <div style="display:flex;gap:8px;align-items:center;margin-top:8px">
           <small style="white-space:nowrap">ou consumidor final:</small>
           <input id="orc-cli-nome" class="orc-in" placeholder="nome (opcional)" value="${RCM.esc(o.cliente_nome || '')}" style="flex:1" ${dis}>
         </div>`;
    const linhas = itens.map(i => {
      const p = precos[i.produto] || {};
      const cs = corDe[i.produto] || [];
      const tipos = p.categoria === 'servico' ? [] : [['padrao', 'mais barato'], ['varejo', 'varejo'], ['atacado', 'atacado'], ['distrib', 'distribuidora']];
      return `<tr>
        <td style="width:80px"><input type="number" min="0.001" step="1" value="${Number(i.quantidade)}" style="width:70px" ${dis}
              onchange="RCM_ORC.item(${i.id}, {quantidade: Number(this.value)})"></td>
        <td>${RCM.esc(i.descricao)} <small style="color:var(--text-light)">(${i.produto})</small>
          ${cs.length ? `<br><select ${dis} onchange="RCM_ORC.item(${i.id}, {cor: Number(this.value)})">${cs.map(c => `<option value="${c.id}" ${c.id === i.cor ? 'selected' : ''}>${RCM.esc(c.cor)}${c.padrao ? ' (padrão)' : ''}</option>`).join('')}</select>` : ''}
          ${i.aviso ? `<br><span class="badge badge-pendente">${RCM.esc(i.aviso)}</span>` : ''}</td>
        <td style="white-space:nowrap">
          ${tipos.length ? `<select ${dis} onchange="RCM_ORC.item(${i.id}, {tipo_preco: this.value, preco: null})">
             ${tipos.map(([k, n]) => `<option value="${k}" ${i.tipo_preco === k ? 'selected' : ''}>${n}</option>`).join('')}
             ${i.tipo_preco === 'combinado' ? '<option value="combinado" selected>combinado</option>' : ''}</select><br>` : ''}
          <input value="${Number(i.preco).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}" style="width:110px" inputmode="decimal" ${dis}
                 title="Digite outro valor para combinar o preço" onchange="RCM_ORC.item(${i.id}, {preco: RCM.num(this.value)})"></td>
        <td style="white-space:nowrap"><strong>${RCM.moeda(i.total)}</strong></td>
        <td>${travado ? '' : `<button class="btn-danger-sm" onclick="RCM_ORC.tirar(${i.id})">Tirar</button>`}</td></tr>`;
    }).join('');
    const vendOpts = '<option value="">-</option>' + vendedores.map(f => `<option value="${f.id}" ${f.id === o.vendedor ? 'selected' : ''}>${RCM.esc(f.nome)}</option>`).join('');
    const whats = o.whatsapp || (cli && (RCM.so(cli.celular).length === 11 ? cli.celular : (RCM.so(cli.telefone).length === 11 ? cli.telefone : ''))) || '';
    return `
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:6px">
        <button class="btn-secondary" onclick="RCM_ORC.lista()">&larr; Orçamentos</button>
        <h1 style="margin:0">${o.codigo}</h1>
        <span class="badge ${COR_SIT[o.situacao]}">${SIT[o.situacao]}</span>
        ${fila ? RCM.seloFila(fila) : ''}
        <span style="margin-left:auto;font-size:22px;font-weight:800">${RCM.moeda(o.total)}</span>
      </div>
      ${o.enviado_para ? `<p class="form-note">Enviado para ${RCM.esc(RCM.fone(String(o.enviado_para).replace(/^55/, '')))} em ${RCM.dataHora(o.enviado_em)}</p>` : ''}
      ${fila && fila.situacao !== 'feito' && fila.resultado ? `<p class="form-note">Robô: ${RCM.esc(fila.resultado)}</p>` : ''}

      ${sec(1, 'Cliente')}${cliHtml}

      ${sec(2, 'Itens')}
      ${travado ? '' : `<input id="orc-item-busca" class="orc-in" placeholder="Item do catálogo: elevador 4t, 809, chave de roda..." autocomplete="off">
      <div id="orc-item-res" class="orc-res"></div>`}
      <div class="table-wrapper" style="margin-top:8px"><table class="data-table">
        <thead><tr><th>Qtd</th><th>Item</th><th>Preço</th><th>Total</th><th></th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="5" class="empty-state">Nenhum item. Busque acima (o que não está no catálogo, cadastre na aba Catálogo).</td></tr>'}</tbody>
      </table></div>

      ${sec(3, 'Condições')}
      <div class="form-grid">
        <div class="form-group" style="grid-column:1/-1"><label>Forma de pagamento * (o orçamento não sai sem ela)</label>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">${PAGTOS.map(p => `<button type="button" class="${o.pagamento === p ? 'btn-primary' : 'btn-secondary'}" ${dis} onclick="RCM_ORC.campo('pagamento', '${p}')">${p}</button>`).join('')}</div>
          <input value="${RCM.esc(o.pagamento || '')}" placeholder="ou escreva: boleto 3x, entrada + 10x no cartão..." ${dis} onchange="RCM_ORC.campo('pagamento', this.value)"></div>
        <div class="form-group"><label>Vendedor</label><select ${dis} onchange="RCM_ORC.campo('vendedor', this.value ? Number(this.value) : null)">${vendOpts}</select></div>
        <div class="form-group"><label>WhatsApp do cliente (para enviar)</label>
          <input value="${RCM.esc(RCM.fone(whats))}" placeholder="(62) 9 9999-9999" inputmode="tel" ${dis} onchange="RCM_ORC.campo('whatsapp', RCM.so(this.value) || null)"></div>
        <div class="form-group"><label>Validade</label><input type="date" value="${o.validade || ''}" ${dis} onchange="RCM_ORC.campo('validade', this.value || null)"></div>
        <div class="form-group"><label>Desconto (R$)</label><input value="${Number(o.desconto) ? Number(o.desconto).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}" inputmode="decimal" ${dis} onchange="RCM_ORC.campo('desconto', RCM.num(this.value) || 0)"></div>
        <div class="form-group"><label>Frete (R$)</label><input value="${Number(o.frete) ? Number(o.frete).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}" inputmode="decimal" ${dis} onchange="RCM_ORC.campo('frete', RCM.num(this.value) || 0)"></div>
        <div class="form-group"><label>Acréscimo (%)</label><input value="${Number(o.acrescimo_pct) || ''}" inputmode="decimal" ${dis} onchange="RCM_ORC.campo('acrescimo_pct', RCM.num(this.value) || 0)"></div>
        <div class="form-group" style="grid-column:1/-1"><label>Observação</label>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:6px">
            ${[['padrao', 'padrão (entrega)'], ['retirada', 'retirada em Goiânia'], ['nenhuma', 'nenhuma'], ['livre', 'escrever']].map(([k, n]) =>
              `<label><input type="radio" name="orc-obs" ${o.tipo_obs === k ? 'checked' : ''} ${dis} onclick="RCM_ORC.campo('tipo_obs', '${k}')"> ${n}</label>`).join('')}
          </div>
          <textarea rows="3" ${o.tipo_obs === 'livre' && !travado ? '' : 'readonly style="background:var(--bg-light,#f6f6f6)"'}
            onchange="RCM_ORC.campo('observacao', this.value || null)">${RCM.esc(o.observacao || '')}</textarea>
          ${o.tipo_obs !== 'livre' && !o.observacao ? '<small class="form-note">Sem elevador, a observação fica vazia (regra da RCM).</small>' : ''}</div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:18px 0 30px;padding-top:12px;border-top:1px solid var(--border,#e5e5e5)">
        <button class="btn-secondary" onclick="RCM_ORC.pdf()">Ver PDF / imprimir</button>
        ${travado ? '' : `<button class="btn-primary" onclick="RCM_ORC.enviar()">Enviar ao cliente (WhatsApp)</button>`}
        ${['rascunho', 'enviado'].includes(o.situacao) ? `<button class="btn-success" onclick="RCM_ORC.situacao('aprovado')">Cliente aprovou</button>
          <button class="btn-secondary" onclick="RCM_ORC.situacao('perdido')">Perdido</button>` : ''}
        ${['rascunho', 'enviado', 'perdido', 'aprovado'].includes(o.situacao) && o.situacao !== 'rascunho' ? `<button class="btn-secondary" onclick="RCM_ORC.situacao('rascunho')">Voltar a rascunho</button>` : ''}
        ${o.situacao === 'rascunho' ? `<button class="btn-danger-sm" onclick="RCM_ORC.situacao('cancelado')">Cancelar orçamento</button>` : ''}
        ${o.situacao === 'cancelado' ? `<button class="btn-primary" onclick="RCM_ORC.situacao('rascunho')">Reabrir para alterar</button>` : ''}
      </div>`;
  }

  function ligar({ o }) {
    const cb = el('orc-cli-busca');
    if (cb) {
      cb.addEventListener('input', RCM.esperar(() => buscarCliente(cb.value), 250));
      cb.addEventListener('keydown', e => { if (e.key === 'Enter' && RCM.so(cb.value).length === 14) { e.preventDefault(); cnpj(); } });
    }
    const cn = el('orc-cli-nome');
    if (cn) cn.addEventListener('change', () => campo('cliente_nome', cn.value.trim() || null));
    const ib = el('orc-item-busca');
    if (ib) ib.addEventListener('input', RCM.esperar(() => buscarItem(ib.value), 250));
  }

  async function buscarCliente(texto) {
    const res = el('orc-cli-res');
    if (!texto.trim()) { res.innerHTML = ''; return; }
    try {
      const l = await RCM.q(RCM.sb().rpc('buscar_clientes', { texto: texto.trim(), limite: 8 }));
      res.innerHTML = l.map(c => `<div style="padding:6px 4px;border-bottom:1px solid var(--border,#eee);cursor:pointer" onclick="RCM_ORC.escolherCliente(${c.codigo})">
          <strong>${RCM.esc(c.nome)}</strong> <small>(${c.codigo})</small> · <small>${RCM.esc(RCM.doc(c.documento))} · ${RCM.esc(c.cidade || '')}/${RCM.esc(c.uf || '')}</small></div>`).join('')
        || (RCM.so(texto).length === 14
          ? '<p class="form-note">Esse CNPJ ainda não é cliente: aperte <strong>Consultar CNPJ</strong> (ou Enter) e ele entra no orçamento já cadastrado.</p>'
          : '<p class="form-note">Não achei. Cliente novo: digite o CNPJ e aperte Consultar CNPJ.</p>');
    } catch (e) { res.innerHTML = `<p class="form-note">Erro: ${RCM.esc(e.message)}</p>`; }
  }

  async function escolherCliente(codigo) {
    const c = await RCM.q(RCM.sb().from('clientes').select('celular, telefone').eq('codigo', codigo).single());
    const w = [c.celular, c.telefone].map(RCM.so).find(n => n.length === 11) || null;
    await campo('cliente', codigo, { cliente_nome: null, whatsapp: w });
    setTimeout(() => el('orc-item-busca') && el('orc-item-busca').focus(), 50);
  }

  function trocarCliente() { campo('cliente', null); }

  // Cliente novo direto no orçamento: Receita (com IE) em menos de 1 s, cadastra e já usa.
  // O cadastro entra sozinho na fila "copiar para o Syndata" (gatilho do banco).
  async function cnpj(forcar) {
    const res = el('orc-cli-res');
    const doc = RCM.so(el('orc-cli-busca').value);
    if (doc.length !== 14) { res.innerHTML = '<p class="form-note">Digite os 14 números do CNPJ (com ou sem pontos).</p>'; return; }
    res.innerHTML = '<p class="form-note">Consultando a Receita...</p>';
    const t0 = performance.now();
    try {
      const ja = await RCM.q(RCM.sb().from('clientes').select('codigo, nome').eq('documento', doc).limit(1));
      if (ja.length) { RCM.toast(`Já é cliente: ${ja[0].codigo} · ${ja[0].nome}`, 'success'); return escolherCliente(ja[0].codigo); }
      const f = await RCM.cnpj(doc);
      const ativa = /ativa/i.test(f.situacao_receita || '');
      if (!ativa && !forcar) {
        res.innerHTML = `<p class="form-note"><strong>${RCM.esc(f.nome)}</strong> · ${RCM.esc(f.cidade || '')}/${RCM.esc(f.uf || '')} ·
          situação na Receita: <strong>${RCM.esc(f.situacao_receita || 'desconhecida')}</strong>.
          <button class="btn-secondary" onclick="RCM_ORC.cnpj(true)">Cadastrar mesmo assim</button></p>`;
        return;
      }
      const ficha = Object.fromEntries(Object.entries(f).filter(([k]) => !k.startsWith('_')));
      const c = await RCM.q(RCM.sb().from('clientes').insert({ ...ficha, origem: 'cnpj' }).select('codigo, nome').single());
      const ms = Math.round(performance.now() - t0);
      RCM.toast(`Cliente ${c.codigo} cadastrado pela Receita (${(ms / 1000).toFixed(1)} s)${f.ie ? ', IE ' + f.ie : ''}. Vai para o Syndata sozinho.`, 'success');
      await escolherCliente(c.codigo);
    } catch (e) {
      const m = /CLIENTE JÁ CADASTRADO: código (\d+)/.exec(e.message);
      if (m) return escolherCliente(Number(m[1]));
      res.innerHTML = `<p class="form-note">Erro: ${RCM.esc(e.message)}</p>`;
    }
  }

  async function buscarItem(texto) {
    const res = el('orc-item-res');
    if (!texto.trim()) { res.innerHTML = ''; return; }
    try {
      const l = await RCM.q(RCM.sb().rpc('buscar_produtos', { texto: texto.trim(), limite: 8, cat: null }));
      res.innerHTML = l.map(p => `<div style="padding:6px 4px;border-bottom:1px solid var(--border,#eee);cursor:pointer;${p.ativo ? '' : 'opacity:.55'}" onclick="RCM_ORC.addItem(${p.codigo})">
          <strong>${p.codigo}</strong> · ${RCM.esc(p.nome)} · <strong>${RCM.moeda(p.preco_padrao)}</strong></div>`).join('')
        || '<p class="form-note">Não está no catálogo. Cadastre na aba Catálogo (dá para copiar do Syndata em segundos).</p>';
    } catch (e) { res.innerHTML = `<p class="form-note">Erro: ${RCM.esc(e.message)}</p>`; }
  }

  async function addItem(produto) {
    try {
      const n = await RCM.q(RCM.sb().from('orcamento_itens').select('id', { count: 'exact', head: false }).eq('orcamento', atual));
      await RCM.q(RCM.sb().from('orcamento_itens').insert({ orcamento: atual, produto, quantidade: 1, ordem: n.length + 1 }));
      await abrir(atual);
      setTimeout(() => el('orc-item-busca') && el('orc-item-busca').focus(), 50);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  async function item(id, mudanca) {
    try {
      if ('quantidade' in mudanca && !(mudanca.quantidade > 0)) throw new Error('Quantidade precisa ser maior que zero.');
      await RCM.q(RCM.sb().from('orcamento_itens').update(mudanca).eq('id', id));
    } catch (e) { RCM.toast(e.message, 'error'); }
    abrir(atual);
  }

  async function tirar(id) {
    try { await RCM.q(RCM.sb().from('orcamento_itens').delete().eq('id', id)); } catch (e) { RCM.toast(e.message, 'error'); }
    abrir(atual);
  }

  async function campo(nome, valor, extra) {
    try { await RCM.q(RCM.sb().from('orcamentos').update({ [nome]: valor, ...(extra || {}) }).eq('numero', atual)); }
    catch (e) { RCM.toast(e.message, 'error'); }
    abrir(atual);
  }

  async function situacao(s) {
    const extra = {};
    if (s === 'perdido') {
      const m = prompt('Por que perdeu? (preço, prazo, comprou de outro...)');
      if (m === null) return;
      extra.motivo_perda = m || null;
    }
    if (s === 'rascunho') { extra.enviado_em = null; extra.aprovado_em = null; }
    try {
      await RCM.q(RCM.sb().from('orcamentos').update({ situacao: s, ...extra }).eq('numero', atual));
      RCM.toast('Orçamento: ' + SIT[s], 'success');
    } catch (e) { RCM.toast(e.message, 'error'); }
    if (s === 'cancelado') lista(); else abrir(atual);
  }

  async function enviar() {
    try {
      const d = await carregar(atual);
      if (!d.itens.length) throw new Error('Ponha pelo menos um item.');
      if (!(d.o.pagamento || '').trim()) throw new Error('Falta a forma de pagamento (o orçamento não sai sem ela).');
      const w = RCM.so(d.o.whatsapp);
      if (w.length < 10) throw new Error('Falta o WhatsApp do cliente (campo em Condições).');
      if (!confirm(`Mandar o ${d.o.codigo} (${RCM.moeda(d.o.total)}) pelo WhatsApp da RCM para ${RCM.fone(w)}?`)) return;
      await RCM.q(RCM.sb().from('fila').insert({ tipo: 'orcamento_enviar', ref: String(atual), dados: { whatsapp: w } }));
      RCM.toast('Na fila: o robô gera o PDF e manda em até 2 minutos.', 'success');
      abrir(atual);
    } catch (e) {
      RCM.toast(/fila_uma_aberta|duplicate/.test(e.message) ? 'Esse orçamento já está na fila para ser enviado.' : e.message, 'error');
    }
  }

  // ── PDF (o mesmo modelo do robô) ─────────────────────────────────────────────
  function dadosPdf({ o, itens, cli, vendedores }) {
    const c = cli || {};
    const br = iso => iso ? new Date(String(iso).slice(0, 10) + 'T12:00').toLocaleDateString('pt-BR') : '';
    const end = [[c.logradouro, c.numero].filter(Boolean).join(', '), c.bairro, [c.cidade, c.uf].filter(Boolean).join('/')].filter(Boolean).join(' – ');
    let doc = RCM.doc(c.documento);
    doc = doc ? (RCM.so(c.documento).length === 14 ? 'CNPJ ' : 'CPF ') + doc : '';
    if (doc && c.ie && doc.startsWith('CNPJ')) doc += ' · IE ' + c.ie;
    const ti = Number(o.total_itens) || 0, acr = Number(o.acrescimo_pct) || 0, des = Number(o.desconto) || 0, fr = Number(o.frete) || 0;
    const q = v => { v = Number(v); return Number.isInteger(v) ? String(v) : v.toLocaleString('pt-BR'); };
    return {
      codigo: o.codigo, cliente_nome: c.nome || o.cliente_nome || 'CONSUMIDOR FINAL', cliente_doc: doc, cliente_end: end,
      cliente_fone: RCM.fone(c.celular) || RCM.fone(c.telefone) || RCM.fone(o.whatsapp),
      data: br(o.criado_em), validade: br(o.validade),
      itens: itens.map(i => ({ qtd: q(i.quantidade), cod: String(i.produto), descricao: i.descricao, unit: RCM.moeda(i.preco), total: RCM.moeda(i.total) })),
      total_itens: RCM.moeda(ti), acrescimo_pct: String(acr).replace('.', ','), acrescimo: RCM.moeda(Math.round(ti * acr) / 100),
      desconto: RCM.moeda(des), frete: RCM.moeda(fr), total_geral: RCM.moeda(o.total),
      cls_sub: (acr || des || fr) ? '' : 'vazio', cls_acr: acr ? '' : 'vazio', cls_desc: des ? '' : 'vazio', cls_frete: fr ? '' : 'vazio',
      pagamento: o.pagamento || 'A combinar', entrega: o.tipo_obs === 'retirada' ? 'Retirada em Goiânia' : 'Entrega programada',
      observacao: o.observacao || '', cls_obs: o.observacao ? '' : 'vazio',
      vendedor: (vendedores.find(f => f.id === o.vendedor) || {}).nome || 'RCM Distribuidora',
    };
  }

  // Igual ao preencher() do orcamento_pdf.py.
  function preencher(modelo, d) {
    const a = modelo.indexOf('<!--ITEM-->'), b = modelo.indexOf('<!--/ITEM-->');
    const bloco = modelo.slice(a + 11, b);
    const troca = (t, obj) => t.replace(/\{\{(\w+)\}\}/g, (_, k) => RCM.esc(obj[k] ?? ''));
    let t = modelo.slice(0, a) + d.itens.map(it => troca(bloco, it)).join('') + modelo.slice(b + 12);
    t = troca(t, d);
    return t.replace(/(<br>\s*){2,}/g, '<br>').replace(/<br>\s*<\/div>/g, '</div>');
  }

  async function pdf() {
    const janela = window.open('', '_blank');  // abre já no clique (o navegador não bloqueia)
    try {
      const [d, modelo] = await Promise.all([carregar(atual), fetch('modelos/orcamento.html', { cache: 'no-cache' }).then(r => r.text())]);
      janela.document.open();
      janela.document.write(preencher(modelo, dadosPdf(d)));
      janela.document.close();
      setTimeout(() => janela.print(), 400);
    } catch (e) { janela.close(); RCM.toast(e.message, 'error'); }
  }

  window.RCM_PAGINAS['orcamentos'] = pagina;
  async function html() {  // o HTML do PDF sem abrir janela (teste e conferência)
    const modelo = await fetch('modelos/orcamento.html', { cache: 'no-cache' }).then(r => r.text());
    return preencher(modelo, dadosPdf(await carregar(atual)));
  }

  window.RCM_ORC = { cnpj, html, lista, filtrar, novo, abrir, trocarCliente, escolherCliente, addItem, item, tirar, campo, situacao, enviar, pdf };
})();
