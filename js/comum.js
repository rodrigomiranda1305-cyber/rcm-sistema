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
    if (error) throw new Error(error.message || String(error));
    return data;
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
  async cepBusca(cep) {
    const c = RCM.so(cep);
    if (c.length !== 8) throw new Error('CEP precisa de 8 números');
    const r = await fetch('https://viacep.com.br/ws/' + c + '/json/');
    const d = await r.json();
    if (d.erro) throw new Error('CEP não encontrado');
    return { cep: c, logradouro: (d.logradouro || '').toUpperCase() || null, bairro: RCM.mai(d.bairro),
             cidade: RCM.mai(d.localidade), uf: d.uf || null, ibge: Number(d.ibge) || null };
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
