-- =====================================================================
-- Craque da Rodada · banco de dados (Supabase / Postgres)
-- Rode este arquivo inteiro UMA vez no SQL Editor do Supabase.
-- Depois rode o seed.sql (clubes, atletas e regras de pontuação).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Dados do jogo (só o robô escreve) ----------
create table if not exists public.clubes(
  id text primary key,
  nome text not null,
  sigla text not null,
  cor1 text not null default '#333333',
  cor2 text not null default '#ffffff',
  cor3 text not null default '#ffffff',
  forca numeric(6,2) not null default 74,
  tecnico text,
  espn_id text unique,
  ativo boolean not null default true
);

create table if not exists public.atletas(
  id text primary key,
  espn_id text unique,
  nome text not null,
  clube_id text not null references public.clubes(id),
  pos text not null check (pos in ('GOL','LAT','ZAG','MEI','ATA','TEC')),
  nota int not null default 72,
  preco numeric(8,2) not null default 5,
  media numeric(8,2) not null default 0,
  jogos int not null default 0,
  ultima numeric(8,2),
  variacao numeric(8,2) not null default 0,
  status text not null default 'ok' check (status in ('ok','duvida','lesionado','suspenso')),
  fora int not null default 0,
  amarelos int not null default 0,
  scouts_total jsonb not null default '{}',
  ativo boolean not null default true
);
create index if not exists atletas_clube on public.atletas(clube_id);

create table if not exists public.regras(
  chave text primary key,
  nome text not null,
  grupo text not null check (grupo in ('atk','def','tec')),
  pontos numeric(6,2) not null
);

create table if not exists public.estado(
  id int primary key default 1 check (id = 1),
  temporada int not null,
  rodada int not null default 1,
  status text not null default 'aberto' check (status in ('aberto','fechado','fim')),
  fechamento timestamptz,
  modo text not null default 'simulado' check (modo in ('simulado','real')),
  atualizado timestamptz not null default now()
);

create table if not exists public.partidas(
  id bigserial primary key,
  temporada int not null,
  rodada int not null,
  casa text not null references public.clubes(id),
  fora text not null references public.clubes(id),
  inicio timestamptz,
  gols_casa int,
  gols_fora int,
  status text not null default 'agendada' check (status in ('agendada','andamento','encerrada','adiada')),
  espn_id text unique
);
create index if not exists partidas_rodada on public.partidas(temporada, rodada);

create table if not exists public.scouts(
  temporada int not null,
  rodada int not null,
  atleta_id text not null references public.atletas(id),
  scouts jsonb not null default '{}',
  pontos numeric(8,2),
  primary key (temporada, rodada, atleta_id)
);

-- ---------- Pessoas, times e ligas ----------
create table if not exists public.profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  is_admin boolean not null default false,
  criado timestamptz not null default now()
);

create table if not exists public.times(
  user_id uuid primary key references public.profiles(id) on delete cascade,
  nome text not null check (char_length(trim(nome)) between 2 and 30),
  esquema text not null default '4-3-3',
  titulares jsonb not null default '{}',
  reservas jsonb not null default '{}',
  capitao text,
  patrimonio numeric(10,2) not null default 100,
  pontos_total numeric(10,2) not null default 0,
  atualizado timestamptz not null default now()
);

create unique index if not exists times_nome_unico on public.times (lower(trim(nome)));

create table if not exists public.escalacoes(
  temporada int not null,
  rodada int not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  escalacao jsonb not null,
  pontos numeric(8,2),
  variacao numeric(8,2),
  detalhe jsonb,
  invalida text,
  primary key (temporada, rodada, user_id)
);

create table if not exists public.ligas(
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(trim(nome)) between 2 and 40),
  codigo text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)),
  dono uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  criada timestamptz not null default now()
);

