-- Tâche quotidienne des comptes inactifs (14/12/2026) : pg_cron appelle la fonction « account » (action purge).
-- Le secret partagé vit dans le coffre-fort Vault (« pagaille_cron_secret », créé une fois à la main, jamais dans le dépôt :
--   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'pagaille_cron_secret');
-- ). La fonction serveur le vérifie avec cron_secret_ok().
create extension if not exists pg_cron;
create extension if not exists pg_net schema extensions; -- pas dans « public » (conseil de sécurité Supabase)

create or replace function public.cron_secret_ok(p_secret text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'pagaille_cron_secret' and decrypted_secret = p_secret and length(p_secret) >= 32);
$$;
revoke all on function public.cron_secret_ok(text) from public, anon, authenticated;
grant execute on function public.cron_secret_ok(text) to service_role;

-- Tous les jours à 03:17 (UTC).
select cron.unschedule('pagaille-purge-inactifs') where exists (select 1 from cron.job where jobname = 'pagaille-purge-inactifs');
select cron.schedule('pagaille-purge-inactifs', '17 3 * * *', $job$
  select net.http_post(
    url := 'https://oetpbsnglqljjmkwipgv.supabase.co/functions/v1/account',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pagaille_cron_secret')),
    body := '{"action":"purge"}'::jsonb,
    timeout_milliseconds := 60000
  );
$job$);
