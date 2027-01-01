-- NEXUS-AI-STAGING only (iqmvemekkdwrelruiidx).
-- One round trip for supervised camera scans. Existing security RPCs retain
-- exactly the same authentication, class, token, duplicate and save checks.
begin;
do $$ begin
 if pg_catalog.to_regprocedure('public.nexus_security_qr_preview_v1(text)') is null
 or pg_catalog.to_regprocedure('public.nexus_security_qr_confirm_v1(text)') is null
 then raise exception 'Required staging QR security functions missing; no changes.'; end if;
end $$;
create or replace function public.nexus_supervised_qr_fast_v1(p_token text)
returns jsonb language plpgsql security invoker set search_path to ''
as $$
declare v jsonb; r jsonb;
begin
 v:=public.nexus_security_qr_preview_v1(p_token);
 if v->>'security_error' is not null then return v; end if;
 if v->>'existing_status' is not null then
  r:=pg_catalog.jsonb_build_object('outcome','duplicate','date',v->>'date',
    'existing_status',v->>'existing_status','existing_method',v->>'existing_method');
 else
  r:=public.nexus_security_qr_confirm_v1(p_token);
  if r->>'security_error' is not null then return r; end if;
 end if;
 return pg_catalog.jsonb_build_object('outcome',r->>'outcome','row',v,'result',r);
end;
$$;
revoke all on function public.nexus_supervised_qr_fast_v1(text) from public,anon,authenticated;
grant execute on function public.nexus_supervised_qr_fast_v1(text) to authenticated;
notify pgrst,'reload schema';
commit;
