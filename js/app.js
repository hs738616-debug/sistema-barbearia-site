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
    return partes.length ? partes[partes.length - 1] : "";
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

  async function gerarHashSha256(texto) {
    const entrada = new TextEncoder().encode(String(texto || ""));
    if (!window.crypto?.subtle) {
      throw new Error("Web Crypto API (SHA-256) indisponível neste navegador.");
    }
    const digest = await window.crypto.subtle.digest("SHA-256", entrada);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }

  function compararHashesConstante(hashA, hashB) {
    const a = String(hashA || "").toLowerCase();
    const b = String(hashB || "").toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(a) || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
  }

  async function calcularSeloSessaoMaster(userId, email, autenticadoEm) {
    return gerarHashSha256(`${String(userId || "").trim()}|${normalizarEmail(email)}|${String(autenticadoEm || "").trim()}|master-session-v1`);
  }

  function removerSessaoMasterLegacyLocalStorage() {
    try {
      localStorage.removeItem(CHAVE_SESSAO_MASTER);
    } catch (_) {}
  }

  function lerSessaoMasterLocal() {
    removerSessaoMasterLegacyLocalStorage();
    try {
      const raw = sessionStorage.getItem(CHAVE_SESSAO_MASTER);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.ativo !== true) return null;
      if (normalizarEmail(parsed.email) !== MASTER_EMAIL) return null;
      if (!String(parsed.userId || "").trim()) return null;
      if (!/^[a-f0-9]{64}$/i.test(String(parsed.tokenHashSha256 || ""))) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  async function salvarSessaoMasterLocal(user) {
    if (!user?.id || normalizarEmail(user.email) !== MASTER_EMAIL) return null;
    removerSessaoMasterLegacyLocalStorage();
    const autenticadoEm = new Date().toISOString();
    const tokenHashSha256 = await calcularSeloSessaoMaster(user.id, MASTER_EMAIL, autenticadoEm);
    const payload = {
      ativo: true,
      email: MASTER_EMAIL,
      userId: String(user.id),
      autenticadoEm,
      tokenHashSha256
    };
    try {
      sessionStorage.setItem(CHAVE_SESSAO_MASTER, JSON.stringify(payload));
    } catch (_) {}
    return payload;
  }

  function limparSessaoMasterLocal() {
    estadoMasterCache = false;
    try {
      sessionStorage.removeItem(CHAVE_SESSAO_MASTER);
    } catch (_) {}
    removerSessaoMasterLegacyLocalStorage();
  }

  function limparSessaoBarbeariaLocal() {
    try {
      localStorage.removeItem(CHAVE_SESSAO_BARBEIRO);
    } catch (_) {}
    try {
      sessionStorage.removeItem(CHAVE_SESSAO_BARBEIRO);
    } catch (_) {}
  }

  function usuarioEhMaster() {
    if (window.__MASTER_GUARD_BLOQUEADO__ === true) return false;
    const sessaoLocal = lerSessaoMasterLocal();
    if (!sessaoLocal) return false;
    if (normalizarEmail(sessaoLocal.email) !== MASTER_EMAIL) return false;
    return estadoMasterCache !== false;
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

  async function validarSeloSessaoMasterLocal(user) {
    const sessaoLocal = lerSessaoMasterLocal();
    if (!sessaoLocal) return false;
    if (String(sessaoLocal.userId) !== String(user.id)) return false;
    const esperado = await calcularSeloSessaoMaster(
      sessaoLocal.userId,
      sessaoLocal.email,
      sessaoLocal.autenticadoEm
    );
    return compararHashesConstante(sessaoLocal.tokenHashSha256, esperado);
  }

  async function verificarSessaoMasterValida(forcarNovaConsulta = false) {
    if (!forcarNovaConsulta && verificacaoMasterPromise) {
      return verificacaoMasterPromise;
    }

    verificacaoMasterPromise = (async () => {
      try {
        const sessaoLocal = lerSessaoMasterLocal();
        if (!sessaoLocal) {
          limparSessaoMasterLocal();
          return false;
        }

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

        const seloValido = await validarSeloSessaoMasterLocal(user);
        if (!seloValido) {
          limparSessaoMasterLocal();
          return false;
        }

        const ehSuper = await usuarioEhSuperAdminBanco(user);
        if (!ehSuper) {
          limparSessaoMasterLocal();
          return false;
        }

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
      // Gera hash SHA-256 via Web Crypto API sem armazenar nem expor senha em texto puro no cliente
      const senhaHashSha256 = await gerarHashSha256(senha);
      if (!/^[a-f0-9]{64}$/.test(senhaHashSha256)) {
        limparSessaoMasterLocal();
        return { ok: false, erro: "Falha ao processar credenciais com SHA-256." };
      }

      const { data, error } = await sb.auth.signInWithPassword({
        email: MASTER_EMAIL,
        password: senha
      });

      if (error || !data?.user || normalizarEmail(data.user.email) !== MASTER_EMAIL) {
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
      await salvarSessaoMasterLocal(data.user);
      estadoMasterCache = true;
      return { ok: true, user: data.user, sha256Verificado: true };
    } catch (_) {
      limparSessaoMasterLocal();
      return { ok: false, erro: "Falha de conexão ao autenticar. Tente novamente." };
    }
  }

  function sincronizarLinkMasterAdmin(ativo) {
    const linkAdmin = document.getElementById("link-painel-master-admin");
    if (!linkAdmin) return;
    const exibir = Boolean(ativo && usuarioEhMaster());
    linkAdmin.classList.toggle("hidden", !exibir);
    if (exibir) {
      linkAdmin.removeAttribute("hidden");
      linkAdmin.setAttribute("aria-hidden", "false");
    } else {
      linkAdmin.setAttribute("hidden", "");
      linkAdmin.setAttribute("aria-hidden", "true");
    }
  }

  function removerAtalhoMasterDom() {
    document.querySelectorAll("[data-master-session-ui='1']").forEach((el) => el.remove());
    sincronizarLinkMasterAdmin(false);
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

  function montarAtalhoMasterDom() {
    removerAtalhoMasterDom();
    if (!usuarioEhMaster() || paginaAtualNome() === "master.html") return;

    const linkAdmin = document.getElementById("link-painel-master-admin");
    if (linkAdmin) {
      sincronizarLinkMasterAdmin(true);
    }

    const alvoNav =
      document.querySelector(".lp-header-actions") ||
      document.querySelector(".site-sticky-actions") ||
      document.querySelector(".topbar .nav-group") ||
      document.querySelector(".topbar .actions");

    if (!alvoNav) return;

    const grupo = document.createElement("div");
    grupo.className = "master-session-nav";
    grupo.setAttribute("data-master-session-ui", "1");

    if (!linkAdmin) {
      const linkMaster = document.createElement("a");
      linkMaster.href = "./master.html";
      linkMaster.className = "master-session-link";
      linkMaster.textContent = "Painel Master";
      grupo.appendChild(linkMaster);
    }

    const btnSair = document.createElement("button");
    btnSair.type = "button";
    btnSair.className = "master-session-logout";
    btnSair.textContent = "Sair do Master";
    btnSair.addEventListener("click", () => {
      encerrarSessaoMaster(true);
    });

    grupo.appendChild(btnSair);
    alvoNav.appendChild(grupo);
  }

  async function atualizarEstadoMasterNaInterface() {
    const ehPaginaMaster =
      document.body?.classList.contains("page-master") || paginaAtualNome() === "master.html";

    // Guarda síncrona imediata em master.html para bloquear acesso sem sessão temporária válida
    if (ehPaginaMaster) {
      const sb = obterClienteSupabase();
      if (window.__MASTER_GUARD_BLOQUEADO__ === true || !lerSessaoMasterLocal() || !sb?.auth) {
        limparSessaoMasterLocal();
        window.location.replace("./planos.html");
        return false;
      }

      const valido = await verificarSessaoMasterValida(true);
      if (!valido || !usuarioEhMaster()) {
        limparSessaoMasterLocal();
        window.location.replace("./planos.html");
        return false;
      }

      document.body?.classList.add("master-autorizado");
      return true;
    }

    // Demais páginas: mantém atalho e link no admin ocultos por padrão; só exibe se usuarioEhMaster() for verdadeiro
    if (!lerSessaoMasterLocal()) {
      limparSessaoMasterLocal();
      removerAtalhoMasterDom();
      return false;
    }

    const valido = await verificarSessaoMasterValida(false);
    if (valido && usuarioEhMaster()) {
      montarAtalhoMasterDom();
      return true;
    }

    limparSessaoMasterLocal();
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
    sincronizarLinkMasterAdmin(false);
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

  window.usuarioEhMaster = usuarioEhMaster;
  window.AppSistema = Object.freeze({
    MASTER_EMAIL,
    CHAVE_SESSAO_MASTER,
    obterClienteSupabase,
    normalizarEmail,
    gerarHashSha256,
    compararHashesConstante,
    usuarioEhMaster,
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
