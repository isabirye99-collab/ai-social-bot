"use client";

import { FormEvent, useState } from "react";

const sourceOptions = ["Friend or family", "CIU alumnus/alumna", "Current student", "Staff member", "School or education agent", "Social media", "CIU website or online search", "Radio or television", "Education fair or school visit", "Employer or colleague", "Other"];
const referrerTypes = ["Alumni", "Individuals", "Other referral partners", "Staff", "Current students", "Education agents", "Schools or organisations"];

export default function StudentSourceSurveyPage() {
  type SurveyForm = { ciu_number: string; student_name: string; student_phone: string; student_email: string; programme: string; intake_year: string; intake_month: string; first_source: string; influential_factor: string; referrer_category: string; referrer_name: string; referrer_contact: string; other_source: string; privacy_consent: boolean; website: string };\n  const [form, setForm] = useState<SurveyForm>({ ciu_number: "", student_name: "", student_phone: "", student_email: "", programme: "", intake_year: "", intake_month: "", first_source: "", influential_factor: "", referrer_category: "", referrer_name: "", referrer_contact: "", other_source: "", privacy_consent: false, website: "" });
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof SurveyForm>(key: K, value: SurveyForm[K]) => setForm(old => ({ ...old, [key]: value }));

  async function submit(e: FormEvent) {
    e.preventDefault(); setSaving(true); setError("");
    try {
      const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
      if (!base || !key) throw new Error("The survey is temporarily unavailable. Please contact CIU Admissions.");
      const response = await fetch(`${base}/functions/v1/public-student-source-survey`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
        body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "We could not submit the form. Please try again.");
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to submit the form.");
    } finally { setSaving(false); }
  }

  const field: React.CSSProperties = { width: "100%", minHeight: 42, padding: "9px 11px", border: "1px solid #d8e3dc", borderRadius: 8, background: "#fff", color: "#173b2b", boxSizing: "border-box" };
  const label: React.CSSProperties = { display: "block", fontSize: 13, fontWeight: 700, color: "#29483a", marginBottom: 5 };
  const wrap: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 14 };

  return <main style={{ minHeight: "100vh", background: "#f5f8f6", padding: "28px 14px 48px", color: "#173b2b", fontFamily: "Arial, sans-serif" }}>
    <div style={{ maxWidth: 760, margin: "0 auto", background: "#fff", border: "1px solid #e0e9e3", borderRadius: 16, padding: "clamp(20px,4vw,36px)", boxShadow: "0 8px 28px rgba(20,54,39,.05)" }}>
      <div style={{ textAlign: "center", marginBottom: 26 }}>
        <img src="/ciu-seal-color.svg" alt="Clarke International University" style={{ width: 78, height: 78, objectFit: "contain" }} />
        <p style={{ color: "#0c6b53", fontSize: 11, fontWeight: 800, letterSpacing: 1.5, margin: "12px 0 6px" }}>CLARKE INTERNATIONAL UNIVERSITY</p>
        <h1 style={{ fontSize: 27, lineHeight: 1.2, margin: 0, fontWeight: 800 }}>Help us understand your CIU journey</h1>
        <p style={{ color: "#65776d", fontSize: 14, lineHeight: 1.6 }}>Please tell us how you first heard about CIU and what influenced your decision to study with us.</p>
      </div>
      {submitted ? <div role="status" style={{ background: "#eff9f1", border: "1px solid #cce8d4", borderRadius: 12, padding: 22, textAlign: "center" }}><h2 style={{ marginTop: 0 }}>Thank you</h2><p>Your response has been received by CIU. If you named a referrer, the university may contact you to verify the referral.</p></div> :
      <form onSubmit={submit}>
        <div style={wrap}>
          <label><span style={label}>CIU student/admission number *</span><input required maxLength={60} value={form.ciu_number} onChange={e => set("ciu_number",e.target.value)} style={field} /></label>
          <label><span style={label}>Full name *</span><input required maxLength={150} value={form.student_name} onChange={e => set("student_name",e.target.value)} style={field} /></label>
          <label><span style={label}>Telephone number *</span><input required maxLength={50} value={form.student_phone} onChange={e => set("student_phone",e.target.value)} style={field} /></label>
          <label><span style={label}>Email address</span><input type="email" maxLength={254} value={form.student_email} onChange={e => set("student_email",e.target.value)} style={field} /></label>
          <label><span style={label}>Programme of study</span><input maxLength={200} value={form.programme} onChange={e => set("programme",e.target.value)} style={field} /></label>
          <label><span style={label}>Intake</span><select value={form.intake_month} onChange={e => set("intake_month",e.target.value)} style={field}><option value="">Select intake</option>{[[2,"February"],[4,"April"],[8,"August"],[11,"November"]].map(([n,name])=><option key={n} value={String(n)}>{name}</option>)}</select></label>
          <label><span style={label}>Intake year</span><input type="number" min="2020" max="2040" value={form.intake_year} onChange={e => set("intake_year",e.target.value)} style={field} /></label>
          <label><span style={label}>How did you first hear about CIU? *</span><select required value={form.first_source} onChange={e => set("first_source",e.target.value)} style={field}><option value="">Select source</option>{sourceOptions.map(x=><option key={x}>{x}</option>)}</select></label>
          <label><span style={label}>What most influenced your decision?</span><select value={form.influential_factor} onChange={e => set("influential_factor",e.target.value)} style={field}><option value="">Select factor</option>{sourceOptions.map(x=><option key={x}>{x}</option>)}</select></label>
          <label><span style={label}>Referral category (if applicable)</span><select value={form.referrer_category} onChange={e => set("referrer_category",e.target.value)} style={field}><option value="">Not a referral / not sure</option>{referrerTypes.map(x=><option key={x}>{x}</option>)}</select></label>
          <label><span style={label}>Referrer's full name (if applicable)</span><input maxLength={150} value={form.referrer_name} onChange={e => set("referrer_name",e.target.value)} style={field} /></label>
          <label><span style={label}>Referrer's phone or email</span><input maxLength={254} value={form.referrer_contact} onChange={e => set("referrer_contact",e.target.value)} style={field} /></label>
          <label style={{ gridColumn: "1 / -1" }}><span style={label}>If you selected Other, please specify</span><input maxLength={300} value={form.other_source} onChange={e => set("other_source",e.target.value)} style={field} /></label>
        </div>
        <input aria-hidden="true" tabIndex={-1} autoComplete="off" value={form.website} onChange={e => set("website",e.target.value)} style={{ position: "absolute", left: "-10000px", width: 1, height: 1 }} />
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 18, fontSize: 13, lineHeight: 1.5 }}><input type="checkbox" checked={form.privacy_consent} onChange={e => set("privacy_consent",e.target.checked)} required style={{ marginTop: 3 }} /><span>I confirm that the information is accurate and understand CIU may use it for student recruitment analysis and to verify any referral I report.</span></label>
        {error && <p role="alert" style={{ color: "#a32626", background: "#fff3f3", padding: 12, borderRadius: 8 }}>{error}</p>}
        <button disabled={saving} style={{ width: "100%", marginTop: 22, minHeight: 46, border: 0, borderRadius: 8, background: "#00695c", color: "#fff", fontWeight: 800, cursor: saving ? "wait" : "pointer" }}>{saving ? "Submitting…" : "Submit response"}</button>
        <p style={{ color: "#718078", fontSize: 11, textAlign: "center", lineHeight: 1.5 }}>Please do not include passwords or financial account details. Referral claims are subject to CIU verification and approval.</p>
      </form>}
    </div>
  </main>;
}
