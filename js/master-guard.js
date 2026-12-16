/* ==========================================================================
   master-guard.js — Guarda síncrona pré-renderização de master.html
   Executado no <head> antes de renderizar a interface ou carregar dados.
   ========================================================================== */
(function () {
  "use strict";

  const MASTER_EMAIL = "hs738616@gmail.com";
  const CHAVE_SESSAO_MASTER = "barbearia_master_sessao_v1";

  function bloquearERedirecionar() {
    window.__MASTER_GUARD_BLOQUEADO__ = true;
    try {
      document.documentElement.style.visibility = "hidden";
    } catch (_) {}
    try {
      sessionStorage.removeItem(CHAVE_SESSAO_MASTER);
    } catch (_) {}
    try {
      localStorage.removeItem(CHAVE_SESSAO_MASTER);
    } catch (_) {}
    window.location.replace("./planos.html");
  }

  // Garante que nenhuma sessão antiga em localStorage seja aceita
  try {
    localStorage.removeItem(CHAVE_SESSAO_MASTER);
  } catch (_) {}

  try {
    const raw = sessionStorage.getItem(CHAVE_SESSAO_MASTER);
    if (!raw) {
      bloquearERedirecionar();
      return;
    }

    const sessao = JSON.parse(raw);
    const emailSessao = String(sessao?.email || "").trim().toLowerCase();
    const userId = String(sessao?.userId || "").trim();
    const hashSha256 = String(sessao?.tokenHashSha256 || "").trim();
    const formatoHashValido = /^[a-f0-9]{64}$/i.test(hashSha256);

    if (
      !sessao ||
      sessao.ativo !== true ||
      emailSessao !== MASTER_EMAIL ||
      !userId ||
      !formatoHashValido
    ) {
      bloquearERedirecionar();
      return;
    }

    window.__MASTER_GUARD_BLOQUEADO__ = false;
  } catch (_) {
    bloquearERedirecionar();
  }
})();
