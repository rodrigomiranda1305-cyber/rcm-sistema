// nf_regra.js — a regra fiscal da NF-e de VENDA da RCM Distribuidora (24/12/2026).
// Uma conta só para a tela (js/notas.js, o espelho) e para o robô que emite (RCM/ferramentas/nfe_api, pelo Node).
// Prova: nfe_api/testar_nfe.py recalcula as notas autorizadas de 2026 e compara imposto por imposto.
//
// O que ela decide, por item:
//   Goiás, cliente com inscrição ....... 5102, CST 20, 19% sobre 57,89% do valor (carga de 11%), GO821005, desonerado motivo 9
//   Goiás, cliente sem inscrição ....... 5102, CST 00, 19% cheio
//   outro estado, com inscrição ........ 6102, CST 00, 12% (4% se o produto é importado)
//   outro estado, sem inscrição ........ 6108, CST 00, 12% ou 4%, mais o DIFAL do estado de destino
//   até 31/12/2026 ..................... PIS 1,65% e COFINS 7,6% sobre o valor menos o ICMS; IBS/CBS só informados (0,1% e 0,9%)
//   de 01/01/2027 em diante ............ sem PIS/COFINS; CBS 10,4% e IBS 0,1% por fora (NT 2025.002 v1.61, LC 214 arts. 344 e 347)
// Só faz VENDA. Devolução, conserto, garantia, demonstração e bonificação continuam no Syndata até a contadora responder.
// Na dúvida ela TRAVA (lista `travas`) e diz o que falta: nunca inventa NCM, origem nem inscrição.
(function (raiz) {
  const r2 = v => Math.round((Number(v) || 0) * 100 + (v < 0 ? -1e-7 : 1e-7)) / 100;
  const so = t => String(t ?? '').replace(/\D/g, '');
  const soma = (l, f) => r2(l.reduce((s, x) => s + (Number(f(x)) || 0), 0));
  const br = v => r2(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  const EMITENTE = { cnpj: '05582129000179', uf: 'GO' };
  const REDUCAO = 42.11, SOBRA = 0.5789, INTERNA = 19, BENEFICIO = 'GO821005';
  const IMPORTADO = [1, 2, 3, 8];   // origens que levam 4% entre estados (Resolução do Senado 13/2012)
  const ORIGEM = { 0: 'Nacional', 1: 'Importado direto por nós', 2: 'Importado, comprado no Brasil', 3: 'Nacional com mais de 40% importado',
    4: 'Nacional (processo básico)', 5: 'Nacional com até 40% importado', 6: 'Importado direto, sem similar', 7: 'Importado comprado no Brasil, sem similar', 8: 'Nacional com mais de 70% importado' };
  // Alíquota interna, base do DIFAL e FCP geral do destino (não contribuinte). Fonte: Brasil NFe, dezembro de 2026. A API recalcula.
  const DIFAL = { AC: [19, 'u'], AL: [20.5, 'u', 1], AM: [20, 'u'], AP: [18, 'u'], BA: [20.5, 'd'], CE: [20, 'u'], DF: [20, 'u'], ES: [17, 'u'], MA: [23, 'u'],
    MG: [18, 'd'], MS: [17, 'd'], MT: [17, 'u'], PA: [19, 'u'], PB: [20, 'd'], PE: [20.5, 'u'], PI: [22.5, 'd'], PR: [19.5, 'd'], RJ: [20, 'u', 2], RN: [20, 'u'],
    RO: [19.5, 'u'], RR: [20, 'u'], RS: [17, 'u'], SC: [17, 'u'], SE: [19, 'u', 1], SP: [18, 'u'], TO: [20, 'd'] };
  // Forma do pedido -> código da SEFAZ
  const FORMA = { dinheiro: '01', cheque: '02', credito: '03', link: '03', debito: '04', boleto: '15', transferencia: '18', pix: '17', nenhum: '90' };

  // Origem que o fornecedor pôs na nota dele -> a nossa, na revenda: "importação direta" dele é "comprado no mercado interno" nosso.
  const origemRevenda = o => ({ 1: 2, 6: 7 }[Number(o)] ?? Number(o));

  function docValido(d) {
    d = so(d);
    if (/^(\d)\1+$/.test(d)) return false;
    const dv = (b, p) => { const r = [...b].reduce((s, c, i) => s + c * p[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
    if (d.length === 14) {
      const p = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      return dv(d.slice(0, 12), p.slice(1)) === +d[12] && dv(d.slice(0, 13), p) === +d[13];
    }
    if (d.length === 11) {
      const p = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
      return dv(d.slice(0, 9), p.slice(1)) === +d[9] && dv(d.slice(0, 10), p) === +d[10];
    }
    return false;
  }

  // Alíquotas da reforma pela data da nota
  function reforma(dia) {
    const ano = Number(String(dia).slice(0, 4));
    if (ano <= 2026) return { cbs: 0.9, uf: 0.1, mun: 0, soma: false, pis: 1.65, cofins: 7.6 };
    if (ano <= 2028) return { cbs: ano === 2027 ? 10.4 : null, uf: 0.05, mun: 0.05, soma: true, pis: 0, cofins: 0 };
    return { cbs: null };
  }

  // Imposto de um item. v = produto, extra = frete + outras despesas, desc = desconto (já rateados no item)
  function imposto(op, it, v, extra, desc, ref) {
    const base = r2(v + extra - desc), x = { base };
    const importado = IMPORTADO.includes(Number(it.origem));
    x.cfop = op.dentro ? 5102 : op.contribuinte ? 6102 : 6108;
    x.aliq = op.dentro ? INTERNA : importado ? 4 : 12;
    if (op.dentro && op.contribuinte) {
      x.cst = '20'; x.reducao = REDUCAO; x.bc = r2(base * SOBRA); x.icms = r2(x.bc * x.aliq / 100);
      x.beneficio = BENEFICIO; x.motivo = 9; x.desonerado = r2((base * x.aliq / 100 - x.icms) / (1 - x.aliq / 100));
    } else {
      x.cst = '00'; x.bc = base; x.icms = r2(base * x.aliq / 100);
    }
    x.difal = 0; x.fcp = 0;
    if (!op.dentro && !op.contribuinte && DIFAL[op.uf]) {
      const [ali, tipo, fcp] = DIFAL[op.uf];
      const b = tipo === 'd' ? r2((x.bc - x.icms) / (1 - ali / 100)) : x.bc;
      x.difal = r2(b * ali / 100 - x.bc * x.aliq / 100); x.fcp = r2(b * (fcp || 0) / 100);
      x.difalAliq = ali;
    }
    const semIcms = r2(base - x.icms);
    x.pis = r2(semIcms * ref.pis / 100); x.cofins = r2(semIcms * ref.cofins / 100);
    x.bcCbs = r2(semIcms - x.pis - x.cofins - x.difal - x.fcp);
    x.cbs = r2(x.bcCbs * ref.cbs / 100); x.ibs = r2(r2(x.bcCbs * ref.uf / 100) + r2(x.bcCbs * ref.mun / 100));
    return x;
  }

  // Divide um valor entre os itens pelo peso de cada um; a sobra dos centavos vai no maior.
  function ratear(valor, pesos) {
    const t = pesos.reduce((s, p) => s + p, 0);
    const l = pesos.map(p => t ? r2(valor * p / t) : 0);
    const dif = r2(valor - l.reduce((s, x) => s + x, 0));
    if (dif && l.length) { const m = pesos.indexOf(Math.max(...pesos)); l[m] = r2(l[m] + dif); }
    return l;
  }

  function conferir(e, op, ref) {
    const t = [], c = e.cliente || {};
    const doc = so(c.documento);
    if (!docValido(doc)) t.push('Cliente sem CNPJ ou CPF válido.');
    if (!String(c.nome || '').trim()) t.push('Cliente sem nome.');
    if (!/^[A-Z]{2}$/.test(c.uf || '') || (c.uf !== EMITENTE.uf && !DIFAL[c.uf])) t.push('Cliente sem estado (UF).');
    if (so(c.ibge).length !== 7) t.push('Cliente sem o código da cidade (IBGE): busque de novo pelo CNPJ ou CEP.');
    for (const [k, n] of [['logradouro', 'rua'], ['bairro', 'bairro'], ['cidade', 'cidade']]) if (!String(c[k] || '').trim()) t.push(`Cliente sem ${n}.`);
    if (so(c.cep).length !== 8) t.push('Cliente sem CEP.');
    if (![1, 2, 9].includes(Number(c.ie_indicador))) t.push('Não sei se o cliente tem inscrição estadual: confira a ficha dele.');
    if (Number(c.ie_indicador) === 1 && so(c.ie).length < 8) t.push('Cliente marcado como contribuinte, mas sem a inscrição estadual.');
    if (doc === EMITENTE.cnpj) t.push('O cliente é a própria RCM.');
    if (!(e.itens || []).length) t.push('Nota sem item.');
    (e.itens || []).forEach((i, n) => {
      const q = `Item ${n + 1} (${i.codigo || 'sem código'} ${String(i.nome || '').slice(0, 30)})`;
      if (i.servico) t.push(`${q}: é serviço. Serviço vai na NFS-e, não nesta nota.`);
      if (!String(i.nome || '').trim()) t.push(`${q}: sem descrição.`);
      if (so(i.ncm).length !== 8) t.push(`${q}: falta o NCM (8 números).`);
      if (i.origem === null || i.origem === undefined || i.origem === '' || !ORIGEM[i.origem]) t.push(`${q}: diga se é nacional ou importado.`);
      if (!Number.isInteger(Number(i.quantidade)) || !(Number(i.quantidade) > 0)) t.push(`${q}: quantidade tem de ser número inteiro, de 1 para cima.`);
      if (!(Number(i.valor_total) > 0)) t.push(`${q}: valor zerado.`);
      else if (Math.abs(r2(i.quantidade * i.valor_unitario) - r2(i.valor_total)) > 0.05) t.push(`${q}: quantidade x preço não dá o total do item.`);
    });
    if (ref.cbs == null) t.push('A alíquota da CBS deste ano ainda não está no programa.');
    for (const k of ['frete', 'acrescimo', 'desconto']) if (Number(e[k]) < 0) t.push(`O ${k} está negativo.`);
    return t;
  }

  // e: { id, data, ambiente, pedido, cliente{}, itens[], frete, acrescimo, desconto, total, precoCbs: 'dentro'|'fora',
  //      consumidorFinal, transporte{}, pagamentos[{forma, valor, prazo}], parcelas[{data, valor}], observacao }
  function montar(e) {
    const c = e.cliente || {}, dia = String(e.data || '').slice(0, 10);
    const op = { uf: c.uf, dentro: c.uf === EMITENTE.uf, contribuinte: Number(c.ie_indicador) === 1 };
    const ref = reforma(dia), travas = conferir(e, op, ref), avisos = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) travas.push('Falta a data da nota.');
    if (travas.length) return { ok: false, travas, avisos, itens: [], totais: null, payload: null };

    const pesos = e.itens.map(i => r2(i.valor_total));
    const fretes = ratear(r2(e.frete), pesos), outras = ratear(r2(e.acrescimo), pesos), descs = ratear(r2(e.desconto), pesos);
    const combinado = r2(soma(pesos, x => x) + r2(e.frete) + r2(e.acrescimo) - r2(e.desconto));   // o que o cliente aceitou pagar
    if (e.total != null && Math.abs(r2(e.total) - combinado) > 0.01) {
      return { ok: false, travas: [`O total do pedido é R$ ${br(e.total)}, mas itens + frete + acréscimo - desconto dá R$ ${br(combinado)}. Acerte o pedido.`], avisos, itens: [], totais: null, payload: null };
    }
    const dentro = ref.soma && e.precoCbs !== 'fora';

    let linhas = e.itens.map((i, n) => ({ i, v: pesos[n], f: fretes[n], o: outras[n], d: descs[n] }));
    const calc = l => { l.x = imposto(op, l.i, l.v, r2(l.f + l.o), l.d, ref); return l; };
    linhas.forEach(calc);
    if (dentro) {
      // Preço do pedido já inclui CBS e IBS: baixa o valor do item até a nota inteira dar o combinado.
      for (const l of linhas) {
        const cheio = l.x.base + l.x.cbs + l.x.ibs, k = l.x.base / cheio;
        l.v = r2(l.v * k); l.f = r2(l.f * k); l.o = r2(l.o * k); l.d = r2(l.d * k); calc(l);
      }
      const falta = () => r2(combinado - soma(linhas, l => l.x.base + l.x.cbs + l.x.ibs));
      const maior = linhas.reduce((a, b) => (b.v > a.v ? b : a));
      for (let n = 0; n < 40 && falta(); n++) { maior.v = r2(maior.v + Math.sign(falta()) * Math.max(0.01, r2(Math.abs(falta()) * 0.9))); calc(maior); }
      // o centavo que o arredondamento não deixa fechar vira desconto ou despesa? Não: fica dito no espelho.
      if (falta()) avisos.push(`O arredondamento deixou R$ ${br(Math.abs(falta()))} de diferença no total.`);
    }

    const itens = linhas.map((l, n) => ({ n: n + 1, codigo: String(l.i.codigo), nome: String(l.i.nome).trim(), ncm: so(l.i.ncm), origem: Number(l.i.origem),
      quantidade: Number(l.i.quantidade), valor: l.v, frete: l.f, outras: l.o, desconto: l.d, ...l.x }));
    const T = k => soma(itens, i => i[k]);
    const totais = { produtos: T('valor'), frete: T('frete'), outras: T('outras'), desconto: T('desconto'), bc: T('bc'), icms: T('icms'), desonerado: T('desonerado'),
      difal: T('difal'), fcp: T('fcp'), pis: T('pis'), cofins: T('cofins'), bcCbs: T('bcCbs'), cbs: T('cbs'), ibs: T('ibs') };
    totais.nota = r2(totais.produtos + totais.frete + totais.outras - totais.desconto);
    totais.pagar = ref.soma ? r2(totais.nota + totais.cbs + totais.ibs) : totais.nota;
    totais.combinado = combinado;

    // Avisos: não travam, mas quem dá o ok precisa ver
    const imp = itens.filter(i => IMPORTADO.includes(i.origem));
    if (imp.length && !op.dentro) avisos.push(`Importado para outro estado: ICMS de 4% em ${imp.map(i => i.codigo).join(', ')}.`);
    if (totais.difal) avisos.push(`Venda sem inscrição para ${c.uf}: DIFAL de R$ ${br(totais.difal + totais.fcp)}, pago em guia (GNRE) antes de a mercadoria sair.`);
    if (Number(c.ie_indicador) === 2) avisos.push('Cliente isento de inscrição: a nota sai como não contribuinte.');
    if (op.dentro && !op.contribuinte && so(c.documento).length === 14) avisos.push('Empresa de Goiás sem inscrição: ICMS cheio de 19%, sem o benefício.');
    if (ref.soma) {
      avisos.push(dentro ? `O preço do pedido já inclui CBS e IBS: o cliente paga os R$ ${br(combinado)} combinados.`
        : `CBS e IBS somados por fora: o cliente paga R$ ${br(totais.pagar)}, e o pedido é de R$ ${br(combinado)}.`);
    }

    // Pagamento: tem de somar o que o cliente paga
    let pags = (e.pagamentos || []).filter(p => FORMA[p.forma]);
    if (pags.length && pags[0].forma !== 'nenhum') {
      const v = ratear(totais.pagar, pags.map(p => Number(p.valor) || 0));
      if (v.some(x => !(x > 0))) return { ok: false, travas: ['Confira os valores das formas de pagamento.'], avisos, itens, totais, payload: null };
      pags = pags.map((p, n) => ({ IndicadorPagamento: p.prazo ? 1 : 0, FormaPagamento: FORMA[p.forma], VlPago: v[n] }));
    } else pags = [{ FormaPagamento: '90', VlPago: 0 }];
    const parc = (e.parcelas || []).filter(p => p.data && Number(p.valor) > 0);
    const vparc = ratear(soma(parc, p => p.valor) >= combinado - 0.05 ? totais.pagar : soma(parc, p => p.valor), parc.map(p => Number(p.valor)));

    const obs = [];
    if (itens.some(i => i.beneficio)) obs.push('ICMS com base de cálculo reduzida conforme RCTE-GO, Anexo IX, art. 8º, VIII.');
    if (e.pedido) obs.push(`Pedido ${e.pedido}.`);
    if (e.observacao) obs.push(String(e.observacao).replace(/\s+/g, ' ').trim());

    const tr = e.transporte || {};
    const payload = {
      ModeloDocumento: 55, Finalidade: 1, NaturezaOperacao: 'VENDA', TipoAmbiente: Number(e.ambiente) === 1 ? 1 : 2,
      IdentificadorInterno: e.id ? `RCM-${e.id}` : undefined, DataEmissao: e.dataHora || undefined,
      IndicadorPresenca: 1, ConsumidorFinal: op.contribuinte ? !!e.consumidorFinal : true, CalcularIBPT: !op.contribuinte || !!e.consumidorFinal,
      EnviarEmail: false, Observacao: obs.join(' '), ValorTotal: totais.nota,
      Cliente: {
        CpfCnpj: so(c.documento),
        NmCliente: Number(e.ambiente) === 1 ? String(c.nome).trim().slice(0, 60) : 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL',   // a SEFAZ exige no teste
        IndicadorIe: op.contribuinte ? 1 : 9, Ie: op.contribuinte ? so(c.ie) : undefined,
        Endereco: { Cep: so(c.cep), Logradouro: String(c.logradouro).trim().slice(0, 60), Numero: String(c.numero || 'S/N').trim().slice(0, 60), Complemento: String(c.complemento || '').trim().slice(0, 60) || undefined,
          Bairro: String(c.bairro).trim().slice(0, 60), CodMunicipio: so(c.ibge), Municipio: String(c.cidade).trim(), Uf: c.uf, CodPais: 1058, Pais: 'BRASIL' },
        Contato: Number(e.ambiente) === 1 ? { Telefone: so(c.celular || c.telefone) || undefined, Email: c.email_nfe || c.email || undefined } : undefined,   // teste nunca leva o contato do cliente
      },
      Produtos: itens.map((i, n) => {
        const o = e.itens[n], un = String(o.unidade || 'UN').trim().toUpperCase().slice(0, 6);
        return {
          CodProdutoServico: i.codigo, NmProduto: i.nome.slice(0, 120), EAN: 'SEM GTIN', NCM: i.ncm, CEST: so(o.cest) || undefined, OrigemProduto: i.origem, CFOP: i.cfop,
          UnidadeComercial: un, Quantidade: i.quantidade, ValorUnitario: Number((i.valor / i.quantidade).toFixed(10)), ValorTotal: i.valor,
          ValorFrete: i.frete || undefined, ValorOutrasDespesas: i.outras || undefined, ValorDesconto: i.desconto || undefined, cBenef: i.beneficio,
          Imposto: {
            // BaseCalculo vai CHEIA quando há redução: a API aplica o RedICMS nela (nota de teste de 24/12: mandar reduzida deu rejeição 528)
            ICMS: { CodSituacaoTributaria: i.cst, modalidadeBcIcms: 3, AliquotaICMS: i.aliq, BaseCalculo: i.reducao ? i.base : i.bc, ValorIcms: i.icms, RedICMS: i.reducao, motivoDesoneracaoIcms: i.motivo, valorDesoneracaoIcms: i.desonerado },
            PIS: ref.pis ? { CodSituacaoTributaria: '01', Aliquota: ref.pis, BaseCalculo: r2(i.base - i.icms) } : undefined,
            COFINS: ref.cofins ? { CodSituacaoTributaria: '01', Aliquota: ref.cofins, BaseCalculo: r2(i.base - i.icms) } : undefined,
            IBSCBS: { CodClassificacaoTributaria: '000001', BaseCalculo: i.bcCbs, AliquotaIBSUF: ref.uf, AliquotaIBSMun: ref.mun, AliquotaCBS: ref.cbs },
          },
        };
      }),
      Pagamentos: pags,
      Cobranca: parc.length ? { Fatura: { Numero: String(e.pedido || e.id || '1'), Valor: soma(vparc, x => x), Desconto: 0, ValorLiquido: soma(vparc, x => x) },
        Parcelas: parc.map((p, n) => ({ Vencimento: p.data + 'T00:00:00', Valor: vparc[n] })) } : undefined,
      Transporte: {
        ModalidadeFrete: [0, 1, 2, 3, 4, 9].includes(Number(tr.modalidade)) && tr.modalidade !== '' && tr.modalidade != null ? Number(tr.modalidade) : (r2(e.frete) ? 0 : 9),
        NmTransportador: tr.nome || undefined, CNPJ: so(tr.documento) || undefined, IE: so(tr.ie) || undefined, DsEndereco: tr.endereco || undefined, NmMunicipio: tr.cidade || undefined, UF: tr.uf || undefined,
        Volumes: Number(tr.volumes) > 0 ? [{ QuantidadeVolume: Number(tr.volumes), Especie: tr.especie || 'VOLUME', PesoBruto: Number(tr.pesoBruto) || undefined, PesoLiquido: Number(tr.pesoLiquido) || undefined }] : undefined,
      },
    };
    return { ok: true, travas, avisos, itens, totais, payload: JSON.parse(JSON.stringify(payload)) };   // tira os vazios
  }

  // ── Entrada da nota de compra ─────────────────────────────────────────────
  // CFOP de entrada pelo que a compra é. Conferido com 119 itens lançados no SPED de 2026.
  const ENTRADA = { revenda: '102', uso: '556', ativo: '551', bonificacao: '910', garantia: '949', devolucao: '202', outro: '949' };
  const temST = i => ['10', '30', '60', '70', '61', '201', '202', '203', '500'].includes(String(i.cst || '')) || /^[56]4(01|03|05)$/.test(i.cfop || '');
  function cfopEntrada(tipo, ufEmitente, item) {
    const fim = temST(item) ? ({ revenda: '403', devolucao: '411' }[tipo] || ENTRADA[tipo]) : ENTRADA[tipo];
    return fim ? (ufEmitente === EMITENTE.uf ? '1' : '2') + fim : '';
  }
  // Só sugere o que o CFOP do fornecedor deixa claro. '' = a pessoa escolhe (revenda ou uso não dá para saber pela nota).
  function tipoEntrada(itens, ufEmitente, jaCompramos) {
    const f = String((itens[0] || {}).cfop || '').slice(1);
    if (f === '910') return 'bonificacao';
    if (['949', '915', '916'].includes(f)) return 'garantia';
    if (['201', '202', '410', '411'].includes(f)) return 'devolucao';
    if (['551', '552'].includes(f)) return 'ativo';
    if (/^65/.test(f)) return 'uso';
    return jaCompramos || ufEmitente !== EMITENTE.uf ? 'revenda' : '';
  }

  const api = { montar, imposto, reforma, ratear, docValido, origemRevenda, cfopEntrada, tipoEntrada, ORIGEM, IMPORTADO, FORMA, DIFAL };
  raiz.RCM_NF = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    if (require.main === module) {  // robô e teste: recebe uma nota (ou uma lista) e devolve o resultado de montar()
      let t = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', x => { t += x; }).on('end', () => {
        const d = JSON.parse(t);
        process.stdout.write(JSON.stringify(Array.isArray(d) ? d.map(montar) : montar(d)));
      });
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
