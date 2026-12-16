// config.js — qual banco o Sistema RCM usa (15/12/2026).
// banco: 'firebase' = como está hoje, sem login.
//        'supabase' = banco novo, com a tela de entrada (entrar.js) e o storage-supabase.js.
// A chave pública (anon / publishable) pode ficar aqui: ela não abre nada sozinha,
// quem protege os dados são as regras do banco (só entra quem tem login e está ativo).
// A chave SECRETA nunca vem para cá: fica só no cofre do PC (segredos\rcm.env).
window.RCM_CONFIG = {
  banco: 'supabase',
  supabaseUrl: 'https://tkaafspntrswnhrmddaa.supabase.co',
  supabaseAnonKey: 'sb_publishable_bncUtJdB1k-q_F76HOuaGQ_AqeNWo7m',
};
