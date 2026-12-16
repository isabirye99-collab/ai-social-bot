"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Profile = { id: string; full_name: string | null; role: string | null; is_active: boolean | null };
type LeadSummary = { id: string; name: string | null; phone: string | null; intake_year: number | null; intake_month: number | null; status: string | null; follow_up_status: string | null };
type Interaction = { id: string; lead_id: string | null; channel: string | null; response: string | null; outcome: string | null; assigned_to: string | null; contacted_at: string | null; created_by: string | null; notes?: string | null; follow_up_at?: string | null; lead?: LeadSummary | LeadSummary[] | null };
type CalendarDay = { calendar_date: string; title: string; day_type: "public_holiday" | "ciu_closure" | "working_day"; is_active: boolean };
type Absence = { salesperson_id: string; absence_date: string; day_fraction: number; status: string };
type Period = "daily" | "weekly" | "monthly";

const supabase = createClient();
const managementRoles = ["super_admin", "admin", "manager"];
const OUTCOMES = ["Interested", "Applied", "Application Submitted", "Admitted", "Paid Application Fee", "Acceptance Fee Paid", "Paid Acceptance Fee", "Enrolled", "Follow up later", "Not interested", "Financial issues", "Lost Leads", "No Answer", "Unreachable", "Wrong Number", "Dropped"];

function eatDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values: Record<string, string> = {};
  for (const part of parts) if (part.type !== "literal") values[part.type] = part.value;
  return `${values.year}-${values.month}-${values.day}`;
}
function periodBoundsEAT(day: string, period: Period) {
  const [year, month, date] = day.split("-").map(Number);
  const selectedUtc = new Date(Date.UTC(year, month - 1, date));
  let startDay = day;
  let endDay = day;
  if (period === "weekly") {
    const weekday = (selectedUtc.getUTCDay() + 6) % 7;
    const monday = new Date(selectedUtc.getTime() - weekday * 86400000);
    const sundayAfter = new Date(monday.getTime() + 7 * 86400000);
    startDay = monday.toISOString().slice(0, 10);
    endDay = sundayAfter.toISOString().slice(0, 10);
  } else if (period === "monthly") {
    const first = new Date(Date.UTC(year, month - 1, 1));
    const next = new Date(Date.UTC(year, month, 1));
    startDay = first.toISOString().slice(0, 10);
    endDay = next.toISOString().slice(0, 10);
  } else {
    const next = new Date(selectedUtc.getTime() + 86400000);
    endDay = next.toISOString().slice(0, 10);
  }
  return {
    start: new Date(`${startDay}T00:00:00+03:00`).toISOString(),
    end: new Date(`${endDay}T00:00:00+03:00`).toISOString(),
  };
}
function dateLabel(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-UG", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
function csvCell(value: string | number) {
  return `"${String(value).replace(/"/g, '""')}"`;
}
function leadOf(item: Interaction): LeadSummary | null {
  return Array.isArray(item.lead) ? item.lead[0] || null : item.lead || null;
}
function normalize(value: string | null | undefined) {
  return (value || "").trim().toLowerCase();
}

export default function ContactPerformanceReportPage() {
  const router = useRouter();
  const [staff, setStaff] = useState<Profile[]>([]);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [calendar, setCalendar] = useState<CalendarDay[]>([]);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => eatDateKey());
  const [period, setPeriod] = useState<Period>("monthly");
  const [selectedIntake, setSelectedIntake] = useState("all");
  const [selectedStaff, setSelectedStaff] = useState("all");
  const [view, setView] = useState<"summary" | "outcomes" | "details">("summary");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshedAt, setRefreshedAt] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) { router.replace("/login"); return; }
      const { data: current, error: profileError } = await supabase.from("profiles").select("id,full_name,role,is_active").eq("id", user.id).maybeSingle();
      if (profileError) throw profileError;
      if (!current) { router.replace("/dashboard"); return; }
      const currentProfile = current as Profile;
      const management = managementRoles.includes(currentProfile.role || "");
      if (!management && currentProfile.role !== "salesperson") {
        setError("This report is available to salespeople and authorised management only.");
        return;
      }
      const { start, end } = periodBoundsEAT(selectedDate, period);
      const [staffResult, interactionResult, calendarResult, absenceResult] = await Promise.all([
        supabase.from("profiles").select("id,full_name,role,is_active").eq("role", "salesperson").order("full_name"),
        supabase.from("engagement_interactions").select("id,lead_id,channel,response,outcome,assigned_to,contacted_at,created_by,notes,follow_up_at,lead:leads(id,name,phone,intake_year,intake_month,status,follow_up_status)").gte("contacted_at", start).lt("contacted_at", end).order("contacted_at", { ascending: false }).range(0, 9999),
        period === "daily" ? supabase.from("ciu_working_calendar").select("calendar_date,title,day_type,is_active").eq("calendar_date", selectedDate) : Promise.resolve({ data: [], error: null }),
        period === "daily" ? supabase.from("salesperson_absence_requests").select("salesperson_id,absence_date,day_fraction,status").eq("absence_date", selectedDate).eq("status", "approved") : Promise.resolve({ data: [], error: null }),
      ]);
      for (const result of [staffResult, interactionResult, calendarResult, absenceResult]) if (result.error) throw result.error;
      setStaff(((staffResult.data || []) as Profile[]).filter(person => management || person.id === user.id));
      setInteractions((interactionResult.data || []) as Interaction[]);
      setCalendar((calendarResult.data || []) as CalendarDay[]);
      setAbsences((absenceResult.data || []) as Absence[]);
      setRefreshedAt(new Intl.DateTimeFormat("en-UG", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" }).format(new Date()));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load contact performance. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [router, selectedDate, period]);

  useEffect(() => { void load(); }, [load]);

  const report = useMemo(() => {
    const override = calendar.find(day => day.calendar_date === selectedDate && day.is_active);
    const weekday = new Date(`${selectedDate}T12:00:00Z`).getUTCDay();
    const workingDay = override ? override.day_type === "working_day" : weekday !== 0 && weekday !== 6;
    const visibleStaffIds = new Set(staff.map(person => person.id));
    const filtered = interactions.filter(item => {
      const lead = leadOf(item);
      const creditedTo = item.created_by && visibleStaffIds.has(item.created_by) ? item.created_by : item.assigned_to;
      if (!creditedTo || !visibleStaffIds.has(creditedTo)) return false;
      if (selectedStaff !== "all" && creditedTo !== selectedStaff) return false;
      if (selectedIntake !== "all") {
        const [year, month] = selectedIntake.split("-").map(Number);
        if (lead?.intake_year !== year || lead?.intake_month !== month) return false;
      }
      return true;
    });
    const calls = filtered.filter(item => normalize(item.channel) === "outgoing_call");
    const answered = calls.filter(item => normalize(item.response) === "answered");
    const uniqueStudents = new Set(answered.filter(item => item.lead_id).map(item => item.lead_id)).size;
    const rows = staff.filter(person => selectedStaff === "all" || person.id === selectedStaff).map(person => {
      const credited = filtered.filter(item => (item.created_by && visibleStaffIds.has(item.created_by) ? item.created_by : item.assigned_to) === person.id);
      const outgoing = credited.filter(item => normalize(item.channel) === "outgoing_call");
      const answeredCalls = outgoing.filter(item => normalize(item.response) === "answered");
      const unique = new Set(answeredCalls.filter(item => item.lead_id).map(item => item.lead_id)).size;
      const outcomes: Record<string, number> = {};
      for (const item of outgoing) {
        const key = item.outcome?.trim() || "No outcome recorded";
        outcomes[key] = (outcomes[key] || 0) + 1;
      }
      const absence = Math.min(1, absences.filter(item => item.salesperson_id === person.id).reduce((sum, item) => sum + Number(item.day_fraction || 0), 0));
      const target = period === "daily" && workingDay ? Math.max(0, Math.round(50 * (1 - absence))) : 0;
      return { ...person, attempts: outgoing.length, answered: answeredCalls.length, unanswered: outgoing.filter(item => normalize(item.response) !== "answered").length, contacted: unique, target, absence, outcomes, status: period !== "daily" ? "Period summary" : target === 0 ? "No target today" : unique >= target ? "Target achieved" : unique > 0 ? "Below target" : "No qualifying calls" };
    }).sort((a, b) => b.contacted - a.contacted || (a.full_name || "").localeCompare(b.full_name || ""));
    const outcomes: Record<string, number> = {};
    for (const item of calls) {
      const key = item.outcome?.trim() || "No outcome recorded";
      outcomes[key] = (outcomes[key] || 0) + 1;
    }
    const leadStages = new Map<string, string[]>();
    for (const item of filtered) {
      const lead = leadOf(item);
      if (!item.lead_id || !lead) continue;
      const stageValues = [normalize(lead.status), normalize(lead.follow_up_status)];
      leadStages.set(item.lead_id, [...(leadStages.get(item.lead_id) || []), ...stageValues]);
    }
    const hasStage = (stages: string[]) => [...leadStages.entries()].filter(([, values]) => values.some(value => stages.includes(value))).length;
    const applications = hasStage(["applied", "application submitted", "paid application fee", "admitted", "acceptance fee paid", "paid acceptance fee", "enrolled"]);
    const admitted = hasStage(["admitted", "enrolled"]);
    const enrolled = hasStage(["enrolled"]);
    return { rows, calls: calls.length, answeredCalls: answered.length, unansweredCalls: calls.length - answered.length, uniqueStudents, outcomes, applications, admitted, enrolled, interactions: filtered, workingDay, holiday: override?.title || "" };
  }, [staff, interactions, calendar, absences, selectedDate, period, selectedIntake, selectedStaff]);

  const exportCsv = () => {
    const rows = [
      ["CIU Sales Call Outcomes & Recruitment Performance"],
      ["Period", period], ["Reference date (EAT)", selectedDate], ["Intake", selectedIntake === "all" ? "All intakes" : selectedIntake],
      ["Salesperson", selectedStaff === "all" ? "All visible salespeople" : staff.find(p => p.id === selectedStaff)?.full_name || selectedStaff],
      ["Generated at (EAT)", refreshedAt], [],
      ["Salesperson", "Call attempts", "Answered", "Unanswered", "Unique students reached", "Target", "Status"],
      ...report.rows.map(person => [person.full_name || "Salesperson", person.attempts, person.answered, person.unanswered, person.contacted, person.target, person.status]),
      [], ["Call date (EAT)", "Student", "Phone", "Salesperson", "Channel", "Response", "Outcome", "Notes", "Next follow-up", "Recruitment status", "Intake"],
      ...report.interactions.map(item => {
        const lead = leadOf(item);
        const credited = item.created_by && staff.some(p => p.id === item.created_by) ? item.created_by : item.assigned_to;
        return [dateLabel(item.contacted_at), lead?.name || "Unlinked contact", lead?.phone || "", staff.find(p => p.id === credited)?.full_name || "", item.channel || "", item.response || "", item.outcome || "No outcome recorded", item.notes || "", dateLabel(item.follow_up_at || null), lead?.status || lead?.follow_up_status || "", lead?.intake_year && lead?.intake_month ? `${lead.intake_month}/${lead.intake_year}` : "Unspecified"];
      }),
    ];
    const csv = rows.map(row => row.map((cell: string | number) => csvCell(cell)).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const anchor = document.createElement("a"); anchor.href = url;
    anchor.download = `ciu-sales-call-outcomes-${period}-${selectedDate}.csv`; anchor.click(); URL.revokeObjectURL(url);
  };

  const intakeOptions: { value: string; label: string }[] = [{ value: "all", label: "All intakes" }];
  for (let year = 2026; year <= new Date().getFullYear() + 2; year++) for (const [month, name] of [[2, "February"], [4, "April"], [8, "August"], [11, "November"]] as [number, string][]) intakeOptions.push({ value: `${year}-${month}`, label: `${name} ${year}` });
  const periodLabel = period === "daily" ? `Day of ${selectedDate}` : period === "weekly" ? `Week containing ${selectedDate}` : new Intl.DateTimeFormat("en-UG", { timeZone: "Africa/Kampala", month: "long", year: "numeric" }).format(new Date(`${selectedDate}T12:00:00+03:00`));

  const inputStyle: React.CSSProperties = { border: "1px solid #cbded1", borderRadius: 8, padding: "10px 12px", color: "#173d34", background: "#fff", font: "inherit", minWidth: 150 };
  const cardStyle: React.CSSProperties = { background: "#fff", border: "1px solid #dfe9e3", borderRadius: 12, padding: 16 };
  return <main className="ciu-page" style={{ padding: "28px clamp(16px,3vw,34px) 48px", color: "#173d34" }}>
    <header style={{ background: "#fff", border: "1px solid #dfe9e3", borderRadius: 16, padding: "22px clamp(16px,3vw,28px)", marginBottom: 18, boxShadow: "0 5px 20px rgba(19,62,45,.035)" }}>
      <h1 style={{ margin: "0 0 9px", fontSize: "clamp(25px,3vw,34px)", fontWeight: 850 }}>Sales Call Outcomes & Recruitment Performance</h1>
      <p style={{ margin: 0, color: "#61776a", fontSize: 13, lineHeight: 1.6 }}>Review call activity, recorded outcomes and student recruitment progress for a selected period.</p>
      <div style={{ display: "flex", alignItems: "end", flexWrap: "wrap", gap: 10, marginTop: 18 }}>
        <label style={{ display: "grid", gap: 6, color: "#4e665a", fontSize: 11, fontWeight: 800 }}>REPORT PERIOD<select value={period} onChange={event => setPeriod(event.target.value as Period)} style={inputStyle}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
        <label style={{ display: "grid", gap: 6, color: "#4e665a", fontSize: 11, fontWeight: 800 }}>REFERENCE DATE<input type="date" value={selectedDate} onChange={event => { if (event.target.value) setSelectedDate(event.target.value); }} required style={inputStyle} /></label>
        <label style={{ display: "grid", gap: 6, color: "#4e665a", fontSize: 11, fontWeight: 800 }}>INTAKE<select value={selectedIntake} onChange={event => setSelectedIntake(event.target.value)} style={inputStyle}>{intakeOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label style={{ display: "grid", gap: 6, color: "#4e665a", fontSize: 11, fontWeight: 800 }}>SALESPERSON<select value={selectedStaff} onChange={event => setSelectedStaff(event.target.value)} style={inputStyle}><option value="all">All salespeople</option>{staff.map(person => <option key={person.id} value={person.id}>{person.full_name || "Salesperson"}</option>)}</select></label>
        <button type="button" onClick={() => void load()} disabled={loading} style={{ border: 0, borderRadius: 8, padding: "11px 15px", background: "#106053", color: "#fff", fontWeight: 800, cursor: loading ? "wait" : "pointer" }}>{loading ? "Refreshing…" : "Refresh report"}</button>
        <button type="button" onClick={exportCsv} disabled={loading} style={{ border: "1px solid #bfd8c8", borderRadius: 8, padding: "10px 14px", background: "#fff", color: "#176849", fontWeight: 800 }}>Export CSV for Excel</button>
      </div>
      <p style={{ margin: "12px 0 0", color: "#61776a", fontSize: 12 }}>Showing: <strong>{periodLabel}</strong> · Updated {refreshedAt || "after refresh"}</p>
    </header>
    {error && <div role="alert" style={{ background: "#fff8f7", border: "1px solid #f0ceca", color: "#922d25", padding: 14, borderRadius: 10, marginBottom: 16 }}>{error}</div>}
    {loading ? <div style={cardStyle}>Loading call outcomes and recruitment performance…</div> : !error && <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(165px,1fr))", gap: 12, marginBottom: 18 }}>
        {[{ label: "Call attempts", value: report.calls }, { label: "Answered calls", value: report.answeredCalls }, { label: "Unanswered calls", value: report.unansweredCalls }, { label: "Unique students reached", value: report.uniqueStudents }, { label: "Leads at application stage or beyond", value: report.applications }, { label: "Admitted or enrolled", value: report.admitted }, { label: "Enrolled", value: report.enrolled }].map(item => <div key={item.label} style={cardStyle}><div style={{ color: "#708278", fontSize: 11 }}>{item.label}</div><div style={{ marginTop: 8, fontSize: 28, fontWeight: 850, color: "#145848" }}>{item.value}</div></div>)}
      </div>
      <nav style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        {[{ value: "summary", label: "Management summary" }, { value: "outcomes", label: "Call outcomes" }, { value: "details", label: "Detailed call register" }].map(item => <button key={item.value} type="button" onClick={() => setView(item.value as typeof view)} style={{ border: "1px solid " + (view === item.value ? "#106053" : "#d5e2d9"), borderRadius: 9, padding: "10px 13px", background: view === item.value ? "#eaf5ef" : "#fff", color: "#174f40", fontWeight: 800 }}>{item.label}</button>)}
      </nav>
      {view === "summary" && <section style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", background: "#f0f8f3", borderBottom: "1px solid #dce9e1" }}><h2 style={{ margin: 0, fontSize: 16, fontWeight: 850 }}>Salesperson performance</h2><p style={{ margin: "5px 0 0", fontSize: 11, color: "#61776a" }}>{period === "daily" ? (report.workingDay ? "Official working day" : "Weekend / non-working day") + (report.holiday ? ` · ${report.holiday}` : "") + " · Daily contact target is shown" : "Period totals; daily target is not applied to weekly or monthly totals."}</p></div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}><thead><tr style={{ textAlign: "left", color: "#52665a", fontSize: 11, background: "#fbfdfb" }}>{["Salesperson", "Call attempts", "Answered", "Unanswered", "Unique students", "Daily target", "Status"].map(label => <th key={label} style={{ padding: "11px 12px", borderBottom: "1px solid #e2e8e3" }}>{label}</th>)}</tr></thead><tbody>{report.rows.map(person => <tr key={person.id}><td style={{ padding: 12, borderBottom: "1px solid #eef2ef", fontSize: 12, fontWeight: 750 }}>{person.full_name || "Salesperson"}</td><td style={{ padding: 12, borderBottom: "1px solid #eef2ef", fontSize: 12 }}>{person.attempts}</td><td style={{ padding: 12, borderBottom: "1px solid #eef2ef", fontSize: 12 }}>{person.answered}</td><td style={{ padding: 12, borderBottom: "1px solid #eef2ef", fontSize: 12 }}>{person.unanswered}</td><td style={{ padding: 12, borderBottom: "1px solid #eef2ef", fontSize: 12 }}>{person.contacted}</td><td style={{ padding: 12, borderBottom: "1px solid #eef2ef", fontSize: 12 }}>{period === "daily" ? person.target : "—"}{period === "daily" && person.absence > 0 ? <div style={{ color: "#718078", fontSize: 10 }}>{Math.round(person.absence * 100)}% approved absence</div> : null}</td><td style={{ padding: 12, borderBottom: "1px solid #eef2ef", fontSize: 11, fontWeight: 750 }}>{person.status}</td></tr>)}</tbody></table></div>
        {!report.rows.length && <div style={{ padding: 18, color: "#718078", fontSize: 12 }}>No salesperson records are available for this report.</div>}
      </section>}
      {view === "outcomes" && <section style={{ ...cardStyle, padding: 0, overflow: "hidden" }}><div style={{ padding: "14px 16px", background: "#f0f8f3", borderBottom: "1px solid #dce9e1" }}><h2 style={{ margin: 0, fontSize: 16, fontWeight: 850 }}>Recorded call outcomes</h2><p style={{ margin: "5px 0 0", fontSize: 11, color: "#61776a" }}>Counts are based on saved interaction records, not inferred student progress.</p></div><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10, padding: 14 }}>{[...OUTCOMES, "No outcome recorded", ...Object.keys(report.outcomes).filter(key => !OUTCOMES.includes(key) && key !== "No outcome recorded")].map(outcome => <div key={outcome} style={{ border: "1px solid #e1eae4", borderRadius: 10, padding: 12 }}><div style={{ fontSize: 12, color: "#52665a" }}>{outcome}</div><div style={{ marginTop: 5, fontSize: 24, fontWeight: 850, color: "#145848" }}>{report.outcomes[outcome] || 0}</div></div>)}</div></section>}
      {view === "details" && <section style={{ ...cardStyle, padding: 0, overflow: "hidden" }}><div style={{ padding: "14px 16px", background: "#f0f8f3", borderBottom: "1px solid #dce9e1" }}><h2 style={{ margin: 0, fontSize: 16, fontWeight: 850 }}>Detailed call register</h2><p style={{ margin: "5px 0 0", fontSize: 11, color: "#61776a" }}>Every recorded interaction in the selected period and filters.</p></div><div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1050 }}><thead><tr style={{ textAlign: "left", color: "#52665a", fontSize: 11, background: "#fbfdfb" }}>{["Date / time (EAT)", "Student / contact", "Phone", "Salesperson", "Response", "Outcome", "Next follow-up", "Recruitment stage", "Intake", "Notes"].map(label => <th key={label} style={{ padding: "11px 12px", borderBottom: "1px solid #e2e8e3" }}>{label}</th>)}</tr></thead><tbody>{report.interactions.map(item => { const lead = leadOf(item); const credited = item.created_by && staff.some(p => p.id === item.created_by) ? item.created_by : item.assigned_to; return <tr key={item.id}>{[dateLabel(item.contacted_at), lead?.name || "Unlinked contact", lead?.phone || "—", staff.find(p => p.id === credited)?.full_name || "—", item.response || "—", item.outcome || "No outcome recorded", dateLabel(item.follow_up_at || null), lead?.status || lead?.follow_up_status || "—", lead?.intake_year && lead?.intake_month ? `${lead.intake_month}/${lead.intake_year}` : "Unspecified", item.notes || "—"].map((value, index) => <td key={index} style={{ padding: 11, borderBottom: "1px solid #eef2ef", fontSize: 11, verticalAlign: "top", maxWidth: index === 9 ? 260 : undefined }}>{value}</td>)}</tr>; })}</tbody></table></div>{!report.interactions.length && <div style={{ padding: 18, color: "#718078", fontSize: 12 }}>No interactions match the selected period and filters.</div>}</section>}
      <p style={{ color: "#718078", fontSize: 11, lineHeight: 1.7, marginTop: 14 }}>Call outcomes reflect what staff recorded. Application, admission and enrolment status is shown from linked CRM lead records where available; it is not assumed that a call caused the recruitment outcome. Intake filters use the linked lead's recorded intake. Report timestamps use East Africa Time (Kampala).</p>
    </>}
  </main>;
}
