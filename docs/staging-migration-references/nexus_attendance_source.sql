-- Staging migration: retain one attendance record and report the original source on duplicates.
-- Staff-confirmed Face source indicates the UI path and independent human confirmation, not AI identity proof.
begin;
create or replace function nexus_private.attendance_save_result(p_student uuid,p_date date,p_new_id uuid,p_method text) returns jsonb language plpgsql set search_path to '' as $$
declare old_method text; old_status text;
begin
 if p_new_id is not null then return pg_catalog.jsonb_build_object('outcome','saved','id',p_new_id,'date',p_date,'method',p_method);end if;
 select method,status into old_method,old_status from public.nexus_attendance where student_id=p_student and attendance_date=p_date;
 return pg_catalog.jsonb_build_object('outcome','duplicate','id',null,'date',p_date,'existing_method',old_method,'existing_status',old_status);
end;$$;
revoke all on function nexus_private.attendance_save_result(uuid,date,uuid,text) from public,anon,authenticated;
create or replace function public.nexus_qr_card_preview(p_token text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; sid uuid; s public.nexus_profiles%rowtype; class_code text; school_day date; existing_status text; existing_method text;
begin
 a:=nexus_private.qr_card_staff(); if p_token is null or length(p_token)<>64 or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Invalid QR card' using errcode='22023';end if;
 select student_id into sid from nexus_private.qr_permanent_cards where card_token=p_token;
 if sid is null then raise exception 'QR card unavailable' using errcode='22023';end if;
 perform nexus_private.qr_card_scope(a,sid);select * into s from public.nexus_profiles where id=sid;select code into class_code from public.nexus_classes where id=s.class_id;
 school_day:=pg_catalog.timezone('Asia/Karachi',pg_catalog.clock_timestamp())::date;
 select status,method into existing_status,existing_method from public.nexus_attendance where student_id=sid and attendance_date=school_day;
 return pg_catalog.jsonb_build_object('student_name',s.name,'roll_number',s.roll_number,'class_code',class_code,'date',school_day,'existing_status',existing_status,'existing_method',existing_method);
end;$$;
create or replace function public.nexus_qr_card_confirm(p_token text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; sid uuid; school_day date; new_id uuid;
begin
 a:=nexus_private.qr_card_staff();if p_token is null or length(p_token)<>64 or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Invalid QR card' using errcode='22023';end if;
 select student_id into sid from nexus_private.qr_permanent_cards where card_token=p_token for share;if sid is null then raise exception 'QR card unavailable' using errcode='22023';end if;
 perform nexus_private.qr_card_scope(a,sid);school_day:=pg_catalog.timezone('Asia/Karachi',pg_catalog.clock_timestamp())::date;
 insert into public.nexus_attendance(student_id,attendance_date,status,method,recorded_by) values(sid,school_day,'present','QR (staff confirmed)',a) on conflict(student_id,attendance_date) do nothing returning id into new_id;
 return nexus_private.attendance_save_result(sid,school_day,new_id,'QR (staff confirmed)');
end;$$;
create or replace function public.nexus_record_manual_attendance(p_student_id uuid,p_status text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare actor_id uuid; actor_role text; actor_class uuid; student_class uuid; school_day date:=pg_catalog.timezone('Asia/Karachi',pg_catalog.now())::date; new_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 select p.id,p.role,p.class_id into actor_id,actor_role,actor_class from public.nexus_profiles p where p.auth_user_id=auth.uid() and p.status='active' for share;
 if actor_id is null or actor_role not in ('admin','teacher') then raise exception 'Staff access required' using errcode='42501';end if;
 if p_status is null or p_status not in ('present','absent','late') then raise exception 'Invalid attendance status' using errcode='22023';end if;
 select s.class_id into student_class from public.nexus_profiles s where s.id=p_student_id and s.role='student' and s.status='active' for share;
 if not found or (actor_role='teacher' and (actor_class is null or student_class is distinct from actor_class)) then raise exception 'Student outside authorized scope' using errcode='42501';end if;
 insert into public.nexus_attendance(student_id,attendance_date,status,method,recorded_by) values(p_student_id,school_day,p_status,'Manual',actor_id) on conflict(student_id,attendance_date) do nothing returning id into new_id;
 return nexus_private.attendance_save_result(p_student_id,school_day,new_id,'Manual');
end;$$;
create or replace function public.nexus_record_reviewed_face_attendance(p_student_id uuid,p_mode text,p_confirmed boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a uuid; school_day date; new_id uuid; method_label text;
begin
 a:=nexus_private.qr_card_staff();perform nexus_private.qr_card_scope(a,p_student_id);
 if p_confirmed is distinct from true or p_mode is null or p_mode not in ('classic','walk') then raise exception 'Explicit staff confirmation and valid mode required' using errcode='22023';end if;
 method_label:=case p_mode when 'classic' then 'Face (Classic, staff confirmed)' else 'Face (Walk-through, staff confirmed)' end;
 school_day:=pg_catalog.timezone('Asia/Karachi',pg_catalog.clock_timestamp())::date;
 insert into public.nexus_attendance(student_id,attendance_date,status,method,recorded_by) values(p_student_id,school_day,'present',method_label,a) on conflict(student_id,attendance_date) do nothing returning id into new_id;
 return nexus_private.attendance_save_result(p_student_id,school_day,new_id,method_label);
end;$$;
revoke all on function public.nexus_qr_card_preview(text),public.nexus_qr_card_confirm(text),public.nexus_record_manual_attendance(uuid,text),public.nexus_record_reviewed_face_attendance(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.nexus_qr_card_preview(text),public.nexus_qr_card_confirm(text),public.nexus_record_manual_attendance(uuid,text),public.nexus_record_reviewed_face_attendance(uuid,text,boolean) to authenticated;
notify pgrst,'reload schema';commit;
