// entrar.js — tela de entrada (login) do Sistema RCM (15/12/2026).
// Só age com RCM_CONFIG.banco = 'supabase'. Com 'firebase' (hoje) não faz nada.
// Para só VER a tela, sem entrar: abra o site com ?ver-entrar no fim do endereço.
//
// Como a pessoa entra:
//  1. O Rodrigo convida pelo e-mail (painel do Supabase > Authentication > Invite).
//  2. A pessoa clica no link do e-mail, cai aqui e cria a própria senha.
//  3. Depois entra com e-mail e senha. "Esqueci a senha" manda um link novo.
// Só passa quem está ativo na tabela perfis. O Claude nunca vê nem digita senha.

(function () {
  const CFG = window.RCM_CONFIG || {};
  // versão fixa e conferida (plano 6.7): antes vinha a mais nova do dia, sem ninguém testar. Trocar as duas linhas juntas:
  // a conferência é o "hash" de https://data.jsdelivr.com/v1/packages/npm/@supabase/supabase-js@<versão>?structure=flat
  const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js';
  const SUPABASE_JS_CONFERE = 'sha256-TsO36HseQcOxHmL/OloGa7jzXMGKnwbql+A+1YlSt4I=';
  const linkDoEmail = /type=(invite|recovery|signup)/.exec(location.hash || '');  // lido antes de a biblioteca limpar o endereço
  const soVer = new URLSearchParams(location.search).has('ver-entrar');

  let liberar;
  const pronto = new Promise(r => (liberar = r));
  window.RCM_ENTRAR = { pronto, cliente: null, usuario: null, sair };

  if (CFG.banco === 'supabase' || soVer) document.documentElement.classList.add('rcm-bloqueado');
  document.addEventListener('DOMContentLoaded', comecar);

  async function comecar() {
    if (soVer) { mostrar('entrar'); return; }
    if (CFG.banco !== 'supabase') { liberar(null); return; }
    try {
      await carregar(SUPABASE_JS, SUPABASE_JS_CONFERE);
      const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
      });
      RCM_ENTRAR.cliente = sb;
      sb.auth.onAuthStateChange((evento) => {
        if (evento === 'PASSWORD_RECOVERY') mostrar('nova-senha');
        if (evento === 'SIGNED_OUT' && !barrado) location.replace(location.pathname);
      });
      const { data } = await sb.auth.getSession();
      if (data.session && linkDoEmail) return mostrar('nova-senha');
      if (data.session) return conferirAcesso(data.session);
      mostrar('entrar');
    } catch (e) {
      mostrar('entrar');
      aviso('Sem conexão com o banco. Confira a internet e aperte F5. (' + (e.message || e) + ')');
    }
  }

  // Não pode entrar: sai da conta e fica nesta tela, com o motivo à vista (antes ela se recarregava e o motivo sumia).
  let barrado = false;
  async function barrar(motivo) {
    mostrar('entrar');
    aviso(motivo);
    barrado = true;
    await RCM_ENTRAR.cliente.auth.signOut({ scope: 'local' });
    barrado = false;
  }

  async function conferirAcesso(sessao) {
    const sb = RCM_ENTRAR.cliente;
    const { data: perfil, error } = await sb.from('perfis').select('nome, papel, ativo, ve_contas').eq('id', sessao.user.id).maybeSingle();
    if (error || !perfil || !perfil.ativo) {
      return barrar(error ? 'Não consegui conferir o seu acesso: ' + error.message
                          : 'Seu e-mail ainda não tem acesso liberado. Fale com o Rodrigo.');
    }
    RCM_ENTRAR.usuario = { id: sessao.user.id, email: sessao.user.email, ...perfil };
    const motivo = await RCM_ACESSO.ligar(perfil, sb);   // quem não é dono: menu e botões da função (js/acesso.js)
    if (motivo) return barrar(motivo);
    fechar();
    botaoSair(perfil.nome || sessao.user.email);
    liberar(sb);
  }

  async function sair() {
    if (RCM_ENTRAR.cliente) await RCM_ENTRAR.cliente.auth.signOut();
    location.replace(location.pathname);
  }

  // ── a tela ─────────────────────────────────────────────────────────────
  const OLHO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

  const TELAS = {
    'entrar': {
      titulo: 'Entrar', sub: 'Use o e-mail e a senha do seu acesso.',
      campos: [['email', 'E-mail', 'email', 'username'], ['senha', 'Senha', 'password', 'current-password']],
      botao: 'Entrar', link: ['esqueci', 'Esqueci a senha'],
    },
    'nova-senha': {
      titulo: 'Crie sua senha', sub: 'Mínimo de 8 caracteres. Só você vai saber.',
      campos: [['senha', 'Nova senha', 'password', 'new-password'], ['senha2', 'Repita a senha', 'password', 'new-password']],
      botao: 'Salvar e entrar',
    },
    'esqueci': {
      titulo: 'Esqueci a senha', sub: 'Mandamos um link para o seu e-mail criar uma senha nova.',
      campos: [['email', 'E-mail', 'email', 'username']],
      botao: 'Mandar o link', link: ['entrar', 'Voltar'],
    },
  };

  function mostrar(qual) {
    const t = TELAS[qual];
    let caixa = document.getElementById('rcm-entrar');
    if (!caixa) {
      caixa = document.createElement('div');
      caixa.id = 'rcm-entrar';
      caixa.className = 'rcm-entrar';
      document.body.appendChild(caixa);
    }
    caixa.innerHTML = `
      <form class="rcm-entrar-caixa" novalidate>
        <img class="rcm-entrar-logo" src="img/logo-rcm.png" alt="RCM">
        <h1>${t.titulo}</h1>
        <p class="rcm-entrar-sub">${t.sub}</p>
        ${t.campos.map(([nome, rotulo, tipo, auto]) => `
          <label class="rcm-entrar-campo">
            <span>${rotulo}</span>
            <div class="rcm-entrar-linha">
              <input name="${nome}" type="${tipo}" autocomplete="${auto}" required ${tipo === 'password' ? 'minlength="8"' : ''}>
              ${tipo === 'password' ? `<button type="button" class="rcm-entrar-olho" aria-label="Mostrar a senha" title="Mostrar a senha">${OLHO}</button>` : ''}
            </div>
          </label>`).join('')}
        <div class="rcm-entrar-aviso" role="alert"></div>
        <button type="submit" class="rcm-entrar-botao">${t.botao}</button>
        ${t.link ? `<button type="button" class="rcm-entrar-link" data-ir="${t.link[0]}">${t.link[1]}</button>` : ''}
        <p class="rcm-entrar-rodape">Sistema RCM · acesso só para a equipe</p>
      </form>`;
    const form = caixa.querySelector('form');
    form.querySelectorAll('.rcm-entrar-olho').forEach(b => b.addEventListener('click', () => {
      const i = b.parentElement.querySelector('input');
      i.type = i.type === 'password' ? 'text' : 'password';
    }));
    const link = form.querySelector('.rcm-entrar-link');
    if (link) link.addEventListener('click', () => mostrar(link.dataset.ir));
    form.addEventListener('submit', (ev) => { ev.preventDefault(); enviar(qual, form); });
    const primeiro = form.querySelector('input');
    if (primeiro) setTimeout(() => primeiro.focus(), 50);
  }

  async function enviar(qual, form) {
    const v = Object.fromEntries(new FormData(form));
    const botao = form.querySelector('.rcm-entrar-botao');
    aviso('');
    if (soVer) return aviso('Só para ver a tela: aqui não entra ninguém.');
    if (v.email !== undefined && !/^\S+@\S+\.\S+$/.test(v.email)) return aviso('Confira o e-mail.');
    if (v.senha !== undefined && v.senha.length < 8) return aviso('A senha tem no mínimo 8 caracteres.');
    if (qual === 'nova-senha' && v.senha !== v.senha2) return aviso('As duas senhas não estão iguais.');
    const sb = RCM_ENTRAR.cliente;
    botao.disabled = true;
    const texto = botao.textContent;
    botao.textContent = 'Aguarde...';
    try {
      if (qual === 'entrar') {
        const { data, error } = await sb.auth.signInWithPassword({ email: v.email.trim(), password: v.senha });
        if (error) throw error;
        await conferirAcesso(data.session);
      } else if (qual === 'nova-senha') {
        const { error } = await sb.auth.updateUser({ password: v.senha });
        if (error) throw error;
        history.replaceState(null, '', location.pathname);
        const { data } = await sb.auth.getSession();
        await conferirAcesso(data.session);
      } else if (qual === 'esqueci') {
        const { error } = await sb.auth.resetPasswordForEmail(v.email.trim(), { redirectTo: location.origin + location.pathname });
        if (error) throw error;
        mostrar('entrar');
        aviso('Pronto. Se o e-mail tiver acesso, o link chega em instantes (olhe também o spam).', true);
      }
    } catch (e) {
      aviso(traduzir(e));
    } finally {
      if (document.body.contains(botao)) { botao.disabled = false; botao.textContent = texto; }
    }
  }

  function traduzir(e) {
    const m = (e && (e.message || e.error_description)) || String(e);
    if (/invalid login credentials/i.test(m)) return 'E-mail ou senha errados.';
    if (/email not confirmed/i.test(m)) return 'Confirme o e-mail pelo link que chegou antes de entrar.';
    if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
    if (/should be different/i.test(m)) return 'A senha nova precisa ser diferente da anterior.';
    if (/weak|at least/i.test(m)) return 'Senha fraca. Use pelo menos 8 caracteres, com letras e números.';
    if (/failed to fetch|network/i.test(m)) return 'Sem conexão. Confira a internet.';
    return 'Não deu certo: ' + m;
  }

  function aviso(txt, bom) {
    const a = document.querySelector('#rcm-entrar .rcm-entrar-aviso');
    if (!a) return;
    a.textContent = txt;
    a.classList.toggle('bom', !!bom);
  }

  function fechar() {
    const caixa = document.getElementById('rcm-entrar');
    if (caixa) caixa.remove();
    document.documentElement.classList.remove('rcm-bloqueado');
  }

  function botaoSair(nome) {
    const menu = document.getElementById('side-menu');
    if (!menu || document.getElementById('rcm-sair')) return;
    const b = document.createElement('button');
    b.id = 'rcm-sair';
    b.className = 'nav-btn rcm-sair';
    b.type = 'button';
    b.title = 'Sair do sistema';
    b.innerHTML = '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>'
      + '<span></span>';
    b.querySelector('span').textContent = 'Sair (' + nome + ')';
    b.addEventListener('click', sair);
    menu.appendChild(b);
  }

  function carregar(src, confere) {
    return new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = src;
      s.integrity = confere;           // arquivo trocado no caminho: o navegador recusa
      s.crossOrigin = 'anonymous';
      s.onload = ok;
      s.onerror = () => falha(new Error('não carregou a biblioteca do banco'));
      document.head.appendChild(s);
    });
  }
})();
