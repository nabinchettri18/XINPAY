alter table public.customer_public_ids enable row level security;
drop policy if exists "Customers can read their own public ID" on public.customer_public_ids;
create policy "Customers can read their own public ID"
on public.customer_public_ids
for select
to authenticated
using (user_id = (select auth.uid()));
grant select on public.customer_public_ids to authenticated;
