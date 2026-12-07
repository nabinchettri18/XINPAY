drop function if exists public.admin_list_referrals(text,text);
create function public.admin_list_referrals(
 p_search text default '',
 p_status text default '',
 p_payment_filter text default ''
)
returns table(
 referral_id uuid,
 referrer_customer_id uuid,
 referrer_email text,
 referrer_name text,
 referred_customer_id uuid,
 referred_email text,
 referred_name text,
 referral_code text,
 status text,
 reward_minor bigint,
 created_at timestamptz,
 updated_at timestamptz,
 registration_status text,
 registration_amount_minor bigint,
 registration_utr text,
 registration_submitted_at timestamptz,
 registration_reviewed_at timestamptz,
 subscription_status text,
 subscription_plan_name text,
 subscription_amount_minor bigint,
 subscription_utr text,
 subscription_submitted_at timestamptz,
 subscription_reviewed_at timestamptz
)
language plpgsql
security definer
set search_path=''
as $$
begin
 if auth.uid() is null or not private.is_xinpay_admin() then
  raise exception 'admin_authorization_required' using errcode='42501';
 end if;
 if coalesce(p_payment_filter,'') not in ('','registration_paid','registration_pending','registration_rejected','subscription_paid','subscription_pending','subscription_rejected') then
  raise exception 'invalid_payment_filter';
 end if;
 return query
 select
  r.id::uuid,r.referrer_customer_id::uuid,ref.email::text,
  coalesce(ref.raw_user_meta_data->>'full_name',ref.raw_user_meta_data->>'name','')::text,
  r.referred_customer_id::uuid,sub.email::text,
  coalesce(sub.raw_user_meta_data->>'full_name',sub.raw_user_meta_data->>'name','')::text,
  r.referral_code::text,r.status::text,r.reward_minor::bigint,r.created_at::timestamptz,r.updated_at::timestamptz,
  coalesce(reg.status,'not_submitted')::text,coalesce(reg.amount_minor,0)::bigint,reg.utr::text,reg.submitted_at::timestamptz,reg.reviewed_at::timestamptz,
  coalesce(sp.status,'not_submitted')::text,sp.plan_name::text,coalesce(sp.amount_minor,0)::bigint,sp.utr::text,sp.submitted_at::timestamptz,sp.reviewed_at::timestamptz
 from public.customer_referrals r
 join auth.users ref on ref.id=r.referrer_customer_id
 join auth.users sub on sub.id=r.referred_customer_id
 left join lateral (
  select x.status,x.amount_minor,x.utr,x.submitted_at,x.reviewed_at
  from public.registration_fee_requests x
  where x.referral_id=r.id or (x.user_id=r.referred_customer_id and x.referral_code=r.referral_code)
  order by x.created_at desc limit 1
 ) reg on true
 left join lateral (
  select x.status,x.plan_name,x.amount_minor,x.utr,x.submitted_at,x.reviewed_at
  from public.subscription_payment_requests x
  where x.customer_id=r.referred_customer_id
  order by x.created_at desc limit 1
 ) sp on true
 where (
  coalesce(p_search,'')='' or ref.email ilike '%'||p_search||'%' or sub.email ilike '%'||p_search||'%'
  or ref.id::text ilike '%'||p_search||'%' or sub.id::text ilike '%'||p_search||'%'
  or coalesce(ref.raw_user_meta_data->>'full_name','') ilike '%'||p_search||'%'
  or coalesce(sub.raw_user_meta_data->>'full_name','') ilike '%'||p_search||'%' or r.referral_code ilike '%'||p_search||'%'
 )
 and (coalesce(p_status,'')='' or r.status=p_status)
 and (
  coalesce(p_payment_filter,'')=''
  or (p_payment_filter='registration_paid' and reg.status='approved')
  or (p_payment_filter='registration_pending' and coalesce(reg.status,'not_submitted') in ('awaiting_payment','submitted','not_submitted'))
  or (p_payment_filter='registration_rejected' and reg.status='rejected')
  or (p_payment_filter='subscription_paid' and sp.status='approved')
  or (p_payment_filter='subscription_pending' and coalesce(sp.status,'not_submitted') in ('submitted','not_submitted'))
  or (p_payment_filter='subscription_rejected' and sp.status='rejected')
 )
 order by r.created_at desc limit 500;
end;
$$;
revoke all on function public.admin_list_referrals(text,text,text) from public,anon;
grant execute on function public.admin_list_referrals(text,text,text) to authenticated;
