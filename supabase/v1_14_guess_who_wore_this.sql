-- ============================================================
-- ModTok: Mystery Mod, "Guess who wore this?" (daily game in the Feed)
-- Every day one outfit, shown as separate pieces, with 4 names to choose from.
-- Everyone gets one guess. The next day the Feed shows who wore it.
-- Everyone can rate the outfit from 1 to 5 stars.
--
-- Run this whole file once in Supabase > SQL Editor. Safe to run again.
-- The last line shows who can add outfits to the game.
-- ============================================================

-- 1. Who can add outfits: the ModTok team account (info@modtokapp.com) to start with.
create table if not exists public.daily_look_editors (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.daily_look_editors enable row level security;
revoke all on public.daily_look_editors from anon, authenticated;
grant all on public.daily_look_editors to service_role;

insert into public.daily_look_editors (user_id)
select id from auth.users where lower(email) = 'info@modtokapp.com'
on conflict do nothing;

create or replace function public.is_daily_look_editor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.daily_look_editors where user_id = auth.uid());
$$;
revoke all on function public.is_daily_look_editor() from public, anon;
grant execute on function public.is_daily_look_editor() to authenticated;

-- The game's day changes at midnight in Toronto and Montreal, for everyone.
create or replace function public.daily_look_today()
returns date
language sql
stable
set search_path = public
as $$
  select (now() at time zone 'America/Toronto')::date;
$$;
revoke all on function public.daily_look_today() from public, anon;
grant execute on function public.daily_look_today() to authenticated;

-- 2. The outfits. Only editors can read this table, because it holds the answers.
--    Players get theirs from get_daily_looks() below, without the answer until the next day.
create table if not exists public.daily_looks (
  id uuid primary key default gen_random_uuid(),
  play_date date not null unique,
  image_urls text[] not null check (cardinality(image_urls) between 1 and 10),
  clue text check (clue is null or char_length(clue) <= 200),
  choices text[] not null check (cardinality(choices) = 4),
  answer_index smallint not null check (answer_index between 0 and 3),
  reveal_text text check (reveal_text is null or char_length(reveal_text) <= 500),
  reveal_link text check (reveal_link is null or (reveal_link ~* '^https://' and char_length(reveal_link) <= 500)),
  reveal_image_url text,
  -- The editor ticked "these photos are mine, or I have permission to use them".
  photo_rights_confirmed boolean not null check (photo_rights_confirmed),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.daily_looks enable row level security;
revoke all on public.daily_looks from anon, authenticated;
grant select, insert, update, delete on public.daily_looks to authenticated;
grant all on public.daily_looks to service_role;

drop policy if exists "Editors manage daily looks" on public.daily_looks;
create policy "Editors manage daily looks"
  on public.daily_looks for all to authenticated
  using (public.is_daily_look_editor())
  with check (public.is_daily_look_editor());

-- 3. Guesses and ratings: one of each per person. The app writes them only through the
--    functions below, so nobody can guess twice or after the reveal.
create table if not exists public.daily_look_guesses (
  look_id uuid not null references public.daily_looks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  choice_index smallint not null check (choice_index between 0 and 3),
  created_at timestamptz not null default now(),
  primary key (look_id, user_id)
);
create table if not exists public.daily_look_ratings (
  look_id uuid not null references public.daily_looks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (look_id, user_id)
);
create index if not exists daily_look_guesses_user_idx on public.daily_look_guesses(user_id);
create index if not exists daily_look_ratings_user_idx on public.daily_look_ratings(user_id);
alter table public.daily_look_guesses enable row level security;
alter table public.daily_look_ratings enable row level security;
revoke all on public.daily_look_guesses, public.daily_look_ratings from anon, authenticated;
grant all on public.daily_look_guesses, public.daily_look_ratings to service_role;

-- Once an outfit is in the Feed, its pieces, names and answer can't change (people have
-- guessed). The reveal can still be completed.
create or replace function public.protect_started_daily_look()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.play_date <= public.daily_look_today() and (
    new.play_date <> old.play_date
    or new.choices <> old.choices
    or new.answer_index <> old.answer_index
    or new.image_urls <> old.image_urls
  ) then
    raise exception 'This outfit is already in the Feed, so only the reveal can change.';
  end if;
  return new;
end;
$$;
drop trigger if exists daily_looks_protect_started on public.daily_looks;
create trigger daily_looks_protect_started
  before update on public.daily_looks
  for each row execute function public.protect_started_daily_look();

