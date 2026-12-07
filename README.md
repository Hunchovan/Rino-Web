# Rino Web

O site usa Next.js com App Router. A app móvel continua em `../Rino`. O catálogo, as contas, os favoritos, as avaliações e as subscrições usam o projeto Firebase configurado em `firebase.web.json`.

## Desenvolvimento

Na pasta `rino-web`, execute:

```sh
npm ci
npm run dev
```

O site abre em http://localhost:8080. Para testar a versão de produção, execute `npm run build` seguido de `npm run start`.

Em localhost, `/demonstracao` abre um EPUB e uma narração de teste sem conta nem subscrição. Os resumos com texto público no catálogo permitem abrir esse texto, enquanto os ficheiros completos usam o serviço de acesso por conta. As páginas de livros oferecem amostras de teste e permitem abrir ficheiros do catálogo marcados explicitamente como gratuitos.

As páginas de livros e resumos ficam em `/livro/:id` e `/resumo/:id`. A informação técnica, as avaliações e a capa usam dados do catálogo. Os botões de leitura, áudio e pagamento dependem do conteúdo disponível e do acesso da conta.

O login Google requer que o domínio esteja autorizado no Firebase Authentication. Para leitura e áudio protegidos, o serviço de ficheiros assinados precisa permitir a origem do site. Os pagamentos continuam no serviço Rino de subscrição e checkout.
