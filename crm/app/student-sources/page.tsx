"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type SourceResponse = {
  id: string; admission_id: string | null; ciu_number: string | null; student_name: string; student_phone: string | null;
  student_email: string | null; programme: string | null; intake_year: number | null; intake_month: number | null;
  first_source: string; influential_factor: string | null; referrer_category: string | null; referrer_name: string | null;
  referrer_contact: string | null; match_status: string; verification_status: string; submitted_at: string;
};
type ImportedSourceRow = { id:string; sheet_name:string; source_row_number:number; intake_year:number|null; intake_month:number|null; intake_label:string; raw_data:Record<string,unknown>; row_issues:string[]|null; publish_status:string|null };
type FeedbackRecord = { id:string; raw_data:Record<string,unknown>; intake_year:number|null; intake_month:number|null; response_timestamp:string|null; response_fingerprint:string; match_status:string };
type Commission = {
  id: string; source_response_id: string; admission_id: string | null; referrer_category: string; referrer_name: string;
  referrer_contact: string | null; programme: string | null; intake_year: number | null; intake_month: number | null;
  first_semester_tuition_fee: number; commission_rate: number; commission_amount: number; status: string;
  payment_reference: string | null; decision_notes: string | null; created_at: string; source_response?: { verification_status: string; match_status: string } | { verification_status: string; match_status: string }[] | null;
};

const feedbackChannelKeys = [1,2,3,4,5].map(i => "Have you seen CIU Advertised through any of the following  [Row "+i+"]");
const feedbackQuestionFields = ["Timestamp","Email","Full Names","Gender:","Phone Number","Secondary School/ High School","Program",...feedbackChannelKeys,"Which of these would you say was the most influential in your choice of CIU","Please Specify the name (Both Names) of the person","Tick a number indicating how likely you would be to recommend CIU to a friend","Please tell  the reason for the above answer"];
function parseCsvText(text: string): Record<string,string>[] {
  const rows:string[][]=[]; let row:string[]=[]; let cell=""; let quoted=false;
  for(let i=0;i<text.length;i++){ const ch=text[i]; if(ch==='"'){ if(quoted && text[i+1]==='"'){cell+='"';i++;} else quoted=!quoted; } else if(ch===','&&!quoted){row.push(cell);cell="";} else if((ch==='\n'||ch==='\r')&&!quoted){ if(ch==='\r'&&text[i+1]==='\n')i++; row.push(cell); if(row.some(v=>v.trim()!==''))rows.push(row); row=[];cell="";} else cell+=ch; }
  row.push(cell); if(row.some(v=>v.trim()!==''))rows.push(row); if(!rows.length)return [];
  const headers=rows[0].map(v=>v.replace(/^\uFEFF/,"").trim());
  return rows.slice(1).map(values=>Object.fromEntries(headers.map((h,i)=>[h,values[i]??""])));
}
const sources = ["Friend or family","CIU alumnus/alumna","Current student","Staff member","School or education agent","Social media","CIU website or online search","Radio or television","Education fair or school visit","Employer or colleague","Other"];
const intakeLabel = (year: number | null, month: number | null) => year && month ? new Date(year, month - 1, 1).toLocaleDateString("en-GB", { month:"long", year:"numeric" }) : "Unassigned";
const field = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800";
const button = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50";
const primary = "rounded-lg bg-emerald-800 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50";

