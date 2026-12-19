create table if not exists public.telegram_payment_notifications (
  id uuid primary key default gen_random_uuid(),
  payment_type text not null check (payment_type in ('registration','subscription','gaming_fund','wallet_topup')),
  request_id text not null,
  customer_id uuid not null references auth.users(id) on delete cascade,
  decision text not null check (decision in ('approved','rejected')),
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  error_message text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(payment_type, request_id)
);
create index if not exists telegram_payment_notifications_customer_created
  on public.telegram_payment_notifications(customer_id, created_at desc);
alter table public.telegram_payment_notifications enable row level security;
revoke all on public.telegram_payment_notifications from anon, authenticated;
grant all on public.telegram_payment_notifications to service_role;