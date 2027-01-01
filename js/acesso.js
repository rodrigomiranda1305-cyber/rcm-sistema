// acesso.js — cada função vê a sua parte (plano 5.7, 25/12/2026).
// Quem manda é o banco: a tabela papel_acesso e as travas de supabase/papeis_2512.sql. Aqui só se arruma a tela:
// some do menu a aba que a pessoa não vê, abre na aba dela, some o botão que ela não pode usar.
// Dono (papel "total"): nada muda, e nada daqui roda.
(function () {
  // aba -> a tabela que ela mostra. null = só o dono.
  const ABAS = {
    dashboard: null, vendas: null, relatorios: null, funcionarios: null, fila: null, historico: null, resumo: null, crm: null, locacoes: null, 'estoque-catalogo': null,
    clientes: 'clientes', orcamentos: 'orcamentos', pedidos: 'pedidos', produtos: 'pedidos', notas: 'notas_fiscais', comissoes: 'comissoes_vendas',
    'assistencia-tecnica': 'ordens_servico', os: 'ordens_servico', maquinas: 'maquinas', catalogo: 'produtos', movimentos: 'estoque_movimentos', 'cad-fornecedores': 'fornecedores_cadastro', estoque: 'estoque_usados',
    'fin-visao': 'syndata_titulos', fornecedores: 'fornecedores', financeiro: 'fin_contas', tarefas: 'tarefas',
  };
  // telas de incluir: dependem de poder incluir, não de ver
  const TELAS_DE_INCLUIR = { 'os-editor': 'ordens_servico', upload: 'pedidos', 'upload-os': 'ordens_servico' };
  const PRIMEIRA = { financeiro: 'fin-visao', vendas: 'orcamentos', tecnico: 'assistencia-tecnica' };

  // Botões que gravam em cada tabela: somem para quem só vê. (Se algum escapar, o banco recusa e a tela mostra o motivo.)
  const BOTOES = {
    pedidos: { mudar: ['habilitarEdicaoPedido(', 'marcarEntregue(', 'desfazerEntregue(', 'marcarNF(', 'desfazerNF(', 'abrirBaixasPedido(', 'RCM_NOTAS.emitir('], incluir: ["navegarPara('upload')"], apagar: ['deletarPedido('] },
    ordens_servico: { mudar: ['habilitarEdicaoOS(', 'RCM_OS.abrir(', 'RCM_OS.nota(', 'RCM_ASSIST.passar('],
      incluir: ['RCM_OS.nova(', "navegarPara('upload-os')"], apagar: ['deletarOS('] },
    garantias: { mudar: ['RCM_ASSIST.resolver('], incluir: ['RCM_ASSIST.garantia(null)', 'RCM_ASSIST.acionar('] },
    nfse_notas: { mudar: ['RCM_ASSIST.donaDaNota(', 'RCM_ASSIST.jaTemNota('] },
    orcamentos: { mudar: ['RCM_PED.novo(', 'RCM_ORC.gerarPedido(', 'RCM_ORC.situacao('], incluir: ['RCM_ORC.novo('], apagar: ['RCM_ORC.excluir('] },
    produtos: { mudar: ['RCM_CATALOGO.foto('], incluir: ['RCM_CATALOGO.editar()', 'RCM_CATALOGO.salvar(', 'RCM_CATALOGO.puxar(', 'RCM_CATALOGO.criar('] },
    clientes: { incluir: ['RCM_CLIENTES.novo('] },
    comissoes_vendas: { incluir: ['salvarVendaComissao('], apagar: ['deletarVendaComissao('] },
    comissoes_assistencias: { mudar: ['abrirEditarAssistencia('], apagar: ['deletarAssistenciaComissao('] },
    comissoes_montagens: { incluir: ['salvarMontagemComissao('], apagar: ['deletarMontagemComissao('] },
    estoque_usados: { incluir: ['abrirFormEstoque('], apagar: ['deletarItemEstoque('] },
    maquinas: { mudar: ['editarMaquina(', 'reabrirMaquina(', 'adicionarAnotacaoMaquina('], incluir: ['abrirModalNovaMaquina('], apagar: ['deletarMaquina('] },
    fornecedores: { mudar: ['editarFornPagamento(', 'editarFornAbatimento('], apagar: ['deletarFornItem('] },
    tarefas: { apagar: ['deletarTarefa('] },
  };
  const SEM_CUSTO = { produtos: 'produtos_venda', syndata_produtos: 'syndata_produtos_venda' };

  let lista = null;   // null = dono
  let veContas = false;   // aba Contas: só quem tem perfis.ve_contas, mesmo sendo dono (Rodrigo, 25/12). A trava é do banco (contas_2512.sql)

  const A = window.RCM_ACESSO = {
    get dono() { return !lista; },
    get contas() { return veContas; },
    ve(tabela) { return !lista || (!!lista[tabela] && lista[tabela].ver !== 'nada'); },
    semCusto(tabela) { return !!(lista && lista[tabela] && lista[tabela].ver === 'sem_custo'); },
    pode(oQue, tabela) { return !lista || !!(lista[tabela] && lista[tabela][oQue]); },
    aba(pagina) {
      if (pagina === 'contas') return veContas;
      if (!lista) return true;
      if (pagina in TELAS_DE_INCLUIR) return A.pode('incluir', TELAS_DE_INCLUIR[pagina]);
      return !!ABAS[pagina] && A.ve(ABAS[pagina]);
    },
    // Chamado no login, antes de qualquer leitura. Devolve o motivo quando a pessoa não pode entrar; vazio = pode.
    async ligar(perfil, sb) {
      veContas = !!perfil.ve_contas;
      const bt = document.querySelector('.nav-btn[data-page="contas"]');   // nasce escondida no index.html
      if (bt) bt.hidden = !veContas;
      if (perfil.papel === 'total') return '';
      const { data, error } = await sb.from('papel_acesso').select('tabela, ver, incluir, mudar, apagar').eq('papel', perfil.papel);
      if (error || !data || !data.length) return 'Seu acesso ainda não foi montado. Fale com o Rodrigo.';
      lista = Object.fromEntries(data.map(l => [l.tabela, l]));
      semCusto(sb);
      esconderBotoes();
      const pronto = () => { menu(); vigiar(); navegarPara(PRIMEIRA[perfil.papel] || document.querySelector('.nav-btn[data-page]:not([hidden])')?.dataset.page); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pronto); else pronto();
      return '';
    },
  };

  // Quem não vê o custo lê os produtos por outra porta (a mesma lista, com o custo vazio) e inclui item por uma função do banco.
  function semCusto(sb) {
    const from = sb.from.bind(sb);
    sb.from = tabela => {
      const t = from(tabela);
      if (!SEM_CUSTO[tabela] || !A.semCusto(tabela)) return t;
      return {
        select: (...a) => from(SEM_CUSTO[tabela]).select(...a),
        insert: novo => sb.rpc('produto_incluir', { p: novo }),
        update: (...a) => t.update(...a), upsert: (...a) => t.upsert(...a), delete: (...a) => t.delete(...a),
      };
    };
  }

  function esconderBotoes() {
    const fora = ['[onclick*="exportarDados("]', '[onchange*="importarDados("]'];   // baixar a base inteira é só do dono
    for (const [tabela, acoes] of Object.entries(BOTOES)) {
      for (const [oQue, nomes] of Object.entries(acoes)) if (!A.pode(oQue, tabela)) fora.push(...nomes.map(n => `[onclick*="${n}"]`));
    }
    if (!A.pode('mudar', 'pedidos')) fora.push('[onchange*="togglePastaFinanceira("]', '[onchange*="marcarItemEntregue("]', '[onchange*="marcarItemNF("]');
    const css = document.createElement('style');
    css.id = 'rcm-acesso';
    css.textContent = ['.nav-btn[hidden]', '.nav-group[hidden]', ...fora].join(',\n') + ' { display: none !important; }';
    document.head.appendChild(css);
  }

  function menu() {
    document.querySelectorAll('.nav-btn[data-page]').forEach(b => { b.hidden = !A.aba(b.dataset.page); });
    document.querySelectorAll('.nav-group').forEach(g => {   // título de grupo sem nenhuma aba embaixo também some
      let tem = false;
      for (let e = g.nextElementSibling; e && !e.classList.contains('nav-group'); e = e.nextElementSibling) if (e.dataset.page && !e.hidden) tem = true;
      g.hidden = !tem;
    });
  }

  // Atalho que leva a uma aba que a pessoa não vê: avisa e fica onde está.
  function vigiar() {
    const ir = window.navegarPara;
    window.navegarPara = pagina => A.aba(pagina) ? ir(pagina) : RCM.toast('Essa parte não aparece no seu acesso.', 'warning');
    window.addEventListener('unhandledrejection', e => {
      const m = String((e.reason && e.reason.message) || e.reason || '');
      if (/Seu acesso não deixa|SEM ACESSO|row-level security/i.test(m)) RCM.toast(/Seu acesso/.test(m) ? m : 'Seu acesso não deixa fazer isso. Fale com o Rodrigo.', 'error');
    });
  }
})();
