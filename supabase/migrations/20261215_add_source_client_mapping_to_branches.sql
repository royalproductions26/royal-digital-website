alter table public.client_branches
  add column if not exists source_client_id uuid references public.portal_clients(id) on delete set null;

create index if not exists idx_client_branches_source_client
  on public.client_branches(source_client_id)
  where source_client_id is not null;
