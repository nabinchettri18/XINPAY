-- Globally reserve transaction references across registration, subscription and Gaming Fund.
-- Historical duplicate references are retained as legacy conflicts and are blocked from reuse.

create table if not exists private.payment_reference_claims (
  normalized_reference text primary key,
  source_table text not null,
  request_id text not null,
  customer_id uuid,
  claim_state text not null default 'claimed'
    check (claim_state in ('claimed','legacy_conflict')),
  payment_method text not null default 'upi'
    check (payment_method in ('upi','crypto')),
  first_seen_at timestamptz not null default now(),
  constraint payment_reference_claims_reference_nonempty check (length(normalized_reference) between 8 and 128)
);

alter table private.payment_reference_claims enable row level security;
revoke all on table private.payment_reference_claims from public, anon, authenticated;

with all_refs as (
  select upper(regexp_replace(btrim(utr), '\s+', '', 'g')) as ref,
         'registration_fee_requests'::text as source_table,
         id::text as request_id, user_id as customer_id, 'upi'::text as payment_method
  from public.registration_fee_requests where nullif(btrim(utr),'') is not null
  union all
  select upper(regexp_replace(btrim(utr), '\s+', '', 'g')),
         'subscription_payment_requests', id, customer_id, coalesce(payment_method,'upi')
  from public.subscription_payment_requests where nullif(btrim(utr),'') is not null
  union all
  select upper(regexp_replace(btrim(utr), '\s+', '', 'g')),
         'gaming_fund_payment_requests', id, customer_id, coalesce(payment_method,'upi')
  from public.gaming_fund_payment_requests where nullif(btrim(utr),'') is not null
),
grouped as (
  select ref, count(*) as occurrences,
         min(source_table) as source_table,
         min(request_id) as request_id,
         min(customer_id::text)::uuid as customer_id,
         min(payment_method) as payment_method
  from all_refs
  group by ref
)
insert into private.payment_reference_claims
  (normalized_reference, source_table, request_id, customer_id, claim_state, payment_method)
select ref,
       case when occurrences > 1 then 'legacy_conflict' else source_table end,
       case when occurrences > 1 then 'legacy_conflict:' || ref else request_id end,
       case when occurrences > 1 then null else customer_id end,
       case when occurrences > 1 then 'legacy_conflict' else 'claimed' end,
       payment_method
from grouped
on conflict (normalized_reference) do nothing;

create or replace function private.claim_easepay_payment_reference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_ref text;
  v_method text := 'upi';
  v_request_id text;
  v_customer_id uuid;
  v_claim private.payment_reference_claims%rowtype;
begin
  v_ref := upper(regexp_replace(btrim(coalesce(new.utr, '')), '\s+', '', 'g'));
  if v_ref = '' then
    return new;
  end if;

  if tg_table_name = 'registration_fee_requests' then
    v_method := 'upi';
    v_request_id := new.id::text;
    v_customer_id := new.user_id;
  elsif tg_table_name = 'subscription_payment_requests' then
    v_method := coalesce(new.payment_method, 'upi');
    v_request_id := new.id::text;
    v_customer_id := new.customer_id;
  elsif tg_table_name = 'gaming_fund_payment_requests' then
    v_method := coalesce(new.payment_method, 'upi');
    v_request_id := new.id::text;
    v_customer_id := new.customer_id;
  else
    raise exception 'unsupported_payment_reference_source';
  end if;

  if v_method = 'upi' and v_ref !~ '^[A-Z0-9-]{8,35}$' then
    raise exception 'invalid_transaction_reference' using errcode = '22023';
  elsif v_method = 'crypto' and v_ref !~ '^[A-Z0-9]{16,128}$' then
    raise exception 'invalid_transaction_hash' using errcode = '22023';
  elsif v_method not in ('upi','crypto') then
    raise exception 'invalid_payment_method' using errcode = '22023';
  end if;

  new.utr := v_ref;

  insert into private.payment_reference_claims
    (normalized_reference, source_table, request_id, customer_id, claim_state, payment_method)
  values
    (v_ref, tg_table_name, v_request_id, v_customer_id, 'claimed', v_method)
  on conflict (normalized_reference) do nothing;

  select * into v_claim
  from private.payment_reference_claims
  where normalized_reference = v_ref
  for update;

  if v_claim.claim_state = 'legacy_conflict'
     or v_claim.source_table <> tg_table_name
     or v_claim.request_id <> v_request_id then
    raise exception 'duplicate_payment_reference'
      using errcode = '23505',
            detail = 'This transaction reference has already been used for another payment request.';
  end if;

  return new;
end;
$function$;

revoke all on function private.claim_easepay_payment_reference() from public, anon, authenticated;

drop trigger if exists trg_claim_registration_payment_reference on public.registration_fee_requests;
create trigger trg_claim_registration_payment_reference
before insert or update of utr on public.registration_fee_requests
for each row execute function private.claim_easepay_payment_reference();

drop trigger if exists trg_claim_subscription_payment_reference on public.subscription_payment_requests;
create trigger trg_claim_subscription_payment_reference
before insert or update of utr on public.subscription_payment_requests
for each row execute function private.claim_easepay_payment_reference();

drop trigger if exists trg_claim_gaming_fund_payment_reference on public.gaming_fund_payment_requests;
create trigger trg_claim_gaming_fund_payment_reference
before insert or update of utr on public.gaming_fund_payment_requests
for each row execute function private.claim_easepay_payment_reference();
