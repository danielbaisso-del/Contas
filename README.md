# Contas

Gerenciador financeiro pessoal. Ele responde, com os seus próprios lançamentos:

- quanto dinheiro você tem agora;
- quanto já entrou e saiu no mês;
- quanto ainda precisa pagar;
- quanto ainda vai receber;
- quanto deve sobrar em 30, 60 e 90 dias.

Os cálculos ficam no TypeScript. A inteligência artificial só interpreta o que você diz, e nada é gravado sem a sua confirmação.

## O que você precisa

- Node.js 22.12 ou superior
- Uma conta gratuita no [Supabase](https://supabase.com)
- Uma conta gratuita na [Vercel](https://vercel.com) para publicar
- Uma chave gratuita do [Google AI Studio](https://aistudio.google.com/apikey) para o assistente entender frases livres e áudio. O resto do sistema funciona sem ela (veja a seção 6)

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
5. Faça o mesmo com `supabase/migrations/003_ponto.sql`, depois com `supabase/migrations/004_ponto_5x2.sql` e depois com `supabase/migrations/005_ponto_receber_folga.sql`.

Rode os cinco arquivos, nesta ordem, antes de criar a primeira conta:

| Arquivo | O que faz |
| --- | --- |
| `001_initial.sql` | Cria as tabelas, impede que uma pessoa veja dados de outra (Row Level Security) e cadastra as categorias iniciais quando alguém cria conta. |
| `002_households.sql` | Cria os grupos e convites da aba **Juntos**. Sem ele, a aba mostra “Falta criar as tabelas do grupo no Supabase”. |
| `003_ponto.sql` | Cria as tabelas da aba **Ponto** e a pasta privada das fotos no Storage (veja a seção 10). |
| `004_ponto_5x2.sql` | Ajusta a aba **Ponto** para a escala 5x2: jornada de 8h24, marcação sem horários e correção do saldo. |
| `005_ponto_receber_folga.sql` | Guarda, em cada dia, se a pessoa vai receber a folga. Cada dia marcado soma R$ 120,00. |

Se o seu banco já existe, rode só os arquivos que faltam, na mesma ordem. O `002`, o `003`, o `004` e o `005` não alteram os lançamentos.

Nos endereços abaixo, troque `https://contas-ivory.vercel.app` pelo seu, se publicar em outro lugar. Se ainda não publicou, volte a este passo depois da seção 7.

Em **Authentication → URL Configuration**, o **Site URL** tem que ser o aplicativo publicado, `https://contas-ivory.vercel.app`. Se ficar `localhost`, o e-mail de confirmação manda a pessoa para o computador de quem desenvolveu.

Em **Redirect URLs**, libere:

- `https://contas-ivory.vercel.app/**`
- `https://contas-ivory.vercel.app/entrar`
- `https://contas-ivory.vercel.app/redefinir-senha`

Para uso pessoal, em **Authentication → Providers → Email**, você pode desligar “Confirm email”. Se deixar ligado, o cadastro só entra depois que você abrir o e-mail.

O envio de e-mail que já vem no Supabase é só para teste: entrega apenas a quem faz parte da equipe do projeto e no máximo 2 mensagens por hora. Para outras pessoas criarem conta, desligue “Confirm email” ou configure um servidor próprio em **Authentication → Emails → SMTP Settings**. O e-mail de “Esqueci a senha” depende desse servidor nos dois casos.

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
| `SUPABASE_SERVICE_ROLE_KEY` | Sim, para a aba **Juntos**, o painel **Cadastros** e a IA do assistente | Chave secreta, só do servidor. Ela ignora as políticas do banco. |
| `ADMIN_USER_ID` | Sim, para o painel **Cadastros** | ID (User UID) de quem pode abrir o painel. Separe vários com vírgula. |
| `GEMINI_API_KEY` | Sim, para a IA do assistente | Chave do Gemini, só do servidor (veja a seção 6). Se não tiver, deixe vazia. |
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

O botão flutuante abre o assistente. Escreva ou fale do seu jeito, por exemplo: “gastei 80 no mercado e 30 de Uber ontem”. Ele mostra uma prévia, que você pode corrigir. Nada é gravado até você tocar em **Salvar** ou responder “sim”.

Na aba **Juntos**, ele também responde o que o grupo lançou e quem gastou.

A IA precisa da `GEMINI_API_KEY` e da `SUPABASE_SERVICE_ROLE_KEY`, que controla o limite de 30 pedidos por hora por pessoa. Sem elas, ou quando a IA não responde, o assistente usa um modo simples por texto: um lançamento por vez, com nome, valor e data.

Se o modelo padrão não existir na sua chave, troque `GEMINI_MODEL`. O servidor também tenta `gemini-3.8-flash`, `gemini-2.5-flash` e `gemini-3.5-flash-lite`.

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

Ela precisa do `003_ponto.sql`, do `004_ponto_5x2.sql` e do `005_ponto_receber_folga.sql`, nesta ordem (seção 2). Eles não alteram os lançamentos.

- **Escala 5x2:** cada semana tem 2 folgas, nos dias que a pessoa escolher.
- **Receber folga:** se a pessoa trabalhou e vai receber o dia, ela abre o dia e marca essa opção. Cada dia marcado soma R$ 120,00 no mês. A semana com uma folga só não soma mais sozinha.
- **Feriado, férias e atestado** não são dias trabalhados, então não somam.
- **Hora extra:** o que passar de 8h24 por dia, fora 1 hora de descanso, para quem marca os horários.
- **Saldo alterado à mão:** o app guarda a diferença, e os próximos dias marcados continuam somando.
- Os horários e as fotos são privados: cada pessoa só vê os próprios, mesmo quem participa da aba **Juntos**.
- As fotos são reduzidas no celular antes do envio e ficam no **Storage** do Supabase. O banco guarda a que dia cada uma pertence.
- Mudar a jornada não altera os dias antigos, a menos que você marque essa opção.
- O saldo é uma conta para conferência. Regras da sua convenção coletiva podem ser diferentes.
