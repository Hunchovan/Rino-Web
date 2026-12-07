# Rino Web

O site usa Next.js com App Router. A app móvel continua em `../Rino`. O catálogo, as contas, os favoritos, as avaliações e as subscrições usam o projeto Firebase configurado em `firebase.web.json`.

## Desenvolvimento

Na pasta `rino-web`, execute:

```sh
npm ci
npm run dev
```

O site abre em http://localhost:8080. Para testar a versão de produção, execute `npm run build` seguido de `npm run start`.

## Idiomas

O site suporta Português, Inglês, Francês, Italiano e Árabe, os mesmos idiomas disponíveis no app móvel. As traduções ficam em `site/translations/`; a preferência é guardada no navegador. O Árabe ativa a apresentação da direita para a esquerda.

Em localhost, `/demonstracao` abre um EPUB e uma narração de teste sem conta nem subscrição. Os resumos com texto público podem ser lidos a partir do catálogo, mas os ficheiros completos dos resumos mantêm as regras de acesso existentes. Por enquanto, qualquer livro completo do catálogo pode ser aberto sem iniciar sessão; as páginas também disponibilizam amostras locais.

A leitura e o áudio dos resumos usam a rota local `/api/resumos/read-url`, que encaminha o pedido autenticado ao serviço de ficheiros. Se o endereço do serviço mudar, configure `SUMMARY_MEDIA_ENDPOINT` no ambiente do servidor. O serviço atual pode responder temporariamente como indisponível se a implantação Vercel estiver pausada.

As páginas de livros e resumos ficam em `/livro/:id` e `/resumo/:id`. A informação técnica, as avaliações e a capa usam dados do catálogo. Os botões de leitura, áudio e pagamento dependem do conteúdo disponível e do acesso da conta.

O login Google requer que o domínio esteja autorizado no Firebase Authentication. Para leitura e áudio protegidos, o serviço de ficheiros assinados precisa permitir a origem do site. Os pagamentos continuam no serviço Rino de subscrição e checkout.
