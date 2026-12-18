-- Assign stable public EasePay IDs without exposing Supabase Auth UUIDs.
create sequence if not exists public.easepay_customer_id_seq
  as integer minvalue 100000 maxvalue 999999 start with 100000 no cycle;

create table if not exists public.customer_public_ids (
  user_id uuid primary key references auth.users(id) on delete cascade,
  customer_code text not null unique
    default ('EP-' || lpad(nextval('public.easepay_customer_id_seq'::regclass)::text, 6, '0')),
  created_at timestamptz not null default now(),
  constraint customer_public_ids_format check (customer_code ~ '^EP-[0-9]{6}$')
);

revoke all on public.customer_public_ids from anon, authenticated;
revoke all on sequence public.easepay_customer_id_seq from anon, authenticated;

create or replace function public.assign_easepay_customer_id()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into public.customer_public_ids(user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$function$;

drop trigger if exists assign_easepay_customer_id_after_signup on auth.users;
create trigger assign_easepay_customer_id_after_signup
after insert on auth.users
for each row execute function public.assign_easepay_customer_id();

-- Backfill every existing account once; IDs remain stable thereafter.
insert into public.customer_public_ids(user_id)
select id from auth.users
on conflict (user_id) do nothing;

drop function if exists public.admin_list_referral_accounts(text);
create function public.admin_list_referral_accounts(p_search text default '')
returns table(
  customer_id uuid,
  email text,
  full_name text,
  referral_code text,
  link_created_at timestamptz,
  link_revoked_at timestamptz,
  referral_count bigint,
  qualified_count bigint,
  rewarded_minor bigint,
  customer_code text
)
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if auth.uid() is null or not private.is_xinpay_admin() then
    raise exception 'admin_authorization_required' using errcode='42501';
  end if;

  return query
  select
    u.id,
    u.email::text,
    coalesce(u.raw_user_meta_data->>'full_name',u.raw_user_meta_data->>'name','')::text,
    l.code::text,
    l.created_at,
    l.revoked_at,
    count(r.id)::bigint,
    count(r.id) filter(where r.status in ('qualified','rewarded'))::bigint,
    coalesce(sum(r.reward_minor) filter(where r.status='rewarded'),0)::bigint,
    pid.customer_code::text
  from auth.users u
  join public.customer_public_ids pid on pid.user_id=u.id
  left join lateral (
    select * from public.customer_referral_links x
    where x.customer_id=u.id order by x.created_at desc limit 1
  ) l on true
  left join public.customer_referrals r on r.referrer_customer_id=u.id
  where
    (
      u.invited_at is not null
      or exists (
        select 1 from public.registration_fee_requests fr
        where fr.user_id=u.id and fr.status='approved'
      )
    )
    and (
      coalesce(p_search,'')=''
      or u.email ilike '%'||p_search||'%'
      or u.id::text ilike '%'||p_search||'%'
      or pid.customer_code ilike '%'||p_search||'%'
      or coalesce(u.raw_user_meta_data->>'full_name','') ilike '%'||p_search||'%'
    )
  group by u.id,u.email,u.raw_user_meta_data,l.code,l.created_at,l.revoked_at,pid.customer_code
  order by u.created_at desc
  limit 250;
end;
$function$;

revoke all on function public.admin_list_referral_accounts(text) from public, anon;
grant execute on function public.admin_list_referral_accounts(text) to authenticated, service_role;
