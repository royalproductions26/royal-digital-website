
begin;

create table if not exists public.client_branches (
  id uuid primary key default gen_random_uuid(),
  portal_client_id uuid not null references public.portal_clients(id) on delete cascade,
  branch_name text not null,
  address text,
  phone text,
  email text,
  instagram_handle text,
  status text not null default 'active' check (status in ('active','paused','closed')),
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, portal_client_id)
);

create index if not exists idx_client_branches_parent_order
  on public.client_branches(portal_client_id, display_order, branch_name);

alter table public.client_reports
  add column if not exists branch_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'client_reports_branch_parent_fkey'
      and conrelid = 'public.client_reports'::regclass
  ) then
    alter table public.client_reports
      add constraint client_reports_branch_parent_fkey
      foreign key (branch_id, portal_client_id)
      references public.client_branches(id, portal_client_id)
      on delete set null (branch_id);
  end if;
end $$;

create index if not exists idx_client_reports_branch_period
  on public.client_reports(branch_id, period_start desc);

alter table public.client_branches enable row level security;
revoke all on public.client_branches from anon;
grant select, insert, update, delete on public.client_branches to authenticated;

drop policy if exists "Client branches read own or admin reads all" on public.client_branches;
create policy "Client branches read own or admin reads all"
  on public.client_branches for select to authenticated
  using (
    (select auth.uid()) = '5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid
    or exists (
      select 1 from public.client_accounts ca
      where ca.portal_client_id = client_branches.portal_client_id
        and ca.auth_user_id = (select auth.uid())
    )
  );

drop policy if exists "Portal admin inserts client branches" on public.client_branches;
create policy "Portal admin inserts client branches"
  on public.client_branches for insert to authenticated
  with check ((select auth.uid()) = '5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);

drop policy if exists "Portal admin updates client branches" on public.client_branches;
create policy "Portal admin updates client branches"
  on public.client_branches for update to authenticated
  using ((select auth.uid()) = '5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid)
  with check ((select auth.uid()) = '5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);

drop policy if exists "Portal admin deletes client branches" on public.client_branches;
create policy "Portal admin deletes client branches"
  on public.client_branches for delete to authenticated
  using ((select auth.uid()) = '5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);

commit;
