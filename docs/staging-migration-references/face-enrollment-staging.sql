-- Adult demo consent only. No public biometric tables or persistent raw images after both templates.
begin;
create table if not exists nexus_private.face_enrollments (
 student_id uuid primary key references public.nexus_profiles(id) on delete cascade,
 request_id uuid not null unique default gen_random_uuid(),
 samples jsonb,
 consent_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '72 hours'),
 verified_at timestamptz,
 verified_by uuid references public.nexus_profiles(id) on delete set null
);
create table if not exists nexus_private.face_templates (
 student_id uuid not null references nexus_private.face_enrollments(student_id) on delete cascade,
 algorithm text not null check (algorithm in ('classic','walk')),
 model_key text not null check(model_key ~ '^[0-9a-f]{64}$'),
 vectors jsonb not null,
 created_at timestamptz not null default now(),
 primary key(student_id,algorithm)
);
alter table nexus_private.face_enrollments enable row level security;
alter table nexus_private.face_templates enable row level security;
revoke all on nexus_private.face_enrollments,nexus_private.face_templates from public,anon,authenticated;

create or replace function nexus_private.face_admin() returns uuid language plpgsql stable security definer set search_path to '' as $$
declare actor uuid;
begin
 select id into actor from public.nexus_profiles where auth_user_id=auth.uid() and role='admin' and status='active';
 if actor is null then raise exception 'Active admin required' using errcode='42501';end if;
 return actor;
end;$$;
create or replace function nexus_private.face_cleanup_expired() returns void language sql security definer set search_path to '' as $$
 update nexus_private.face_enrollments set samples=null where samples is not null and expires_at<=now();
$$;
create or replace function nexus_private.face_summary(sid uuid) returns jsonb language sql stable security definer set search_path to '' as $$
 select coalesce((select jsonb_build_object('request_id',r.request_id,'status',case when r.samples is null and not exists(select 1 from nexus_private.face_templates t where t.student_id=sid) then 'expired' when r.verified_at is null then 'pending_review' else 'verified' end,'sample_count',coalesce(jsonb_array_length(r.samples),0),'classic',exists(select 1 from nexus_private.face_templates t where t.student_id=sid and t.algorithm='classic'),'walk',exists(select 1 from nexus_private.face_templates t where t.student_id=sid and t.algorithm='walk'),'expires_at',r.expires_at) from nexus_private.face_enrollments r where r.student_id=sid),jsonb_build_object('status','none','request_id',null,'sample_count',0,'classic',false,'walk',false));
$$;
revoke all on function nexus_private.face_admin(),nexus_private.face_cleanup_expired(),nexus_private.face_summary(uuid) from public,anon,authenticated;

