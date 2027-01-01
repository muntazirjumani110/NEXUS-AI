-- Staging-only: undo ONE current-day test entry, preserve original audit and correct its in-app alert.
begin;
create table if not exists nexus_private.attendance_undo_log(
 attendance_id uuid primary key,student_id uuid not null,original_record jsonb not null,undone_by uuid not null,undone_at timestamptz not null default clock_timestamp(),reason text not null,notification_count integer not null default 0
);
alter table nexus_private.attendance_undo_log enable row level security;
revoke all on nexus_private.attendance_undo_log from public,anon,authenticated;
create or replace function public.nexus_undo_test_attendance(p_attendance_id uuid,p_confirmed boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; actor_role text; r public.nexus_attendance%rowtype; student_name text; corrected integer;
begin
 a:=nexus_private.qr_card_staff();
 if p_confirmed is distinct from true or p_attendance_id is null then raise exception 'Explicit test undo confirmation required' using errcode='22023';end if;
 select role into actor_role from public.nexus_profiles where id=a;
 select * into r from public.nexus_attendance where id=p_attendance_id for update;
 if not found then raise exception 'Attendance record no longer exists; refresh' using errcode='22023';end if;
 perform nexus_private.qr_card_scope(a,r.student_id);
 if r.attendance_date<>pg_catalog.timezone('Asia/Karachi',pg_catalog.clock_timestamp())::date or r.legacy_id is not null then raise exception 'Only today''s online test attendance can be undone' using errcode='42501';end if;
 if actor_role='teacher' and r.recorded_by is distinct from a then raise exception 'Teachers may undo only their own attendance entry' using errcode='42501';end if;
 select name into student_name from public.nexus_profiles where id=r.student_id;
 insert into nexus_private.attendance_undo_log(attendance_id,student_id,original_record,undone_by,reason) values(r.id,r.student_id,pg_catalog.to_jsonb(r),a,'Staging test repeat');
 update public.nexus_notifications set kind='announcement',message=pg_catalog.format('%s: attendance previously marked %s on %s was undone by staff. Check current attendance history.',student_name,pg_catalog.upper(r.status),r.attendance_date),read_at=null,created_at=pg_catalog.clock_timestamp() where student_id=r.student_id and event_key='parent-attendance:'||r.id::text;
 get diagnostics corrected=row_count;
 update nexus_private.attendance_undo_log set notification_count=corrected where attendance_id=r.id;
 insert into public.nexus_audit_events(actor_id,event_type,subject_id,detail) values(a,'attendance_undone',r.student_id,pg_catalog.format('Test undo: %s, %s, %s, record %s',r.attendance_date,r.status,r.method,r.id));
 delete from public.nexus_attendance where id=r.id;
 return pg_catalog.jsonb_build_object('status','undone','attendance_id',r.id,'date',r.attendance_date,'method',r.method);
end;$$;
revoke all on function public.nexus_undo_test_attendance(uuid,boolean) from public,anon,authenticated;
grant execute on function public.nexus_undo_test_attendance(uuid,boolean) to authenticated;
create or replace function public.nexus_test_attendance_undo_eligibility(p_date date) returns jsonb language plpgsql security definer set search_path to '' as $$
declare actor_id uuid; actor_role text; actor_class uuid;
begin
 actor_id:=nexus_private.qr_card_staff();select role,class_id into actor_role,actor_class from public.nexus_profiles where id=actor_id;
 if p_date is distinct from pg_catalog.timezone('Asia/Karachi',pg_catalog.clock_timestamp())::date then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(q.id) from (select a.id from public.nexus_attendance a join public.nexus_profiles s on s.id=a.student_id where a.attendance_date=p_date and a.legacy_id is null and s.role='student' and s.status='active' and s.class_id is not null and (actor_role='admin' or (actor_role='teacher' and s.class_id=actor_class and a.recorded_by=actor_id)) order by a.id limit 10000) q),'[]'::jsonb);
end;$$;
revoke all on function public.nexus_test_attendance_undo_eligibility(date) from public,anon,authenticated;
grant execute on function public.nexus_test_attendance_undo_eligibility(date) to authenticated;
notify pgrst,'reload schema';commit;