create table if not exists public.liga_membros(
  liga_id uuid not null references public.ligas(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  entrou timestamptz not null default now(),
  primary key (liga_id, user_id)
);

-- ---------- Funções auxiliares ----------
create or replace function public.eh_servico() returns boolean
language sql stable as $$
  -- robô (chave service_role) ou alguém rodando SQL direto no painel do Supabase
  select coalesce(auth.role(), '') = 'service_role'
      or (auth.uid() is null and session_user in ('postgres', 'supabase_admin'))
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.mercado_aberto() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.estado where status = 'aberto' and (fechamento is null or now() < fechamento))
$$;

create or replace function public.minhas_ligas() returns setof uuid
language sql stable security definer set search_path = public as $$
  select liga_id from public.liga_membros where user_id = auth.uid()
$$;

-- Cria o profile quando alguém se cadastra
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, nome)
  values (new.id, left(coalesce(new.raw_user_meta_data->>'nome', ''), 40))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.novo_usuario();

-- Valida a escalação no servidor: posições, esquema, orçamento, banco e mercado aberto
create or replace function public.validar_time() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  esq jsonb := '{"3-4-3":{"LAT":0,"ZAG":3,"MEI":4,"ATA":3},"3-5-2":{"LAT":0,"ZAG":3,"MEI":5,"ATA":2},"4-3-3":{"LAT":2,"ZAG":2,"MEI":3,"ATA":3},"4-4-2":{"LAT":2,"ZAG":2,"MEI":4,"ATA":2},"4-5-1":{"LAT":2,"ZAG":2,"MEI":5,"ATA":1},"5-3-2":{"LAT":2,"ZAG":3,"MEI":3,"ATA":2},"5-4-1":{"LAT":2,"ZAG":3,"MEI":4,"ATA":1}}';
  p text; n int; ids text[] := '{}'; v text; custo numeric := 0; minp numeric; pr numeric; apos text;
begin
  if public.eh_servico() then
    new.atualizado := now();
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.patrimonio := 100; new.pontos_total := 0;
    if new.user_id is distinct from auth.uid() then raise exception 'Só é possível criar o próprio time'; end if;
  else
    new.patrimonio := old.patrimonio; new.pontos_total := old.pontos_total; new.user_id := old.user_id;
    if (new.titulares, new.reservas, new.capitao, new.esquema) is distinct from (old.titulares, old.reservas, old.capitao, old.esquema)
       and not public.mercado_aberto() then
      raise exception 'Mercado fechado: aguarde a próxima rodada para mudar a escalação';
    end if;
  end if;

  new.nome := trim(new.nome);
  if not (esq ? new.esquema) then raise exception 'Esquema inválido: %', new.esquema; end if;
  if jsonb_typeof(new.titulares) <> 'object' then new.titulares := '{}'; end if;
  if jsonb_typeof(new.reservas) <> 'object' then new.reservas := '{}'; end if;

  foreach p in array array['GOL','LAT','ZAG','MEI','ATA','TEC'] loop
    n := case when p in ('GOL','TEC') then 1 else (esq->new.esquema->>p)::int end;
    if new.titulares ? p then
      if jsonb_typeof(new.titulares->p) <> 'array' or jsonb_array_length(new.titulares->p) > n then
        raise exception 'Número de jogadores inválido em %', p;
      end if;
      for v in select x from jsonb_array_elements_text(new.titulares->p) x loop
        if v is null or v = '' then continue; end if;
        select preco, pos into pr, apos from public.atletas where id = v and ativo;
        if apos is null then raise exception 'Atleta inexistente: %', v; end if;
        if apos <> p then raise exception 'O atleta % não joga de %', v, p; end if;
        if v = any(ids) then raise exception 'Atleta repetido: %', v; end if;
        ids := ids || v; custo := custo + pr;
      end loop;
    end if;
  end loop;

  if custo > new.patrimonio + 0.001 then
    raise exception 'Time custa C$ % e o patrimônio é C$ %', round(custo, 2), new.patrimonio;
  end if;

  foreach p in array array['GOL','LAT','ZAG','MEI','ATA'] loop
    v := new.reservas->>p;
    if v is null or v = '' then continue; end if;
    select preco, pos into pr, apos from public.atletas where id = v and ativo;
    if apos is distinct from p then raise exception 'Reserva inválido em %', p; end if;
    if v = any(ids) then raise exception 'O reserva % já é titular', v; end if;
    select min(a.preco) into minp from public.atletas a
      where a.id in (select x from jsonb_array_elements_text(coalesce(new.titulares->p, '[]')) x);
    if minp is not null and pr > minp + 0.001 then
      raise exception 'Reserva de % precisa custar no máximo C$ %', p, minp;
    end if;
    ids := ids || v;
  end loop;

  if new.capitao is not null and new.capitao <> '' then
    if not exists(select 1 from public.atletas where id = new.capitao and pos <> 'TEC')
       or not (new.capitao = any(ids)) or exists(select 1 from jsonb_each_text(new.reservas) r where r.value = new.capitao) then
      raise exception 'Capitão precisa ser um titular de linha';
    end if;
  else
    new.capitao := null;
  end if;

  new.atualizado := now();
  return new;
