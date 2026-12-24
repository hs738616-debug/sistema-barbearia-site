(function () {
  "use strict";

  const progressBar = document.getElementById("privacy-progress-bar");
  const topButton = document.getElementById("privacy-top");
  const links = Array.from(document.querySelectorAll(".privacy-toc a"));
  const sections = Array.from(document.querySelectorAll("[data-privacy-section]"));

  function atualizarLeitura() {
    const documentHeight = document.documentElement.scrollHeight - window.innerHeight;
    const progresso = documentHeight > 0 ? (window.scrollY / documentHeight) * 100 : 0;
    if (progressBar) progressBar.style.width = `${Math.min(100, Math.max(0, progresso))}%`;
    if (topButton) topButton.classList.toggle("visivel", window.scrollY > 500);
  }

  function atualizarIndiceAtivo() {
    let ativa = sections[0];
    const limite = window.scrollY + 180;

    sections.forEach((section) => {
      if (section.offsetTop <= limite) ativa = section;
    });

    links.forEach((link) => {
      const selecionada = ativa && link.getAttribute("href") === `#${ativa.id}`;
      link.classList.toggle("ativa", Boolean(selecionada));
      if (selecionada) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  let ticking = false;
  function aoRolar() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
      atualizarLeitura();
      atualizarIndiceAtivo();
      ticking = false;
    });
  }

  topButton?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  window.addEventListener("scroll", aoRolar, { passive: true });
  window.addEventListener("resize", aoRolar);
  atualizarLeitura();
  atualizarIndiceAtivo();
})();
