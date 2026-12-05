alter table public.subscription_payment_requests
 add column if not exists expected_crypto_amount numeric(12,2);
update public.subscription_payment_requests r
set expected_crypto_amount=p.crypto_amount
from public.subscription_plans p
where p.plan_key=r.plan_key and r.expected_crypto_amount is null;

create or replace function public.create_subscription_payment_request(p_request_id text,p_plan_key text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_user_id uuid:=auth.uid(); v_email text:=lower(coalesce(auth.jwt()->>'email',''));
v_plan public.subscription_plans%rowtype; v_config public.payment_config%rowtype; v_request public.subscription_payment_requests%rowtype;
begin
 if v_user_id is null then raise exception 'authenticated_user_required' using errcode='42501'; end if;
 if p_request_id !~ '^sub_[A-Za-z0-9]{12,64}$' then raise exception 'invalid_request_id' using errcode='22023'; end if;
 select * into v_plan from public.subscription_plans where plan_key=p_plan_key and enabled=true;
 if not found then raise exception 'invalid_or_unavailable_subscription_plan' using errcode='22023'; end if;
 select * into v_config from public.payment_config where id='primary';
 if not found or not v_config.enabled or coalesce(v_config.receiving_upi_id,'') !~ '^[A-Za-z0-9._-]{2,255}@[A-Za-z]{2,64}$' or coalesce(v_config.beneficiary_display_name,'')='' then raise exception 'subscription_collection_unavailable' using errcode='55000'; end if;
 if v_config.qr_mode='uploaded' and (v_config.qr_asset_key is null or not exists(select 1 from storage.objects where bucket_id='xinpay-payment-qr' and name=v_config.qr_asset_key)) then raise exception 'subscription_qr_unavailable' using errcode='55000'; end if;
 insert into public.subscription_payment_requests(id,customer_id,customer_email,plan_key,plan_name,amount_minor,currency,status,receiver_upi_id,receiver_beneficiary,receiver_qr_mode,receiver_qr_asset_key,receiver_config_version,expected_crypto_amount)
 values(p_request_id,v_user_id,v_email,v_plan.plan_key,v_plan.plan_name,v_plan.amount_minor,'INR','awaiting_payment',v_config.receiving_upi_id,v_config.beneficiary_display_name,v_config.qr_mode,v_config.qr_asset_key,v_config.version,v_plan.crypto_amount)
 returning * into v_request;
 return to_jsonb(v_request);
end; $function$;