// ============================================================
// pdf-extractor.js — Extração e parse de PDFs de pedido RCM
// ============================================================

// Configura worker do PDF.js (local)
if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'libs/pdf.worker.min.js';
}

const PDFExtractor = {

  // ── Entrada principal ────────────────────────────────────
  async extrair(file) {
    if (typeof pdfjsLib === 'undefined') {
      throw new Error('PDF.js não carregado. Verifique sua conexão com a internet.');
    }

    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;

    const linhas = [];
    for (let pag = 1; pag <= pdf.numPages; pag++) {
      const page = await pdf.getPage(pag);
      const tc = await page.getTextContent();
      const vp = page.getViewport({ scale: 1 });
      const linhasPagina = this._agruparLinhas(tc.items, vp.height);
      linhas.push(...linhasPagina);
    }

    return this._parsearRCM(linhas);
  },

  // ── Entrada principal: Ordem de Serviço (Assistência) ────
  async extrairOS(file) {
    if (typeof pdfjsLib === 'undefined') {
      throw new Error('PDF.js não carregado. Verifique sua conexão com a internet.');
    }

    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;

    const linhas = [];
    for (let pag = 1; pag <= pdf.numPages; pag++) {
      const page = await pdf.getPage(pag);
      const tc = await page.getTextContent();
      const vp = page.getViewport({ scale: 1 });
      const linhasPagina = this._agruparLinhas(tc.items, vp.height);
      linhas.push(...linhasPagina);
    }

    return this._parsearOS(linhas);
  },

  // ── Agrupa itens de texto em linhas por posição Y ────────
  _agruparLinhas(items, altPagina) {
    const mapa = {};
    const TOL = 4; // tolerância em px para considerar mesma linha

    for (const item of items) {
      if (!item.str || !item.str.trim()) continue;
      const y = Math.round((altPagina - item.transform[5]) / TOL) * TOL;
      if (!mapa[y]) mapa[y] = [];
      mapa[y].push({ x: item.transform[4], texto: item.str });
    }

    return Object.entries(mapa)
      .sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]))
      .map(([y, its]) => ({
        y: parseFloat(y),
        texto: its.sort((a, b) => a.x - b.x).map(i => i.texto).join(' '),
        itens: its.sort((a, b) => a.x - b.x)
      }));
  },

  // ── Parser principal do formato RCM ─────────────────────
  _parsearRCM(linhas) {
    const textoCompleto = linhas.map(l => l.texto).join('\n');
    const cliente = this._extrairCliente(textoCompleto, linhas);
    cliente.cnpj  = this._extrairCNPJ(textoCompleto);

    return {
      numeroPedido:       this._extrairNumeroPedido(textoCompleto, linhas),
      data:               this._extrairData(textoCompleto, linhas),
      cliente,
      cidade:             this._extrairCidade(textoCompleto),
      itens:              this._extrairItens(textoCompleto, linhas),
      valorTotal:         this._extrairValorTotal(textoCompleto, linhas),
      recebimentoEntrega: '',
    };
  },

  // ── Cidade ───────────────────────────────────────────────
  _extrairCidade(texto) {
    // Padrão: "CIDADE - UF, CEP" ex: "CANARANA - MT, 78640-000"
    const m = texto.match(/([A-ZÁÉÍÓÚÃÕÂÊÎÇÀÜ][A-ZÁÉÍÓÚÃÕÂÊÎÇÀÜa-záéíóúãõâêîçàü\s]+?)\s*-\s*([A-Z]{2})\s*[,\s]\s*\d{5}-?\d{3}/);
    if (m) return `${m[1].trim()} - ${m[2]}`;
    return '';
  },

  // ── CNPJ ─────────────────────────────────────────────────
  _extrairCNPJ(texto) {
    const m = texto.match(/CNPJ\s*:\s*([\d]{2}\.[\d]{3}\.[\d]{3}\/[\d]{4}-[\d]{2})/i)
           || texto.match(/CNPJ\s*:\s*([\d]{14})/i);
    return m ? m[1].trim() : '';
  },

  // ── Número do pedido ─────────────────────────────────────
  _extrairNumeroPedido(texto, linhas) {
    // Alta prioridade: busca "Nº 5365" ou "N° 5365" no cabeçalho (primeiras 10 linhas)
    // para não confundir com telefone ou outros números no documento
    const cabecalho = linhas.slice(0, 10).map(l => l.texto).join('\n');
    const padroesAlta = [
      /[Pp][Ee][Dd][Ii][Dd][Oo].*?N[°º]\s*(\d+)/,
      /N[°º]\s*(\d+)/,
    ];
    for (const p of padroesAlta) {
      const m = cabecalho.match(p);
      if (m) return m[1].trim();
    }

    // Padrões secundários no texto completo
    const padroes = [
      /[Pp]edido\s+[Nn][°oº\.]*\s*:?\s*(\d+)/,
      /[Nn][°oº]\s*[Pp]edido\s*:?\s*(\d+)/,
      /PEDIDO\s+(?:N[°oº]|Nº)\s*:?\s*(\d+)/i,
      /[Pp]ed\.?\s*[Nn][°oº]?\s*:?\s*(\d+)/,
      /[Nn]úmero\s+[Pp]edido\s*:?\s*(\d+)/i,
    ];
    for (const p of padroes) {
      const m = texto.match(p);
      if (m) return m[1].trim();
    }

    return '';
  },

  // ── Data ─────────────────────────────────────────────────
  _extrairData(texto, linhas) {
    const m = texto.match(/(\d{2})[\/\-](\d{2})[\/\-](\d{2,4})/);
    if (m) {
      let [, d, mes, ano] = m;
      if (ano.length === 2) ano = '20' + ano;
      return `${ano}-${mes.padStart(2,'0')}-${d.padStart(2,'0')}`;
    }
    return '';
  },

  // ── Cliente ──────────────────────────────────────────────
  _extrairCliente(texto, linhas) {
    const res = { codigo: '', nome: '' };

    // Procura linha com "Cliente"
    for (const linha of linhas) {
      const t = linha.texto;
      if (!/[Cc]liente/i.test(t)) continue;

      // Remove o rótulo "Cliente:"
      const sem = t.replace(/.*[Cc]liente\s*[:–\-]?\s*/i, '').trim();
      if (!sem || sem.length < 2) continue;

      // Tenta separar código numérico do nome
      const cNome = sem.match(/^(\d+)\s+(.{3,})/) || sem.match(/^(\w{2,8})\s+[-–]?\s*(.{3,})/);
      if (cNome) {
        res.codigo = cNome[1];
        res.nome   = this._limparNomeCliente(cNome[2].trim());
      } else {
        res.nome = this._limparNomeCliente(sem);
      }
      break;
    }

    // Fallback: padrões no texto completo
    if (!res.nome) {
      const padroes = [
        /[Cc]liente\s*[:]\s*(?:(\d+)\s+)?(.{5,60})(?:\n|$)/,
        /[Cc]ód\.?\s*[Cc]liente\s*[:]\s*(\w+)\s+(.{5,60})(?:\n|$)/,
      ];
      for (const p of padroes) {
        const m = texto.match(p);
        if (m) {
          if (m[1] && m[2]) { res.codigo = m[1]; res.nome = this._limparNomeCliente(m[2].trim()); }
          else if (m[1])    { res.nome = this._limparNomeCliente(m[1].trim()); }
          break;
        }
      }
    }

    return res;
  },

  // ── Limpa lixo do nome do cliente ───────────────────────
  _limparNomeCliente(nomeRaw) {
    // Prioridade: usar "Nome Fantasia:" se presente
    const nfMatch = nomeRaw.match(/[Nn]ome\s+[Ff]antasia\s*:\s*(.{3,})/);
    if (nfMatch) return nfMatch[1].trim();

    // Remove traço/espaços iniciais
    let nome = nomeRaw.replace(/^[-–\s]+/, '');
    // Remove CNPJ ou número parcial no início: ex. "64.295.716 " ou "12.345.678/0001-90 "
    nome = nome.replace(/^\d[\d\.\/\-]{4,}\s+/, '');
    // Remove "Nome Fantasia: ..." caso apareça no meio
    nome = nome.replace(/\s*[Nn]ome\s+[Ff]antasia\s*:.*$/, '').trim();
    return nome;
  },

  // ── Itens da tabela ──────────────────────────────────────
  _extrairItens(texto, linhas) {
    const itens = [];
    let dentroTabela = false;
    let cabecalhoEncontrado = false;

    for (let i = 0; i < linhas.length; i++) {
      const t = linhas[i].texto;

      // Detecta cabeçalho da tabela de produtos
      if (!cabecalhoEncontrado && /[Cc][oó]d.*[Dd]escr|[Qq]tde.*[Uu]n|[Vv]r\.?\s*[Uu]nit|[Qq]uantidade/i.test(t)) {
        cabecalhoEncontrado = true;
        dentroTabela = true;
        continue;
      }

      // Detecta fim da tabela
      if (dentroTabela && /[Tt]otal\s*[Ll][íi]quido|[Tt]otal\s*[Gg]eral|[Ss]ub[-\s]?[Tt]otal|[Vv]alor\s*[Tt]otal\s*[Pp]edido/i.test(t)) {
        break;
      }

      if (dentroTabela) {
        const item = this._parsearLinhaItem(t);
        if (item) itens.push(item);
      }
    }

    // Se não achou via tabela, tenta varrer tudo
    if (itens.length === 0) {
      for (const linha of linhas) {
        const item = this._parsearLinhaItem(linha.texto);
        if (item && item.quantidade > 0 && item.valorTotal > 0) {
          itens.push(item);
        }
      }
    }

    return itens;
  },

  // ── Parse de uma linha de item ───────────────────────────
  _parsearLinhaItem(texto) {
    const t = texto.trim();
    if (!t || t.length < 8) return null;

    // Número BR: 1.234,56
    const N = '[\\d]+(?:[\\.,][\\d]+)*';
    const UNIDS = 'UN|PC|CX|KG|LT|MT|M2|M3|PAR|KIT|GL|SC|BD|RL|FD|FR|PT|JG|DZ|GR|ML|FLS|PCS|CT|SQ|TP';

    // Padrão completo: Código Descrição Marca Qtde UN VrUnit VrTotal
    const p1 = new RegExp(
      `^(\\S+)\\s+(.+?)\\s+(\\S+)\\s+(${N})\\s+(${UNIDS})\\s+(${N})\\s+(${N})\\s*$`, 'i'
    );
    // Sem unidade explícita
    const p2 = new RegExp(
      `^(\\S+)\\s+(.+?)\\s+(${N})\\s+(${N})\\s+(${N})\\s*$`
    );
    // Código + Descrição + Qtde + VrUnit + VrTotal (sem marca)
    const p3 = new RegExp(
      `^(\\S+)\\s+(.{5,})\\s+(${N})\\s+(${N})\\s*$`
    );

    let m;

    m = t.match(p1);
    if (m) {
      return {
        codigo:       m[1],
        descricao:    m[2].trim(),
        marca:        m[3].trim(),
        quantidade:   this._parseNum(m[4]),
        unidade:      m[5].toUpperCase(),
        valorUnitario: this._parseNum(m[6]),
        valorTotal:   this._parseNum(m[7]),
      };
    }

    m = t.match(p2);
    if (m) {
      return {
        codigo:       m[1],
        descricao:    m[2].trim(),
        marca:        '',
        quantidade:   this._parseNum(m[3]),
        unidade:      'UN',
        valorUnitario: this._parseNum(m[4]),
        valorTotal:   this._parseNum(m[5]),
      };
    }

    // Linha provavelmente é continuação de descrição longa — ignorar
    return null;
  },

  // ── Valor total do pedido ────────────────────────────────
  _extrairValorTotal(texto, linhas) {
    const padroes = [
      /[Tt]otal\s*[Ll][íi]quido\s*[R$:\s]*([\d.,]+)/,
      /[Tt]otal\s*[Gg]eral\s*[R$:\s]*([\d.,]+)/,
      /[Vv]alor\s*[Tt]otal\s*[R$:\s]*([\d.,]+)/,
      /[Tt]otal\s*[Pp]edido\s*[R$:\s]*([\d.,]+)/,
      /TOTAL\s*R?\$?\s*([\d.,]+)/i,
    ];

    for (const p of padroes) {
      const m = texto.match(p);
      if (m) return this._parseNum(m[1]);
    }
    return 0;
  },

  // ══════════════════════════════════════════════════════
  // Parser de Ordem de Serviço (Assistência Técnica RCM)
  // ══════════════════════════════════════════════════════
  _parsearOS(linhas) {
    const textoCompleto = linhas.map(l => l.texto).join('\n');
    const cliente = this._extrairClienteOS(textoCompleto, linhas);
    cliente.cnpj  = this._extrairCNPJ(textoCompleto);

    return {
      numeroOS:         this._extrairNumeroOS(textoCompleto, linhas),
      dataAbertura:      this._extrairDataAberturaOS(textoCompleto),
      cliente,
      cidade:            this._extrairCidadeOS(textoCompleto, linhas),
      descricaoServico:  this._extrairDescricaoServicoOS(textoCompleto, linhas),
      itens:             this._extrairItensOS(textoCompleto, linhas),
      valorTotal:        this._extrairTotalPagarOS(textoCompleto),
      recebimentoEntrega: '',
    };
  },

  // ── Número da OS — "Nº" no canto superior direito ───────
  _extrairNumeroOS(texto, linhas) {
    const cabecalho = linhas.slice(0, 10).map(l => l.texto).join('\n');
    const padroesAlta = [
      /[Oo]rdem\s+de\s+[Ss]erv[iі]ço.*?N[°º]\s*(\d+)/,
      /O\.?S\.?\s*N[°º]?\s*:?\s*(\d+)/,
      /N[°º]\s*(\d+)/,
    ];
    for (const p of padroesAlta) {
      const m = cabecalho.match(p);
      if (m) return m[1].trim();
    }
    const m = texto.match(/N[°º]\s*(\d+)/);
    return m ? m[1].trim() : '';
  },

  // ── Data de Abertura ─────────────────────────────────────
  _extrairDataAberturaOS(texto) {
    const m = texto.match(/[Dd]ata\s+de\s+[Aa]bertura\s*:?\s*(\d{2})[\/\-](\d{2})[\/\-](\d{2,4})/);
    if (m) {
      let [, d, mes, ano] = m;
      if (ano.length === 2) ano = '20' + ano;
      return `${ano}-${mes.padStart(2,'0')}-${d.padStart(2,'0')}`;
    }
    return '';
  },

  // ── Cliente — "4227 - LOCALIZA RENT A CAR SA" ───────────
  _extrairClienteOS(texto, linhas) {
    const res = { codigo: '', nome: '' };

    for (const linha of linhas) {
      const t = linha.texto;
      if (!/[Cc]liente/i.test(t)) continue;
      const sem = t.replace(/.*[Cc]liente\s*[:–\-]?\s*/i, '').trim();
      if (!sem || sem.length < 2) continue;
      const cNome = sem.match(/^(\d+)\s*[-–]\s*(.{3,})/) || sem.match(/^(\d+)\s+(.{3,})/);
      if (cNome) {
        res.codigo = cNome[1];
        res.nome   = this._limparNomeCliente(cNome[2].trim());
      } else {
        res.nome = this._limparNomeCliente(sem);
      }
      break;
    }

    if (!res.nome) {
      const m = texto.match(/(\d+)\s*[-–]\s*([A-ZÀ-Ü][A-ZÀ-Üa-zà-ü0-9&.,\s]{3,60})/);
      if (m) { res.codigo = m[1]; res.nome = this._limparNomeCliente(m[2].trim()); }
    }

    return res;
  },

  // ── Cidade — "Goiânia - GO" (junto do endereço, estado ou CEP) ──
  // Validada contra a lista real de UFs para evitar falsos positivos,
  // aceita hífen, en-dash/em-dash ou barra como separador, e percorre
  // linha a linha (não o texto todo) para não misturar linhas distintas.
  _extrairCidadeOS(textoCompleto, linhas) {
    const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
                 'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
    const DASH = '[-\\u2010-\\u2015\\/]';
    const NOME = `[A-ZÀ-Ü][A-ZÀ-Üa-zà-ü.']*(?:\\s+[A-ZÀ-Üa-zà-ü.']+)*`;

    // 1) Rótulo explícito: "Cidade: Goiânia - GO" / "Município/UF: Goiânia-GO"
    for (const linha of linhas) {
      const t = linha.texto;
      if (!/[Cc]idade|[Mm]unic[íi]pio/.test(t)) continue;
      const sem = t.replace(/.*(?:[Cc]idade|[Mm]unic[íi]pio)\s*(?:\/\s*UF)?\s*[:\-]?\s*/, '');
      const m = sem.match(new RegExp(`^(${NOME})\\s*${DASH}\\s*([A-Z]{2})\\b`));
      if (m && UFS.includes(m[2])) return `${m[1].trim()} - ${m[2]}`;
    }

    // 2) "CIDADE - UF" seguido do CEP, na mesma linha (bem confiável)
    for (const linha of linhas) {
      const m = linha.texto.match(new RegExp(`(${NOME})\\s*${DASH}\\s*([A-Z]{2})\\s*[,\\s]\\s*\\d{5}-?\\d{3}`));
      if (m && UFS.includes(m[2])) return `${m[1].trim()} - ${m[2]}`;
    }

    // 3) "CIDADE - UF" solto — última ocorrência válida da linha
    //    (o endereço normalmente traz a cidade perto do final, antes do CEP)
    let ultimo = null;
    for (const linha of linhas) {
      const regex = new RegExp(`(${NOME})\\s*${DASH}\\s*([A-Z]{2})(?=\\s|,|\\.|$)`, 'g');
      let m;
      while ((m = regex.exec(linha.texto)) !== null) {
        if (UFS.includes(m[2])) ultimo = m;
      }
    }
    if (ultimo) return `${ultimo[1].trim()} - ${ultimo[2]}`;

    return '';
  },

  // ── Descrição do serviço solicitado ─────────────────────
  _extrairDescricaoServicoOS(texto, linhas) {
    const idx = linhas.findIndex(l => /[Ss]erv[iі]ço\(?s?\)?\s*solicitado/i.test(l.texto));
    if (idx === -1) return '';

    // Remove o rótulo da própria linha, se houver texto após ele
    const rotuloRegex = /.*[Ss]erv[iі]ço\(?s?\)?\s*solicitado\(?s?\)?\s*\/?\s*[Dd]escri[çc][ãa]o\s*:?\s*/;
    let primeira = linhas[idx].texto.replace(rotuloRegex, '').trim();

    const partes = [];
    if (primeira) partes.push(primeira);

    // Acumula linhas seguintes até encontrar o próximo rótulo conhecido ou a tabela de serviços
    for (let i = idx + 1; i < linhas.length; i++) {
      const t = linhas[i].texto;
      if (/[Cc][oó]d.*[Dd]escr|[Ss]erviços|[Tt]otal\s*(?:à|a)\s*Pagar|[Qq]tde.*[Uu]n/i.test(t)) break;
      if (/^[A-ZÀ-Ü][A-ZÀ-Üa-zà-ü\s]{2,20}\s*:/.test(t) && !/^[Dd]escri/i.test(t)) break;
      if (t.trim()) partes.push(t.trim());
    }

    return partes.join(' ').trim();
  },

  // ── Itens da tabela "Serviços" ───────────────────────────
  _extrairItensOS(texto, linhas) {
    const itens = [];
    let dentroTabela = false;
    let cabecalhoEncontrado = false;

    for (let i = 0; i < linhas.length; i++) {
      const t = linhas[i].texto;

      if (!cabecalhoEncontrado && /[Cc][oó]d.*[Dd]escr|[Qq]tde.*[Uu]n|[Vv]r\.?\s*[Uu]nit/i.test(t)) {
        cabecalhoEncontrado = true;
        dentroTabela = true;
        continue;
      }

      if (dentroTabela && /[Tt]otal\s*(?:à|a)\s*[Pp]agar|[Tt]otal\s*[Gg]eral|[Ss]ub[-\s]?[Tt]otal/i.test(t)) {
        break;
      }

      if (dentroTabela) {
        const item = this._parsearLinhaItemOS(t);
        if (item) itens.push(item);
      }
    }

    if (itens.length === 0) {
      for (const linha of linhas) {
        const item = this._parsearLinhaItemOS(linha.texto);
        if (item && item.quantidade > 0 && item.valorTotal > 0) itens.push(item);
      }
    }

    return itens;
  },

  // ── Parse de uma linha de item da OS (Código Descrição UN Qtde VrUnit VrTotal) ──
  _parsearLinhaItemOS(texto) {
    const t = texto.trim();
    if (!t || t.length < 6) return null;

    const N = '[\\d]+(?:[\\.,][\\d]+)*';
    const UNIDS = 'UN|PC|CX|KG|LT|MT|M2|M3|PAR|KIT|GL|SC|BD|RL|FD|FR|PT|JG|DZ|GR|ML|FLS|PCS|CT|SQ|TP|SV|HR|H';

    // Código Descrição UN Qtde VrUnit VrTotal
    const p1 = new RegExp(
      `^(\\S+)\\s+(.+?)\\s+(${UNIDS})\\s+(${N})\\s+(${N})\\s+(${N})\\s*$`, 'i'
    );
    // Código Descrição Qtde VrUnit VrTotal (sem unidade explícita)
    const p2 = new RegExp(
      `^(\\S+)\\s+(.{3,})\\s+(${N})\\s+(${N})\\s+(${N})\\s*$`
    );

    let m = t.match(p1);
    if (m) {
      return {
        codigo:        m[1],
        descricao:     m[2].trim(),
        unidade:       m[3].toUpperCase(),
        quantidade:    this._parseNum(m[4]),
        valorUnitario: this._parseNum(m[5]),
        valorTotal:    this._parseNum(m[6]),
      };
    }

    m = t.match(p2);
    if (m) {
      return {
        codigo:        m[1],
        descricao:     m[2].trim(),
        unidade:       'UN',
        quantidade:    this._parseNum(m[3]),
        valorUnitario: this._parseNum(m[4]),
        valorTotal:    this._parseNum(m[5]),
      };
    }

    return null;
  },

  // ── Total à Pagar ────────────────────────────────────────
  _extrairTotalPagarOS(texto) {
    const padroes = [
      /[Tt]otal\s*(?:à|a)\s*[Pp]agar\s*[R$:\s]*([\d.,]+)/,
      /[Vv]alor\s*[Tt]otal\s*[R$:\s]*([\d.,]+)/,
      /TOTAL\s*R?\$?\s*([\d.,]+)/i,
    ];
    for (const p of padroes) {
      const m = texto.match(p);
      if (m) return this._parseNum(m[1]);
    }
    return 0;
  },

  // ── Converte número BR para float ────────────────────────
  _parseNum(str) {
    if (typeof str === 'number') return str;
    if (!str) return 0;
    str = str.toString().trim().replace(/\s/g, '');
    // 1.234,56  →  1234.56
    if (str.includes(',') && str.includes('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else if (str.includes(',')) {
      str = str.replace(',', '.');
    }
    return parseFloat(str) || 0;
  }
};
