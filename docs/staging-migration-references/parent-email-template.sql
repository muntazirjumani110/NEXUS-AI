-- NEXUS-AI-STAGING only. No automatic email is sent by this migration.
-- Existing notification records form the outbox; no new student tables or FKs.
begin;
do $$ begin
 if pg_catalog.to_regclass('nexus_private.student_delete_receipts_v1') is null
 or pg_catalog.to_regprocedure('public.nexus_parent_notification_inbox()') is null
 then raise exception 'Required staging markers missing; no changes.'; end if;
end $$;
alter table public.nexus_profiles add column if not exists email_alerts_since_v1 timestamptz,
 add column if not exists email_alerts_address_hash_v1 text;
alter table public.nexus_notifications add column if not exists email_dispatch_state_v1 text,
 add column if not exists email_dispatch_at_v1 timestamptz;
-- Prevent ordinary API clients from injecting the new dispatch state or consent.
create or replace function nexus_private.email_preference_guard_v1() returns trigger
language plpgsql security invoker set search_path to '' as $$
begin
 if current_user in ('anon','authenticated') then
  if tg_op='INSERT' then
   if new.email_alerts_since_v1 is not null or new.email_alerts_address_hash_v1 is not null then raise exception 'Use verified parent preference' using errcode='42501';end if;
  elsif new.email_alerts_since_v1 is distinct from old.email_alerts_since_v1 or new.email_alerts_address_hash_v1 is distinct from old.email_alerts_address_hash_v1 then
   raise exception 'Use verified parent preference' using errcode='42501';
  end if;
 end if;return new;
end $$;
drop trigger if exists nexus_email_preference_guard_v1 on public.nexus_profiles;
create trigger nexus_email_preference_guard_v1 before insert or update on public.nexus_profiles for each row execute function nexus_private.email_preference_guard_v1();
create or replace function nexus_private.email_dispatch_guard_v1() returns trigger
language plpgsql security invoker set search_path to '' as $$
begin
 if current_user in ('anon','authenticated') then
  if tg_op='INSERT' then raise exception 'Notifications must originate from authorized server functions' using errcode='42501';end if;
  if new.email_dispatch_state_v1 is distinct from old.email_dispatch_state_v1 or new.email_dispatch_at_v1 is distinct from old.email_dispatch_at_v1 then
   raise exception 'Email delivery status is server-managed' using errcode='42501';
  end if;
 end if;return new;
end $$;
drop trigger if exists nexus_email_dispatch_guard_v1 on public.nexus_notifications;
create trigger nexus_email_dispatch_guard_v1 before insert or update on public.nexus_notifications for each row execute function nexus_private.email_dispatch_guard_v1();
create or replace function nexus_private.parent_email_hash_v1(p_email text) returns text
language sql immutable set search_path to '' as $$ select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.lower(pg_catalog.btrim(p_email)),'UTF8')),'hex') $$;
create or replace function public.nexus_parent_email_preferences_get() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare e text; enabled boolean;
begin
 select u.email, (p.email_alerts_since_v1 is not null and p.email_alerts_address_hash_v1=nexus_private.parent_email_hash_v1(u.email))
 into strict e,enabled from public.nexus_profiles p join auth.users u on u.id=p.auth_user_id
 where p.auth_user_id=auth.uid() and p.role='parent' and p.status='active' and u.email_confirmed_at is not null and u.email is not null;
 return pg_catalog.jsonb_build_object('email',e,'enabled',coalesce(enabled,false));
exception when no_data_found or too_many_rows then raise exception 'Active verified parent required' using errcode='42501';
end $$;
create or replace function public.nexus_parent_email_preferences_set(p_enabled boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v jsonb; e text;
begin
 if p_enabled is null then raise exception 'Choose preference' using errcode='22023';end if;
 v:=public.nexus_parent_email_preferences_get();e:=v->>'email';
 update public.nexus_profiles p set
 email_alerts_since_v1=case when p_enabled then case when v->>'enabled'='true' then p.email_alerts_since_v1 else pg_catalog.clock_timestamp() end else null end,
 email_alerts_address_hash_v1=case when p_enabled then nexus_private.parent_email_hash_v1(e) else null end
 where p.auth_user_id=auth.uid() and p.role='parent' and p.status='active';
 return public.nexus_parent_email_preferences_get();
end $$;
-- The one-purpose worker capability is independently generated on the owner's PC.
-- Only the hash appears in SQL. It grants no access to other database APIs.
create or replace function nexus_private.email_worker_check_v1(p_key text) returns void
language plpgsql security definer set search_path to '' as $$
begin
 if p_key is null or p_key !~ '^[0-9a-f]{64}$' or
 pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_key,'UTF8')),'hex') <> '__WORKER_HASH__'
 then raise exception 'Email worker access denied' using errcode='42501';end if;
