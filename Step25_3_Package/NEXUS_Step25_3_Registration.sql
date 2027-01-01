-- NEXUS AI Step 25.3 / SQL migration. Review in Supabase SQL Editor.
-- Adds a protected details table and full-application RPC, without replacing
-- existing approval, roll-number, attendance or Auth functionality.
begin;

create table if not exists public.nexus_student_details (
 student_id uuid primary key references public.nexus_profiles(id) on delete restrict,
 gender text not null check(gender in ('Male','Female','Other','Prefer not to say')),
 date_of_birth date not null check(date_of_birth >= date '1900-01-01'),
 parent_name text not null check(length(btrim(parent_name)) between 3 and 90),
 parent_phone text not null check(parent_phone ~ '^\+[1-9][0-9]{7,14}$'),
 parent_email text check(parent_email is null or (length(parent_email)<=254 and parent_email ~ '^[^ @]+@[^ @]+\.[^ @]+$')),
 photo_path text,
 created_at timestamptz not null default now()
);
alter table public.nexus_student_details enable row level security;
revoke all on public.nexus_student_details from public, anon, authenticated;
-- No browser direct access or policies. Only reviewed SECURITY DEFINER endpoints.

create or replace function public.nexus_apply_student_full(
 p_name text,p_class_code text,p_username text,p_gender text,p_dob date,
 p_parent_name text,p_parent_phone text,p_parent_email text default null
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare result jsonb; sid uuid; trimmed_username text:=pg_catalog.btrim(p_username);
begin
 if not exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null)
 then raise exception 'Verified login required' using errcode='42501'; end if;
 if trimmed_username is null or trimmed_username !~ '^[a-zA-Z0-9_.-]{3,40}$'
 then raise exception 'Invalid username (3-40 letters, digits, ._-)' using errcode='22023'; end if;
 if p_gender is null or p_gender not in('Male','Female','Other','Prefer not to say')
   or p_dob is null or p_dob > current_date or p_dob < date '1900-01-01'
   or p_parent_name is null or length(pg_catalog.btrim(p_parent_name)) not between 3 and 90
   or p_parent_phone is null or p_parent_phone !~ '^\+[1-9][0-9]{7,14}$'
   or (nullif(pg_catalog.btrim(p_parent_email),'') is not null and (length(p_parent_email)>254 or p_parent_email !~ '^[^ @]+@[^ @]+\.[^ @]+$'))
 then raise exception 'Invalid student or guardian details' using errcode='22023';end if;
 -- Existing registration RPC is authoritative for identity, role and status.
 -- If caller already applied, fail (do not modify an old application).
 if exists(select 1 from public.nexus_profiles p where p.auth_user_id=auth.uid())
 then raise exception 'Application already exists. Refresh status.' using errcode='22023'; end if;
 result:=public.nexus_apply_student(p_name,p_class_code);
 if result->>'status'<>'pending' then raise exception 'Application not pending' using errcode='22023';end if;
 select id into sid from public.nexus_profiles where auth_user_id=auth.uid() and role='student' and status='pending' for update;
 if sid is null then raise exception 'Application unavailable' using errcode='42501';end if;
 update public.nexus_profiles set username=trimmed_username where id=sid;
 insert into public.nexus_student_details(student_id,gender,date_of_birth,parent_name,parent_phone,parent_email)
 values(sid,p_gender,p_dob,pg_catalog.btrim(p_parent_name),p_parent_phone,nullif(pg_catalog.btrim(p_parent_email),''));
 return result;
end; $$;

create or replace function public.nexus_pending_student_details()
returns table(student_id uuid,username text,gender text,date_of_birth date,parent_name text,parent_phone text,parent_email text)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not exists(select 1 from public.nexus_profiles p where p.auth_user_id=auth.uid() and p.role='admin' and p.status='active')
 then raise exception 'Active admin required' using errcode='42501';end if;
 return query select d.student_id,p.username,d.gender,d.date_of_birth,d.parent_name,d.parent_phone,d.parent_email
 from public.nexus_student_details d join public.nexus_profiles p on p.id=d.student_id
 where p.role='student' and p.status='pending' order by p.created_at;
end; $$;

