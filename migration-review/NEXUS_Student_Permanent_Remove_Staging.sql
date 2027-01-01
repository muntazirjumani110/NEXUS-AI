-- NEXUS-AI-STAGING ONLY: iqmvemekkdwrelruiidx.
-- This migration installs an Admin-only, two-step deletion capability.
-- RUNNING THIS FILE DOES NOT DELETE ANY STUDENT.
begin;
do $stage$
begin
 if pg_catalog.to_regclass('nexus_private.online_school_settings_v1') is null
 or pg_catalog.to_regclass('nexus_private.security_events_v1') is null
 or pg_catalog.to_regprocedure('public.nexus_undo_test_attendance(uuid,boolean)') is null then
  raise exception 'Required staging markers missing; stop.';
 end if;
 if not has_table_privilege(current_user,'auth.users','DELETE') or not has_table_privilege(current_user,'auth.sessions','SELECT') then
  raise exception 'Database owner cannot safely remove Auth accounts; stop.';
 end if;
end;
$stage$;
create table if not exists nexus_private.student_delete_challenges_v1(
 token uuid primary key default pg_catalog.gen_random_uuid(),
 admin_id uuid not null, admin_session_id uuid not null, student_id uuid not null,
 roll_number text not null, expires_at timestamptz not null, record_counts jsonb not null
);
create table if not exists nexus_private.student_delete_receipts_v1(
 id bigint generated always as identity primary key, admin_id uuid not null,
 deleted_at timestamptz not null default pg_catalog.clock_timestamp(),
 record_counts jsonb not null
);
alter table nexus_private.student_delete_challenges_v1 enable row level security;
alter table nexus_private.student_delete_receipts_v1 enable row level security;
revoke all on nexus_private.student_delete_challenges_v1,nexus_private.student_delete_receipts_v1 from public,anon,authenticated;
-- A new student-related table or unrecognized cross-role relationship must
-- be reviewed before exposing deletion. Never delete objects in storage via SQL.
create or replace function nexus_private.student_delete_admin_v1() returns uuid language plpgsql security definer set search_path to '' as $$
declare a uuid; sid text;
begin
 if auth.uid() is null then raise exception 'Admin sign-in required' using errcode='42501';end if;
 select p.id into strict a from public.nexus_profiles p where p.auth_user_id=auth.uid() and p.role='admin' and p.status='active';
 sid:=auth.jwt()->>'session_id';
 if sid is null or sid !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
 or not exists(select 1 from auth.sessions s where s.id::text=sid and s.user_id=auth.uid()) then
  raise exception 'Active Admin session required; sign in again' using errcode='42501';
 end if;
 return a;
