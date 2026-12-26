// erros.js — erro na tela chega ao chat (plano 6.7, 25/12/2026).
// Anota o que quebrou e, com a pessoa logada, manda para o banco (função tela_erro, que tira número, e-mail e nome de cliente antes de gravar).
// O vigia lê de lá e põe na fila do chat. Aqui nada aparece para quem está usando, e um defeito daqui nunca atrapalha a tela.
// Carrega antes dos outros: o que quebrar no começo espera o login na lista e vai depois.
(function () {
  const MAXIMO = 15;                 // por vez que a página é aberta: tela em laço não vira enxurrada
  const vistos = new Set();
  let fila = [], banco = null;

  // Não é defeito do sistema: internet que caiu, sessão vencida, janela que mudou de tamanho.
  const NORMAL = /Failed to fetch|NetworkError|Load failed|network error|ERR_INTERNET|aborted|ResizeObserver loop|Sem login no banco|JWT expired|Script error\.?$/i;
  // Do banco só interessa defeito (coluna que não existe, texto onde vai número, demora demais). Regra respondendo
  // ("falta a forma de pagamento", "CNPJ repetido") é o sistema funcionando.
  const DEFEITO_DO_BANCO = /^(42|22|21|XX|53|54|23502|57014|PGRST1|PGRST2)/;

  const arquivo = u => String(u || '').split(/[?#]/)[0].split('/').pop();
  const deFora = u => /^(chrome|moz|safari-web|edge)-extension:/.test(String(u || ''));

  // "at abrir (https://.../js/app.js?v=3:120:9)" -> "abrir app.js:120"
  function passos(pilha) {
    return String(pilha || '').split('\n').map(l => {
      const m = /(?:at\s+)?(?:async\s+)?([\w$.<>]*)[\s@(]*([a-z-]+:\/\/\S+?):(\d+):\d+\)?$/i.exec(l.trim());
      return m && { funcao: m[1], lugar: arquivo(m[2]) + ':' + m[3], extensao: deFora(m[2]) };
    }).filter(Boolean);
  }

  function anotar(e) {
    try {
      const msg = String(e.mensagem || '').trim();
      if (!msg || NORMAL.test(msg) || vistos.size >= MAXIMO) return;
      const aba = document.querySelector('.nav-btn.active[data-page]');
      const p = { tipo: e.tipo || 'tela', mensagem: msg.slice(0, 600), codigo: e.codigo || null, onde: e.onde || null, caminho: e.caminho || null,
        pagina: aba ? aba.dataset.page : null, versao: document.lastModified,
        navegador: (/(Edg|OPR|Firefox|Chrome|Version)\/(\d+)/.exec(navigator.userAgent) || [''])[0] + (/Mobile|Android|iPhone/.test(navigator.userAgent) ? ' celular' : '') };
      const igual = [p.pagina, p.onde, p.codigo, p.mensagem].join('|');
      if (vistos.has(igual)) return;
      vistos.add(igual);
      fila.push(p);
      mandar();
    } catch (_) { /* anotar um erro não pode virar outro */ }
  }

  function mandar() {
    if (!banco) return;
    fila.splice(0).forEach(p => { banco.rpc('tela_erro', { p }).then(() => {}, () => {}); });
  }

  function doErro(erro, extra) {
    if (!erro || erro.doBanco) return;                        // o do banco já foi anotado na hora, com o código
    const l = passos(erro.stack);
    if (l.length && l[0].extensao) return;
    anotar({ mensagem: (erro.name && erro.name !== 'Error' ? erro.name + ': ' : '') + (erro.message || erro), onde: l.length ? l[0].lugar : null,
      caminho: l.slice(0, 5).map(x => (x.funcao + ' ' + x.lugar).trim()).join(' < '), ...extra });
  }

  window.RCM_ERROS = {
    // O banco recusou: chamado pelo RCM.q e pelo storage-supabase.js. Devolve o erro que a tela vai mostrar.
    banco(error, onde) {
      const e = new Error(error.message || String(error));
      e.doBanco = true;
      const cod = String(error.code || '');
      const semAcesso = cod === '42501' && window.RCM_ACESSO && !RCM_ACESSO.dono;      // função que não vê essa parte: esperado
      if (DEFEITO_DO_BANCO.test(cod) && cod !== 'PGRST116' && !semAcesso) {
        const l = passos(e.stack).filter(x => !/^(comum|erros|storage-supabase)\.js/.test(x.lugar));
        anotar({ tipo: 'banco', codigo: cod, mensagem: (onde ? onde + ': ' : '') + e.message, onde: l.length ? l[0].lugar : null,
          caminho: l.slice(0, 5).map(x => (x.funcao + ' ' + x.lugar).trim()).join(' < ') });
      }
      return e;
    },
    anotar: doErro,
  };

  window.addEventListener('error', ev => {
    const alvo = ev.target;
    if (alvo && alvo !== window && alvo.tagName) {            // um arquivo da tela que não carregou (foto de produto não conta)
      if (alvo.tagName === 'SCRIPT' || alvo.tagName === 'LINK') anotar({ tipo: 'arquivo', mensagem: 'não carregou ' + arquivo(alvo.src || alvo.href) });
      return;
    }
    if (deFora(ev.filename)) return;
    if (ev.error) doErro(ev.error, ev.filename ? { onde: arquivo(ev.filename) + ':' + ev.lineno } : {});
    else if (ev.filename) anotar({ mensagem: ev.message, onde: arquivo(ev.filename) + ':' + ev.lineno });
  }, true);
  window.addEventListener('unhandledrejection', ev => {
    const r = ev.reason;
    if (r && typeof r === 'object') doErro(r); else anotar({ mensagem: r });
  });

  // Erro que o programa pegou e só escreveu no console: hoje ninguém vê.
  const consoleErro = console.error;
  console.error = function (...a) {
    try { const e = a.find(x => x instanceof Error); if (e) doErro(e); } catch (_) { /* nada */ }
    return consoleErro.apply(console, a);
  };

  document.addEventListener('DOMContentLoaded', () => {
    if (window.RCM_ENTRAR) RCM_ENTRAR.pronto.then(sb => { banco = sb; mandar(); }, () => {});
  });
})();