-- ONLY service_role can call this RPC. The Edge Function validates admin identity
-- before invoking it. It creates a directly ACTIVE student atomically, including roll.
create or replace function public.nexus_admin_create_student_record(
 p_actor_auth_id uuid,p_auth_user_id uuid,p_name text,p_class_code text,p_username text,
 p_gender text,p_dob date,p_parent_name text,p_parent_phone text,p_parent_email text default null
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare actor uuid; cid uuid; sid uuid; prefix text; previous bigint; used bigint; next_no bigint; roll text;
begin
 select id into actor from public.nexus_profiles where auth_user_id=p_actor_auth_id and role='admin' and status='active' for share;
 if actor is null then raise exception 'Active admin required' using errcode='42501'; end if;
 if not exists(select 1 from auth.users u where u.id=p_auth_user_id and u.email_confirmed_at is not null)
 then raise exception 'Verified Auth user required' using errcode='42501'; end if;
 if p_name is null or length(pg_catalog.btrim(p_name)) not between 3 and 90 or p_name ~ '[[:cntrl:]]'
   or p_username is null or p_username !~ '^[a-zA-Z0-9_.-]{3,40}$'
   or p_gender is null or p_gender not in('Male','Female','Other','Prefer not to say')
   or p_dob is null or p_dob>current_date or p_dob<date '1900-01-01'
   or p_parent_name is null or length(pg_catalog.btrim(p_parent_name)) not between 3 and 90
   or p_parent_phone is null or p_parent_phone !~ '^\+[1-9][0-9]{7,14}$'
   or (nullif(pg_catalog.btrim(p_parent_email),'') is not null and (length(p_parent_email)>254 or p_parent_email !~ '^[^ @]+@[^ @]+\.[^ @]+$'))
 then raise exception 'Invalid registration data' using errcode='22023';end if;
 select c.id into cid from public.nexus_classes c where c.code=p_class_code and c.code ~ '^[0-9]{1,2}-[A-Z]$';
 if cid is null then raise exception 'Class unavailable' using errcode='22023';end if;
 -- Serialize increments per class and respect the largest existing sequence.
 insert into public.nexus_roll_counters(class_id,last_number) values(cid,0) on conflict(class_id) do nothing;
 select rc.last_number into previous from public.nexus_roll_counters rc where rc.class_id=cid for update;
 prefix:='NEX-'||pg_catalog.replace(p_class_code,'-','')||'-';
 select coalesce(max(case when pg_catalog.substring(p.roll_number,pg_catalog.length(prefix)+1) ~ '^[0-9]{1,9}$'
   then pg_catalog.substring(p.roll_number,pg_catalog.length(prefix)+1)::bigint else null end),0) into used
 from public.nexus_profiles p where pg_catalog.left(p.roll_number,pg_catalog.length(prefix))=prefix;
 next_no:=greatest(previous,used)+1;
 if next_no>999999999 then raise exception 'Roll sequence exhausted';end if;
 roll:=prefix||pg_catalog.lpad(next_no::text,greatest(3,length(next_no::text)),'0');
 update public.nexus_roll_counters set last_number=next_no where class_id=cid;
 insert into public.nexus_profiles(auth_user_id,role,status,name,username,class_id,roll_number)
 values(p_auth_user_id,'student','active',pg_catalog.btrim(p_name),p_username,cid,roll) returning id into sid;
 insert into public.nexus_student_details(student_id,gender,date_of_birth,parent_name,parent_phone,parent_email)
 values(sid,p_gender,p_dob,pg_catalog.btrim(p_parent_name),p_parent_phone,nullif(pg_catalog.btrim(p_parent_email),''));
 insert into public.nexus_audit_events(actor_id,event_type,subject_id,detail)
 values(actor,'student_admin_created',sid,'Admin-created active student via verified server API');
 return pg_catalog.jsonb_build_object('status','active','student_id',sid,'roll_number',roll);
end; $$;

revoke all on function public.nexus_apply_student_full(text,text,text,text,date,text,text,text) from public,anon,authenticated,service_role;
revoke all on function public.nexus_pending_student_details() from public,anon,authenticated,service_role;
revoke all on function public.nexus_admin_create_student_record(uuid,uuid,text,text,text,text,date,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.nexus_apply_student_full(text,text,text,text,date,text,text,text) to authenticated;
grant execute on function public.nexus_pending_student_details() to authenticated;
grant execute on function public.nexus_admin_create_student_record(uuid,uuid,text,text,text,text,date,text,text,text) to service_role;
commit;
