# Contas

Gerenciador financeiro pessoal. Ele responde, com os seus próprios lançamentos:

- quanto dinheiro você tem agora;
- quanto já entrou e saiu no mês;
- quanto ainda precisa pagar;
- quanto ainda vai receber;
- quanto deve sobrar em 30, 60 e 90 dias.

Os cálculos ficam no TypeScript, sem depender de inteligência artificial.

## O que você precisa

- Node.js 22.12 ou superior
- Uma conta gratuita no [Supabase](https://supabase.com)
- Uma conta gratuita na [Vercel](https://vercel.com) para publicar
- Opcional: uma chave gratuita do [Google AI Studio](https://aistudio.google.com/apikey). As telas atuais funcionam sem ela (veja a seção 6)

## 1. Instalar

```bash
npm install
copy .env.example .env
```

No Windows, o `copy` cria o `.env`. No Linux e no macOS, use `cp .env.example .env`. Preencha esse arquivo. Não commite o `.env`.

## 2. Criar o banco

1. Crie um projeto no Supabase.
2. Abra **SQL Editor**.
3. Cole todo o conteúdo de `supabase/migrations/001_initial.sql` e execute.
4. Abra outra consulta, cole todo o conteúdo de `supabase/migrations/002_households.sql` e execute.

Rode os dois arquivos, nesta ordem, antes de criar a primeira conta:

| Arquivo | O que faz |
| --- | --- |
| `001_initial.sql` | Cria as tabelas, impede que uma pessoa veja dados de outra (Row Level Security) e cadastra as categorias iniciais quando alguém cria conta. |
| `002_households.sql` | Cria os grupos e convites da aba **Juntos**. Sem ele, a aba mostra “Falta criar as tabelas do grupo no Supabase”. |

Se o seu banco já existe e só rodou o primeiro arquivo, rode apenas o `002_households.sql`. Ele não altera os lançamentos.

Nos endereços abaixo, troque `https://contas-ivory.vercel.app` pelo seu, se publicar em outro lugar. Se ainda não publicou, volte a este passo depois da seção 7.

Em **Authentication → URL Configuration**, o **Site URL** tem que ser o aplicativo publicado, `https://contas-ivory.vercel.app`. Se ficar `localhost`, o e-mail de confirmação manda a pessoa para o computador de quem desenvolveu.

Em **Redirect URLs**, libere:

- `https://contas-ivory.vercel.app/**`
- `https://contas-ivory.vercel.app/entrar`
- `https://contas-ivory.vercel.app/redefinir-senha`

Para uso pessoal, em **Authentication → Providers → Email**, você pode desligar “Confirm email”. Se deixar ligado, o cadastro só entra depois que você abrir o e-mail.

## 3. Variáveis

```env
VITE_APP_URL=https://SEU_APP.vercel.app
VITE_SUPABASE_URL=https://SEU_PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=sua_chave_anon
SUPABASE_URL=https://SEU_PROJETO.supabase.co
SUPABASE_ANON_KEY=sua_chave_anon
SUPABASE_SERVICE_ROLE_KEY=sua_chave_service_role
ADMIN_USER_ID=
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
```

| Variável | Precisa? | Para que serve |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Sim | Endereço do projeto, usado pelo navegador. |
| `VITE_SUPABASE_ANON_KEY` | Sim | Chave `anon`, usada pelo navegador. As políticas do banco protegem os dados. |
| `VITE_APP_URL` | Recomendada | Endereço para onde vão os links dos e-mails de confirmação e de nova senha quando você usa o app em `localhost`. Vazia, eles vão para `https://contas-ivory.vercel.app`. No app publicado, vale o próprio endereço dele. |
| `SUPABASE_URL` | Recomendada | Endereço do projeto, usado pelo servidor. Vazia, o servidor usa `VITE_SUPABASE_URL`. |
| `SUPABASE_ANON_KEY` | Recomendada | Chave `anon`, usada pelo servidor. Vazia, o servidor usa `VITE_SUPABASE_ANON_KEY`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim, para a aba **Juntos** e o painel **Cadastros** | Chave secreta, só do servidor. Ela ignora as políticas do banco. |
| `ADMIN_USER_ID` | Sim, para o painel **Cadastros** | ID (User UID) de quem pode abrir o painel. Separe vários com vírgula. |
| `GEMINI_API_KEY` | Não | Chave do Gemini, só do servidor (veja a seção 6). |
| `GEMINI_MODEL` | Não | Modelo tentado primeiro. |

No Supabase, as chaves `anon` e `service_role` ficam em **Settings → API Keys**.

Nunca coloque o prefixo `VITE_` em `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_USER_ID` ou `GEMINI_API_KEY`: tudo que começa com `VITE_` pode ir para o navegador.

### Painel de administração

O painel **Cadastros** mostra os dados financeiros de todas as pessoas cadastradas. Ele fica fechado para todos até você definir `ADMIN_USER_ID`:

1. Crie a sua conta no app.
2. No Supabase, abra **Authentication → Users**, encontre a sua conta e copie o **User UID**.
3. Cole esse valor em `ADMIN_USER_ID` e reinicie o servidor. Na Vercel, faça um novo deploy.

O item **Cadastros** aparece no menu só para esse usuário. Se você usava `ADMIN_EMAIL`, troque por `ADMIN_USER_ID`: o e-mail não libera mais o painel.

## 4. Rodar

```bash
npm run dev
```

Abra `http://localhost:5173`, crie sua conta e use **Gasto** ou **Recebido** para fazer o primeiro lançamento. O app cria sozinho uma conta chamada “Carteira” para guardar os lançamentos.

Reinicie o `npm run dev` sempre que mudar o `.env`.

## 5. Como o dinheiro é contado

- **Saldo disponível:** saldo inicial mais receitas recebidas, menos despesas pagas, transferências e pagamentos de fatura.
- **Lançamento com data futura:** fica previsto e entra no saldo sozinho quando a data chega, como pago ou recebido. Vale também para cada parcela. Se não aconteceu, mude a data ou apague.
- **Compra no cartão:** entra no gasto e na fatura, mas não sai da conta na hora.
- **Pagamento da fatura:** sai da conta e quita o cartão. Não é somado de novo como despesa.
- **Transferência:** muda o dinheiro de lugar. Não é receita nem despesa.
- **Previsão:** saldo de hoje, mais o que ainda vai entrar, menos contas e faturas até a data.
- Valores são guardados em centavos para não haver erro de arredondamento.
- Datas aparecem como dia/mês/ano e valores como R$.

## 6. Assistente

O botão flutuante abre o assistente. Ele entende frases como “ontem gastei R$ 85 no supermercado”. Se faltar o nome, o valor ou a data, ele pergunta. Com os três, ele mostra uma prévia, que você pode corrigir. O lançamento só é gravado quando você toca em **Salvar** ou responde “sim”.

Na aba **Juntos**, ele também responde o que o grupo lançou e quem gastou.

Essas respostas usam regras do próprio código e não precisam da `GEMINI_API_KEY`. Hoje o Gemini só é chamado por `/api/categorize`, que sugere categorias para lançamentos, e nenhuma tela do menu usa essa rota. Essa rota aceita 30 pedidos por hora por pessoa e precisa da `SUPABASE_SERVICE_ROLE_KEY`.

Se o modelo padrão não existir na sua chave, troque `GEMINI_MODEL`. O servidor também tenta `gemini-2.5-flash`, `gemini-2.0-flash` e `gemini-flash-latest`.

## 7. Publicar na Vercel

1. Envie o projeto para um repositório Git.
2. Importe o repositório na Vercel. O framework é Vite.
3. Cadastre as mesmas variáveis do `.env`, incluindo `ADMIN_USER_ID` e `SUPABASE_SERVICE_ROLE_KEY`. As que começam com `VITE_` precisam existir **antes** do build.
4. Faça o deploy.
5. No Supabase, ajuste o **Site URL** e as **Redirect URLs** para a URL publicada (seção 2).

Se mudar uma variável depois, faça um novo deploy para ela valer.

O arquivo `vercel.json` já entrega o aplicativo e preserva as rotas `/api/assistant`, `/api/categorize`, `/api/admin` e `/api/household`.

## 8. Comandos

```bash
npm run dev      # aplicativo local
npm test         # testes dos cálculos
npm run build    # empacota as rotas da API, verifica o TypeScript e gera o site
```

## 9. Se o build local for bloqueado

Alguns Windows impedem o arquivo nativo do Rollup. O `postinstall` detecta isso e passa a usar a versão WebAssembly, só nesta máquina. Na Vercel o build nativo continua normal.

## 10. Aba Ponto

Registra entrada, descanso, volta e saída do serviço, folgas e fotos do papel de ponto.

Antes de usar, abra o **SQL Editor** do Supabase, cole todo o conteúdo de `supabase/migrations/003_ponto.sql` e execute. Ele cria as tabelas e a pasta privada das fotos, e não altera os lançamentos.

- Os horários e as fotos são privados: cada pessoa só vê os próprios, mesmo quem participa da aba **Juntos**.
- As fotos são reduzidas no celular antes do envio e ficam no **Storage** do Supabase. O banco guarda a que dia cada uma pertence.
- Mudar a jornada não altera os dias antigos, a menos que você marque essa opção.
- O saldo é uma conta para conferência. Regras da sua convenção coletiva podem ser diferentes.
