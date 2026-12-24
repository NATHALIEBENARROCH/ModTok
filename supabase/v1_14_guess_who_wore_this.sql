-- ============================================================
-- ModTok: Mod Mystery, "Guess who wore this?" (daily game in the Feed)
-- Every day one outfit, shown as separate pieces, with 4 names to choose from.
-- Everyone gets one guess. The next day the Feed shows who wore it.
-- Everyone can rate the outfit from 1 to 5 stars.
-- Mysteries can also be about famous people in history, or ask when something was worn.
-- It can be played in the app, and without an account on modtokapp.com/mystery.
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

-- Which question it asks: who wore it, or when it was worn (the evolution of fashion).
alter table public.daily_looks add column if not exists kind text not null default 'who';
alter table public.daily_looks drop constraint if exists daily_looks_kind_check;
alter table public.daily_looks add constraint daily_looks_kind_check check (kind in ('who', 'when'));
-- Where the pictures come from, shown with the answer (for example a painting and its museum).
alter table public.daily_looks add column if not exists credit text;
-- Optional: the same pieces cut to stack beside the reveal photo. Shown with the answer only.
alter table public.daily_looks add column if not exists reveal_piece_urls text[];
-- Optional French version: {"choices": [4 names, same order], "clue": "...", "text": "..."}.
alter table public.daily_looks add column if not exists fr jsonb;
alter table public.daily_looks drop constraint if exists daily_looks_fr_check;
alter table public.daily_looks add constraint daily_looks_fr_check
  check (fr is null or fr->'choices' is null or jsonb_array_length(fr->'choices') = 4);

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
-- People playing on the website without an account: a random id kept in their browser.
-- ip_hash only limits how many players one connection can add to a mystery.
create table if not exists public.daily_look_web_plays (
  look_id uuid not null references public.daily_looks(id) on delete cascade,
  player_id uuid not null,
  choice_index smallint check (choice_index between 0 and 3),
  stars smallint check (stars between 1 and 5),
  ip_hash text,
  created_at timestamptz not null default now(),
  primary key (look_id, player_id)
);
create index if not exists daily_look_web_plays_ip_idx on public.daily_look_web_plays(look_id, ip_hash);
create index if not exists daily_look_guesses_user_idx on public.daily_look_guesses(user_id);
create index if not exists daily_look_ratings_user_idx on public.daily_look_ratings(user_id);
alter table public.daily_look_guesses enable row level security;
alter table public.daily_look_ratings enable row level security;
alter table public.daily_look_web_plays enable row level security;
revoke all on public.daily_look_guesses, public.daily_look_ratings, public.daily_look_web_plays from anon, authenticated;
grant all on public.daily_look_guesses, public.daily_look_ratings, public.daily_look_web_plays to service_role;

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
    or new.kind <> old.kind
    or new.choices <> old.choices
    or new.answer_index <> old.answer_index
    or new.image_urls <> old.image_urls
  ) then
    raise exception 'This outfit is already in the Feed, so only the reveal can change.';
  end if;
  -- New pieces: the old stacked versions no longer match.
  if new.image_urls <> old.image_urls and new.reveal_piece_urls is not distinct from old.reveal_piece_urls then
    new.reveal_piece_urls := null;
  end if;
  return new;
end;
$$;
drop trigger if exists daily_looks_protect_started on public.daily_looks;
create trigger daily_looks_protect_started
  before update on public.daily_looks
  for each row execute function public.protect_started_daily_look();

