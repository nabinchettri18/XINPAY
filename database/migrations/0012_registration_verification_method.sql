alter table public.registration_fee_requests
  add column if not exists verification_method text not null default 'email',
  add column if not exists verified_phone text;

alter table public.registration_fee_requests
  drop constraint if exists registration_fee_requests_verification_method_check;
alter table public.registration_fee_requests
  add constraint registration_fee_requests_verification_method_check
  check (verification_method in ('email','telegram'));

create index if not exists registration_fee_requests_verification_method_idx
  on public.registration_fee_requests(verification_method,status);
