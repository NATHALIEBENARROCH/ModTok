-- ============================================================
-- ModTok: alerts in French, Italian and Spanish
-- ============================================================
-- New follower, like, comment, sale, shipped and delivered alerts arrive in the language
-- the person uses ModTok in. English stays as it is.
-- Safe to run more than once, and before or after v1_9_france_marketplace.sql.

-- The app saves the phone's language here ('en', 'fr', 'it' or 'es').
alter table public.profiles add column if not exists app_language text;

-- The alert text in the person's language; English when ModTok doesn't know it.
create or replace function public.alert_text(p_user uuid, en text, fr text, it text, es text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case (select left(lower(app_language), 2) from public.profiles where id = p_user)
    when 'fr' then fr when 'it' then it when 'es' then es else en end;
$$;
revoke all on function public.alert_text(uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.notify_on_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  who text := public.notification_name(new.follower_id);
begin
  perform public.add_notification(
    new.following_id, new.follower_id, 'follow',
    public.alert_text(new.following_id, 'New follower', 'Nouvel abonné', 'Nuovo follower', 'Nuevo seguidor'),
    who || public.alert_text(new.following_id,
      ' started following you.', ' s''est abonné(e) à vous.', ' ha iniziato a seguirti.', ' empezó a seguirte.'),
    null, null, jsonb_build_object('screen', 'UserProfile', 'userId', new.follower_id)
  );
  return null;
end;
$$;

create or replace function public.notify_on_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
  who text := public.notification_name(new.user_id);
begin
  select user_id into owner from public.feed_posts where id = new.post_id;
  perform public.add_notification(
    owner, new.user_id, 'like',
    public.alert_text(owner, 'New like', 'Nouveau j''aime', 'Nuovo Mi piace', 'Nuevo Me gusta'),
    public.alert_text(owner,
      who || ' liked your post.', who || ' a aimé votre publication.',
      'A ' || who || ' piace il tuo post.', 'A ' || who || ' le gusta tu publicación.'),
    new.post_id, null, jsonb_build_object('screen', 'PostDetail', 'postId', new.post_id)
  );
  return null;
end;
$$;

create or replace function public.notify_on_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  select user_id into owner from public.feed_posts where id = new.post_id;
  perform public.add_notification(
    owner, new.user_id, 'comment',
    public.notification_name(new.user_id)
      || public.alert_text(owner, ' commented', ' a commenté', ' ha commentato', ' comentó'),
    left(new.body, 200),
    new.post_id, null, jsonb_build_object('screen', 'Comments', 'postId', new.post_id)
  );
  return null;
end;
$$;

create or replace function public.notify_on_order_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  title text := nullif(new.listing_snapshot->>'title', '');
  person uuid := case when new.status = 'paid' then new.seller_id else new.buyer_id end;
  item text := coalesce(title, public.alert_text(person, 'your item', 'votre article', 'il tuo articolo', 'tu artículo'));
begin
  if new.status is not distinct from old.status then
    return null;
  end if;
  if new.status = 'paid' then
    perform public.add_notification(
      person, null, 'sale',
      public.alert_text(person, 'You made a sale! 🎉', 'Vous avez fait une vente ! 🎉', 'Hai fatto una vendita! 🎉', '¡Hiciste una venta! 🎉'),
      public.alert_text(person,
        'Someone bought ' || item || '. Ship it within 2 days.',
        'Quelqu''un a acheté ' || item || '. Expédiez-le sous 2 jours.',
        'Hai venduto: ' || item || '. Spedisci entro 2 giorni.',
        'Vendiste: ' || item || '. Envíalo en un plazo de 2 días.'),
      null, new.id, jsonb_build_object('screen', 'Orders')
    );
  elsif new.status = 'shipped' then
    perform public.add_notification(
      person, null, 'shipped',
      public.alert_text(person, 'Your order shipped', 'Votre commande est expédiée', 'Il tuo ordine è stato spedito', 'Tu pedido fue enviado'),
      item || public.alert_text(person, ' is on its way.', ' est en route.', ' è in viaggio.', ' está en camino.'),
      null, new.id, jsonb_build_object('screen', 'Orders')
    );
  elsif new.status = 'delivered' then
    perform public.add_notification(
      person, null, 'delivered',
      public.alert_text(person, 'Your order was delivered', 'Votre commande est livrée', 'Il tuo ordine è stato consegnato', 'Tu pedido fue entregado'),
      public.alert_text(person,
        item || ' has arrived. Enjoy!', item || ' est arrivé. Profitez-en !',
        'Consegna completata: ' || item || '. Buon divertimento!', 'Entrega completada: ' || item || '. ¡Que lo disfrutes!'),
      null, new.id, jsonb_build_object('screen', 'Orders')
    );
  end if;
  return null;
end;
$$;

-- Let the app see the new column right away.
notify pgrst, 'reload schema';
