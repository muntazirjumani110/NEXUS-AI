-- Add a new 128-dimensional shared-model path without altering/deleting original templates.
begin;
create or replace function public.nexus_face_save_fast_model(p_student_id uuid,p_request_id uuid,p_vectors jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare actor uuid:=nexus_private.face_admin();r nexus_private.face_enrollments%rowtype;vec jsonb;n numeric;
k constant text:='28894e96fb1109db062e6636bc87a54975e672df5ef9fab307582237f0ebbcbb';
begin
 if p_vectors is null or jsonb_typeof(p_vectors)<>'array' or jsonb_array_length(p_vectors) not between 2 and 5 then raise exception 'Invalid shared model enrollment' using errcode='22023';end if;
 for vec in select value from jsonb_array_elements(p_vectors) loop
  if jsonb_typeof(vec)<>'array' or jsonb_array_length(vec)<>128 or exists(select 1 from jsonb_array_elements(vec) where jsonb_typeof(value)<>'number') then raise exception 'Invalid embedding vector' using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements_text(vec) where abs(value::numeric)>1.001) then raise exception 'Invalid embedding values' using errcode='22023';end if;
  select sum(value::numeric*value::numeric) into n from jsonb_array_elements_text(vec);
  if n not between 0.95 and 1.05 then raise exception 'Embedding is not normalized' using errcode='22023';end if;
 end loop;
 if (select count(distinct v) from jsonb_array_elements(p_vectors) as x(v))<>jsonb_array_length(p_vectors) then raise exception 'Duplicate embeddings' using errcode='22023';end if;
 select e.* into r from nexus_private.face_enrollments e join public.nexus_profiles p on p.id=e.student_id where e.student_id=p_student_id and p.role='student' and p.status='active' and nexus_private.face_eligibility(p.id)='eligible' and e.verified_at is not null and e.expires_at>now() and e.samples is not null for update of e;
 if not found or r.request_id is distinct from p_request_id then raise exception 'Enrollment unavailable or changed' using errcode='22023';end if;
 if exists(select 1 from nexus_private.face_templates where student_id=p_student_id and model_key<>k) then raise exception 'Different model version requires fresh approved enrollment' using errcode='22023';end if;
 insert into nexus_private.face_templates(student_id,algorithm,model_key,vectors)
 values(p_student_id,'classic',k,p_vectors),(p_student_id,'walk',k,p_vectors)
 on conflict(student_id,algorithm) do update set vectors=excluded.vectors,created_at=now();
 update nexus_private.face_enrollments set samples=null where student_id=p_student_id;
 insert into public.nexus_audit_events(actor_id,event_type,subject_id,detail) values(actor,'face_model_enrolled',p_student_id,'Approved adult test enrollment processed for both shared-model modes');
 return nexus_private.face_summary(p_student_id);
end;$$;
revoke all on function public.nexus_face_save_fast_model(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.nexus_face_save_fast_model(uuid,uuid,jsonb) to authenticated;
create or replace function public.nexus_staff_fast_face_directory(p_offset integer default 0,p_limit integer default 20,p_search text default '') returns jsonb language plpgsql security definer set search_path to '' as $$
declare result jsonb;
begin
 perform nexus_private.qr_card_staff();
 if p_offset is null or p_offset<0 or p_limit is null or p_limit<1 or p_limit>50 or p_search is null or length(p_search)>120 then raise exception 'Invalid enrollment directory page' using errcode='22023';end if;
 with scoped as materialized (
  select s.student_id,s.student_name,s.class_code,s.roll_number,e.verified_at,e.expires_at,
   case when e.samples is not null and e.expires_at>now() then jsonb_array_length(e.samples) else 0 end as pending_samples,
   case when e.verified_at is not null then coalesce(jsonb_array_length(c.vectors),0) else 0 end as classic_samples,
   case when e.verified_at is not null then coalesce(jsonb_array_length(w.vectors),0) else 0 end as walk_samples,
   nexus_private.face_eligibility(s.student_id)='eligible' as eligible
  from public.nexus_cloud_roster() s join nexus_private.face_enrollments e on e.student_id=s.student_id
  left join nexus_private.face_templates c on c.student_id=s.student_id and c.algorithm='classic' and c.model_key='28894e96fb1109db062e6636bc87a54975e672df5ef9fab307582237f0ebbcbb'
  left join nexus_private.face_templates w on w.student_id=s.student_id and w.algorithm='walk' and w.model_key='28894e96fb1109db062e6636bc87a54975e672df5ef9fab307582237f0ebbcbb'
 ), items as materialized (
  select student_id,student_name,class_code,roll_number,pending_samples,classic_samples,walk_samples,
   case when not eligible then 'permission_required' when classic_samples>0 and walk_samples>0 then 'enrolled' when pending_samples=0 and classic_samples=0 and walk_samples=0 then 'expired' when verified_at is null then 'pending_review' else 'verified' end as status,
   case when pending_samples>0 then 'available' when classic_samples>0 and walk_samples>0 then 'removed_after_processing' else 'expired' end as raw_status
  from scoped
 ), matched as materialized (select * from items where p_search='' or strpos(lower(concat_ws(' ',student_name,class_code,roll_number)),lower(p_search))>0), page as (select * from matched order by student_name,student_id offset p_offset limit p_limit)
 select jsonb_build_object('total',(select count(*) from items),'matching',(select count(*) from matched),'classic_enrolled',(select count(*) from items where classic_samples>0 and status<>'permission_required'),'walk_enrolled',(select count(*) from items where walk_samples>0 and status<>'permission_required'),'pending_review',(select count(*) from items where status='pending_review'),'rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;
 return result;
end;$$;
revoke all on function public.nexus_staff_fast_face_directory(integer,integer,text) from public,anon,authenticated;
grant execute on function public.nexus_staff_fast_face_directory(integer,integer,text) to authenticated;
notify pgrst,'reload schema';commit;
