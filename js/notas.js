// notas.js — aba Notas fiscais (as que emitimos) e a janela "Emitir NF-e" do pedido (24/12/2026).
// A tela só monta, mostra o espelho e PEDE (rpc nf_pedir / nf_cancelar). Quem confere de novo, emite e guarda é o robô
// (RCM/ferramentas/nfe_api/nfe_fila.py). A conta do imposto é uma só para os dois: js/nf_regra.js.
// As notas de compra estão em js/notas_entrada.js. Banco: ../supabase/bloco6_nf.sql.
(function () {
  const el = id => document.getElementById(id);
  const esc = t => RCM.esc(t);
  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const br = v => r2(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const LIMITE_MS = 5 * 60 * 1000;
  const FORMAS = { pix: 'PIX', boleto: 'Boleto', dinheiro: 'Dinheiro', transferencia: 'Transferência', credito: 'Cartão de crédito', link: 'Link de pagamento', debito: 'Cartão de débito', cheque: 'Cheque' };
  const FRETES = { 9: 'Sem frete (o cliente retira)', 0: 'Por nossa conta', 1: 'Por conta do cliente', 3: 'Levamos nós mesmos', 4: 'Cliente busca com transporte dele' };
  const SITUACAO = { pedida: ['na fila', 'badge-pendente'], emitindo: ['emitindo', 'badge-parcial'], autorizada: ['autorizada', 'badge-entregue'], rejeitada: ['não saiu', 'badge-receb-aberto'],
    cancelando: ['cancelando', 'badge-parcial'], cancelada: ['cancelada', 'badge-est-vendido'] };
  let n = null;         // a nota que está sendo montada
  let lista = [];       // aba Emitidas
  let aba = 'emitidas';

  const linha = (a, b) => `<div class="info-item"><span class="info-label">${a}</span><span class="info-value">${b}</span></div>`;
  const aviso = (t, tipo = '') => `<div class="nf-aviso ${tipo}">${t}</div>`;
  const selo = s => { const [t, c] = SITUACAO[s] || [s, '']; return `<span class="badge ${c}">${t}</span>`; };
  const teste = a => Number(a) === 1 ? '' : ' <span class="badge badge-pendente">teste</span>';
  const fechar = '<button class="btn-secondary" onclick="fecharModal()">Fechar</button>';

  async function config() {
    const c = await RCM.q(RCM.sb().from('configuracoes').select('valor').eq('chave', 'nfe').limit(1));
    return { ambiente: 2, precoCbs: 'dentro', ...(c.length ? JSON.parse(c[0].valor) : {}) };
  }

  // Cliente do pedido na nossa ficha: documento primeiro; código só quando não há documento.
  async function clienteDo(p) {
    const c = p.cliente || {}, doc = RCM.so(c.cnpj), cod = Number(RCM.so(c.codigo)) || 0;
    const um = async (col, v) => (await RCM.q(RCM.sb().from('clientes').select('*').eq(col, v).limit(1)))[0] || null;
    if (doc.length === 14 || doc.length === 11) return um('documento', doc);
    return cod ? um(p.origem === 'sistema' ? 'codigo' : 'codigo_syndata', cod) : null;
  }

  // ── No pedido (app.js › verDetalhes) ───────────────────────────────────────
  const botao = p => (p.itens || []).some(i => !i.nfEmitida) ? `<button class="btn-primary" onclick="RCM_NOTAS.emitir('${esc(p.id)}')">Emitir NF-e</button>` : '';
  const numero = p => p.notaFiscal && p.notaFiscal.numero ? ` nº ${esc(p.notaFiscal.numero)}` : '';

  async function emitir(id) {
    const p = Storage.getPedido(id);
    if (!p) return;
    const meu = n = { id, p };
    abrirModal('Emitir NF-e', '<p>Abrindo...</p>', fechar);
    try {
      const codigos = [...new Set((p.itens || []).map(i => String(i.codigo || '')).filter(Boolean))];
      const vazio = Promise.resolve([]);
      const [cfg, cliente, fiscal, servicos, notas] = await Promise.all([config(), clienteDo(p),
        codigos.length ? RCM.q(RCM.sb().from('produto_fiscal').select('*').in('codigo', codigos)) : vazio,
        codigos.length ? RCM.q(RCM.sb().from('produtos').select('codigo, codigo_syndata').eq('categoria', 'servico')) : vazio,
        RCM.q(RCM.sb().from('notas_fiscais').select('id, situacao, numero, ambiente, retorno').eq('pedido', id).order('criado_em', { ascending: false }).limit(10))]);
      if (n !== meu) return;
      const andando = notas.find(x => ['pedida', 'emitindo', 'cancelando'].includes(x.situacao));
      if (andando) return acompanhar(andando.id, andando.situacao === 'cancelando' ? 'nfe_cancelar' : 'nfe_emitir');
      const f = Object.fromEntries(fiscal.map(x => [x.codigo, x]));
      const serv = new Set(servicos.map(s => String(p.origem === 'sistema' ? s.codigo : s.codigo_syndata)));
      const itens = (p.itens || []).map((i, k) => {
        const x = f[String(i.codigo || '')] || {};
        return { k, on: !i.nfEmitida && !serv.has(String(i.codigo)), jaTem: !!i.nfEmitida, servico: serv.has(String(i.codigo)), codigo: String(i.codigo || ''),
          nome: String(i.descricao || '').replace(/^-\s*/, '').trim(), unidade: i.unidade || x.unidade || 'UN', quantidade: Number(i.quantidade) || 0,
          valor_unitario: Number(i.valorUnitario) || 0, valor_total: r2(i.valorTotal), ncm: x.ncm || '', cest: x.cest || '', origem: x.origem ?? '',
          deles: x.ncm_fornecedor || '', fonte: x.fonte || '', conferido: !!x.conferido, mudou: false };
      });
      const soma = r2(itens.reduce((s, i) => s + i.valor_total, 0)), dif = r2(r2(p.valorTotal) - soma);
      const daqui = p.origem === 'sistema';
      const lido = (p.pagamento || '').trim() ? RCM_PAGTO.ler(p.pagamento, p.valorTotal, String(p.data || '').slice(0, 10) || RCM.hoje(), p.pagamentoDatas) : null;
      Object.assign(n, { cfg, c: cliente, itens, dif: daqui ? 0 : dif, frete: daqui ? r2(p.frete) : 0, acrescimo: daqui ? r2(p.acrescimo) : 0,
        desconto: daqui ? r2(p.desconto) : Math.max(0, -dif), opcoes: lido ? lido.opcoes : [], pag: lido && lido.opcoes.length ? 'pedido0' : 'nenhum', vencs: [''],
        modalidade: daqui && r2(p.frete) ? 0 : p.tipoObs === 'retirada' ? 9 : '', transp: p.transportadora || '', transpDoc: '', volumes: '', especie: 'VOLUME', peso: '',
        consumidor: false, obs: '', ultima: notas[0] && notas[0].situacao === 'rejeitada' ? notas[0] : null });
      form();
    } catch (e) { el('modal-body').innerHTML = aviso(`Erro: ${esc(e.message)}`, 'ruim'); }
  }

  // ── Passo 1: preencher ─────────────────────────────────────────────────────
  function form(travas = []) {
    const { c, itens, cfg } = n;
    const voltar = `<button class="btn-secondary" onclick="verDetalhes('${esc(n.id)}')">Voltar ao pedido</button>`;
    if (!c) return abrirModal('Emitir NF-e', '<p>O cliente deste pedido não está no cadastro. Cadastre na aba Clientes, pelo CNPJ, com o mesmo CNPJ do pedido.</p>', voltar);
    const doc = RCM.so(c.documento);
    const falta = [['cep', 'CEP'], ['logradouro', 'rua'], ['bairro', 'bairro'], ['ibge', 'cidade'], ['uf', 'estado'], ['ie_indicador', 'se tem inscrição estadual']].filter(([k]) => !c[k]).map(([, t]) => t);
    const campo = (rotulo, k, extra = '') => `<div class="form-group"><label>${rotulo}</label><input value="${n[k] ? (typeof n[k] === 'number' ? br(n[k]) : esc(n[k])) : ''}" ${extra}></div>`;
    const dinheiro = (rotulo, k) => campo(rotulo, k, `inputmode="decimal" placeholder="0,00" onchange="RCM_NOTAS.valor('${k}', this)"`);
    const texto = (rotulo, k, extra = '') => campo(rotulo, k, `oninput="RCM_NOTAS.campo('${k}', this.value)" ${extra}`);
    const origens = o => '<option value="">escolha</option>' + Object.entries(RCM_NF.ORIGEM).map(([v, t]) => `<option value="${v}" ${String(o) === v ? 'selected' : ''}>${v} · ${t}</option>`).join('');
    const topo = (Number(cfg.ambiente) === 1 ? '' : aviso('<strong>Modo de teste.</strong> A nota vai à SEFAZ de teste, não vale como nota fiscal e não marca o pedido.'))
      + (n.ultima ? aviso(`<strong>O último pedido desta nota não saiu:</strong> ${esc(n.ultima.retorno || '')}`, 'atencao') : '')
      + (travas.length ? aviso(`<strong>Falta acertar:</strong><ul>${travas.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`, 'ruim') : '');
    abrirModal(`Emitir NF-e · pedido ${n.p.numeroPedido || ''}`, `${topo}
      <h3 class="nf-h3">Cliente</h3>
      <div class="nf-cliente"><div><strong>${esc(c.nome)}</strong><br>${esc(RCM.doc(doc))} · ${Number(c.ie_indicador) === 1 ? 'inscrição estadual ' + esc(c.ie || '?') : c.ie_indicador ? 'sem inscrição estadual' : 'inscrição não informada'}
        <br><small>${esc(RCM.endereco(c))}</small></div>
        ${doc.length === 14 ? `<button class="btn-secondary" onclick="RCM_NOTAS.receita(this)">Conferir na Receita</button>` : ''}</div>
      ${falta.length ? aviso(`Falta na ficha do cliente: <strong>${falta.join(', ')}</strong>.`, 'ruim') : ''}
      <h3 class="nf-h3">Itens</h3>
      <div class="table-wrapper"><table class="data-table nf-itens"><thead><tr><th></th><th>Produto</th><th class="nf-num">Qtd.</th><th class="nf-num">Total</th><th>NCM</th><th>Origem</th></tr></thead><tbody>
        ${itens.map(i => `<tr class="${i.on ? '' : 'nf-fora'}">
          <td><input type="checkbox" aria-label="Pôr este item na nota" ${i.on ? 'checked' : ''} ${i.jaTem || i.servico ? 'disabled' : ''} onchange="RCM_NOTAS.item(${i.k}, 'on', this.checked)"></td>
          <td>${esc(i.nome)}<br><small>${esc(i.codigo || 'sem código')}${i.jaTem ? ' · já tem nota' : i.servico ? ' · serviço: vai na NFS-e' : ''}</small></td>
          <td class="nf-num">${i.quantidade.toLocaleString('pt-BR')} ${esc(i.unidade)}</td><td class="nf-num">${br(i.valor_total)}</td>
          <td><input class="nf-ncm" value="${esc(i.ncm)}" inputmode="numeric" maxlength="10" aria-label="NCM" ${i.on ? '' : 'disabled'} onchange="RCM_NOTAS.item(${i.k}, 'ncm', this.value)">
            ${i.on && i.deles && i.deles !== i.ncm ? `<br><small class="nf-alerta">o fornecedor usa ${esc(i.deles)} <a href="#" onclick="RCM_NOTAS.item(${i.k}, 'ncm', '${esc(i.deles)}', true);return false">usar</a></small>` : ''}</td>
          <td><select class="nf-origem" aria-label="Origem" ${i.on ? '' : 'disabled'} onchange="RCM_NOTAS.item(${i.k}, 'origem', this.value)">${origens(i.origem)}</select></td></tr>`).join('')}
      </tbody></table></div>
      <p class="nf-obs">O NCM e a origem que você acertar aqui ficam guardados para as próximas notas. Origem 0 é feito no Brasil; 2 é importado que compramos aqui. Na dúvida, veja a nota de compra dele.</p>
      ${n.dif ? aviso(`O pedido é de ${RCM.moeda(n.p.valorTotal)} e os itens somam ${RCM.moeda(r2(n.p.valorTotal - n.dif))}. Diga abaixo se a diferença é frete, acréscimo ou desconto.`, 'atencao') : ''}
      <div class="form-grid nf-grade">${dinheiro('Frete na nota (R$)', 'frete')}${dinheiro('Acréscimo (R$)', 'acrescimo')}${dinheiro('Desconto (R$)', 'desconto')}
        <div class="form-group"><label>Frete por conta de quem</label><select onchange="RCM_NOTAS.campo('modalidade', this.value)"><option value="">escolha</option>
          ${[9, 0, 1, 3, 4].map(v => `<option value="${v}" ${String(n.modalidade) === String(v) ? 'selected' : ''}>${FRETES[v]}</option>`).join('')}</select></div></div>
      <details class="nf-mais" ${n.transp ? 'open' : ''}><summary>Transportadora e volumes</summary><div class="form-grid nf-grade">
        ${texto('Transportadora', 'transp')}${texto('CNPJ da transportadora', 'transpDoc')}${texto('Quantos volumes', 'volumes', 'inputmode="numeric"')}${texto('Espécie', 'especie')}${texto('Peso total (kg)', 'peso', 'inputmode="decimal"')}</div></details>
      <h3 class="nf-h3">Pagamento na nota</h3>
      <div class="nf-linha"><select aria-label="Forma de pagamento" onchange="RCM_NOTAS.campo('pag', this.value, true)">
          ${n.opcoes.map((o, k) => `<option value="pedido${k}" ${n.pag === 'pedido' + k ? 'selected' : ''}>Do pedido: ${esc(o.map(l => `${l.rotulo} ${br(l.valor)}`).join(' + '))}</option>`).join('')}
          <option value="nenhum" ${n.pag === 'nenhum' ? 'selected' : ''}>Não informar</option>
          ${Object.entries(FORMAS).map(([k, t]) => `<option value="${k}" ${n.pag === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
        ${FORMAS[n.pag] && ['boleto', 'cheque'].includes(n.pag) ? n.vencs.map((v, k) => `<input type="date" aria-label="Vencimento ${k + 1}" value="${v}" onchange="RCM_NOTAS.venc(${k}, this.value)">`).join('') + '<button type="button" class="btn-secondary" onclick="RCM_NOTAS.venc(-1)">&#43; parcela</button>' : ''}</div>
      ${Number(c.ie_indicador) === 1 ? `<label class="nf-check"><input type="checkbox" ${n.consumidor ? 'checked' : ''} onchange="RCM_NOTAS.campo('consumidor', this.checked)"> O cliente avisou que é para uso próprio (consumidor final)</label>` : ''}
      <div class="form-group"><label>Observação da nota</label><input value="${esc(n.obs)}" maxlength="400" oninput="RCM_NOTAS.campo('obs', this.value)"></div>`,
      `${voltar}<button class="btn-primary" onclick="RCM_NOTAS.conferir()">Conferir a nota</button>`, true);
    if (travas.length) el('modal-body').scrollTop = 0;
  }

  function campo(k, v, redesenhar) { n[k] = v; if (redesenhar) form(); }
  function valor(k, campoEl) {
    const v = campoEl.value.trim() ? RCM.num(campoEl.value) : 0;
    if (v == null || v < 0) { RCM.toast('Não entendi o valor. Ex.: 1.250,00', 'error'); campoEl.value = n[k] ? br(n[k]) : ''; return; }
    n[k] = r2(v); campoEl.value = v ? br(v) : '';
  }
  function item(k, c, v, redesenhar) {
    const i = n.itens.find(x => x.k === k);
    i[c] = c === 'ncm' ? RCM.so(v) : v;
    if (c !== 'on') i.mudou = true;
    if (redesenhar || c === 'on') form();
  }
  function venc(k, v) { if (k < 0) { n.vencs.push(''); form(); } else n.vencs[k] = v; }

  // A Receita só preenche o que está vazio; o que for diferente aparece para a pessoa decidir na ficha do cliente.
  async function receita(b) {
    b.disabled = true; b.textContent = 'Buscando...';
    try {
      const f = await RCM.cnpj(n.c.documento), muda = {}, difere = [];
      const nomes = { cep: 'CEP', logradouro: 'rua', numero: 'número', bairro: 'bairro', cidade: 'cidade', uf: 'estado', ibge: 'código da cidade', ie: 'inscrição estadual', ie_indicador: 'indicador da inscrição' };
      const igual = (a, z) => String(a ?? '').replace(/\W/g, '').toUpperCase() === String(z ?? '').replace(/\W/g, '').toUpperCase();
      for (const k of Object.keys(nomes)) {
        if (f[k] == null || f[k] === '') continue;
        if (n.c[k] == null || n.c[k] === '') muda[k] = f[k]; else if (!igual(f[k], n.c[k])) difere.push(`${nomes[k]}: ficha ${n.c[k]}, Receita ${f[k]}`);
      }
      if (f.situacao_receita && !/^ativa/i.test(f.situacao_receita)) difere.unshift(`empresa ${f.situacao_receita} na Receita`);
      if (Object.keys(muda).length) n.c = await RCM.q(RCM.sb().from('clientes').update(muda).eq('codigo', n.c.codigo).select('*').single());
      form();
      const cx = document.querySelector('.nf-cliente');
      if (cx) cx.insertAdjacentHTML('afterend', aviso(difere.length ? `<strong>Diferente da Receita:</strong> ${esc(difere.join(' · '))}. Se a ficha estiver errada, acerte na aba Clientes e abra a nota de novo.`
        : Object.keys(muda).length ? 'Ficha completada pela Receita.' : 'A ficha está igual à Receita.', difere.length ? 'atencao' : 'bom'));
    } catch (e) { RCM.toast(e.message, 'error'); b.disabled = false; b.textContent = 'Conferir na Receita'; }
  }

  function pagamento() {
    if (/^pedido\d$/.test(n.pag)) {
      const op = n.opcoes[Number(n.pag.slice(6))], hoje = RCM.hoje();
      if (op.some(l => !RCM_NF.FORMA[l.forma])) return { pagamentos: [{ forma: 'nenhum' }], parcelas: [] };   // permuta e texto vago: a nota não diz a forma
      return { pagamentos: op.map(l => ({ forma: l.forma, valor: l.valor, prazo: l.datas.some(d => d.data > hoje) })),
        parcelas: op.filter(l => ['boleto', 'cheque'].includes(l.forma)).flatMap(l => l.datas).filter(d => d.data >= hoje).map(d => ({ data: d.data, valor: d.valor })) };
    }
    if (n.pag === 'nenhum') return { pagamentos: [{ forma: 'nenhum' }], parcelas: [] };
    const v = ['boleto', 'cheque'].includes(n.pag) ? n.vencs.filter(Boolean).sort() : [];
    const total = totalPedido(), partes = RCM_NF.ratear(total, v.map(() => 1));
    return { pagamentos: [{ forma: n.pag, valor: total, prazo: v.some(d => d > RCM.hoje()) }], parcelas: v.map((data, k) => ({ data, valor: partes[k] })) };
  }

  const naNota = () => n.itens.filter(i => i.on);
  const totalPedido = () => r2(naNota().reduce((s, i) => s + i.valor_total, 0) + n.frete + n.acrescimo - n.desconto);

  function entrada() {
    const itens = naNota(), peso = RCM.num(n.peso) || undefined, c = n.c;
    const inteiro = itens.length === n.itens.length;
    return { data: RCM.hoje(), ambiente: Number(n.cfg.ambiente), precoCbs: n.cfg.precoCbs, pedido: n.p.numeroPedido, total: inteiro ? r2(n.p.valorTotal) : null,
      cliente: Object.fromEntries(['codigo', 'documento', 'nome', 'ie', 'ie_indicador', 'uf', 'ibge', 'cidade', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'telefone', 'celular', 'email', 'email_nfe'].map(k => [k, c[k] ?? null])),
      itens: itens.map(i => ({ codigo: i.codigo, nome: i.nome, ncm: i.ncm, cest: i.cest, origem: i.origem === '' ? null : Number(i.origem), unidade: i.unidade, quantidade: i.quantidade, valor_unitario: i.valor_unitario, valor_total: i.valor_total, servico: i.servico })),
      frete: n.frete, acrescimo: n.acrescimo, desconto: n.desconto, consumidorFinal: n.consumidor, observacao: n.obs,
      transporte: { modalidade: n.modalidade, nome: n.transp, documento: n.transpDoc, volumes: Number(RCM.so(n.volumes)) || 0, especie: n.especie, pesoBruto: peso, pesoLiquido: peso }, ...pagamento() };
  }

  // ── Passo 2: o espelho ─────────────────────────────────────────────────────
  function conferir() {
    const minhas = [];
    if (!naNota().length) minhas.push('Marque pelo menos um item.');
    if (n.modalidade === '') minhas.push('Diga por conta de quem é o frete.');
    if (n.transpDoc && !RCM_NF.docValido(n.transpDoc)) minhas.push('O CNPJ da transportadora não está certo.');
    if (['boleto', 'cheque'].includes(n.pag) && !n.vencs.some(Boolean)) minhas.push('Ponha o vencimento.');
    const e = entrada(), r = RCM_NF.montar(e);
    if (minhas.length || !r.ok) return form([...minhas, ...(naNota().length ? r.travas : [])]);
    n.entrada = e; n.r = r;
    const t = r.totais, c = n.c, verdade = Number(n.cfg.ambiente) === 1;
    const so = (rotulo, v) => v ? linha(rotulo, RCM.moeda(v)) : '';
    abrirModal('Confira: é assim que a nota vai sair', `
      ${verdade ? '' : aviso('<strong>Modo de teste:</strong> não vale como nota fiscal.')}
      ${r.avisos.map(a => aviso(esc(a), 'atencao')).join('')}
      <div class="modal-info-grid">${linha('Cliente', esc(c.nome))}${linha('CNPJ/CPF', esc(RCM.doc(c.documento)))}${linha('Inscrição estadual', Number(c.ie_indicador) === 1 ? esc(c.ie) : 'não tem')}
        ${linha('Entrega em', esc(`${c.cidade}/${c.uf}`))}${linha('Total da nota', RCM.moeda(t.nota))}${linha('O cliente paga', `<span class="valor-destaque">${RCM.moeda(t.pagar)}</span>`)}</div>
      <div class="table-wrapper"><table class="data-table nf-itens"><thead><tr><th>Produto</th><th>NCM</th><th>Origem</th><th>CFOP</th><th class="nf-num">Qtd.</th><th class="nf-num">Valor</th><th class="nf-num">Base ICMS</th><th class="nf-num">ICMS</th></tr></thead><tbody>
        ${r.itens.map(i => `<tr><td>${esc(i.nome)}<br><small>${esc(i.codigo)}</small></td><td>${i.ncm}</td><td title="${esc(RCM_NF.ORIGEM[i.origem])}">${i.origem}</td><td>${i.cfop}<br><small>CST ${i.cst}</small></td>
          <td class="nf-num">${i.quantidade}</td><td class="nf-num">${br(i.valor)}</td><td class="nf-num">${br(i.bc)}</td><td class="nf-num">${br(i.icms)}<br><small>${br(i.aliq)}%</small></td></tr>`).join('')}</tbody></table></div>
      <h3 class="nf-h3">Impostos e valores</h3>
      <div class="modal-info-grid nf-valores">${so('Produtos', t.produtos)}${so('Frete', t.frete)}${so('Acréscimo', t.outras)}${so('Desconto', t.desconto)}${so('ICMS', t.icms)}${so('ICMS dispensado (benefício de Goiás)', t.desonerado)}
        ${so('DIFAL', t.difal)}${so('Fundo de pobreza', t.fcp)}${so('PIS', t.pis)}${so('COFINS', t.cofins)}${so(n.r.payload.Produtos[0].Imposto.PIS ? 'CBS (só informada)' : 'CBS', t.cbs)}${so(n.r.payload.Produtos[0].Imposto.PIS ? 'IBS (só informado)' : 'IBS', t.ibs)}</div>
      ${r.payload.Cobranca ? `<p class="nf-obs">Parcelas: ${r.payload.Cobranca.Parcelas.map(p => `${RCM.dataBr(p.Vencimento)} ${RCM.moeda(p.Valor)}`).join(' · ')}</p>` : ''}
      <p class="nf-obs">${esc(r.payload.Observacao || '')}</p>`,
      `<button class="btn-secondary" onclick="RCM_NOTAS.corrigir()">Corrigir</button>
       <button id="nf-ok" class="btn-success" onclick="RCM_NOTAS.pedir()">${verdade ? 'Emitir a nota agora' : 'Emitir nota de teste'}</button>`, true);
    el('modal-body').scrollTop = 0;
  }

  async function pedir() {
    const b = el('nf-ok'), rotulo = b.textContent;
    b.disabled = true; b.textContent = 'Pedindo...';
    try {
      const mudados = naNota().filter(i => i.mudou && i.codigo);
      if (mudados.length) {
        const por = ((window.RCM_ENTRAR || {}).usuario || {}).nome || null;
        const linhas = [...new Map(mudados.map(i => [i.codigo, { codigo: i.codigo, nome: i.nome, ncm: i.ncm, cest: i.cest || null, origem: Number(i.origem), unidade: i.unidade, conferido: true, conferido_por: por }])).values()];
        await RCM.q(RCM.sb().from('produto_fiscal').upsert(linhas, { onConflict: 'codigo' }));
      }
      const { itens, totais, avisos } = n.r;
      const id = await RCM.q(RCM.sb().rpc('nf_pedir', { p_pedido: n.id, p_itens: naNota().map(i => i.k), p_entrada: n.entrada, p_resumo: { itens, totais, avisos } }));
      acompanhar(id, 'nfe_emitir');
    } catch (e) { b.disabled = false; b.textContent = rotulo; RCM.toast(e.message, 'error'); }
  }

  // ── Passo 3: o robô ────────────────────────────────────────────────────────
  async function acompanhar(id, tipo) {
    const meu = n = { ...(n || {}), nota: id };
    const cancela = tipo === 'nfe_cancelar';
    abrirModal(cancela ? 'Cancelar NF-e' : 'Emitir NF-e', '<div id="nf-andamento" class="nf-andamento" role="status">Pedido feito. Esperando o robô...</div><p class="nf-obs" id="nf-pode-fechar">Pode fechar: o robô continua, e o resultado fica na aba Notas fiscais.</p>', fechar);
    const t0 = Date.now();
    while (Date.now() - t0 < LIMITE_MS) {
      let l, x;
      try {
        l = (await RCM.q(RCM.sb().from('fila').select('id, situacao, resultado').eq('tipo', tipo).eq('ref', id).order('id', { ascending: false }).limit(1)))[0];
        x = await RCM.q(RCM.sb().from('notas_fiscais').select('*').eq('id', id).single());
      } catch (e) { l = null; }
      const a = el('nf-andamento');
      if (!a || n !== meu || el('modal-overlay').style.display === 'none') return;
      if (l && ['feito', 'erro', 'manual', 'cancelado'].includes(l.situacao)) {
        const certo = l.situacao === 'feito';
        el('nf-pode-fechar').remove();
        a.innerHTML = aviso(esc(l.resultado || (certo ? 'Pronto.' : 'Não saiu.')), !certo ? 'ruim' : /CONFIRA/.test(l.resultado || '') ? 'atencao' : 'bom');
        el('modal-footer').innerHTML = fechar + (certo && !cancela && x.chave ? `<button class="btn-primary" onclick="RCM_NOTAS.danfe('${x.chave}')">Ver o DANFE</button>` : '')
          + (!certo && !cancela && x.pedido ? `<button class="btn-primary" onclick="RCM_NOTAS.emitir('${esc(x.pedido)}')">Corrigir e tentar de novo</button>` : '');
        if (el('page-notas').classList.contains('active')) carregar();
        return;
      }
      if (l && l.situacao === 'fazendo') { a.textContent = cancela ? 'O robô está cancelando na SEFAZ...' : 'O robô está conferindo e emitindo (até 1 minuto)...'; el('modal-footer').innerHTML = fechar; }
      else if (l && Date.now() - t0 > 90 * 1000) a.textContent = 'O robô ainda não pegou o pedido. O PC da RCM está ligado e com internet?';
      if (l && l.situacao === 'pendente' && !el('nf-desistir')) el('modal-footer').innerHTML = fechar + `<button id="nf-desistir" class="btn-danger" onclick="RCM_NOTAS.desistir(${l.id})">Desistir</button>`;
      await new Promise(ok => setTimeout(ok, 2500));
    }
    const a = el('nf-andamento');
    if (a && n === meu) a.textContent = 'Está demorando mais que o normal. O robô continua; veja o resultado na aba Notas fiscais.';
  }

  async function desistir(filaId) {
    try {
      const r = await RCM.q(RCM.sb().from('fila').update({ situacao: 'cancelado', resultado: 'Desistiram antes de enviar.' }).eq('id', filaId).eq('situacao', 'pendente').select('id'));
      if (!r.length) RCM.toast('Tarde demais: o robô já pegou.', 'error');
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // ── A aba ──────────────────────────────────────────────────────────────────
  async function pagina() {
    const pg = el('page-notas');
    if (!pg.dataset.montada) {
      pg.dataset.montada = '1';
      pg.innerHTML = `
        <div class="page-header"><h1>Notas fiscais</h1><div class="nf-linha" id="nf-acoes"></div></div>
        <div class="nf-abas" role="tablist"><button role="tab" data-nf="emitidas" onclick="RCM_NOTAS.trocar('emitidas')">Emitidas</button><button role="tab" data-nf="compras" onclick="RCM_NOTAS.trocar('compras')">Compras <span id="nf-novas"></span></button></div>
        <div id="nf-corpo"></div>`;
    }
    trocar(aba);
    RCM_ENTRADA.contar();
  }

  function trocar(qual) {
    aba = qual;
    document.querySelectorAll('[data-nf]').forEach(b => { b.classList.toggle('ativa', b.dataset.nf === qual); b.setAttribute('aria-selected', b.dataset.nf === qual); });
    if (qual === 'compras') return RCM_ENTRADA.montar();
    el('nf-acoes').innerHTML = `<button class="btn-primary" onclick="navegarPara('pedidos');RCM.toast('Abra o pedido e clique em Emitir NF-e.', 'info')">&#43; Emitir NF-e</button>`;
    el('nf-corpo').innerHTML = `<div class="filters-bar"><input type="month" id="nf-mes" aria-label="Mês" value="${RCM.hoje().slice(0, 7)}"><input type="text" id="nf-busca" class="search-input" placeholder="Cliente, número ou pedido" autocomplete="off">
        <label class="nf-check"><input type="checkbox" id="nf-testes" checked> Mostrar notas de teste</label></div>
      <div id="nf-info" class="nf-obs"></div>
      <div class="table-wrapper"><table class="data-table"><thead><tr><th>Nota</th><th>Data</th><th>Cliente</th><th>Pedido</th><th class="nf-num">Valor</th><th>Situação</th><th></th></tr></thead><tbody id="nf-lista"><tr><td colspan="7">Carregando...</td></tr></tbody></table></div>`;
    el('nf-mes').addEventListener('change', carregar);
    el('nf-busca').addEventListener('input', RCM.esperar(mostrar, 150));
    el('nf-testes').addEventListener('change', mostrar);
    carregar();
  }

  async function carregar() {
    if (aba !== 'emitidas' || !el('nf-lista')) return;
    const mes = el('nf-mes').value;
    try {
      let q = RCM.sb().from('notas_fiscais').select('id, ambiente, situacao, serie, numero, chave, pedido, pedido_numero, cliente_nome, valor, retorno, emitida_em, criado_em, criado_por').order('criado_em', { ascending: false }).limit(500);
      if (mes) { const [a, m] = mes.split('-').map(Number); q = q.gte('criado_em', new Date(a, m - 1, 1).toISOString()).lt('criado_em', new Date(a, m, 1).toISOString()); }
      lista = await RCM.q(q);
      mostrar();
    } catch (e) { el('nf-lista').innerHTML = `<tr><td colspan="7">Erro: ${esc(e.message)}</td></tr>`; }
  }

  function mostrar() {
    const limpo = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const b = limpo(el('nf-busca').value), testes = el('nf-testes').checked;
    const l = lista.filter(x => (testes || x.ambiente === 1) && (!b || limpo(`${x.cliente_nome} ${x.numero || ''} ${x.pedido_numero || ''}`).includes(b)));
    const boas = l.filter(x => x.situacao === 'autorizada' && x.ambiente === 1);
    el('nf-info').textContent = boas.length ? `${boas.length} nota(s) valendo, ${RCM.moeda(boas.reduce((s, x) => s + Number(x.valor), 0))}.` : '';
    el('nf-lista').innerHTML = l.length ? l.map(x => {
      const cancelavel = x.situacao === 'autorizada' && Date.now() - new Date(x.emitida_em) < 24 * 36e5;
      return `<tr><td><strong>${x.numero || '-'}</strong>${x.serie ? `<br><small>série ${x.serie}</small>` : ''}</td><td>${RCM.dataHora(x.emitida_em || x.criado_em)}</td><td>${esc(x.cliente_nome)}</td>
        <td>${x.pedido ? `<a href="#" onclick="RCM_PED.ver('${esc(x.pedido)}');return false">${esc(x.pedido_numero || 'ver')}</a>` : '-'}</td><td class="nf-num">${br(x.valor)}</td>
        <td>${selo(x.situacao)}${teste(x.ambiente)}${x.situacao === 'rejeitada' ? `<br><small>${esc(x.retorno || '')}</small>` : ''}</td>
        <td><div class="nf-linha">${x.chave ? `<button class="btn-secondary nf-peq" onclick="RCM_NOTAS.danfe('${x.chave}')">DANFE</button><button class="btn-secondary nf-peq" onclick="RCM_NOTAS.xml('${x.chave}')">XML</button>` : ''}
          ${cancelavel ? `<button class="btn-danger nf-peq" onclick="RCM_NOTAS.cancelar('${x.id}')">Cancelar</button>` : ''}</div></td></tr>`;
    }).join('') : '<tr><td colspan="7" class="empty-state">Nenhuma nota neste mês. Para emitir, abra o pedido e clique em Emitir NF-e.</td></tr>';
  }

  // ── Arquivos ───────────────────────────────────────────────────────────────
  async function arquivo(chave, qual) {
    const r = await RCM.q(RCM.sb().from('notas_arquivos').select(qual).eq('chave', chave).limit(1));
    if (!r.length || !r[0][qual]) throw new Error(qual === 'xml' ? 'O XML desta nota ainda não chegou.' : 'O DANFE desta nota ainda não chegou.');
    return r[0][qual];
  }
  async function danfe(chave) {
    const w = window.open('', '_blank');   // aberta já no clique, senão o navegador bloqueia
    try {
      const bytes = Uint8Array.from(atob(await arquivo(chave, 'danfe')), c => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      if (w) w.location = url; else location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 6e4);
    } catch (e) { if (w) w.close(); RCM.toast(e.message, 'error'); }
  }
  async function xml(chave) {
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([await arquivo(chave, 'xml')], { type: 'application/xml' }));
      a.download = `${chave}-nfe.xml`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // ── Cancelar ───────────────────────────────────────────────────────────────
  function cancelar(id) {
    const x = lista.find(i => i.id === id);
    if (!x) return;
    n = { cancelar: x };
    abrirModal(`Cancelar a NF-e ${x.numero}`, `${aviso(`<strong>${esc(x.cliente_nome)}, ${RCM.moeda(x.valor)}.</strong> Cancelar não tem volta. Só vale se a mercadoria ainda não saiu, e até 24 horas depois da emissão.`, 'atencao')}
      <div class="form-group"><label for="nf-motivo">Por que está cancelando? (vai para a SEFAZ, 15 letras ou mais)</label><input id="nf-motivo" maxlength="250" placeholder="Ex.: cliente desistiu da compra"></div>`,
      `<button class="btn-secondary" onclick="fecharModal()">Não cancelar</button><button id="nf-ok" class="btn-danger" onclick="RCM_NOTAS.confirmarCancelar('${id}')">Cancelar a nota</button>`);
    el('nf-motivo').focus();
  }
  async function confirmarCancelar(id) {
    const motivo = el('nf-motivo').value.trim(), b = el('nf-ok');
    if (motivo.length < 15) return RCM.toast('Escreva o motivo com 15 letras ou mais.', 'error');
    b.disabled = true;
    try { await RCM.q(RCM.sb().rpc('nf_cancelar', { p_id: id, p_motivo: motivo })); acompanhar(id, 'nfe_cancelar'); }
    catch (e) { b.disabled = false; RCM.toast(e.message, 'error'); }
  }

  window.RCM_NOTAS = { botao, numero, emitir, campo, valor, item, venc, receita, conferir, corrigir: () => form(), pedir, desistir, trocar, danfe, xml, cancelar, confirmarCancelar, aviso, linha };
  RCM_PAGINAS['notas'] = pagina;
})();
