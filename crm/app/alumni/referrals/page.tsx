"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

type AlumniOption = { id: string; full_name: string; alumni_id: string };
type Referral = {
  id: string;
  alumni_id: string;
  referred_student_name: string;
  referred_student_phone: string | null;
  referred_student_email: string | null;
  program: string | null;
  intake: string | null;
  enrollment_status: string;
  incentive_status: string | null;
  notes: string | null;
  created_at: string;
  alumni: { full_name: string; alumni_id: string } | null;
};

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e4ebe6", borderRadius: 14, padding: 18, boxShadow: "0 4px 16px rgba(20,54,39,.035)" };
const field: React.CSSProperties = { display: "block", width: "100%", boxSizing: "border-box", marginTop: 6, height: 40, padding: "0 10px", border: "1px solid #dce5df", borderRadius: 8, background: "#fff", color: "#173d34" };
const primary: React.CSSProperties = { border: 0, borderRadius: 8, padding: "9px 13px", background: "#106053", color: "#fff", fontWeight: 750, cursor: "pointer" };
const secondary: React.CSSProperties = { border: "1px solid #d9e4dd", borderRadius: 8, padding: "8px 11px", background: "#fff", color: "#106053", fontWeight: 700, cursor: "pointer" };
const dateKey = (value: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
const monthKey = (value: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit" }).format(new Date(value));

export default function AlumniReferralsPage() {
  const supabase = createClient();
  const [items, setItems] = useState<Referral[]>([]);
  const [alumni, setAlumni] = useState<AlumniOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showRegister, setShowRegister] = useState(false);
  const [search, setSearch] = useState("");
  const [intakeFilter, setIntakeFilter] = useState("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ alumni_id: "", referred_student_name: "", referred_student_phone: "", referred_student_email: "", program: "", intake: "", notes: "" });

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const [referralsResult, alumniResult] = await Promise.all([
      supabase.from("alumni_referrals")
        .select("id,alumni_id,referred_student_name,referred_student_phone,referred_student_email,program,intake,enrollment_status,incentive_status,notes,created_at,alumni(full_name,alumni_id)")
        .order("created_at", { ascending: false }).limit(500),
      supabase.from("alumni").select("id,full_name,alumni_id").order("full_name").limit(2000)
    ]);
    const failure = referralsResult.error || alumniResult.error;
    if (failure) setError(failure.message);
    else {
      setItems((referralsResult.data || []) as unknown as Referral[]);
      setAlumni((alumniResult.data || []) as AlumniOption[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => { void load(); }, [load]);

  async function save(e: FormEvent) {
    e.preventDefault(); setSaving(true); setError(""); setNotice("");
    const { error: saveError } = await supabase.from("alumni_referrals").insert({
      alumni_id: form.alumni_id.trim(), referred_student_name: form.referred_student_name.trim(),
      referred_student_phone: form.referred_student_phone || null, referred_student_email: form.referred_student_email || null,
      program: form.program || null, intake: form.intake || null, notes: form.notes || null,
      enrollment_status: "referred", incentive_status: "pending"
    });
    if (saveError) setError(saveError.message);
    else {
      setNotice("Referral recorded successfully."); setShowForm(false);
      setForm({ alumni_id: "", referred_student_name: "", referred_student_phone: "", referred_student_email: "", program: "", intake: "", notes: "" });
      await load();
    }
    setSaving(false);
  }

  async function update(item: Referral, key: "enrollment_status" | "incentive_status", value: string) {
    setError(""); setNotice("");
    const { error: updateError } = await supabase.from("alumni_referrals").update({ [key]: value }).eq("id", item.id);
    if (updateError) setError(updateError.message);
    else { setNotice("Referral updated."); await load(); }
  }

  const intakeOptions = Array.from(new Set(items.map(x => (x.intake || "").trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b));
  const scopedItems = items.filter(x => intakeFilter === "all" || (x.intake || "").trim() === intakeFilter);
  const referred = scopedItems.length;
  const enrolled = scopedItems.filter(x => x.enrollment_status === "enrolled").length;
  const pending = scopedItems.filter(x => ["referred", "contacted", "applied", "admitted"].includes(x.enrollment_status)).length;
  const incentives = scopedItems.filter(x => x.incentive_status === "pending").length;
  const today = dateKey(new Date());
  const thisMonth = monthKey(new Date());
  const referralsToday = scopedItems.filter(x => dateKey(x.created_at) === today).length;
  const referralsThisMonth = scopedItems.filter(x => monthKey(x.created_at) === thisMonth).length;
  const visibleItems = scopedItems.filter(x => !search.trim() || [x.referred_student_name, x.referred_student_phone, x.referred_student_email, x.program, x.intake, x.alumni?.full_name, x.alumni?.alumni_id].some(v => (v || "").toLowerCase().includes(search.trim().toLowerCase())));

  return <main style={{ maxWidth: 1600, margin: "0 auto", padding: "24px clamp(16px,3vw,34px) 48px", color: "#173d34" }}>
    <Link href="/alumni" style={{ color: "#106053", fontSize: 12, fontWeight: 750, textDecoration: "none" }}>← Alumni directory</Link>
    <div style={{ border: "1px solid #d8eee1", borderRadius: 18, padding: "22px clamp(18px,3vw,30px)", background: "linear-gradient(110deg,#ecf8f0 0%,#ffffff 54%,#f4fbe9 100%)", margin: "14px 0 20px" }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}><div><div style={{ color: "#106053", fontSize: 11, fontWeight: 800, letterSpacing: 1.6 }}>ALUMNI AMBASSADORS</div><h1 style={{ margin: "7px 0", fontSize: 30, lineHeight: 1.2, fontWeight: 900, letterSpacing: "-.6px", color: "#123b30" }}>Alumni Referrals</h1><p style={{ margin: 0, color: "#62766c", fontSize: 13, lineHeight: 1.7 }}>Track graduate referrals, admissions progress and recruitment incentives.</p></div><div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}><button style={secondary} onClick={() => setShowRegister(v => !v)}>{showRegister ? "Hide register" : "View all referrals"}</button><button style={primary} onClick={() => setShowForm(v => !v)}>{showForm ? "Hide form" : "+ Record referral"}</button></div></div><div style={{ marginTop: 16, display: "inline-flex", flexDirection: "column", gap: 3, border: "1px solid #dcece1", borderRadius: 10, padding: "9px 12px", background: "rgba(255,255,255,.8)" }}><span style={{ fontSize: 10, fontWeight: 700, color: "#718078", textTransform: "uppercase", letterSpacing: 1 }}>Reporting period</span><strong style={{ fontSize: 12, color: "#173d34" }}>{new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", month: "long", year: "numeric" }).format(new Date())}</strong></div></div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(165px,1fr))", gap: 12, marginBottom: 16 }}>{[["Total referrals", referred, "All recorded referrals", "#f7faf8", "#e1e9e4"], ["Today", referralsToday, "Referrals recorded today", "#eff9f1", "#cce9d5"], ["This month", referralsThisMonth, "Referrals this month", "#f4fbe9", "#deedbc"], ["Enrolled", enrolled, "Successfully enrolled", "#ffffff", "#e1e9e4"], ["In progress", pending, "Not yet fully converted", "#ffffff", "#e1e9e4"], ["Incentives pending", incentives, "Awaiting incentive action", "#ffffff", "#e1e9e4"]].map(([label, value, subtitle, background, borderColor]) => <div key={String(label)} style={{ ...card, background: String(background), borderColor: String(borderColor), borderRadius: 16, padding: 17, boxShadow: "0 5px 18px rgba(20,54,39,.045)" }}><div style={{ fontSize: 12, color: "#5f7469", fontWeight: 750 }}>{label}</div><div style={{ fontSize: 30, lineHeight: 1.2, fontWeight: 900, marginTop: 9, letterSpacing: "-.5px", color: "#123b30" }}>{value}</div><div style={{ fontSize: 11, color: "#78887f", marginTop: 7 }}>{subtitle}</div></div>)}</div>
    <section style={{ ...card, display: "flex", alignItems: "end", gap: 12, flexWrap: "wrap", marginBottom: 14 }}><div style={{ minWidth: 230 }}><label htmlFor="referral-intake-filter" style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#61736a" }}>Filter by intake</label><select id="referral-intake-filter" value={intakeFilter} onChange={e => setIntakeFilter(e.target.value)} style={{ ...field, minWidth: 230 }}><option value="all">All intakes</option>{intakeOptions.map(value => <option key={value} value={value}>{value}</option>)}</select></div><div style={{ fontSize: 12, color: "#718078", paddingBottom: 10 }}>Summary cards and the register follow the selected intake.</div></section>
    {notice && <div style={{ ...card, marginBottom: 12, color: "#17643f", background: "#eff9f1" }}>{notice}</div>}
    {error && <div role="alert" style={{ ...card, marginBottom: 12, color: "#a32828", borderColor: "#f2cccc" }}>{error}</div>}
    {showForm && <form onSubmit={save} style={{ ...card, marginBottom: 14 }}>
      <h2 style={{ margin: "0 0 14px", fontSize: 17, fontWeight: 850 }}>Record an alumni referral</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 12 }}>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Referred by alumnus/alumna *<select required value={form.alumni_id} onChange={e => setForm({ ...form, alumni_id: e.target.value })} style={field}><option value="">Select alumni</option>{alumni.map(person => <option key={person.id} value={person.id}>{person.full_name} · {person.alumni_id}</option>)}</select></label>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Prospective student name *<input required value={form.referred_student_name} onChange={e => setForm({ ...form, referred_student_name: e.target.value })} style={field} /></label>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Phone<input value={form.referred_student_phone} onChange={e => setForm({ ...form, referred_student_phone: e.target.value })} style={field} /></label>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Email<input type="email" value={form.referred_student_email} onChange={e => setForm({ ...form, referred_student_email: e.target.value })} style={field} /></label>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Programme of interest<input value={form.program} onChange={e => setForm({ ...form, program: e.target.value })} style={field} /></label>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Intake<input value={form.intake} onChange={e => setForm({ ...form, intake: e.target.value })} placeholder="e.g. February 2027" style={field} /></label>
        <label style={{ gridColumn: "1 / -1", fontSize: 12, fontWeight: 700 }}>Notes<textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} style={{ ...field, height: "auto", padding: 10 }} /></label>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}><button disabled={saving || alumni.length === 0} style={primary}>{saving ? "Saving…" : "Save referral"}</button></div>
    </form>}
    <section style={{ ...card, borderRadius: 16, padding: 20, boxShadow: "0 5px 20px rgba(20,54,39,.045)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}><div><h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>Referral register</h2><p style={{ margin: "5px 0 0", color: "#819087", fontSize: 12 }}>{items.length} referrals recorded · Update admission progress and incentive status.</p></div>{showRegister && <button style={secondary} onClick={() => void load()}>Refresh</button>}</div>
      {showRegister && <><input aria-label="Search referrals" placeholder="Search student, alumni, phone, programme or intake…" value={search} onChange={e => setSearch(e.target.value)} style={{ ...field, margin: "12px 0 16px", maxWidth: 620, height: 42 }} /><div style={{ overflowX: "auto" }}><table style={{ width: "100%", minWidth: 980, borderCollapse: "collapse", fontSize: 12 }}>
        <thead><tr style={{ background: "#f4f8f5", textAlign: "left", color: "#61736a" }}>{["Prospective student", "Referred by", "Programme / intake", "Contact", "Admission progress", "Incentive"].map(x => <th key={x} style={{ padding: 11 }}>{x}</th>)}</tr></thead>
        <tbody>{loading ? <tr><td colSpan={6} style={{ padding: 24, textAlign: "center" }}>Loading referrals…</td></tr> : visibleItems.length === 0 ? <tr><td colSpan={6} style={{ padding: 24, textAlign: "center", color: "#819087" }}>{items.length === 0 ? "No alumni referrals have been recorded yet." : "No referrals match your search."}</td></tr> : visibleItems.map(item => <tr key={item.id} style={{ borderTop: "1px solid #edf1ee" }}>
          <td style={{ padding: 11, fontWeight: 800 }}>{item.referred_student_name}<div style={{ color: "#819087", fontWeight: 400, marginTop: 3 }}>{new Date(item.created_at).toLocaleDateString()}</div></td>
          <td style={{ padding: 11 }}>{item.alumni?.full_name || "Alumni"}<div style={{ color: "#819087" }}>{item.alumni?.alumni_id || ""}</div></td>
          <td style={{ padding: 11 }}>{item.program || "—"}<div style={{ color: "#819087" }}>{item.intake || ""}</div></td>
          <td style={{ padding: 11 }}>{item.referred_student_phone || "—"}<div style={{ color: "#819087" }}>{item.referred_student_email || ""}</div></td>
          <td style={{ padding: 11 }}><select aria-label="Admission progress" value={item.enrollment_status} onChange={e => void update(item, "enrollment_status", e.target.value)} style={field}>{["referred","contacted","applied","admitted","enrolled","not_converted"].map(x => <option key={x} value={x}>{x.replaceAll("_", " ")}</option>)}</select></td>
          <td style={{ padding: 11 }}><select aria-label="Incentive status" value={item.incentive_status || "not_eligible"} onChange={e => void update(item, "incentive_status", e.target.value)} style={field}>{["not_eligible","pending","approved","paid","waived"].map(x => <option key={x} value={x}>{x.replaceAll("_", " ")}</option>)}</select></td>
        </tr>)}</tbody>
      </table></div></>}
      {!showRegister && <div style={{ border: "1px dashed #d8e6dc", borderRadius: 12, padding: "22px 16px", textAlign: "center", color: "#718078", background: "#fbfdfb", fontSize: 13 }}>The referral register is hidden. Select <strong style={{ color: "#106053" }}>View all referrals</strong> to browse and update recorded referrals.</div>}
    </section>
  </main>;
}
