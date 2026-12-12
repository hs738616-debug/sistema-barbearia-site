<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="theme-color" content="#123B70" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="Barbearia" />
  <link rel="manifest" href="./manifest.webmanifest" />
  <link rel="apple-touch-icon" href="./icons/apple-touch-icon.png" />
  <link rel="icon" type="image/svg+xml" href="./icons/icon.svg" />
  <title>Painel da Barbearia — Gestão, Equipe, Comissões e Relatórios</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="./css/style.css" />
</head>
<body class="page-panel page-admin">
  <div class="container">
    <header class="topbar">
      <div>
        <h1>Painel da Barbearia</h1>
        <p class="muted" id="subtitulo-barbearia">Faça login com seu e-mail cadastrado e senha para administrar sua barbearia</p>
      </div>
      <nav class="nav-group" aria-label="Navegação da barbearia">
        <a class="link-pill" id="link-agendamento" href="./index.html">Ver Agendamento</a>
        <button class="btn btn-sec btn-sm hidden" type="button" id="btn-abrir-troca-senha">Alterar Senha</button>
        <button class="btn btn-sec btn-sm hidden" type="button" id="btn-sair-admin">Sair</button>
      </nav>
    </header>

    <div id="feedback-admin" class="msg-ok" role="status"></div>
    <div id="erro-admin" class="msg-err" role="alert"></div>

    <section class="card" id="secao-login-admin">
      <h2>Acesso Restrito da Barbearia</h2>
      <p class="muted" style="margin-bottom:14px;" id="descricao-login-barbearia">
        Entre com o e-mail cadastrado e a senha (ou senha provisória autorizada pelo Master) da barbearia vinculada a este link.
      </p>
      <form id="form-login-barbeiro" novalidate>
        <label for="login-email-barbeiro">E-mail Cadastrado</label>
        <input id="login-email-barbeiro" type="email" inputmode="email" autocomplete="email" required placeholder="Ex.: contato@suabarbearia.com.br" />

        <label for="login-senha-barbeiro">Senha ou Senha Provisória</label>
        <input id="login-senha-barbeiro" type="password" autocomplete="current-password" required placeholder="Digite sua senha" />

        <div class="row-acoes">
          <button class="btn" type="submit" id="btn-entrar-admin">Entrar no Painel</button>
          <button class="btn btn-sec" type="button" id="btn-esqueci-senha-admin">Esqueci minha senha</button>
        </div>
      </form>
    </section>

    <section class="card hidden" id="secao-troca-senha-admin">
      <h2>Alterar Senha de Acesso</h2>
      <p class="muted" style="margin-bottom:14px;" id="descricao-troca-senha">
        Defina uma nova senha para substituir sua senha provisória e proteger o acesso da sua barbearia.
      </p>
      <form id="form-troca-senha-barbeiro" novalidate>
        <label for="nova-senha-barbeiro">Nova Senha</label>
        <input id="nova-senha-barbeiro" type="password" autocomplete="new-password" minlength="6" required placeholder="Mínimo de 6 caracteres" />

        <label for="confirmar-nova-senha-barbeiro">Confirmar Nova Senha</label>
        <input id="confirmar-nova-senha-barbeiro" type="password" autocomplete="new-password" minlength="6" required placeholder="Repita a nova senha" />

        <div class="row-acoes">
          <button class="btn btn-ok" type="submit" id="btn-salvar-nova-senha">Salvar Nova Senha</button>
          <button class="btn btn-sec hidden" type="button" id="btn-cancelar-troca-senha">Cancelar</button>
        </div>
      </form>
    </section>

    <div id="conteudo-autenticado-admin" class="hidden">
      <section class="card">
        <h2>Barbearia Vinculada</h2>
        <div class="grid-2">
          <div>
            <label for="seletor-barbearia">Sua Barbearia</label>
            <select id="seletor-barbearia"></select>
          </div>
          <div class="acoes-filtro">
            <button class="btn btn-sec" type="button" id="btn-recarregar-admin">Recarregar Dados</button>
          </div>
        </div>
        <div id="aviso-assinatura" class="bloqueio-box hidden">
          <strong>Acesso restrito / Assinatura pendente:</strong>
          <p class="muted" id="texto-aviso-assinatura" style="margin-top:6px;">
            A assinatura desta barbearia não está ativa ou encontra-se com mensalidade pendente/atrasada. Regularize o pagamento para operar normalmente.
          </p>
        </div>
      </section>

      <div id="area-operacional-admin">
        <!-- Resumo Financeiro, Atendimentos e Comissões -->
        <section class="card">
          <div class="card-header-soft">
            <h2>Faturamento, Atendimentos e Comissões</h2>
            <p class="muted">Acompanhe o desempenho financeiro da sua barbearia no período selecionado.</p>
          </div>

          <div class="grid-3" style="margin-bottom:14px;">
            <div>
              <label for="filtro-periodo-relatorio">Período de Análise</label>
              <select id="filtro-periodo-relatorio">
                <option value="todos">Todo o período</option>
                <option value="hoje">Hoje (Brasília)</option>
                <option value="mes_atual">Mês atual</option>
                <option value="ano_atual">Ano atual</option>
              </select>
            </div>
            <div>
              <label for="filtro-barbeiro-relatorio">Filtrar por Barbeiro</label>
              <select id="filtro-barbeiro-relatorio">
                <option value="todos">Todos os barbeiros</option>
              </select>
            </div>
            <div class="acoes-filtro" style="margin-bottom:0;">
              <button class="btn btn-sec btn-sm" type="button" id="btn-exportar-relatorio">Exportar Relatório CSV</button>
              <button class="btn btn-sec btn-sm" type="button" id="btn-imprimir-relatorio">Imprimir</button>
            </div>
          </div>

          <div class="grid-3" style="margin-bottom:12px;">
            <div class="resumo-box" style="margin-bottom:0; background:var(--ok-bg); border-color:var(--ok-border);">
              <div class="muted" style="color:var(--ok);">Faturamento (Finalizados)</div>
              <div style="font-size:1.3rem; font-weight:800; color:var(--ok);" id="metric-faturamento-barbearia">R$ 0,00</div>
            </div>
            <div class="resumo-box" style="margin-bottom:0;">
              <div class="muted">Atendimentos Finalizados</div>
              <div style="font-size:1.3rem; font-weight:800; color:var(--navy);" id="metric-qtd-atendimentos">0</div>
            </div>
            <div class="resumo-box" style="margin-bottom:0; background:var(--warn-bg); border-color:var(--warn-border);">
              <div class="muted" style="color:var(--warn);">Total de Comissões</div>
              <div style="font-size:1.3rem; font-weight:800; color:var(--warn);" id="metric-total-comissoes">R$ 0,00</div>
            </div>
          </div>

          <div class="grid-2" style="margin-bottom:0;">
            <div class="resumo-box" style="margin-bottom:0;">
              <div class="muted">Receita Líquida da Barbearia (após comissões)</div>
              <div style="font-size:1.15rem; font-weight:800; color:var(--navy);" id="metric-receita-liquida">R$ 0,00</div>
            </div>
            <div class="resumo-box" style="margin-bottom:0;">
              <div class="muted">Agendamentos Pendentes / Cancelados no Período</div>
              <div style="font-size:1.05rem; font-weight:800; color:var(--navy);" id="metric-status-resumo">0 pendentes • 0 cancelados</div>
            </div>
          </div>
        </section>

        <!-- Desempenho dos Barbeiros -->
        <section class="card">
          <div class="card-header-soft">
            <h2>Equipe de Barbeiros e Desempenho</h2>
            <p class="muted">Cadastre barbeiros, defina o percentual de comissão de cada um e acompanhe atendimentos, faturamento e comissões.</p>
          </div>

          <form id="form-novo-barbeiro" class="grid-3" style="margin-bottom:16px;">
            <div>
              <label for="nome-barbeiro-input">Nome do Barbeiro</label>
              <input id="nome-barbeiro-input" type="text" placeholder="Ex.: Carlos Souza" required />
            </div>
            <div>
              <label for="telefone-barbeiro-input">Telefone / WhatsApp</label>
              <input id="telefone-barbeiro-input" type="tel" placeholder="Ex.: (86) 9 9999-9999" />
            </div>
            <div>
              <label for="comissao-barbeiro-input">Comissão (%)</label>
              <input id="comissao-barbeiro-input" type="number" step="0.5" min="0" max="100" value="50" required />
            </div>
            <div>
              <label for="especialidade-barbeiro-input">Especialidade</label>
              <input id="especialidade-barbeiro-input" type="text" placeholder="Ex.: Degradê, Barba, Navalhado" />
            </div>
            <div class="acoes-filtro" style="grid-column: span 2; margin-bottom:0;">
              <button class="btn" type="submit" id="btn-adicionar-barbeiro">+ Adicionar Barbeiro</button>
            </div>
          </form>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Barbeiro</th>
                  <th>Comissão (%)</th>
                  <th>Atendimentos</th>
                  <th>Faturamento Gerado</th>
                  <th>Comissão a Pagar</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody id="corpo-tabela-barbeiros">
                <tr><td colspan="6" class="muted">Carregando desempenho dos barbeiros...</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Horários de Funcionamento -->
        <section class="card">
          <div class="card-header-soft">
            <h2>Horários de Funcionamento</h2>
            <p class="muted">Defina intervalo de abertura e fechamento e os horários disponíveis no agendamento da sua barbearia.</p>
          </div>

          <form id="form-horarios-barbearia">
            <div class="grid-3">
              <div>
                <label for="hora-abertura-input">Abertura</label>
                <input id="hora-abertura-input" type="time" value="08:00" required />
              </div>
              <div>
                <label for="hora-fechamento-input">Fechamento</label>
                <input id="hora-fechamento-input" type="time" value="19:30" required />
              </div>
              <div>
                <label for="intervalo-minutos-select">Intervalo entre Horários</label>
                <select id="intervalo-minutos-select">
                  <option value="30">A cada 30 minutos</option>
                  <option value="45">A cada 45 minutos</option>
                  <option value="60">A cada 60 minutos</option>
                </select>
              </div>
            </div>

            <label>Dias de Funcionamento da Semana</label>
            <div class="dias-semana-grid" id="grupo-dias-semana">
              <label class="dia-check"><input type="checkbox" name="dia-funcionamento" value="1" checked /> Segunda</label>
              <label class="dia-check"><input type="checkbox" name="dia-funcionamento" value="2" checked /> Terça</label>
              <label class="dia-check"><input type="checkbox" name="dia-funcionamento" value="3" checked /> Quarta</label>
              <label class="dia-check"><input type="checkbox" name="dia-funcionamento" value="4" checked /> Quinta</label>
              <label class="dia-check"><input type="checkbox" name="dia-funcionamento" value="5" checked /> Sexta</label>
              <label class="dia-check"><input type="checkbox" name="dia-funcionamento" value="6" checked /> Sábado</label>
              <label class="dia-check"><input type="checkbox" name="dia-funcionamento" value="0" /> Domingo</label>
            </div>

            <div class="grid-2">
              <div>
                <label for="datas-bloqueadas-input">Datas Fechadas / Feriados (AAAA-MM-DD por vírgula)</label>
                <input id="datas-bloqueadas-input" type="text" placeholder="Ex.: 2026-12-25, 2027-01-01" />
              </div>
              <div>
                <label for="antecedencia-cancelamento-select">Cancelamento pelo Cliente (Antecedência mínima)</label>
                <select id="antecedencia-cancelamento-select">
                  <option value="0">Sem antecedência mínima</option>
                  <option value="1">1 hora antes</option>
                  <option value="2" selected>2 horas antes</option>
                  <option value="4">4 horas antes</option>
                  <option value="12">12 horas antes</option>
                  <option value="24">24 horas antes</option>
                </select>
              </div>
            </div>

            <label for="horarios-bloqueados-input">Horários Bloqueados / Pausa (separados por vírgula)</label>
            <input id="horarios-bloqueados-input" type="text" placeholder="Ex.: 12:00, 12:30" />

            <button class="btn btn-ok" type="submit" id="btn-salvar-horarios">Salvar Horários da Barbearia</button>
          </form>
        </section>

        <!-- Serviços e Preços -->
        <section class="card">
          <div class="card-header-soft">
            <h2>Serviços, Preços e Duração</h2>
            <p class="muted">Cadastre e edite os serviços, valores e duração (em minutos) exibidos na página de agendamento da sua barbearia.</p>
          </div>

          <form id="form-novo-servico" class="grid-3" style="margin-bottom:16px;">
            <div>
              <label for="nome-servico-input">Tipo de Corte / Serviço</label>
              <input id="nome-servico-input" type="text" placeholder="Ex.: Corte Degradê, Barba Completa, Corte + Barba" required />
            </div>
            <div>
              <label for="valor-servico-input">Valor (R$)</label>
              <input id="valor-servico-input" type="number" step="0.01" min="0" placeholder="Ex.: 35.00" required />
            </div>
            <div>
              <label for="duracao-servico-input">Duração (min)</label>
              <select id="duracao-servico-input">
                <option value="15">15 minutos</option>
                <option value="30" selected>30 minutos</option>
                <option value="45">45 minutos</option>
                <option value="60">60 minutos (1h)</option>
                <option value="90">90 minutos (1h30)</option>
                <option value="120">120 minutos (2h)</option>
              </select>
            </div>
            <div style="grid-column: 1 / -1; margin-bottom:4px;">
              <button class="btn" type="submit" id="btn-adicionar-servico">+ Adicionar Serviço</button>
            </div>
          </form>

          <div class="table-wrap">
            <table>
              <thead><tr><th>Serviço</th><th>Valor / Duração</th><th>Ações</th></tr></thead>
              <tbody id="corpo-tabela-servicos"><tr><td colspan="3" class="muted">Carregando serviços...</td></tr></tbody>
            </table>
          </div>
        </section>

        <!-- Agendamentos -->
        <section class="card">
          <h2>Agendamentos e Atribuição de Barbeiro</h2>
          <div class="grid-3" style="margin-bottom:12px;">
            <div>
              <label for="filtro-agenda-periodo">Filtrar Agenda</label>
              <select id="filtro-agenda-periodo">
                <option value="todos">Todos os agendamentos</option>
                <option value="hoje">Hoje (Brasília)</option>
                <option value="amanha">Amanhã</option>
                <option value="pendentes">Apenas Pendentes</option>
              </select>
            </div>
            <div>
              <label for="filtro-agenda-barbeiro">Barbeiro</label>
              <select id="filtro-agenda-barbeiro">
                <option value="todos">Todos os barbeiros</option>
              </select>
            </div>
            <div>
              <label for="filtro-agenda-busca">Buscar Cliente / Serviço</label>
              <input id="filtro-agenda-busca" type="text" placeholder="Nome, telefone ou serviço..." />
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Serviço / Horário</th>
                  <th>Barbeiro / Comissão</th>
                  <th>Valor Final</th>
                  <th>Status</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody id="corpo-tabela-agendamentos">
                <tr><td colspan="6" class="muted">Carregando agendamentos...</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Clientes e Histórico -->
        <section class="card">
          <div class="card-header-soft">
            <h2>Clientes e Histórico de Atendimentos</h2>
            <p class="muted">Consulte clientes, quantidade de serviços finalizados, cancelados e histórico completo.</p>
          </div>

          <div class="grid-2" style="margin-bottom:12px;">
            <div>
              <label for="filtro-cliente-admin">Buscar cliente</label>
              <input id="filtro-cliente-admin" type="text" placeholder="Filtrar por nome ou telefone..." />
            </div>
            <div>
              <label for="filtro-status-historico">Filtrar histórico por status</label>
              <select id="filtro-status-historico">
                <option value="todos">Todos os atendimentos</option>
                <option value="finalizado">Apenas Finalizados</option>
                <option value="cancelado">Apenas Cancelados</option>
                <option value="pendente">Apenas Pendentes</option>
              </select>
            </div>
          </div>

          <div class="table-wrap">
            <table>
              <thead><tr><th>Cliente / Telefone</th><th>Finalizados</th><th>Cancelados</th><th>Histórico</th></tr></thead>
              <tbody id="corpo-tabela-clientes"><tr><td colspan="4" class="muted">Carregando histórico de clientes...</td></tr></tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  </div>

  <!-- Modal Desconto e Barbeiro -->
  <div id="modal-desconto" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="titulo-modal-desconto">
    <div class="modal-card">
      <h2 id="titulo-modal-desconto">Editar Valor, Desconto e Barbeiro</h2>
      <p class="muted" id="cliente-modal-desconto" style="margin-bottom:14px;"></p>

      <label for="select-barbeiro-agendamento">Barbeiro Responsável</label>
      <select id="select-barbeiro-agendamento">
        <option value="">Sem barbeiro definido</option>
      </select>

      <label for="tipo-desconto">Tipo de Desconto</label>
      <select id="tipo-desconto">
        <option value="valor">Valor fixo (R$)</option>
        <option value="percentual">Percentual (%)</option>
      </select>

      <label for="valor-entrada-desconto" id="label-entrada-desconto">Valor do Desconto (R$)</label>
      <input id="valor-entrada-desconto" type="number" step="0.01" min="0" value="0" />

      <div class="resumo-box">
        <div><strong>Valor original do serviço:</strong> R$ <span id="resumo-valor-servico">0,00</span></div>
        <div><strong>Desconto calculado:</strong> R$ <span id="resumo-valor-desconto">0,00</span></div>
        <div><strong>Valor final:</strong> R$ <span id="resumo-valor-final" style="color:var(--ok); font-weight:800;">0,00</span></div>
        <div><strong>Comissão estimada (<span id="resumo-comissao-pct">50</span>%):</strong> R$ <span id="resumo-valor-comissao">0,00</span></div>
      </div>

      <div class="modal-actions">
        <button class="btn btn-sec btn-sm" type="button" id="btn-fechar-modal">Cancelar</button>
        <button class="btn btn-ok btn-sm" type="button" id="btn-salvar-desconto">Salvar Alterações</button>
      </div>
    </div>
  </div>

  <!-- Modal Histórico do Cliente -->
  <div id="modal-historico" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="titulo-modal-historico">
    <div class="modal-card">
      <h2 id="titulo-modal-historico">Histórico do Cliente</h2>
      <p class="muted" id="subtitulo-modal-historico" style="margin-bottom:14px;"></p>
      <div class="table-wrap">
        <table style="min-width:420px;">
          <thead><tr><th>Data / Hora</th><th>Serviço / Barbeiro</th><th>Valor</th><th>Status</th></tr></thead>
          <tbody id="corpo-modal-historico"></tbody>
        </table>
      </div>
      <div class="modal-actions">
        <button class="btn btn-sec btn-sm" type="button" id="btn-fechar-historico">Fechar</button>
      </div>
    </div>
  </div>

  <!-- Modal Editar Serviço -->
  <div id="modal-servico" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="titulo-modal-servico">
    <div class="modal-card">
      <h2 id="titulo-modal-servico">Editar Serviço / Preço</h2>
      <label for="edit-servico-nome">Nome do serviço</label>
      <input id="edit-servico-nome" type="text" />
      <label for="edit-servico-valor">Valor (R$)</label>
      <input id="edit-servico-valor" type="number" step="0.01" min="0" />
      <label for="edit-servico-duracao">Duração (minutos)</label>
      <select id="edit-servico-duracao">
        <option value="15">15 minutos</option>
        <option value="30">30 minutos</option>
        <option value="45">45 minutos</option>
        <option value="60">60 minutos (1h)</option>
        <option value="90">90 minutos (1h30)</option>
        <option value="120">120 minutos (2h)</option>
      </select>
      <div id="erro-modal-servico" class="msg-err" role="alert"></div>
      <div class="modal-actions">
        <button class="btn btn-sec btn-sm" type="button" id="btn-fechar-servico">Cancelar</button>
        <button class="btn btn-ok btn-sm" type="button" id="btn-salvar-servico">Salvar</button>
      </div>
    </div>
  </div>

  <!-- Modal Editar Barbeiro -->
  <div id="modal-barbeiro" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="titulo-modal-barbeiro">
    <div class="modal-card">
      <h2 id="titulo-modal-barbeiro">Editar Barbeiro e Comissão</h2>
      <label for="edit-barbeiro-nome">Nome do Barbeiro</label>
      <input id="edit-barbeiro-nome" type="text" />
      <label for="edit-barbeiro-telefone">Telefone / WhatsApp</label>
      <input id="edit-barbeiro-telefone" type="tel" />
      <label for="edit-barbeiro-especialidade">Especialidade</label>
      <input id="edit-barbeiro-especialidade" type="text" />
      <label for="edit-barbeiro-comissao">Comissão (%)</label>
      <input id="edit-barbeiro-comissao" type="number" step="0.5" min="0" max="100" />
      <label for="edit-barbeiro-ativo">Status na Equipe</label>
      <select id="edit-barbeiro-ativo">
        <option value="true">Ativo</option>
        <option value="false">Inativo</option>
      </select>
      <div id="erro-modal-barbeiro" class="msg-err" role="alert"></div>
      <div class="modal-actions">
        <button class="btn btn-sec btn-sm" type="button" id="btn-fechar-barbeiro">Cancelar</button>
        <button class="btn btn-ok btn-sm" type="button" id="btn-salvar-barbeiro">Salvar Barbeiro</button>
      </div>
    </div>
  </div>

  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
  <script src="./js/config.js"></script>
  <script src="./js/utils.js"></script>
  <script src="./js/api.js"></script>
  <script src="./js/admin.js"></script>
</body>
</html>
