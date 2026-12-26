-- Let a physician read questions for patients they are connected to, including patient read receipts.
create policy care_questions_physician_read on public.care_questions
  for select to authenticated
  using (
    public.is_physician()
    and exists (
      select 1 from public.physician_links k
      where k.physician_id = (select auth.uid())
        and k.patient_id = care_questions.patient_id
        and (care_questions.physician_id is null or care_questions.physician_id = (select auth.uid()))
    )
  );
