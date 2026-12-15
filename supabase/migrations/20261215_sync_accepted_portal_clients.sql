-- Automatically link accepted Client Portal accounts to the public website Our Clients list.
-- Uses portal_clients.public_client_id, already present in the Client Portal foundation schema.
-- The trigger runs in the same transaction as the portal client activation.

begin;

create unique index if not exists portal_clients_public_client_id_unique
  on public.portal_clients(public_client_id)
  where public_client_id is not null;

create or replace function public.sync_active_portal_client_to_public_clients()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_public_client_id bigint;
  v_display_order integer;
begin
  if new.status <> 'active' then
    return new;
  end if;

  v_public_client_id := new.public_client_id;

  if v_public_client_id is null then
    select c.id
      into v_public_client_id
      from public.clients c
     where lower(btrim(c.name)) = lower(btrim(new.business_name))
       and not exists (
         select 1
           from public.portal_clients pc
          where pc.public_client_id = c.id
            and pc.id <> new.id
       )
     order by c.is_visible desc nulls last, c.display_order, c.id
     limit 1;
  end if;

  if v_public_client_id is null then
    select coalesce(max(display_order), 0) + 1
      into v_display_order
      from public.clients;

    insert into public.clients(name, logo_url, display_order, is_visible)
    values (new.business_name, null, v_display_order, true)
    returning id into v_public_client_id;
  else
    update public.clients
       set name = new.business_name,
           is_visible = true
     where id = v_public_client_id;
  end if;

  if new.public_client_id is distinct from v_public_client_id then
    update public.portal_clients
       set public_client_id = v_public_client_id
     where id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sync_active_portal_client_to_public_clients
  on public.portal_clients;

create trigger trg_sync_active_portal_client_to_public_clients
after insert or update of status, business_name
on public.portal_clients
for each row
when (new.status = 'active')
execute function public.sync_active_portal_client_to_public_clients();

commit;