-- 4. What players see: today's outfit and the ones already revealed, newest first.
--    daily_look_view is only called by the two functions after it (app and website).
drop function if exists public.get_daily_looks(integer);
drop function if exists public.get_mystery_web(uuid, integer);
drop function if exists public.daily_look_view(uuid, uuid, integer);
create function public.daily_look_view(p_user uuid, p_player uuid, p_max integer)
returns table (
  id uuid,
  look_number integer,
  play_date date,
  kind text,
  revealed boolean,
  image_urls text[],
  clue text,
  choices text[],
  fr jsonb,
  guess_count integer,
  my_guess integer,
  my_stars integer,
  rating_count integer,
  rating_average numeric,
  answer_index integer,
  correct_count integer,
  reveal_text text,
  reveal_link text,
  reveal_image_url text,
  credit text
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
    order by d.play_date desc
    limit least(greatest(coalesce(p_max, 2), 1), 60)
  ),
  guesses as (
    select g.look_id, g.choice_index, g.user_id, null::uuid as player_id
    from public.daily_look_guesses g where g.look_id in (select v.id from visible v)
    union all
    select w.look_id, w.choice_index, null, w.player_id
    from public.daily_look_web_plays w where w.choice_index is not null and w.look_id in (select v.id from visible v)
  ),
  ratings as (
    select r.look_id, r.stars, r.user_id, null::uuid as player_id
    from public.daily_look_ratings r where r.look_id in (select v.id from visible v)
    union all
    select w.look_id, w.stars, null, w.player_id
    from public.daily_look_web_plays w where w.stars is not null and w.look_id in (select v.id from visible v)
  )
  select
    v.id, v.n, v.play_date, v.kind, v.is_revealed,
    case when v.is_revealed then coalesce(v.reveal_piece_urls, v.image_urls) else v.image_urls end,
    v.clue, v.choices,
    case when v.is_revealed then v.fr else v.fr - 'text' end,
    (select count(*)::integer from guesses g where g.look_id = v.id),
    (select g.choice_index::integer from guesses g where g.look_id = v.id and (g.user_id = p_user or g.player_id = p_player) limit 1),
    (select r.stars::integer from ratings r where r.look_id = v.id and (r.user_id = p_user or r.player_id = p_player) limit 1),
    (select count(*)::integer from ratings r where r.look_id = v.id),
    (select round(avg(r.stars), 1) from ratings r where r.look_id = v.id),
    -- Everything below stays secret until the next day.
    case when v.is_revealed then v.answer_index::integer end,
    case when v.is_revealed then
      (select count(*)::integer from guesses g where g.look_id = v.id and g.choice_index = v.answer_index)
    end,
    case when v.is_revealed then v.reveal_text end,
    case when v.is_revealed then v.reveal_link end,
    case when v.is_revealed then v.reveal_image_url end,
    case when v.is_revealed then v.credit end
  from visible v
  order by v.play_date desc;
$$;
revoke all on function public.daily_look_view(uuid, uuid, integer) from public, anon, authenticated;

-- In the app (signed in).
create function public.get_daily_looks(max_results integer default 2)
returns table (
  id uuid,
  look_number integer,
  play_date date,
  kind text,
  revealed boolean,
  image_urls text[],
  clue text,
  choices text[],
  fr jsonb,
  guess_count integer,
  my_guess integer,
  my_stars integer,
  rating_count integer,
  rating_average numeric,
  answer_index integer,
  correct_count integer,
  reveal_text text,
  reveal_link text,
  reveal_image_url text,
  credit text
)
language sql
stable
security definer
set search_path = public
as $$
  select * from public.daily_look_view(auth.uid(), null, max_results) where auth.uid() is not null;
$$;
revoke all on function public.get_daily_looks(integer) from public, anon;
grant execute on function public.get_daily_looks(integer) to authenticated;

-- On the website (no account).
create function public.get_mystery_web(player uuid default null, max_results integer default 2)
returns table (
  id uuid,
  look_number integer,
  play_date date,
  kind text,
  revealed boolean,
  image_urls text[],
  clue text,
  choices text[],
  fr jsonb,
  guess_count integer,
  my_guess integer,
  my_stars integer,
  rating_count integer,
  rating_average numeric,
  answer_index integer,
  correct_count integer,
  reveal_text text,
  reveal_link text,
  reveal_image_url text,
  credit text
)
language sql
stable
security definer
set search_path = public
as $$
  select * from public.daily_look_view(null, player, least(max_results, 8));
