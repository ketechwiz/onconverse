-- A child account needs a connected guardian's permission and the child's own agreement
-- before using the platform. This is separate from optional research participation.
create table public.minor_access_consents (
  patient_id uuid primary key references auth.users(id) on delete cascade,
  guardian_id uuid not null references auth.users(id) on delete cascade,
  guardian_consented_at timestamptz not null,
  child_consented_at timestamptz,
  consent_version text not null
);

alter table public.minor_access_consents enable row level security;
revoke all on public.minor_access_consents from public, anon, authenticated;

create or replace function public.minor_access_status(p_patient uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_patient uuid := coalesce(p_patient, auth.uid());
  v_type text;
  v_connected boolean := false;
  v_guardian boolean := false;
  v_child boolean := false;
begin
  if v_me is null then raise exception 'not signed in'; end if;
  if v_patient is distinct from v_me and not exists (
    select 1 from public.family_links l where l.parent_id = v_me and l.child_id = v_patient
  ) then raise exception 'not connected to this child'; end if;

  select p.account_type into v_type from public.profiles p where p.user_id = v_patient;
  if v_type is distinct from 'child' then
    return jsonb_build_object('required', false, 'connected', true, 'guardian_consented', true, 'child_consented', true, 'allowed', true);
  end if;

  select exists (select 1 from public.family_links l where l.child_id = v_patient) into v_connected;
  select
    exists (select 1 from public.family_links l where l.child_id = v_patient and l.parent_id = c.guardian_id),
    c.child_consented_at is not null
  into v_guardian, v_child
  from public.minor_access_consents c
  where c.patient_id = v_patient and c.consent_version = 'platform-consent-v1';

  v_guardian := coalesce(v_guardian, false);
  v_child := coalesce(v_child, false);
  return jsonb_build_object(
    'required', true,
    'connected', v_connected,
    'guardian_consented', v_guardian,
    'child_consented', v_child,
    'allowed', v_connected and v_guardian and v_child
  );
end $$;

create or replace function public.acknowledge_minor_access(p_patient uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_patient uuid := coalesce(p_patient, auth.uid());
begin
  if v_me is null then raise exception 'not signed in'; end if;
  if v_patient = v_me then
    if not exists (select 1 from public.profiles p where p.user_id = v_me and p.account_type = 'child') then
      raise exception 'child accounts only';
    end if;
    update public.minor_access_consents c
      set child_consented_at = now()
      where c.patient_id = v_patient
        and c.consent_version = 'platform-consent-v1'
        and exists (select 1 from public.family_links l where l.child_id = v_patient and l.parent_id = c.guardian_id);
    if not found then raise exception 'a connected guardian must give permission first'; end if;
  else
    if not exists (
      select 1 from public.family_links l
      join public.profiles p on p.user_id = l.child_id
      where l.parent_id = v_me and l.child_id = v_patient and p.account_type = 'child'
    ) then raise exception 'you must be connected to this child first'; end if;
    insert into public.minor_access_consents (patient_id, guardian_id, guardian_consented_at, consent_version)
    values (v_patient, v_me, now(), 'platform-consent-v1')
    on conflict (patient_id) do update set
      guardian_id = excluded.guardian_id,
      guardian_consented_at = now(),
      child_consented_at = case
        when public.minor_access_consents.guardian_id = excluded.guardian_id
          and public.minor_access_consents.consent_version = excluded.consent_version
        then public.minor_access_consents.child_consented_at
        else null
      end,
      consent_version = excluded.consent_version;
  end if;
end $$;

revoke all on function public.minor_access_status(uuid) from public, anon;
revoke all on function public.acknowledge_minor_access(uuid) from public, anon;
grant execute on function public.minor_access_status(uuid) to authenticated;
grant execute on function public.acknowledge_minor_access(uuid) to authenticated;

notify pgrst, 'reload schema';
