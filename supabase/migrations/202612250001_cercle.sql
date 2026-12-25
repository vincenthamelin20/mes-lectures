-- Initialisation sur l'installation personnelle avant d'ouvrir le cercle.
create schema if not exists cercle;
revoke all on schema cercle from public, anon, authenticated;
create table cercle.hotes (id uuid primary key references auth.users on delete cascade);
do $$
begin
  if (select count(*) from auth.users) <> 1 then
    raise exception 'Désigner explicitement le propriétaire avant la migration';
  end if;
  insert into cercle.hotes select id from auth.users;
end $$;

create table cercle.invitations (
  adresse text primary key,
  empreinte bytea unique not null,
  expire timestamptz not null
);
alter table cercle.hotes enable row level security;
alter table cercle.invitations enable row level security;

create function public.hote_cercle() returns boolean
language sql stable security definer set search_path = '' as $$
  select (auth.jwt()->>'client_id') is null and exists
    (select from cercle.hotes where id=auth.uid())
$$;
create function public.inviter_cercle(adresse_mail text, annuler boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare
  mail text := lower(trim(adresse_mail));
  code text := gen_random_uuid()::text || gen_random_uuid()::text;
begin
  if not public.hote_cercle() then raise insufficient_privilege; end if;
  if mail is null or length(mail)>254 or mail !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    then raise exception 'Adresse invalide'; end if;
  delete from cercle.invitations where expire <= now() or adresse=mail;
  if annuler then return ''; end if;
  if exists(select from auth.users where lower(email)=mail) then
    raise exception 'Compte existant';
  end if;
  insert into cercle.invitations values (mail,sha256(convert_to(code,'UTF8')),now()+interval '7 days');
  return code;
end $$;

-- Une seule activation peut obtenir l'adresse, même en cas d'appels simultanés.
create function public.activer_cercle(adresse_mail text, code text)
returns text language sql security definer set search_path = '' as $$
  delete from cercle.invitations
  where adresse=lower(trim(adresse_mail)) and expire>now()
    and empreinte=sha256(convert_to(code,'UTF8'))
  returning adresse
$$;
revoke all on function public.hote_cercle(), public.inviter_cercle(text,boolean), public.activer_cercle(text,text) from public, anon, authenticated;
grant execute on function public.hote_cercle(), public.inviter_cercle(text,boolean) to authenticated;
grant execute on function public.activer_cercle(text,text) to service_role;
