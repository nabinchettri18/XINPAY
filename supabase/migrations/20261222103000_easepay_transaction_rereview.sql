-- EASEPAY: allow controlled re-review of previously approved/rejected payments.
-- Every reopen and subsequent decision is recorded in audit_logs with before/after snapshots.

create or replace function public.admin_reopen_payment_review(
  p_payment_type text,
  p_request_id text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_actor_email text := lower(coalesce(auth.jwt() ->> 'email','admin'));
  v_before jsonb;
  v_after jsonb;
  v_status text;
  v_target text;
  v_action text;
begin
  if v_actor is null or not private.is_xinpay_admin() then
    raise exception 'admin_authorization_required' using errcode='42501';
  end if;
  if p_payment_type not in ('registration_fee','subscription','gaming_fund') then
    raise exception 'invalid_payment_type' using errcode='22023';
  end if;
  if nullif(trim(coalesce(p_request_id,'')),'') is null then
    raise exception 'request_id_required' using errcode='22023';
  end if;

  if p_payment_type = 'registration_fee' then
    select to_jsonb(r), r.status into v_before, v_status
    from public.registration_fee_requests r
    where r.id = p_request_id::uuid
    for update;
    if not found then raise exception 'payment_request_not_found' using errcode='P0002'; end if;
    if v_status not in ('approved','rejected') then raise exception 'payment_request_not_reopenable' using errcode='55000'; end if;
    update public.registration_fee_requests
      set status='submitted', admin_note=null, reviewed_by=null, reviewed_at=null, updated_at=now()
      where id=p_request_id::uuid;
    select to_jsonb(r) into v_after from public.registration_fee_requests r where r.id=p_request_id::uuid;
    v_target := 'registration_fee:' || p_request_id;
    v_action := 'registration_fee.reopened';
  elsif p_payment_type = 'subscription' then
    select to_jsonb(r), r.status into v_before, v_status
    from public.subscription_payment_requests r
    where r.id = p_request_id
    for update;
    if not found then raise exception 'payment_request_not_found' using errcode='P0002'; end if;
    if v_status not in ('approved','rejected') then raise exception 'payment_request_not_reopenable' using errcode='55000'; end if;
    update public.subscription_payment_requests
      set status='submitted', admin_note=null, reviewed_by=null, reviewed_at=null, updated_at=now()
      where id=p_request_id;
    select to_jsonb(r) into v_after from public.subscription_payment_requests r where r.id=p_request_id;
    v_target := 'subscription_request:' || p_request_id;
    v_action := 'subscription_payment.reopened';
  else
    select to_jsonb(r), r.status into v_before, v_status
    from public.gaming_fund_payment_requests r
    where r.id = p_request_id
    for update;
    if not found then raise exception 'payment_request_not_found' using errcode='P0002'; end if;
    if v_status not in ('approved','rejected') then raise exception 'payment_request_not_reopenable' using errcode='55000'; end if;
    update public.gaming_fund_payment_requests
      set status='submitted', admin_note=null, reviewed_by=null, reviewed_at=null, updated_at=now()
      where id=p_request_id;
    select to_jsonb(r) into v_after from public.gaming_fund_payment_requests r where r.id=p_request_id;
    v_target := 'gaming_fund_payment:' || p_request_id;
    v_action := 'gaming_fund.payment_reopened';
  end if;

  insert into public.audit_logs(id,actor_id,action,target,before_snapshot,after_snapshot,request_id)
  values ('rereview_' || replace(gen_random_uuid()::text,'-',''), v_actor_email,
          v_action, v_target, v_before, v_after, p_request_id);

  return jsonb_build_object('ok',true,'payment_type',p_payment_type,'request_id',p_request_id,'status','submitted');
end;
$$;

create or replace function public.admin_review_registration_fee(
  p_request_id uuid,
  p_decision text,
  p_note text default null,
  p_confirm_bank_credit boolean default false
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.registration_fee_requests%rowtype;
  v_after public.registration_fee_requests%rowtype;
  v_actor uuid := auth.uid();
  v_actor_email text := lower(coalesce(auth.jwt() ->> 'email','admin'));
begin
  if v_actor is null or not private.is_xinpay_admin() then
    raise exception 'admin_authorization_required' using errcode='42501';
  end if;
  if p_decision not in ('approve','reject') then
    raise exception 'invalid_review_decision' using errcode='22023';
  end if;
  if p_decision='approve' and p_confirm_bank_credit is not true then
    raise exception 'bank_credit_confirmation_required' using errcode='42501';
  end if;
  if p_decision='reject' and length(trim(coalesce(p_note,'')))=0 then
    raise exception 'rejection_reason_required' using errcode='22023';
  end if;

  select * into v_before from public.registration_fee_requests where id=p_request_id for update;
  if not found or v_before.status <> 'submitted' then
    raise exception 'registration_request_not_pending_review' using errcode='55000';
  end if;
  update public.registration_fee_requests
    set status=case when p_decision='approve' then 'approved' else 'rejected' end,
        admin_note=left(trim(coalesce(p_note,'')),1000),
        reviewed_at=now(), reviewed_by=v_actor, updated_at=now()
    where id=p_request_id returning * into v_after;

  insert into public.audit_logs(id,actor_id,action,target,before_snapshot,after_snapshot,request_id)
  values ('regreview_' || replace(gen_random_uuid()::text,'-',''), v_actor_email,
          'registration_fee.' || case when p_decision='approve' then 'approved' else 'rejected' end,
          'registration_fee:' || p_request_id::text, to_jsonb(v_before), to_jsonb(v_after), p_request_id::text);
  return true;
end;
$$;

create or replace function public.admin_review_subscription_payment_request(
  p_request_id text,
  p_decision text,
  p_admin_note text,
  p_confirm_bank_credit boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.subscription_payment_requests%rowtype;
  v_updated public.subscription_payment_requests%rowtype;
  v_actor uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email','admin'));
begin
  if v_actor is null or not private.is_xinpay_admin() then
    raise exception 'admin_authorization_required' using errcode='42501';
  end if;
  if p_decision not in ('approve','reject') then
    raise exception 'invalid_review_decision' using errcode='22023';
  end if;
  if p_decision='approve' and p_confirm_bank_credit is not true then
    raise exception 'bank_credit_confirmation_required' using errcode='42501';
  end if;
  if p_decision='reject' and length(trim(coalesce(p_admin_note,'')))=0 then
    raise exception 'rejection_reason_required' using errcode='22023';
  end if;

  select * into v_request from public.subscription_payment_requests where id=p_request_id for update;
  if not found then raise exception 'subscription_request_not_found' using errcode='P0002'; end if;
  if v_request.status <> 'submitted' then
    raise exception 'subscription_request_not_pending_review' using errcode='55000';
  end if;

  update public.subscription_payment_requests
    set status=case when p_decision='approve' then 'approved' else 'rejected' end,
        reviewed_by=v_actor, reviewed_at=now(),
        admin_note=left(trim(coalesce(p_admin_note,'')),1000), updated_at=now()
    where id=p_request_id returning * into v_updated;

  if p_decision='approve' then
    insert into public.customer_memberships (
      customer_id,plan_key,plan_name,paid_amount_minor,activation_request_id,status,activated_at,activated_by,updated_at
    ) values (
      v_request.customer_id,v_request.plan_key,v_request.plan_name,v_request.amount_minor,v_request.id,'active',now(),v_actor,now()
    )
    on conflict (customer_id) do update set
      plan_key=excluded.plan_key, plan_name=excluded.plan_name,
      paid_amount_minor=excluded.paid_amount_minor, activation_request_id=excluded.activation_request_id,
      status='active', activated_at=now(), activated_by=v_actor, updated_at=now();
  else
    update public.customer_memberships
      set status='suspended', updated_at=now()
      where activation_request_id=v_request.id and status='active';
  end if;

  insert into public.audit_logs(id,actor_id,action,target,before_snapshot,after_snapshot,request_id)
  values (
    'subreview_' || replace(gen_random_uuid()::text,'-',''), v_email,
    case when p_decision='approve' then 'subscription_payment.approved' else 'subscription_payment.rejected' end,
    'subscription_request:' || p_request_id, to_jsonb(v_request), to_jsonb(v_updated), p_request_id
  );
  return jsonb_build_object('id',v_updated.id,'customerId',v_updated.customer_id,'status',v_updated.status,
    'planKey',v_updated.plan_key,'amountMinor',v_updated.amount_minor,'reviewedAt',v_updated.reviewed_at);
end;
$$;

create or replace function public.admin_review_gaming_fund_payment_request(
  p_request_id text,
  p_decision text,
  p_admin_note text,
  p_confirm_bank_credit boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.gaming_fund_payment_requests%rowtype;
  v_updated public.gaming_fund_payment_requests%rowtype;
  v_actor uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email','admin'));
begin
  if v_actor is null or not private.is_xinpay_admin() then
    raise exception 'admin_authorization_required' using errcode='42501';
  end if;
  if p_decision not in ('approve','reject') then raise exception 'invalid_decision'; end if;
  if p_decision='approve' and not coalesce(p_confirm_bank_credit,false) then raise exception 'bank_credit_confirmation_required'; end if;
  if p_decision='reject' and length(trim(coalesce(p_admin_note,'')))=0 then raise exception 'rejection_reason_required'; end if;

  select * into v_row from public.gaming_fund_payment_requests where id=p_request_id for update;
  if not found or v_row.status<>'submitted' then raise exception 'request_not_reviewable'; end if;

  update public.gaming_fund_payment_requests
    set status=case when p_decision='approve' then 'approved' else 'rejected' end,
        admin_note=left(trim(coalesce(p_admin_note,'')),1000),
        reviewed_by=v_actor, reviewed_at=now(), updated_at=now()
    where id=p_request_id returning * into v_updated;

  insert into public.audit_logs(id,actor_id,action,target,before_snapshot,after_snapshot,request_id)
  values('gamingreview_'||replace(gen_random_uuid()::text,'-',''),v_email,
    'gaming_fund.payment_'||p_decision,'gaming_fund_payment:'||p_request_id,
    to_jsonb(v_row),to_jsonb(v_updated),p_request_id);
  return jsonb_build_object('id',p_request_id,'status',v_updated.status);
end;
$$;

revoke all on function public.admin_reopen_payment_review(text,text) from public, anon;
grant execute on function public.admin_reopen_payment_review(text,text) to authenticated;
revoke all on function public.admin_review_registration_fee(uuid,text,text,boolean) from public, anon;
grant execute on function public.admin_review_registration_fee(uuid,text,text,boolean) to authenticated;
revoke all on function public.admin_review_subscription_payment_request(text,text,text,boolean) from public, anon;
grant execute on function public.admin_review_subscription_payment_request(text,text,text,boolean) to authenticated;
revoke all on function public.admin_review_gaming_fund_payment_request(text,text,text,boolean) from public, anon;
grant execute on function public.admin_review_gaming_fund_payment_request(text,text,text,boolean) to authenticated;
