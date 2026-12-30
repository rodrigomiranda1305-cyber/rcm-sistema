// pedidos.js — pedido que nasce do orçamento (Bloco 5, 16/12/2026).
// A lista, a entrega, a NF e a baixa continuam no app.js: o pedido daqui tem o mesmo formato dos antigos, com
// origem 'sistema'. Aqui ficam: gerar (rpc orcamento_vira_pedido), PDF, levar ao Syndata (fila pedido_para_syndata,
// robô pedido_fila.py) e informar o número de lá à mão (rpc pedido_no_syndata). As regras estão no bloco5.sql.
// Desde 25/12 (plano 5.4) a OS que nasceu aqui (2001 em diante) vai ao Syndata pela mesma janela e pelo mesmo robô, como pedido de
// venda: fila os_para_syndata e rpc os_no_syndata (ajustes_2512_os.sql). alvo(id) diz se o id é de um pedido ou de uma OS.
(function () {
  const el = id => document.getElementById(id);
  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const br = v => r2(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const FORMAS = { pix: 'PIX', boleto: 'Boleto', credito: 'Cartão de crédito ou link', debito: 'Cartão de débito', dinheiro: 'Dinheiro', permuta: 'Permuta' };
  const CODIGO = { pix: 3, permuta: 4, dinheiro: 5, debito: 7, credito: 8 };  // códigos do Syndata; boleto em N vezes = 11 + N
  const LIMITE_MS = 25 * 60 * 1000;
  // O robô que leva o pedido e a OS ao Syndata fica desligado até o 1º de verdade, com o Rodrigo olhando (ele, 16/12 22h30).
  // Para ligar: true aqui, publicar, e criar o arquivo ~\Lembretes\pedido_fila.ligada (sem ele a fila não pega nada).
  const ROBO_LIGADO = false;
  const filaDe = {};         // id do pedido -> última linha da fila
  let lendoFila = null, filaEm = 0;
  let lv = null;             // janela "Levar ao Syndata"

  const daqui = p => !!p && p.origem === 'sistema';
  const noSyndata = p => (p.syndata || {}).numero;
  const PEDIDO = { tabela: 'pedidos', colecao: 'pedidos', tipo: 'pedido_para_syndata', rpc: 'pedido_no_syndata', chave: 'pedido_id',
                   ver: 'verDetalhes', voltar: 'Voltar ao pedido', artigo: 'o' };
  const OS = { os: true, tabela: 'ordens_servico', colecao: 'ordensServico', tipo: 'os_para_syndata', rpc: 'os_no_syndata', chave: 'os_id',
               ver: 'verDetalhesOS', voltar: 'Voltar à OS', artigo: 'a' };
  const ler = id => Storage.getPedido(id) || Storage.getOrdemServico(id);
  const alvo = id => Storage.getPedido(id) ? PEDIDO : OS;
  const nomeDe = p => p.numeroOS ? `OS ${p.numeroOS}` : p.numeroPedido;
  const abrirDetalhes = id => alvo(id).os ? verDetalhesOS(id) : verDetalhes(id);
  const orc = n => `O-${String(n).padStart(4, '0')}`;

  // ── Selo na lista (ao lado do número) ──────────────────────────────────────
  function selo(p) {
    if (!daqui(p)) return '';
    if (!noSyndata(p) && Date.now() - filaEm > 10000) lerFila();
    return `<br><span class="ped-selo" data-ped="${p.id}">${textoSelo(p)}</span>`;
  }

  // OS pronta, a cobrar ou recebida, com valor e sem o pedido de lá: sem ele não se gera o financeiro.
  const semAprovar = o => ['orcamento', 'cancelado'].includes(o.status);   // OS que o cliente ainda não aprovou não vai ao Syndata
  const osFalta = o => Number(o.valorTotal) > 0 && !semAprovar(o) && (o.status === 'concluido' || ['deve_cobrar', 'recebido'].includes(o.recebimento));

  function textoSelo(p) {
    if (!noSyndata(p)) {
      const l = filaDe[p.id];
      if (!p.numeroOS || (l && ['pendente', 'fazendo', 'erro', 'manual'].includes(l.situacao))) return RCM.seloFila(l);
      return osFalta(p) ? '<span class="badge badge-pendente" title="Ainda não tem pedido no Syndata: sem ele não há financeiro lá">falta no Syndata</span>' : '';
    }
    return `<small style="color:var(--text-light)">${p.numeroOS ? 'Syndata ' + RCM.esc(noSyndata(p)) : RCM.esc(p.numeroSistema)}</small>`
      + (p.syndata.mudouDepois ? ' <span class="badge badge-pendente" title="Alterado aqui depois de gravado no Syndata">diferente do Syndata</span>' : '');
  }

  async function buscarFila(lista) {  // a última linha da fila de quem ainda não foi
    const faltam = lista.filter(p => daqui(p) && !noSyndata(p));
    for (const a of [PEDIDO, OS]) {
      const ids = faltam.filter(p => !!p.numeroOS === !!a.os).map(p => p.id);
      if (ids.length) Object.assign(filaDe, await RCM.fila(a.tipo, ids));
    }
  }

  function lerFila(ms = 200) {
    if (lendoFila) return;
    lendoFila = setTimeout(async () => {
      try {
        await buscarFila([...Storage.getPedidos(), ...Storage.getOrdensServico()]);
      } catch (e) { /* sem internet: o selo fica como estava */ }
      filaEm = Date.now();
      lendoFila = null;
      document.querySelectorAll('.ped-selo').forEach(s => {
        const p = ler(s.dataset.ped);
        if (p) s.innerHTML = textoSelo(p);
      });
      const andando = Object.values(filaDe).some(l => ['pendente', 'fazendo'].includes(l.situacao));
      if (andando && document.querySelector('#page-pedidos.active, #page-assistencia-tecnica.active, #page-os.active')) lerFila(15000);
    }, ms);
  }

  // ── Janela de detalhes (app.js › verDetalhes) ──────────────────────────────
  function info(p) {
    if (!daqui(p)) return '';
    const l = (a, b) => `<div class="info-item"><span class="info-label">${a}</span><span class="info-value">${b}</span></div>`;
    const conta = [['Itens', p.totalItens], ['Acréscimo', p.acrescimo], ['Desconto', -p.desconto], ['Frete', p.frete]].filter(([, v]) => Number(v));
    return `<h3 style="margin:20px 0 10px">Condições</h3>
      <div class="modal-info-grid">
        ${l('Nasceu do', `<a href="#" onclick="RCM_PED.verOrcamento(${Number(p.orcamento)});return false">${orc(p.orcamento)}</a>`)}
        ${l('Vendedor', RCM.esc(p.vendedor || '-'))}${l('Pagamento', RCM.esc(p.pagamento || '-'))}
        ${l('Entrega', p.tipoObs === 'retirada' ? 'Retirada em Goiânia' : 'Entrega programada')}
        ${conta.length > 1 ? conta.map(([n, v]) => l(n, RCM.moeda(v))).join('') : ''}
        ${l('Syndata', `<span id="ped-synd">${textoSyndata(p, filaDe[p.id])}</span>`)}
      </div>
      ${pagamento(p)}
      ${p.observacao ? `<p class="form-note" style="white-space:pre-line">${RCM.esc(p.observacao)}</p>` : ''}`;
  }

  // Parcelas do pedido (js/pagamento.js, contadas da data do pedido) e a data de cada uma, que muda a qualquer hora.
  const diaDe = p => String(p.data || '').slice(0, 10) || RCM.hoje();
  function pagamento(p) {
    if (!(p.pagamento || '').trim() || !(Number(p.valorTotal) > 0)) return '';
    const campos = RCM_PAGTO.campos(p.pagamento, p.valorTotal, diaDe(p), p.pagamentoDatas, `RCM_PED.dataPg.bind(null, '${p.id}')`);
    return `<div class="pg-previa">${RCM_PAGTO.html(p.pagamento, p.valorTotal, diaDe(p), p.pagamentoDatas)}</div>
      ${campos ? `<div class="pg-datas"><small>Datas do pagamento (mude a que precisar):</small>${campos}</div>` : ''}`;
  }

  async function dataPg(id, chave, valor) {
    const p = Storage.getPedido(id);
    if (!p) return;
    const d = { ...(p.pagamentoDatas || {}) };
    if (valor) d[chave] = valor; else delete d[chave];
    p.pagamentoDatas = d;
    try {
      await Storage.savePedido(p);
      RCM.toast('Data do pagamento alterada.', 'success');
    } catch (e) { RCM.toast('Erro ao salvar: ' + e.message, 'error'); }
    verDetalhes(id);
  }

  // Na tela da OS (js/assistencia.js): só para a que nasceu aqui; a 15xx já é de lá.
  function infoOS(o) {
    if (!daqui(o) || semAprovar(o) || !(Number(o.valorTotal) > 0)) return '';
    return `<div class="info-item"><span class="info-label">Syndata</span><span class="info-value"><span id="ped-synd">${textoSyndata(o, filaDe[o.id])}</span></span></div>`;
  }

  function textoSyndata(p, l) {
    const s = p.syndata || {};
    if (p.numeroOS && !s.numero && !(l && l.situacao !== 'cancelado')) return osFalta(p) ? '<span class="badge badge-pendente">falta levar</span>' : 'ainda não foi';
    if (s.numero) {
      return `${p.numeroOS ? 'pedido ' : ''}nº <strong>${RCM.esc(s.numero)}</strong> · ${RCM.dataHora(s.quando)}${s.aMao ? ' (informado à mão)' : ''}`
        + (s.mudouDepois ? '<br><span class="badge badge-pendente">alterado aqui depois: acerte lá também</span>' : '')
        + `<br><small><a href="#" onclick="RCM_PED.informar('${p.id}');return false">${s.mudouDepois ? 'já acertei lá' : 'corrigir o número'}</a></small>`;
    }
    const motivo = l && ['erro', 'manual', 'pendente', 'fazendo'].includes(l.situacao) && l.resultado ? `<br><small>${RCM.esc(l.resultado)}</small>` : '';
    return RCM.seloFila(l) + motivo;
  }

  function botoes(p) {
    if (!daqui(p)) return '';
    return `<button class="btn-secondary" onclick="RCM_PED.pdf('${p.id}')">Ver PDF / imprimir</button>` + botaoSyndata(p);
  }

  function botaoSyndata(p) {
    if (!daqui(p) || noSyndata(p) || (p.numeroOS && semAprovar(p)) || !(Number(p.valorTotal) > 0)) return '';
    return ROBO_LIGADO ? `<button class="btn-primary" onclick="RCM_PED.levar('${p.id}')">Levar ao Syndata</button>`
      : `<button class="${alvo(p.id) === OS ? 'btn-secondary' : 'btn-primary'}" onclick="RCM_PED.informar('${p.id}')">Informar nº do Syndata</button>`;   // na OS o botão do dia a dia é o da etapa
  }

  async function aoAbrir(p) {  // a janela abre na hora; a situação do robô chega logo depois
    if (!daqui(p) || noSyndata(p)) return;
    try { await buscarFila([p]); } catch (e) { return; }
    const s = el('ped-synd');
    if (s && (p.numeroOS || el('modal-overlay').style.display !== 'none')) s.innerHTML = textoSyndata(p, filaDe[p.id]);
  }

  function avisoExcluir(p) {
    if (!daqui(p)) return '';
    if (p.numeroOS) return noSyndata(p) ? `ELA CONTINUA GRAVADA NO SYNDATA (pedido nº ${noSyndata(p)}): cancele lá também.\n` : '';
    return noSyndata(p)
      ? `ELE CONTINUA GRAVADO NO SYNDATA (nº ${noSyndata(p)}): cancele lá também.\nO orçamento ${orc(p.orcamento)} fica cancelado.\n`
      : `O orçamento ${orc(p.orcamento)} volta para aprovado.\n`;
  }

  // Depois de editar: itens + acréscimo - desconto + frete tem de dar o total (é a conta do PDF e do Syndata).
  function acertarConta(p) {
    const itens = r2((p.itens || []).reduce((s, i) => s + (Number(i.valorTotal) || 0), 0));
    let acr = r2(p.acrescimo), des = r2(p.desconto);
    const dif = r2(r2(p.valorTotal) - itens - (acr - des + r2(p.frete)));
    if (itens === r2(p.totalItens) && !dif) return;
    if (dif < 0) des = r2(des - dif);
    else { const tira = Math.min(des, dif); des = r2(des - tira); acr = r2(acr + dif - tira); }
    Object.assign(p, { totalItens: itens, acrescimo: acr, desconto: des, acrescimoPct: itens ? r2(acr / itens * 100) : 0 });
  }

  // ── Orçamento -> pedido ────────────────────────────────────────────────────
  function gerar(num, total) {
    abrirModal(`Gerar pedido do ${orc(num)}`, `
      <p>O orçamento vira pedido, entra na aba Pedidos e na comissão do vendedor. Total: <strong>${RCM.moeda(total)}</strong>.</p>
      <div class="form-grid">
        <div class="form-group"><label>Receber na entrega (R$)</label><input id="gp-receber" inputmode="decimal" placeholder="vazio = nada"></div>
        <div class="form-group"><label>Data da montagem</label><input id="gp-montagem" type="date">
          <small class="form-note">Se já souber. Cria a tarefa de montagem.</small></div>
      </div>`,
      `<button class="btn-secondary" onclick="fecharModal()">Voltar</button>
       <button id="gp-ok" class="btn-success" onclick="RCM_PED.confirmarGerar(${Number(num)})">Gerar pedido</button>`);
  }

  async function confirmarGerar(num) {
    const b = el('gp-ok');
    const txt = el('gp-receber').value.trim(), receber = RCM.num(txt);
    if (txt && receber == null) return RCM.toast('Não entendi o valor a receber. Ex.: 8.000,00', 'error');
    b.disabled = true; b.textContent = 'Gerando...';
    try {
      const id = await RCM.q(RCM.sb().rpc('orcamento_vira_pedido', { num, receber_na_entrega: receber || 0, montagem: el('gp-montagem').value || null }));
      await reler(id, PEDIDO);
      RCM.toast(`Pedido ${Storage.getPedido(id).numeroPedido} gerado.`, 'success');
      navegarPara('pedidos');
      verDetalhes(id);
    } catch (e) { RCM.toast(e.message, 'error'); b.disabled = false; b.textContent = 'Gerar pedido'; }
  }

  async function reler(id, a = alvo(id)) {  // traz do banco para a memória sem esperar o aviso automático
    const r = await RCM.q(RCM.sb().from(a.tabela).select('id, dados').eq('id', id).single());
    Storage._aplicar(a.colecao, r.id, r.dados);
    return ler(id);
  }

  function verOrcamento(num) { fecharModal(); navegarPara('orcamentos'); RCM_ORC.abrir(num); }
  function ver(id) {
    if (!Storage.getPedido(id)) return RCM.toast('O pedido não está na lista. Aperte F5.', 'error');
    navegarPara('pedidos'); verDetalhes(id);
  }
  function novo() {
    navegarPara('orcamentos');
    RCM.toast('O pedido nasce do orçamento: abra um (ou crie) e clique em Gerar pedido.', 'info');
  }

  // ── Levar ao Syndata ───────────────────────────────────────────────────────
  // O Syndata só fecha o pedido com as formas de pagamento somando o total. A janela já vem preenchida pelo texto do
  // pedido. (A mesma leitura do texto está em pedido_fila.py › formas_do_texto, para o terminal.)
  function formasDoTexto(texto, total) {
    const t = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    // quantos prazos o texto tem (tirando valores e porcentagens): "30, 60 e 90 dias" não é 1x
    const prazos = (t.replace(/r\$\s*\d+|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+,\d{2}|\d{4,}|\d{1,3}\s*%/g, ' ').match(/\b\d{2,3}\b/g) || []).length;
    const l = [];
    for (const x of t.split(/\s*\+\s*|\s+e\s+|;\s*|,\s+/)) {
      const k = /pix/.test(x) ? 'pix' : /boleto/.test(x) ? 'boleto' : /debito/.test(x) ? 'debito' : /cartao|credito|link/.test(x) ? 'credito'
        : /dinheiro|especie/.test(x) ? 'dinheiro' : /permuta/.test(x) ? 'permuta' : '';
      const vezes = /(\d{1,2})\s*(?:x|vezes|parcelas)/.exec(x), dias = /\b\d{2,3}(?:(?:\s*[\/-]\s*|\s+)\d{2,3})+\b/.exec(x);
      const n = k !== 'boleto' ? null : vezes ? Number(vezes[1]) : dias ? dias[0].match(/\d+/g).length : prazos === 1 && /\b\d{2,3}\s*(?:dias|d\b)/.test(x) ? 1 : null;
      const pct = /(\d{1,3})\s*%/.exec(x), rs = /(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+,\d{2}|\d{4,})/.exec(x) || /r\$\s*(\d+)/.exec(x);
      const valor = pct ? r2(total * Number(pct[1]) / 100) : rs ? RCM.num(rs[1].replace(/\./g, '')) : null;
      if (k || valor || /entrada|sinal/.test(x)) l.push({ k, n, valor });
    }
    if (!l.length) l.push({ k: '', n: null, valor: null });
    l[l.length - 1].valor = null;  // a última fica com o restante
    return l;
  }

  async function levar(id) {
    abrirModal('Levar ao Syndata', '<p class="form-note">Abrindo...</p>', '<button class="btn-secondary" onclick="fecharModal()">Fechar</button>');
    try {
      const p = await reler(id);
      if (noSyndata(p)) return abrirDetalhes(id);
      const ult = (await RCM.q(RCM.sb().from('fila').select('id, situacao, resultado').eq('tipo', alvo(id).tipo).eq('ref', id)
        .order('id', { ascending: false }).limit(1)))[0];
      if (ult && ['pendente', 'fazendo'].includes(ult.situacao)) return acompanhar(id, ult.id, ult.situacao);
      const cod = Number((p.cliente || {}).codigo) || null;
      const cli = cod ? await RCM.q(RCM.sb().from('clientes').select('nome, documento, codigo_syndata').eq('codigo', cod).maybeSingle()) : null;
      lv = { id, p, cli, ult, linhas: formasDoTexto(p.pagamento, r2(p.valorTotal)) };
      formLevar();
    } catch (e) { el('modal-body').innerHTML = `<p class="form-note">Erro: ${RCM.esc(e.message)}</p>`; }
  }

  function resto() { return r2(r2(lv.p.valorTotal) - lv.linhas.slice(0, -1).reduce((s, l) => s + (Number(l.valor) || 0), 0)); }

  function formLevar() {
    const { p, cli, ult, linhas, id } = lv;
    const a = alvo(id), semValor = a.os ? (p.itens || []).filter(i => !r2(i.valorTotal)) : [];
    const caixa = (cor, fundo, t) => `<div style="border-left:4px solid ${cor};background:${fundo};padding:10px 12px;margin-bottom:12px">${t}</div>`;
    const avisos = [];
    if (ult && ['erro', 'manual'].includes(ult.situacao)) avisos.push(caixa('#d97706', '#fff8e6', `<strong>Da última vez não foi:</strong> ${RCM.esc(ult.resultado || '')}`));
    if (cli && !cli.codigo_syndata) avisos.push(caixa('#d97706', '#fff8e6', 'Este cliente ainda não está no Syndata. O robô cadastra o cliente primeiro e depois leva o pedido.'));
    if (semValor.length) avisos.push(caixa('#d97706', '#fff8e6', `Sem valor, não vai: ${semValor.map(i => RCM.esc(i.descricao)).join(', ')}. (O Syndata não aceita item zerado.)`));
    if (!a.os && !p.vendedor) avisos.push(caixa('#dc2626', '#fef2f2', 'O pedido está sem vendedor, e o Syndata exige um. Exclua o pedido, ponha o vendedor no orçamento e gere de novo.'));
    const linha = (l, i) => {
      const ultima = i === linhas.length - 1;
      return `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
        <select class="orc-in" style="flex:2;min-width:170px" onchange="RCM_PED.forma(${i}, 'k', this.value)">
          <option value="">Escolha a forma</option>${Object.entries(FORMAS).map(([k, n]) => `<option value="${k}" ${l.k === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        ${l.k === 'boleto' ? `<select class="orc-in" style="flex:1;min-width:110px" onchange="RCM_PED.forma(${i}, 'n', Number(this.value))"><option value="">parcelas</option>
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<option value="${n}" ${l.n === n ? 'selected' : ''}>${n}x</option>`).join('')}</select>` : ''}
        ${ultima ? `<strong style="flex:1;min-width:120px;text-align:right">${linhas.length > 1 ? 'restante ' : ''}${RCM.moeda(resto())}</strong>`
          : `<input class="orc-in" style="flex:1;min-width:110px" inputmode="decimal" placeholder="valor" value="${l.valor ? br(l.valor) : ''}" onchange="RCM_PED.forma(${i}, 'valor', RCM.num(this.value))">`}
        ${linhas.length > 1 ? `<button class="btn-danger-sm" onclick="RCM_PED.tirarForma(${i})" title="Tirar">&#10005;</button>` : ''}</div>`;
    };
    const ajuste = [['acréscimo', p.acrescimo], ['desconto', p.desconto], ['frete', p.frete]].filter(([, v]) => Number(v)).map(([n, v]) => `${n} ${RCM.moeda(v)}`).join(' · ');
    abrirModal(`Levar ${a.artigo} ${nomeDe(p)} ao Syndata`, `${avisos.join('')}
      <div class="modal-info-grid">
        <div class="info-item"><span class="info-label">Cliente</span><span class="info-value">${RCM.esc(p.cliente.nome)}</span></div>
        <div class="info-item"><span class="info-label">Vendedor</span><span class="info-value">${RCM.esc(a.os ? 'Rodrigo' : p.vendedor || '-')}</span></div>
        <div class="info-item"><span class="info-label">Total</span><span class="info-value valor-destaque">${RCM.moeda(p.valorTotal)}</span></div>
      </div>
      <p style="margin:10px 0">${juntar((p.itens || []).filter(i => !semValor.includes(i))).map(i => `${qtd(i.quantidade)} × ${RCM.esc(i.descricao)} · ${RCM.moeda(i.valorTotal)}`).join('<br>')}${ajuste ? `<br><small>${ajuste}</small>` : ''}</p>
      <h3 style="margin:16px 0 8px">Como o cliente paga</h3>
      ${p.pagamento ? `<p class="form-note">${a.os ? 'Na OS' : 'No pedido'}: ${RCM.esc(p.pagamento)}</p>` : ''}
      ${linhas.map(linha).join('')}
      <button class="btn-secondary" onclick="RCM_PED.maisForma()">&#43; outra forma</button>
      <p class="form-note" style="margin-top:14px">${a.os ? 'Lá ela entra como pedido de venda, com o nº da OS na observação. ' : ''}O robô monta o pedido lá, confere se o total dá ${RCM.moeda(p.valorTotal)} e só então grava. Não gera financeiro, boleto nem nota.
        <br>Já está no Syndata? <a href="#" onclick="RCM_PED.informar('${p.id}');return false">Informar o número de lá</a></p>`,
      `<button class="btn-secondary" onclick="${a.ver}('${p.id}')">${a.voltar}</button>
       ${a.os || p.vendedor ? '<button id="lv-ok" class="btn-success" onclick="RCM_PED.confirmarLevar()">Levar ao Syndata</button>' : ''}`, true);
  }

  function forma(i, campo, valor) {
    lv.linhas[i][campo] = valor || null;
    if (campo === 'k') lv.linhas[i].n = null;
    formLevar();
  }
  function maisForma() { lv.linhas.push({ k: '', n: null, valor: null }); formLevar(); }
  function tirarForma(i) { lv.linhas.splice(i, 1); lv.linhas[lv.linhas.length - 1].valor = null; formLevar(); }

  async function confirmarLevar() {
    const { p, linhas, id } = lv;
    const valores = linhas.map((l, i) => i === linhas.length - 1 ? resto() : r2(l.valor));
    const falta = linhas.some(l => !l.k) ? 'Escolha a forma de pagamento.'
      : linhas.some(l => l.k === 'boleto' && !l.n) ? 'Escolha em quantas vezes é o boleto.'
      : valores.some(v => !(v > 0)) ? 'Os valores das formas precisam ser maiores que zero e somar o total.' : null;
    if (falta) return RCM.toast(falta, 'error');
    const formas = linhas.map((l, i) => ({ codigo: l.k === 'boleto' ? 11 + l.n : CODIGO[l.k], nome: FORMAS[l.k] + (l.n ? ` ${l.n}x` : ''), valor: valores[i] }));
    const b = el('lv-ok');
    b.disabled = true; b.textContent = 'Pedindo...';
    try {
      const f = await RCM.q(RCM.sb().from('fila').insert({ tipo: alvo(id).tipo, ref: id,
        dados: { formas, total: r2(p.valorTotal), nome: p.cliente.nome, pedido: p.numeroSistema || nomeDe(p) } }).select('id').single());
      acompanhar(id, f.id, 'pendente');
    } catch (e) {
      if (/fila_uma_aberta|duplicate/.test(e.message)) return levar(id);  // alguém pediu no mesmo instante: mostra o andamento
      b.disabled = false; b.textContent = 'Levar ao Syndata';
      RCM.toast(e.message, 'error');
    }
  }

  async function acompanhar(id, filaId, situacao) {
    const minha = lv = { id, filaId };
    const p = ler(id), a = alvo(id);
    const rodape = sit => `<button class="btn-secondary" onclick="${a.ver}('${id}')">${a.voltar}</button>`
      + (sit === 'pendente' ? `<button class="btn-danger" onclick="RCM_PED.cancelar('${id}', ${filaId})">Cancelar o envio</button>` : '');
    abrirModal(`Levar ${a.artigo} ${nomeDe(p)} ao Syndata`, `<div id="lv-andamento" style="font-size:16px;padding:10px 0">Pedido feito. Esperando o robô...</div><p class="form-note">Pode fechar: o robô continua. O resultado fica ${a.os ? 'na OS' : 'no pedido'} e na aba Robôs.</p>`, rodape(situacao));
    let antes = situacao;
    for (const t0 = Date.now(); Date.now() - t0 < LIMITE_MS;) {
      await new Promise(ok => setTimeout(ok, 4000));
      const linha = el('lv-andamento');
      if (!linha || lv !== minha || el('modal-overlay').style.display === 'none') return;
      let l;
      try { l = await RCM.q(RCM.sb().from('fila').select('situacao, resultado').eq('id', filaId).single()); } catch (e) { continue; }
      filaDe[id] = l;
      if (l.situacao !== antes) { el('modal-footer').innerHTML = rodape(l.situacao); antes = l.situacao; }
      if (l.situacao === 'fazendo') linha.textContent = l.resultado || 'O robô está montando o pedido no Syndata (uns 5 minutos)...';
      else if (l.situacao === 'pendente') {
        if (l.resultado) linha.textContent = l.resultado;
        else if (Date.now() - t0 > 90 * 1000) linha.textContent = 'O robô ainda não começou. O computador do Rodrigo está ligado e com internet?';
      } else if (l.situacao === 'feito') {
        await reler(id);
        linha.innerHTML = `<strong style="color:#15803d">${RCM.esc(l.resultado || 'Gravado no Syndata.')}</strong>`;
        return;
      } else if (l.situacao === 'cancelado') return abrirDetalhes(id);
      else return levar(id);  // erro ou à mão: volta ao formulário com o motivo em cima
    }
  }

  async function cancelar(id, filaId) {
    try {
      const r = await RCM.q(RCM.sb().from('fila').update({ situacao: 'cancelado', resultado: 'cancelado na tela' }).eq('id', filaId).eq('situacao', 'pendente').select('id'));
      if (!r.length) { RCM.toast('O robô já começou: não dá mais para cancelar.', 'warning'); return levar(id); }
      RCM.toast('Envio cancelado.', 'info');
    } catch (e) { RCM.toast(e.message, 'error'); }
    await aoAbrir(ler(id));
    abrirDetalhes(id);
  }

  async function informar(id) {  // gravado lá à mão; de novo: corrige o número, ou tira o "diferente do Syndata"
    const p = ler(id);
    if (!p) return RCM.toast('Não está mais na lista. Aperte F5.', 'error');
    const a = alvo(id), ja = noSyndata(p);
    const v = prompt(ja ? 'Número do pedido no Syndata. Está certo? Só confirme. Está errado? Corrija:'
      : `Número do PEDIDO no Syndata${a.os ? ' (o do pedido de lá, não o da OS)' : ''}. Só o número:`, ja || '');
    if (v === null) return;
    if (!/^\s*\d{4,6}\s*$/.test(v)) return RCM.toast('Digite só o número do pedido, como 5993.', 'error');
    try {
      await RCM.q(RCM.sb().rpc(a.rpc, { [a.chave]: id, numero_syndata: Number(v) }));
      await reler(id);
      RCM.toast('Número do Syndata gravado.', 'success');
      abrirDetalhes(id);
    } catch (e) { RCM.toast(e.message, 'error'); }
  }

  // ── PDF (modelos/pedido.html; o mesmo do robô pedido_pdf.py) ────────────────
  const qtd = v => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

  function juntar(itens) {  // no banco é uma linha por unidade; no papel, "2 × elevador"
    const m = new Map();
    for (const i of itens || []) {
      const k = [i.codigo, i.cor, i.descricao, r2(i.valorUnitario)].join('|');
      const x = m.get(k);
      if (x) { x.quantidade += Number(i.quantidade) || 0; x.valorTotal = r2(x.valorTotal + (Number(i.valorTotal) || 0)); }
      else m.set(k, { ...i, quantidade: Number(i.quantidade) || 0, valorTotal: r2(i.valorTotal) });
    }
    return [...m.values()];
  }

  function dadosPdf(p, c) {
    c = c || {};
    let doc = RCM.doc(c.documento || p.cliente.cnpj);
    doc = doc ? (RCM.so(doc).length === 14 ? 'CNPJ ' : 'CPF ') + doc : '';
    if (doc.startsWith('CNPJ') && c.ie) doc += ' · IE ' + c.ie;
    const sim = v => Number(v) ? '' : 'vazio';
    return {
      numero: p.numeroPedido, referencia: p.numeroPedido === p.numeroSistema ? '' : p.numeroSistema,
      cliente_nome: p.cliente.nome || c.nome || '', cliente_doc: doc, cliente_end: RCM.endereco(c) || p.cidade || '',
      cliente_fone: RCM.fone(c.celular) || RCM.fone(c.telefone),
      data: RCM.dataBr(p.data), pagamento_html: RCM_PAGTO.html(p.pagamento, p.valorTotal, diaDe(p), p.pagamentoDatas), entrega: p.tipoObs === 'retirada' ? 'Retirada em Goiânia' : 'Entrega programada',
      receber: RCM.moeda(p.recebimentoEntrega), cls_receber: sim(p.recebimentoEntrega),
      itens: juntar(p.itens).map(i => ({ qtd: qtd(i.quantidade), cod: String(i.codigo || ''), descricao: i.descricao, unit: RCM.moeda(i.valorUnitario), total: RCM.moeda(i.valorTotal) })),
      total_itens: RCM.moeda(p.totalItens), acrescimo: RCM.moeda(p.acrescimo), desconto: RCM.moeda(p.desconto), frete: RCM.moeda(p.frete), total_geral: RCM.moeda(p.valorTotal),
      cls_sub: Number(p.acrescimo) || Number(p.desconto) || Number(p.frete) ? '' : 'vazio', cls_acr: sim(p.acrescimo), cls_desc: sim(p.desconto), cls_frete: sim(p.frete),
      observacao: p.observacao || '', cls_obs: p.observacao ? '' : 'vazio', vendedor: p.vendedor || 'RCM Distribuidora',
    };
  }

  async function html(id) {
    const p = Storage.getPedido(id);
    const cod = Number(p.cliente.codigo) || null;
    const [c, modelo] = await Promise.all([cod ? RCM.q(RCM.sb().from('clientes').select('*').eq('codigo', cod).maybeSingle()) : null, RCM.modelo('pedido')]);
    return RCM.preencher(modelo, dadosPdf(p, c));
  }

  async function pdf(id) {
    const janela = window.open('', '_blank');  // abre já no clique (o navegador não bloqueia)
    if (!janela) return RCM.toast('O navegador bloqueou a janela do PDF. Libere os pop-ups deste site.', 'error');
    try {
      const doc = await html(id);
      janela.document.open();
      janela.document.write(doc);
      janela.document.close();   // abre como folha A4; para o papel, o botão "Imprimir ou salvar em PDF" de cima
    } catch (e) { janela.close(); RCM.toast(e.message, 'error'); }
  }

  window.RCM_PED = { selo, info, infoOS, botoes, botaoSyndata, aoAbrir, avisoExcluir, acertarConta, gerar, confirmarGerar, ver, verOrcamento, novo, levar, forma, maisForma,
                     tirarForma, confirmarLevar, cancelar, informar, html, pdf, formasDoTexto, juntar, dataPg };
})();
