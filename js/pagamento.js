// pagamento.js — lê a forma de pagamento escrita no orçamento e monta as parcelas (regras do Rodrigo, 16/12/2026):
//   PIX, dinheiro e entrada: no dia do orçamento · boleto: o 1º sempre em 30 dias, os outros de 30 em 30 (a não ser que
//   o texto diga os dias) · cartão: o valor da parcela. Vale com uma ou com várias formas ("1.000 no pix + 12x o restante").
// Datas mudadas à mão (17/12): o 4º parâmetro, { "opção.linha.parcela": "2027-01-15" }, troca só a data daquela parcela.
//   Linha sem data calculada (cartão, "na entrega") aceita uma data na chave "opção.linha.0" e ela sai escrita ao lado.
// Uma conta só para a tela (js/orcamentos.js) e para o robô do PDF (orcamento_pdf.py chama este arquivo pelo Node).
// O que ele não entende sai como foi escrito: nunca inventa valor nem data.
(function (raiz) {
  const r2 = v => Math.round((Number(v) || 0) * 100 + 1e-7) / 100;
  const moeda = v => 'R$ ' + r2(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const somaDias = (iso, d) => { const x = new Date(iso + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
  const dataBr = iso => iso.split('-').reverse().join('/');
  const num = s => /^\d+\.\d{1,2}$/.test(s) ? Number(s) : Number(s.replace(/\./g, '').replace(',', '.'));
  const VAL = '\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+[.,]\\d{1,2}|\\d+';

  const FORMAS = [
    ['boleto', /\bboletos?\b/, 'Boleto'], ['cheque', /\bcheques?\b/, 'Cheque'], ['debito', /\bdebito\b/, 'Cartão de débito'],
    ['link', /\blink\b/, 'Link de pagamento'], ['credito', /\bcartao\b|\bcartoes\b|\bcredito\b/, 'Cartão de crédito'], ['pix', /\bpix\b/, 'PIX'],
    ['dinheiro', /\bdinheiro\b|\bespecie\b/, 'Dinheiro'], ['transferencia', /\btransferencia\b|\bted\b|\bdeposito\b/, 'Transferência'], ['permuta', /\bpermuta\b/, 'Permuta']];
  const ROTULO = Object.fromEntries(FORMAS.map(f => [f[0], f[2]]));
  const A_PRAZO = ['boleto', 'cheque'], NO_CARTAO = ['credito', 'link'];
  // palavras que ele sabe o que são; sobrou outra, o texto original também vai para o papel
  const SABE = /\b(pix|boletos?|cheques?|cartao|cartoes|credito|debito|link|pagamento|pagto|pgto|dinheiro|especie|transferencia|ted|deposito|permuta|bancario|de|do|da|dos|das|no|na|nos|nas|em|a|o|os|as|ao|com|sem|juros|entrada|sinal|restante|resto|saldo|vista|reais|real|r|x|vez|vezes|parcelas?|parcelado|parcelada|iguais|mensal|mensais|dias?|dd|ddl|d|e|mais|ou|para|pra|por|pelo|pela|via|cada|valor|total|entrega|retirada|instalacao|montagem|ato|hoje|agora|hora|ate|pre|antecipad[oa]|primeir[oa])\b/g;
  const NUMERO = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12 };

  function limpo(texto) {
    return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/\s*\n\s*/g, ' + ')
      .replace(/\b([scp])\/\s*/g, (_, l) => ({ s: 'sem ', c: 'com ', p: 'para ' }[l]))
      .replace(/\b(?:dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\b/g, w => NUMERO[w])
      .replace(/\b(\d+(?:[.,]\d+)?)\s*mil\b/g, (_, n) => String(Math.round(Number(n.replace(',', '.')) * 1000)))
      .replace(/\bmil\b/g, '1000')
      .replace(/\bmetade\b/g, '50%')
      .replace(/\s+/g, ' ').trim();
  }

  // "30, 60 e 90 dias", "30-60-90", "30 60 90" -> "30/60/90" (data como 10/12 fica como está)
  function juntaDias(t) {
    return t.replace(/(^|[^\d.,$\/])(\d{2,3}(?:(?:\s*[\/,-]\s*|\s+e\s+|\s+)\d{2,3})+)(?![\d\/]|[.,]\d|\s*(?:x\b|%|reais|vezes|parcelas))/g, (tudo, antes, lista) => {
      if (/^\d+,\d\d$/.test(lista)) return tudo;  // "18,92" é dinheiro
      const n = lista.match(/\d+/g).map(Number);
      const dias = n.every((v, i) => !i || v > n[i - 1]) && n[0] <= 60 && n[n.length - 1] <= 400 && !(n.length === 2 && n[1] <= 12);
      return dias ? antes + n.join('/') : tudo;
    });
  }

  function lerParte(p, dia) {
    const l = { vezes: null, dias: [], datas: [], valor: null, parcela: null, forma: '', nEntende: false };
    let f = FORMAS.filter(([, re]) => re.test(p)).map(x => x[0]);
    if (f.includes('debito') || f.includes('link')) f = f.filter(k => k !== 'credito');
    if (f.length > 1) l.nEntende = true;
    l.forma = f[0] || '';
    l.entrada = /\b(entrada|sinal)\b/.test(p) && !/sem (entrada|sinal)/.test(p);
    l.vista = /\b(a vista|no ato|agora|hoje|na hora|antecipad[oa])\b/.test(p);
    l.semData = /\b(apos|depois|faturad[oa]s?)\b|\bd[aeo] (entrega|instalacao|montagem|retirada|nota|nf|nfe|emissao|faturamento)\b/.test(p);  // conta de outro dia
    l.ate = /\bate \d/.test(p);
    l.naEntrega = /\b(na|no|contra) (entrega|retirada|instalacao|montagem)\b/.exec(p);
    l.juros = /sem juros/.test(p) ? 'sem' : /com juros/.test(p) ? 'com' : '';
    let s = p;
    const tira = (re, usa) => { const m = re.exec(s); if (m) { usa(m); s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); } return !!m; };
    // "10x de 899": o valor é o da parcela
    tira(new RegExp(`(\\d{1,2})\\s*(?:x|vezes|parcelas?)\\s*(?:iguais\\s*)?(?:de\\s*)?(?:r\\$\\s*)?(${VAL})(?![\\d\\/]|[.,]\\d|\\s*(?:%|dias?\\b|d\\b|x\\b))`),
      m => { l.vezes = Number(m[1]); l.parcela = num(m[2]); l.valor = r2(l.vezes * l.parcela); });
    if (!l.vezes) tira(/(\d{1,2})\s*(?:x|vez|vezes|parcelas?|boletos|cheques)(?![a-z])/, m => { l.vezes = Number(m[1]); });
    while (tira(/\d{1,3}(?:\/\d{1,4})+(?:\s*dias?\b)?/, m => {
      const n = m[0].match(/\d+/g).map(Number);
      if (n[1] <= 12 && n[0] <= 31 && (n.length === 2 || (n.length === 3 && n[2] > 23))) {  // data escrita: 10/01 ou 10/01/2027
        const dois = x => String(x).padStart(2, '0');
        let ano = n[2] ? (n[2] < 100 ? 2000 + n[2] : n[2]) : Number(dia.slice(0, 4));
        if (!n[2] && `${ano}-${dois(n[1])}-${dois(n[0])}` < dia) ano++;
        l.datas.push(`${ano}-${dois(n[1])}-${dois(n[0])}`);
      } else l.dias.push(...n);
    }));
    tira(/(\d{1,3})\s*(?:dias?|ddl|dd|d)\b/, m => l.dias.push(Number(m[1])));
    if (l.valor == null) tira(/(\d{1,3}(?:[.,]\d+)?)\s*%/, m => { l.pct = Number(m[1].replace(',', '.')); });
    if (l.valor == null && l.pct == null) {
      tira(new RegExp(`r\\$\\s*(${VAL})(?!\\d)`), m => { l.valor = num(m[1]); })
        || tira(new RegExp(`(${VAL})\\s*rea(?:is|l)\\b`), m => { l.valor = num(m[1]); })
        || tira(/\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+,\d{2}|\d{3,}/, m => { l.valor = num(m[0]); });
    }
    const prazos = l.dias.length + l.datas.length;
    if (/\d/.test(s) || /\b(desconto|acrescimo)\b/.test(p)) l.nEntende = true;  // sobrou número, ou é conta de outro campo
    if ((NO_CARTAO.includes(l.forma) && prazos) || (l.vezes && prazos > l.vezes)) l.nEntende = true;
    l.quantas = !l.vezes && !prazos && /\b(boletos|cheques|parcelad[oa]|parcelas|vezes)\b/.test(p);
    l.claro = !!(l.forma || l.vezes || l.entrada || l.vista || l.naEntrega || prazos);
    l.tem = !!(l.claro || l.valor || l.pct || /\b(restante|resto|saldo)\b/.test(p));
    return l;
  }

  function quando(l, dia, passo) {  // datas de vencimento
    const datas = l.datas.length ? [...l.datas] : l.dias.map(d => somaDias(dia, d));
    if (!datas.length) datas.push(A_PRAZO.includes(l.forma) && !l.vista && !l.entrada ? somaDias(dia, passo) : dia);
    while (datas.length < (l.vezes || 1)) datas.push(somaDias(datas[datas.length - 1], passo));
    return datas;
  }

  function linha(l, dia, passo, primeira) {
    const cartao = NO_CARTAO.includes(l.forma) || (!l.forma && !l.entrada && l.vezes > 1 && l.juros);
    const r = { forma: l.forma || (cartao ? 'credito' : ''), valor: r2(l.valor), vezes: l.vezes || Math.max(l.dias.length, 1), datas: [], detalhe: '' };
    const entrada = l.entrada || (!l.claro && primeira);
    r.rotulo = r.forma ? ROTULO[r.forma] : entrada ? 'Entrada' : l.vezes > 1 ? 'Parcelado' : l.naEntrega ? 'Pagamento'
      : l.dias.length || l.datas.length ? 'A prazo' : l.vista ? 'À vista' : 'Restante';
    if (l.entrada && r.forma) r.rotulo = 'Entrada · ' + r.rotulo;
    const local = l.naEntrega ? l.naEntrega[0] : '';
    if (cartao || r.rotulo === 'Parcelado' || local || l.semData) {
      if (l.juros === 'com') r.detalhe = `${r.vezes}x com juros`;
      else if (r.vezes > 1) { r.parcela = l.parcela || r2(r.valor / r.vezes); r.detalhe = `${l.ate ? 'em até ' : ''}${r.vezes}x de ${moeda(r.parcela)}${l.juros ? ' sem juros' : ''}`; }
      r.detalhe = [r.detalhe, local].filter(Boolean).join(' ');
      return r;
    }
    if (!l.claro && !primeira) return r;  // "o restante", sem dizer como nem quando
    const datas = quando(l, dia, passo), n = datas.length;
    r.vezes = n;
    const cada = l.parcela || Math.floor(r.valor * 100 / n + 1e-6) / 100;
    r.datas = datas.map((d, i) => ({ data: d, valor: i === n - 1 ? r2(r.valor - cada * (n - 1)) : cada }));  // os centavos que sobram vão na última
    if (n > 1) r.rotulo += ` ${n}x`; else r.detalhe = dataBr(datas[0]);
    return r;
  }

  // -> { opcoes: [[linhas]], aviso, texto }   opcoes vazio = não deu para calcular: vale o texto
  function ler(texto, total, dia, editadas) {
    const r = calcular(texto, total, dia), ed = editadas && typeof editadas === 'object' ? editadas : {};
    const iso = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    r.opcoes.forEach((op, o) => op.forEach((l, i) => {
      l.chave = `${o}.${i}`;
      if (l.datas.length) {
        l.datas.forEach((d, p) => { if (iso(ed[`${o}.${i}.${p}`])) d.data = ed[`${o}.${i}.${p}`]; });
        if (l.datas.length === 1) l.detalhe = dataBr(l.datas[0].data);
      } else if (iso(ed[`${o}.${i}.0`])) {
        l.quando = ed[`${o}.${i}.0`];
        l.detalhe = [l.detalhe, dataBr(l.quando)].filter(Boolean).join(' · ');
      }
    }));
    return r;
  }

  function calcular(texto, total, dia) {
    const r = { opcoes: [], aviso: '', texto: String(texto || '').trim(), mostraTexto: false };
    const soTexto = aviso => { r.opcoes = []; r.aviso = aviso || ''; return r; };
    total = r2(total);
    let t = limpo(r.texto), passo = /\bquinzena/.test(t) ? 15 : /\bsemana/.test(t) ? 7 : 30;
    if (!t || !(total > 0)) return r;
    t = t.replace(/\b(?:de )?(\d{1,3}) em \1\b(?: dias?\b)?|\b(?:a )?cada (\d{1,3}) dias?\b/g, (_, a, b) => { passo = Number(a || b); return ' '; });
    t = juntaDias(t).replace(/([a-z])\s*\/\s*(?=[a-z])/g, /\d{3,}|\d,\d|\d\s*%|\brest|\bsaldo|\bentrada|\bsinal/.test(t) ? '$1 + ' : '$1 ou ');
    if (/[a-z]{2,}/.test(t.replace(/[^a-z\s]/g, ' ').replace(SABE, ' '))) r.mostraTexto = true;
    if (/ ou /.test(t) && !/\+|entrada|sinal/.test(t)) t = t.replace(/,\s+/g, ' ou ');  // "pix, boleto ou cartão"
    t = t.replace(/(^|[+,;] ?| e )([^\d+,;]*?)\s*,\s+(?=\d{1,2}\s*(?:x|vez|vezes|parcelas)\b)/g, '$1$2 ');  // "no boleto, 6x" é uma forma só
    const alternativas = t.split(/\s+ou\s+/);
    for (const a of alternativas) {
      const partes = [];
      for (const p of a.split(/\s*\+\s*|\s+e\s+|;\s*|,\s+|\s+mais\s+|\s+[\/–-]\s+/).map(x => x.trim()).filter(Boolean)) {
        const l = lerParte(p, dia), antes = partes[partes.length - 1];
        // "boleto 10/01, 10/02 e 10/03": data solta é da forma que veio antes
        if (antes && l.datas.length && !l.forma && !l.vezes && !l.entrada && l.valor == null && l.pct == null && !l.nEntende) antes.datas.push(...l.datas);
        else if (l.tem) partes.push(l);
        if (l.semData) r.mostraTexto = true;
      }
      if (!partes.length) return soTexto();
      if (partes.some(l => l.quantas)) return soTexto('Diga em quantas vezes que eu calculo as parcelas. Ex.: boleto 3x.');
      // parte vaga ("o resto a gente vê"): no papel sai só o que a pessoa escreveu
      if (partes.some((l, i) => l.nEntende || (!l.claro && (r.mostraTexto || partes.length === 1 || (i && l.valor != null)))))
        return soTexto(/\b(desconto|acrescimo)\b/.test(t) ? 'Desconto dentro do pagamento eu não calculo: ponha no campo Desconto.'
          : 'Não entendi para calcular. Separe as formas com "+". Ex.: 1.000 no pix + 10x no cartão.');
      for (const l of partes) if (l.pct != null) l.valor = r2(total * l.pct / 100);
      const sem = partes.filter(l => l.valor == null);
      const soma = r2(partes.reduce((s, l) => s + (l.valor || 0), 0)), falta = r2(total - soma);
      if (sem.length > 1) return soTexto('Diga o valor de cada forma que eu calculo as parcelas. Ex.: 1.000 no pix + 10x no cartão.');
      if (sem.length === 1) {
        if (falta <= 0) return soTexto(`As formas passam do total (${moeda(total)}).`);
        sem[0].valor = falta;
      } else if (falta && alternativas.length === 1) {  // só centavo de parcela arredondada passa; conta que não fecha não vai para o papel
        const l = partes.find(x => x.parcela);
        if (!l || Math.abs(falta) > 0.01 * l.vezes) return soTexto(`As formas somam ${moeda(soma)} e o total é ${moeda(total)}.`);
        l.valor = r2(l.valor + falta);
      }
      r.opcoes.push(partes.map((l, i) => linha(l, dia, passo, !i)));
    }
    return r;
  }

  // Campos de data para a tela: cada parcela (ou a linha, se ela não tem data calculada) com o seu. acao = nome da
  // função da tela, chamada com (chave, data). Sem parcelas calculadas devolve ''.
  function campos(texto, total, dia, editadas, acao, travado) {
    const r = ler(texto, total, dia, editadas);
    if (!r.opcoes.length) return '';
    const dis = travado ? 'disabled' : '';
    const um = (chave, rotulo, valor) => `<label class="pg-data"><span>${esc(rotulo)}</span><input type="date" value="${esc(valor || '')}" ${dis} onchange="${acao}('${chave}', this.value)"></label>`;
    return r.opcoes.map((op, o) => (r.opcoes.length > 1 ? `<div class="pg-data-op">Opção ${o + 1}</div>` : '') + op.map(l => l.datas.length
      ? l.datas.map((d, p) => um(`${l.chave}.${p}`, `${l.rotulo.replace(/ \d+x$/, '')}${l.datas.length > 1 ? ` ${p + 1}ª` : ''} · ${moeda(d.valor)}`, d.data)).join('')
      : um(`${l.chave}.0`, `${l.rotulo} · ${moeda(l.valor)}`, l.quando)).join('')).join('');
  }

  function html(texto, total, dia, editadas) {
    const r = ler(texto, total, dia, editadas);
    const escrito = `<div class="pg-t">${esc(r.texto || 'A combinar')}</div>`;
    if (!r.opcoes.length) return escrito;
    const um = l => `<div class="pg"><span class="pg-f">${esc(l.rotulo)}</span><span class="pg-d">${esc(l.detalhe)}</span><span class="pg-v">${moeda(l.valor)}</span></div>`
      + (l.datas.length > 1 ? `<div class="pg-b">${l.datas.map((d, i) => `<span>${i + 1}ª · ${dataBr(d.data)} · ${moeda(d.valor)}</span>`).join('')}</div>` : '');
    return (r.mostraTexto ? escrito : '') + r.opcoes.map(o => o.map(um).join('')).join('<div class="pg-ou">ou</div>');
  }

  const api = { ler, html, campos };
  raiz.RCM_PAGTO = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    if (require.main === module) {  // robô: recebe {texto, total, dia} e devolve {html, aviso}
      let e = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', x => { e += x; }).on('end', () => {
        const d = JSON.parse(e);
        process.stdout.write(JSON.stringify({ html: html(d.texto, d.total, d.dia, d.datas), aviso: ler(d.texto, d.total, d.dia).aviso }));
      });
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
