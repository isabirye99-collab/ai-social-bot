-- Strategy expenditure register: item-level transactions linked to annual budget lines and optional intake allocations.
create table if not exists public.strategy_budget_expenses (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.strategy_plans(id) on delete cascade,
  budget_item_id uuid not null references public.strategy_budget_items(id) on delete restrict,
  intake_allocation_id uuid references public.strategy_intake_budget_allocations(id) on delete set null,
  expense_date date not null default current_date,
  description text not null,
  payee text,
  amount numeric(14,2) not null check (amount > 0),
  payment_reference text,
  receipt_reference text,
  notes text,
  status text not null default 'draft' check (status in ('draft','submitted','approved','paid','rejected')),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  paid_by uuid references auth.users(id) on delete set null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists strategy_budget_expenses_plan_idx on public.strategy_budget_expenses(plan_id);
create index if not exists strategy_budget_expenses_item_idx on public.strategy_budget_expenses(budget_item_id);
create index if not exists strategy_budget_expenses_allocation_idx on public.strategy_budget_expenses(intake_allocation_id);
create index if not exists strategy_budget_expenses_status_idx on public.strategy_budget_expenses(status);
alter table public.strategy_budget_expenses enable row level security;
drop policy if exists strategy_budget_expenses_staff_access on public.strategy_budget_expenses;
create policy strategy_budget_expenses_staff_access on public.strategy_budget_expenses
  for all to authenticated using (private.is_strategy_staff()) with check (private.is_strategy_staff());
