# Mapa Seguro

App web com OpenStreetMap para:

- desenhar manchas de inundacao no modo administrador
- publicar alertas no mapa
- mostrar o mesmo mapa para todos os usuarios
- sincronizar alteracoes entre todos os dispositivos conectados
- calcular uma rota mais segura fora das areas desenhadas

## Rodando localmente

1. Abra um terminal na pasta do projeto.
2. Rode `node server.js`.
3. Abra `http://localhost:3000`.

## Senha do administrador

- Senha padrao: `20262026`
- Depois de entrar no modo administrador, voce pode trocar a senha no proprio painel.

## Deploy no Railway

### 1. Enviar o projeto para o GitHub

1. Crie um repositorio no GitHub.
2. Envie estes arquivos para o repositorio.

Arquivos importantes:

- [index.html](C:\Users\agric\OneDrive\Documentos\New project 5\index.html)
- [server.js](C:\Users\agric\OneDrive\Documentos\New project 5\server.js)
- [package.json](C:\Users\agric\OneDrive\Documentos\New project 5\package.json)

### 2. Criar o projeto no Railway

1. Entre no Railway.
2. Clique em `New Project`.
3. Escolha `Deploy from GitHub repo`.
4. Selecione o repositorio deste projeto.

O Railway deve detectar automaticamente o app Node e usar:

- Start command: `npm start`

### 3. Criar o dominio publico

1. No servico, abra `Settings`.
2. Va em `Networking`.
3. Em `Public Networking`, clique em `Generate Domain`.

Isso cria uma URL publica parecida com:

- `https://seu-app.up.railway.app`

### 4. Ativar persistencia dos dados

O mapa compartilhado fica salvo em `data/state.json`. Para os dados nao sumirem em restart ou novo deploy, adicione um volume:

1. No projeto do Railway, crie um `Volume`.
2. Anexe o volume ao servico deste app.
3. Use o mount path:

`/app/data`

O servidor ja esta preparado para usar automaticamente esse caminho quando o volume estiver conectado.

### 5. Testar

1. Abra a URL publica do Railway.
2. Entre como administrador com a senha `20262026`.
3. Desenhe uma area ou crie um alerta.
4. Abra a mesma URL em outro navegador ou celular.
5. Confirme se a alteracao aparece para todos.

## Estrutura

- [index.html](C:\Users\agric\OneDrive\Documentos\New project 5\index.html): frontend do mapa
- [server.js](C:\Users\agric\OneDrive\Documentos\New project 5\server.js): servidor HTTP e API compartilhada
- [data/state.json](C:\Users\agric\OneDrive\Documentos\New project 5\data\state.json): estado compartilhado inicial

## Observacoes

- O servidor usa `process.env.PORT`, entao funciona em hospedagens como Railway.
- O endpoint `/health` foi incluido para verificacao simples da aplicacao.
- As sessoes do administrador ficam em memoria do servidor e expiram com o tempo.
- Em producao, o ideal seria migrar de `state.json` para banco de dados quando o uso crescer.
