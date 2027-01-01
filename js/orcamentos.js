// orcamentos.js — aba Orçamentos (Bloco 3, 16/12/2026).
// As regras da RCM estão no BANCO (bloco3.sql e ajustes_1712.sql): preço de ATACADO sem preço dito (troca-se para
// distribuidora no item), preço dito vira "combinado", cor padrão, observação do elevador.
// Esta tela só grava e mostra o que o banco devolve. PDF: modelos/orcamento.html (o mesmo do robô orcamento_pdf.py).
// 17/12 (Rodrigo): a tela não manda mais o orçamento pelo WhatsApp (o botão saiu); rascunho e cancelado podem ser
// excluídos; cada data de pagamento pode ser mudada (orcamentos.pagamento_datas); número O-6000 em diante.
(function () {
  const SIT = { rascunho: 'rascunho', enviado: 'enviado', aprovado: 'aprovado', perdido: 'perdido', virou_pedido: 'virou pedido', cancelado: 'cancelado' };
  const COR_SIT = { rascunho: 'badge-pendente', enviado: 'badge-aberto', aprovado: 'badge-entregue', perdido: '', virou_pedido: 'badge-nf', cancelado: '' };
  const PAGTOS = ['PIX', 'Boleto', 'Cartão de crédito', 'Link de pagamento', 'Dinheiro'];
  const PODE_EXCLUIR = ['rascunho', 'cancelado'];
  let filtro = 'abertos';
  let filtroAntes = 'abertos', buscando = false;   // começou a procurar: vale para todas as situações; limpou: volta ao filtro de antes
  let vezLista = 0;      // só a última busca desenha a lista
  let atual = null;      // número do orçamento aberto no editor
  let meuVendedor;       // funcionário do login (vendedor padrão do orçamento novo)

  const el = id => document.getElementById(id);

  function pagina() {
    const p = el('page-orcamentos');
    if (!p.dataset.montada) {
      p.dataset.montada = '1';
      p.innerHTML = `
        <div id="orc-lista-tela">
          <div class="page-header">
            <h1>Orçamentos</h1>
            <button class="btn-primary" onclick="RCM_ORC.novo()">&#43; Novo orçamento</button>
          </div>
          <div id="orc-cards" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
            <span id="orc-filtros" style="display:flex;gap:8px"></span>
            <input id="orc-busca" class="orc-in" style="flex:1;min-width:240px" placeholder="Cliente, cidade, item ou número (6012 ou O-6012) · Enter abre para alterar">
          </div>
          <div class="table-wrapper"><table class="data-table">
            <thead><tr><th>Nº</th><th>Cliente</th><th>Vendedor</th><th>Total</th><th>Situação</th><th>Quando</th><th></th></tr></thead>
            <tbody id="orc-lista"></tbody></table></div>
        </div>
        <div id="orc-editor" style="display:none"></div>`;
      el('orc-busca').addEventListener('input', RCM.esperar(aoBuscar, 200));
      el('orc-busca').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); abrirPeloNumero(); } });
    }
    if (atual) abrir(atual); else lista();
  }

  // ── Lista ──────────────────────────────────────────────────────────────────
  const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // Melhoria 377: escreveu na busca, procura em todas as situações (os botões continuam servindo para estreitar).
  function aoBuscar() {
    const tem = !!el('orc-busca').value.trim();
    if (tem && !buscando) { filtroAntes = filtro; filtro = 'todos'; }
    if (!tem && buscando) filtro = filtroAntes;
    buscando = tem;
    lista();
  }

  // Todas as palavras têm de aparecer no cliente, na cidade, no número ou num item. Devolve null (não achou) ou o item que fez achar.
  function achou(o, palavras) {
    const c = o.clientes || {}, base = semAcento([nomeCli(o), c.cidade, c.uf, o.codigo].join(' '));
    const faltam = palavras.filter(p => !base.includes(p));
    if (!faltam.length) return '';
    const item = (o.orcamento_itens || []).find(i => { const d = semAcento(i.descricao); return faltam.every(p => d.includes(p)); });
    return item ? item.descricao : null;
  }

  async function lista() {
    atual = null;
    const vez = ++vezLista;
    el('orc-editor').style.display = 'none';
    el('orc-lista-tela').style.display = '';
    el('orc-filtros').innerHTML = [['abertos', 'Em aberto'], ['aprovados', 'Aprovados'], ['todos', 'Todos']].map(([k, n]) =>
      `<button class="${filtro === k ? 'btn-primary' : 'btn-secondary'}" onclick="RCM_ORC.filtrar('${k}')">${n}</button>`).join('');
    try {
      const todos = await RCM.todos(() => RCM.sb().from('orcamentos')
        .select('numero, codigo, situacao, total, cliente, cliente_nome, enviado_em, criado_em, atualizado_em, validade, clientes(nome, cidade, uf), funcionarios(nome), orcamento_itens(descricao)')
        .order('numero', { ascending: false }));
      if (vez !== vezLista) return;
      cards(todos);
      const dito = el('orc-busca').value.trim();
      const num = /^(orc-?|o-?)?\s*[\d.]+$/i.test(dito) ? RCM.so(dito) : '';   // "elevador 4 t" é texto, não o número 4
      const palavras = num ? [] : semAcento(dito).split(/\s+/).filter(Boolean), peloItem = {};
      const ok = num ? null : { abertos: ['rascunho', 'enviado'], aprovados: ['aprovado', 'virou_pedido'], todos: null }[filtro];  // número: acha em qualquer situação
      const l = todos.filter(o => (!ok || ok.includes(o.situacao))
        && (!num || String(o.numero) === String(Number(num)))
        && (!palavras.length || (peloItem[o.numero] = achou(o, palavras)) !== null));
      el('orc-lista').innerHTML = l.length ? l.map(o => {
        const dias = o.enviado_em ? Math.floor((Date.now() - new Date(o.enviado_em)) / 864e5) : null;
        const quando = o.situacao === 'enviado' && dias != null
          ? `enviado há ${dias} dia(s)${dias >= 2 ? ' <span class="badge badge-pendente">sem resposta</span>' : ''}`
          : RCM.dataHora(o.atualizado_em);
        return `<tr style="cursor:pointer" onclick="RCM_ORC.abrir(${o.numero})">
          <td><strong>${o.codigo}</strong></td>
          <td>${RCM.esc(nomeCli(o))}${o.clientes && o.clientes.cidade ? `<br><small style="color:var(--text-light)">${RCM.esc(o.clientes.cidade)}/${RCM.esc(o.clientes.uf || '')}</small>` : ''}${peloItem[o.numero] ? `<br><small class="orc-pelo-item">tem ${RCM.esc(peloItem[o.numero])}</small>` : ''}</td>
          <td>${RCM.esc((o.funcionarios || {}).nome || '-')}</td>
          <td><strong>${RCM.moeda(o.total)}</strong></td>
          <td><span class="badge ${COR_SIT[o.situacao]}">${SIT[o.situacao]}</span></td>
          <td>${quando}</td>
          <td>${PODE_EXCLUIR.includes(o.situacao) ? `<button class="btn-danger-sm" title="Excluir este orçamento" onclick="event.stopPropagation(); RCM_ORC.excluir(${o.numero}, '${o.codigo}')">Excluir</button>` : ''}</td></tr>`;
      }).join('') : `<tr><td colspan="7" class="empty-state">${dito ? `Nenhum orçamento com "${RCM.esc(dito)}"${filtro === 'todos' ? ', em nenhuma situação' : ' neste filtro. Toque em Todos'}.` : 'Nenhum orçamento aqui. Use "+ Novo orçamento".'}</td></tr>`;
    } catch (e) {
      if (vez !== vezLista) return;
      el('orc-lista').innerHTML = `<tr><td colspan="7">Erro: ${RCM.esc(e.message)}</td></tr>`;
    }
  }

  // Enter na busca: número abre direto; texto com 1 resultado só também abre.
  async function abrirPeloNumero() {
    const v = el('orc-busca').value.trim();
    const n = Number(RCM.so(v));
    if (n && /^(orc-?|o-?)?\s*\d+$/i.test(v)) {
      const r = await RCM.q(RCM.sb().from('orcamentos').select('numero').eq('numero', n).limit(1));
      if (r.length) return abrir(n);
      return RCM.toast(`Não existe o orçamento ${n}.`, 'error');
    }
    const linhas = el('orc-lista').querySelectorAll('tr[onclick]');
    if (linhas.length === 1) linhas[0].click();
  }

  function nomeCli(o) { return (o.clientes && o.clientes.nome) || o.cliente_nome || 'CONSUMIDOR FINAL'; }

  function cards(todos) {
    const mes = RCM.hoje().slice(0, 7), mesDe = iso => iso ? RCM.dia(iso).slice(0, 7) : '';
    const soma = l => l.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const rasc = todos.filter(o => o.situacao === 'rascunho');
    const env = todos.filter(o => o.situacao === 'enviado');
    const sem = env.filter(o => o.enviado_em && (Date.now() - new Date(o.enviado_em)) / 864e5 >= 2);
    const apr = todos.filter(o => ['aprovado', 'virou_pedido'].includes(o.situacao) && mesDe(o.atualizado_em) === mes);
    const card = (t, v, s) => `<div style="flex:1;min-width:150px;border:1px solid var(--border,#e5e5e5);border-radius:10px;padding:10px 14px">
      <div style="font-size:12px;color:var(--text-light)">${t}</div><div style="font-size:20px;font-weight:700">${v}</div><div style="font-size:12px;color:var(--text-light)">${s}</div></div>`;
    el('orc-cards').innerHTML = card('Rascunhos', rasc.length, RCM.moeda(soma(rasc))) + card('Enviados', env.length, RCM.moeda(soma(env)))
      + card('Sem resposta (2+ dias)', sem.length, 'lembrar o cliente') + card('Aprovados no mês', apr.length, RCM.moeda(soma(apr)));
  }

  function filtrar(k) { filtro = filtroAntes = k; lista(); }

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

  // cliente: código, quando vem da ficha do cliente (o orçamento já nasce com ele).
  async function novo(cliente) {
    try {
      const r = await RCM.q(RCM.sb().from('orcamentos').insert({ vendedor: await vendedorDoLogin(), ...(cliente ? { cliente } : {}) }).select('numero').single());
      if (cliente) verNumero(r.numero); else abrir(r.numero, true);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // Abre um orçamento a partir de outra aba.
  function verNumero(numero) { atual = Number(numero); navegarPara('orcamentos'); }

  // ── Editor ─────────────────────────────────────────────────────────────────
  async function carregar(numero) {
    const o = await RCM.q(RCM.sb().from('orcamentos').select('*').eq('numero', numero).single());
    const itens = await RCM.q(RCM.sb().from('orcamento_itens').select('*').eq('orcamento', numero).order('ordem').order('id'));
    const cli = o.cliente ? await RCM.q(RCM.sb().from('clientes').select('*').eq('codigo', o.cliente).single()) : null;
    const prods = [...new Set(itens.map(i => i.produto))];
    const cores = prods.length ? await RCM.q(RCM.sb().from('produto_cores').select('id, produto, cor, padrao').in('produto', prods).eq('ativo', true).order('padrao', { ascending: false })) : [];
    const precos = prods.length ? await RCM.q(RCM.sb().from('produtos').select('codigo, categoria, marca, preco_varejo, preco_atacado, preco_distrib, preco_padrao').in('codigo', prods)) : [];
    // 22/12 (Rodrigo): a marca do item é a do Syndata (consulta syndata_produtos); produto que só existe aqui usa a da ficha.
    const syn = prods.length ? await RCM.q(RCM.sb().from('syndata_produtos').select('codigo, marca').in('codigo', prods)) : [];
    const mSyn = Object.fromEntries(syn.map(s => [s.codigo, s.marca])), mSis = Object.fromEntries(precos.map(p => [p.codigo, p.marca]));
    itens.forEach(i => { i.marca = (mSyn[i.produto] || mSis[i.produto] || '').trim(); });
    const vendedores = (await RCM_FUNC.lista()).filter(f => f.vendedor && f.ativo);
    const fila = (await RCM.fila('orcamento_enviar', [numero]))[String(numero)];
    await transportadoras();
    return { o, itens, cli, cores, precos: Object.fromEntries(precos.map(p => [p.codigo, p])), vendedores, fila };
  }

  // ── Acréscimos, frete e desconto (21/12, Rodrigo: "copie o do Syndata") ─────
  // Como a janela "Acréscimos, Frete e Outras Despesas" do Fechamento do Syndata: acréscimo em % ou em R$, transportadora
  // e valor do frete, e ao lado os Valores Totais. A conta e a regra ficam no banco (ajustes_2112_frete.sql):
  // em % o acréscimo acompanha os itens; em R$ fica fixo.
  let transps = null;    // sugestões da transportadora: fornecedores de transporte + as já usadas em orçamento
  async function transportadoras() {
    if (transps) return transps;
    try {
      const [f, o] = await Promise.all([
        RCM.q(RCM.sb().from('fornecedores_cadastro').select('nome')
          .or('nome.ilike.*transp*,nome.ilike.*logist*,nome.ilike.*cargas*,cnae_descricao.ilike.*transporte rodovi*').limit(300)),
        RCM.q(RCM.sb().from('orcamentos').select('transportadora').not('transportadora', 'is', null).limit(500))]);
      transps = [...new Set([...o.map(x => x.transportadora), ...f.map(x => x.nome)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    } catch (e) { return []; }   // sem sugestões: o campo continua aceitando texto livre
    return transps;
  }

  function quadroAcrescimos(o, dis) {
    const v2 = x => Number(x) ? Number(x).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
    const ti = Number(o.total_itens) || 0, acr = Number(o.acrescimo) || 0;
    const pct = Number(o.acrescimo_pct) || (ti && acr ? Math.round(acr / ti * 10000) / 100 : 0);
    const nota = Number(o.acrescimo_pct) ? 'Em %: muda junto se os itens mudarem.' : (acr ? 'Em R$: fica fixo se os itens mudarem.' : 'Digite em % ou em R$: um calcula o outro.');
    const tot = (n, v, cls) => `<div class="t ${cls || ''}"><span>${n}</span><span>${RCM.moeda(v)}</span></div>`;
    return `
      <div class="acr-quadro">
        <div class="acr-parte"><b>Acréscimos</b>
          <div class="acr-linha">
            <label>Acréscimo (%)<input value="${pct ? pct.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : ''}" inputmode="decimal" placeholder="0" ${dis}
              onchange="RCM_ORC.campo('acrescimo_pct', RCM.num(this.value) || 0)"></label>
            <span class="ou">ou</span>
            <label>Acréscimo (R$)<input value="${v2(acr)}" inputmode="decimal" placeholder="0,00" ${dis}
              onchange="RCM_ORC.campo('acrescimo', RCM.num(this.value) || 0)"></label>
          </div>
          <div class="acr-nota">${nota}</div>
          <div class="acr-linha" style="margin-top:10px">
            <label>Desconto (R$)<input value="${v2(o.desconto)}" inputmode="decimal" placeholder="0,00" ${dis}
              onchange="RCM_ORC.campo('desconto', RCM.num(this.value) || 0)"></label>
          </div>
        </div>
        <div class="acr-parte"><b>Frete</b>
          <div class="acr-linha">
            <label>Transportadora<input class="txt" list="orc-transps" value="${RCM.esc(o.transportadora || '')}" placeholder="opcional" autocomplete="off" ${dis}
              onchange="RCM_ORC.campo('transportadora', this.value.trim() || null)"></label>
          </div>
          <datalist id="orc-transps">${(transps || []).map(t => `<option value="${RCM.esc(t)}">`).join('')}</datalist>
          <div class="acr-linha">
            <label>Valor do frete (R$)<input value="${v2(o.frete)}" inputmode="decimal" placeholder="0,00" ${dis}
              onchange="RCM_ORC.campo('frete', RCM.num(this.value) || 0)"></label>
          </div>
        </div>
        <div class="acr-parte acr-tot"><b>Valores totais</b>
          ${tot('Valor bruto (itens)', ti)}${tot('Frete (+)', o.frete)}${tot('Acréscimos (+)', acr)}${tot('Descontos (−)', o.desconto)}
          ${tot('Valor final', o.total, 'final')}
        </div>
      </div>`;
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
           <button class="btn-secondary" onclick="RCM_FICHA.abrir(${cli.codigo})">ver ficha</button>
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
      // só o preço que existe no cadastro: escolher um que falta era recusado pelo banco (29/12)
      const tipos = p.categoria === 'servico' ? [] : [['atacado', 'atacado'], ['distrib', 'distribuidora']].filter(([k]) => Number(p['preco_' + k]) > 0 || i.tipo_preco === k);
      return `<tr>
        <td style="width:80px"><input type="number" min="1" step="1" value="${Number(i.quantidade)}" style="width:70px" ${dis}
              onchange="RCM_ORC.item(${i.id}, {quantidade: lerQuantidade(this)})"></td>
        <td>${RCM.esc(i.descricao)} <small style="color:var(--text-light)">(${i.produto}${i.marca ? ' · ' + RCM.esc(i.marca) : ''})</small>
          ${cs.length ? `<br><select ${dis} onchange="RCM_ORC.item(${i.id}, {cor: Number(this.value)})">${cs.map(c => `<option value="${c.id}" ${c.id === i.cor ? 'selected' : ''}>${RCM.esc(c.cor)}${c.padrao ? ' (padrão)' : ''}</option>`).join('')}</select>` : ''}
          ${i.aviso ? `<br><span class="badge badge-pendente">${RCM.esc(i.aviso)}</span>` : ''}</td>
        <td style="white-space:nowrap">
          ${tipos.length ? `<select ${dis} onchange="RCM_ORC.item(${i.id}, {tipo_preco: this.value, preco: null})">
             ${tipos.map(([k, n]) => `<option value="${k}" ${i.tipo_preco === k ? 'selected' : ''}>${n}</option>`).join('')}
             ${i.tipo_preco === 'combinado' ? '<option value="combinado" selected>combinado</option>' : ''}
             ${i.tipo_preco === 'padrao' ? '<option value="padrao" selected>padrão</option>' : ''}</select><br>` : ''}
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
      ${travado ? '' : `<input id="orc-item-busca" class="orc-in" placeholder="Busque o item (Produtos ou Syndata): elevador 4t, 809, chave de roda..." autocomplete="off">
      <div id="orc-item-res" class="orc-res"></div>`}
      <div class="table-wrapper" style="margin-top:8px"><table class="data-table">
        <thead><tr><th>Qtd</th><th>Item</th><th>Preço</th><th>Total</th><th></th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="5" class="empty-state">Nenhum item. Busque acima: aparece o que está em Produtos e no Syndata.</td></tr>'}</tbody>
      </table></div>

      ${sec(3, 'Acréscimos, frete e desconto')}
      ${quadroAcrescimos(o, dis)}

      ${sec(4, 'Condições')}
      <div class="form-grid">
        <div class="form-group" style="grid-column:1/-1"><label>Forma de pagamento * (o orçamento não sai sem ela)</label>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">${PAGTOS.map(p => `<button type="button" class="${o.pagamento === p ? 'btn-primary' : 'btn-secondary'}" ${dis} onclick="RCM_ORC.campo('pagamento', '${p}')">${p}</button>`).join('')}</div>
          <input value="${RCM.esc(o.pagamento || '')}" placeholder="ou escreva: boleto 3x · 1.000 no pix + 12x no cartão" ${dis} onchange="RCM_ORC.campo('pagamento', this.value)">
          <div id="orc-pagador"></div>${previa(o)}</div>
        <div class="form-group"><label>Vendedor</label><select ${dis} onchange="RCM_ORC.campo('vendedor', this.value ? Number(this.value) : null)">${vendOpts}</select></div>
        <div class="form-group"><label>WhatsApp do cliente</label>
          <input value="${RCM.esc(RCM.fone(whats))}" placeholder="(62) 9 9999-9999" inputmode="tel" ${dis} onchange="RCM_ORC.campo('whatsapp', RCM.so(this.value) || null)"></div>
        <div class="form-group"><label>Validade</label><input type="date" value="${o.validade || ''}" ${dis} onchange="RCM_ORC.campo('validade', this.value || null)"></div>
        <div class="form-group" style="grid-column:1/-1"><label>Observação</label>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:6px">
            ${[['padrao', 'padrão (entrega)'], ['retirada', 'retirada em Goiânia'], ['nenhuma', 'nenhuma'], ['livre', 'escrever']].map(([k, n]) =>
              `<label><input type="radio" name="orc-obs" ${o.tipo_obs === k ? 'checked' : ''} ${dis} onclick="RCM_ORC.campo('tipo_obs', '${k}')"> ${n}</label>`).join('')}
          </div>
          <!-- 22/12 (Rodrigo: "aumentar o campo de Observações, está ruim pra fazer manualmente"): 8 linhas no mínimo, cresce com o texto -->
          <textarea rows="${linhasObs(o.observacao)}" style="width:100%;min-height:170px;resize:vertical;line-height:1.5;font-size:14px;padding:10px 12px;box-sizing:border-box;${o.tipo_obs === 'livre' && !travado ? '' : 'background:var(--bg-light,#f6f6f6)'}"
            ${o.tipo_obs === 'livre' && !travado ? '' : 'readonly'}
            oninput="this.style.height='auto';this.style.height=Math.max(170,this.scrollHeight+4)+'px'"
            onchange="RCM_ORC.campo('observacao', this.value || null)">${RCM.esc(o.observacao || '')}</textarea></div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:18px 0 30px;padding-top:12px;border-top:1px solid var(--border,#e5e5e5)">
        <button class="btn-secondary" onclick="RCM_ORC.pdf()">Ver PDF / imprimir</button>
        ${o.situacao === 'virou_pedido' && o.pedido ? `<button class="btn-primary" onclick="RCM_PED.ver('${o.pedido}')">Ver o pedido</button>` : ''}
        ${['rascunho', 'enviado', 'aprovado'].includes(o.situacao) && itens.length ? `<button class="btn-success" onclick="RCM_ORC.gerarPedido()">Gerar pedido</button>` : ''}
        ${['rascunho', 'enviado'].includes(o.situacao) ? `<button class="btn-secondary" onclick="RCM_ORC.situacao('aprovado')">Cliente aprovou</button>
          <button class="btn-secondary" onclick="RCM_ORC.situacao('perdido')">Perdido</button>` : ''}
        ${['rascunho', 'enviado', 'perdido', 'aprovado'].includes(o.situacao) && o.situacao !== 'rascunho' ? `<button class="btn-secondary" onclick="RCM_ORC.situacao('rascunho')">Voltar a rascunho</button>` : ''}
        ${o.situacao === 'rascunho' ? `<button class="btn-danger-sm" onclick="RCM_ORC.situacao('cancelado')">Cancelar orçamento</button>` : ''}
        ${o.situacao === 'cancelado' ? `<button class="btn-primary" onclick="RCM_ORC.situacao('rascunho')">Reabrir para alterar</button>` : ''}
        ${PODE_EXCLUIR.includes(o.situacao) ? `<button class="btn-danger-sm" style="margin-left:auto" onclick="RCM_ORC.excluir(${o.numero}, '${o.codigo}')">Excluir orçamento</button>` : ''}
      </div>`;
  }

  function ligar({ o }) {
    if (RCM_FICHA.temBoleto(o.pagamento) && !['virou_pedido', 'cancelado'].includes(o.situacao)) RCM_FICHA.pagador(o.cliente, 'orc-pagador');   // melhoria 247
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

  // Cliente novo direto no orçamento, pela Receita (RCM.clientePorCnpj, o mesmo da OS).
  async function cnpj(forcar) {
    const res = el('orc-cli-res');
    res.innerHTML = '<p class="form-note">Consultando a Receita...</p>';
    try {
      const a = await RCM.clientePorCnpj(el('orc-cli-busca').value, forcar);
      if (a.inativa) { res.innerHTML = RCM.avisoInativa(a.inativa, 'RCM_ORC.cnpj(true)'); return; }
      RCM.toast(a.texto, 'success');
      await escolherCliente(a.codigo);
    } catch (e) { res.innerHTML = `<p class="form-note">${RCM.esc(e.message)}</p>`; }
  }

  let buscaN = 0;
  async function buscarItem(texto) {  // catálogo e, embaixo, o que só está no Syndata (um clique puxa, conferindo antes)
    const res = el('orc-item-res'), n = ++buscaN, t = texto.trim();
    if (!t) { res.innerHTML = ''; return; }
    try {
      const [l, falta] = await Promise.all([RCM.q(RCM.sb().rpc('buscar_produtos', { texto: t, limite: 8, cat: null })), RCM_CATALOGO.noSyndata(t, 5)]);
      if (n !== buscaN || !res.isConnected) return;
      res.innerHTML = l.map(p => `<div style="padding:6px 4px;border-bottom:1px solid var(--border,#eee);cursor:pointer;${p.ativo ? '' : 'opacity:.55'}" onclick="RCM_ORC.addItem(${p.codigo})">
          <strong>${p.codigo}</strong> · ${RCM.esc(p.nome)} · <strong>${p.preco_padrao == null ? 'sem preço' : RCM.moeda(p.preco_padrao)}</strong></div>`).join('')
        || (falta.length ? '' : '<p class="form-note">Não achei em Produtos nem no Syndata. <a href="#" onclick="RCM_CATALOGO.criar(document.getElementById(\'orc-item-busca\').value, RCM_ORC.addItem); return false"><strong>Cadastrar agora</strong></a></p>');
      res.innerHTML += RCM_CATALOGO.htmlSyndata(falta, 'RCM_ORC.addItem');
    } catch (e) { res.innerHTML = `<p class="form-note">Erro: ${RCM.esc(e.message)}</p>`; }
  }

  // Item sem preço no cadastro: o banco não aceita sem valor (preparar_item_orcamento), então a tela pergunta antes (29/12).
  // Vale só para este orçamento, como preço combinado; o cadastro não muda. Devolve {} (tem preço), { preco } ou null (desistiu).
  async function precoQueFalta(produto) {
    const p = await RCM.q(RCM.sb().from('produtos').select('nome, categoria, preco_atacado, preco_distrib, preco_padrao').eq('codigo', produto).single());
    if (p.preco_padrao != null || (p.categoria !== 'servico' && (Number(p.preco_atacado) > 0 || Number(p.preco_distrib) > 0))) return {};
    const dito = prompt(`${p.nome} está sem preço no cadastro.\nQual o valor neste orçamento? (R$)`);
    if (dito === null) return null;
    const preco = RCM.num(dito);
    if (!(preco > 0)) throw new Error('Para pôr esse item, digite o valor dele.');
    return { preco };
  }

  async function addItem(produto) {
    try {
      const valor = await precoQueFalta(produto);
      if (!valor) return;
      const n = await RCM.q(RCM.sb().from('orcamento_itens').select('id', { count: 'exact', head: false }).eq('orcamento', atual));
      await RCM.q(RCM.sb().from('orcamento_itens').insert({ orcamento: atual, produto, quantidade: 1, ordem: n.length + 1, ...valor }));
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
    if (nome === 'pagamento') extra = { ...(extra || {}), pagamento_datas: null };  // texto novo, parcelas novas: as datas mudadas à mão não valem mais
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

  // O pedido nasce do orçamento (js/pedidos.js; a regra está no banco: orcamento_vira_pedido).
  async function gerarPedido() {
    try {
      const { o } = await carregar(atual);
      if (!(o.pagamento || '').trim()) throw new Error('Falta a forma de pagamento (campo em Condições).');
      if (!(Number(o.total) > 0)) throw new Error('O orçamento está com o total zerado.');
      if (!o.vendedor && !confirm('O orçamento está sem vendedor: o pedido não vai para o Syndata sem ele. Gerar mesmo assim?')) return;
      RCM_PED.gerar(o.numero, o.total);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // Excluir: só rascunho ou cancelado (o banco confere). A cópia fica no histórico do banco.
  async function excluir(numero, codigo) {
    if (!confirm(`Excluir o orçamento ${codigo}? Ele some da lista e o número não volta.`)) return;
    try {
      await RCM.q(RCM.sb().from('orcamentos').delete().eq('numero', numero));
      RCM.toast(`Orçamento ${codigo} excluído.`, 'success');
    } catch (e) { RCM.toast(e.message, 'error'); }
    lista();
  }

  // Data de uma parcela mudada à mão. Vazio = volta a data calculada.
  async function dataPg(chave, valor) {
    try {
      const o = await RCM.q(RCM.sb().from('orcamentos').select('pagamento_datas').eq('numero', atual).single());
      const d = { ...(o.pagamento_datas || {}) };
      if (valor) d[chave] = valor; else delete d[chave];
      await RCM.q(RCM.sb().from('orcamentos').update({ pagamento_datas: Object.keys(d).length ? d : null }).eq('numero', atual));
    } catch (e) { RCM.toast(e.message, 'error'); }
    abrir(atual);
  }

  // O pagamento escrito vira parcelas (js/pagamento.js), contadas da data do orçamento.
  function diaDe(o) { const d = new Date(o.criado_em); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }

  function parcelas(o) {
    const dia = diaDe(o);
    return { html: RCM_PAGTO.html(o.pagamento, o.total, dia, o.pagamento_datas), aviso: RCM_PAGTO.ler(o.pagamento, o.total, dia).aviso };
  }

  function previa(o) {
    if (!(o.pagamento || '').trim() || !(Number(o.total) > 0)) return '';
    const p = parcelas(o), travado = ['virou_pedido', 'cancelado'].includes(o.situacao);
    const campos = RCM_PAGTO.campos(o.pagamento, o.total, diaDe(o), o.pagamento_datas, 'RCM_ORC.dataPg', travado);
    return `<div class="pg-previa">${p.html}</div>${p.aviso ? `<small style="color:#b45309">${RCM.esc(p.aviso)}</small>` : ''}
      ${campos ? `<div class="pg-datas"><small>Datas do pagamento (mude a que precisar):</small>${campos}</div>` : ''}`;
  }

  function validadeTxt(o) {
    if (!o.validade) return '';
    const dias = Math.round((new Date(o.validade + 'T12:00') - new Date(diaDe(o) + 'T12:00')) / 864e5);
    const ate = new Date(o.validade + 'T12:00').toLocaleDateString('pt-BR');
    return dias > 1 ? `Orçamento válido por ${dias} dias, até ${ate}.` : `Orçamento válido até ${ate}.`;
  }

  // Linhas do campo Observação: 8 no mínimo; texto maior abre já do tamanho dele (cerca de 90 letras por linha).
  function linhasObs(txt) {
    const n = String(txt || '').split('\n').reduce((s, l) => s + Math.max(1, Math.ceil(l.length / 90)), 0);
    return Math.min(30, Math.max(8, n + 1));
  }

  // ── PDF (o mesmo modelo do robô) ─────────────────────────────────────────────
  function dadosPdf({ o, itens, cli, vendedores }) {
    const c = cli || {};
    const br = iso => iso ? new Date(String(iso).length > 10 ? iso : iso + 'T12:00').toLocaleDateString('pt-BR') : '';  // com hora = instante: o dia daqui
    const end = [[c.logradouro, c.numero].filter(Boolean).join(', '), c.bairro, [c.cidade, c.uf].filter(Boolean).join('/')].filter(Boolean).join(' – ');
    let doc = RCM.doc(c.documento);
    doc = doc ? (RCM.so(c.documento).length === 14 ? 'CNPJ ' : 'CPF ') + doc : '';
    if (doc && c.ie && doc.startsWith('CNPJ')) doc += ' · IE ' + c.ie;
    const ti = Number(o.total_itens) || 0, acr = Number(o.acrescimo) || 0, des = Number(o.desconto) || 0, fr = Number(o.frete) || 0;
    const q = v => { v = Number(v); return Number.isInteger(v) ? String(v) : v.toLocaleString('pt-BR'); };
    return {
      codigo: o.codigo, cliente_nome: c.nome || o.cliente_nome || 'CONSUMIDOR FINAL', cliente_doc: doc, cliente_end: end,
      cliente_fone: RCM.fone(c.celular) || RCM.fone(c.telefone) || RCM.fone(o.whatsapp),
      data: br(o.criado_em), validade: br(o.validade), validade_txt: validadeTxt(o),
      itens: itens.map(i => ({ qtd: q(i.quantidade), cod: String(i.produto), descricao: i.descricao, marca: i.marca || '', unit: RCM.moeda(i.preco), total: RCM.moeda(i.total) })),
      total_itens: RCM.moeda(ti), acrescimo: RCM.moeda(acr),
      desconto: RCM.moeda(des), frete: RCM.moeda(fr), total_geral: RCM.moeda(o.total),
      cls_sub: (acr || des || fr) ? '' : 'vazio', cls_acr: acr ? '' : 'vazio', cls_desc: des ? '' : 'vazio', cls_frete: fr ? '' : 'vazio',
      pagamento_html: parcelas(o).html, entrega: 'Retirada em Goiânia', cls_entrega: o.tipo_obs === 'retirada' ? '' : 'vazio',
      observacao: o.observacao || '', cls_obs: o.observacao ? '' : 'vazio',
      vendedor: (vendedores.find(f => f.id === o.vendedor) || {}).nome || 'RCM Distribuidora',
    };
  }

  async function pdf() {
    const janela = window.open('', '_blank');  // abre já no clique (o navegador não bloqueia)
    if (!janela) return RCM.toast('O navegador bloqueou a janela do PDF. Libere os pop-ups deste site.', 'error');
    try {
      const [d, modelo] = await Promise.all([carregar(atual), RCM.modelo('orcamento')]);
      janela.document.open();
      janela.document.write(RCM.preencher(modelo, dadosPdf(d)));
      janela.document.close();   // abre como folha A4; quem quer papel clica em "Imprimir ou salvar em PDF" lá em cima
    } catch (e) { janela.close(); RCM.toast(e.message, 'error'); }
  }

  window.RCM_PAGINAS['orcamentos'] = pagina;
  async function html() {  // o HTML do PDF sem abrir janela (teste e conferência)
    return RCM.preencher(await RCM.modelo('orcamento'), dadosPdf(await carregar(atual)));
  }

  window.RCM_ORC = { cnpj, html, lista, filtrar, novo, verNumero, abrir, trocarCliente, escolherCliente, addItem, item, tirar, campo, situacao, gerarPedido, excluir, dataPg, pdf };
})();
