alter table public.subscription_plans
  add column if not exists gaming_fund_minor bigint not null default 0;

alter table public.subscription_plans
  drop constraint if exists subscription_plans_gaming_fund_minor_check;
alter table public.subscription_plans
  add constraint subscription_plans_gaming_fund_minor_check
  check (gaming_fund_minor >= 0 and gaming_fund_minor <= 1000000000);

create or replace function public.admin_update_subscription_gaming_fund(
  p_plan_key text,
  p_gaming_fund_minor bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_before public.subscription_plans%rowtype;
  v_after public.subscription_plans%rowtype;
  v_actor uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email',''));
begin
  if v_actor is null or not private.is_xinpay_admin() then
    raise exception 'admin_authorization_required' using errcode='42501';
  end if;
  if p_plan_key not in ('starter','business','premium')
     or p_gaming_fund_minor < 0
     or p_gaming_fund_minor > 1000000000 then
    raise exception 'invalid_gaming_fund_amount' using errcode='22023';
  end if;

  select * into v_before from public.subscription_plans
  where plan_key=p_plan_key for update;
  if not found then raise exception 'subscription_plan_not_found' using errcode='P0002'; end if;

  update public.subscription_plans
  set gaming_fund_minor=p_gaming_fund_minor,
      updated_at=now(),
      updated_by=v_actor
  where plan_key=p_plan_key
  returning * into v_after;

  insert into public.audit_logs(id,actor_id,action,target,before_snapshot,after_snapshot)
  values (
    'gamingfund_' || replace(gen_random_uuid()::text,'-',''),
    v_email,
    'subscription_plan.gaming_fund_updated',
    'subscription_plan:' || p_plan_key,
    to_jsonb(v_before),
    to_jsonb(v_after)
  );

  return jsonb_build_object(
    'plan_key',v_after.plan_key,
    'gaming_fund_minor',v_after.gaming_fund_minor,
    'updated_at',v_after.updated_at
  );
end;
$function$;

revoke all on function public.admin_update_subscription_gaming_fund(text,bigint) from public, anon;
grant execute on function public.admin_update_subscription_gaming_fund(text,bigint) to authenticated;