exception when no_data_found or too_many_rows then raise exception 'Admin access required' using errcode='42501';
end;
$$;
revoke all on function nexus_private.student_delete_admin_v1() from public,anon,authenticated;
create or replace function nexus_private.student_delete_guard_v1(p_id uuid,p_auth uuid,p_roll text) returns void language plpgsql security definer set search_path to '' as $$
begin
 if exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
 where c.relkind in ('r','p') and (n.nspname='nexus_private' or (n.nspname='public' and left(c.relname,6)='nexus_'))
 and n.nspname||'.'||c.relname not in (
 'nexus_private.attendance_undo_log','nexus_private.face_admin_guardian_permissions','nexus_private.face_enrollments',
 'nexus_private.face_guardian_consents','nexus_private.face_templates','nexus_private.online_school_settings_v1',
 'nexus_private.qr_permanent_cards','nexus_private.security_events_v1','nexus_private.student_card_photos',
 'nexus_private.student_delete_challenges_v1','nexus_private.student_delete_receipts_v1',
 'public.nexus_answer_keys','public.nexus_attendance','public.nexus_audit_events','public.nexus_classes',
 'public.nexus_exam_attempt_answers','public.nexus_exam_attempts','public.nexus_exams','public.nexus_notifications',
 'public.nexus_parent_applications','public.nexus_parent_students','public.nexus_profiles','public.nexus_questions',
 'public.nexus_results','public.nexus_roll_counters','public.nexus_student_details','public.nexus_teacher_invites'
 )) then raise exception 'New application tables require a fresh deletion audit' using errcode='55000';end if;
 if (select count(*) from pg_catalog.pg_constraint f
  join pg_catalog.pg_class src on src.oid=f.conrelid join pg_catalog.pg_namespace sn on sn.oid=src.relnamespace
  join pg_catalog.pg_class dst on dst.oid=f.confrelid join pg_catalog.pg_namespace dn on dn.oid=dst.relnamespace
  where f.contype='f' and ((sn.nspname='nexus_private' or (sn.nspname='public' and left(src.relname,6)='nexus_')) or (dn.nspname='nexus_private' or (dn.nspname='public' and left(dst.relname,6)='nexus_'))))<>37
 or exists(select 1 from pg_catalog.pg_constraint f
  join pg_catalog.pg_class src on src.oid=f.conrelid join pg_catalog.pg_namespace sn on sn.oid=src.relnamespace
  join pg_catalog.pg_class dst on dst.oid=f.confrelid join pg_catalog.pg_namespace dn on dn.oid=dst.relnamespace
  left join pg_catalog.pg_attribute sc on sc.attrelid=f.conrelid and sc.attnum=f.conkey[1]
  left join pg_catalog.pg_attribute dc on dc.attrelid=f.confrelid and dc.attnum=f.confkey[1]
  where f.contype='f' and ((sn.nspname='nexus_private' or (sn.nspname='public' and left(src.relname,6)='nexus_')) or (dn.nspname='nexus_private' or (dn.nspname='public' and left(dst.relname,6)='nexus_')))
  and (pg_catalog.array_length(f.conkey,1)<>1 or sn.nspname||'.'||src.relname||'|'||sc.attname||'|'||dn.nspname||'.'||dst.relname||'|'||dc.attname||'|'||f.confdeltype::text not in (
   'public.nexus_profiles|auth_user_id|auth.users|id|n',
   'public.nexus_profiles|class_id|public.nexus_classes|id|r',
   'public.nexus_parent_students|parent_id|public.nexus_profiles|id|r',
   'public.nexus_parent_students|student_id|public.nexus_profiles|id|r',
   'public.nexus_roll_counters|class_id|public.nexus_classes|id|r',
   'public.nexus_attendance|student_id|public.nexus_profiles|id|r',
   'public.nexus_attendance|recorded_by|public.nexus_profiles|id|r',
   'public.nexus_exams|class_id|public.nexus_classes|id|r',
   'public.nexus_exams|created_by|public.nexus_profiles|id|r',
   'public.nexus_teacher_invites|class_id|public.nexus_classes|id|a',
   'public.nexus_teacher_invites|invited_by|public.nexus_profiles|id|a',
   'public.nexus_teacher_invites|claimed_profile_id|public.nexus_profiles|id|a',
   'nexus_private.face_templates|student_id|nexus_private.face_enrollments|student_id|c',
   'public.nexus_questions|exam_id|public.nexus_exams|id|r',
   'public.nexus_answer_keys|question_id|public.nexus_questions|id|r',
   'public.nexus_results|exam_id|public.nexus_exams|id|r',
   'public.nexus_results|student_id|public.nexus_profiles|id|r',
   'public.nexus_notifications|recipient_id|public.nexus_profiles|id|r',
   'public.nexus_notifications|student_id|public.nexus_profiles|id|r',
   'public.nexus_audit_events|actor_id|public.nexus_profiles|id|r',
   'public.nexus_audit_events|subject_id|public.nexus_profiles|id|r',
   'nexus_private.qr_permanent_cards|student_id|public.nexus_profiles|id|c',
   'public.nexus_student_details|student_id|public.nexus_profiles|id|r',
   'public.nexus_parent_applications|parent_id|public.nexus_profiles|id|a',
   'public.nexus_parent_applications|decided_by|public.nexus_profiles|id|a',
   'public.nexus_parent_applications|approved_student_id|public.nexus_profiles|id|a',
   'public.nexus_exam_attempts|exam_id|public.nexus_exams|id|r',
   'public.nexus_exam_attempts|student_id|public.nexus_profiles|id|r',
   'public.nexus_exam_attempt_answers|attempt_id|public.nexus_exam_attempts|id|r',
   'public.nexus_exam_attempt_answers|question_id|public.nexus_questions|id|r',
   'nexus_private.student_card_photos|student_id|public.nexus_profiles|id|c',
   'nexus_private.face_enrollments|student_id|public.nexus_profiles|id|c',
   'nexus_private.face_enrollments|verified_by|public.nexus_profiles|id|n',
   'nexus_private.face_guardian_consents|student_id|public.nexus_profiles|id|c',
   'nexus_private.face_guardian_consents|parent_id|public.nexus_profiles|id|c',
   'nexus_private.face_admin_guardian_permissions|student_id|public.nexus_profiles|id|c',
   'nexus_private.face_admin_guardian_permissions|verified_by|public.nexus_profiles|id|r'
  ))) then raise exception 'Database links changed; repeat dependency audit' using errcode='55000';end if;
 if exists(select 1 from pg_catalog.pg_constraint f join pg_catalog.pg_class c on c.oid=f.conrelid join pg_catalog.pg_namespace n on n.oid=c.relnamespace where f.contype='f' and f.confrelid='auth.users'::regclass and n.nspname<>'auth' and f.conrelid<>'public.nexus_profiles'::regclass) then raise exception 'Auth is shared with an unreviewed table; stop' using errcode='55000';end if;
 if exists(select 1 from public.nexus_student_details where student_id=p_id and nullif(pg_catalog.btrim(photo_path),'') is not null)
 or (p_auth is not null and exists(select 1 from storage.objects o where coalesce(pg_catalog.to_jsonb(o)->>'owner_id',pg_catalog.to_jsonb(o)->>'owner')=p_auth::text)) then
  raise exception 'Object Storage files require a separate authorized Storage API cleanup. Nothing deleted.' using errcode='55000';
 end if;
 -- These references would affect another person or staff record, so fail closed.
 if exists(select 1 from public.nexus_attendance where recorded_by=p_id and student_id<>p_id)
 or exists(select 1 from public.nexus_exams where created_by=p_id)
 or exists(select 1 from public.nexus_teacher_invites where invited_by=p_id or claimed_profile_id=p_id)
 or exists(select 1 from public.nexus_parent_students where parent_id=p_id)
 or exists(select 1 from public.nexus_parent_applications where parent_id=p_id or decided_by=p_id)
 or exists(select 1 from public.nexus_parent_applications where claimed_roll=p_roll and approved_student_id is not null and approved_student_id<>p_id)
 or exists(select 1 from nexus_private.face_guardian_consents where parent_id=p_id and student_id<>p_id)
 or exists(select 1 from nexus_private.face_admin_guardian_permissions where verified_by=p_id and student_id<>p_id)
 or exists(select 1 from nexus_private.face_enrollments where verified_by=p_id and student_id<>p_id)
 or exists(select 1 from nexus_private.attendance_undo_log where undone_by=p_id and student_id<>p_id)
 or exists(select 1 from nexus_private.security_events_v1 where (actor_id=p_id or resolved_by=p_id) and subject_id is not null and subject_id<>p_id)
 or exists(select 1 from public.nexus_audit_events where actor_id=p_id and subject_id is not null and subject_id<>p_id)
 then raise exception 'Unexpected cross-account references require Admin review; nothing deleted.' using errcode='55000';end if;