end $$;
drop trigger if exists times_validar on public.times;
create trigger times_validar before insert or update on public.times
  for each row execute function public.validar_time();

-- Quem cria a liga entra nela automaticamente
create or replace function public.liga_criada() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.liga_membros(liga_id, user_id) values (new.id, new.dono) on conflict do nothing;
  return new;
end $$;
drop trigger if exists ligas_dono on public.ligas;
create trigger ligas_dono after insert on public.ligas
  for each row execute function public.liga_criada();

-- Entrar numa liga pelo código de convite
create or replace function public.entrar_liga(p_codigo text) returns json
language plpgsql security definer set search_path = public as $$
declare l public.ligas;
begin
  if auth.uid() is null then raise exception 'Faça login primeiro'; end if;
  select * into l from public.ligas where codigo = upper(trim(p_codigo));
  if l.id is null then raise exception 'Código de liga não encontrado'; end if;
  insert into public.liga_membros(liga_id, user_id) values (l.id, auth.uid()) on conflict do nothing;
  return json_build_object('id', l.id, 'nome', l.nome);
end $$;

-- Ranking de uma liga (ou geral, com p_liga nulo)
create or replace function public.ranking(p_liga uuid default null)
returns table(user_id uuid, time_nome text, cartoleiro text, pontos_total numeric, patrimonio numeric, ultima numeric)
language plpgsql stable security definer set search_path = public as $$
declare e public.estado;
begin
  if auth.uid() is null then raise exception 'Faça login primeiro'; end if;
  if p_liga is not null and not exists(select 1 from public.liga_membros where liga_id = p_liga and liga_membros.user_id = auth.uid()) then
    raise exception 'Você não participa desta liga';
  end if;
  select * into e from public.estado where id = 1;
  return query
    select t.user_id, t.nome, pr.nome, t.pontos_total, t.patrimonio,
           (select x.pontos from public.escalacoes x where x.user_id = t.user_id and x.temporada = e.temporada and x.pontos is not null order by x.rodada desc limit 1)
    from public.times t join public.profiles pr on pr.id = t.user_id
    where p_liga is null or t.user_id in (select m.user_id from public.liga_membros m where m.liga_id = p_liga)
    order by t.pontos_total desc, t.nome;
end $$;

-- Membros de uma liga (para o dono ver quem entrou)
create or replace function public.membros_liga(p_liga uuid)
returns table(user_id uuid, nome text, time_nome text)
language sql stable security definer set search_path = public as $$
  select m.user_id, p.nome, t.nome from public.liga_membros m
  join public.profiles p on p.id = m.user_id left join public.times t on t.user_id = m.user_id
  where m.liga_id = p_liga and p_liga in (select public.minhas_ligas())
$$;

