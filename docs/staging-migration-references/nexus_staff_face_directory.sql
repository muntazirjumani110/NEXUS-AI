-- Metadata only. No images, vectors, or model keys are returned.
begin;
create or replace function public.nexus_staff_face_enrollment_directory(p_offset integer default 0,p_limit integer default 20,p_search text default '') returns jsonb language plpgsql security definer set search_path to '' as $$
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
  left join nexus_private.face_templates c on c.student_id=s.student_id and c.algorithm='classic'
  left join nexus_private.face_templates w on w.student_id=s.student_id and w.algorithm='walk'
 ), items as materialized (
  select student_id,student_name,class_code,roll_number,pending_samples,classic_samples,walk_samples,
   case when not eligible then 'permission_required' when classic_samples>0 and walk_samples>0 then 'enrolled' when pending_samples=0 and classic_samples=0 and walk_samples=0 then 'expired' when verified_at is null then 'pending_review' else 'verified' end as status,
   case when pending_samples>0 then 'available' when classic_samples>0 and walk_samples>0 then 'removed_after_processing' else 'expired' end as raw_status
  from scoped
 ), matched as materialized (select * from items where p_search='' or strpos(lower(concat_ws(' ',student_name,class_code,roll_number)),lower(p_search))>0), page as (select * from matched order by student_name,student_id offset p_offset limit p_limit)
 select jsonb_build_object('total',(select count(*) from items),'matching',(select count(*) from matched),'classic_enrolled',(select count(*) from items where classic_samples>0 and status<>'permission_required'),'walk_enrolled',(select count(*) from items where walk_samples>0 and status<>'permission_required'),'pending_review',(select count(*) from items where status='pending_review'),'rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;
 return result;
end;$$;
revoke all on function public.nexus_staff_face_enrollment_directory(integer,integer,text) from public,anon,authenticated;
grant execute on function public.nexus_staff_face_enrollment_directory(integer,integer,text) to authenticated;
notify pgrst,'reload schema';commit;
