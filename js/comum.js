// comum.js — peças comuns das abas novas (Clientes, Funcionários, Catálogo, Orçamentos, OS nova, Fila).
// Bloco 1 em diante (16/12/2026). Cada aba nova se registra em RCM_PAGINAS e o navegarPara() do app.js chama.
window.RCM_PAGINAS = window.RCM_PAGINAS || {};

const RCM = {
  sb() {
    const c = window.RCM_ENTRAR && window.RCM_ENTRAR.cliente;
    if (!c) throw new Error('Sem login no banco. Aperte F5 e entre de novo.');
    return c;
  },
  // Chama o banco e devolve os dados; erro vira exceção com a mensagem do banco.
  async q(promessa) {
    const { data, error } = await promessa;
    if (error) throw RCM_ERROS.banco(error);
    return data;
  },
  // Lista inteira: o banco devolve no máximo 1.000 linhas por vez, e o que passava disso sumia da tela sem aviso (26/12/2026).
  // monta = () => a consulta, com uma ordem que não empata (o código ou o id por último), sem .limit().
  async todos(monta) {
    const tudo = [];
    for (;;) {
      const l = await RCM.q(monta().range(tudo.length, tudo.length + 999));
      tudo.push(...l);
      if (l.length < 1000) return tudo;
    }
  },
  // Formulário de cadastro (cliente, produto, fornecedor, funcionário): grava só o que a pessoa mudou em relação a "antes" (a linha como estava ao
  // abrir). Se outra pessoa mudou o mesmo campo nesse meio-tempo, pergunta. O que mudaram em outro campo fica.
  async mudar(tabela, chave, id, d, antes) {
    const igual = (a, b) => (a ?? '') === (b ?? '') || ([a, b].some(x => typeof x === 'number') && (a ?? '') !== '' && (b ?? '') !== '' && Number(a) === Number(b));
    const campos = Object.keys(d).filter(k => !igual(d[k], antes[k]));
    if (!campos.length) return;
    for (let vez = 0; vez < 4; vez++) {
      const [agora] = await RCM.q(RCM.sb().from(tabela).select([...new Set([...campos, 'atualizado_em'])].join(',')).eq(chave, id));
      if (!agora) throw new Error('Este cadastro não existe mais. Feche e abra a aba de novo.');
      const briga = campos.filter(k => !igual(agora[k], antes[k]) && !igual(agora[k], d[k]));
      if (briga.length) {
        const q = await RCM.q(RCM.sb().rpc('quem_mudou', { p_tabela: tabela, p_registro: String(id) })).catch(() => null) || {};
        const quem = !q.quem || /^rob/.test(q.quem) ? 'O robô' : q.quem;
        if (!window.confirm(`${quem} mudou este cadastro${q.quando ? ' às ' + new Date(q.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}, enquanto você editava.\n\n`
          + briga.map(k => `${RCM_HIST.nome(tabela, k)}\n   está: ${RCM_HIST.valor(tabela, k, agora[k])}\n   você pôs: ${RCM_HIST.valor(tabela, k, d[k])}`).join('\n')
          + '\n\nOK = fica o que você pôs.\nCancelar = não grava nada, e o que você digitou continua na tela.')) throw new Error('Nada foi gravado. O que você digitou continua aqui.');
      }
      const gravou = await RCM.q(RCM.sb().from(tabela).update(Object.fromEntries(campos.map(k => [k, d[k]]))).eq(chave, id).eq('atualizado_em', agora.atualizado_em).select(chave));
      if (gravou.length) return;   // nenhuma linha: alguém gravou entre a leitura e agora; confere de novo
      antes = { ...antes, ...Object.fromEntries(briga.map(k => [k, agora[k]])) };
    }
    throw new Error('Outra pessoa está gravando este cadastro agora. Tente de novo em um minuto.');
  },
  esc(t) {
    return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
  so(t) { return String(t ?? '').replace(/\D/g, ''); },
  mai(t) { return t ? String(t).toUpperCase() : null; },  // cidade e bairro em maiúsculas, como no Syndata
  doc(d) {
    const n = RCM.so(d);
    if (n.length === 14) return n.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    if (n.length === 11) return n.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    return d || '';
  },
  fone(t) {
    const n = RCM.so(t);
    if (n.length === 11) return n.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3');
    if (n.length === 10) return n.replace(/^(\d{2})(\d{4})(\d{4})$/, '($1) $2-$3');
    return n ? (t || '') : '';  // "( ) -" vazio do Syndata não aparece
  },
  cep(t) { const n = RCM.so(t); return n.length === 8 ? n.replace(/^(\d{5})(\d{3})$/, '$1-$2') : (t || ''); },
  moeda(v) { return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); },
  num(v) {  // "1.234,56" ou "1234.56" -> 1234.56
    if (typeof v === 'number') return v;
    let s = String(v ?? '').trim().replace(/[R$\s]/g, '');
    if (!s) return null;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');  // "8.000" é oito mil
    const n = Number(s);
    return isNaN(n) ? null : n;
  },
  data(iso) { return iso ? new Date(iso).toLocaleDateString('pt-BR') : ''; },
  dataHora(iso) {
    return iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  },
  esperar(fn, ms = 250) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  },
  toast(msg, tipo = 'info') {
    if (typeof mostrarToast === 'function') return mostrarToast(msg, tipo);
    alert(msg);
  },
  // Lê o formulário (campos com name) do modal aberto.
  ler(form) {
    const d = {};
    form.querySelectorAll('[name]').forEach(el => {
      d[el.name] = el.type === 'checkbox' ? el.checked : (el.value.trim() === '' ? null : el.value.trim());
    });
    return d;
  },
  campo(rotulo, nome, valor, extra = '') {
    return `<div class="form-group"><label>${rotulo}</label><input name="${nome}" value="${RCM.esc(valor ?? '')}" ${extra}></div>`;
  },
  // Receita: publica.cnpj.ws (com IE), reserva minhareceita.org. Igual ao rcm.py consultar_cnpj.
  async cnpj(cnpj) {
    const c = RCM.so(cnpj);
    if (c.length !== 14) throw new Error('CNPJ precisa de 14 números');
    try {
      const r = await fetch('https://publica.cnpj.ws/cnpj/' + c);
      if (!r.ok) throw new Error('publica.cnpj.ws ' + r.status);
      const d = await r.json();
      const e = d.estabelecimento || {};
      const uf = (e.estado || {}).sigla;
      const ies = (e.inscricoes_estaduais || []).filter(i => (i.estado || {}).sigla === uf);
      const ativa = ies.find(i => i.ativo);
      return {
        tipo: 'PJ', documento: c, nome: (d.razao_social || '').toUpperCase(),
        fantasia: (e.nome_fantasia || '').toUpperCase() || null,
        ie: ativa ? ativa.inscricao_estadual : (ies.length ? null : 'ISENTO'),
        ie_indicador: ativa ? 1 : 9,
        situacao_receita: e.situacao_cadastral || null,
        cep: RCM.so(e.cep) || null,
        logradouro: [e.tipo_logradouro, e.logradouro].filter(Boolean).join(' ').toUpperCase() || null,
        numero: e.numero || null, complemento: e.complemento || null, bairro: RCM.mai(e.bairro),
        cidade: RCM.mai((e.cidade || {}).nome), uf: uf || null, ibge: (e.cidade || {}).ibge_id || null,
        telefone: ((e.ddd1 || '') + (e.telefone1 || '')) || null,
        celular: ((e.ddd2 || '') + (e.telefone2 || '')) || null,
        email: (e.email || '').toLowerCase() || null,
        _fonte: 'Receita (publica.cnpj.ws)',
      };
    } catch (primeiro) {
      const r = await fetch('https://minhareceita.org/' + c);
      if (!r.ok) throw new Error('Receita fora do ar (' + primeiro.message + '). Tente de novo em 1 minuto.');
      const d = await r.json();
      return {
        tipo: 'PJ', documento: c, nome: (d.razao_social || '').toUpperCase(),
        fantasia: (d.nome_fantasia || '').toUpperCase() || null, ie: null, ie_indicador: null,
        situacao_receita: d.descricao_situacao_cadastral || null, cep: RCM.so(d.cep) || null,
        logradouro: [d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(' ').toUpperCase() || null,
        numero: d.numero || null, complemento: d.complemento || null, bairro: RCM.mai(d.bairro),
        cidade: RCM.mai(d.municipio), uf: d.uf || null, ibge: d.codigo_municipio_ibge || null,
        telefone: RCM.so(d.ddd_telefone_1) || null, celular: RCM.so(d.ddd_telefone_2) || null,
        email: (d.email || '').toLowerCase() || null,
        _fonte: 'Receita (minhareceita.org, sem IE: conferir antes de nota)',
      };
    }
  },
  // CNPJ -> cliente, para o orçamento e a OS. Já cadastrado: usa. Novo: busca na Receita e cadastra (a cópia para o
  // Syndata entra na fila sozinha). Empresa não ativa não é cadastrada sem "forcar": volta { inativa: ficha }.
  async clientePorCnpj(texto, forcar) {
    const doc = RCM.so(texto);
    if (doc.length !== 14) throw new Error('Digite os 14 números do CNPJ (com ou sem pontos).');
    const t0 = performance.now();
    const ja = await RCM.q(RCM.sb().from('clientes').select('codigo, nome').eq('documento', doc).limit(1));
    if (ja.length) return { codigo: ja[0].codigo, texto: `Já é cliente: ${ja[0].codigo} · ${ja[0].nome}` };
    const f = await RCM.cnpj(doc);
    if (!/^ativa/i.test(f.situacao_receita || '') && !forcar) return { inativa: f };
    const ficha = Object.fromEntries(Object.entries(f).filter(([k]) => !k.startsWith('_')));
    try {
      const c = await RCM.q(RCM.sb().from('clientes').insert({ ...ficha, origem: 'cnpj' }).select('codigo').single());
      return { codigo: c.codigo, texto: `Cliente ${c.codigo} cadastrado pela Receita (${((performance.now() - t0) / 1000).toFixed(1)} s)${f.ie ? ', IE ' + f.ie : ''}. Vai para o Syndata sozinho.` };
    } catch (e) {
      const m = /CLIENTE JÁ CADASTRADO: código (\d+)/.exec(e.message);  // outra pessoa cadastrou no mesmo instante
      if (m) return { codigo: Number(m[1]), texto: `Já é cliente: ${m[1]}` };
      throw e;
    }
  },
  avisoInativa(f, acao) {
    return `<p class="form-note"><strong>${RCM.esc(f.nome)}</strong> · ${RCM.esc(f.cidade || '')}/${RCM.esc(f.uf || '')} ·
      situação na Receita: <strong>${RCM.esc(f.situacao_receita || 'desconhecida')}</strong>.
      <button class="btn-secondary" onclick="${acao}">Cadastrar mesmo assim</button></p>`;
  },
  async cepBusca(cep) {
    const c = RCM.so(cep);
    if (c.length !== 8) throw new Error('CEP precisa de 8 números');
    const r = await fetch('https://viacep.com.br/ws/' + c + '/json/');
    const d = await r.json();
    if (d.erro) throw new Error('CEP não encontrado');
    return { cep: c, logradouro: (d.logradouro || '').toUpperCase() || null, bairro: RCM.mai(d.bairro),
             cidade: RCM.mai(d.localidade), uf: d.uf || null, ibge: Number(d.ibge) || null };
  },
  dataBr(iso) { return iso ? new Date(String(iso).slice(0, 10) + 'T12:00').toLocaleDateString('pt-BR') : ''; },
  hoje() { return RCM.dia(); },
  dia(quando) { const d = quando ? new Date(quando) : new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); },  // o dia daqui, não o de Londres
  endereco(c) {
    c = c || {};
    return [[c.logradouro, c.numero].filter(Boolean).join(', '), c.bairro, [c.cidade, c.uf].filter(Boolean).join('/')].filter(Boolean).join(' – ');
  },
  // Modelo de PDF (modelos/*.html): {{campo}}, {{&campo}} (HTML pronto) e o bloco <!--ITEM-->. Igual ao preencher() do orcamento_pdf.py.
  preencher(modelo, d) {
    const a = modelo.indexOf('<!--ITEM-->'), b = modelo.indexOf('<!--/ITEM-->');
    const bloco = modelo.slice(a + 11, b);
    const troca = (t, obj) => t.replace(/\{\{(&?)(\w+)\}\}/g, (_, cru, k) => cru ? (obj[k] ?? '') : RCM.esc(obj[k] ?? ''));
    let t = modelo.slice(0, a) + d.itens.map(it => troca(bloco, it)).join('') + modelo.slice(b + 12);
    t = troca(t, d);
    return t.replace(/(<br>\s*){2,}/g, '<br>').replace(/<br>\s*<\/div>/g, '</div>');
  },
  async modelo(nome) {
    const r = await fetch(`modelos/${nome}.html`, { cache: 'no-cache' });
    if (!r.ok) throw new Error('Não abri o modelo do PDF. Aperte F5 e tente de novo.');
    return r.text();
  },
  // Situação da cópia para o Syndata (fila) de vários registros de uma vez: { ref: linha mais nova }.
  async fila(tipo, refs) {
    if (!refs.length) return {};
    const linhas = await RCM.q(RCM.sb().from('fila').select('ref, situacao, resultado, criado_em, feito_em')
      .eq('tipo', tipo).in('ref', refs.map(String)).order('criado_em', { ascending: false }));
    const m = {};
    for (const l of linhas) if (!m[l.ref]) m[l.ref] = l;
    return m;
  },
  seloFila(l, codigoSyndata) {
    if (codigoSyndata) return `<span class="badge badge-entregue" title="Código no Syndata">Syndata ${RCM.esc(codigoSyndata)}</span>`;
    if (!l) return '<span class="badge" title="Ainda não está no Syndata">só aqui</span>';
    const nomes = { pendente: 'na fila', fazendo: 'robô fazendo', feito: 'no Syndata', erro: 'erro no robô', manual: 'fazer à mão', cancelado: 'cancelado' };
    const cls = { pendente: 'badge-pendente', fazendo: 'badge-parcial', feito: 'badge-entregue', erro: 'badge-aberto', manual: 'badge-aberto', cancelado: '' };
    return `<span class="badge ${cls[l.situacao] || ''}" title="${RCM.esc(l.resultado || '')}">${nomes[l.situacao] || l.situacao}</span>`;
  },
};
window.RCM = RCM;
