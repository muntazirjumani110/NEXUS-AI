-- NEXUS AI | Step 24.1 | Cloud student applications and administrator approval.
-- Run once in the NEXUS-AI project's SQL Editor. No real student data, photos,
-- passwords, or parent details are imported. No direct client table writes.
begin;

-- Only existing school class codes are eligible for the registration demo.
create function public.nexus_registration_classes()
returns table (class_code text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from auth.users u
    where u.id=auth.uid() and u.email_confirmed_at is not null
  ) then raise exception 'Confirmed account required' using errcode='42501'; end if;
  return query select c.code from public.nexus_classes c
    where c.code ~ '^[0-9]{1,2}-[A-Z]$' order by c.code;
end;
$$;

-- An applicant may read their own registration state, not another applicant.
create function public.nexus_my_student_application()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare profile record;
begin
  if not exists (
    select 1 from auth.users u
    where u.id=auth.uid() and u.email_confirmed_at is not null
  ) then raise exception 'Confirmed account required' using errcode='42501'; end if;
  select p.role,p.status,p.name,p.roll_number,c.code as class_code into profile
    from public.nexus_profiles p left join public.nexus_classes c on c.id=p.class_id
    where p.auth_user_id=auth.uid();
  if not found then return pg_catalog.jsonb_build_object('status','not_applied'); end if;
  if profile.role<>'student' then
    raise exception 'This account is already assigned a different school role' using errcode='42501';
  end if;
  return pg_catalog.jsonb_build_object('status',profile.status,'name',profile.name,
    'class_code',profile.class_code,'roll_number',profile.roll_number);
end;
$$;

