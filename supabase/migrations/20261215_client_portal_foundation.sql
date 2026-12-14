-- Royal Digital Client Portal additive migration.
-- This is the source record for the additive schema already applied to project kwczmrtgzuijunwkvkej.
-- Do not run again against production without reviewing existing objects/policies first.

begin;

create table if not exists public.portal_clients (
 id uuid primary key default gen_random_uuid(),
 business_name text not null, contact_name text not null,
 email text not null check(email=lower(btrim(email))), phone text not null,
 address text, website text, instagram_handle text, instagram_profile_url text,
 package_name text, package_price numeric(12,2),
 package_frequency text not null default 'monthly' check(package_frequency in('monthly','one_time','custom')),
 package_details jsonb not null default '{}'::jsonb,
 service_start_date date, service_end_date date,
 status text not null default 'invited' check(status in('invited','active','paused','closed')),
 admin_notes text, public_client_id bigint references public.clients(id) on delete set null,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.client_accounts (
 id uuid primary key default gen_random_uuid(),
 portal_client_id uuid not null unique references public.portal_clients(id) on delete cascade,
 auth_user_id uuid not null unique references auth.users(id) on delete cascade,
 verified_email text not null check(verified_email=lower(btrim(verified_email))),
 linked_at timestamptz not null default now()
);

create table if not exists public.client_agreement_templates (
 id uuid primary key default gen_random_uuid(), template_name text not null,
 version integer not null default 1 check(version>0), body_html text not null,
 is_active boolean not null default false, created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), unique(template_name,version)
);

create table if not exists public.client_agreements (
 id uuid primary key default gen_random_uuid(),
 portal_client_id uuid not null references public.portal_clients(id) on delete restrict,
 template_id uuid references public.client_agreement_templates(id) on delete set null,
 agreement_number text not null unique, title text not null default 'Royal Digital Service Agreement',
 status text not null default 'draft' check(status in('draft','invited','viewed','accepted','declined','expired','cancelled')),
 client_name_snapshot text not null,
 client_email_snapshot text not null check(client_email_snapshot=lower(btrim(client_email_snapshot))),
 client_phone_snapshot text not null, package_snapshot jsonb not null default '{}'::jsonb,
 agreement_html_snapshot text not null, pdf_storage_path text, invited_at timestamptz,
 viewed_at timestamptz, accepted_at timestamptz,
 accepted_by_user_id uuid references auth.users(id) on delete set null,
 acceptance_name text, acceptance_phone text, declined_at timestamptz, declined_reason text,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(status<>'accepted' or (accepted_at is not null and accepted_by_user_id is not null and acceptance_name is not null and acceptance_phone is not null))
);

create table if not exists public.client_agreement_events (
 id uuid primary key default gen_random_uuid(),
 agreement_id uuid not null references public.client_agreements(id) on delete cascade,
 event_type text not null check(event_type in('created','invited','viewed','registered','accepted','declined','pdf_generated','cancelled')),
 actor_user_id uuid references auth.users(id) on delete set null,
 event_details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);

create table if not exists public.client_reports (
 id uuid primary key default gen_random_uuid(),
 portal_client_id uuid not null references public.portal_clients(id) on delete cascade,
 title text not null, report_type text not null default 'instagram_monthly',
 period_start date not null, period_end date not null, storage_path text not null,
 file_name text not null, status text not null default 'published' check(status in('draft','published','archived')),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), published_at timestamptz,
 check(period_end>=period_start)
);

create table if not exists public.client_invites (
 id uuid primary key default gen_random_uuid(),
 portal_client_id uuid not null references public.portal_clients(id) on delete cascade,
 agreement_id uuid references public.client_agreements(id) on delete cascade,
 invite_email text not null check(invite_email=lower(btrim(invite_email))),
 token_hash text not null unique, expires_at timestamptz not null,
 used_at timestamptz, revoked_at timestamptz,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);