end $$;
create or replace function public.nexus_parent_email_worker_ready_v1(p_key text) returns boolean
language plpgsql security definer set search_path to '' as $$
begin perform nexus_private.email_worker_check_v1(p_key);return true;end $$;
-- Claim exactly one new notification after opt-in; existing history is never mailed.
-- Active verified student-parent link and verified current Auth email are mandatory.
create or replace function public.nexus_parent_email_claim_v1(p_key text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare j record;
begin
 perform nexus_private.email_worker_check_v1(p_key);
 select n.id,n.kind,u.email into j
 from public.nexus_notifications n
 join public.nexus_profiles p on p.id=n.recipient_id and p.role='parent' and p.status='active'
 join public.nexus_profiles s on s.id=n.student_id and s.role='student' and s.status='active'
 join public.nexus_parent_students l on l.parent_id=p.id and l.student_id=s.id and l.verified_at is not null
 join auth.users u on u.id=p.auth_user_id and u.email_confirmed_at is not null
 where n.email_dispatch_state_v1 is null and n.kind in ('present','absent','late','result')
 and n.created_at>=p.email_alerts_since_v1 and n.created_at>=pg_catalog.clock_timestamp()-interval '24 hours'
 and p.email_alerts_address_hash_v1=nexus_private.parent_email_hash_v1(u.email)
 and u.email is not null and u.email !~ '[[:space:],;<>]'
 order by n.created_at,n.id limit 1 for update of n skip locked;
 if not found then return null;end if;
 update public.nexus_notifications set email_dispatch_state_v1='claimed',email_dispatch_at_v1=pg_catalog.clock_timestamp() where id=j.id;
 return pg_catalog.jsonb_build_object('id',j.id,'kind',j.kind,'email',j.email);
end $$;
-- Last check immediately before sending; a revoked link, deleted student,
-- disabled email preference, or Undo removes the delivery authorization.
create or replace function public.nexus_parent_email_recheck_v1(p_key text,p_id uuid) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
 perform nexus_private.email_worker_check_v1(p_key);
 return exists(
 select 1 from public.nexus_notifications n
 join public.nexus_profiles p on p.id=n.recipient_id and p.role='parent' and p.status='active'
 join public.nexus_profiles s on s.id=n.student_id and s.role='student' and s.status='active'
 join public.nexus_parent_students l on l.parent_id=p.id and l.student_id=s.id and l.verified_at is not null
 join auth.users u on u.id=p.auth_user_id and u.email_confirmed_at is not null
 where n.id=p_id and n.email_dispatch_state_v1='claimed' and n.created_at>=p.email_alerts_since_v1
 and p.email_alerts_address_hash_v1=nexus_private.parent_email_hash_v1(u.email));
end $$;
create or replace function public.nexus_parent_email_finish_v1(p_key text,p_id uuid,p_state text) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
 perform nexus_private.email_worker_check_v1(p_key);
 if p_state is null or p_state not in ('sent','failed','cancelled') then raise exception 'Invalid state' using errcode='22023';end if;
 update public.nexus_notifications set email_dispatch_state_v1=p_state,email_dispatch_at_v1=pg_catalog.clock_timestamp() where id=p_id and email_dispatch_state_v1='claimed';
 return found;
end $$;
revoke all on function nexus_private.email_preference_guard_v1(),nexus_private.email_dispatch_guard_v1(),nexus_private.parent_email_hash_v1(text),nexus_private.email_worker_check_v1(text) from public,anon,authenticated;
revoke all on function public.nexus_parent_email_preferences_get(),public.nexus_parent_email_preferences_set(boolean),public.nexus_parent_email_worker_ready_v1(text),public.nexus_parent_email_claim_v1(text),public.nexus_parent_email_recheck_v1(text,uuid),public.nexus_parent_email_finish_v1(text,uuid,text) from public,anon,authenticated;
grant execute on function public.nexus_parent_email_preferences_get(),public.nexus_parent_email_preferences_set(boolean) to authenticated;
grant execute on function public.nexus_parent_email_worker_ready_v1(text),public.nexus_parent_email_claim_v1(text),public.nexus_parent_email_recheck_v1(text,uuid),public.nexus_parent_email_finish_v1(text,uuid,text) to anon;
notify pgrst,'reload schema';
commit;
