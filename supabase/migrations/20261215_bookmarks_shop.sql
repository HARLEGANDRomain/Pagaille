-- Rayon « Marque-pages » de la boutique : forme, couleur, motif, détail. Additif : les articles et prix existants ne changent pas.
-- Les prix font foi ici ; src/lib/cosmetics.ts doit rester identique (vérifié par src/lib/bookmarks.test.ts).
create or replace function public.shop_price(p_item text)
 returns integer language sql immutable set search_path to ''
as $function$
  select case p_item
    when 'shelf-chene' then 0 when 'shelf-noyer' then 120 when 'shelf-bouleau' then 120 when 'shelf-noir' then 200 when 'shelf-nuit' then 200
    when 'obj-rien' then 0 when 'obj-plante' then 80 when 'obj-bougie' then 80 when 'obj-sablier' then 100 when 'obj-chat' then 150 when 'obj-globe' then 150
    when 'scene-pluie' then 0 when 'scene-etoiles' then 150 when 'scene-neige' then 150 when 'scene-braises' then 200
    when 'acc-jaune' then 0 when 'acc-corail' then 100 when 'acc-menthe' then 100 when 'acc-lilas' then 100
    when 'mpforme-ruban' then 0 when 'mpforme-arrondi' then 60 when 'mpforme-pointe' then 60 when 'mpforme-dentele' then 80 when 'mpforme-vague' then 100 when 'mpforme-plume' then 150
    when 'mpcouleur-surligneur' then 0 when 'mpcouleur-cerise' then 60 when 'mpcouleur-ocean' then 60 when 'mpcouleur-sapin' then 60 when 'mpcouleur-rose' then 60 when 'mpcouleur-craie' then 60 when 'mpcouleur-encre' then 60 when 'mpcouleur-or' then 150
    when 'mpmotif-uni' then 0 when 'mpmotif-rayures' then 60 when 'mpmotif-pois' then 60 when 'mpmotif-damier' then 80 when 'mpmotif-chevrons' then 80 when 'mpmotif-etoiles' then 100
    when 'mpdetail-rien' then 0 when 'mpdetail-perle' then 60 when 'mpdetail-etoile' then 80 when 'mpdetail-lune' then 80 when 'mpdetail-gland' then 100
    else null end
$function$;

-- Seul changement : les quatre nouvelles catégories acceptées.
create or replace function public.equip_item(p_item text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_uid uuid := auth.uid(); v_slot text := split_part(p_item, '-', 1); v_eq jsonb;
begin
  if v_uid is null then raise exception 'Connexion requise'; end if;
  if public.shop_price(p_item) is null or v_slot not in ('shelf','obj','scene','acc','mpforme','mpcouleur','mpmotif','mpdetail') then raise exception 'Article inconnu'; end if;
  if public.shop_price(p_item) > 0 and not exists (select 1 from public.signet_ledger where user_id = v_uid and key = 'buy:' || p_item) then
    raise exception 'Article pas encore acheté';
  end if;
  perform set_config('pagaille.equip', '1', true);
  update public.profiles set equipped = coalesce(equipped, '{}'::jsonb) || jsonb_build_object(v_slot, p_item) where id = v_uid returning equipped into v_eq;
  return v_eq;
end $function$;

notify pgrst, 'reload schema';
