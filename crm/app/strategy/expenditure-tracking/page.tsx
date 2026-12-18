"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

type Plan = { id: string; strategy_year: number; title: string };
type BudgetItem = { id: string; plan_id: string; category: string; item_name: string; planned_amount: number; actual_spent: number };
type Allocation = { id: string; intake_plan_id: string; budget_item_id: string; allocated_amount: number; notes: string | null };
type IntakePlan = { id: string; plan_id: string; intake_month: number };
type Expense = { id: string; plan_id: string; budget_item_id: string; intake_allocation_id: string | null; expense_date: string; description: string; payee: string | null; amount: number; payment_reference: string | null; receipt_reference: string | null; notes: string | null; status: "draft" | "submitted" | "approved" | "paid" | "rejected"; created_at: string };

const money = (n: number) => "UGX " + Number(n || 0).toLocaleString("en-UG", { maximumFractionDigits: 2 });
const label = (s: string) => s.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());
const statusClass = (s: string) => s === "paid" ? "bg-emerald-100 text-emerald-800" : s === "approved" ? "bg-blue-100 text-blue-800" : s === "rejected" ? "bg-rose-100 text-rose-800" : s === "submitted" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700";

export default function StrategyExpenditurePage() {
  const supabase = useMemo(() => createClient(), []);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [intakes, setIntakes] = useState<IntakePlan[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [planId, setPlanId] = useState("");
  const [itemId, setItemId] = useState("");
  const [allocationId, setAllocationId] = useState("");
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState("");
  const [payee, setPayee] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [receiptReference, setReceiptReference] = useState("");
  const [notes, setNotes] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [quickSpend, setQuickSpend] = useState<Record<string, { spent: boolean; amount: string }>>({});

  const load = useCallback(async () => {
    setError("");
    const [p, b, ip, a, e] = await Promise.all([
      supabase.from("strategy_plans").select("id,strategy_year,title").order("strategy_year", { ascending: false }),
      supabase.from("strategy_budget_items").select("id,plan_id,category,item_name,planned_amount,actual_spent").order("category").order("item_name"),
      supabase.from("strategy_intake_plans").select("id,plan_id,intake_month"),
      supabase.from("strategy_intake_budget_allocations").select("id,intake_plan_id,budget_item_id,allocated_amount,notes"),
      supabase.from("strategy_budget_expenses").select("id,plan_id,budget_item_id,intake_allocation_id,expense_date,description,payee,amount,payment_reference,receipt_reference,notes,status,created_at").order("expense_date", { ascending: false }).order("created_at", { ascending: false })
    ]);
    const issue = p.error || b.error || ip.error || a.error || e.error;
    if (issue) { setError("Could not load expenditure tracking. Apply the latest CRM Supabase migration and confirm your Strategy access. " + issue.message); return; }
    const planRows = (p.data || []) as Plan[];
    setPlans(planRows); setIntakes((ip.data || []) as IntakePlan[]);
    const budgetRows = (b.data || []) as BudgetItem[];
    setItems(budgetRows);
    setQuickSpend(current => { const next = { ...current }; for (const item of budgetRows) if (!(item.id in next)) next[item.id] = { spent: Number(item.actual_spent || 0) > 0, amount: Number(item.actual_spent || 0) > 0 ? String(item.actual_spent) : "" }; return next; });
    setAllocations((a.data || []) as Allocation[]); setExpenses((e.data || []) as Expense[]);
    setPlanId(current => planRows.some(x => x.id === current) ? current : (planRows[0]?.id || ""));
  }, [supabase]);

  useEffect(() => { void load(); }, [load]);
  const selectedItems = items.filter(x => x.plan_id === planId);
  const visibleExpenses = expenses.filter(x => x.plan_id === planId && (statusFilter === "all" || x.status === statusFilter));
  const budgetTotals = useMemo(() => selectedItems.reduce((t, item) => {
    const rows = expenses.filter(e => e.budget_item_id === item.id);
    const paid = rows.filter(e => e.status === "paid").reduce((n,e) => n + Number(e.amount), 0);
    const committed = rows.filter(e => e.status === "approved").reduce((n,e) => n + Number(e.amount), 0);
    const legacy = Number(item.actual_spent || 0);
    return { planned: t.planned + Number(item.planned_amount || 0), legacy: t.legacy + legacy, paid: t.paid + paid, committed: t.committed + committed, available: t.available + Number(item.planned_amount || 0) - legacy - paid - committed };
  }, { planned: 0, legacy: 0, paid: 0, committed: 0, available: 0 }), [selectedItems, expenses]);
  const lineStats = (item: BudgetItem) => {
    const rows = expenses.filter(e => e.budget_item_id === item.id);
    const paid = rows.filter(e => e.status === "paid").reduce((n,e) => n + Number(e.amount), 0);
    const committed = rows.filter(e => e.status === "approved").reduce((n,e) => n + Number(e.amount), 0);
    const pending = rows.filter(e => e.status === "submitted").reduce((n,e) => n + Number(e.amount), 0);
    const legacy = Number(item.actual_spent || 0);
    return { legacy, paid, committed, pending, available: Number(item.planned_amount || 0) - legacy - paid - committed };
  };
  const chosenItem = selectedItems.find(x => x.id === itemId);
  const chosenAllocations = allocations.filter(a => a.budget_item_id === itemId && intakes.some(i => i.id === a.intake_plan_id && i.plan_id === planId));

  async function saveQuickSpend() {
    setError(""); setNotice("");
    const rows = selectedItems.filter(item => quickSpend[item.id]?.spent);
    if (!rows.length) { setError("Tick Spent? beside at least one budget line and enter its amount."); return; }
    const invalid = rows.find(item => !Number.isFinite(Number(quickSpend[item.id]?.amount)) || Number(quickSpend[item.id]?.amount) <= 0);
    if (invalid) { setError("Enter a valid amount greater than zero for every budget line marked spent."); return; }
    setBusy(true);
    for (const item of rows) {
      const { error: saveError } = await supabase.from("strategy_budget_items").update({ actual_spent: Number(quickSpend[item.id].amount) }).eq("id", item.id).eq("plan_id", planId);
      if (saveError) { setBusy(false); setError("Could not save " + item.item_name + ": " + saveError.message + ". No further lines were processed."); return; }
    }
    setBusy(false);
    setNotice("Quick spend amounts saved to " + rows.length + " budget line(s). These are manual totals, not itemised payment records.");
    await load();
  }

  async function addExpense(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    const value = Number(amount);
    if (!planId || !itemId || !description.trim() || !Number.isFinite(value) || value <= 0) { setError("Choose a strategy year and budget line, and enter a description and valid amount."); return; }
    if (allocationId && !chosenAllocations.some(a => a.id === allocationId)) { setError("Select a valid intake allocation for this budget line."); return; }
    setBusy(true);
    const { data: auth } = await supabase.auth.getUser();
    const { error: saveError } = await supabase.from("strategy_budget_expenses").insert({
      plan_id: planId, budget_item_id: itemId, intake_allocation_id: allocationId || null,
      expense_date: expenseDate, description: description.trim(), payee: payee.trim() || null,
      amount: value, payment_reference: paymentReference.trim() || null,
      receipt_reference: receiptReference.trim() || null, notes: notes.trim() || null,
      status: "submitted", created_by: auth.user?.id || null
    });
    setBusy(false);
    if (saveError) { setError("Expense could not be saved: " + saveError.message); return; }
    setDescription(""); setPayee(""); setAmount(""); setPaymentReference(""); setReceiptReference(""); setNotes(""); setAllocationId("");
    setNotice("Expense submitted for review. It is not counted as paid expenditure until marked paid.");
    await load();
  }

  async function transition(expense: Expense, next: "approved" | "paid" | "rejected") {
    setError(""); setNotice("");
    if (next === "paid" && expense.status !== "approved") { setError("Only an approved expense can be marked paid."); return; }
    if ((next === "approved" || next === "rejected") && expense.status !== "submitted") { setError("Only submitted expenses can be reviewed."); return; }
    if (next === "paid" && !window.confirm("Confirm that UGX " + Number(expense.amount).toLocaleString() + " was actually paid and the payment evidence is recorded?")) return;
    setBusy(true);
    const { data: auth } = await supabase.auth.getUser();
    const patch: Record<string, unknown> = { status: next, updated_at: new Date().toISOString() };
    if (next === "approved" || next === "rejected") { patch.reviewed_by = auth.user?.id || null; patch.reviewed_at = new Date().toISOString(); }
    if (next === "paid") { patch.paid_by = auth.user?.id || null; patch.paid_at = new Date().toISOString(); }
    const { error: updateError } = await supabase.from("strategy_budget_expenses").update(patch).eq("id", expense.id).eq("status", expense.status);
    setBusy(false);
    if (updateError) { setError("Could not update expense: " + updateError.message); return; }
    setNotice("Expense status updated to " + label(next) + "."); await load();
  }

  return <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><Link href="/strategy" className="text-sm font-semibold text-emerald-800 hover:underline">← Back to Strategy</Link><h1 className="mt-2 text-2xl font-bold text-slate-900">Strategy Expenditure Tracking</h1><p className="mt-1 max-w-3xl text-sm text-slate-600">Record each expense against an existing annual budget line, optionally link it to an intake allocation, and track approval, payment evidence and remaining budget.</p></div>
      <label className="grid gap-1 text-xs font-semibold text-slate-600">Strategy year<select value={planId} onChange={e => { setPlanId(e.target.value); setItemId(""); setAllocationId(""); }} className="min-w-52 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">{plans.map(p => <option key={p.id} value={p.id}>{p.strategy_year} · {p.title}</option>)}</select></label>
    </header>
    {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {[["Overall budget", budgetTotals.planned], ["Total spent", budgetTotals.legacy + budgetTotals.paid], ["Approved, unpaid", budgetTotals.committed], ["Balance remaining", budgetTotals.available]].map(([title, value]) => <article key={String(title)} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{title}</p><p className="mt-2 text-lg font-bold text-slate-900">{money(Number(value))}</p>{title === "Total spent" && <p className="mt-1 text-xs text-slate-500">Manual totals + recorded paid expenses</p>}{title === "Balance remaining" && <p className="mt-1 text-xs text-slate-500">After spent amounts and approved unpaid expenses</p>}</article>)}
    </div>
    <section className="overflow-hidden rounded-xl border border-emerald-200 bg-white">
      <div className="border-b border-emerald-100 bg-emerald-50 p-4"><h2 className="font-semibold text-slate-900">Quick entry — mark what has already been spent</h2><p className="mt-1 text-sm text-slate-700">See every budget line together. Tick the items you have spent on, enter the total spent against each line, then save once. Existing amounts are prefilled and preserved unless changed. This records a line-level total, not individual receipts.</p></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-600"><tr><th className="px-4 py-3">Spent?</th><th className="px-4 py-3">Budget line</th><th className="px-4 py-3">Budget amount</th><th className="px-4 py-3">Amount spent (UGX)</th><th className="px-4 py-3">Balance after entry</th></tr></thead><tbody className="divide-y divide-slate-100">{selectedItems.map(item => { const draft = quickSpend[item.id] || { spent: false, amount: "" }; const stats = lineStats(item); const enteredSpend = draft.spent && draft.amount !== "" && Number.isFinite(Number(draft.amount)) ? Number(draft.amount) : Number(item.actual_spent || 0); const projectedBalance = Number(item.planned_amount || 0) - enteredSpend - stats.paid - stats.committed; return <tr key={item.id}><td className="px-4 py-3"><input type="checkbox" aria-label={"Mark " + item.item_name + " as spent"} checked={draft.spent} onChange={e => setQuickSpend(current => ({ ...current, [item.id]: { ...(current[item.id] || { amount: "" }), spent: e.target.checked } }))} className="h-4 w-4 accent-emerald-800" /></td><td className="px-4 py-3"><p className="font-medium text-slate-900">{item.item_name}</p><p className="text-xs text-slate-500">{item.category}</p></td><td className="px-4 py-3 whitespace-nowrap">{money(Number(item.planned_amount))}</td><td className="px-4 py-3"><input type="number" min="0" step="1" disabled={!draft.spent} value={draft.amount} onChange={e => setQuickSpend(current => ({ ...current, [item.id]: { ...(current[item.id] || { spent: false }), amount: e.target.value } }))} placeholder="Enter amount" className="w-full max-w-56 rounded-lg border border-slate-300 px-3 py-2 disabled:bg-slate-100" /></td><td className={"px-4 py-3 whitespace-nowrap font-bold " + (projectedBalance < 0 ? "text-rose-700" : "text-emerald-800")}>{money(projectedBalance)}{projectedBalance < 0 ? " · Over budget" : ""}</td></tr>; })}</tbody></table></div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4"><p className="text-xs text-slate-500">Only checked lines are saved. Unchecked lines are left unchanged.</p><button type="button" onClick={() => void saveQuickSpend()} disabled={busy || selectedItems.length === 0} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save all spent amounts"}</button></div>
    </section>
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold text-slate-900">Record an expense</h2><p className="mt-1 text-xs text-slate-500">New entries are submitted for review. Attach a document by recording its file/reference here; upload storage can be added separately.</p>
      <form onSubmit={addExpense} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="grid gap-1 text-xs font-medium text-slate-700">Budget line<select required value={itemId} onChange={e => { setItemId(e.target.value); setAllocationId(""); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Select budget line</option>{selectedItems.map(i => <option key={i.id} value={i.id}>{i.category} — {i.item_name}</option>)}</select></label>
        <label className="grid gap-1 text-xs font-medium text-slate-700">Intake allocation (optional)<select value={allocationId} onChange={e => setAllocationId(e.target.value)} disabled={!itemId} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Shared / annual budget</option>{chosenAllocations.map(a => { const intake = intakes.find(i => i.id === a.intake_plan_id); return <option key={a.id} value={a.id}>{intake ? new Date(2000, intake.intake_month - 1, 1).toLocaleString("en", { month: "long" }) : "Intake"} — {money(Number(a.allocated_amount))}</option>; })}</select></label>
        <label className="grid gap-1 text-xs font-medium text-slate-700">Expense date<input type="date" required value={expenseDate} onChange={e => setExpenseDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <label className="grid gap-1 text-xs font-medium text-slate-700 lg:col-span-2">Expense description<input required value={description} onChange={e => setDescription(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="What was purchased or paid for?" /></label>
        <label className="grid gap-1 text-xs font-medium text-slate-700">Amount (UGX)<input type="number" required min="1" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <label className="grid gap-1 text-xs font-medium text-slate-700">Supplier / payee<input value={payee} onChange={e => setPayee(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Supplier or recipient" /></label>
        <label className="grid gap-1 text-xs font-medium text-slate-700">Payment reference<input value={paymentReference} onChange={e => setPaymentReference(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <label className="grid gap-1 text-xs font-medium text-slate-700">Receipt / evidence reference<input value={receiptReference} onChange={e => setReceiptReference(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Receipt number or document link" /></label>
        <label className="grid gap-1 text-xs font-medium text-slate-700 sm:col-span-2 lg:col-span-3">Notes<textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        {chosenItem && <p className="sm:col-span-2 lg:col-span-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Selected line planned budget: <strong>{money(Number(chosenItem.planned_amount))}</strong>. Existing paid and approved amounts are shown below. A submitted expense does not reduce the available balance until approved.</p>}
        <button disabled={busy || !planId || selectedItems.length === 0} className="w-fit rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Submit expense"}</button>
      </form>
    </section>
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4"><div><h2 className="font-semibold text-slate-900">Budget line balances</h2><p className="mt-1 text-xs text-slate-500">Each row shows the budget line, its approved budget amount, total spent, approved amounts awaiting payment, and remaining balance.</p></div><span className="text-xs text-slate-500">{selectedItems.length} lines</span></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr>{["Budget line","Budget amount","Amount spent","Approved, not yet paid","Balance remaining"].map(x => <th key={x} className="px-4 py-3 font-semibold">{x}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{selectedItems.map(item => { const s = lineStats(item); const spent = s.legacy + s.paid; return <tr key={item.id}><td className="px-4 py-3"><p className="font-semibold text-slate-800">{item.item_name}</p><p className="mt-1 text-xs text-slate-500">{item.category}</p></td><td className="px-4 py-3 whitespace-nowrap">{money(Number(item.planned_amount))}</td><td className="px-4 py-3 whitespace-nowrap font-semibold text-amber-800">{money(spent)}</td><td className="px-4 py-3 whitespace-nowrap">{money(s.committed)}</td><td className={"px-4 py-3 whitespace-nowrap font-bold " + (s.available < 0 ? "text-rose-700" : "text-emerald-800")}>{money(s.available)}{s.available < 0 ? " · Over budget" : ""}</td></tr>; })}</tbody></table></div>
    </section>
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4"><div><h2 className="font-semibold text-slate-900">Expense register</h2><p className="mt-1 text-xs text-slate-500">Keep a traceable record of every submission, approval and payment.</p></div><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="all">All statuses</option>{["draft","submitted","approved","paid","rejected"].map(s => <option key={s} value={s}>{label(s)}</option>)}</select></div>
      <div className="divide-y divide-slate-100">{visibleExpenses.map(expense => { const item = items.find(i => i.id === expense.budget_item_id); return <article key={expense.id} className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_auto]"><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900">{expense.description}</h3><span className={"rounded-full px-2 py-1 text-[11px] font-semibold " + statusClass(expense.status)}>{label(expense.status)}</span></div><p className="mt-1 text-xs text-slate-600">{expense.expense_date} · {item?.item_name || "Budget line"} · {money(Number(expense.amount))}</p><p className="mt-1 text-xs text-slate-500">Payee: {expense.payee || "—"} · Payment ref: {expense.payment_reference || "—"} · Receipt/evidence: {expense.receipt_reference || "—"}</p>{expense.notes && <p className="mt-1 text-sm text-slate-600">{expense.notes}</p>}</div><div className="flex flex-wrap items-start gap-2">{expense.status === "submitted" && <><button disabled={busy} onClick={() => void transition(expense, "approved")} className="rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve</button><button disabled={busy} onClick={() => void transition(expense, "rejected")} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50">Reject</button></>}{expense.status === "approved" && <button disabled={busy} onClick={() => void transition(expense, "paid")} className="rounded-lg bg-blue-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Mark paid</button>}</div></article>; })}{visibleExpenses.length === 0 && <p className="p-6 text-sm text-slate-500">No expenses match this strategy year and filter.</p>}</div>
    </section>
  </main>;
}
