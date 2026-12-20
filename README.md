# Craque da Rodada

Fantasy game do Brasileirão no estilo Cartola, para jogar com os amigos. Cada um cria a própria conta, monta o time com os elencos reais, entra nas ligas por código de convite e pontua a cada rodada pelos scouts (gols, assistências, finalizações, desarmes, defesas, cartões…).

Tudo roda em serviços gratuitos:

| Peça | Função |
|---|---|
| **GitHub Pages** | hospeda o site (`index.html`, `css/`, `js/`) |
| **Supabase (plano Free)** | cadastro/login por e-mail e senha, banco de dados e segurança (RLS) |
| **ESPN (dados públicos, sem chave)** | calendário, placares e estatísticas por jogador do Brasileirão |
| **GitHub Actions** | o "robô" (`scripts/robo.mjs`) que fecha o mercado, pontua a rodada, atualiza os preços e abre a próxima |

## Como funciona

- **Um time por pessoa**, que pontua em todas as ligas em que ela estiver. Ligas são criadas no site e geram um código de 6 letras.
- **Escalação**: 11 jogadores em um dos 7 esquemas + técnico, dentro do patrimônio (começa em C$ 100). Capitão vale 1,5×. Banco com um reserva por posição, que entra se o titular não jogar.
- **Segurança no banco**: o próprio Postgres valida posições, orçamento, banco e capitão, e bloqueia qualquer mudança com o mercado fechado. Ninguém consegue alterar patrimônio, pontos ou o time de outra pessoa, nem chamando a API direto.
- **Modo simulado** (pré-temporada): o admin dispara o robô com `simular` e a rodada é simulada a partir da força real dos elencos. Serve para a turma testar antes do campeonato.
- **Modo real**: o robô roda de hora em hora, fecha o mercado no horário do primeiro jogo e pontua quando todos os jogos da rodada terminam, usando as estatísticas da ESPN.

## Passo a passo da instalação

### 1. Supabase
1. Crie uma conta em [supabase.com](https://supabase.com) e um projeto (região *South America (São Paulo)*).
2. No projeto, abra **SQL Editor**, cole o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**.
3. Depois cole [`supabase/seed.sql`](supabase/seed.sql) e clique em **Run** (clubes, ~460 atletas e a tabela de pontuação).
4. Em **Authentication → URL Configuration**, coloque em *Site URL* o endereço do site: `https://phneom.github.io/craque-da-rodada/` (e o mesmo em *Redirect URLs*).
5. Opcional: em **Authentication → Sign In / Providers → Email**, desligue *Confirm email* se não quiser que os amigos precisem confirmar o e-mail.

### 2. GitHub
Em **Settings → Secrets and variables → Actions**:

- Aba **Variables** (valores públicos):
  - `SUPABASE_URL` → a *Project URL* (Supabase: **Project Settings → API**), ex.: `https://abcd1234.supabase.co`
  - `SUPABASE_ANON_KEY` → a chave **anon / publishable** (é pública por natureza; quem protege os dados são as regras do banco)
- Aba **Secrets** (valor secreto):
  - `SUPABASE_SERVICE_KEY` → a chave **service_role / secret**. **Nunca** coloque essa chave no código, no site ou em chat.

Em **Settings → Pages**, em *Source*, escolha **GitHub Actions**. Depois abra **Actions → Publicar site → Run workflow**. O site fica em `https://phneom.github.io/craque-da-rodada/`.

### 3. Primeiro acesso
1. Entre no site, crie sua conta e o seu time.
2. Para virar administrador, rode no SQL Editor do Supabase:
   ```sql
   update public.profiles set is_admin = true
   where id = (select id from auth.users where email = 'SEU_EMAIL_AQUI');
   ```
   A aba **Admin** aparece no site (abrir/fechar mercado, horário de fechamento, valores da pontuação).
3. Em **Ligas**, crie a liga e mande o código para os amigos.

## O robô (GitHub Actions → *Robô da rodada* → Run workflow)

| Comando | O que faz |
|---|---|
| `simular` | fecha o mercado, guarda as escalações, simula os 10 jogos, pontua, atualiza preços e abre a próxima rodada (modo simulado) |
| `rodada` | modo real: atualiza placares, fecha o mercado no horário e pontua quando a rodada termina (roda sozinho de hora em hora) |
| `elencos` | atualiza clubes e elencos pela ESPN (liga cada atleta ao id da ESPN; cria quem chegou e desativa quem saiu) |
| `calendario` | busca a tabela da temporada na ESPN (use a variável `TEMPORADA`, ex.: `2027`) |
| `reiniciar-simulado` | zera pontos, preços e rodadas para testar de novo (mantém contas, times e ligas) |
| `reiniciar-real` | zera os testes e passa para os jogos reais da temporada |
| `diagnostico` | mostra o que a ESPN está devolvendo, para conferir os nomes das estatísticas |

**Quando o Brasileirão começar:** rode `elencos`, depois `reiniciar-real`. A partir daí o agendamento horário cuida de tudo.

## Bom saber
- **Dados da ESPN**: a API é pública e não pede chave, mas não é oficial e pode mudar sem aviso. Se uma rodada não pontuar, rode `diagnostico` e confira os nomes das estatísticas em `scoutsDaEspn` (`scripts/robo.mjs`).
- **Supabase Free** pausa projetos sem atividade por 7 dias. O robô horário consulta o banco e ajuda a manter o projeto ativo durante a temporada; fora dela, entre no painel do Supabase de vez em quando.
- **GitHub**: em repositório público, agendamentos ficam desligados após 60 dias sem atividade no repositório. Basta reativar em *Actions*.
- A API-Football foi descartada porque o plano grátis dela não libera a temporada atual.

## Desenvolvimento
- `scripts/motor.mjs`: preços, pontuação, simulação de partidas e tabela de jogos.
- `scripts/gerar-seed.mjs`: gera `supabase/seed.sql` a partir de `scripts/elencos.mjs`.
- `test/`: testes locais com Postgres + PostgREST (`stub-supabase.sql` imita o ambiente do Supabase; `seguranca.sql` testa as regras do banco; `servidor.mjs` serve o site com um login falso).