create index if not exists idx_portal_clients_email on public.portal_clients(email);
create index if not exists idx_portal_clients_status on public.portal_clients(status);
create index if not exists idx_client_accounts_auth_user on public.client_accounts(auth_user_id);
create index if not exists idx_client_agreements_client_status on public.client_agreements(portal_client_id,status);
create index if not exists idx_client_agreement_events_agreement on public.client_agreement_events(agreement_id,created_at desc);
create index if not exists idx_client_reports_client_period on public.client_reports(portal_client_id,period_start desc);
create index if not exists idx_client_invites_email_expiry on public.client_invites(invite_email,expires_at desc);

alter table public.portal_clients enable row level security;
alter table public.client_accounts enable row level security;
alter table public.client_agreement_templates enable row level security;
alter table public.client_agreements enable row level security;
alter table public.client_agreement_events enable row level security;
alter table public.client_reports enable row level security;
alter table public.client_invites enable row level security;

revoke all on public.portal_clients,public.client_accounts,public.client_agreement_templates,public.client_agreements,public.client_agreement_events,public.client_reports,public.client_invites from anon;
grant select,insert,update,delete on public.portal_clients,public.client_accounts,public.client_agreement_templates,public.client_agreements,public.client_agreement_events,public.client_reports,public.client_invites to authenticated;

-- Existing Royal Digital Admin account (preserve existing Admin Panel access).
create policy "Portal clients read own profile or admin reads all" on public.portal_clients for select to authenticated
using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid or exists(select 1 from public.client_accounts ca where ca.portal_client_id=portal_clients.id and ca.auth_user_id=(select auth.uid())));
create policy "Portal admin inserts portal clients" on public.portal_clients for insert to authenticated with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Portal admin updates portal clients" on public.portal_clients for update to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid) with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Portal admin deletes portal clients" on public.portal_clients for delete to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);

create policy "Portal accounts read own row or admin reads all" on public.client_accounts for select to authenticated
using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid or auth_user_id=(select auth.uid()));
create policy "Portal admin inserts client accounts" on public.client_accounts for insert to authenticated with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Portal admin updates client accounts" on public.client_accounts for update to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid) with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Portal admin deletes client accounts" on public.client_accounts for delete to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);

create policy "Portal admin manages agreement templates" on public.client_agreement_templates for all to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid) with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Portal agreements read own or admin reads all" on public.client_agreements for select to authenticated
using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid or exists(select 1 from public.client_accounts ca where ca.portal_client_id=client_agreements.portal_client_id and ca.auth_user_id=(select auth.uid())));
create policy "Portal admin inserts agreements" on public.client_agreements for insert to authenticated with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Portal admin updates agreements" on public.client_agreements for update to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid) with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Portal admin deletes agreements" on public.client_agreements for delete to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);

create policy "Portal admin manages agreement events" on public.client_agreement_events for all to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid) with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Portal reports read own or admin reads all" on public.client_reports for select to authenticated
using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid or exists(select 1 from public.client_accounts ca where ca.portal_client_id=client_reports.portal_client_id and ca.auth_user_id=(select auth.uid())));
create policy "Portal admin inserts client reports" on public.client_reports for insert to authenticated with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Portal admin updates client reports" on public.client_reports for update to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid) with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Portal admin deletes client reports" on public.client_reports for delete to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);

create policy "Portal admin manages client invites" on public.client_invites for all to authenticated using((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid) with check((select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('client-private-documents','client-private-documents',false,26214400,array['application/pdf']) on conflict(id) do nothing;
create policy "Portal admin manages private client documents" on storage.objects for all to authenticated
using(bucket_id='client-private-documents' and (select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid)
with check(bucket_id='client-private-documents' and (select auth.uid())='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7'::uuid);
create policy "Clients read own private client documents" on storage.objects for select to authenticated
using(bucket_id='client-private-documents' and exists(select 1 from public.client_accounts ca where ca.auth_user_id=(select auth.uid()) and ca.portal_client_id::text=(storage.foldername(name))[1]));

commit;
