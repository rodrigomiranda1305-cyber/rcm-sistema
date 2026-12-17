// efeitos.js — movimento do Sistema RCM no ritmo do painel do Rodrigo (17/12/2026). Nenhuma cor nova; o CSS é o css/efeitos.css.
//  1. Ao abrir uma aba, os blocos sobem saindo do desfoque, em escadinha (720 ms cada). O que está abaixo da tela espera a rolagem chegar.
//  2. Os números dos cards (.card-value) sobem do zero em 1,2 s; quando o valor muda, sobem do antigo para o novo.
//  3. Barras e mini zoom do mouse: só CSS (efeitos.css).
// Só mexe na aparência: o texto final é sempre o que o sistema escreveu. Nada disto roda se o Windows pedir menos movimento.
(function () {
  if (!window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return;
  const MOLA = 'cubic-bezier(.22,1,.36,1)';
  const CARTOES = '.cards-grid > *, .dashboard-cards > *, .forn-saldo-cards > *, .fin-sub-cards > *, .pedido-card, .crm-mc, '
    + '.com-section, .com-resumo-section, .bp-section, .resumo-produto-section, .meta-container, .fin-cad-section, .cal-wrapper, .table-wrapper';
  const NUM = '.card-value';
  const JANELA = 1500;              // ms depois de abrir a aba em que o que chega do banco ainda "entra"
  const aberta = new WeakMap();     // página -> instante em que abriu
  const entrou = new WeakMap();     // bloco -> abertura em que já entrou (não anima duas vezes)
  const ultimo = new WeakMap();     // número -> último texto escrito por aqui
  const finais = new WeakMap();     // número -> texto certo enquanto conta
  const rodando = new WeakMap();    // número -> contagem em curso

  // ── números ────────────────────────────────────────────────────────────────
  const RX = /^(\s*(?:R\$\s?)?)(\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?(?!\d)([\s\S]*)$/;
  const ler = t => { const m = RX.exec(t || ''); if (!m) return null;
    return { pre: m[1], suf: m[4], dec: m[3] ? m[3].length - 1 : 0, v: +(m[2].replace(/\./g, '') + (m[3] || '').replace(',', '.')) }; };

  function conta(el, de, atraso) {
    const fim = (rodando.has(el) && finais.get(el)) || el.textContent, a = ler(fim);
    rodando.delete(el);
    if (!a || !(a.v > 0)) return;
    const ini = de == null ? 0 : de;
    if (ini === a.v) return;
    const fmt = v => a.pre + v.toLocaleString('pt-BR', { minimumFractionDigits: a.dec, maximumFractionDigits: a.dec }) + a.suf;
    const id = {}; rodando.set(el, id); finais.set(el, fim);
    const escreve = t => { ultimo.set(el, t); if (el.textContent !== t) el.textContent = t; };
    escreve(fmt(ini));
    const t0 = performance.now() + (atraso || 0), dur = 1200;
    const passo = t => {
      if (rodando.get(el) !== id || !el.isConnected) return;
      const k = Math.min(1, Math.max(0, (t - t0) / dur));
      escreve(k >= 1 ? fim : fmt(ini + (a.v - ini) * (1 - Math.pow(1 - k, 4))));
      if (k < 1) requestAnimationFrame(passo); else rodando.delete(el);
    };
    requestAnimationFrame(passo);
  }

  // ── blocos entrando ────────────────────────────────────────────────────────
  function surge(el, atraso) {
    el.classList.remove('rcm-aguarda');
    el.animate([{ opacity: 0, filter: 'blur(10px)', transform: 'translateY(28px)' }, { opacity: 1, filter: 'blur(0px)', transform: 'translateY(0)' }],
      { duration: 720, delay: atraso, easing: MOLA, fill: 'backwards' });
    (el.matches(NUM) ? [el] : el.querySelectorAll(NUM)).forEach(n => conta(n, 0, atraso + 160));
  }
  const espera = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    espera.unobserve(e.target);
    surge(e.target, 0);
  }), { rootMargin: '0px 0px -40px 0px' }) : null;

  function entrar(pagina, alvos) {
    const vez = aberta.get(pagina), conj = new Set(alvos), alto = innerHeight - 40;
    let n = 0;
    for (const el of alvos) {
      if (!el.isConnected || entrou.get(el) === vez || el.closest('#modal-overlay')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;                          // escondido (aba do celular etc.)
      let pai = el.parentElement, dentro = false;                   // dentro de outro bloco que já entra junto?
      while (pai && pai !== pagina) { if (conj.has(pai)) { dentro = true; break; } pai = pai.parentElement; }
      if (r.top < alto) { if (dentro) continue; entrou.set(el, vez); surge(el, Math.min(n++ * 70, 560)); }
      else if (espera) { entrou.set(el, vez); el.classList.add('rcm-aguarda'); espera.observe(el); }  // abaixo da tela: surge ao rolar
    }
  }
  const blocos = pagina => [...pagina.children].filter(el => !/^(SCRIPT|STYLE|TEMPLATE)$/.test(el.tagName)).concat([...pagina.querySelectorAll(CARTOES)]);

  function abriu(pagina) {
    aberta.set(pagina, performance.now());
    pagina.querySelectorAll('.rcm-aguarda').forEach(el => { el.classList.remove('rcm-aguarda'); espera && espera.unobserve(el); });
    entrar(pagina, blocos(pagina));   // antes de pintar: nada pisca
  }

  // ── quem avisa ─────────────────────────────────────────────────────────────
  function ligar() {
    const main = document.querySelector('.main-content') || document.body;
    new MutationObserver(ms => ms.forEach(m => { const p = m.target;     // aba que ganhou "active"
      if (p.classList.contains('page') && p.classList.contains('active') && !(m.oldValue || '').split(/\s+/).includes('active')) abriu(p); }))
      .observe(main, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
    new MutationObserver(ms => {   // números que mudaram, e o que chegou logo depois de abrir a aba (abas que buscam no banco)
      const novos = new Map();
      for (const m of ms) {
        const alvo = m.target.nodeType === 3 ? m.target.parentElement : m.target;
        if (!alvo || !alvo.closest) continue;
        const num = alvo.closest(NUM);
        if (num) {
          if (num.isConnected && num.textContent !== ultimo.get(num)) {   // o sistema escreveu um valor novo
            const antes = ultimo.has(num) ? ler(ultimo.get(num)) : null;
            rodando.delete(num);
            conta(num, antes ? antes.v : null, 0);
          }
          continue;
        }
        if (m.type !== 'childList' || !m.addedNodes.length) continue;
        const pagina = alvo.closest('.page.active');
        if (!pagina || performance.now() - (aberta.get(pagina) || -1e9) > JANELA) continue;
        const lista = novos.get(pagina) || [];
        m.addedNodes.forEach(nd => { if (nd.nodeType !== 1) return;
          if (nd.parentElement === pagina || nd.matches(CARTOES)) lista.push(nd);
          lista.push(...nd.querySelectorAll(CARTOES));
          if (nd.matches(NUM)) lista.push(nd); else lista.push(...nd.querySelectorAll(NUM));
        });
        novos.set(pagina, lista);
      }
      novos.forEach((lista, pagina) => entrar(pagina, [...new Set(lista)]));
    }).observe(main, { childList: true, characterData: true, subtree: true });
    const ativa = document.querySelector('.page.active');
    if (ativa) abriu(ativa);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ligar); else ligar();
})();
