-- Enforce referral verification and commission approval rules in the database.
-- No existing rows are modified by this trigger definition.
create or replace function public.guard_referral_commission_state()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  response_verification text;
  response_match text;
begin
  select verification_status, match_status
    into response_verification, response_match
    from public.student_source_responses
    where id = new.source_response_id;

  if new.status in ('verified','pending_approval','approved','payable','paid') then
    if response_verification is distinct from 'verified'
       or response_match is distinct from 'matched'
       or new.admission_id is null then
      raise exception 'Referral commission requires a verified source response matched to an admission record.';
    end if;
  end if;

  if new.status in ('approved','payable','paid') then
    if coalesce(new.first_semester_tuition_fee, 0) <= 0 then
      raise exception 'A verified first-semester tuition fee is required before approval.';
    end if;
    new.commission_rate := 5.00;
    new.commission_amount := round(new.first_semester_tuition_fee * 0.05, 2);
  end if;

  if new.status = 'approved' and new.approved_by is null then
    raise exception 'An authorised approver must be recorded.';
  end if;

  if new.status = 'paid' and (
    new.paid_by is null or nullif(btrim(coalesce(new.payment_reference, '')), '') is null
  ) then
    raise exception 'A payment reference and authorised payer must be recorded before marking paid.';
  end if;

  return new;
end;
$$;

drop trigger if exists referral_commission_state_guard on public.referral_commissions;
create trigger referral_commission_state_guard
before insert or update on public.referral_commissions
for each row execute function public.guard_referral_commission_state();
