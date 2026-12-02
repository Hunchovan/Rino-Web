# Rino Web

A versão web usa as telas, o tema e os serviços Flutter da pasta `../Rino`. A configuração pública do Firebase em `firebase.web.json` liga a web ao projeto existente `bookzone-544d0`.

## Desenvolvimento

Com Node.js, Flutter e Chrome instalados, executa estes comandos a partir de `rino-web`.

```sh
npm run dev
npm run build
```

O primeiro comando abre a aplicação no Chrome. O segundo gera os ficheiros estáticos em `dist/`. Para usar o login Google noutro domínio, adiciona esse domínio aos domínios autorizados do Firebase Authentication. Os serviços de ficheiros assinados precisam permitir pedidos a partir da origem web para leitura de EPUB e PDF e reprodução de áudio.

## Acesso ao site

O início, o catálogo e a pesquisa estão abertos a visitantes. Entra com a tua conta para aceder à biblioteca pessoal, ao perfil ou ao pagamento. O catálogo mostra os resumos publicados e os livros registados. A página de planos lê os preços, os descontos e o período experimental de subscription_config/settings no Firestore. Cada resumo mostra os planos que dão acesso e a opção avulsa quando tem um preço próprio.

## Administração

O botão **Administração** aparece para contas com a claim Firebase `admin`, um valor de acesso total reconhecido pelas regras, ou um dos seguintes papéis em `Usuarios/{uid}.role`.

- `admin` ou `administrador`
- `manager` ou `gestor`
- `super_admin`, `super administrador`, `super-administrador` ou `super admin`

As regras em `../Rino/firestore.rules` continuam a autorizar as consultas e alterações. O painel permite consultar contas, pedidos, pagamentos e cupões, criar livros, categorias e rascunhos e editar os metadados do catálogo.

A versão web usa reprodução e leitura online. As notificações locais, os downloads offline da aplicação e o acesso Apple do iOS ficam disponíveis na aplicação móvel.
