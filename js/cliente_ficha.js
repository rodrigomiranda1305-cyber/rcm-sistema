// cliente_ficha.js — a ficha do cliente com tudo, numa tela só (25/12/2026, plano 5.6). Aba Clientes: clicar no cliente abre isto.
// Só LÊ: quem junta pedidos, contas a receber, assistências, orçamentos e notas é o banco, numa chamada (rpc cliente_tudo,
// supabase/ajustes_2512_ficha.sql). O chat (rcm.py ficha) usa a mesma função e, pelo Node, as "contas" daqui: mudou aqui, muda lá.
// O cadastro (endereço, contatos) continua na janela de sempre: RCM_CLIENTES.ficha(codigo), botão "Cadastro".
(function () {
  const MOSTRAR = 25;             // linhas do histórico antes do "Mostrar as outras"
  const VALOR_EQUIPAMENTO = 1000; // item deste preço para cima entra em "Equipamentos que comprou"
  const esc = t => RCM.esc(t);
  const el = id => document.getElementById(id);
  let codigo = null;     // cliente aberto
  let d = null;          // o que o banco devolveu
  let filtro = 'tudo';
  let inteiro = false;   // histórico todo ou só o começo

  // ── Contas (sem tela; testadas em testar_tela_ficha.py) ────────────────────
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const minusc = t => String(t || '').toLowerCase();
  const curto = (t, n = 90) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };

  // Data com hora vem do banco no horário de Londres: depois das 21h daqui já seria amanhã. Vale o dia daqui.
  const dia = iso => {
    if (!/T\d/.test(String(iso || ''))) return String(iso || '').slice(0, 10);
    const x = new Date(iso);
    return new Date(x - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  };

  function faz(iso, hoje) {
    if (!iso) return '';
    const dias = Math.round((Date.parse(String(hoje).slice(0, 10)) - Date.parse(dia(iso))) / 864e5);
    if (dias < 1) return 'hoje';
    if (dias === 1) return 'ontem';
    if (dias < 60) return `há ${dias} dias`;
    const meses = Math.floor(dias / 30.44);
    return meses < 24 ? `há ${meses} meses` : `há ${Math.floor(meses / 12)} anos`;
  }

  // "90 dias" contados da conclusão -> até que dia vale. Texto que não entende: não inventa data.
  function garantiaAte(texto, conclusao) {
    const m = /(\d+)\s*(dia|m[eê]s|ano)/i.exec(texto || '');
    if (!m || !conclusao) return null;
    const x = new Date(String(conclusao).slice(0, 10) + 'T12:00');
    const n = Number(m[1]), u = m[2].toLowerCase();
    if (u === 'dia') x.setDate(x.getDate() + n); else if (u === 'ano') x.setFullYear(x.getFullYear() + n); else x.setMonth(x.getMonth() + n);
    return x.toISOString().slice(0, 10);
  }

  const qtd = q => Number(q) !== 1 && q != null ? `${Number(q).toLocaleString('pt-BR')} × ` : '';
  const itensTxt = its => {
    if (!its || !its.length) return '';
    const m = [...its].sort((a, b) => (Number(b.valor) || 0) - (Number(a.valor) || 0));
    return qtd(m[0].quantidade) + curto(m[0].descricao, 70) + (its.length > 1 ? ` e mais ${plural(its.length - 1, 'item', 'itens')}` : '');
  };
  const FORMAS = { 'TRANSFERENCIA / PIX': 'PIX', 'CARTAO CREDITO': 'cartão', DEPOSITO: 'depósito' };
  const forma = f => FORMAS[f] || minusc(f) || 'título';
  const parcelasTxt = (ps, hoje) => {
    const ab = ps.filter(p => Number(p.saldo) > 0), venc = ab.filter(p => p.vencimento < hoje);
    const f = [...new Set(ab.map(p => forma(p.forma)))].join(' e ');
    if (venc.length) return `${f}: ${plural(venc.length, 'vencido', 'vencidos')} desde ${RCM.dataBr(venc[0].vencimento)}` + (ab.length > venc.length ? `, ${ab.length - venc.length} a vencer` : '');
    return `${f}: ${ab.length === 1 ? 'vence' : `${ab.length} a vencer, o primeiro`} em ${RCM.dataBr(ab[0].vencimento)}`;
  };

  // A mesma conta pode estar na OS (aqui) e no pedido que o Syndata gerou ao fechar a OS: mesmo valor, na mesma época.
  const pedidoDaOS = (o, vendas) => Number(o.valor) > 0 ? vendas.find(v => !v.id && Number(v.valor) === Number(o.valor) && v.data >= o.abertura) : null;

  // O que está em aberto agora: dinheiro vencido, assistência, entrega, dinheiro a vencer, orçamento.
  function pendencias(t) {
    const l = [], h = t.hoje;
    for (const v of t.vendas) {
      if (Number(v.saldo) > 0) {
        l.push({ ordem: Number(v.vencido) > 0 ? 0 : 3, tipo: 'Receber', forte: Number(v.vencido) > 0, texto: `Pedido ${v.numero}`, nota: parcelasTxt(v.parcelas, h), valor: v.saldo, pedido: v.id });
      }
      const falta = v.itens.filter(i => !i.entregue);
      if (v.id && v.status !== 'entregue') {
        l.push({ ordem: 2, tipo: 'Entregar', texto: `Pedido ${v.numero}`, nota: falta.length ? 'falta entregar: ' + itensTxt(falta) : 'ainda não marcado como entregue', pedido: v.id });
      }
    }
    const grupos = {};
    for (const a of t.avulsos) if (Number(a.saldo) > 0) (grupos[a.o_que || 'Sem pedido'] = grupos[a.o_que || 'Sem pedido'] || []).push(a);
    for (const [nome, ps] of Object.entries(grupos)) {
      ps.sort((a, b) => a.vencimento < b.vencimento ? -1 : 1);
      const venc = ps[0].vencimento < h;
      l.push({ ordem: venc ? 0 : 3, tipo: 'Receber', forte: venc, texto: frase(nome), nota: parcelasTxt(ps, h), valor: ps.reduce((s, p) => s + Number(p.saldo), 0) });
    }
    for (const o of t.os) {
      if (o.status === 'cancelado') continue;
      if (o.status === 'orcamento') {   // em aberto, ainda não começou: não deve nada
        l.push({ ordem: 4, tipo: 'Assistência', texto: curto(o.servico || itensTxt(o.itens) || 'OS ' + o.numero), nota: `em aberto desde ${RCM.dataBr(o.abertura)}, ainda não começou`, valor: Number(o.valor) || null, os: o.id });
        continue;
      }
      const andando = o.status !== 'concluido', deve = o.recebimento !== 'recebido' && Number(o.valor) > 0;
      if (!andando && !deve) continue;
      const ped = deve ? pedidoDaOS(o, t.vendas) : null;
      const partes = [andando ? `em andamento desde ${RCM.dataBr(o.abertura)}` : o.conclusao ? `concluída em ${RCM.dataBr(o.conclusao)}` : 'concluída',
        ped ? `mesmo valor do pedido ${ped.numero}: confira se já foi cobrada` : o.recebimento === 'deve_cobrar' ? 'marcada para cobrar' : deve && !andando ? 'falta receber' : ''];
      l.push({ ordem: o.recebimento === 'deve_cobrar' && !ped ? 1 : 2, tipo: 'Assistência', forte: o.recebimento === 'deve_cobrar' && !ped,
        texto: curto(o.servico || itensTxt(o.itens) || 'OS ' + o.numero), nota: partes.filter(Boolean).join(', '), valor: deve ? o.valor : null, os: o.id });
    }
    for (const o of t.orcamentos) {
      if (!['rascunho', 'enviado'].includes(o.situacao)) continue;
      l.push({ ordem: 4, tipo: 'Orçamento', texto: `${o.codigo}${o.itens.length ? ': ' + itensTxt(o.itens) : ''}`,
        nota: o.situacao === 'enviado' ? `enviado ${faz(o.enviado_em, h)}, sem resposta` : `rascunho de ${RCM.dataBr(dia(o.criado_em))}`, valor: Number(o.total) || null, orcamento: o.numero });
    }
    return l.sort((a, b) => a.ordem - b.ordem);
  }

  // Máquinas e equipamentos: quando comprou, quando recebeu e a nota (é o que o fabricante pede na garantia).
  // De quem é a nota: 1. o número que está no pedido; 2. a do dia marcado no pedido como o da nota; 3. a primeira nota com o mesmo
  // item até 60 dias depois da compra (90% saem nesse prazo). Unidade de nota já ligada a um pedido não serve para outro.
  function equipamentos(t) {
    const dias = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
    const notas = t.notas.filter(n => !n.cancelada && /VENDA/i.test(n.natureza || 'VENDA')).sort((a, b) => a.data < b.data ? -1 : 1);
    const sobra = {}, chave = (n, codigo) => n.numero + '/' + codigo;
    for (const n of notas) for (const i of n.itens) sobra[chave(n, i.codigo)] = (sobra[chave(n, i.codigo)] || 0) + (Number(i.quantidade) || 1);
    const l = [];
    for (const v of t.vendas) for (const i of v.itens) {
      if (Number(i.unitario) < VALOR_EQUIPAMENTO || i.unidade === 'SV') continue;
      l.push({ nome: i.descricao, codigo: i.codigo, quantidade: Number(i.quantidade) || 1, comprou: v.data, entregou: i.entregue ? v.entrega : null, falta: !i.entregue,
        notas: v.nf_numero ? [{ numero: v.nf_numero, data: v.nf_data }] : [], nf_data: v.nf_data, pedido: v.numero, id: v.id });
      if (v.nf_numero) sobra[v.nf_numero + '/' + i.codigo] = 0;
    }
    const velhos = [...l].sort((a, b) => a.comprou < b.comprou ? -1 : 1);
    const ligar = (e, serve) => {
      let faltam = e.quantidade;
      for (const n of notas) {
        const k = chave(n, e.codigo);
        if (faltam <= 0 || !(sobra[k] > 0) || !serve(n)) continue;
        const usa = Math.min(faltam, sobra[k]);
        sobra[k] -= usa; faltam -= usa; e.notas.push({ numero: n.numero, data: n.data });
      }
    };
    for (const e of velhos) if (e.nf_data && !e.notas.length) ligar(e, n => Math.abs(dias(n.data, e.nf_data)) <= 3);
    for (const e of velhos) if (!e.notas.length) ligar(e, n => dias(e.comprou, n.data) >= 0 && dias(e.comprou, n.data) <= 60);
    for (const e of velhos) if (!e.notas.length && e.nf_data) e.notas.push({ numero: null, data: e.nf_data });
    for (const n of notas) for (const i of n.itens) {   // comprou no balcão: só a nota diz o que foi
      const q = Math.min(sobra[chave(n, i.codigo)] || 0, Number(i.quantidade) || 1);
      if (q <= 0 || Number(i.valor) / (Number(i.quantidade) || 1) < VALOR_EQUIPAMENTO) continue;
      sobra[chave(n, i.codigo)] -= q;
      l.push({ nome: i.nome, quantidade: q, comprou: n.data, notas: [{ numero: n.numero, data: n.data }] });
    }
    return l.sort((a, b) => a.comprou < b.comprou ? 1 : a.comprou > b.comprou ? -1 : 0);
  }

  // Bom ou mau pagador (melhoria 247, 01/01/2027): como o cliente pagou os boletos dele, pelos títulos do Syndata.
  // Até 3 dias depois do vencimento não é atraso (fim de semana e o prazo do banco). O que venceu há mais de um ano não conta: pode já estar
  // pago e sem baixa. Sugere entrada ou cartão quando há boleto vencido agora, ou quando 2 ou mais atrasaram e são metade ou mais.
  const FOLGA = 3;
  function comoPaga(t) {
    const passou = (de, ate) => Math.round((Date.parse(dia(ate)) - Date.parse(dia(de))) / 864e5);
    const boletos = [...t.vendas.flatMap(v => v.parcelas || []), ...t.avulsos].filter(p => /boleto/i.test(p.forma || ''));
    const pagos = boletos.filter(p => Number(p.saldo) <= 0 && p.pago_em), n = pagos.length;
    const tarde = pagos.map(p => passou(p.vencimento, p.pago_em)).filter(x => x > FOLGA), a = tarde.length;
    const deve = boletos.filter(p => Number(p.saldo) > 0 && passou(p.vencimento, t.hoje) > FOLGA && passou(p.vencimento, t.hoje) <= 365);
    const media = a ? Math.round(tarde.reduce((s, x) => s + x, 0) / a) : 0, ruins = a + deve.length, costuma = ruins >= 2 && ruins * 2 >= n + deve.length;
    const frases = [!n ? 'Ainda não pagou nenhum boleto desde novembro de 2025.'
      : !a ? (n === 1 ? 'Pagou 1 boleto, em dia.' : `Pagou ${n} boletos, todos em dia.`)
      : n === 1 ? `Pagou 1 boleto, com ${media} dias de atraso.`
      : `Pagou ${n} boletos: ${a === n ? 'todos atrasaram' : a === 1 ? '1 atrasou' : `${a} atrasaram`}, ${a === 1 ? '' : 'em média '}${media} dias.`];
    if (deve.length) frases.push(`Tem ${plural(deve.length, 'vencido', 'vencidos')} agora, ${RCM.moeda(deve.reduce((s, p) => s + Number(p.saldo), 0))}, desde ${RCM.dataBr(deve.map(p => p.vencimento).sort()[0])}.`);
    const evitar = deve.length > 0 || costuma;
    return { boletos: n + deve.length, pagos: n, atrasados: a, media, vencidos: deve.length, evitar, cor: evitar ? 'ruim' : a ? 'meio' : n ? 'ok' : 'nada', texto: frases.join(' ') };
  }

  const DINHEIRO = {
    pago: ['pago', 'ok'], vencido: ['vencido', 'ruim'], falta: ['falta', 'meio'], nada: ['', ''],
  };
  const veContas = () => !window.RCM_ACESSO || RCM_ACESSO.ve('syndata_titulos');   // vendedor não vê conta a receber: o banco nem manda (o chat roda isto no Node, sem RCM_ACESSO)
  function dinheiro(x) {      // [texto, cor] do que falta receber
    if (!veContas()) return DINHEIRO.nada;
    if (x.tem_titulo === false || x.saldo == null) {
      if (Number(x.baixado_aqui) > 0) return Number(x.baixado_aqui) >= Number(x.valor) ? DINHEIRO.pago : [`recebido ${RCM.moeda(x.baixado_aqui)}`, 'meio'];
      return ['sem financeiro no Syndata', 'nada'];
    }
    if (Number(x.saldo) <= 0) return DINHEIRO.pago;
    if (Number(x.vencido) > 0) return [`vencido ${RCM.moeda(x.vencido)}`, 'ruim'];
    return [`falta ${RCM.moeda(x.saldo)}`, 'meio'];
  }

  const SIT_ORC = { rascunho: ['rascunho', 'nada'], enviado: ['esperando resposta', 'meio'], aprovado: ['fechou', 'ok'], virou_pedido: ['fechou', 'ok'], perdido: ['não fechou', 'nada'], cancelado: ['cancelado', 'nada'] };
  const RECEB = { recebido: ['recebida', 'ok'], deve_cobrar: ['deve cobrar', 'ruim'], parcial: ['recebida em parte', 'meio'], aberto: ['a receber', 'meio'] };

  function historico(t) {
    const l = [];
    for (const v of t.vendas) l.push({ tipo: 'compras', data: v.data, nome: `Pedido ${v.numero}`, texto: itensTxt(v.itens) || 'itens só no Syndata', valor: v.valor, sit: dinheiro(v), x: v });
    for (const a of t.avulsos) l.push({ tipo: 'compras', data: a.data || a.vencimento, nome: frase(a.o_que || 'Sem pedido'), texto: `título ${a.titulo}`, valor: a.valor,
      sit: dinheiro({ ...a, vencido: a.vencimento < t.hoje ? a.saldo : 0 }), x: { parcelas: [a], itens: [] } });
    for (const o of t.os) l.push({ tipo: 'assistencias', data: o.abertura, nome: 'Assistência', texto: curto(o.servico || itensTxt(o.itens) || 'OS ' + o.numero), valor: Number(o.valor) || null,
      sit: o.status === 'orcamento' ? ['em aberto', 'meio'] : o.status === 'cancelado' ? ['não aprovou', 'nada'] : Number(o.valor) > 0 ? RECEB[o.recebimento] || ['', ''] : [o.status === 'concluido' ? 'sem cobrança' : 'em andamento', 'nada'], x: o });
    for (const o of t.orcamentos) l.push({ tipo: 'orcamentos', data: dia(o.criado_em), nome: `Orçamento ${o.codigo}`, texto: itensTxt(o.itens) || 'sem item', valor: Number(o.total) || null, sit: SIT_ORC[o.situacao] || ['', ''], x: o });
    for (const n of t.notas) l.push({ tipo: 'notas', data: n.data, nome: `Nota ${n.numero}`, texto: [frase(n.natureza || 'Venda'), itensTxt(n.itens.map(i => ({ ...i, descricao: i.nome })))].filter(Boolean).join(': '), valor: n.valor,
      sit: n.cancelada ? ['cancelada', 'ruim'] : ['emitida', 'nada'], x: n });
    return l.sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : 0);
  }

  // "ALUGUEL EQUIPAMENTOS" -> "Aluguel equipamentos"
  function frase(t) { t = String(t || '').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); }

  // ── Tela ───────────────────────────────────────────────────────────────────
  const cor = c => ({ ok: 'fc-ok', ruim: 'fc-ruim', meio: 'fc-meio' }[c] || 'fc-nada');

  function cartao(titulo, valor, linha, ruim) {
    return `<div class="fc-card${ruim ? ' ruim' : ''}"><span>${titulo}</span><b>${valor}</b><small>${linha}</small></div>`;
  }

  function cartoes(t) {
    const r = t.resumo, n = x => Number(x) || 0;
    const falta = !veContas() ? '' : !t.tem_documento ? cartao('Falta receber', '?', 'sem CNPJ ou CPF no cadastro, não dá para achar as contas')
      : cartao('Falta receber', RCM.moeda(r.falta), n(r.vencido) ? `${RCM.moeda(r.vencido)} vencido, desde ${RCM.dataBr(r.vencido_desde)}` : r.proximo ? `nada vencido, o próximo é em ${RCM.dataBr(r.proximo)}` : 'nada em aberto', n(r.vencido) > 0);
    return falta
      + cartao('Comprou', RCM.moeda(r.comprou), n(r.pedidos) ? `${plural(n(r.pedidos), 'pedido', 'pedidos')}, o último em ${RCM.dataBr(r.ultimo)}` : 'nenhum pedido')
      + cartao('Assistências', n(r.os), n(r.os_andamento) ? `${n(r.os_andamento)} em andamento` : n(r.os) ? 'todas concluídas' : 'nenhuma')
      + cartao('Orçamentos abertos', n(r.orc_abertos), n(r.orc_abertos) ? RCM.moeda(r.orc_valor) : 'nenhum');
  }

  const alvo = p => p.pedido ? `RCM_FICHA.verPedido('${esc(p.pedido)}')` : p.os ? `RCM_FICHA.verOS('${esc(p.os)}')` : p.orcamento ? `RCM_ORC.verNumero(${p.orcamento})` : '';

  // O quadro de como ele paga. sugere: na hora de escolher o boleto; na ficha é só a informação.
  function pagadorHtml(t, sugere) {
    if (!t.tem_documento) return sugere ? '<div class="pagador">Cliente sem CNPJ ou CPF no cadastro: não dá para ver como ele paga boleto.</div>' : '';
    const p = comoPaga(t);
    if (!sugere && !p.boletos) return '';
    return `<div class="pagador ${p.cor}"><strong>${esc(p.texto)}</strong>${sugere && p.evitar ? ' Melhor pedir entrada ou cartão.' : ''}<small>Boletos do Syndata, lidos em ${t.leitura ? RCM.dataHora(t.leitura) : 'data desconhecida'}. Só a equipe vê.</small></div>`;
  }

  // Orçamento e OS: escolheu boleto, mostra como o cliente pagou os outros. onde = id do lugar, com data-cliente (o cliente pode trocar no meio).
  // É só ajuda: se falhar, o lugar fica vazio e nada trava. Guarda por 5 minutos, porque o orçamento se redesenha a cada campo.
  const visto = {};
  async function pagador(cod, onde) {
    cod = Number(cod) || 0;
    const a = el(onde);
    if (a) { a.dataset.cliente = cod; if (!visto[cod]) a.innerHTML = ''; }
    if (!a || !cod || !veContas()) return;
    if (!visto[cod] || Date.now() - visto[cod].quando > 3e5) {
      try {
        const t = await RCM.q(RCM.sb().rpc('cliente_tudo', { p_codigo: cod }));
        if (!t) return;
        visto[cod] = { quando: Date.now(), html: pagadorHtml(t, true) };
      } catch (e) { console.error('como o cliente paga boleto', e); return; }
    }
    const alvo = el(onde);
    if (alvo && alvo.dataset.cliente === String(cod)) alvo.innerHTML = visto[cod].html;
  }
  const temBoleto = texto => /boleto/i.test(texto || '');

  function abertoHtml(t) {
    const l = pendencias(t);
    if (!l.length) return '<p class="fc-vazio">Nada em aberto com este cliente.</p>';
    return `<ul class="fc-lista">${l.map(p => {
      const ir = alvo(p);
      return `<li${p.forte ? ' class="forte"' : ''}><span class="fc-tipo">${p.tipo}</span><span class="fc-txt">${ir ? `<button class="fc-link" onclick="${ir}">${esc(p.texto)}</button>` : `<strong>${esc(p.texto)}</strong>`}<small>${esc(p.nota)}</small></span>
        <span class="fc-valor">${p.valor ? RCM.moeda(p.valor) : ''}</span></li>`;
    }).join('')}</ul>`;
  }

  function notaHtml(ns) {
    if (!ns.length) return '<small>não achei</small>';
    if (ns.length === 1) return (ns[0].numero ? `<strong>${esc(ns[0].numero)}</strong> ` : 'emitida ') + (ns[0].data ? `<small>de ${RCM.dataBr(ns[0].data)}</small>` : '');
    return `<strong>${ns.slice(0, 3).map(n => esc(n.numero)).join(', ')}</strong>${ns.length > 3 ? ` <small>e mais ${ns.length - 3}</small>` : ''}`;
  }

  function equipHtml(t) {
    const l = equipamentos(t);
    if (!l.length) return '';
    return `<h2 class="fc-h2">Equipamentos que comprou</h2>
      <div class="table-wrapper"><table class="data-table fc-equip"><thead><tr><th>Equipamento</th><th>Comprou</th><th>Recebeu</th><th>Nota fiscal</th><th>Pedido</th></tr></thead>
      <tbody>${l.map(e => `<tr><td><strong>${esc(e.nome)}</strong>${e.quantidade > 1 ? ` <span class="badge">${e.quantidade} unidades</span>` : ''}</td>
        <td data-r="Comprou">${RCM.dataBr(e.comprou)}<br><small>${faz(e.comprou, t.hoje)}</small></td>
        <td data-r="Recebeu">${e.falta ? '<span class="fc-meio">falta entregar</span>' : e.entregou ? RCM.dataBr(e.entregou) : '<small>sem data</small>'}</td>
        <td data-r="Nota fiscal">${notaHtml(e.notas)}</td>
        <td data-r="Pedido">${e.id ? `<button class="fc-link" onclick="RCM_FICHA.verPedido('${esc(e.id)}')">${esc(e.pedido)}</button>` : e.pedido ? esc(e.pedido) : '<small>só a nota</small>'}</td></tr>`).join('')}</tbody></table></div>
      <p class="fc-nota">Itens de ${RCM.moeda(VALOR_EQUIPAMENTO)} para cima. Na garantia, o fabricante pede a data da compra, a da instalação e a nota.</p>`;
  }

  // Parte já paga: diz quanto falta. Nada pago: o valor já está ao lado, não repete.
  function sitParcela(a) {
    const saldo = Number(a.saldo) || 0, resto = saldo < Number(a.valor) ? `falta ${RCM.moeda(saldo)}` : '';
    if (saldo <= 0) return `<span class="fc-ok">pago${a.pago_em ? ' em ' + RCM.dataBr(a.pago_em) : ''}</span>`;
    return a.vencimento < d.hoje ? `<span class="fc-ruim">vencido${resto && ', ' + resto}</span>` : `<span class="fc-meio">${resto || 'a vencer'}</span>`;
  }

  function detalhe(h) {
    const x = h.x, p = [];
    const lista = (its, f) => its && its.length ? `<ul class="fc-itens">${its.map(f).join('')}</ul>` : '';
    if (h.tipo === 'compras') {
      p.push(lista(x.itens, i => `<li>${qtd(i.quantidade)}${esc(i.descricao)}${Number(i.valor) ? ` <small>${RCM.moeda(i.valor)}</small>` : ''}${i.entregue ? '' : ' <small class="fc-meio">falta entregar</small>'}</li>`));
      if (!x.itens.length && x.numero) p.push('<p>Este pedido não está no nosso sistema: os itens estão só no Syndata.</p>');
      if (x.parcelas && x.parcelas.length) p.push(`<table class="fc-parc"><tbody>${x.parcelas.map(a => `<tr><td>${esc(forma(a.forma))}</td><td>vence ${RCM.dataBr(a.vencimento)}</td><td>${RCM.moeda(a.valor)}</td>
        <td>${sitParcela(a)}</td></tr>`).join('')}</tbody></table>`);
      if (x.nf_emitida) p.push(`<p>Nota fiscal marcada${x.nf_numero ? ' nº ' + esc(x.nf_numero) : ''}${x.nf_data ? ' em ' + RCM.dataBr(x.nf_data) : ''}.</p>`);
      if (x.id) p.push(`<button class="btn-secondary" onclick="RCM_FICHA.verPedido('${esc(x.id)}')">Abrir o pedido</button>`);
    } else if (h.tipo === 'assistencias') {
      p.push(`<p>${esc(x.servico || '')}</p>`, lista(x.itens, i => `<li>${qtd(i.quantidade)}${esc(i.descricao)}</li>`));
      const ate = garantiaAte(x.garantia, x.conclusao);
      p.push(`<p>${[`OS ${esc(x.numero)}`, x.tecnicos.length ? 'técnico: ' + esc(x.tecnicos.join(', ')) : '', x.conclusao ? 'concluída em ' + RCM.dataBr(x.conclusao) : x.status === 'concluido' ? 'concluída' : 'em andamento',
        x.garantia ? `garantia de ${esc(x.garantia)}${ate ? ` (${ate >= d.hoje ? 'até' : 'acabou em'} ${RCM.dataBr(ate)})` : ''}` : '', x.nfse ? 'nota de serviço ' + esc(x.nfse) : ''].filter(Boolean).join(' · ')}</p>`);
      p.push(`<button class="btn-secondary" onclick="RCM_FICHA.verOS('${esc(x.id)}')">Abrir a OS</button>`);
    } else if (h.tipo === 'orcamentos') {
      p.push(lista(x.itens, i => `<li>${qtd(i.quantidade)}${esc(i.descricao)}</li>`));
      p.push(`<p>${[x.vendedor ? 'vendedor: ' + esc(x.vendedor) : '', x.enviado_em ? 'enviado em ' + RCM.dataBr(dia(x.enviado_em)) : 'ainda não enviado', x.pedido ? 'virou o pedido ' + esc(x.pedido) : '', x.motivo_perda ? 'não fechou: ' + esc(x.motivo_perda) : ''].filter(Boolean).join(' · ')}</p>`);
      p.push(`<button class="btn-secondary" onclick="RCM_ORC.verNumero(${x.numero})">Abrir o orçamento</button>`);
    } else {
      p.push(lista(x.itens, i => `<li>${qtd(i.quantidade)}${esc(i.nome)} <small>${RCM.moeda(i.valor)}</small></li>`));
    }
    return p.filter(Boolean).join('') || '<p>Sem detalhe.</p>';
  }

  function historicoHtml(t) {
    const todos = historico(t);
    const conta = k => k === 'tudo' ? todos.length : todos.filter(h => h.tipo === k).length;
    const abas = [['tudo', 'Tudo'], ['compras', 'Compras'], ['assistencias', 'Assistências'], ['orcamentos', 'Orçamentos'], ['notas', 'Notas']].filter(([k]) => k === 'tudo' || conta(k));
    const l = filtro === 'tudo' ? todos : todos.filter(h => h.tipo === filtro);
    const mostra = inteiro ? l : l.slice(0, MOSTRAR);
    return `<div class="fc-abas" role="group" aria-label="Filtrar o histórico">${abas.map(([k, n]) => `<button class="${filtro === k ? 'ativa' : ''}" aria-pressed="${filtro === k}" onclick="RCM_FICHA.filtrar('${k}')">${n} <small>${conta(k)}</small></button>`).join('')}</div>
      ${mostra.length ? `<div class="fc-hist">${mostra.map(h => `<details><summary><span class="fc-data">${RCM.dataBr(h.data)}</span><span class="fc-txt"><strong>${esc(h.nome)}</strong><small>${esc(h.texto)}</small></span>
        <span class="fc-sit ${cor(h.sit[1])}">${esc(h.sit[0])}</span><span class="fc-valor">${h.valor ? RCM.moeda(h.valor) : ''}</span></summary><div class="fc-det">${detalhe(h)}</div></details>`).join('')}</div>` : '<p class="fc-vazio">Nada aqui ainda.</p>'}
      ${l.length > mostra.length ? `<button class="btn-secondary" style="margin-top:10px" onclick="RCM_FICHA.mais()">Mostrar ${l.length - mostra.length === 1 ? 'a outra' : `as outras ${l.length - mostra.length}`}</button>` : ''}`;
  }

  function html(t) {
    const c = t.cliente;
    const dados = [RCM.doc(c.documento), [c.cidade, c.uf].filter(Boolean).join('/'), [...new Set([RCM.fone(c.celular), RCM.fone(c.telefone)])].filter(Boolean).join(' e '), c.email].filter(Boolean);
    const pessoas = t.contatos.map(k => [k.nome, k.funcao ? `(${k.funcao})` : '', RCM.fone(k.telefone)].filter(Boolean).join(' '));
    const lojas = t.irmaos.slice(0, 12);
    return `
      <div class="fc-topo"><button class="btn-secondary" onclick="RCM_FICHA.voltar()">&larr; Clientes</button>
        <button class="btn-secondary" onclick="RCM_CLIENTES.ficha(${c.codigo})">Cadastro</button>
        <button class="btn-secondary" onclick="RCM_OS.nova(${c.codigo})">Abrir OS</button>
        <button class="btn-primary" onclick="RCM_ORC.novo(${c.codigo})">Fazer orçamento</button></div>
      <h1 class="fc-nome">${esc(c.nome)}</h1>
      <p class="fc-dados">${dados.map(x => `<span>${esc(x)}</span>`).join('')}</p>
      <p class="fc-dados"><span>código ${c.codigo}${c.codigo_syndata && c.codigo_syndata !== c.codigo ? ` (no Syndata, ${c.codigo_syndata})` : ''}</span>${c.codigo_syndata ? '' : '<span>ainda não está no Syndata</span>'}${c.ativo ? '' : '<span class="fc-ruim">inativo</span>'}${c.situacao_receita && !/^ativa/i.test(c.situacao_receita) ? `<span class="fc-ruim">${esc(minusc(c.situacao_receita))} na Receita</span>` : ''}</p>
      ${pessoas.length ? `<p class="fc-dados">Contatos: ${esc(pessoas.join(', '))}</p>` : ''}
      ${c.observacoes ? `<p class="fc-obs">${esc(c.observacoes)}</p>` : ''}
      ${lojas.length ? `<div class="fc-lojas"><span>Mesma empresa:</span>${lojas.map(x => `<button onclick="RCM_FICHA.abrir(${x.codigo})" title="${esc(x.nome)}">${esc([x.cidade ? frase(x.cidade) : x.nome, x.uf].filter(Boolean).join('/'))} <small>${x.codigo}</small></button>`).join('')}</div>` : ''}
      <div class="fc-cards">${cartoes(t)}</div>${veContas() ? pagadorHtml(t) : ''}
      <h2 class="fc-h2">Em aberto agora</h2>${abertoHtml(t)}
      ${equipHtml(t)}
      <h2 class="fc-h2">Histórico</h2><div id="fc-historico">${historicoHtml(t)}</div>
      <p class="fc-nota">Contas a receber: as do Syndata, lidas em ${t.leitura ? RCM.dataHora(t.leitura) : 'data desconhecida'} (duas vezes por dia). Pedidos do Syndata a partir de novembro de 2025; assistências a partir de agosto de 2026.</p>`;
  }

  async function desenhar() {
    const meu = codigo, onde = el('cli-ficha');
    try {
      const r = await RCM.q(RCM.sb().rpc('cliente_tudo', { p_codigo: meu }));
      if (meu !== codigo) return;
      if (!r) throw new Error('Não achei esse cliente.');
      d = r;
      onde.innerHTML = html(d);
    } catch (e) {
      if (meu === codigo) onde.innerHTML = `<div class="fc-topo"><button class="btn-secondary" onclick="RCM_FICHA.voltar()">&larr; Clientes</button></div><p>Não consegui abrir a ficha: ${esc(e.message)}</p>`;
    }
  }

  // Abre de qualquer tela. A aba Clientes (clientes.js) chama mostrar() quando há uma ficha aberta.
  function abrir(cod) {
    codigo = Number(cod); d = null; filtro = 'tudo'; inteiro = false;
    if (typeof fecharModal === 'function') fecharModal();
    navegarPara('clientes');
    window.scrollTo(0, 0);
  }

  function mostrar() {
    if (!codigo) return false;
    el('cli-lista-tela').style.display = 'none';
    el('cli-ficha').style.display = '';
    if (!d) el('cli-ficha').innerHTML = '<p class="fc-vazio">Abrindo a ficha...</p>';
    desenhar();
    return true;
  }

  function voltar() { codigo = null; d = null; navegarPara('clientes'); }
  function atualizar() { if (codigo && el('cli-ficha') && el('cli-ficha').style.display !== 'none') desenhar(); }
  function filtrar(k) { filtro = k; inteiro = false; el('fc-historico').innerHTML = historicoHtml(d); }
  function mais() { inteiro = true; el('fc-historico').innerHTML = historicoHtml(d); }

  function verPedido(id) { if (Storage.getPedido(id)) verDetalhes(id); else RCM.toast('Este pedido não está mais no sistema.', 'info'); }
  function verOS(id) { if (Storage.getOrdemServico(id)) verDetalhesOS(id); else RCM.toast('Esta OS não está mais no sistema.', 'info'); }

  // Do pedido ou da OS para a ficha: pelo CNPJ/CPF; sem documento, pelo código (o nosso, se nasceu aqui; o do Syndata nos outros).
  async function deQuem(x) {
    const c = (x && x.cliente) || {}, doc = RCM.so(c.cnpj), cod = Number(RCM.so(c.codigo)) || 0;
    const um = async (col, v) => (await RCM.q(RCM.sb().from('clientes').select('codigo').eq(col, v).limit(1)))[0];
    try {
      const r = (doc.length === 14 || doc.length === 11 ? await um('documento', doc) : null) || (cod ? await um(x.origem === 'sistema' ? 'codigo' : 'codigo_syndata', cod) : null);
      if (r) abrir(r.codigo); else RCM.toast(`${c.nome || 'Este cliente'} não está no cadastro de clientes.`, 'info');
    } catch (e) { RCM.toast(e.message, 'error'); }
  }
  const doPedido = id => deQuem(Storage.getPedido(id));
  const daOS = id => deQuem(Storage.getOrdemServico(id));

  window.RCM_FICHA = { abrir, mostrar, voltar, atualizar, filtrar, mais, verPedido, verOS, doPedido, daOS, pagador, temBoleto, contas: { pendencias, equipamentos, historico, garantiaAte, faz, comoPaga } };
})();
