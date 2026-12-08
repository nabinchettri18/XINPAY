create table if not exists public.gaming_fund_payment_requests (
 id text primary key, customer_id uuid not null references auth.users(id) on delete cascade, customer_email text not null default '',
 plan_key text not null check(plan_key in ('starter','business','premium')), plan_name text not null, amount_minor bigint not null check(amount_minor>0),
 currency text not null default 'INR', status text not null default 'pending' check(status in ('pending','submitted','approved','rejected')),
 receiver_upi_id text, receiver_beneficiary text, receiver_config_version integer, receiver_crypto_asset text, receiver_crypto_network text, receiver_crypto_wallet_address text, receiver_crypto_memo text, receiver_crypto_enabled boolean not null default false,
 utr text, proof_path text, submitted_at timestamptz, reviewed_by uuid, reviewed_at timestamptz, admin_note text,
 payment_method text not null default 'upi' check(payment_method in ('upi','crypto')), crypto_amount numeric, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.gaming_fund_payment_requests enable row level security;
drop policy if exists gaming_fund_customer_read_own on public.gaming_fund_payment_requests;
create policy gaming_fund_customer_read_own on public.gaming_fund_payment_requests for select to authenticated using(customer_id=auth.uid() or private.is_xinpay_admin());
create or replace function public.create_gaming_fund_payment_request(p_request_id text,p_plan_key text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_plan public.subscription_plans%rowtype; v_cfg public.payment_config%rowtype; v_email text;
begin
 if v_user is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_plan_key not in ('starter','business','premium') then raise exception 'invalid_plan' using errcode='22023'; end if;
 if not exists(select 1 from public.subscription_payment_requests s where s.customer_id=v_user and s.plan_key=p_plan_key and s.status='approved') then raise exception 'active_subscription_for_plan_required' using errcode='42501'; end if;
 select * into v_plan from public.subscription_plans where plan_key=p_plan_key and enabled=true;
 if not found then raise exception 'plan_not_available'; end if;
 if v_plan.gaming_fund_minor<=0 then raise exception 'gaming_fund_not_configured'; end if;
 select * into v_cfg from public.payment_config where id='primary'; if not found then raise exception 'payment_configuration_missing'; end if;
 select email into v_email from auth.users where id=v_user;
 insert into public.gaming_fund_payment_requests(id,customer_id,customer_email,plan_key,plan_name,amount_minor,receiver_upi_id,receiver_beneficiary,receiver_config_version,receiver_crypto_asset,receiver_crypto_network,receiver_crypto_wallet_address,receiver_crypto_memo,receiver_crypto_enabled)
 values(p_request_id,v_user,coalesce(v_email,''),p_plan_key,v_plan.display_name,v_plan.gaming_fund_minor,v_cfg.receiving_upi_id,v_cfg.beneficiary_display_name,v_cfg.version,v_cfg.crypto_asset,v_cfg.crypto_network,v_cfg.crypto_wallet_address,v_cfg.crypto_memo,v_cfg.crypto_enabled);
 return jsonb_build_object('id',p_request_id,'amount_minor',v_plan.gaming_fund_minor,'plan_key',p_plan_key,'receiver_upi_id',v_cfg.receiving_upi_id,'receiver_beneficiary',v_cfg.beneficiary_display_name,'crypto_enabled',v_cfg.crypto_enabled,'crypto_asset',v_cfg.crypto_asset,'crypto_network',v_cfg.crypto_network,'crypto_wallet_address',v_cfg.crypto_wallet_address,'crypto_memo',v_cfg.crypto_memo);
end $$;
create or replace function public.submit_gaming_fund_payment_proof(p_request_id text,p_utr text,p_proof_path text,p_payment_method text default 'upi',p_crypto_amount numeric default null) returns void language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); begin
 if v_user is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if p_payment_method not in ('upi','crypto') then raise exception 'invalid_payment_method'; end if;
 update public.gaming_fund_payment_requests set status='submitted',utr=upper(trim(p_utr)),proof_path=p_proof_path,submitted_at=now(),payment_method=p_payment_method,crypto_amount=p_crypto_amount,updated_at=now()
 where id=p_request_id and customer_id=v_user and status in ('pending','rejected');
 if not found then raise exception 'gaming_fund_request_not_found_or_not_editable'; end if;
end $$;
create or replace function public.admin_review_gaming_fund_payment_request(p_request_id text,p_decision text,p_admin_note text,p_confirm_bank_credit boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_row public.gaming_fund_payment_requests%rowtype; v_actor uuid:=auth.uid(); begin
 if v_actor is null or not private.is_xinpay_admin() then raise exception 'admin_authorization_required' using errcode='42501'; end if;
 if p_decision not in ('approve','reject') then raise exception 'invalid_decision'; end if;
 if p_decision='approve' and not coalesce(p_confirm_bank_credit,false) then raise exception 'bank_credit_confirmation_required'; end if;
 if p_decision='reject' and length(trim(coalesce(p_admin_note,'')))=0 then raise exception 'rejection_reason_required'; end if;
 select * into v_row from public.gaming_fund_payment_requests where id=p_request_id for update;
 if not found or v_row.status<>'submitted' then raise exception 'request_not_reviewable'; end if;
 update public.gaming_fund_payment_requests set status=case when p_decision='approve' then 'approved' else 'rejected' end,admin_note=nullif(trim(p_admin_note),''),reviewed_by=v_actor,reviewed_at=now(),updated_at=now() where id=p_request_id;
 insert into public.audit_logs(id,actor_id,action,target,before_snapshot,after_snapshot) values('gamingreview_'||replace(gen_random_uuid()::text,'-',''),coalesce((select lower(email) from auth.users where id=v_actor),''),'gaming_fund.payment_'||p_decision,'gaming_fund_payment:'||p_request_id,to_jsonb(v_row),(select to_jsonb(x) from public.gaming_fund_payment_requests x where id=p_request_id));
 return jsonb_build_object('id',p_request_id,'status',case when p_decision='approve' then 'approved' else 'rejected' end);
end $$;
revoke all on function public.create_gaming_fund_payment_request(text,text) from public,anon;
revoke all on function public.submit_gaming_fund_payment_proof(text,text,text,text,numeric) from public,anon;
revoke all on function public.admin_review_gaming_fund_payment_request(text,text,text,boolean) from public,anon;
grant execute on function public.create_gaming_fund_payment_request(text,text) to authenticated;
grant execute on function public.submit_gaming_fund_payment_proof(text,text,text,text,numeric) to authenticated;
grant execute on function public.admin_review_gaming_fund_payment_request(text,text,text,boolean) to authenticated;