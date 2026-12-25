# Sistema de Agendamento para Barbearias

Site estático (HTML + CSS + JS puro) com banco no Supabase. Basta publicar a pasta em qualquer hospedagem estática (Netlify, Vercel, GitHub Pages, Hostinger...).

## Estrutura

```
/
├─ index.html      Página pública de agendamento   (?loja=slug)
├─ cadastro.html   Filiação: cria uma barbearia nova
├─ admin.html      Painel do Barbeiro
├─ master.html     Painel Master (assinaturas e cobranças)
├─ css/
│   └─ style.css   Todo o visual (tokens, componentes, páginas públicas, painéis)
└─ js/
    ├─ config.js   Supabase, grade de horários, plano/PIX, estado inicial do cadastro
    ├─ utils.js    Funções puras: formatação, status, datas/Brasília, regra de assinatura
    ├─ api.js      TODAS as chamadas ao banco (as páginas não usam db.from direto)
    └─ index.js · cadastro.js · admin.js · master.js   (um por página)
```

Ordem de carregamento em cada HTML: Supabase (CDN) → config → utils → api → script da página.
O antigo `app.js` foi substituído por `config.js` + `utils.js` + `api.js`.

## O que mudou nesta versão
- **Bug corrigido:** `filtrHorariosDisponiveis` (typo) impedia a tabela de horários de aparecer.
- CSS e JS separados dos HTML; CSS único em vez de 4 cópias.
- Regra de "assinatura liberada" única (antes havia 2 regras diferentes no admin e no index).
- **Master:** ativar/suspender agora também liga/desliga `agendamento_ativo`, então a página pública bloqueia de verdade.
- A consulta de horários busca só o dia escolhido (antes baixava todos os agendamentos).
- Antes de gravar, o agendamento confere de novo se o horário ainda está livre.
- Sem `onclick` inline (delegação de eventos). `prompt()` de editar corte virou modal.
- Link "Painel Master" removido dos menus públicos (a página continua acessível pela URL).
- Dias de vencimento calculados pela data de Brasília.

## Troque quando quiser
- `CADASTRO_ESTADO_INICIAL` em `js/config.js`: hoje a barbearia nasce **ativa**. Para exigir o PIX antes de liberar, use o estado `pendente` indicado no comentário.
- `GRADE_HORARIOS`, `PLANO` (valor/PIX) e `SERVICOS_INICIAIS` também ficam em `js/config.js`.
- Nomes alternativos de colunas (`data`/`data_agendamento`, `hora`/`hora_inicio`...) ficam num único bloco em `js/utils.js` (`agData`, `agHora`...).

## Segurança concluída e pendência operacional
1. **Concluído:** `master.html` exige Supabase Auth e autorização de super-admin.
2. **Concluído:** `admin.html` exige sessão Supabase Auth; o acesso administrativo é vinculado ao dono (`owner_id = auth.uid()`) ou super-admin.
3. **Concluído:** RPCs públicas de leitura `horarios_ocupados` e `historico_cliente` estão disponíveis em `supabase_rpcs_publicas.sql`.
4. **Concluído no projeto:** script de fechamento RLS disponível em `supabase_rls_final_lockdown.sql`; revise e execute no staging/produção após conferir o schema.
5. **Pendente operacional:** evitar horário duplicado no banco (execute no SQL Editor após conferir duplicados):

```sql
create unique index if not exists agendamento_horario_unico
on agendamentos (loja_id, data, hora)
where lower(coalesce(status, 'pendente')) not in ('cancelado', 'cancelada', 'recusado', 'faltou');
```
