-- NEXUS-AI-STAGING ONLY, Supabase project iqmvemekkdwrelruiidx.
-- Additive security reporting. Existing QR/face attendance and audit routines remain unchanged.
begin;
do $guard$
begin
 if pg_catalog.to_regprocedure('public.nexus_undo_test_attendance(uuid,boolean)') is null
 or pg_catalog.to_regclass('nexus_private.online_school_settings_v1') is null
 or pg_catalog.to_regprocedure('public.nexus_qr_card_preview(text)') is null
 or pg_catalog.to_regprocedure('public.nexus_qr_card_confirm(text)') is null
 or pg_catalog.to_regprocedure('public.nexus_record_reviewed_face_attendance(uuid,text,boolean)') is null
 or pg_catalog.to_regclass('public.nexus_audit_events') is null then
 raise exception 'Required staging functions missing; stop without changes.';
 end if;
end;
$guard$;
create table if not exists nexus_private.security_events_v1(
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 subject_id uuid,
 kind text not null check(kind in ('duplicate_attendance','qr_unavailable','qr_access_denied','staff_camera_review')),
 source text not null check(source in ('QR preview','QR confirmation','Face Classic','Face Walk-through','Staff report')),
 event_key text not null unique,
 created_at timestamptz not null default pg_catalog.clock_timestamp(),
 resolved_at timestamptz,
 resolved_by uuid
);
alter table nexus_private.security_events_v1 enable row level security;
revoke all on nexus_private.security_events_v1 from public,anon,authenticated;
-- Only the existing verified staff roles may use the new functions.
create or replace function nexus_private.security_visible_v1(p_actor uuid,p_subject uuid,p_event_actor uuid) returns boolean language sql stable security definer set search_path to '' as $$
 select exists (
  select 1 from public.nexus_profiles a where a.id=p_actor and a.auth_user_id=auth.uid() and a.status='active'
  and (a.role='admin' or (a.role='teacher' and ((p_subject is null and p_event_actor=a.id) or
   exists(select 1 from public.nexus_profiles s where s.id=p_subject and s.role='student' and s.class_id=a.class_id and a.class_id is not null))))
 );
$$;
revoke all on function nexus_private.security_visible_v1(uuid,uuid,uuid) from public,anon,authenticated;
create or replace function nexus_private.security_add_v1(p_actor uuid,p_subject uuid,p_kind text,p_source text) returns void language plpgsql security definer set search_path to '' as $$
begin
 -- No QR contents, face data, IPs, confidence or secrets are stored.
 if not nexus_private.security_visible_v1(p_actor,p_subject,p_actor) then return;end if;
 insert into nexus_private.security_events_v1(actor_id,subject_id,kind,source,event_key)
 values(p_actor,p_subject,p_kind,p_source,p_actor::text||':'||coalesce(p_subject::text,'none')||':'||p_kind||':'||p_source||':'||pg_catalog.floor(extract(epoch from pg_catalog.clock_timestamp())/30)::text)
 on conflict(event_key) do nothing;
exception when others then
 raise warning 'Security event could not be recorded; original attendance response preserved';