-- ---------- Segurança (RLS) ----------
alter table public.clubes enable row level security;
alter table public.atletas enable row level security;
alter table public.regras enable row level security;
alter table public.estado enable row level security;
alter table public.partidas enable row level security;
alter table public.scouts enable row level security;
alter table public.profiles enable row level security;
alter table public.times enable row level security;
alter table public.escalacoes enable row level security;
alter table public.ligas enable row level security;
alter table public.liga_membros enable row level security;

drop policy if exists leitura on public.clubes;     create policy leitura on public.clubes     for select using (true);
drop policy if exists leitura on public.atletas;    create policy leitura on public.atletas    for select using (true);
drop policy if exists leitura on public.regras;     create policy leitura on public.regras     for select using (true);
drop policy if exists leitura on public.estado;     create policy leitura on public.estado     for select using (true);
drop policy if exists leitura on public.partidas;   create policy leitura on public.partidas   for select using (true);
drop policy if exists leitura on public.scouts;     create policy leitura on public.scouts     for select using (true);

drop policy if exists admin_edita on public.regras; create policy admin_edita on public.regras for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
drop policy if exists admin_edita on public.estado; create policy admin_edita on public.estado for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists ver_perfis on public.profiles;   create policy ver_perfis on public.profiles for select to authenticated using (true);
drop policy if exists editar_perfil on public.profiles; create policy editar_perfil on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists meu_time_ver on public.times;    create policy meu_time_ver on public.times for select to authenticated using (user_id = auth.uid());
drop policy if exists meu_time_criar on public.times;  create policy meu_time_criar on public.times for insert to authenticated with check (user_id = auth.uid());
drop policy if exists meu_time_editar on public.times; create policy meu_time_editar on public.times for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Escalações: a sua sempre; as dos outros só depois que a rodada foi pontuada
drop policy if exists ver_escalacoes on public.escalacoes;
create policy ver_escalacoes on public.escalacoes for select to authenticated using (user_id = auth.uid() or pontos is not null);

drop policy if exists ver_ligas on public.ligas;     create policy ver_ligas on public.ligas for select to authenticated using (id in (select public.minhas_ligas()) or dono = auth.uid());
drop policy if exists criar_liga on public.ligas;    create policy criar_liga on public.ligas for insert to authenticated with check (dono = auth.uid());
drop policy if exists editar_liga on public.ligas;   create policy editar_liga on public.ligas for update to authenticated using (dono = auth.uid()) with check (dono = auth.uid());
drop policy if exists apagar_liga on public.ligas;   create policy apagar_liga on public.ligas for delete to authenticated using (dono = auth.uid());

drop policy if exists ver_membros on public.liga_membros;  create policy ver_membros on public.liga_membros for select to authenticated using (liga_id in (select public.minhas_ligas()));
drop policy if exists sair_liga on public.liga_membros;    create policy sair_liga on public.liga_membros for delete to authenticated using (user_id = auth.uid() or liga_id in (select id from public.ligas where dono = auth.uid()));

-- Permissões por coluna: ninguém altera patrimônio, pontos ou o próprio is_admin pelo site
revoke insert, update on public.times from anon, authenticated;
grant select on public.times to authenticated;
grant insert (user_id, nome, esquema, titulares, reservas, capitao) on public.times to authenticated;
grant update (nome, esquema, titulares, reservas, capitao) on public.times to authenticated;
revoke update on public.profiles from anon, authenticated;
grant update (nome) on public.profiles to authenticated;
revoke insert, update, delete on public.clubes, public.atletas, public.partidas, public.scouts, public.escalacoes from anon, authenticated;
revoke insert, delete on public.regras, public.estado from anon, authenticated;
grant update (pontos) on public.regras to authenticated;
grant update (status, fechamento) on public.estado to authenticated;
grant execute on function public.entrar_liga(text), public.ranking(uuid), public.membros_liga(uuid), public.mercado_aberto() to authenticated;