$$;
revoke all on function public.get_mystery_web(uuid, integer) from public;
grant execute on function public.get_mystery_web(uuid, integer) to anon, authenticated;

-- One guess and one rating per browser. Same rules as in the app.
create or replace function public.play_mystery_web(
  target_look_id uuid, player uuid, choice integer default null, new_stars integer default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  look_day date;
  headers json := nullif(current_setting('request.headers', true), '')::json;
  visitor text;
  saved integer;
begin
  if player is null then raise exception 'Please reload the page to play.'; end if;
  if choice is null and new_stars is null then raise exception 'Nothing to save.'; end if;
  if choice is not null and choice not between 0 and 3 then raise exception 'Please choose one of the four answers.'; end if;
  if new_stars is not null and new_stars not between 1 and 5 then raise exception 'Please choose 1 to 5 stars.'; end if;

  select d.play_date into look_day from public.daily_looks d where d.id = target_look_id;
  if look_day is null or look_day > public.daily_look_today() then
    raise exception 'This mystery is not open yet.';
  end if;
  if choice is not null and look_day < public.daily_look_today() then
    raise exception 'Guessing is closed for this mystery.';
  end if;

  if not exists (select 1 from public.daily_look_web_plays w where w.look_id = target_look_id and w.player_id = player) then
    visitor := md5(target_look_id::text || coalesce(headers->>'cf-connecting-ip', headers->>'x-forwarded-for', ''));
    if (select count(*) from public.daily_look_web_plays w where w.look_id = target_look_id and w.ip_hash = visitor) >= 300 then
      raise exception 'Too many players from this connection today.';
    end if;
  end if;

  insert into public.daily_look_web_plays as w (look_id, player_id, choice_index, stars, ip_hash)
  values (target_look_id, player, choice, new_stars, visitor)
  on conflict (look_id, player_id) do update set
    choice_index = coalesce(w.choice_index, excluded.choice_index),
    stars = coalesce(excluded.stars, w.stars)
  returning w.choice_index into saved;
  return saved;
end;
$$;
revoke all on function public.play_mystery_web(uuid, uuid, integer, integer) from public;
grant execute on function public.play_mystery_web(uuid, uuid, integer, integer) to anon, authenticated;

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

-- 5. People who asked for the daily email. Only the mystery-email function reads or writes this.
--    Nobody is emailed the daily mystery before they press Confirm in the first email, and the
--    words they agreed to are kept as proof of consent (Canada's anti-spam law).
create table if not exists public.mystery_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and char_length(email) <= 254),
  language text not null default 'en' check (language in ('en', 'fr')),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'unsubscribed')),
  consent_text text not null,
  consent_at timestamptz not null default now(),
  token uuid not null unique default gen_random_uuid(),
  confirm_emails integer not null default 0,
  confirm_sent_at timestamptz,
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  last_sent date
);
alter table public.mystery_subscribers enable row level security;
revoke all on public.mystery_subscribers from anon, authenticated;
grant all on public.mystery_subscribers to service_role;

-- Picks the next people to email today and marks them, so nobody gets it twice.
create or replace function public.claim_mystery_emails(day date, how_many integer)
returns setof public.mystery_subscribers
language sql
security definer
set search_path = public
as $$
  update public.mystery_subscribers s set last_sent = day
  where s.id in (
    select x.id from public.mystery_subscribers x
    where x.status = 'confirmed' and (x.last_sent is null or x.last_sent < day)
    order by x.confirmed_at
    limit how_many
    for update skip locked
  )
  returning s.*;
$$;
revoke all on function public.claim_mystery_emails(date, integer) from public, anon, authenticated;
grant execute on function public.claim_mystery_emails(date, integer) to service_role;
grant execute on function public.daily_look_today() to service_role;

-- Make the app see the new tables and functions right away.
notify pgrst, 'reload schema';

-- Should show info@modtokapp.com.
select u.email as can_add_outfits
from public.daily_look_editors e join auth.users u on u.id = e.user_id;
