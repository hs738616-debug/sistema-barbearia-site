# Instrucoes do projeto: sistema-barbearia-site

Estas instrucoes aplicam-se ao repositorio inteiro. Use-as com o contexto dos arquivos afetados e nao repita regras ja exigidas por ferramentas/linters.

## Visao geral

- Este e um site estatico de agendamento e administracao para barbearias, publicado como arquivos HTML/CSS/JS puros.
- A interface usa HTML5, CSS3 e JavaScript vanilla; nao introduza React, frameworks, bundlers ou sistemas de build sem uma solicitacao explicita.
- O backend e Supabase (cliente via CDN, Auth, tabelas, RPCs e Edge Functions). SQL operacional fica em `sql/` e `supabase/`.
- Nao suponha que existe um gerenciador de pacotes ou suite automatizada completa. Valide alteracoes estaticas com os scripts disponiveis e, quando necessario, por navegador/servidor local.

## Arquitetura e responsabilidades

- Mantenha paginas HTML enxutas. O HTML pode conter estrutura, ids usados pelo JS e carregamento dos scripts; nao coloque consultas ao banco, regras de negocio ou grandes blocos de logica em HTML.
- Use `js/config.js` para configuracao central e criacao do cliente Supabase. Nao transforme esse arquivo em camada de operacoes de dominio.
- `js/api.js` e a camada atual para wrappers e chamadas ao Supabase. Os scripts de pagina devem usar wrappers globais existentes em vez de chamar `db.from(...)`/`db.rpc(...)` diretamente.
- O projeto tambem possui modulos auxiliares de dominio e pagina em `js/`; mantenha cada modulo coerente com sua responsabilidade. Antes de criar uma funcao, procure um wrapper ou helper equivalente.
- Ao criar novas chamadas ao banco, prefira adicionar o acesso em `js/api.js` ou em um modulo de dominio em `js/` que exponha uma API clara, e preserve a camada atual em vez de criar um segundo caminho paralelo.
- Scripts de pagina devem resolver seus dados por wrappers e expor os comportamentos de UI/eventos no modulo da pagina.
- Respeite a ordem de carregamento dos scripts das paginas: Supabase/CDN, `config.js`, `utils.js`, `api.js`, modulos compartilhados e por fim o script da pagina.
- Considere os nomes alternativos de colunas e dados legados usados pelo projeto; nao os normalize ou renomeie isoladamente.

## JavaScript e UI

- Preserve o estilo IIFE (`(function () { "use strict"; ... })()`) e as APIs globais ja usadas pelas paginas, salvo quando uma refatoracao solicitada exija outro padrao.
- Reutilize helpers de `utils.js`, `api.js` e modulos compartilhados. Nomes globais devem permanecer claros e consistentes.
- Nao adicione handlers `onclick` inline. Use listeners/delegacao de eventos e associe-os depois que os elementos existirem.
- Atualize o DOM com cuidado com HTML gerado dinamicamente: evite interpolar dados nao confiaveis em `innerHTML` sem escape/sanitizacao; prefira APIs DOM ou helpers existentes quando houver risco de XSS.
- Preserve o comportamento responsivo e acessibilidade existentes (labels, texto alternativo, estados de foco, botoes e mensagens de feedback).
- Mudancas pequenas em elementos podem afetar varias paginas; procure IDs/classes compartilhados e o CSS em `css/style.css` antes de duplicar estilos.
- Mantenha mensagens ao usuario coerentes com o idioma da interface (pt-BR) e trate estados de erro, vazio, carregamento e ausencia de sessao.

## Supabase, tenancy e seguranca

- Toda consulta/gravacao vinculada a uma barbearia deve manter o isolamento de tenant por `barbearia_id`, `loja_id` ou `barbearia_slug`, conforme o schema da operacao. Nao remova filtros para simplificar correcoes.
- Nao confie apenas no frontend para autorizacao. Respeite RLS/RPCs e nao use service-role keys, chaves privadas ou credenciais administrativas no codigo publicado.
- O script de configuracao usa credenciais publicaveis do cliente; nao adicione segredos de servidor ao repositorio nem registre tokens/senhas em logs ou mocks.
- Respeite sessoes Supabase Auth e autorizacoes de super-admin/dono onde aplicavel. Mudancas em guards ou permissoes devem ser validadas com os arquivos correspondentes (`master-guard.js`, `app.js`, `api.js` e paginas).
- Ao alterar schema, RLS, funcoes ou RPCs, revise os arquivos SQL relacionados e indique o arquivo SQL a executar. Nao afirme que migrations foram aplicadas apenas por editar arquivos.
- Para dados pessoais/LGPD, preserve fluxos de consentimento, anonimizacao/exclusao e os scripts SQL existentes. Nao preencha ou invente dados oficiais de DPO/contato; informe placeholders pendentes.
- Evite alterar nomes de RPC/tabela/coluna e payloads sem confirmar consumidores e scripts SQL. Se houver compatibilidade de schema, implemente fallback somente quando houver base no codigo existente e documente o motivo.

## Alteracoes e validacao

- Faca mudancas cirurgicas e completas no arquivo afetado. Nao deixe trechos omitidos como "// resto do codigo aqui".
- Siga padroes e helpers existentes; nao refatore paginas ou modulos inteiros apenas para ajustar um ponto sem necessidade.
- Quando uma correcao exigir alteracao de arquivo relacionado (por exemplo carga de script, CSS ou wrapper de API), trate o fluxo completo.
- Atualize README/documentacao diretamente relacionada quando arquitetura, comandos, configuracao ou requisitos operacionais mudarem.
- Antes de criar uma funcao nova, procure por equivalente em `js/` e reutilize ou estenda-o quando apropriado.
- Rode a auditoria existente com `python3 tests/security_audit.py` apos alteracoes relevantes.
- Nao considere o audit do repositorio limpo automaticamente: ele pode reportar falhas conhecidas de base, como chamadas diretas em modulos existentes ou placeholders oficiais de DPO. Nao corrija dados pessoais por suposicao e reporte claramente achados preexistentes versus introduzidos pela alteracao.
- Teste os fluxos afetados em navegador quando houver HTML/JS; nao use apenas inspecao estatica para confirmar sessao, tenant, modal, responsividade ou integracao Supabase.
- Para SQL, revise o diff e os scripts de teste/auditoria aplicaveis; nao execute migrations em producao automaticamente a menos que o usuario solicite e forneca o mecanismo seguro.

## Estrutura relevante

- Paginas: `index.html`, `cadastro.html`, `planos.html`, `admin.html`, `master.html`, `privacidade.html`, `definir-senha.html`.
- Estilos: `css/style.css`.
- JavaScript principal: `js/config.js`, `js/utils.js`, `js/api.js`, modulos de pagina e modulos compartilhados em `js/`.
- SQL: `sql/` e scripts na raiz (`supabase_rls_final_lockdown.sql`, `supabase_rpcs_publicas.sql`).
- Auditoria: `tests/security_audit.py`.

Ao concluir, resuma os arquivos alterados, validacoes executadas e eventuais verificacoes nao realizadas ou pendencias operacionais.
