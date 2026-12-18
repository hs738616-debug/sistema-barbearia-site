# Regras do Projeto (sistema-barbearia-site)
- Este projeto usa HTML5, CSS3 e Vanilla JavaScript puro (sem React).
- Mantenha os arquivos HTML (`index.html`, `cadastro.html`, `planos.html`, `admin.html`, `master.html`, `privacidade.html`) enxutos, sem lógica de banco de dados embutida no HTML.
- Centralize todas as chamadas ao Supabase em módulos dentro de `js/` (mantendo `config.js` focado na criação do cliente e isolando operações por domínio/serviço).
- Sempre que corrigir ou editar um arquivo, entregue ou aplique o código completo, sem omitir trechos com "// resto do código aqui".
- Respeite o isolamento por barbearia (`barbearia_id` / `loja_id`) em todas as consultas e gravações no Supabase.
- Antes de criar uma função nova, verifique se ela já existe nos arquivos de `js/` para não duplicar código.