-- 4. What players see: today's outfit and the ones already revealed, newest first.
drop function if exists public.get_daily_looks(integer);
create function public.get_daily_looks(max_results integer default 2)
returns table (
  id uuid,
  look_number integer,
  play_date date,
  revealed boolean,
  image_urls text[],
  clue text,
  choices text[],
  guess_count integer,
  my_guess integer,
  my_stars integer,
  rating_count integer,
  rating_average numeric,
  answer_index integer,
  correct_count integer,
  reveal_text text,
  reveal_link text,
  reveal_image_url text
)
language sql
stable
security definer
set search_path = public
as $$
  with visible as (
    select d.*,
           d.play_date < public.daily_look_today() as is_revealed,
           row_number() over (order by d.play_date)::integer as n
    from public.daily_looks d
    where d.play_date <= public.daily_look_today()
      and auth.uid() is not null
    order by d.play_date desc
    limit least(greatest(coalesce(max_results, 2), 1), 60)
  )
  select
    v.id, v.n, v.play_date, v.is_revealed, v.image_urls, v.clue, v.choices,
    (select count(*)::integer from public.daily_look_guesses g where g.look_id = v.id),
    (select g.choice_index::integer from public.daily_look_guesses g where g.look_id = v.id and g.user_id = auth.uid()),
    (select r.stars::integer from public.daily_look_ratings r where r.look_id = v.id and r.user_id = auth.uid()),
    (select count(*)::integer from public.daily_look_ratings r where r.look_id = v.id),
    (select round(avg(r.stars), 1) from public.daily_look_ratings r where r.look_id = v.id),
    -- Everything below stays secret until the next day.
    case when v.is_revealed then v.answer_index::integer end,
    case when v.is_revealed then
      (select count(*)::integer from public.daily_look_guesses g where g.look_id = v.id and g.choice_index = v.answer_index)
    end,
    case when v.is_revealed then v.reveal_text end,
    case when v.is_revealed then v.reveal_link end,
    case when v.is_revealed then v.reveal_image_url end
  from visible v
  order by v.play_date desc;
$$;
revoke all on function public.get_daily_looks(integer) from public, anon;
grant execute on function public.get_daily_looks(integer) to authenticated;

-- How many revealed outfits in a row you guessed right, up to the latest one.
create or replace function public.my_daily_look_streak()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  with revealed as (
    select row_number() over (order by d.play_date desc) as n,
           coalesce(g.choice_index = d.answer_index, false) as won
    from public.daily_looks d
    left join public.daily_look_guesses g on g.look_id = d.id and g.user_id = auth.uid()
    where d.play_date < public.daily_look_today()
  )
  select coalesce((select min(n) - 1 from revealed where not won), (select count(*) from revealed))::integer;
$$;
revoke all on function public.my_daily_look_streak() from public, anon;
grant execute on function public.my_daily_look_streak() to authenticated;

-- One guess, today's outfit only. Guessing again keeps the first guess.
create or replace function public.guess_daily_look(target_look_id uuid, choice integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  saved integer;
begin
  if auth.uid() is null then
    raise exception 'Please sign in to play.';
  end if;
  if choice is null or choice not between 0 and 3 then
    raise exception 'Please choose one of the four names.';
  end if;
  if not exists (
    select 1 from public.daily_looks d
    where d.id = target_look_id and d.play_date = public.daily_look_today()
  ) then
    raise exception 'Guessing is closed for this outfit.';
  end if;
  insert into public.daily_look_guesses (look_id, user_id, choice_index)
  values (target_look_id, auth.uid(), choice)
  on conflict (look_id, user_id) do nothing;
  select g.choice_index into saved from public.daily_look_guesses g
  where g.look_id = target_look_id and g.user_id = auth.uid();
  return saved;
end;
$$;
revoke all on function public.guess_daily_look(uuid, integer) from public, anon;
grant execute on function public.guess_daily_look(uuid, integer) to authenticated;

-- Rate the outfit, any time once it is in the Feed. You can change your stars.
create or replace function public.rate_daily_look(target_look_id uuid, new_stars integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in to rate.';
  end if;
  if new_stars is null or new_stars not between 1 and 5 then
    raise exception 'Please choose 1 to 5 stars.';
  end if;
  if not exists (
    select 1 from public.daily_looks d
    where d.id = target_look_id and d.play_date <= public.daily_look_today()
  ) then
    raise exception 'This outfit is not in the Feed yet.';
  end if;
  insert into public.daily_look_ratings (look_id, user_id, stars)
  values (target_look_id, auth.uid(), new_stars)
  on conflict (look_id, user_id) do update set stars = excluded.stars;
end;
$$;
revoke all on function public.rate_daily_look(uuid, integer) from public, anon;
grant execute on function public.rate_daily_look(uuid, integer) to authenticated;

-- Make the app see the new tables and functions right away.
notify pgrst, 'reload schema';

-- Should show info@modtokapp.com.
select u.email as can_add_outfits
from public.daily_look_editors e join auth.users u on u.id = e.user_id;