end;
$$;
revoke all on function nexus_private.student_delete_guard_v1(uuid,uuid,text) from public,anon,authenticated;
create or replace function nexus_private.student_delete_counts_v1(p_id uuid,p_roll text) returns jsonb language sql security definer set search_path to '' as $$
 select pg_catalog.jsonb_build_object(
 'attendance',(select count(*) from public.nexus_attendance where student_id=p_id),
 'results',(select count(*) from public.nexus_results where student_id=p_id),
 'attempts',(select count(*) from public.nexus_exam_attempts where student_id=p_id),
 'answers',(select count(*) from public.nexus_exam_attempt_answers a join public.nexus_exam_attempts t on a.attempt_id=t.id where t.student_id=p_id),
 'face_enrollments',(select count(*) from nexus_private.face_enrollments where student_id=p_id),
 'face_templates',(select count(*) from nexus_private.face_templates where student_id=p_id),
 'photos',(select count(*) from nexus_private.student_card_photos where student_id=p_id),
 'qr_cards',(select count(*) from nexus_private.qr_permanent_cards where student_id=p_id),
 'parent_links',(select count(*) from public.nexus_parent_students where student_id=p_id),
 'parent_applications',(select count(*) from public.nexus_parent_applications where approved_student_id=p_id or (approved_student_id is null and claimed_roll=p_roll)),
 'notifications',(select count(*) from public.nexus_notifications where student_id=p_id or recipient_id=p_id),
 'undo_logs',(select count(*) from nexus_private.attendance_undo_log where student_id=p_id),
 'security_events',(select count(*) from nexus_private.security_events_v1 where subject_id=p_id or actor_id=p_id or resolved_by=p_id),
 'audit_events',(select count(*) from public.nexus_audit_events where subject_id=p_id or actor_id=p_id));
