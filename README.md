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

### Pré-visualização sem pagamentos

A configuração padrão mantém os pagamentos desativados e pode ser usada para
avaliação não comercial na Vercel Hobby. O painel pode enviar capas, EPUBs e
audiolivros e publicar títulos depois de configurar o R2.

1. No Firebase Authentication, adicione o domínio do Web aos domínios
   autorizados para a entrada com Google.
2. Em **Settings → Environment Variables** na Vercel, adicione
   `FIREBASE_SERVICE_ACCOUNT_JSON` com o JSON de uma conta de serviço do mesmo
   projeto Firebase. A conta precisa de acesso ao Firestore. Defina as
   variáveis privadas nos ambientes onde vai utilizar o painel.
3. No Cloudflare R2, crie ou reutilize um bucket privado. Gere credenciais S3
   com leitura e escrita limitadas a esse bucket e configure `R2_ACCOUNT_ID`,
   `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` e `R2_BUCKET_NAME` na Vercel.
4. Configure o CORS do bucket. Substitua o domínio no exemplo pelo do Rino Web
   e inclua as origens adicionais que usar para testar.

   ```json
   [
     {
       "AllowedOrigins": ["https://rino-web.example.com", "http://localhost:8080"],
       "AllowedMethods": ["GET", "HEAD", "PUT"],
       "AllowedHeaders": ["Content-Type", "Range"],
       "ExposeHeaders": ["Accept-Ranges", "Content-Range", "ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

5. Defina `CATALOG_MEDIA_ORIGIN` com o domínio estável do site, incluindo
   `https://`, e faça um novo deploy. Crie um título de teste no painel,
   carregue a capa e o EPUB, adicione o áudio e confirme a publicação. Teste a
   leitura e o áudio com uma conta que tenha um plano ativo.

As rotas do Next.js verificam as permissões no Firebase e assinam os pedidos ao
R2. O navegador transfere os ficheiros diretamente para o bucket. Use o mesmo
projeto Firebase da app móvel e compile a app com
`--dart-define=BOOK_MEDIA_ENDPOINT=https://<dominio>/api/catalog-media/getBookMedia`
para abrir os EPUBs e audiolivros enviados pelo painel.

### Produção comercial

Num alojamento que permita uso comercial, defina `NEXT_PUBLIC_RINO_PREVIEW=0`
para ativar os fluxos de pagamento. O checkout M-Pesa requer a Function
`mpesaSubscription` e as respetivas credenciais comerciais. Consulte
`Rino/functions/README.md` no repositório da app móvel.

## Idiomas

O site suporta Português, Inglês, Francês, Italiano e Árabe, os mesmos idiomas disponíveis no app móvel. As traduções ficam em `site/translations/`; a preferência é guardada no navegador. O Árabe ativa a apresentação da direita para a esquerda.

Os leitores do site exigem sessão iniciada e uma subscrição ativa de resumos ou de acesso completo. Os resumos mantêm as condições de acesso do plano. Em localhost, a rota `/demonstracao` usa a mesma exigência de subscrição.

A leitura e o áudio dos resumos antigos usam a rota local `/api/resumos/read-url`, que verifica a subscrição antes de encaminhar o pedido autenticado ao serviço de ficheiros. Se o endereço desse serviço mudar, configure `SUMMARY_MEDIA_ENDPOINT` no servidor.

As páginas de livros e resumos ficam em `/livro/:id` e `/resumo/:id`. A informação técnica, as avaliações e a capa usam dados do catálogo. Os botões de leitura, áudio e pagamento dependem do conteúdo disponível e do acesso da conta.

Os pagamentos de subscrições no Web passam pela Function `mpesaSubscription`.
As compras avulsas continuam a abrir o checkout Rino.
