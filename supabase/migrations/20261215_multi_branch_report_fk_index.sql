create index if not exists idx_client_reports_branch_parent
on public.client_reports(branch_id, portal_client_id)
where branch_id is not null;