-- ModTok: fix "post_likes violates foreign key constraint post_likes_post_id_fkey".
-- An early test version of ModTok (June 2026) had made a post_likes table that points at the
-- old social_posts table. The Feed setup kept it instead of making the new one. This moves the
-- old table aside as post_likes_old (nothing is deleted) and creates the right one.
-- Safe to run more than once.
do $$
declare
  r record;
begin
  if to_regclass('public.post_likes') is not null and not exists (
    select 1 from pg_constraint
    where conrelid = 'public.post_likes'::regclass
      and contype = 'f'
      and confrelid = 'public.feed_posts'::regclass
  ) then
    if to_regclass('public.post_likes_old') is not null then
      raise exception 'post_likes_old already exists. Please send this message to Claude.';
    end if;
    -- Give the old table's indexes and rules new names, so the new table can use the normal ones.
    for r in select conname from pg_constraint where conrelid = 'public.post_likes'::regclass loop
      execute format('alter table public.post_likes rename constraint %I to %I', r.conname, left('old_' || r.conname, 63));
    end loop;
    for r in select c.relname from pg_index i join pg_class c on c.oid = i.indexrelid
             where i.indrelid = 'public.post_likes'::regclass and c.relname not like 'old\_%' loop
      if to_regclass('public.' || quote_ident(r.relname)) is not null then
        execute format('alter index public.%I rename to %I', r.relname, left('old_' || r.relname, 63));
      end if;
    end loop;
    for r in select tgname from pg_trigger where tgrelid = 'public.post_likes'::regclass and not tgisinternal loop
      execute format('drop trigger %I on public.post_likes', r.tgname);
    end loop;
    alter table public.post_likes rename to post_likes_old;
    revoke all on table public.post_likes_old from anon, authenticated;
  end if;
end $$;

create table if not exists public.post_likes (
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_likes_user_idx on public.post_likes(user_id);
alter table public.post_likes enable row level security;

drop policy if exists "Signed-in users can see likes" on public.post_likes;
create policy "Signed-in users can see likes"
  on public.post_likes for select to authenticated using (true);

drop policy if exists "Users like as themselves" on public.post_likes;
create policy "Users like as themselves"
  on public.post_likes for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.feed_posts p where p.id = post_id)
  );

drop policy if exists "Users unlike as themselves" on public.post_likes;
create policy "Users unlike as themselves"
  on public.post_likes for delete to authenticated
  using (user_id = auth.uid());

grant select, insert, delete on table public.post_likes to authenticated;
grant all on table public.post_likes to service_role;

drop trigger if exists post_likes_update_count on public.post_likes;
create trigger post_likes_update_count
  after insert or delete on public.post_likes
  for each row execute function public.update_post_like_count();

-- Like notifications (only if phone notifications are set up).
do $$
begin
  if to_regprocedure('public.notify_on_like()') is not null then
    drop trigger if exists post_likes_notify on public.post_likes;
    create trigger post_likes_notify
      after insert on public.post_likes
      for each row execute function public.notify_on_like();
  end if;
end $$;

-- Heart counts start from the real likes.
do $$
begin
  perform set_config('modtok.internal', 'on', true);
  update public.feed_posts p
  set likes_count = (select count(*) from public.post_likes l where l.post_id = p.id)
  where likes_count is distinct from (select count(*) from public.post_likes l where l.post_id = p.id);
  perform set_config('modtok.internal', 'off', true);
end $$;

select 'Likes fixed' as result;
