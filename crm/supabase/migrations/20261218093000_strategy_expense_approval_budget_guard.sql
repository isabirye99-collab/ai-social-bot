-- Prevent budget-line overspend at approval time while preserving pre-existing manual actual_spent values.
create or replace function public.guard_strategy_budget_expense_workflow()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  actor_role text;
  line_budget numeric(14,2);
  legacy_spent numeric(14,2);
  existing_commitments numeric(14,2);
begin
  select p.role::text into actor_role
  from public.profiles p
  where p.id = auth.uid() and p.is_active = true;

  if tg_op = 'INSERT' then
    if new.status not in ('draft','submitted') then
      raise exception 'New expenses must be draft or submitted for review.';
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if old.status = 'submitted' and new.status in ('approved','rejected') then
      if coalesce(actor_role, '') not in ('manager','admin','super_admin','finance') then
        raise exception 'Only Finance or an authorised manager can review expenses.';
      end if;
      if new.status = 'approved' then
        select b.planned_amount, b.actual_spent
          into line_budget, legacy_spent
        from public.strategy_budget_items b
        where b.id = new.budget_item_id
        for update;
        select coalesce(sum(e.amount), 0) into existing_commitments
        from public.strategy_budget_expenses e
        where e.budget_item_id = new.budget_item_id
          and e.status in ('approved','paid')
          and e.id <> new.id;
        if coalesce(legacy_spent, 0) + coalesce(existing_commitments, 0) + new.amount > coalesce(line_budget, 0) then
          raise exception 'Approval would exceed this budget line. Review legacy/manual spend, paid expenses and existing commitments first.';
        end if;
      end if;
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    elsif old.status = 'approved' and new.status = 'paid' then
      if coalesce(actor_role, '') not in ('manager','admin','super_admin','finance') then
        raise exception 'Only Finance or an authorised manager can record payment.';
      end if;
      new.paid_by := auth.uid();
      new.paid_at := now();
    else
      raise exception 'Invalid expense status transition.';
    end if;
  elsif old.status <> 'draft' then
    raise exception 'Submitted expenses cannot be edited; use the review workflow.';
  end if;

  new.updated_at := now();
  return new;
end;
$$;