export default function StudentSourcesPage() {
  const supabase = createClient();
  const [responses, setResponses] = useState<SourceResponse[]>([]);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [importRows, setImportRows] = useState<ImportedSourceRow[]>([]);
  const [feedbackRecords, setFeedbackRecords] = useState<FeedbackRecord[]>([]);
  const [feedbackUploadBusy, setFeedbackUploadBusy] = useState(false);
  const [importIntakes, setImportIntakes] = useState<Array<{intake_year:number; intake_month:number}>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<"overview"|"responses"|"commissions">("overview");
  const [intake, setIntake] = useState("all");
  const [query, setQuery] = useState("");
  const [feeDrafts, setFeeDrafts] = useState<Record<string,string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string,string>>({});
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const [a,b,c,d] = await Promise.all([
      supabase.from("student_source_responses").select("id,admission_id,ciu_number,student_name,student_phone,student_email,programme,intake_year,intake_month,first_source,influential_factor,referrer_category,referrer_name,referrer_contact,match_status,verification_status,submitted_at").order("submitted_at",{ascending:false}).limit(3000),
      supabase.from("referral_commissions").select("id,source_response_id,admission_id,referrer_category,referrer_name,referrer_contact,programme,intake_year,intake_month,first_semester_tuition_fee,commission_rate,commission_amount,status,payment_reference,decision_notes,created_at,source_response:student_source_responses(verification_status,match_status)").order("created_at",{ascending:false}).limit(3000),
      supabase.from("student_source_import_rows").select("id,sheet_name,source_row_number,intake_year,intake_month,intake_label,raw_data,row_issues,publish_status").order("source_row_number",{ascending:true}).limit(5000),
      supabase.from("student_source_feedback_responses").select("id,raw_data,intake_year,intake_month,response_timestamp,response_fingerprint,match_status").order("response_timestamp",{ascending:false}).limit(5000)
    ]);
    if (a.error || b.error) setError((a.error || b.error)?.message || "Unable to load student source data. Apply the new database migration before using this module.");
    else { setResponses((a.data || []) as SourceResponse[]); setCommissions((b.data || []) as Commission[]); }
    if (!c.error) { const rows=(c.data || []) as ImportedSourceRow[]; setImportRows(rows); setImportIntakes(rows.filter(x=>typeof x.intake_year==="number"&&typeof x.intake_month==="number").map(x=>({intake_year:x.intake_year as number,intake_month:x.intake_month as number}))); }
    if (!d.error) setFeedbackRecords((d.data || []) as FeedbackRecord[]);
    setLoading(false);
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);


  const importFeedbackCsv = async (file: File) => {
    setFeedbackUploadBusy(true); setError(""); setNotice("");
    try {
      if (!file.name.toLowerCase().endsWith(".csv")) throw new Error("Please select the Google Forms CSV export (.csv).");
      const records=parseCsvText(await file.text());
      if (!records.length) throw new Error("The CSV contains no response rows.");
      const required=["Timestamp","Email","Full Names","Program"];
      const headers=Object.keys(records[0]);
      const missing=required.filter(k=>!headers.includes(k));
      if(missing.length) throw new Error("This file does not match the expected CIU feedback form. Missing columns: "+missing.join(", "));
      const {data: admissionsData} = await supabase.from("admissions").select("id,email,telephone,intake_year,intake_month,full_names,program").limit(10000);
      const admissionRows = admissionsData || [];
      const normEmail=(v:unknown)=>String(v??"").trim().toLowerCase();
      const normPhone=(v:unknown)=>{let n=String(v??"").replace(/\D/g,"");if(n.startsWith("256")&&n.length===12)n="0"+n.slice(3);return n;};
      const rows=records.map(raw=>{
        const email=normEmail(raw["Email"]), stamp=String(raw["Timestamp"]??"").trim(), phone=String(raw["Phone Number"]??"").trim();
        const scoreText=String(raw["Tick a number indicating how likely you would be to recommend CIU to a friend"]??"").trim();
        const parsedDate=new Date(stamp), response_timestamp=Number.isNaN(parsedDate.getTime())?null:parsedDate.toISOString();
        const response_fingerprint=[email,stamp,phone].join("|").toLowerCase();
        const channels=Object.fromEntries(feedbackChannelKeys.map(k=>[k,String(raw[k]??"").trim()]));
        const emailMatches=email?admissionRows.filter((a:any)=>normEmail(a.email)===email):[];
        const phoneMatches=phone?admissionRows.filter((a:any)=>normPhone(a.telephone)===normPhone(phone)&&normPhone(phone)!==""):[];
        const matchIds=Array.from(new Set([...emailMatches,...phoneMatches].map((a:any)=>a.id)));
        const matched=matchIds.length===1?admissionRows.find((a:any)=>a.id===matchIds[0]):null;
        const validMonth=matched&&[2,4,8,11].includes(Number(matched.intake_month))?Number(matched.intake_month):null;
        return {form_name:file.name.replace(/\.csv$/i,""),response_timestamp,email:email||null,full_name:String(raw["Full Names"]??"").trim()||null,gender:String(raw["Gender:"]??"").trim()||null,phone:phone||null,secondary_school:String(raw["Secondary School/ High School"]??"").trim()||null,programme:String(raw["Program"]??"").trim()||null,advertising_channels:channels,most_influential_source:String(raw["Which of these would you say was the most influential in your choice of CIU"]??"").trim()||null,referrer_name:String(raw["Please Specify the name (Both Names) of the person"]??"").trim()||null,recommendation_score:scoreText&&Number.isFinite(Number(scoreText))?Number(scoreText):null,recommendation_reason:String(raw["Please tell  the reason for the above answer"]??"").trim()||null,raw_data:raw,response_fingerprint,matched_admission_id:matched?.id||null,intake_year:matched?.intake_year??null,intake_month:validMonth,match_status:matched?"matched":matchIds.length>1?"review_required":"unmatched"};
      }).filter(r=>r.response_fingerprint!=="||");
      let inserted=0;
      for(let i=0;i<rows.length;i+=50){const {data,error:e}=await supabase.from("student_source_feedback_responses").upsert(rows.slice(i,i+50),{onConflict:"response_fingerprint",ignoreDuplicates:true}).select("id");if(e)throw e;inserted+=(data||[]).length;}
      setNotice("Processed "+rows.length+" responses. "+inserted+" new rows were imported; matching existing responses were left unchanged.");
      await load();
    } catch(e) { setError(e instanceof Error?e.message:"Unable to import feedback CSV."); } finally { setFeedbackUploadBusy(false); }
  };
  function downloadFeedbackCsv() {
    const csvCell=(v:unknown)=>'"'+String(v??"").replaceAll('"','""')+'"';
    const csv=[feedbackQuestionFields.map(csvCell).join(","),...feedbackRows.map(r=>feedbackQuestionFields.map(k=>csvCell(r.raw_data?.[k])).join(","))].join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="ciu-feedback-form-all-fields.csv";a.click();URL.revokeObjectURL(url);
  }
  const filteredResponses = useMemo(() => responses.filter(x => (intake === "all" || intake === `${x.intake_year || ""}-${x.intake_month || ""}`) && [x.student_name,x.ciu_number,x.referrer_name,x.first_source,x.programme].some(v => (v || "").toLowerCase().includes(query.toLowerCase()))), [responses,intake,query]);
  const filteredCommissions = useMemo(() => commissions.filter(x => (intake === "all" || intake === `${x.intake_year || ""}-${x.intake_month || ""}`) && [x.referrer_name,x.programme,x.status,x.referrer_category].some(v => (v || "").toLowerCase().includes(query.toLowerCase()))), [commissions,intake,query]);
  const filteredImportRows = useMemo(() => importRows.filter(r => (intake === "all" || (String(r.intake_year || "") + "-" + String(r.intake_month || "")) === intake) && Object.values(r.raw_data || {}).some(v => String(v ?? "").toLowerCase().includes(query.toLowerCase()))), [importRows,intake,query]);
  const classifyImportedSource = (r: ImportedSourceRow) => {
    const d = r.raw_data || {};
    const explicit = [
      d["ADVERTISEMENT"], d["Recommended by a Friend"], d["Most Influencial"],
      d["Which of these would you say was the most influential in your choice of CIU"]
    ].map(v => String(v ?? "").trim()).find(Boolean) || "";
    const lower = explicit.toLowerCase();
    const otherChannels = [
      d["Have you seen CIU Advertised through any of the following  [Row 1]"], d["Have you seen CIU Advertised through any of the following  [Row 2]"],
      d["Have you seen CIU Advertised through any of the following  [Row 3]"], d["Have you seen CIU Advertised through any of the following  [Row 4]"],
      d["Have you seen CIU Advertised through any of the following  [Row 5]"]
    ].map(v => String(v ?? "").trim()).filter(Boolean).join(" | ").toLowerCase();
    if (/recommended by a friend|friend|family|recommender|referr/.test(lower)) return "Friend / referral";
    if (/social media|facebook|whatsapp|instagram|tiktok|twitter|linkedin|youtube/.test(lower)) return "Social media";
    if (/internet|website|online|search engine|google/.test(lower)) return "Website / internet search";
    if (/former school|school/.test(lower)) return "Former school";
    if (/radio|television|tv advert/.test(lower)) return "Radio / television";
    if (/poster|flier|flyer|newspaper|news paper|print/.test(lower)) return "Posters / newspaper";
    if (/promotional stall|education fair|exhibition|open day/.test(lower)) return "Promotional event / stall";
    if (/other/.test(lower)) return "Other";
    if (String(d["Recomended by"] ?? "").trim() || String(d["Recommender's name"] ?? "").trim() || String(d["Please Specify the name (Both Names) of the person"] ?? "").trim()) return "Friend / referral";
    if (/friend|family|recommender|referr/.test(otherChannels)) return "Friend / referral";
    if (/social media|facebook|whatsapp|instagram|tiktok|twitter|linkedin|youtube/.test(otherChannels)) return "Social media";
    if (/internet|website|online|search engine|google/.test(otherChannels)) return "Website / internet search";
    if (!explicit && !otherChannels) return "Not recorded";
    return "Other recorded source";
  };
  const importedSourceAnalysis = useMemo(() => {
    const selected = importRows.filter(r => intake === "all" || (String(r.intake_year || "") + "-" + String(r.intake_month || "")) === intake);
    const groups = new Map<string, {label:string; total:number; categories:Record<string,number>}>();
    for (const r of selected) {
      const label = r.intake_label || "Unassigned";
      const group = groups.get(label) || {label,total:0,categories:{}};
      group.total += 1;
      const category = classifyImportedSource(r);
      group.categories[category] = (group.categories[category] || 0) + 1;
      groups.set(label,group);
    }
    return Array.from(groups.values()).sort((a,b)=>a.label.localeCompare(b.label)).map(g=>({...g,topSource:Object.entries(g.categories).filter(([k])=>k!=="Not recorded").sort((a,b)=>b[1]-a[1])[0]?.[0] || "Not recorded"}));
  }, [importRows,intake]);
  const feedbackRows = useMemo(() => feedbackRecords.filter(r => (intake === "all" || (String(r.intake_year || "") + "-" + String(r.intake_month || "")) === intake) && Object.values(r.raw_data || {}).some(v => String(v ?? "").toLowerCase().includes(query.toLowerCase()))), [feedbackRecords,intake,query]);
  const feedbackFieldSummary = useMemo(() => {
    const countValues = (key: string) => {
      const counts = new Map<string, number>();
      feedbackRows.forEach(r => { const value=String(r.raw_data?.[key] ?? "").trim(); if(value) counts.set(value,(counts.get(value)||0)+1); });
      return Array.from(counts.entries()).sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0]));
    };
    const channelKeys = [1,2,3,4,5].map(i => "Have you seen CIU Advertised through any of the following  [Row "+i+"]");
    const scores = feedbackRows.map(r=>Number(r.raw_data?.["Tick a number indicating how likely you would be to recommend CIU to a friend"])).filter(n=>Number.isFinite(n)&&n>=1&&n<=10);
    return {
      countValues,
      channelCounts: channelKeys.map((key,i)=>({key,label:"Advertising channel "+(i+1),values:countValues(key)})),
      responseCount:feedbackRows.length,
      completedReasons:feedbackRows.filter(r=>String(r.raw_data?.["Please tell  the reason for the above answer"] ?? "").trim()).length,
      namedReferrers:feedbackRows.filter(r=>String(r.raw_data?.["Please Specify the name (Both Names) of the person"] ?? "").trim()).length,
      averageRecommendation:scores.length?(scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(1):"—"
    };
  }, [feedbackRows]);
  const feedbackSourceByIntake = useMemo(() => {
    const groups = new Map<string,{label:string;total:number;categories:Record<string,number>}>();
    for (const r of feedbackRows) {
      const label = r.intake_year && r.intake_month ? intakeLabel(r.intake_year,r.intake_month) : "Unassigned / needs review";
      const g = groups.get(label) || {label,total:0,categories:{}};
      g.total++;
      const source=String(r.raw_data?.["Which of these would you say was the most influential in your choice of CIU"]??"").trim();
      const s=source.toLowerCase();
      const category=!source?"Not recorded":/friend|family|recommended by/.test(s)?"Friend / referral":/social media|whatsapp|facebook|instagram|tiktok|youtube|linkedin/.test(s)?"Social media":/internet|search|website|google|online/.test(s)?"Website / internet search":/school visit|school/.test(s)?"School visit":/brochure|poster|flyer|newspaper|print/.test(s)?"Brochures / print":/radio|television|tv/.test(s)?"Radio / television":/other/.test(s)?"Other":"Other recorded";
      g.categories[category]=(g.categories[category]||0)+1; groups.set(label,g);
    }
    return Array.from(groups.values()).sort((a,b)=>a.label.localeCompare(b.label));
  },[feedbackRows]);
  const sourceCounts = useMemo(() => sources.map(source => ({source,count:filteredResponses.filter(r=>r.first_source===source).length})).filter(x=>x.count).sort((a,b)=>b.count-a.count),[filteredResponses]);
  const pending = filteredCommissions.filter(x=>["pending_verification","verified","pending_approval"].includes(x.status)).length;
  const approved = filteredCommissions.filter(x=>["approved","payable"].includes(x.status)).reduce((s,x)=>s+Number(x.commission_amount||0),0);
  const paid = filteredCommissions.filter(x=>x.status==="paid").reduce((s,x)=>s+Number(x.commission_amount||0),0);
  const publicLink = typeof window !== "undefined" ? `${window.location.origin}/student-source-survey` : "/student-source-survey";

  async function verifyResponse(item: SourceResponse) {
    setBusy(item.id); setError(""); setNotice("");
    const { data: { user } } = await supabase.auth.getUser();
    const { error: e } = await supabase.from("student_source_responses").update({verification_status:"verified",reviewed_by:user?.id || null,reviewed_at:new Date().toISOString(),review_notes:"Verified by authorised CRM reviewer."}).eq("id",item.id);
    if (e) setError(e.message); else { setNotice("Student source response verified."); await load(); }
    setBusy("");
  }
  async function rejectResponse(item: SourceResponse) {
    setBusy(item.id); setError(""); setNotice("");
    const { data: { user } } = await supabase.auth.getUser();
    const { error: e } = await supabase.from("student_source_responses").update({verification_status:"rejected",reviewed_by:user?.id || null,reviewed_at:new Date().toISOString(),review_notes:"Rejected by authorised CRM reviewer."}).eq("id",item.id);
    if (e) setError(e.message); else { setNotice("Response marked rejected; the original submission has been retained."); await load(); }
    setBusy("");
  }
  async function saveFee(item: Commission) {
    const fee = Number(feeDrafts[item.id] ?? item.first_semester_tuition_fee);
    if (!Number.isFinite(fee) || fee < 0) { setError("Enter a valid non-negative first-semester tuition fee."); return; }
    setBusy(item.id); setError(""); setNotice("");
    const amount = Math.round(fee * 0.05 * 100) / 100;
    const { error: e } = await supabase.from("referral_commissions").update({first_semester_tuition_fee:fee,commission_rate:5,commission_amount:amount}).eq("id",item.id);
    if (e) setError(e.message); else { setNotice("Tuition base and 5% commission calculation saved."); await load(); }
    setBusy("");
  }
  async function verifyCommission(item: Commission) {
    if ((Array.isArray(item.source_response) ? item.source_response[0] : item.source_response)?.verification_status !== "verified" || (Array.isArray(item.source_response) ? item.source_response[0] : item.source_response)?.match_status !== "matched" || !item.admission_id) {
      setError("Verify the student source response and match it to an admitted student before verifying commission eligibility.");
      return;
    }
    setBusy(item.id); setError(""); setNotice("");
    const { error: e } = await supabase.from("referral_commissions").update({ status: "verified" }).eq("id", item.id);
    if (e) setError(e.message); else { setNotice("Referral eligibility verified. The commission can now be considered for approval."); await load(); }
    setBusy("");
  }
  async function approve(item: Commission) {
    if (item.status !== "verified") { setError("Verify the referral and fee basis before approval."); return; }
    if ((Array.isArray(item.source_response) ? item.source_response[0] : item.source_response)?.verification_status !== "verified" || (Array.isArray(item.source_response) ? item.source_response[0] : item.source_response)?.match_status !== "matched" || !item.admission_id) {
      setError("The student response must be verified and matched to an admitted student before commission approval.");
      return;
    }
    if (Number(item.first_semester_tuition_fee) <= 0) { setError("Enter the verified first-semester tuition fee before approval."); return; }
    setBusy(item.id); setError(""); setNotice("");
    const { data: { user } } = await supabase.auth.getUser();
    const { error: e } = await supabase.from("referral_commissions").update({ status: "approved", approved_by: user?.id || null, approved_at: new Date().toISOString(), commission_rate: 5, commission_amount: Math.round(Number(item.first_semester_tuition_fee) * 0.05 * 100) / 100, decision_notes: noteDrafts[item.id] || item.decision_notes || null }).eq("id", item.id);
    if (e) setError(e.message); else { setNotice("Commission approved and recorded in the audit fields."); await load(); }
    setBusy("");
  }
  async function markPaid(item: Commission) {
    const reference = (noteDrafts[item.id] || "").trim();
    if (!reference) { setError("Enter the payment reference in the notes field before marking paid."); return; }
    setBusy(item.id); setError(""); setNotice("");
    const { data: { user } } = await supabase.auth.getUser();
    const { error: e } = await supabase.from("referral_commissions").update({status:"paid",paid_by:user?.id || null,paid_at:new Date().toISOString(),payment_reference:reference,decision_notes:item.decision_notes || null}).eq("id",item.id);
    if (e) setError(e.message); else { setNotice("Payment recorded."); await load(); }
    setBusy("");
  }
  function downloadCsv() {
    const rows = tab === "commissions" ? filteredCommissions.map(x=>[x.referrer_name,x.referrer_category,x.programme,intakeLabel(x.intake_year,x.intake_month),x.first_semester_tuition_fee,x.commission_rate,x.commission_amount,x.status,x.payment_reference]) : filteredResponses.map(x=>[x.ciu_number,x.student_name,x.student_phone,x.student_email,x.programme,intakeLabel(x.intake_year,x.intake_month),x.first_source,x.influential_factor,x.referrer_category,x.referrer_name,x.match_status,x.verification_status]);
    const csv = rows.map(row=>row.map(v=>`"${String(v ?? "").replaceAll('"','""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"})); const a=document.createElement("a"); a.href=url; a.download=tab==="commissions"?"ciu-referral-commissions.csv":"ciu-student-sources.csv"; a.click(); URL.revokeObjectURL(url);
  }

  return <main className="mx-auto max-w-[1500px] space-y-5 p-4 pb-24 sm:p-7">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-800">Recruitment intelligence</p><h1 className="mt-1 text-2xl font-extrabold text-slate-900">Student Sources &amp; Referrals</h1><p className="mt-1 max-w-3xl text-sm text-slate-600">Understand where students come from, verify referrals and control the 5% first-semester tuition commission process.</p></div><div className="flex flex-wrap gap-2"><button className={button} onClick={()=>void load()}>Refresh</button><a className={button} href="/student-sources/upload">Upload list for Finance</a><button className={primary} onClick={()=>{void navigator.clipboard.writeText(publicLink);setNotice("Public survey link copied.");}}>Copy public survey link</button></div></header>
    <section className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"><div><label className="mb-1 block text-xs font-bold text-slate-600">Intake</label><select className={field} value={intake} onChange={e=>setIntake(e.target.value)}><option value="all">All intakes</option>{Array.from(new Set([...responses,...commissions,...importIntakes,...feedbackRecords].filter(x=>x.intake_year&&x.intake_month).map(x=>`${x.intake_year}-${x.intake_month}`))).sort((a,b)=>{const [ay,am]=a.split("-").map(Number);const [by,bm]=b.split("-").map(Number);return ay-by||am-bm;}).map(v=><option key={v} value={v}>{intakeLabel(Number(v.split("-")[0]),Number(v.split("-")[1]))}</option>)}</select></div><div className="min-w-[220px] flex-1"><label className="mb-1 block text-xs font-bold text-slate-600">Search across records</label><input className={field+" w-full"} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Name, CIU number, programme..." /></div><button className={button} onClick={downloadCsv}>Export CSV</button><span className="text-xs text-slate-500">Public link: <a className="font-semibold text-emerald-800 underline" href={publicLink} target="_blank" rel="noreferrer">{publicLink}</a></span></section>
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}{notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}
    <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">{(["overview","responses","commissions"] as const).map(t=><button key={t} onClick={()=>setTab(t)} className={tab===t?primary:button}>{t==="overview"?"Marketing overview":t==="responses"?"Student responses":"Commission register"}</button>)}</nav>
    {loading ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading student source data…</div> : tab==="overview" ? <>
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-lg font-extrabold text-slate-900">Numbers at a glance</h2><p className="mt-1 text-sm text-slate-600">Three separate datasets are shown separately and never added together. Counts below respond to the selected intake and search filter.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{intake === "all" ? "All intakes" : intakeLabel(Number(intake.split("-")[0]), Number(intake.split("-")[1]))}</span></div>
        <div className="grid gap-4 xl:grid-cols-3">
          <article className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm">
            <div className="border-b border-emerald-100 bg-emerald-50/70 p-4"><p className="text-xs font-bold uppercase tracking-wider text-emerald-800">01 · Live source survey</p><p className="mt-1 text-sm text-slate-600">Students who submitted the CRM referral/source survey.</p><p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-950">{filteredResponses.length.toLocaleString()}</p><p className="text-xs text-slate-500">survey submissions</p></div>
            <div className="space-y-3 p-4 text-sm"><div className="flex items-center justify-between"><span className="text-slate-600">Verified</span><strong>{filteredResponses.filter(x=>x.verification_status==="verified").length.toLocaleString()}</strong></div><div className="flex items-center justify-between"><span className="text-slate-600">Awaiting review</span><strong>{filteredResponses.filter(x=>x.verification_status==="pending").length.toLocaleString()}</strong></div><div className="flex items-center justify-between"><span className="text-slate-600">Matched to admissions</span><strong>{filteredResponses.filter(x=>x.match_status==="matched").length.toLocaleString()}</strong></div><div className="border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">This is the live source register, not the historical workbook or the feedback questionnaire.</div></div>
          </article>
          <article className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm">
            <div className="border-b border-sky-100 bg-sky-50/70 p-4"><p className="text-xs font-bold uppercase tracking-wider text-sky-800">02 · Historical referral workbook</p><p className="mt-1 text-sm text-slate-600">Rows staged from the commission/referral spreadsheets.</p><p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-950">{filteredImportRows.length.toLocaleString()}</p><p className="text-xs text-slate-500">staged workbook rows</p></div>
            <div className="space-y-3 p-4 text-sm"><div className="flex items-center justify-between"><span className="text-slate-600">Published to source register</span><strong>{filteredImportRows.filter(r=>r.publish_status==="published").length.toLocaleString()}</strong></div><div className="flex items-center justify-between"><span className="text-slate-600">Still pending</span><strong>{filteredImportRows.filter(r=>!r.publish_status||r.publish_status==="pending").length.toLocaleString()}</strong></div><div className="flex items-center justify-between"><span className="text-slate-600">Duplicate / skipped</span><strong>{filteredImportRows.filter(r=>r.publish_status==="duplicate"||r.publish_status==="skipped").length.toLocaleString()}</strong></div><div className="border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">A staged row is not automatically a verified student, an approved referral or a payable commission.</div></div>
          </article>
          <article className="overflow-hidden rounded-2xl border border-violet-200 bg-white shadow-sm">
            <div className="border-b border-violet-100 bg-violet-50/70 p-4"><p className="text-xs font-bold uppercase tracking-wider text-violet-800">03 · August 2026 feedback form</p><p className="mt-1 text-sm text-slate-600">Responses from the separate Google Forms questionnaire.</p><p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-950">{feedbackRows.length.toLocaleString()}</p><p className="text-xs text-slate-500">feedback responses imported</p></div>
            <div className="space-y-3 p-4 text-sm"><div className="flex items-center justify-between"><span className="text-slate-600">Matched to an admission</span><strong>{feedbackRows.filter(r=>r.match_status==="matched").length.toLocaleString()}</strong></div><div className="flex items-center justify-between"><span className="text-slate-600">Ambiguous — needs review</span><strong>{feedbackRows.filter(r=>r.match_status==="review_required").length.toLocaleString()}</strong></div><div className="flex items-center justify-between"><span className="text-slate-600">No admission match</span><strong>{feedbackRows.filter(r=>r.match_status==="unmatched").length.toLocaleString()}</strong></div><div className="border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">These three match-status counts are mutually exclusive. Intake is assigned only when the admission match supplies a valid intake.</div></div>
          </article>
        </div>
        <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold text-slate-500">Commission claims · separate financial workflow</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{filteredCommissions.length.toLocaleString()}</p><p className="mt-1 text-xs text-slate-500">{pending.toLocaleString()} awaiting verification / approval. These are claims, not student counts.</p></div><div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold text-slate-500">Approved / payable commission value</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{new Intl.NumberFormat("en-UG",{style:"currency",currency:"UGX",maximumFractionDigits:0}).format(approved)}</p><p className="mt-1 text-xs text-slate-500">Only approved or payable claims; paid value is shown in the Commission summary below.</p></div></div>
      </section>
      <section className="grid gap-4 xl:grid-cols-2"><div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-bold text-slate-900">First source reported</h2><p className="mb-4 mt-1 text-xs text-slate-500">Counts are based on submitted surveys and the selected intake.</p>{sourceCounts.length===0?<p className="py-6 text-sm text-slate-500">No source responses for this selection yet.</p>:sourceCounts.map(x=><div key={x.source} className="mb-3"><div className="mb-1 flex justify-between gap-3 text-sm"><span>{x.source}</span><strong>{x.count}</strong></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-700" style={{width:`${Math.max(2,x.count/Math.max(...sourceCounts.map(y=>y.count))*100)}%`}} /></div></div>)}</div>
      <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-bold text-slate-900">Commission summary</h2><p className="mb-4 mt-1 text-xs text-slate-500">Amounts are not payable until the referral and tuition basis are verified and approved.</p><div className="space-y-3 text-sm"><div className="flex justify-between border-b border-slate-100 pb-3"><span>Pending review</span><strong>{filteredCommissions.filter(x=>["pending_verification","verified","pending_approval"].includes(x.status)).length}</strong></div><div className="flex justify-between border-b border-slate-100 pb-3"><span>Approved / payable</span><strong>{new Intl.NumberFormat("en-UG",{style:"currency",currency:"UGX",maximumFractionDigits:0}).format(approved)}</strong></div><div className="flex justify-between border-b border-slate-100 pb-3"><span>Paid and recorded</span><strong>{new Intl.NumberFormat("en-UG",{style:"currency",currency:"UGX",maximumFractionDigits:0}).format(paid)}</strong></div><div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">Commission formula: verified first-semester tuition fee × 5%. The system does not infer the first-semester amount from the total tuition field.</div></div></div></section>
      <details className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-4 marker:content-none [&::-webkit-details-marker]:hidden"><span><span className="block font-extrabold text-slate-900">Source performance by intake</span><span className="mt-1 block text-sm text-slate-500">Detailed intake-by-intake source breakdown and capture rate.</span></span><span className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-emerald-900 group-open:hidden">Open section</span><span className="hidden shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-emerald-900 group-open:inline">Close section</span></summary>
        <div className="border-t border-slate-100 p-3 sm:p-4">
<section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4">
        <div><h2 className="text-lg font-extrabold text-slate-900">Source performance by intake</h2><p className="mt-1 text-sm text-slate-600">Classifies the source information preserved in the imported workbook. The selected intake filter applies here. Source labels are normalised from the different column names used across sheets; records with no usable source are shown as not recorded.</p></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Referral rows in selection</p><p className="mt-1 text-2xl font-extrabold">{importedSourceAnalysis.reduce((n,g)=>n+g.total,0).toLocaleString()}</p><p className="mt-1 text-xs text-slate-500">Historical workbook only</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Source category identified</p><p className="mt-1 text-2xl font-extrabold">{importedSourceAnalysis.reduce((n,g)=>n+g.total-(g.categories["Not recorded"]||0),0).toLocaleString()}</p><p className="mt-1 text-xs text-slate-500">Classified from recorded source fields</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Source not recorded</p><p className="mt-1 text-2xl font-extrabold">{importedSourceAnalysis.reduce((n,g)=>n+(g.categories["Not recorded"]||0),0).toLocaleString()}</p><p className="mt-1 text-xs text-slate-500">Needs source-detail review</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Source capture rate</p><p className="mt-1 text-2xl font-extrabold">{importedSourceAnalysis.reduce((n,g)=>n+g.total,0)?Math.round(importedSourceAnalysis.reduce((n,g)=>n+g.total-(g.categories["Not recorded"]||0),0)/importedSourceAnalysis.reduce((n,g)=>n+g.total,0)*100)+"%":"—"}</p><p className="mt-1 text-xs text-slate-500">Identified source ÷ all staged rows</p></div></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[950px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-3">Intake</th><th className="p-3">Total rows</th><th className="p-3">Friend / referral</th><th className="p-3">Social media</th><th className="p-3">Website / internet</th><th className="p-3">Former school</th><th className="p-3">Radio / TV</th><th className="p-3">Posters / newspaper</th><th className="p-3">Events / stalls</th><th className="p-3">Other recorded</th><th className="p-3">Not recorded</th><th className="p-3">Source captured</th><th className="p-3">Top source</th></tr></thead><tbody>{importedSourceAnalysis.map(g=><tr key={g.label} className="border-t border-slate-100"><td className="p-3 font-semibold">{g.label}</td><td className="p-3 font-bold">{g.total}</td>{["Friend / referral","Social media","Website / internet search","Former school","Radio / television","Posters / newspaper","Promotional event / stall","Other","Other recorded source","Not recorded"].slice(0,0).map(x=><td key={x}>{g.categories[x]||0}</td>)}<td className="p-3">{g.categories["Friend / referral"]||0}</td><td className="p-3">{g.categories["Social media"]||0}</td><td className="p-3">{g.categories["Website / internet search"]||0}</td><td className="p-3">{g.categories["Former school"]||0}</td><td className="p-3">{g.categories["Radio / television"]||0}</td><td className="p-3">{g.categories["Posters / newspaper"]||0}</td><td className="p-3">{g.categories["Promotional event / stall"]||0}</td><td className="p-3">{(g.categories["Other"]||0)+(g.categories["Other recorded source"]||0)}</td><td className="p-3">{g.categories["Not recorded"]||0}</td><td className="p-3">{g.total?Math.round((g.total-(g.categories["Not recorded"]||0))/g.total*100)+"%":"—"}</td><td className="p-3 font-semibold">{g.topSource}</td></tr>)}{importedSourceAnalysis.length===0&&<tr><td colSpan={13} className="p-6 text-center text-slate-500">No imported rows for this intake.</td></tr>}</tbody></table></div>
        <p className="text-xs text-slate-500">These are source-category counts from the imported list, not the live survey response count or commission register. Because older sheets use inconsistent source fields, review the raw source details in Manage imports when a category looks unexpected.</p>
      </section>
        </div>
      </details>
            <details className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-4 marker:content-none [&::-webkit-details-marker]:hidden"><span><span className="block font-extrabold text-slate-900">Feedback questionnaire analysis</span><span className="mt-1 block text-sm text-slate-500">Advertising channels, programme and school breakdowns, recommendation scores and comments.</span></span><span className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-emerald-900 group-open:hidden">Open section</span><span className="hidden shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-emerald-900 group-open:inline">Close section</span></summary>
        <div className="border-t border-slate-100 p-3 sm:p-4">
<section className="space-y-4 rounded-xl border border-sky-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-extrabold text-slate-900">Google Form feedback — full-field analysis</h2><p className="mt-1 text-sm text-slate-600">Imports the actual Google Forms CSV into a separate feedback table, preserving every original column. This does not create commission claims or alter student source records.</p></div><label className={primary+" cursor-pointer"}>{feedbackUploadBusy?"Importing CSV…":"Import feedback CSV"}<input type="file" accept=".csv,text/csv" className="hidden" disabled={feedbackUploadBusy} onChange={e=>{const file=e.target.files?.[0];if(file)void importFeedbackCsv(file);e.currentTarget.value="";}} /></label><button className={button} onClick={downloadFeedbackCsv} disabled={feedbackRows.length===0}>Export all 16 fields</button></div>
        <div className="text-sm text-slate-600">Imported feedback responses: <strong>{feedbackRecords.length.toLocaleString()}</strong>. The CSV has no intake column. Import tries exact email/phone matches to admissions; ambiguous or unmatched records remain unassigned for review.</div>
        <div className="rounded-lg border border-slate-100 p-3"><h3 className="font-bold text-slate-900">Most influential source by intake</h3><p className="mb-2 text-xs text-slate-500">Counts use the one primary-influence answer. Advertising-channel rows are reported separately because a student may have selected several.</p><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["Intake","Responses","Friend / referral","Social media","Website / internet","School visit","Brochures / print","Radio / TV","Other","Other recorded","Not recorded"].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{feedbackSourceByIntake.map(g=><tr key={g.label} className="border-t border-slate-100"><td className="p-2 font-semibold">{g.label}</td><td className="p-2">{g.total}</td>{["Friend / referral","Social media","Website / internet search","School visit","Brochures / print","Radio / television","Other","Other recorded","Not recorded"].map(k=><td key={k} className="p-2">{g.categories[k]||0}</td>)}</tr>)}{feedbackSourceByIntake.length===0&&<tr><td colSpan={11} className="p-4 text-center text-slate-500">No feedback rows to analyse yet.</td></tr>}</tbody></table></div></div>
          <div><h2 className="text-lg font-extrabold text-slate-900">Feedback analysis</h2><p className="mt-1 text-sm text-slate-600">The original question columns are preserved. Advertising channels, most influential source, school, programme, gender, recommendation scores, named referrers and written feedback are analysed separately.</p></div>
        {feedbackRows.length===0 ? <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No feedback responses match this intake and search. Upload the CSV above if the feedback register is empty. The source CSV has no intake column, so intake-by-intake figures require a reliable match to CRM student records.</div> : <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[{label:"Feedback responses",value:feedbackFieldSummary.responseCount},{label:"Named referrers",value:feedbackFieldSummary.namedReferrers},{label:"Written reasons",value:feedbackFieldSummary.completedReasons},{label:"Average recommendation",value:feedbackFieldSummary.averageRecommendation+" / 10"}].map(x=><div key={x.label} className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{x.label}</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{x.value}</p></div>)}</div>
          <div className="grid gap-4 xl:grid-cols-2">
            {feedbackFieldSummary.channelCounts.map(channel=><div key={channel.key} className="rounded-lg border border-slate-100 p-3"><h3 className="font-bold text-slate-900">{channel.label}</h3><p className="mb-2 text-xs text-slate-500">Original advertising-channel question</p>{channel.values.slice(0,10).map(([value,count])=><div key={value} className="flex justify-between gap-3 border-t border-slate-100 py-2 text-sm"><span>{value}</span><strong>{count}</strong></div>)}{channel.values.length===0&&<p className="py-2 text-sm text-slate-500">No recorded answers.</p>}</div>)}
            {[{label:"Most influential source",key:"Which of these would you say was the most influential in your choice of CIU"},{label:"Programme",key:"Program"},{label:"Secondary / high school",key:"Secondary School/ High School"},{label:"Gender",key:"Gender:"},{label:"Recommendation score (1–10)",key:"Tick a number indicating how likely you would be to recommend CIU to a friend"}].map(section=><div key={section.key} className="rounded-lg border border-slate-100 p-3"><h3 className="font-bold text-slate-900">{section.label}</h3><div className="mt-2 max-h-64 overflow-auto">{feedbackFieldSummary.countValues(section.key).slice(0,25).map(([value,count])=><div key={value} className="flex justify-between gap-3 border-t border-slate-100 py-2 text-sm"><span className="break-words">{value}</span><strong>{count}</strong></div>)}</div></div>)}
          </div>
          <div className="rounded-lg border border-slate-100 p-3"><h3 className="font-bold text-slate-900">Written reasons for recommendation score</h3><p className="mb-2 text-xs text-slate-500">Original comments are retained; the first 30 are shown here.</p><div className="max-h-80 overflow-auto">{feedbackRows.filter(r=>String(r.raw_data?.["Please tell  the reason for the above answer"] ?? "").trim()).slice(0,30).map(r=><div key={r.id} className="border-t border-slate-100 py-2 text-sm"><p>{String(r.raw_data["Please tell  the reason for the above answer"])}</p><p className="mt-1 text-xs text-slate-500">{String(r.raw_data["Full Names"] ?? "Name not provided")} · score {String(r.raw_data["Tick a number indicating how likely you would be to recommend CIU to a friend"] ?? "—")}</p></div>)}</div></div>
          <p className="text-xs text-slate-500">The original values remain in each row's raw data. Intake-specific figures should only be shown after the response is matched to an intake.</p>
        </>}
      </section>
        </div>
      </details>
<details className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-4 marker:content-none [&::-webkit-details-marker]:hidden"><span><span className="block font-extrabold text-slate-900">Historical referral records</span><span className="mt-1 block text-sm text-slate-500">Imported workbook rows, publication status and record details.</span></span><span className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-emerald-900 group-open:hidden">Open section</span><span className="hidden shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-emerald-900 group-open:inline">Close section</span></summary>
        <div className="border-t border-slate-100 p-3 sm:p-4">
<section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-extrabold text-slate-900">Imported Student Referral List</h2><p className="mt-1 text-sm text-slate-600">Imported workbook records are separate from survey responses and are not commission claims.</p></div><a className={button} href="/student-sources/upload">Manage imports / publish records</a></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Rows in selected intake</p><p className="text-2xl font-extrabold">{filteredImportRows.length.toLocaleString()}</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Published</p><p className="text-2xl font-extrabold">{filteredImportRows.filter(r=>r.publish_status==="published").length.toLocaleString()}</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Awaiting publication</p><p className="text-2xl font-extrabold">{filteredImportRows.filter(r=>!r.publish_status||r.publish_status==="pending").length.toLocaleString()}</p></div></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[750px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-3">Student</th><th className="p-3">Programme</th><th className="p-3">Recommended by</th><th className="p-3">Intake</th><th className="p-3">Status</th></tr></thead><tbody>
          {filteredImportRows.slice(0,100).map(r=><tr key={r.id} className="border-t border-slate-100"><td className="p-3 font-semibold">{String(r.raw_data["Name"]||r.raw_data["Full Names"]||r.raw_data["Full Name"]||r.raw_data["Student Name"]||"Name not identified")}<div className="text-xs font-normal text-slate-500">Source row {r.source_row_number}</div></td><td className="p-3">{String(r.raw_data["Program"]||r.raw_data["Programme"]||r.raw_data["Course"]||"—")}</td><td className="p-3">{String(r.raw_data["Recomended by"]||r.raw_data["Recommended by"]||r.raw_data["Please Specify the name (Both Names) of the person"]||"—")}</td><td className="p-3">{r.intake_label||"Unassigned"}</td><td className="p-3">{r.publish_status||"pending"}</td></tr>)}
          {filteredImportRows.length===0&&<tr><td colSpan={5} className="p-8 text-center text-slate-500">No imported referral rows match this intake and search.</td></tr>}
        </tbody></table></div>{filteredImportRows.length>100&&<p className="text-xs text-slate-500">Showing 100 of {filteredImportRows.length.toLocaleString()} matching rows. Use Manage imports for the complete list.</p>}
      </section>
        </div>
      </details>
      <details className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-4 marker:content-none [&::-webkit-details-marker]:hidden"><span><span className="block font-extrabold text-slate-900">Latest survey submissions</span><span className="mt-1 block text-sm text-slate-500">Recent submissions; use the response register for full review.</span></span><span className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-emerald-900 group-open:hidden">Open section</span><span className="hidden shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-emerald-900 group-open:inline">Close section</span></summary>
        <div className="border-t border-slate-100 p-3 sm:p-4">
<section className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-bold text-slate-900">Latest student source responses</h2><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead><tr className="border-b bg-slate-50 text-xs text-slate-500">{["Student","Programme / intake","First source","Referrer","Verification"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{filteredResponses.slice(0,10).map(x=><tr key={x.id} className="border-b border-slate-100"><td className="p-3 font-semibold">{x.student_name}<div className="text-xs font-normal text-slate-500">{x.ciu_number || "No CIU number"}</div></td><td className="p-3">{x.programme || "—"}<div className="text-xs text-slate-500">{intakeLabel(x.intake_year,x.intake_month)}</div></td><td className="p-3">{x.first_source}</td><td className="p-3">{x.referrer_name || "—"}</td><td className="p-3">{x.verification_status.replaceAll("_"," ")}</td></tr>)}</tbody></table></div><button className={button+" mt-3"} onClick={()=>setTab("responses")}>Review all responses</button></section>
        </div>
      </details>
    </> : tab==="responses" ? <><section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b p-4"><h2 className="font-bold">Student feedback responses</h2><p className="mt-1 text-xs text-slate-500">Historical Google Forms responses imported from the August 2026 feedback sheet. These are feedback records, not automatically verified referral commission claims.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{["Student","Programme / intake","Email / phone","Most influential source","Named referrer","Match status"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{feedbackRows.map(r=><tr key={r.id} className="border-t border-slate-100"><td className="p-3 font-semibold">{String(r.raw_data?.["Full Names"]||r.raw_data?.["Full Name"]||"Name not recorded")}</td><td className="p-3">{String(r.raw_data?.["Program"]||"—")}<div className="text-slate-500">{intakeLabel(r.intake_year,r.intake_month)}</div></td><td className="p-3">{String(r.raw_data?.["Email"]||"—")}<div className="text-slate-500">{String(r.raw_data?.["Phone Number"]||"")}</div></td><td className="p-3">{String(r.raw_data?.["Which of these would you say was the most influential in your choice of CIU"]||"Not recorded")}</td><td className="p-3">{String(r.raw_data?.["Please Specify the name (Both Names) of the person"]||"—")}</td><td className="p-3">{r.match_status.replaceAll("_"," ")}</td></tr>)}{feedbackRows.length===0&&<tr><td colSpan={6} className="p-8 text-center text-slate-500">No feedback responses match the selected intake and search. Clear the filters or import the Google Forms CSV.</td></tr>}</tbody></table></div><div className="border-t p-3 text-xs text-slate-500">Showing {feedbackRows.length.toLocaleString()} matching feedback responses.</div></section><section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b p-4"><h2 className="font-bold">Student source response register</h2><p className="mt-1 text-xs text-slate-500">Matched records are linked to admissions only after CIU number and contact details match. Unmatched claims remain available for review.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{["Student / CIU number","Programme / intake","First source","Referrer","Record match","Verification","Actions"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{filteredResponses.map(x=><tr key={x.id} className="border-t border-slate-100"><td className="p-3 font-semibold">{x.student_name}<div className="font-normal text-slate-500">{x.ciu_number || "—"}</div><div className="font-normal text-slate-500">{x.student_phone || ""}</div></td><td className="p-3">{x.programme || "—"}<div className="text-slate-500">{intakeLabel(x.intake_year,x.intake_month)}</div></td><td className="p-3">{x.first_source}<div className="text-slate-500">{x.influential_factor || ""}</div></td><td className="p-3">{x.referrer_name || "—"}<div className="text-slate-500">{x.referrer_category || ""}</div></td><td className="p-3">{x.match_status.replaceAll("_"," ")}</td><td className="p-3">{x.verification_status}</td><td className="p-3"><div className="flex gap-2">{x.verification_status==="pending"&&<><button disabled={busy===x.id} className={primary} onClick={()=>void verifyResponse(x)}>Verify</button><button disabled={busy===x.id} className={button} onClick={()=>void rejectResponse(x)}>Reject</button></>}</div></td></tr>)}{filteredResponses.length===0&&<tr><td colSpan={7} className="p-8 text-center text-slate-500">No responses found.</td></tr>}</tbody></table></div></section></> : <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b p-4"><h2 className="font-bold">5% referral commission register</h2><p className="mt-1 text-xs text-slate-500">Enter the verified first-semester tuition fee, save the calculation, then approve. Finance/admin/manager permissions are enforced by the database.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[1250px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{["Referrer / category","Student programme / intake","First semester tuition (UGX)","Commission 5% (UGX)","Status","Payment reference / notes","Actions"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{filteredCommissions.map(x=><tr key={x.id} className="border-t border-slate-100"><td className="p-3 font-semibold">{x.referrer_name}<div className="font-normal text-slate-500">{x.referrer_category}</div><div className="font-normal text-slate-500">{x.referrer_contact || ""}</div></td><td className="p-3">{x.programme || "—"}<div className="text-slate-500">{intakeLabel(x.intake_year,x.intake_month)}</div></td><td className="p-3"><input className={field+" w-36"} type="number" min="0" step="1000" value={feeDrafts[x.id] ?? String(x.first_semester_tuition_fee)} onChange={e=>setFeeDrafts(old=>({...old,[x.id]:e.target.value}))} /></td><td className="p-3 font-bold">{new Intl.NumberFormat("en-UG",{maximumFractionDigits:0}).format(Number(feeDrafts[x.id] ?? x.first_semester_tuition_fee)*.05)}</td><td className="p-3"><span className="rounded-full bg-slate-100 px-2 py-1">{x.status.replaceAll("_"," ")}</span></td><td className="p-3"><input className={field+" w-48"} placeholder="Approval note / payment ref" value={noteDrafts[x.id] ?? x.decision_notes ?? x.payment_reference ?? ""} onChange={e=>setNoteDrafts(old=>({...old,[x.id]:e.target.value}))} /></td><td className="p-3"><div className="flex flex-wrap gap-2"><button className={button} disabled={busy===x.id} onClick={()=>void saveFee(x)}>Save fee</button>{x.status==="pending_verification"&&<button className={button} disabled={busy===x.id} onClick={()=>void verifyCommission(x)}>Verify claim</button>}{x.status==="verified"&&<button className={primary} disabled={busy===x.id} onClick={()=>void approve(x)}>Approve</button>}{x.status==="approved"&&<button className={primary} disabled={busy===x.id} onClick={()=>void markPaid(x)}>Record paid</button>}</div></td></tr>)}{filteredCommissions.length===0&&<tr><td colSpan={7} className="p-8 text-center text-slate-600"><div className="font-semibold">No verified commission claims have been created yet.</div><p className="mx-auto mt-2 max-w-xl">The historical referral workbook contains 1,395 staged rows, but those records have not been verified as payable claims. Review the imported records and confirm student/referrer details before creating commission claims.</p><a className={button+ " mt-3 inline-block"} href="/student-sources/upload">Review historical imports</a></td></tr>}</tbody></table></div></section>}
    <p className="text-xs leading-5 text-slate-500">The public survey is a single reusable link. Submission does not guarantee commission. CIU must verify the referral, confirm the first-semester tuition base and approve the commission before payment. All rejected submissions remain in the register for audit.</p>
  </main>;
}