end;
$$;
revoke all on function nexus_private.security_add_v1(uuid,uuid,text,text) from public,anon,authenticated;
-- Wrap the existing preview rather than reimplementing token or class verification.
-- Rejections remain rejected; only the safe status is returned so the event can commit.
create or replace function public.nexus_security_qr_preview_v1(p_token text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; sid uuid; r jsonb;
begin
 a:=nexus_private.qr_card_staff();
 begin
  r:=public.nexus_qr_card_preview(p_token);
 exception when invalid_parameter_value then
  perform nexus_private.security_add_v1(a,null,'qr_unavailable','QR preview');
  return pg_catalog.jsonb_build_object('security_error','qr_unavailable');
 when insufficient_privilege then
  perform nexus_private.security_add_v1(a,null,'qr_access_denied','QR preview');
  return pg_catalog.jsonb_build_object('security_error','qr_access_denied');
 end;
 if r->>'existing_status' is not null then
  select student_id into sid from nexus_private.qr_permanent_cards where card_token=p_token;
  if sid is not null then perform nexus_private.security_add_v1(a,sid,'duplicate_attendance','QR preview');end if;
 end if;
 return r;
end;
$$;
create or replace function public.nexus_security_qr_confirm_v1(p_token text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; sid uuid; r jsonb;
begin
 a:=nexus_private.qr_card_staff();
 begin
  r:=public.nexus_qr_card_confirm(p_token);
 exception when invalid_parameter_value then
  perform nexus_private.security_add_v1(a,null,'qr_unavailable','QR confirmation');
  return pg_catalog.jsonb_build_object('security_error','qr_unavailable');
 when insufficient_privilege then
  perform nexus_private.security_add_v1(a,null,'qr_access_denied','QR confirmation');
  return pg_catalog.jsonb_build_object('security_error','qr_access_denied');
 end;
 if r->>'outcome'='duplicate' then
  select student_id into sid from nexus_private.qr_permanent_cards where card_token=p_token;
  if sid is not null then perform nexus_private.security_add_v1(a,sid,'duplicate_attendance','QR confirmation');end if;
 end if;
 return r;
end;
$$;
-- Human-confirmation gate remains in the original function; no biometric processing added.
create or replace function public.nexus_security_face_save_v1(p_student_id uuid,p_mode text,p_confirmed boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; r jsonb;
begin
 a:=nexus_private.qr_card_staff();
 r:=public.nexus_record_reviewed_face_attendance(p_student_id,p_mode,p_confirmed);
 if r->>'outcome'='duplicate' then
  perform nexus_private.security_add_v1(a,p_student_id,'duplicate_attendance',case p_mode when 'classic' then 'Face Classic' else 'Face Walk-through' end);
 end if;
 return r;
end;
$$;
-- Anonymous, explicitly staff-reported camera quality issue; never claims identity or spoof detection.
create or replace function public.nexus_security_staff_report_v1() returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid;
begin
 a:=nexus_private.qr_card_staff();
 perform nexus_private.security_add_v1(a,null,'staff_camera_review','Staff report');
 if not exists(select 1 from nexus_private.security_events_v1 where actor_id=a and kind='staff_camera_review' and created_at>pg_catalog.clock_timestamp()-interval '1 minute') then raise exception 'Report could not be recorded';end if;
 return pg_catalog.jsonb_build_object('status','recorded');
end;
$$;
create or replace function public.nexus_security_center_v1() returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; alerts jsonb; audit_rows jsonb; attendance_rows jsonb; pending_count bigint; resolved_count bigint; event_count bigint;
begin
 a:=nexus_private.qr_card_staff();
 select count(*),count(*) filter(where e.resolved_at is null),count(*) filter(where e.resolved_at is not null) into event_count,pending_count,resolved_count
 from nexus_private.security_events_v1 e where nexus_private.security_visible_v1(a,e.subject_id,e.actor_id);
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(q) order by q.created_at desc),'[]'::jsonb) into alerts
 from (select e.id::text as event_id,e.kind,e.source,e.created_at,e.resolved_at,coalesce(s.name,'') as student_name,coalesce(c.code,'') as class_code,coalesce(actor.name,'') as actor_name,coalesce(reviewer.name,'') as reviewer_name
 from nexus_private.security_events_v1 e left join public.nexus_profiles s on s.id=e.subject_id left join public.nexus_classes c on c.id=s.class_id left join public.nexus_profiles actor on actor.id=e.actor_id left join public.nexus_profiles reviewer on reviewer.id=e.resolved_by
 where nexus_private.security_visible_v1(a,e.subject_id,e.actor_id)
 order by (e.resolved_at is null) desc,e.created_at desc,e.id desc limit 100) q;
 -- Only categorical audit metadata; omit original detail and any raw payload.
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(q)),'[]'::jsonb) into audit_rows
 from (select e.event_type::text as event_type,coalesce(pg_catalog.to_jsonb(e)->>'created_at',pg_catalog.to_jsonb(e)->>'occurred_at',pg_catalog.to_jsonb(e)->>'event_at','') as event_time,
 coalesce(actor.name,'') as actor_name,coalesce(s.name,'') as subject_name
 from public.nexus_audit_events e left join public.nexus_profiles actor on actor.id=e.actor_id left join public.nexus_profiles s on s.id=e.subject_id
 where e.event_type::text ~ '^[a-zA-Z_][a-zA-Z0-9_]{0,63}$' and nexus_private.security_visible_v1(a,e.subject_id,e.actor_id)
 order by coalesce(pg_catalog.to_jsonb(e)->>'created_at',pg_catalog.to_jsonb(e)->>'occurred_at',pg_catalog.to_jsonb(e)->>'event_at','') desc limit 100) q;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(q) order by q.recorded_at desc),'[]'::jsonb) into attendance_rows
 from (select s.name as student_name,c.code as class_code,t.attendance_date,t.status,t.method,t.recorded_at,coalesce(actor.name,'') as actor_name
 from public.nexus_attendance t join public.nexus_profiles s on s.id=t.student_id left join public.nexus_classes c on c.id=s.class_id left join public.nexus_profiles actor on actor.id=t.recorded_by
 where nexus_private.security_visible_v1(a,t.student_id,t.recorded_by) order by t.recorded_at desc limit 100) q;
 return pg_catalog.jsonb_build_object('alerts',alerts,'audit',audit_rows,'attendance',attendance_rows,'total',event_count,'pending',pending_count,'resolved',resolved_count);
end;
$$;
create or replace function public.nexus_security_resolve_v1(p_event_id bigint) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; existing nexus_private.security_events_v1%rowtype;
begin
 a:=nexus_private.qr_card_staff();
 select * into existing from nexus_private.security_events_v1 where id=p_event_id for update;
 if not found or not nexus_private.security_visible_v1(a,existing.subject_id,existing.actor_id) then raise exception 'Event unavailable' using errcode='42501';end if;
 if existing.resolved_at is null then
  update nexus_private.security_events_v1 set resolved_at=pg_catalog.clock_timestamp(),resolved_by=a where id=p_event_id;
 end if;
 return pg_catalog.jsonb_build_object('status','resolved','event_id',p_event_id::text);
end;
$$;
revoke all on function public.nexus_security_qr_preview_v1(text),public.nexus_security_qr_confirm_v1(text),public.nexus_security_face_save_v1(uuid,text,boolean),public.nexus_security_staff_report_v1(),public.nexus_security_center_v1(),public.nexus_security_resolve_v1(bigint) from public,anon,authenticated;
grant execute on function public.nexus_security_qr_preview_v1(text),public.nexus_security_qr_confirm_v1(text),public.nexus_security_face_save_v1(uuid,text,boolean),public.nexus_security_staff_report_v1(),public.nexus_security_center_v1(),public.nexus_security_resolve_v1(bigint) to authenticated;
notify pgrst,'reload schema';
commit;