-- A confirmed Auth account may submit exactly one application. The server sets
-- role=student and status=pending. No user-selected role, status or roll.
create function public.nexus_apply_student(p_name text,p_class_code text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  caller uuid:=auth.uid();
  selected_class uuid;
  normalized_name text:=pg_catalog.btrim(p_name);
  existing_role text;
begin
  if not exists (
    select 1 from auth.users u
    where u.id=caller and u.email_confirmed_at is not null
  ) then raise exception 'Confirmed account required' using errcode='42501'; end if;
  if normalized_name is null or pg_catalog.length(normalized_name) not between 3 and 90
      or normalized_name ~ '[[:cntrl:]]' then
    raise exception 'Enter a valid demo name (3-90 characters)' using errcode='22023';
  end if;
  select p.role into existing_role from public.nexus_profiles p
    where p.auth_user_id=caller;
  if found then
    return public.nexus_my_student_application();
  end if;
  select c.id into selected_class from public.nexus_classes c
    where c.code=p_class_code and c.code ~ '^[0-9]{1,2}-[A-Z]$';
  if not found then raise exception 'Select an existing class' using errcode='22023'; end if;
  insert into public.nexus_profiles(auth_user_id,role,status,name,class_id)
    values(caller,'student','pending',normalized_name,selected_class)
    on conflict(auth_user_id) do nothing;
  return public.nexus_my_student_application();
end;
$$;

-- Admin-only pending applications. Applicant email is read from verified Auth,
-- never accepted as identity proof from user-submitted form fields.
create function public.nexus_pending_student_applications()
returns table (student_id uuid, student_name text, class_code text, email text, submitted_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.nexus_profiles a where a.auth_user_id=auth.uid()
      and a.role='admin' and a.status='active'
  ) then raise exception 'Active admin required' using errcode='42501'; end if;
  return query select p.id,p.name,c.code,u.email::text,p.created_at
    from public.nexus_profiles p join public.nexus_classes c on c.id=p.class_id
    join auth.users u on u.id=p.auth_user_id
    where p.role='student' and p.status='pending' and u.email_confirmed_at is not null
    order by p.created_at,p.id;
end;
$$;

-- The only approval/rejection endpoint. Lock the applicant and the per-class
-- counter; preserve every existing roll number and issue the next number.
create function public.nexus_decide_student_application(p_student_id uuid,p_decision text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  actor uuid;
  target record;
  prefix text;
  last_seq bigint;
  used_seq bigint;
  next_seq bigint;
  assigned_roll text;
  new_status text;
begin
  select a.id into actor from public.nexus_profiles a
    where a.auth_user_id=auth.uid() and a.role='admin' and a.status='active' for share;
  if actor is null then raise exception 'Active admin required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approve','reject') then
    raise exception 'Invalid decision' using errcode='22023';
  end if;
  select p.id,p.class_id,p.status,p.roll_number,c.code into target
    from public.nexus_profiles p join public.nexus_classes c on c.id=p.class_id
    join auth.users u on u.id=p.auth_user_id
    where p.id=p_student_id and p.role='student' and u.email_confirmed_at is not null
    for update of p;
  if not found then raise exception 'Application unavailable' using errcode='22023'; end if;
  if target.status<>'pending' or target.roll_number is not null then
    raise exception 'Only pending unassigned applications can be decided' using errcode='22023';
  end if;
  if p_decision='reject' then
    new_status:='rejected';
  else
    if target.code !~ '^[0-9]{1,2}-[A-Z]$' then
      raise exception 'Class roll format unavailable' using errcode='22023';
    end if;
    prefix:='NEX-'||pg_catalog.replace(target.code,'-','')||'-';
    insert into public.nexus_roll_counters(class_id,last_number)
      values(target.class_id,0) on conflict(class_id) do nothing;
    select rc.last_number into last_seq from public.nexus_roll_counters rc
      where rc.class_id=target.class_id for update;
    -- Existing mapped rolls (such as NEX-12A-005) are respected even if the
    -- counter has not yet been populated. Parse only bounded numeric suffixes.
    select coalesce(max(case when pg_catalog.substring(p.roll_number,pg_catalog.length(prefix)+1) ~ '^[0-9]{1,9}$'
      then pg_catalog.substring(p.roll_number,pg_catalog.length(prefix)+1)::bigint else null end),0)
      into used_seq from public.nexus_profiles p
      where pg_catalog.left(p.roll_number,pg_catalog.length(prefix))=prefix;
    next_seq:=greatest(last_seq,used_seq)+1;
    if next_seq>999999999 then raise exception 'Roll sequence exhausted'; end if;
    assigned_roll:=prefix||pg_catalog.lpad(next_seq::text,greatest(3,pg_catalog.length(next_seq::text)),'0');
    update public.nexus_roll_counters set last_number=next_seq where class_id=target.class_id;
    new_status:='active';
  end if;
  update public.nexus_profiles set status=new_status,roll_number=assigned_roll where id=target.id;
  insert into public.nexus_audit_events(actor_id,event_type,subject_id,detail)
    values(actor,'student_application_'||p_decision,target.id,'Administrator decision in cloud portal');
  return pg_catalog.jsonb_build_object('status',new_status,'roll_number',assigned_roll);
end;
$$;

revoke all on function public.nexus_registration_classes() from public,anon,authenticated,service_role;
revoke all on function public.nexus_my_student_application() from public,anon,authenticated,service_role;
revoke all on function public.nexus_apply_student(text,text) from public,anon,authenticated,service_role;
revoke all on function public.nexus_pending_student_applications() from public,anon,authenticated,service_role;
revoke all on function public.nexus_decide_student_application(uuid,text) from public,anon,authenticated,service_role;

grant execute on function public.nexus_registration_classes() to authenticated;
grant execute on function public.nexus_my_student_application() to authenticated;
grant execute on function public.nexus_apply_student(text,text) to authenticated;
grant execute on function public.nexus_pending_student_applications() to authenticated;
grant execute on function public.nexus_decide_student_application(uuid,text) to authenticated;

-- Fail closed if any anonymous invocation or browser direct profile write exists.
do $$
declare f text;
begin
  foreach f in array array[
    'public.nexus_registration_classes()','public.nexus_my_student_application()',
    'public.nexus_apply_student(text,text)','public.nexus_pending_student_applications()',
    'public.nexus_decide_student_application(uuid,text)'
  ] loop
    if pg_catalog.has_function_privilege('anon',f,'EXECUTE')
      or not pg_catalog.has_function_privilege('authenticated',f,'EXECUTE') then
      raise exception 'Unexpected RPC privileges: %',f;
    end if;
  end loop;
  if pg_catalog.has_any_column_privilege('authenticated','public.nexus_profiles','INSERT, UPDATE')
    or pg_catalog.has_table_privilege('authenticated','public.nexus_profiles','DELETE, TRUNCATE') then
    raise exception 'Unexpected direct profile write access';
  end if;
end;
$$;
commit;

select 'READY' as registration_status,5 as registration_endpoints,
  'Student role fixed; admin approval only; no data imported' as result;
