-- NEXUS-AI-STAGING ONLY (project iqmvemekkdwrelruiidx).
-- Adds new configuration storage; does not alter existing student, attendance or exam data.
-- Run only in the staging SQL editor. Existing staging undo function is a secondary guard.
begin;
do $guard$
begin
 if pg_catalog.to_regprocedure('public.nexus_undo_test_attendance(uuid,boolean)') is null
    or pg_catalog.to_regclass('nexus_private.attendance_undo_log') is null then
  raise exception 'Staging marker missing. Stop: do not run in production.';
 end if;
end;
$guard$;
create table if not exists nexus_private.online_school_settings_v1(
 singleton boolean primary key default true check(singleton),
 revision bigint not null default 0,
 school_name text not null default 'NEXUS AI' check(pg_catalog.char_length(school_name) between 1 and 120),
 school_address text not null default '' check(pg_catalog.char_length(school_address)<=300),
 school_contact text not null default '' check(pg_catalog.char_length(school_contact)<=120),
 academic_session text not null default '' check(pg_catalog.char_length(academic_session)<=40),
 start_time text not null default '' check(start_time='' or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 late_grace integer not null default 0 check(late_grace between 0 and 120),
 logo text not null default '' check(pg_catalog.char_length(logo)<=150000 and (logo='' or logo ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$')),
 updated_at timestamptz not null default pg_catalog.clock_timestamp()
);
alter table nexus_private.online_school_settings_v1 enable row level security;
revoke all on nexus_private.online_school_settings_v1 from public,anon,authenticated;
insert into nexus_private.online_school_settings_v1(singleton) values(true) on conflict(singleton) do nothing;
create or replace function public.nexus_online_settings_read_v1() returns jsonb language plpgsql security definer set search_path to '' as $$
declare actor_role text; payload jsonb;
begin
 select p.role into strict actor_role from public.nexus_profiles p where p.auth_user_id=auth.uid() and p.status='active';
 if coalesce(actor_role,'') not in ('admin','teacher','student','parent') then raise exception 'Active account required' using errcode='42501';end if;
 select pg_catalog.to_jsonb(s)-'singleton' into payload from nexus_private.online_school_settings_v1 s where singleton=true;
 return payload;
exception when no_data_found or too_many_rows then raise exception 'Active account required' using errcode='42501';
end;
$$;
create or replace function public.nexus_online_settings_save_v1(p_revision bigint,p_school_name text,p_school_address text,p_school_contact text,p_academic_session text,p_start_time text,p_late_grace integer,p_logo text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare actor_role text; payload jsonb;
begin
 select p.role into strict actor_role from public.nexus_profiles p where p.auth_user_id=auth.uid() and p.status='active';
 if actor_role is distinct from 'admin' then raise exception 'Admin access required' using errcode='42501';end if;
 update nexus_private.online_school_settings_v1
 set school_name=pg_catalog.btrim(p_school_name),school_address=pg_catalog.btrim(p_school_address),
 school_contact=pg_catalog.btrim(p_school_contact),academic_session=pg_catalog.btrim(p_academic_session),
 start_time=p_start_time,late_grace=p_late_grace,logo=p_logo,revision=revision+1,updated_at=pg_catalog.clock_timestamp()
 where singleton=true and revision=p_revision
 returning pg_catalog.to_jsonb(online_school_settings_v1)-'singleton' into payload;
 if not found then raise exception 'Settings changed. Refresh before saving.' using errcode='40001';end if;
 return payload;
exception when no_data_found or too_many_rows then raise exception 'Admin access required' using errcode='42501';
end;
$$;
revoke all on function public.nexus_online_settings_read_v1() from public,anon,authenticated;
grant execute on function public.nexus_online_settings_read_v1() to authenticated;
revoke all on function public.nexus_online_settings_save_v1(bigint,text,text,text,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.nexus_online_settings_save_v1(bigint,text,text,text,text,text,integer,text) to authenticated;
notify pgrst,'reload schema';
commit;
