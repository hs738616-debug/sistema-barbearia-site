/* ==========================================================================
   app.js — Módulo central de integração do sistema, redirecionamento inicial,
   sessão exclusiva Master e proteção do painel administrativo da plataforma
   ========================================================================== */
(function () {
  "use strict";

  const MASTER_EMAIL = "hs738616@gmail.com";
  const CHAVE_SESSAO_MASTER = "barbearia_master_sessao_v1";
  const CHAVE_SESSAO_BARBEIRO = "barbearia_admin_sessao_v1";

  let verificacaoMasterPromise = null;
  let estadoMasterCache = null; // null = não verificado ainda

  function normalizarEmail(email) {
    return String(email || "").trim().toLowerCase();
  }

  function obterClienteSupabase() {
    return window.db || window.sb || null;
  }

  function paginaAtualNome() {
    const path = String(window.location.pathname || "").toLowerCase();
    const partes = path.split("/").filter(Boolean);
    const ultima = partes.length ? partes[partes.length - 1] : "";
    return ultima;
  }

  function ehEntradaRaizSemLoja() {
    const path = String(window.location.pathname || "/").toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const temLoja = Boolean(
      (params.get("loja") || params.get("barbearia") || params.get("slug") || params.get("diretorio") || "").trim()
    );
    const ehRaiz = path === "/" || path === "";
    return ehRaiz && !temLoja;
  }

  // Garante redirecionamento da entrada raiz (/) para planos.html caso o servidor sirva index.html na raiz
  if (ehEntradaRaizSemLoja()) {
    window.location.replace("./planos.html" + window.location.search + window.location.hash);
    return;
  }

  function lerSessaoMasterLocal() {
    try {
      const raw = sessionStorage.getItem(CHAVE_SESSAO_MASTER);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.ativo !== true) return null;
      if (normalizarEmail(parsed.email) !== MASTER_EMAIL) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function salvarSessaoMasterLocal(user) {
    if (!user?.id || normalizarEmail(user.email) !== MASTER_EMAIL) return;
    const payload = {
      ativo: true,
      email: MASTER_EMAIL,
      userId: String(user.id),
      autenticadoEm: new Date().toISOString()
    };
    try {
      sessionStorage.setItem(CHAVE_SESSAO_MASTER, JSON.stringify(payload));
    } catch (_) {}
  }

  function limparSessaoMasterLocal() {
    estadoMasterCache = false;
    try {
      sessionStorage.removeItem(CHAVE_SESSAO_MASTER);
    } catch (_) {}
    try {
      localStorage.removeItem(CHAVE_SESSAO_MASTER);
    } catch (_) {}
  }

  function limparSessaoBarbeariaLocal() {
    try {
      localStorage.removeItem(CHAVE_SESSAO_BARBEIRO);
    } catch (_) {}
    try {
      sessionStorage.removeItem(CHAVE_SESSAO_BARBEIRO);
    } catch (_) {}
  }

  async function usuarioEhSuperAdminBanco(user) {
    const sb = obterClienteSupabase();
    if (!sb || typeof sb.from !== "function" || !user?.id) return false;
    if (normalizarEmail(user.email) !== MASTER_EMAIL) return false;

    try {
      const { data, error } = await sb
        .from("super_admins")
        .select("user_id")
        .eq("user_id", user.id)
        .limit(1);
      return !error && Array.isArray(data) && data.length > 0;
    } catch (_) {
      return false;
    }
  }

  async function verificarSessaoMasterValida(forcarNovaConsulta = false) {
    if (!forcarNovaConsulta && verificacaoMasterPromise) {
      return verificacaoMasterPromise;
    }

    verificacaoMasterPromise = (async () => {
      try {
        const sb = obterClienteSupabase();
        if (!sb?.auth || typeof sb.auth.getSession !== "function") {
          limparSessaoMasterLocal();
          return false;
        }

        const { data, error } = await sb.auth.getSession();
        const user = data?.session?.user || null;
        if (error || !user || normalizarEmail(user.email) !== MASTER_EMAIL) {
          limparSessaoMasterLocal();
          return false;
        }

        const ehSuper = await usuarioEhSuperAdminBanco(user);
        if (!ehSuper) {
          limparSessaoMasterLocal();
          return false;
        }

        salvarSessaoMasterLocal(user);
        estadoMasterCache = true;
        return true;
      } catch (_) {
        limparSessaoMasterLocal();
        return false;
      } finally {
        verificacaoMasterPromise = null;
      }
    })();

    return verificacaoMasterPromise;
  }

  async function autenticarMaster(emailRaw, senhaRaw) {
    const email = normalizarEmail(emailRaw);
    const senha = String(senhaRaw || "");

    if (email !== MASTER_EMAIL || !senha) {
      return { ok: false, erro: "E-mail ou senha inválidos." };
    }

    const sb = obterClienteSupabase();
    if (!sb?.auth || typeof sb.auth.signInWithPassword !== "function") {
      return { ok: false, erro: "Serviço de autenticação indisponível no momento." };
    }

    try {
      const { data, error } = await sb.auth.signInWithPassword({
        email,
        password: senha
      });

      if (error || !data?.user) {
        limparSessaoMasterLocal();
        return { ok: false, erro: "E-mail ou senha inválidos." };
      }

      const ehSuper = await usuarioEhSuperAdminBanco(data.user);
      if (!ehSuper) {
        await sb.auth.signOut().catch(() => {});
        limparSessaoMasterLocal();
        return { ok: false, erro: "E-mail ou senha inválidos." };
      }

      limparSessaoBarbeariaLocal();
      salvarSessaoMasterLocal(data.user);
      estadoMasterCache = true;
      return { ok: true, user: data.user };
    } catch (_) {
      limparSessaoMasterLocal();
      return { ok: false, erro: "Falha de conexão ao autenticar. Tente novamente." };
    }
  }

  async function encerrarSessaoMaster(redirecionar = true) {
    limparSessaoMasterLocal();
    removerAtalhoMasterDom();

    const sb = obterClienteSupabase();
    if (sb?.auth && typeof sb.auth.signOut === "function") {
      await sb.auth.signOut().catch(() => {});
    }

    if (redirecionar) {
      window.location.replace("./planos.html");
    }
  }

  function removerAtalhoMasterDom() {
    document.querySelectorAll("[data-master-session-ui='1']").forEach((el) => el.remove());
  }

  function montarAtalhoMasterDom() {
    removerAtalhoMasterDom();
    if (paginaAtualNome() === "master.html") return;

    const alvoNav =
      document.querySelector(".lp-header-actions") ||
      document.querySelector(".site-sticky-actions") ||
      document.querySelector(".topbar .nav-group") ||
      document.querySelector(".topbar .actions");

    if (!alvoNav) return;

    const grupo = document.createElement("div");
    grupo.className = "master-session-nav";
    grupo.setAttribute("data-master-session-ui", "1");

    const linkMaster = document.createElement("a");
    linkMaster.href = "./master.html";
    linkMaster.className = "master-session-link";
    linkMaster.textContent = "Painel Master";

    const btnSair = document.createElement("button");
    btnSair.type = "button";
    btnSair.className = "master-session-logout";
    btnSair.textContent = "Sair Master";
    btnSair.addEventListener("click", () => {
      encerrarSessaoMaster(true);
    });

    grupo.appendChild(linkMaster);
    grupo.appendChild(btnSair);
    alvoNav.appendChild(grupo);
  }

  async function atualizarEstadoMasterNaInterface() {
    const ehPaginaMaster =
      document.body?.classList.contains("page-master") || paginaAtualNome() === "master.html";

    // Pré-checagem síncrona imediata em master.html para evitar acesso sem sessão iniciada
    if (ehPaginaMaster) {
      const sb = obterClienteSupabase();
      const temSessaoLocal = Boolean(lerSessaoMasterLocal());
      if (!sb?.auth) {
        window.location.replace("./planos.html");
        return false;
      }

      const valido = await verificarSessaoMasterValida(true);
      if (!valido) {
        limparSessaoMasterLocal();
        window.location.replace("./planos.html");
        return false;
      }

      // Garante sessão consistente mesmo se abriu em nova aba com Supabase Auth já válido
      if (!temSessaoLocal && !lerSessaoMasterLocal()) {
        window.location.replace("./planos.html");
        return false;
      }

      document.body?.classList.add("master-autorizado");
      return true;
    }

    // Demais páginas: só exibe atalho do Painel Master se houver sessão Master válida ativa
    if (!lerSessaoMasterLocal()) {
      const validoSilencioso = await verificarSessaoMasterValida(false);
      if (!validoSilencioso) {
        removerAtalhoMasterDom();
        return false;
      }
      montarAtalhoMasterDom();
      return true;
    }

    const valido = await verificarSessaoMasterValida(false);
    if (valido) {
      montarAtalhoMasterDom();
      return true;
    }

    removerAtalhoMasterDom();
    return false;
  }

  function verificarBarbeariaLiberada(loja) {
    if (typeof window.assinaturaLiberada === "function") {
      return window.assinaturaLiberada(loja);
    }
    return Boolean(loja && loja.agendamento_ativo !== false);
  }

  function inicializarIntegracaoSistema() {
    atualizarEstadoMasterNaInterface();

    const sb = obterClienteSupabase();
    if (sb?.auth && typeof sb.auth.onAuthStateChange === "function") {
      sb.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_OUT" || !session?.user || normalizarEmail(session.user.email) !== MASTER_EMAIL) {
          limparSessaoMasterLocal();
          removerAtalhoMasterDom();
          if (document.body?.classList.contains("page-master") || paginaAtualNome() === "master.html") {
            document.body?.classList.remove("master-autorizado");
            window.location.replace("./planos.html");
          }
          return;
        }
        atualizarEstadoMasterNaInterface();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", inicializarIntegracaoSistema);
  } else {
    inicializarIntegracaoSistema();
  }

  window.AppSistema = Object.freeze({
    MASTER_EMAIL,
    CHAVE_SESSAO_MASTER,
    obterClienteSupabase,
    normalizarEmail,
    ehMasterEmail: (email) => normalizarEmail(email) === MASTER_EMAIL,
    temSessaoMasterLocal: () => Boolean(lerSessaoMasterLocal()),
    estadoMasterAtual: () => estadoMasterCache === true,
    verificarSessaoMasterValida,
    autenticarMaster,
    encerrarSessaoMaster,
    atualizarEstadoMasterNaInterface,
    verificarBarbeariaLiberada
  });
})();
