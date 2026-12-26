(function () {
  "use strict";

  const configs = {
    master: {
      title: "Painel Master",
      subtitle: 'Planos: <strong id="plano-valor">Básico R$ 59,90 • Premium R$ 89,90</strong> • PIX: <strong id="plano-pix">-</strong>',
      defaultActive: "Resumo",
      nav: [
        ["Resumo", "⌂", "#sec-master-resumo"],
        ["Planos", "▱", "#sec-master-planos"],
        ["Barbearias", "⌂", "#sec-master-lojas"],
        ["Notificações", "♢", "#secao-central-notificacoes"],
        ["Logs", "◷", "#secao-historico-atividades"]
      ]
    },
    admin: {
      title: "Painel da Barbearia",
      subtitle: '<span id="subtitulo-barbearia">Faça login com seu e-mail cadastrado e senha para administrar sua barbearia</span>',
      defaultActive: "Agenda",
      nav: [
        ["Agenda", "▦", "#sec-admin-agenda"],
        ["Dashboard", "⌁", "#sec-admin-faturamento"],
        ["Caixa", "R$", "#bloco-despesas-caixa"],
        ["Clientes", "◯", "#sec-admin-clientes"],
        ["Serviços", "✂", "#sec-admin-servicos"],
        ["Conta", "○", "#sec-admin-perfil"]
      ]
    },
    planos: {
      title: "AgendAI",
      subtitle: "Planos e recursos",
      defaultActive: "Planos",
      nav: [
        ["Planos", "▱", "#secao-planos"],
        ["Recursos", "✦", "#secao-planos"],
        ["PIX", "R$", "#como-funciona"],
        ["Cadastro", "＋", "./cadastro.html#acesso"],
        ["Privacidade", "◇", "./privacidade.html"]
      ]
    }
  };

  function pageType() {
    if (document.body.classList.contains("page-master")) return "master";
    if (document.body.classList.contains("page-admin")) return "admin";
    return "planos";
  }

  function iconMarkup(symbol) {
    return '<span class="management-app-nav-icon" aria-hidden="true">' + symbol + "</span>";
  }

  function renderShell() {
    const type = pageType();
    const config = configs[type];
    const placeholder = document.getElementById("app-shell");
    if (!placeholder) return;

    const rightAction = type === "master"
      ? '<button class="management-app-square" type="button" id="btn-sino-notificacoes" aria-label="Abrir Central de Notificações">♢<span class="management-app-badge" id="badge-contador-notificacoes">0</span></button>'
      : type === "admin"
        ? '<button class="management-app-square management-app-notification" type="button" aria-label="Notificações">🔔</button><button class="management-app-square management-app-avatar" type="button" aria-label="Perfil">H</button>'
        : '<a class="management-app-square" href="./cadastro.html#acesso" aria-label="Cadastro ou acesso">＋</a>';

    const titleMarkup = type === "admin"
      ? '<strong>Painel da Barbearia</strong><button type="button" id="subtitulo-barbearia" class="management-app-admin-status">Entrar</button>'
      : '<strong>' + config.title + '</strong><span>' + config.subtitle + '</span>';

    const drawerLinks = type === "master"
      ? '<a href="./planos.html">Planos</a><a href="./index.html">Marcação de Horários</a><a href="./cadastro.html#acesso">Cadastro / Acesso</a><button class="management-app-drawer-action hidden" type="button" id="btn-voltar-master-topo">Voltar ao Master</button><button class="management-app-drawer-action" type="button" id="btn-sair-master" style="display:none;">Sair do Master</button>'
      : type === "admin"
        ? '<a href="./planos.html">Planos</a><a id="link-painel-master-admin" class="hidden" href="./master.html" hidden aria-hidden="true">Painel Master</a><button class="management-app-drawer-action hidden" type="button" id="btn-abrir-troca-senha">Alterar senha</button><button class="management-app-drawer-action hidden" type="button" id="btn-sair-admin">Sair</button>'
        : '<a href="./index.html">Marcação de Horários</a><a href="./cadastro.html#acesso">Cadastro / Acesso</a><a href="./privacidade.html">Privacidade</a>';

    placeholder.innerHTML =
      '<header class="management-app-topbar">' +
        '<button class="management-app-square management-app-menu" type="button" aria-label="Abrir menu lateral" aria-expanded="false" aria-controls="management-app-drawer">☰</button>' +
        '<div class="management-app-title">' + titleMarkup + '</div>' +
        '<div class="management-app-header-actions">' + rightAction + '</div>' +
      '</header>' +
      '<div class="management-app-backdrop" hidden></div>' +
      '<aside class="management-app-drawer" id="management-app-drawer" aria-hidden="true">' +
        '<div class="management-app-drawer-head"><strong>' + config.title + '</strong><button class="management-app-square management-app-drawer-close" type="button" aria-label="Fechar menu lateral">×</button></div>' +
        '<nav aria-label="Menu lateral">' + drawerLinks + '</nav>' +
      '</aside>' +
      '<nav class="management-app-bottom-nav" aria-label="Navegação principal">' +
        config.nav.map(function (item) {
          return '<a href="' + item[2] + '" data-app-label="' + item[0] + '">' + iconMarkup(item[1]) + '<b>' + item[0] + '</b></a>';
        }).join("") +
      '</nav>';

    const drawer = placeholder.querySelector(".management-app-drawer");
    const backdrop = placeholder.querySelector(".management-app-backdrop");
    const menuButton = placeholder.querySelector(".management-app-menu");

    function setDrawer(open) {
      drawer.classList.toggle("open", open);
      drawer.setAttribute("aria-hidden", open ? "false" : "true");
      menuButton.setAttribute("aria-expanded", open ? "true" : "false");
      backdrop.hidden = !open;
    }

    menuButton.addEventListener("click", function () { setDrawer(true); });
    placeholder.querySelector(".management-app-drawer-close").addEventListener("click", function () { setDrawer(false); });
    backdrop.addEventListener("click", function () { setDrawer(false); });
    drawer.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () { setDrawer(false); });
    });

    const nav = placeholder.querySelector(".management-app-bottom-nav");
    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        if (type !== "admin" && link.getAttribute("href").indexOf("#") === 0) {
          setActive(link.dataset.appLabel);
        }
      });
    });

    function ativarAbaAdmin(label) {
      const classes = ["admin-tab-agenda", "admin-tab-dashboard", "admin-tab-caixa", "admin-tab-clientes", "admin-tab-servicos", "admin-tab-conta"];
      document.body.classList.remove.apply(document.body.classList, classes);
      const classe = {
        Agenda: "admin-tab-agenda",
        Dashboard: "admin-tab-dashboard",
        Caixa: "admin-tab-caixa",
        Clientes: "admin-tab-clientes",
        Serviços: "admin-tab-servicos",
        Conta: "admin-tab-conta"
      }[label];
      if (classe) document.body.classList.add(classe);
    }

    if (type === "admin") {
      const adminStatus = placeholder.querySelector("#subtitulo-barbearia");
      if (adminStatus) {
        const sincronizarStatusAdmin = function () {
          adminStatus.classList.toggle("is-login-action", adminStatus.textContent.trim() === "Entrar");
        };
        sincronizarStatusAdmin();
        new MutationObserver(sincronizarStatusAdmin).observe(adminStatus, { childList: true, characterData: true, subtree: true });
        adminStatus.addEventListener("click", function () {
          if (adminStatus.textContent.trim() !== "Entrar") return;
          document.getElementById("login-email-barbeiro")?.focus();
          document.getElementById("secao-login-admin")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
      nav.querySelectorAll("a").forEach(function (link) {
        link.addEventListener("click", function (event) {
          event.preventDefault();
          ativarAbaAdmin(link.dataset.appLabel);
          setActive(link.dataset.appLabel);
        });
      });
      ativarAbaAdmin(config.defaultActive);
    }

    function setActive(label) {
      nav.querySelectorAll("a").forEach(function (link) {
        link.classList.toggle("active", link.dataset.appLabel === label);
      });
    }

    function resolveActive() {
      const hash = window.location.hash;
      const matched = config.nav.find(function (item) {
        return item[2].indexOf("#") === 0 && item[2] === hash;
      });
      if (matched) {
        setActive(matched[0]);
        return;
      }
      if (type === "planos" && window.location.pathname.indexOf("planos.html") !== -1) {
        setActive(config.defaultActive);
      } else if (type !== "planos") {
        setActive(config.defaultActive);
      }
    }

    window.addEventListener("hashchange", resolveActive);
    resolveActive();
  }

  renderShell();
})();
