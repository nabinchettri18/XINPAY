create table if not exists public.subscription_plans (
  plan_key text primary key check (plan_key in ('starter','business','premium')),
  plan_name text not null,
  display_name text not null,
  amount_minor bigint not null check (amount_minor > 0),
  crypto_amount numeric(12,2) not null check (crypto_amount > 0),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

insert into public.subscription_plans(plan_key,plan_name,display_name,amount_minor,crypto_amount)
values ('starter','Starter','Savings Account',359800,28.00),
       ('business','Business','Corporate Account',535600,44.00),
       ('premium','Premium','Current Account',915800,74.00)
on conflict(plan_key) do nothing;

alter table public.subscription_plans enable row level security;
create policy "Authenticated users can read subscription plans"
on public.subscription_plans for select to authenticated using (true);
revoke insert, update, delete on public.subscription_plans from anon, authenticated;
grant select on public.subscription_plans to authenticated;

alter table public.subscription_payment_requests
  drop constraint if exists subscription_payment_requests_amount_minor_check,
  drop constraint if exists subscription_plan_amount_pair;
alter table public.subscription_payment_requests
  add constraint subscription_payment_requests_amount_minor_positive check (amount_minor > 0);
alter table public.customer_memberships
  drop constraint if exists customer_memberships_paid_amount_minor_check;
alter table public.customer_memberships
  add constraint customer_memberships_paid_amount_minor_positive check (paid_amount_minor > 0);

create or replace function public.admin_update_subscription_plan(p_plan_key text,p_amount_minor bigint,p_crypto_amount numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_before public.subscription_plans%rowtype; v_after public.subscription_plans%rowtype;
v_actor uuid := auth.uid(); v_email text := lower(coalesce(auth.jwt() ->> 'email',''));
begin
 if v_actor is null or not private.is_xinpay_admin() then raise exception 'admin_authorization_required' using errcode='42501'; end if;
 if p_plan_key not in ('starter','business','premium') or p_amount_minor < 100 or p_amount_minor > 100000000 or p_crypto_amount <= 0 or p_crypto_amount > 100000 then raise exception 'invalid_subscription_price' using errcode='22023'; end if;
 select * into v_before from public.subscription_plans where plan_key=p_plan_key for update;
 if not found then raise exception 'subscription_plan_not_found' using errcode='P0002'; end if;
 update public.subscription_plans set amount_minor=p_amount_minor,crypto_amount=p_crypto_amount,updated_at=now(),updated_by=v_actor where plan_key=p_plan_key returning * into v_after;
 insert into public.audit_logs(id,actor_id,action,target,before_snapshot,after_snapshot)
 values ('planprice_'||replace(gen_random_uuid()::text,'-',''),v_email,'subscription_plan.price_updated','subscription_plan:'||p_plan_key,to_jsonb(v_before),to_jsonb(v_after));
 return jsonb_build_object('plan_key',v_after.plan_key,'amount_minor',v_after.amount_minor,'crypto_amount',v_after.crypto_amount,'updated_at',v_after.updated_at);
end; $$;
revoke execute on function public.admin_update_subscription_plan(text,bigint,numeric) from public, anon;
grant execute on function public.admin_update_subscription_plan(text,bigint,numeric) to authenticated;

create or replace function public.create_subscription_payment_request(p_request_id text,p_plan_key text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_user_id uuid := auth.uid(); v_email text := lower(coalesce(auth.jwt() ->> 'email',''));
v_plan public.subscription_plans%rowtype; v_config public.payment_config%rowtype; v_request public.subscription_payment_requests%rowtype;
begin
 if v_user_id is null then raise exception 'authenticated_user_required' using errcode='42501'; end if;
 if p_request_id !~ '^sub_[A-Za-z0-9]{12,64}$' then raise exception 'invalid_request_id' using errcode='22023'; end if;
 select * into v_plan from public.subscription_plans where plan_key=p_plan_key and enabled=true;
 if not found then raise exception 'invalid_or_unavailable_subscription_plan' using errcode='22023'; end if;
 select * into v_config from public.payment_config where id='primary';
 if not found or not v_config.enabled or coalesce(v_config.receiving_upi_id,'') !~ '^[A-Za-z0-9._-]{2,255}@[A-Za-z]{2,64}$' or coalesce(v_config.beneficiary_display_name,'')='' then raise exception 'subscription_collection_unavailable' using errcode='55000'; end if;
 if v_config.qr_mode='uploaded' and (v_config.qr_asset_key is null or not exists (select 1 from storage.objects where bucket_id='xinpay-payment-qr' and name=v_config.qr_asset_key)) then raise exception 'subscription_qr_unavailable' using errcode='55000'; end if;
 insert into public.subscription_payment_requests(id,customer_id,customer_email,plan_key,plan_name,amount_minor,currency,status,receiver_upi_id,receiver_beneficiary,receiver_qr_mode,receiver_qr_asset_key,receiver_config_version)
 values(p_request_id,v_user_id,v_email,v_plan.plan_key,v_plan.plan_name,v_plan.amount_minor,'INR','awaiting_payment',v_config.receiving_upi_id,v_config.beneficiary_display_name,v_config.qr_mode,v_config.qr_asset_key,v_config.version)
 returning * into v_request;
 return to_jsonb(v_request);
end; $function$;