create or replace function public.nexus_submit_own_face_samples(p_samples jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare sid uuid; sample text; decoded bytea;
begin
 select p.id into sid from public.nexus_profiles p join public.nexus_student_details d on d.student_id=p.id join auth.users u on u.id=p.auth_user_id where p.auth_user_id=auth.uid() and p.role='student' and p.status in ('active','pending') and d.date_of_birth <= (current_date-interval '18 years')::date and u.email_confirmed_at is not null for update of p;
 if sid is null then raise exception 'Confirmed consenting adult demo student required' using errcode='42501';end if;
 if p_samples is null or jsonb_typeof(p_samples)<>'array' or jsonb_array_length(p_samples)<>5 then raise exception 'Exactly five face samples required' using errcode='22023';end if;
 if (select count(distinct v) from jsonb_array_elements_text(p_samples) as x(v))<>5 then raise exception 'Capture five different samples' using errcode='22023';end if;
 for sample in select value from jsonb_array_elements_text(p_samples) loop
  if length(sample)>200023 or sample !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Invalid JPEG sample' using errcode='22023';end if;
  decoded:=pg_catalog.decode(pg_catalog.split_part(sample,',',2),'base64');
  if octet_length(decoded) not between 4 and 150000 or pg_catalog.substring(decoded,1,3)<>pg_catalog.decode('ffd8ff','hex') or pg_catalog.substring(decoded,octet_length(decoded)-1,2)<>pg_catalog.decode('ffd9','hex') then raise exception 'Invalid JPEG sample' using errcode='22023';end if;
 end loop;
 perform nexus_private.face_cleanup_expired();
 if exists(select 1 from nexus_private.face_enrollments where student_id=sid and (samples is not null or exists(select 1 from nexus_private.face_templates where student_id=sid))) then raise exception 'Existing face enrollment: withdraw it before submitting new samples' using errcode='22023';end if;
 insert into nexus_private.face_enrollments(student_id,samples) values(sid,p_samples) on conflict(student_id) do update set request_id=gen_random_uuid(),samples=excluded.samples,consent_at=now(),expires_at=now()+interval '72 hours',verified_at=null,verified_by=null;
 return nexus_private.face_summary(sid);
end;$$;
create or replace function public.nexus_apply_student_with_enrollment(p_name text,p_class_code text,p_username text,p_gender text,p_dob date,p_parent_name text,p_parent_phone text,p_parent_email text,p_photo text,p_samples jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare result jsonb;
begin result:=public.nexus_apply_student_with_photo(p_name,p_class_code,p_username,p_gender,p_dob,p_parent_name,p_parent_phone,p_parent_email,p_photo);
 if p_samples is not null then perform public.nexus_submit_own_face_samples(p_samples);end if;return result;
end;$$;
create or replace function public.nexus_face_own_status() returns jsonb language plpgsql security definer set search_path to '' as $$
declare sid uuid;
begin
 select id into sid from public.nexus_profiles where auth_user_id=auth.uid() and role='student' and status in ('active','pending');
 if sid is null then raise exception 'Student access required' using errcode='42501';end if;
 perform nexus_private.face_cleanup_expired();
 return nexus_private.face_summary(sid);
end;$$;
create or replace function public.nexus_face_own_unlink() returns jsonb language plpgsql security definer set search_path to '' as $$
declare sid uuid;
begin
 select id into sid from public.nexus_profiles where auth_user_id=auth.uid() and role='student' and status in ('active','pending') for update;
 if sid is null then raise exception 'Student access required' using errcode='42501';end if;
 delete from nexus_private.face_enrollments where student_id=sid;
 insert into public.nexus_audit_events(actor_id,event_type,subject_id,detail) values(sid,'face_consent_withdrawn',sid,'Face samples and templates removed; school records retained');
 return jsonb_build_object('status','unlinked');
end;$$;

create or replace function public.nexus_face_admin_review(p_student_id uuid,p_action text default 'view',p_request_id uuid default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare actor uuid:=nexus_private.face_admin(); r nexus_private.face_enrollments%rowtype; target_status text;
begin
 select status into target_status from public.nexus_profiles where id=p_student_id and role='student' and status in ('active','disabled','pending','rejected') for update;
 if target_status is null then raise exception 'Student unavailable' using errcode='22023';end if;
 perform nexus_private.face_cleanup_expired();
 select * into r from nexus_private.face_enrollments where student_id=p_student_id for update;
 if p_action='view' then return nexus_private.face_summary(p_student_id) || jsonb_build_object('samples',case when target_status='active' then r.samples else null end);end if;
 if r.request_id is null or r.request_id is distinct from p_request_id then raise exception 'Enrollment changed; refresh' using errcode='22023';end if;
 if p_action='verify' then
  if target_status<>'active' or r.samples is null or r.verified_at is not null then raise exception 'Active unverified enrollment required' using errcode='22023';end if;
  update nexus_private.face_enrollments set verified_at=now(),verified_by=actor where student_id=p_student_id;
  insert into public.nexus_audit_events(actor_id,event_type,subject_id,detail) values(actor,'face_enrollment_verified',p_student_id,'Admin independently verified consenting adult identity and capture');
  return nexus_private.face_summary(p_student_id);
 elsif p_action='unlink' then
  delete from nexus_private.face_enrollments where student_id=p_student_id;
  insert into public.nexus_audit_events(actor_id,event_type,subject_id,detail) values(actor,'face_enrollment_unlinked',p_student_id,'Face samples and templates removed; school records retained');
  return jsonb_build_object('status','unlinked');
 end if;
 raise exception 'Invalid action' using errcode='22023';
end;$$;
create or replace function public.nexus_face_model_samples(p_student_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare actor uuid:=nexus_private.face_admin();r nexus_private.face_enrollments%rowtype;
begin
 perform nexus_private.face_cleanup_expired();
 select e.* into r from nexus_private.face_enrollments e join public.nexus_profiles p on p.id=e.student_id where e.student_id=p_student_id and p.role='student' and p.status='active' and e.verified_at is not null and e.samples is not null;
 if not found then raise exception 'No verified unexpired samples. Review or request fresh consent.' using errcode='22023';end if;
 return jsonb_build_object('request_id',r.request_id,'samples',r.samples);
end;$$;
create or replace function public.nexus_face_save_model(p_student_id uuid,p_request_id uuid,p_algorithm text,p_model_key text,p_vectors jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare actor uuid:=nexus_private.face_admin();r nexus_private.face_enrollments%rowtype; vec jsonb; n numeric;
begin
 if p_algorithm is null or p_algorithm not in ('classic','walk') or p_model_key is null or p_model_key !~ '^[0-9a-f]{64}$' or p_vectors is null or jsonb_typeof(p_vectors)<>'array' or jsonb_array_length(p_vectors) not between 2 and 5 then raise exception 'Invalid model enrollment' using errcode='22023';end if;
 for vec in select value from jsonb_array_elements(p_vectors) loop
  if jsonb_typeof(vec)<>'array' or jsonb_array_length(vec)<>512 or exists(select 1 from jsonb_array_elements(vec) where jsonb_typeof(value)<>'number') then raise exception 'Invalid embedding vector' using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements_text(vec) where abs(value::numeric)>1.001) then raise exception 'Invalid embedding values' using errcode='22023';end if;
  select sum(value::numeric*value::numeric) into n from jsonb_array_elements_text(vec);
  if n not between 0.95 and 1.05 then raise exception 'Embedding is not normalized' using errcode='22023';end if;
 end loop;
 if (select count(distinct v) from jsonb_array_elements(p_vectors) as x(v))<>jsonb_array_length(p_vectors) then raise exception 'Duplicate embeddings' using errcode='22023';end if;
 select e.* into r from nexus_private.face_enrollments e join public.nexus_profiles p on p.id=e.student_id where e.student_id=p_student_id and p.role='student' and p.status='active' and e.verified_at is not null and e.expires_at>now() and e.samples is not null for update of e;
 if not found or r.request_id is distinct from p_request_id then raise exception 'Enrollment unavailable or changed' using errcode='22023';end if;
 if exists(select 1 from nexus_private.face_templates where student_id=p_student_id and algorithm=p_algorithm and model_key<>p_model_key) then raise exception 'Different model version requires fresh enrollment' using errcode='22023';end if;
 insert into nexus_private.face_templates(student_id,algorithm,model_key,vectors) values(p_student_id,p_algorithm,p_model_key,p_vectors) on conflict(student_id,algorithm) do update set vectors=excluded.vectors,created_at=now();
 if (select count(*) from nexus_private.face_templates where student_id=p_student_id)=2 then update nexus_private.face_enrollments set samples=null where student_id=p_student_id;end if;
 insert into public.nexus_audit_events(actor_id,event_type,subject_id,detail) values(actor,'face_model_enrolled',p_student_id,'Approved demo enrollment processed for '||p_algorithm);
 return nexus_private.face_summary(p_student_id);
end;$$;
create or replace function public.nexus_face_model_list(p_algorithm text,p_model_key text,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare actor public.nexus_profiles%rowtype;
begin
 select * into actor from public.nexus_profiles where auth_user_id=auth.uid() and status='active' and role in ('admin','teacher');
 if not found then raise exception 'Staff required' using errcode='42501';end if;
 if p_algorithm not in ('classic','walk') or p_model_key !~ '^[0-9a-f]{64}$' or p_offset is null or p_offset<0 or p_offset>10000 then raise exception 'Invalid model query' using errcode='22023';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('student_id',q.student_id,'vectors',q.vectors) order by q.student_id) from (select t.student_id,t.vectors from nexus_private.face_templates t join nexus_private.face_enrollments e on e.student_id=t.student_id join public.nexus_profiles s on s.id=t.student_id where t.algorithm=p_algorithm and t.model_key=p_model_key and e.verified_at is not null and s.role='student' and s.status='active' and (actor.role='admin' or actor.class_id=s.class_id) order by t.student_id offset p_offset limit 20) q),'[]'::jsonb);
end;$$;
revoke all on function public.nexus_submit_own_face_samples(jsonb), public.nexus_apply_student_with_enrollment(text,text,text,text,date,text,text,text,text,jsonb), public.nexus_face_own_status(),public.nexus_face_own_unlink(),public.nexus_face_admin_review(uuid,text,uuid),public.nexus_face_model_samples(uuid),public.nexus_face_save_model(uuid,uuid,text,text,jsonb),public.nexus_face_model_list(text,text,integer) from public,anon,authenticated;
grant execute on function public.nexus_submit_own_face_samples(jsonb),public.nexus_apply_student_with_enrollment(text,text,text,text,date,text,text,text,text,jsonb),public.nexus_face_own_status(),public.nexus_face_own_unlink(),public.nexus_face_admin_review(uuid,text,uuid),public.nexus_face_model_samples(uuid),public.nexus_face_save_model(uuid,uuid,text,text,jsonb),public.nexus_face_model_list(text,text,integer) to authenticated;
commit;
notify pgrst,'reload schema';
