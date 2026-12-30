alter table public.patient_logs
  drop constraint if exists patient_logs_summary_check,
  add constraint patient_logs_summary_check
    check (char_length(summary) between 1 and 600);

create or replace function public.save_patient_log(
  p_physician_id uuid,
  p_conversation_id text,
  p_conversation_title text,
  p_summary text,
  p_signals jsonb,
  p_analysis_status text,
  p_message_count integer,
  p_last_message_at timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null
    or coalesce(p_analysis_status, '') not in ('complete', 'unavailable')
    or p_signals is null
    or jsonb_typeof(p_signals) <> 'array'
    or char_length(coalesce(p_conversation_id, '')) not between 4 and 40
    or char_length(coalesce(p_summary, '')) not between 1 and 600
    or char_length(coalesce(p_conversation_title, '')) > 120
    or coalesce(p_message_count, -1) < 0
  then raise exception 'patient log cannot be saved'; end if;

  if jsonb_array_length(p_signals) > 24 or octet_length(p_signals::text) > 6000
    or exists (
      select 1
      from jsonb_array_elements(p_signals) as items(value)
      where case
        when jsonb_typeof(value) <> 'object' then true
        when not (value ?& array['type', 'label', 'evidence']) then true
        when value - 'type' - 'label' - 'evidence' <> '{}'::jsonb then true
        else not (
          (
            value ->> 'type' = 'possible_severe_symptom'
            and value ->> 'label' = 'Possible severe symptom mentioned'
            and char_length(coalesce(value ->> 'evidence', '')) between 4 and 180
            and exists (
              select 1 from public.messages m
              where m.user_id = auth.uid() and m.conversation_id = p_conversation_id and m.role = 'user'
                and strpos(lower(m.content), lower(value ->> 'evidence')) > 0
            )
          )
          or (
            value ->> 'type' = 'communication_need'
            and (
              (value ->> 'evidence' = 'CONFUSED' and value ->> 'label' = 'Asked for clarification')
              or (value ->> 'evidence' = 'SIMPLER' and value ->> 'label' = 'Asked for simpler wording')
              or (value ->> 'evidence' = 'MORE_DETAIL' and value ->> 'label' = 'Asked for more detail')
              or (value ->> 'evidence' = 'SHORTER' and value ->> 'label' = 'Asked for a shorter answer')
              or (value ->> 'evidence' = 'LONGER' and value ->> 'label' = 'Asked for a longer answer')
              or (value ->> 'evidence' = 'UNDERSTOOD' and value ->> 'label' = 'Said they understood')
              or (value ->> 'evidence' = 'WANTS_EXAMPLE' and value ->> 'label' = 'Asked for an example')
              or (value ->> 'evidence' = 'WANTS_STEPS' and value ->> 'label' = 'Asked for steps')
            )
            and exists (
              select 1 from public.messages m
              cross join lateral jsonb_array_elements_text(
                case when jsonb_typeof(m.report -> 'signals') = 'array' then m.report -> 'signals' else '[]'::jsonb end
              ) as report_signal(value)
              where m.user_id = auth.uid() and m.conversation_id = p_conversation_id and m.role = 'assistant'
                and report_signal.value = items.value ->> 'evidence'
            )
          )
          or (
            value ->> 'type' = 'explicit_feeling'
            and (
              (value ->> 'evidence' = 'fear' and value ->> 'label' = 'Explicitly expressed fear')
              or (value ->> 'evidence' = 'confusion' and value ->> 'label' = 'Explicitly expressed confusion')
              or (value ->> 'evidence' = 'frustration' and value ->> 'label' = 'Explicitly expressed frustration')
              or (value ->> 'evidence' = 'sadness' and value ->> 'label' = 'Explicitly expressed sadness')
              or (value ->> 'evidence' = 'curiosity' and value ->> 'label' = 'Explicitly expressed curiosity')
              or (value ->> 'evidence' = 'embarrassment' and value ->> 'label' = 'Explicitly expressed embarrassment')
              or (value ->> 'evidence' = 'uncertainty' and value ->> 'label' = 'Explicitly expressed uncertainty')
            )
            and exists (
              select 1 from public.messages m
              where m.user_id = auth.uid() and m.conversation_id = p_conversation_id and m.role = 'assistant'
                and m.report -> 'psych' ->> 'expressed' = 'true'
                and m.report -> 'psych' ->> 'type' = value ->> 'evidence'
            )
          )
          or (
            value ->> 'type' = 'individual_medical_question'
            and value ->> 'label' = 'Individualized medical advice question routed to care team'
            and value ->> 'evidence' = 'INDIVIDUAL_ADVICE_REDIRECT'
            and exists (
              select 1 from public.messages m
              where m.user_id = auth.uid() and m.conversation_id = p_conversation_id and m.role = 'assistant'
                and m.report ->> 'safety' = 'INDIVIDUAL_ADVICE_REDIRECT'
            )
          )
        )
      end
    )
    or not exists (select 1 from public.physician_links k where k.physician_id = p_physician_id and k.patient_id = auth.uid())
    or not exists (select 1 from public.conversations c where c.user_id = auth.uid() and c.id = p_conversation_id)
  then raise exception 'patient log cannot be saved'; end if;

  insert into public.patient_logs (
    physician_id, patient_id, conversation_id, conversation_title, summary, signals,
    signals_version, analysis_status, message_count, last_message_at, updated_at
  )
  values (
    p_physician_id, auth.uid(), p_conversation_id, left(p_conversation_title, 120),
    p_summary, p_signals, 3, p_analysis_status, p_message_count,
    coalesce(p_last_message_at, now()), now()
  )
  on conflict (physician_id, patient_id, conversation_id) do update set
    conversation_title = excluded.conversation_title,
    summary = excluded.summary,
    signals = excluded.signals,
    signals_version = excluded.signals_version,
    analysis_status = excluded.analysis_status,
    message_count = excluded.message_count,
    last_message_at = excluded.last_message_at,
    updated_at = now();
end $$;

revoke all on function public.save_patient_log(uuid, text, text, text, jsonb, text, integer, timestamptz) from public, anon;
grant execute on function public.save_patient_log(uuid, text, text, text, jsonb, text, integer, timestamptz) to authenticated;