$$;
revoke all on function nexus_private.student_delete_counts_v1(uuid,text) from public,anon,authenticated;
create or replace function public.nexus_admin_student_delete_preview_v1(p_student_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; r public.nexus_profiles%rowtype; token_id uuid; expiry timestamptz; counts jsonb;
begin
 a:=nexus_private.student_delete_admin_v1();
 select * into r from public.nexus_profiles where id=p_student_id and role='student' and status in ('active','disabled');
 if not found or nullif(r.roll_number,'') is null then raise exception 'Approved or archived student required' using errcode='22023';end if;
 perform nexus_private.student_delete_guard_v1(r.id,r.auth_user_id,r.roll_number);
 delete from nexus_private.student_delete_challenges_v1 where expires_at<=pg_catalog.clock_timestamp() or (admin_id=a and student_id=r.id);
 expiry:=pg_catalog.clock_timestamp()+interval '5 minutes';
 counts:=nexus_private.student_delete_counts_v1(r.id,r.roll_number);
 insert into nexus_private.student_delete_challenges_v1(admin_id,admin_session_id,student_id,roll_number,expires_at,record_counts)
 values(a,(auth.jwt()->>'session_id')::uuid,r.id,r.roll_number,expiry,counts) returning token into token_id;
 return pg_catalog.jsonb_build_object('status','confirmation_required','student_id',r.id,'student_name',r.name,'roll_number',r.roll_number,'token',token_id,'expires_at',expiry,'counts',counts);
end;
$$;
create or replace function public.nexus_admin_student_permanent_delete_v1(p_student_id uuid,p_token uuid,p_typed_roll text,p_confirmed boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; r public.nexus_profiles%rowtype; c nexus_private.student_delete_challenges_v1%rowtype; counts jsonb; affected integer; auth_removed boolean:=false;
begin
 a:=nexus_private.student_delete_admin_v1();
 if p_confirmed is distinct from true or p_token is null or p_student_id is null or p_typed_roll is null then
 raise exception 'Explicit confirmation required' using errcode='22023';end if;
 select * into c from nexus_private.student_delete_challenges_v1 where token=p_token and student_id=p_student_id and admin_id=a and admin_session_id=(auth.jwt()->>'session_id')::uuid and expires_at>pg_catalog.clock_timestamp() for update;
 if not found or p_typed_roll<>c.roll_number then raise exception 'Confirmation mismatch or expired; nothing deleted' using errcode='22023';end if;
 select * into r from public.nexus_profiles where id=p_student_id and role='student' and status in ('active','disabled') for update;
 if not found or r.roll_number is distinct from c.roll_number or r.id=a then raise exception 'Student changed; refresh' using errcode='22023';end if;
 -- Acquire the selected Auth user row before checking owned files.
 if r.auth_user_id is not null then
  perform 1 from auth.users where id=r.auth_user_id for update;
  if not found then raise exception 'Auth relationship changed; refresh' using errcode='55000';end if;
 end if;
 perform nexus_private.student_delete_guard_v1(r.id,r.auth_user_id,r.roll_number);
 counts:=nexus_private.student_delete_counts_v1(r.id,r.roll_number);
 if counts is distinct from c.record_counts then raise exception 'Student records changed after review; preview again' using errcode='22023';end if;
 -- Every destructive statement uses the selected UUID; shared parents, classes,
 -- exams, answer keys, school configuration and roll counters are retained.
 delete from public.nexus_exam_attempt_answers where attempt_id in (select id from public.nexus_exam_attempts where student_id=r.id);
 delete from public.nexus_exam_attempts where student_id=r.id;
 delete from public.nexus_results where student_id=r.id;
 delete from public.nexus_attendance where student_id=r.id;
 delete from public.nexus_notifications where student_id=r.id or recipient_id=r.id;
 delete from public.nexus_parent_applications where approved_student_id=r.id or (approved_student_id is null and claimed_roll=r.roll_number);
 delete from public.nexus_parent_students where student_id=r.id;
 delete from nexus_private.face_templates where student_id=r.id;
 delete from nexus_private.face_enrollments where student_id=r.id;
 delete from nexus_private.face_guardian_consents where student_id=r.id;
 delete from nexus_private.face_admin_guardian_permissions where student_id=r.id;
 delete from nexus_private.qr_permanent_cards where student_id=r.id;
 delete from nexus_private.student_card_photos where student_id=r.id;
 delete from public.nexus_student_details where student_id=r.id;
 delete from nexus_private.attendance_undo_log where student_id=r.id;
 delete from nexus_private.security_events_v1 where subject_id=r.id or actor_id=r.id or resolved_by=r.id;
 delete from public.nexus_audit_events where subject_id=r.id or actor_id=r.id;
 delete from nexus_private.student_delete_challenges_v1 where student_id=r.id;
 -- Delete one student profile, then the exclusively linked Auth identity.
 delete from public.nexus_profiles where id=r.id and role='student';
 get diagnostics affected=row_count;
 if affected<>1 then raise exception 'Student deletion not verified; transaction rolled back';end if;
 if r.auth_user_id is not null then
  delete from auth.users where id=r.auth_user_id and not exists(select 1 from public.nexus_profiles where auth_user_id=r.auth_user_id);
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'Auth deletion not verified; transaction rolled back';end if;
  auth_removed:=true;
 end if;
 if exists(select 1 from public.nexus_profiles where id=r.id or roll_number=r.roll_number)
 or exists(select 1 from auth.users where id=r.auth_user_id)
 or exists(select 1 from public.nexus_student_details where student_id=r.id)
 or exists(select 1 from public.nexus_attendance where student_id=r.id)
 or exists(select 1 from public.nexus_results where student_id=r.id)
 or exists(select 1 from public.nexus_exam_attempts where student_id=r.id)
 or exists(select 1 from nexus_private.face_enrollments where student_id=r.id)
 or exists(select 1 from nexus_private.face_templates where student_id=r.id)
 or exists(select 1 from nexus_private.student_card_photos where student_id=r.id)
 or exists(select 1 from nexus_private.qr_permanent_cards where student_id=r.id)
 or exists(select 1 from public.nexus_parent_students where student_id=r.id)
 or exists(select 1 from public.nexus_notifications where student_id=r.id or recipient_id=r.id)
 or exists(select 1 from nexus_private.attendance_undo_log where student_id=r.id)
 or exists(select 1 from nexus_private.security_events_v1 where subject_id=r.id or actor_id=r.id or resolved_by=r.id)
 then raise exception 'Student records remain; transaction rolled back';end if;
 -- A minimal audit receipt records the action and counts, not student name, ID or roll.
 insert into nexus_private.student_delete_receipts_v1(admin_id,record_counts) values(a,counts);
 return pg_catalog.jsonb_build_object('status','deleted','student_id',r.id,'login_removed',auth_removed,'counts',counts);
end;
$$;
revoke all on function public.nexus_admin_student_delete_preview_v1(uuid),public.nexus_admin_student_permanent_delete_v1(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.nexus_admin_student_delete_preview_v1(uuid),public.nexus_admin_student_permanent_delete_v1(uuid,uuid,text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
