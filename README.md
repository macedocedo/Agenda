# Agenda Skate

Primeira versão funcional de um painel administrativo para aulas de skate.

## Como executar
1. Extraia o arquivo ZIP.
2. Abra `index.html` no navegador (Chrome, Edge ou Firefox).
3. Cadastre os alunos e depois crie os agendamentos.

Não precisa instalar dependências nem configurar servidor.

## O que já funciona
- Dashboard com indicadores.
- Cadastro, edição e exclusão de alunos.
- Agenda mensal com aulas por dia.
- Cadastro e edição de agendamentos.
- Status: Agendada, Realizada, Não realizada e Reagendada.
- Contagem de aulas realizadas por aluno.
- Filtro por status.
- Atalho para abrir o WhatsApp com mensagem preenchida.

## Atenção sobre os dados
Esta versão salva os dados no `localStorage` do navegador. Isso significa que os registros ficam somente naquele navegador/dispositivo. Não é ainda uma aplicação multiusuário nem possui backup na nuvem. Para publicar e usar em mais de um dispositivo, a próxima etapa é integrar Supabase com autenticação e banco de dados.

## WhatsApp e calendário
O botão WhatsApp abre a conversa com a mensagem pronta; o envio precisa ser confirmado manualmente. A agenda atual é interna ao site; ainda não cria eventos no Google Calendar nem envia notificações automáticas.
