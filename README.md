# Rino Web

O site usa Next.js com App Router. A app móvel continua em `../Rino`. O catálogo, as contas, os favoritos, as avaliações e as subscrições usam o projeto Firebase configurado em `firebase.web.json`.

## Desenvolvimento

Na pasta `rino-web`, execute:

```sh
npm ci
npm run dev
```

O site abre em http://localhost:8080. Para testar a versão de produção, execute `npm run build` seguido de `npm run start`.

## Publicação na Vercel

Importe o repositório `Hunchovan/Rino-Web` com o preset **Next.js**. A raiz
do projeto é `.` nesse repositório. Use `npm ci` para instalar e
`npm run build` para compilar. Deixe o diretório de saída no valor padrão do
Next.js. O `package.json` seleciona Node.js 24.

Antes de promover o Preview:

- Adicione o domínio do Web aos domínios autorizados do Firebase Authentication
  para a entrada com Google.
- Publique no Firebase as Functions `prepareBookUpload`, `attachBookFiles`,
  `getBookMedia`, `catalogCover` e `mpesaSubscription`, além das regras do
  Firestore da app Rino. O procedimento de configuração está em
  `Rino/functions/README.md`, no repositório da app móvel.
- Configure os secrets comerciais do M-Pesa e as credenciais R2 no Firebase.
  Configure o CORS do bucket para os domínios usados no Web. A Vercel recebe
  apenas `SUMMARY_MEDIA_ENDPOINT` quando houver um endereço alternativo para
  os resumos antigos. Use `.env.example` como referência.
- Verifique no Preview o login, a leitura e o áudio, o envio de um rascunho
  e a abertura do formulário M-Pesa.

## Idiomas

O site suporta Português, Inglês, Francês, Italiano e Árabe, os mesmos idiomas disponíveis no app móvel. As traduções ficam em `site/translations/`; a preferência é guardada no navegador. O Árabe ativa a apresentação da direita para a esquerda.

Os leitores do site exigem sessão iniciada e uma subscrição ativa de resumos ou de acesso completo. Os resumos mantêm as condições de acesso do plano. Em localhost, a rota `/demonstracao` usa a mesma exigência de subscrição.

A leitura e o áudio dos resumos usam a rota local `/api/resumos/read-url`, que verifica a subscrição no Firebase antes de encaminhar o pedido autenticado ao serviço de ficheiros. Se o endereço do serviço mudar, configure `SUMMARY_MEDIA_ENDPOINT` no ambiente do servidor. O serviço atual pode responder temporariamente como indisponível se a implantação Vercel estiver pausada.

As páginas de livros e resumos ficam em `/livro/:id` e `/resumo/:id`. A informação técnica, as avaliações e a capa usam dados do catálogo. Os botões de leitura, áudio e pagamento dependem do conteúdo disponível e do acesso da conta.

Os pagamentos de subscrições no Web passam pela Function `mpesaSubscription`.
As compras avulsas continuam a abrir o checkout Rino.
