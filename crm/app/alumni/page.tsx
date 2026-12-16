"use client";

import { ChangeEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

type AlumniRow = {
  id: string;
  alumni_id: string;
  full_name: string;
  program: string | null;
  graduation_year: number | null;
  phone: string | null;
  work_email: string | null;
  employment_status: string | null;
  verification_status: string;
  missing_fields: string[] | null;
};

const brand = "#00695c";
const accent = "#f4b942";
const card: React.CSSProperties = { background: "#fff", border: "1px solid #e4ebe6", borderRadius: 14, padding: 18, boxShadow: "0 4px 16px rgba(20,54,39,.035)" };

function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"' && quoted && source[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((v) => v.trim())) rows.push(row);
  return rows;
}

const clean = (value: unknown) => String(value ?? "").trim();
const yes = (value: unknown) => ["yes", "y", "true", "1"].includes(clean(value).toLowerCase());

export default function AlumniPage() {
  const supabase = createClient();
  const [rows, setRows] = useState<AlumniRow[]>([]);
  const [selectedAlumnus, setSelectedAlumnus] = useState<AlumniRow | null>(null);
  const [activeTab, setActiveTab] = useState<"work" | "directory">("work");
  const [total, setTotal] = useState(0);
  const [matchCount, setMatchCount] = useState(0);
  const [page, setPage] = useState(0);
  const pageSize = 100;
  const dashboardTodayKey = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; })();
  const [needsReview, setNeedsReview] = useState(0);
  const [verified, setVerified] = useState(0);
  const [employed, setEmployed] = useState(0);
  const [priorityCounts, setPriorityCounts] = useState({ overdueTasks: 0, dueTodayTasks: 0, activeTasks: 0, pendingUpdates: 0, duplicateFlags: 0 });
  const [dailyTasks, setDailyTasks] = useState<Array<{id:string;title:string;task_type:string;priority:string;status:string;due_date:string|null;alumni_id:string|null;assigned_to:string|null}>>([]);
  const [taskFilter, setTaskFilter] = useState<"all" | "overdue" | "today" | "upcoming">("all");
  const [officerName, setOfficerName] = useState("Alumni Relations Officer");
  const [bannerImage, setBannerImage] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const now = new Date();
      const { data: sharedBrandingSettings } = await supabase.from("crm_settings").select("preferences").eq("id", 1).maybeSingle();
      const sharedBrandingPreferences = (sharedBrandingSettings?.preferences || {}) as { bannerImageDataUrl?: unknown };
      setBannerImage(typeof sharedBrandingPreferences.bannerImageDataUrl === "string" ? sharedBrandingPreferences.bannerImageDataUrl : "");
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const profileResult = await supabase.from("profiles").select("id,full_name").eq("is_active", true).ilike("full_name", "%Vivian%").limit(20);
      if (profileResult.error) throw profileResult.error;
      const officer = (profileResult.data || []).find((p: {id:string;full_name:string}) => /vivian/i.test(p.full_name) && /kayaga/i.test(p.full_name));
      const officerId = officer?.id || "";
      setOfficerName(officer?.full_name || "Alumni Relations Officer");
      const taskScope = (query: any) => officerId ? query.eq("assigned_to", officerId) : query.eq("assigned_to", "__no_alumni_relations_officer_found__");
      const [all, review, good, work, overdueTasks, dueTodayTasks, activeTasks, pendingUpdates, duplicateFlags, taskList] = await Promise.all([
        supabase.from("alumni").select("id", { count: "exact", head: true }).neq("duplicate_review_status", "confirmed_duplicate"),
        supabase.from("alumni").select("id", { count: "exact", head: true }).in("verification_status", ["needs_review", "contact_required", "in_progress"]).neq("duplicate_review_status", "confirmed_duplicate"),
        supabase.from("alumni").select("id", { count: "exact", head: true }).eq("verification_status", "verified").neq("duplicate_review_status", "confirmed_duplicate"),
        supabase.from("alumni").select("id", { count: "exact", head: true }).ilike("employment_status", "employed").neq("duplicate_review_status", "confirmed_duplicate"),
        taskScope(supabase.from("alumni_work_tasks").select("id", { count: "exact", head: true }).neq("status", "completed").neq("status", "cancelled").lt("due_date", todayKey)),
        taskScope(supabase.from("alumni_work_tasks").select("id", { count: "exact", head: true }).neq("status", "completed").neq("status", "cancelled").eq("due_date", todayKey)),
        taskScope(supabase.from("alumni_work_tasks").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress"])),
        supabase.from("alumni_profile_updates").select("id", { count: "exact", head: true }).eq("review_status", "pending"),
        supabase.from("alumni_duplicate_candidates").select("id,duplicate_review_status").limit(5000),
        taskScope(supabase.from("alumni_work_tasks").select("id,title,task_type,priority,status,due_date,alumni_id,assigned_to").in("status", ["open", "in_progress"]).order("due_date", { ascending: true, nullsFirst: false }).limit(100)),
      ]);
      const queryError = [all, review, good, work, overdueTasks, dueTodayTasks, activeTasks, pendingUpdates, duplicateFlags, taskList].find((result) => result.error)?.error;
      if (queryError) throw queryError;
      setTotal(all.count || 0); setNeedsReview(review.count || 0); setVerified(good.count || 0); setEmployed(work.count || 0);
      setDailyTasks((taskList.data || []) as Array<{id:string;title:string;task_type:string;priority:string;status:string;due_date:string|null;alumni_id:string|null;assigned_to:string|null}>);
      setPriorityCounts({
        overdueTasks: overdueTasks.count || 0,
        dueTodayTasks: dueTodayTasks.count || 0,
        activeTasks: activeTasks.count || 0,
        pendingUpdates: pendingUpdates.count || 0,
        duplicateFlags: (duplicateFlags.data || []).filter((row) => row.duplicate_review_status === "unreviewed").length,
      });
      let query = supabase.from("alumni").select("id,alumni_id,full_name,program,graduation_year,phone,work_email,employment_status,verification_status,missing_fields", { count: "exact" }).neq("duplicate_review_status", "confirmed_duplicate").order("full_name").range(page * pageSize, page * pageSize + pageSize - 1);
      if (search.trim()) query = query.or("full_name.ilike.%"+search.trim()+"%,alumni_id.ilike.%"+search.trim()+"%,work_email.ilike.%"+search.trim()+"%");
      if (status !== "all") query = query.eq("verification_status", status);
      const result = await query;
      if (result.error) throw result.error;
      setRows((result.data || []) as AlumniRow[]);
      setMatchCount(result.count || 0);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load alumni records."); }
    finally { setLoading(false); }
  }, [search, status, page]);

  useEffect(() => { void load(); }, [load]);

  async function verifyAlumnus(alumnus: AlumniRow) {
    if (alumnus.missing_fields?.length) return;
    setError(""); setProgress("");
    const now = new Date().toISOString();
    const { error: verifyError } = await supabase.from("alumni").update({
      verification_status: "verified", last_verified_at: now, updated_at: now
    }).eq("id", alumnus.id);
    if (verifyError) setError(verifyError.message);
    else { setProgress(alumnus.full_name + " has been marked as verified."); await load(); }
  }

  async function importCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(""); setProgress("");
    if (!file.name.toLowerCase().endsWith(".csv")) { setError("Please export the Master Alumni Database worksheet as a CSV file first."); return; }
    setImporting(true);
    try {
      const parsed = parseCsv(await file.text());
      if (parsed.length < 2) throw new Error("The CSV file has no alumni rows.");
      const headers = parsed[0].map((h) => clean(h).replace(/^\uFEFF/, "").toLowerCase());
      const index = (name: string) => headers.indexOf(name.toLowerCase());
      const get = (r: string[], name: string) => index(name) < 0 ? "" : clean(r[index(name)]);
      const records = parsed.slice(1).map((r, i) => {
        const fullName = get(r, "Full Name");
        if (!fullName) return null;
        const missing: string[] = [];
        const yearRaw = get(r, "Graduation Year");
        const yearMatch = yearRaw.match(/\b(19|20)\d{2}\b/);
        const year = yearMatch ? Number(yearMatch[0]) : Number(yearRaw);
        const phoneValue = get(r, "Phone");
        const whatsappValue = get(r, "WhatsApp");
        if (!phoneValue && !whatsappValue) missing.push("phone");
        if (!get(r, "Work Email")) missing.push("work_email");
        if (!get(r, "Student No")) missing.push("student_no");
        if (!get(r, "Program")) missing.push("program");
        if (!Number.isFinite(year) || year <= 1900) missing.push("graduation_year");
        if (!get(r, "Faculty")) missing.push("faculty");
        if (!get(r, "City")) missing.push("city");
        if (!get(r, "LinkedIn")) missing.push("linkedin");
        if (!get(r, "Employment Status")) missing.push("employment_status");
        if (!get(r, "Employer")) missing.push("employer");
        if (!get(r, "Job Title")) missing.push("job_title");
        if (!get(r, "Industry")) missing.push("industry");
        const scoreRaw = get(r, "Engagement Score");
        const score = scoreRaw ? Number(scoreRaw) : Number.NaN;
        return {
          alumni_id: get(r, "Alumni ID") || "CIU-ALM-" + String(i + 1).padStart(5, "0"),
          student_no: get(r, "Student No") || null,
          full_name: fullName,
          gender: get(r, "Gender") || null,
          work_email: get(r, "Work Email") || null,
          phone: phoneValue || null,
          whatsapp: whatsappValue || null,
          linkedin: get(r, "LinkedIn") || null,
          city: get(r, "City") || null,
          nationality: get(r, "Nationality") || null,
          program: get(r, "Program") || null,
          faculty: get(r, "Faculty") || null,
          graduation_year: Number.isFinite(year) && year > 1900 ? year : null,
          employment_status: get(r, "Employment Status") || null,
          employer: get(r, "Employer") || null,
          job_title: get(r, "Job Title") || null,
          industry: get(r, "Industry") || null,
          mentor: yes(get(r, "Mentor")),
          volunteer: yes(get(r, "Volunteer")),
          business_owner: yes(get(r, "Business Owner")),
          membership_status: get(r, "Membership Status") || null,
          whatsapp_group: yes(get(r, "WhatsApp Group")),
          linkedin_follower: yes(get(r, "LinkedIn Follower")),
          engagement_score: Number.isFinite(score) ? score : null,
          verification_status: (!phoneValue && !whatsappValue && !get(r, "Work Email")) ? "contact_required" : "needs_review",
          missing_fields: missing,
          source_import: file.name,
        };
      }).filter(Boolean) as Record<string, unknown>[];
      if (!records.length) throw new Error("No valid alumni names were found in the CSV.");
      const batchSize = 200;
      let insertedCount = 0;
      for (let i = 0; i < records.length; i += batchSize) {
        const batch = records.slice(i, i + batchSize);
        const { data: inserted, error: insertError } = await supabase.from("alumni")
          .upsert(batch, { onConflict: "alumni_id", ignoreDuplicates: true }).select("id");
        if (insertError) throw insertError;
        insertedCount += inserted?.length || 0;
        setProgress("Processed " + Math.min(i + batch.length, records.length).toLocaleString() + " of " + records.length.toLocaleString() + " records · " + insertedCount.toLocaleString() + " new records added…");
      }
      const skippedCount = records.length - insertedCount;
      setProgress("Import completed: " + insertedCount.toLocaleString() + " new alumni records added; " + skippedCount.toLocaleString() + " existing Alumni IDs skipped. Incomplete profiles have been flagged for review.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "The import could not be completed."); }
    finally { setImporting(false); event.target.value = ""; }
  }

  const visibleDailyTasks = dailyTasks.filter((task) => taskFilter === "all" || (taskFilter === "overdue" ? !!task.due_date && task.due_date < dashboardTodayKey : taskFilter === "today" ? task.due_date === dashboardTodayKey : !task.due_date || task.due_date > dashboardTodayKey));

  const metric = (label: string, value: number, hint: string, href?: string) => (
    <div style={{ ...card, position: "relative" }}><div style={{ color: "#66766e", fontSize: 13, fontWeight: 700 }}>{label}</div><div style={{ color: "#173d34", fontSize: 30, fontWeight: 800, marginTop: 7 }}>{value.toLocaleString()}</div><div style={{ color: "#84928b", fontSize: 13, marginTop: 4 }}>{hint}</div>{href && <Link href={href} style={{ display: "inline-flex", marginTop: 10, color: brand, fontSize: 13, fontWeight: 800, textDecoration: "none" }}>View profiles →</Link>}</div>
  );

  return <div className="ciu-page ciu-alumni-page" style={{ padding: "18px clamp(16px,3vw,34px) 44px", color: "#173d34", fontFamily: 'Inter, "Segoe UI", Roboto, Arial, sans-serif', fontSize: 14, lineHeight: 1.5, WebkitFontSmoothing: "antialiased", MozOsxFontSmoothing: "grayscale" }}>
{activeTab === "work" && (
    <>
     <section aria-label="Alumni Daily Work Centre" style={{ position: "relative", overflow: "hidden", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 18, alignItems: "center", minHeight: 122, padding: "22px 28px", borderRadius: 15, marginBottom: 20, color: "#fff", backgroundImage: bannerImage ? `linear-gradient(90deg, rgba(0,83,59,.94) 0%, rgba(0,95,68,.78) 47%, rgba(0,95,68,.18) 100%), url("${bannerImage}")` : "linear-gradient(110deg, #00543d 0%, #00695c 60%, #4d8b70 100%)", backgroundPosition: "center 48%", backgroundSize: "cover" }}>
        <div style={{ borderLeft: "6px solid #65d54b", paddingLeft: 22, position: "relative", zIndex: 1 }}>
          <h2 style={{ margin: 0, fontSize: "clamp(22px, 2.4vw, 30px)", lineHeight: 1.2, fontWeight: 850, color: "#fff" }}>Alumni Daily Work Centre</h2>
          <p style={{ margin: "7px 0 0", color: "rgba(255,255,255,.94)", fontSize: 14 }}>Manage alumni follow-ups, engagements, events, mentorship and referrals.</p>
          {!bannerImage && <Link href="/settings" style={{ display: "inline-flex", marginTop: 9, fontSize: 12, fontWeight: 800, color: "#fff", textDecoration: "underline", textUnderlineOffset: 3 }}>Upload the required shared banner photo in Settings → Branding</Link>}
        </div>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 9, padding: "11px 15px", borderRadius: 9, background: "#fff", color: "#075c43", fontSize: 13, fontWeight: 800, cursor: importing ? "wait" : "pointer", opacity: importing ? .65 : 1, position: "relative", zIndex: 1 }}>
          {importing ? "Importing…" : "Import alumni CSV"}
          <input type="file" accept=".csv,text/csv" onChange={importCsv} disabled={importing} style={{ display: "none" }} />
        </label>
      </section>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 12, marginBottom: 20 }}>
        {[
          { label: "Overdue Tasks", value: priorityCounts.overdueTasks, icon: "✓", color: "#d85d5d", bg: "#fff0ef", line: "#f1aaa4", href: "/alumni/tasks" },
          { label: "Due Today", value: priorityCounts.dueTodayTasks, icon: "▦", color: "#219b43", bg: "#eef9ed", line: "#86d982", href: "/alumni/tasks" },
          { label: "Upcoming Tasks", value: Math.max(0, priorityCounts.activeTasks - priorityCounts.overdueTasks - priorityCounts.dueTodayTasks), icon: "▦", color: "#269b42", bg: "#eef9ed", line: "#86d982", href: "/alumni/tasks" },
          { label: "Possible Duplicates", value: priorityCounts.duplicateFlags, icon: "♧", color: "#d59c00", bg: "#fff8df", line: "#f3d56e", href: "/alumni/duplicates" },
          { label: "Profiles to Verify", value: needsReview, icon: "✓", color: "#168bb6", bg: "#eaf7fd", line: "#8bd7f0", href: "#directory" },
        ].map((item) => <Link key={item.label} href={item.href} style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, padding: "13px 14px", border: "1px solid #e4e9e6", borderBottom: "4px solid " + item.line, borderRadius: 13, background: "#fff", color: "#111827", textDecoration: "none", boxShadow: "0 2px 8px rgba(23,50,44,.025)" }}>
          <span style={{ display: "grid", placeItems: "center", flex: "0 0 48px", width: 48, height: 48, borderRadius: 13, background: item.bg, color: item.color, fontSize: 25, fontWeight: 800 }}>{item.icon}</span>
          <span style={{ minWidth: 0 }}><strong style={{ display: "block", fontSize: 25, lineHeight: 1.15, fontWeight: 850 }}>{loading ? "—" : item.value.toLocaleString()}</strong><span style={{ display: "block", marginTop: 4, fontSize: 12, lineHeight: 1.25, fontWeight: 650 }}>{item.label}</span></span>
        </Link>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.6fr) minmax(260px, 1fr)", gap: 14, margin: "16px 0 20px", alignItems: "start" }}>
        <section aria-label="Daily tasks" style={{ border: "1px solid #e0e9e2", borderRadius: 12, padding: 16, background: "#fff", minWidth: 0 }}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:10}}><h3 style={{margin:0,fontSize:16,fontWeight:850}}>Daily tasks</h3><Link href="/alumni/tasks" style={{color:brand,fontSize:12,fontWeight:800,textDecoration:"none"}}>Manage tasks →</Link></div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "12px 0 14px", borderBottom: "1px solid #edf1ee", marginBottom: 8 }}>{([{key:"all",label:"All",count:priorityCounts.activeTasks},{key:"overdue",label:"Overdue",count:priorityCounts.overdueTasks},{key:"today",label:"Today",count:priorityCounts.dueTodayTasks},{key:"upcoming",label:"Upcoming",count:Math.max(0,priorityCounts.activeTasks-priorityCounts.overdueTasks-priorityCounts.dueTodayTasks)}] as const).map(tab => <button key={tab.key} type="button" onClick={() => setTaskFilter(tab.key)} aria-pressed={taskFilter===tab.key} style={{ padding: "8px 13px", borderRadius: 10, border: "1px solid " + (taskFilter===tab.key ? brand : "#e0e5e2"), background: taskFilter===tab.key ? brand : "#fff", color: taskFilter===tab.key ? "#fff" : "#56645c", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>{tab.label} ({tab.count})</button>)}</div>
          {loading ? <p style={{color:"#718078",fontSize:13}}>Loading assigned tasks…</p> : visibleDailyTasks.length === 0 ? <div style={{padding:"16px 12px",background:"#f5f9f6",borderRadius:9}}><p style={{margin:"0 0 8px",fontWeight:750,fontSize:13}}>No active tasks assigned to {officerName}.</p><p style={{margin:"0 0 12px",color:"#718078",fontSize:12}}>Create a task and assign it to the Alumni Relations Officer to show it here.</p><Link href="/alumni/tasks" style={{display:"inline-block",background:brand,color:"#fff",borderRadius:7,padding:"8px 11px",fontSize:12,fontWeight:800,textDecoration:"none"}}>Create task</Link></div> : <div style={{display:"grid",gap:8}}>
            {[...visibleDailyTasks].sort((a,b)=>{const rank=(t:typeof a)=>t.due_date && t.due_date < dashboardTodayKey ? 0 : t.due_date===dashboardTodayKey ? 1 : 2; return rank(a)-rank(b) || (a.due_date||"9999").localeCompare(b.due_date||"9999");}).map(task=><Link key={task.id} href="/alumni/tasks" style={{display:"block",padding:"11px 12px",border:"1px solid #e4ebe6",borderRadius:9,textDecoration:"none",color:"#173d34"}}>
              <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"flex-start"}}><span style={{fontSize:13,fontWeight:800}}>{task.title}</span><span style={{fontSize:10,fontWeight:800,whiteSpace:"nowrap",color:task.due_date && task.due_date<dashboardTodayKey?"#a34a08":task.due_date===dashboardTodayKey?"#17643f":"#65756c"}}>{task.due_date && task.due_date<dashboardTodayKey?"OVERDUE":task.due_date===dashboardTodayKey?"DUE TODAY":task.due_date||"NO DUE DATE"}</span></div>
              <div style={{marginTop:5,fontSize:11,color:"#718078"}}>{task.task_type.replace(/_/g," ")} · {task.priority} priority · {task.status.replace(/_/g," ")}</div>
            </Link>)}
          </div>}
        </section>
        <section aria-label="Urgent alerts" style={{border:"1px solid #e0e9e2",borderRadius:12,padding:16,background:"#fff"}}>
          <h3 style={{margin:"0 0 10px",fontSize:16,fontWeight:850}}>Urgent alerts</h3>
          {[{label:"Review duplicate matches",value:priorityCounts.duplicateFlags,note:priorityCounts.duplicateFlags.toLocaleString()+" possible matches awaiting review",href:"/alumni/duplicates",icon:"♧",color:"#d59c00",bg:"#fff8df"},{label:"Verify alumni profiles",value:needsReview,note:needsReview.toLocaleString()+" profiles need verification",href:"#directory",icon:"✓",color:"#168bb6",bg:"#eaf7fd"},{label:"Review profile updates",value:priorityCounts.pendingUpdates,note:priorityCounts.pendingUpdates.toLocaleString()+" submissions awaiting review",href:"/alumni/reviews",icon:"▤",color:"#269b42",bg:"#eef9ed"}].map(item=><Link key={item.label} href={item.href} style={{display:"flex",alignItems:"center",gap:12,padding:"12px",borderRadius:11,background:item.bg,textDecoration:"none",color:"#172033"}}><span style={{display:"grid",placeItems:"center",width:43,height:43,flex:"0 0 43px",borderRadius:12,background:"rgba(255,255,255,.72)",color:item.color,fontSize:23,fontWeight:800}}>{item.icon}</span><span style={{flex:1,minWidth:0}}><strong style={{display:"block",fontSize:13,fontWeight:850}}>{item.label}</strong><span style={{display:"block",marginTop:3,fontSize:12,color:"#52645a"}}>{item.note}</span></span><strong style={{color:brand,fontSize:20}}>›</strong></Link>)}
          {!loading && priorityCounts.overdueTasks===0 && priorityCounts.pendingUpdates===0 && priorityCounts.duplicateFlags===0 && needsReview===0 && <p style={{margin:0,color:"#17643f",fontSize:13}}>No urgent alerts. You are up to date.</p>}
          <div style={{display:"flex",flexWrap:"wrap",gap:8,marginTop:14}}><Link href="/alumni/tasks" style={{fontSize:12,fontWeight:800,color:brand,textDecoration:"none"}}>+ Create task</Link><button type="button" onClick={()=>setActiveTab("directory")} style={{border:0,background:"transparent",padding:0,color:brand,fontSize:12,fontWeight:800,cursor:"pointer"}}>Find alumnus</button><Link href="/alumni/communications" style={{fontSize:12,fontWeight:800,color:brand,textDecoration:"none"}}>Log engagement</Link><Link href="/alumni/events" style={{fontSize:12,fontWeight:800,color:brand,textDecoration:"none"}}>Manage events</Link></div>
        </section>
      </div>
      <section aria-label="Quick actions" style={{ marginTop: 22, border: "1px solid #e0e9e2", borderRadius: 14, padding: 18, background: "#fff" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <div><h3 style={{ margin: 0, fontSize: 17, fontWeight: 850 }}>Quick Actions</h3><p style={{ margin: "4px 0 0", color: "#718078", fontSize: 13 }}>Jump straight into your next task.</p></div>
          <span style={{ color: "#106053", fontSize: 12, fontWeight: 800 }}>ALUMNI TOOLS</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))", gap: 10 }}>
          {[
            { href: "/alumni/tasks", icon: "▤", title: "Create Task" },
            { href: "#directory", icon: "⌕", title: "Find Alumnus", action: "directory" },
            { href: "/alumni/communications", icon: "▱", title: "Log Engagement" },
            { href: "/alumni/events", icon: "▦", title: "Manage Events" },
            { href: "/alumni/mentorship", icon: "◇", title: "Mentorship" },
            { href: "/alumni/referrals", icon: "♧", title: "Referrals" },
            { href: "/alumni/reports", icon: "▥", title: "Reports" },
            { href: "/alumni-update", icon: "↗", title: "Alumni Update Link", external: true },
          ].map((item) => item.action === "directory" ? (
            <button key={item.title} type="button" onClick={() => setActiveTab("directory")} style={{ display: "flex", minHeight: 112, flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, border: "1px solid #e4e9e6", borderRadius: 12, padding: 12, background: "#fff", color: "#173d34", cursor: "pointer", boxShadow: "0 2px 7px rgba(20,54,39,.025)" }}>
              <span style={{ display: "grid", placeItems: "center", width: 42, height: 42, borderRadius: 12, background: "#f4fbf5", color: brand, fontSize: 25 }}>{item.icon}</span><span style={{ fontSize: 12, fontWeight: 800, textAlign: "center" }}>{item.title}</span>
            </button>
          ) : (
            <Link key={item.title} href={item.href} target={item.external ? "_blank" : undefined} style={{ display: "flex", minHeight: 112, flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, border: "1px solid #e2ebe4", borderBottom: "4px solid #9add9a", borderRadius: 12, padding: 12, background: "#fff", color: "#172033", textDecoration: "none", boxShadow: "0 2px 7px rgba(23,50,44,.035)" }}>
              <span style={{ display: "grid", placeItems: "center", width: 42, height: 42, borderRadius: 12, background: "#f4fbf5", color: brand, fontSize: 25 }}>{item.icon}</span><span style={{ fontSize: 12, fontWeight: 800, textAlign: "center" }}>{item.title}</span>
            </Link>
          ))}
        </div>
      </section>
         </>
     )}
    {activeTab === "directory" && (
    <nav aria-label="Alumni workspace tabs" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16, padding: 6, border: "1px solid #e1e9e3", borderRadius: 12, background: "#f7faf8" }}>
      <button type="button" onClick={() => setActiveTab("work")} style={{ border: "1px solid transparent", borderRadius: 8, padding: "10px 14px", background: brand, color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>← Daily Work</button>
      <button type="button" onClick={() => setActiveTab("directory")} aria-pressed={activeTab === "directory"} style={{ border: "1px solid", borderColor: activeTab === "directory" ? brand : "transparent", borderRadius: 8, padding: "10px 14px", background: activeTab === "directory" ? brand : "transparent", color: activeTab === "directory" ? "#fff" : "#466158", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Alumni Directory</button>
      {[
        { href: "/alumni/reviews", label: "Profile Updates" },
        { href: "/alumni/tasks", label: "Follow-ups" },
        { href: "/alumni/communications", label: "Engagement" },
        { href: "/alumni/events", label: "Events" },
        { href: "/alumni/mentorship", label: "Mentorship" },
        { href: "/alumni/referrals", label: "Referrals" },
        { href: "/alumni/reports", label: "Reports" },
      ].map((item) => <Link key={item.href} href={item.href} style={{ display: "inline-flex", alignItems: "center", border: "1px solid transparent", borderRadius: 8, padding: "10px 12px", color: "#466158", textDecoration: "none", fontSize: 13, fontWeight: 750 }}>{item.label}</Link>)}
    </nav>

    )}
{activeTab === "directory" && (
    <>
    <nav className="ciu-status-tabs" aria-label="Alumni verification filters" style={{ marginBottom: 14 }}>
      {[
        { label: "All Alumni", value: "all", count: total },
        { label: "Needs Review", value: "needs_review", count: needsReview },
        { label: "Verified", value: "verified", count: verified },
      ].map((tab) => (
        <button key={tab.value} type="button" onClick={() => { setPage(0); setStatus(tab.value); }}
          className={status === tab.value ? "ciu-status-tab is-active" : "ciu-status-tab"} aria-pressed={status === tab.value}>
          <span>{tab.label}</span><span className="ciu-status-count">{tab.count.toLocaleString()}</span>
        </button>
      ))}
    </nav>
    {progress && <div style={{ ...card, marginBottom: 14, borderColor: "#c9e2d3", color: brand, fontSize: 13 }}>{progress}</div>}
    {error && <div role="alert" style={{ ...card, marginBottom: 14, borderColor: "#f4c7c7", color: "#a32828", fontSize: 13 }}>{error}</div>}
    <section style={card}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div><h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Alumni Directory</h2><p style={{ margin: "4px 0 0", fontSize: 13, color: "#829088" }}>Showing {matchCount.toLocaleString()} matching records. Page {page + 1} of {Math.max(1, Math.ceil(matchCount / pageSize))}. Search by name, Alumni ID or email.</p></div>
        <button onClick={() => void load()} style={{ border: "1px solid #d9e4dd", background: "#fff", color: brand, borderRadius: 8, padding: "9px 13px", fontWeight: 700, cursor: "pointer" }}>Refresh</button>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <input value={search} onChange={(e) => { setPage(0); setSearch(e.target.value); }} placeholder="Search alumni…" style={{ flex: "1 1 240px", minWidth: 180, border: "1px solid #dce5df", borderRadius: 8, padding: "10px 12px", color: "#173d34" }} />
        <select value={status} onChange={(e) => { setPage(0); setStatus(e.target.value); }} style={{ border: "1px solid #dce5df", borderRadius: 8, padding: "10px 12px", color: "#173d34", background: "#fff" }}>
          <option value="all">All verification statuses</option><option value="needs_review">Needs review</option><option value="contact_required">Contact required</option><option value="in_progress">In progress</option><option value="verified">Verified</option>
        </select>
      </div>
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", minWidth: 780, fontSize: 13 }}>
        <thead><tr style={{ background: "#f4f8f5", textAlign: "left", color: "#61736a" }}>{["Alumni","Programme","Graduation","Contact","Employment","Profile status","Action"].map((h) => <th key={h} style={{ padding: 12, fontWeight: 800 }}>{h === "Action" ? "Profile" : h}</th>)}</tr></thead>
        <tbody>{loading ? <tr><td colSpan={7} style={{ padding: 24, textAlign: "center", color: "#819087" }}>Loading alumni records…</td></tr> : rows.length === 0 ? <tr><td colSpan={7} style={{ padding: 24, textAlign: "center", color: "#819087" }}>No matching alumni records found.</td></tr> : rows.map((a) => <tr key={a.id} style={{ borderTop: "1px solid #edf1ee" }}>
          <td style={{ padding: 12 }}><button type="button" onClick={() => setSelectedAlumnus(a)} style={{ border: 0, padding: 0, background: "transparent", color: "#106053", fontWeight: 800, textAlign: "left", cursor: "pointer" }}>{a.full_name}</button><div style={{ color: "#87958d", marginTop: 3 }}>{a.alumni_id}</div><div style={{ color: "#106053", fontSize: 13, marginTop: 3 }}>Open details →</div></td>
          <td style={{ padding: 12 }}>{a.program || "—"}</td><td style={{ padding: 12 }}>{a.graduation_year || "—"}</td>
          <td style={{ padding: 12 }}><div>{a.phone || "No phone"}</div><div style={{ color: "#87958d", marginTop: 3 }}>{a.work_email || "No email"}</div></td>
          <td style={{ padding: 12 }}>{a.employment_status || "Not updated"}</td>
          <td style={{ padding: 12 }}><span style={{ display: "inline-block", padding: "5px 8px", borderRadius: 20, fontWeight: 700, fontSize: 13, color: a.verification_status === "verified" ? "#17643f" : "#855b0a", background: a.verification_status === "verified" ? "#e7f5ec" : "#fff4d9" }}>{a.verification_status.replaceAll("_", " ")}</span>{a.missing_fields?.length ? <div style={{ color: "#9b6b1a", fontSize: 13, marginTop: 4 }}>{a.missing_fields.length} missing fields</div> : null}</td>
          <td style={{ padding: 12 }}><button type="button" onClick={() => setSelectedAlumnus(a)} style={{ display: "inline-flex", alignItems: "center", border: "1px solid #106053", borderRadius: 7, padding: "7px 10px", background: "#106053", color: "#fff", fontSize: 13, fontWeight: 750, cursor: "pointer", whiteSpace: "nowrap" }}>View details</button></td>
        </tr>)}</tbody>
      </table></div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 14 }}>
        <div style={{ color: "#84928b", fontSize: 13 }}>Showing {matchCount === 0 ? 0 : page * pageSize + 1}–{Math.min((page + 1) * pageSize, matchCount)} of {matchCount.toLocaleString()} matching records · Database total: {total.toLocaleString()}.</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button disabled={page === 0 || loading} onClick={() => setPage((current) => Math.max(0, current - 1))} style={{ border: "1px solid #d9e4dd", background: page === 0 ? "#f4f7f5" : "#fff", color: brand, borderRadius: 8, padding: "8px 12px", fontWeight: 700, cursor: page === 0 ? "not-allowed" : "pointer", opacity: page === 0 ? .55 : 1 }}>Previous</button>
          <button disabled={(page + 1) * pageSize >= matchCount || loading} onClick={() => setPage((current) => current + 1)} style={{ border: "1px solid #d9e4dd", background: (page + 1) * pageSize >= matchCount ? "#f4f7f5" : "#fff", color: brand, borderRadius: 8, padding: "8px 12px", fontWeight: 700, cursor: (page + 1) * pageSize >= matchCount ? "not-allowed" : "pointer", opacity: (page + 1) * pageSize >= matchCount ? .55 : 1 }}>Next</button>
        </div>
      </div>
    </section>

    </>
    )}
    {selectedAlumnus && <div onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedAlumnus(null); }} style={{ position: "fixed", inset: 0, zIndex: 110, background: "rgba(10,25,20,.38)", backdropFilter: "blur(2px)" }}>
      <aside role="dialog" aria-modal="true" aria-labelledby="alumni-details-title" className="ciu-alumni-drawer" style={{ marginLeft: "auto", width: "min(560px, 100%)", height: "100dvh", overflowY: "auto", background: "#fff", boxShadow: "-18px 0 50px rgba(15,23,42,.18)", borderLeft: "1px solid #e2e8f0", display: "flex", flexDirection: "column" }}>
        <header style={{ position: "sticky", top: 0, zIndex: 2, background: "rgba(255,255,255,.96)", backdropFilter: "blur(10px)", padding: "20px 24px", borderBottom: "1px solid #e5ece7", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
          <div><div style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1.5, color: brand }}>ALUMNI PROFILE</div><h2 id="alumni-details-title" style={{ margin: "5px 0 3px", fontSize: 21, fontWeight: 800, color: "#173d34" }}>{selectedAlumnus.full_name}</h2><p style={{ margin: 0, fontSize: 13, color: "#718078" }}>{selectedAlumnus.alumni_id}</p></div>
          <button type="button" aria-label="Close alumni details" onClick={() => setSelectedAlumnus(null)} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: "7px 10px", background: "#fff", color: "#52645a", cursor: "pointer" }}>✕</button>
        </header>
        <div style={{ padding: 22, display: "grid", gap: 14, flex: 1, alignContent: "start" }}>
          <section style={{ ...card, background: "#f4faf6", borderColor: "#dcefe2" }}><div style={{ fontSize: 13, color: "#66766e", fontWeight: 800, letterSpacing: 1 }}>PROFILE STATUS</div><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 9 }}><span style={{ display: "inline-flex", borderRadius: 20, padding: "6px 10px", background: selectedAlumnus.verification_status === "verified" ? "#e0f4e7" : "#fff0cf", color: selectedAlumnus.verification_status === "verified" ? "#17643f" : "#855b0a", fontSize: 13, fontWeight: 800 }}>{selectedAlumnus.verification_status.replaceAll("_", " ")}</span><span style={{ fontSize: 13, color: "#718078" }}>{selectedAlumnus.missing_fields?.length || 0} missing field(s)</span></div></section>
          <section style={card}><h3 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Contact information</h3><dl style={{ display: "grid", gap: 13, margin: "15px 0 0", fontSize: 13 }}><div><dt style={{ color: "#819087", fontSize: 13 }}>Telephone</dt><dd style={{ margin: "4px 0 0", color: "#173d34", fontWeight: 650 }}>{selectedAlumnus.phone ? <a href={"tel:" + selectedAlumnus.phone} style={{ color: brand }}>{selectedAlumnus.phone}</a> : "Not provided"}</dd></div><div><dt style={{ color: "#819087", fontSize: 13 }}>Email</dt><dd style={{ margin: "4px 0 0", overflowWrap: "anywhere", color: "#173d34", fontWeight: 650 }}>{selectedAlumnus.work_email ? <a href={"mailto:" + selectedAlumnus.work_email} style={{ color: brand }}>{selectedAlumnus.work_email}</a> : "Not provided"}</dd></div></dl><div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>{selectedAlumnus.phone && <a href={"https://wa.me/" + selectedAlumnus.phone.replace(/\\D/g, "")} target="_blank" rel="noreferrer" style={{ display: "inline-flex", padding: "8px 11px", border: "1px solid #d9e4dd", borderRadius: 8, color: brand, textDecoration: "none", fontSize: 13, fontWeight: 750 }}>WhatsApp</a>}{selectedAlumnus.phone && <a href={"tel:" + selectedAlumnus.phone} style={{ display: "inline-flex", padding: "8px 11px", border: "1px solid #d9e4dd", borderRadius: 8, color: brand, textDecoration: "none", fontSize: 13, fontWeight: 750 }}>Call</a>}{selectedAlumnus.work_email && <a href={"mailto:" + selectedAlumnus.work_email} style={{ display: "inline-flex", padding: "8px 11px", border: "1px solid #d9e4dd", borderRadius: 8, color: brand, textDecoration: "none", fontSize: 13, fontWeight: 750 }}>Email</a>}<Link href={"/alumni/communications?alumni_id=" + encodeURIComponent(selectedAlumnus.id) + "&alumni_name=" + encodeURIComponent(selectedAlumnus.full_name)} style={{ display: "inline-flex", padding: "8px 11px", border: "1px solid #d9e4dd", borderRadius: 8, color: brand, textDecoration: "none", fontSize: 13, fontWeight: 750 }}>Log contact</Link><Link href={"/alumni/tasks?alumni_id=" + encodeURIComponent(selectedAlumnus.id) + "&alumni_name=" + encodeURIComponent(selectedAlumnus.full_name)} style={{ display: "inline-flex", padding: "8px 11px", border: "1px solid #d9e4dd", borderRadius: 8, color: brand, textDecoration: "none", fontSize: 13, fontWeight: 750 }}>Create follow-up</Link></div></section>
          <section style={card}><h3 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Academic information</h3><dl style={{ display: "grid", gap: 13, margin: "15px 0 0", fontSize: 13 }}><div><dt style={{ color: "#819087", fontSize: 13 }}>Programme</dt><dd style={{ margin: "4px 0 0", color: "#173d34", fontWeight: 650 }}>{selectedAlumnus.program || "Not recorded"}</dd></div><div><dt style={{ color: "#819087", fontSize: 13 }}>Graduation year</dt><dd style={{ margin: "4px 0 0", color: "#173d34", fontWeight: 650 }}>{selectedAlumnus.graduation_year || "Not recorded"}</dd></div><div><dt style={{ color: "#819087", fontSize: 13 }}>Employment status</dt><dd style={{ margin: "4px 0 0", color: "#173d34", fontWeight: 650 }}>{selectedAlumnus.employment_status || "Not updated"}</dd></div></dl></section>
          {!!selectedAlumnus.missing_fields?.length && <section style={{ ...card, borderColor: "#f1d9a4", background: "#fffbef" }}><h3 style={{ margin: 0, fontSize: 13, fontWeight: 800, color: "#855b0a" }}>Information to complete</h3><p style={{ margin: "8px 0 0", fontSize: 13, lineHeight: 1.6, color: "#785a22" }}>{selectedAlumnus.missing_fields.join(", ").replaceAll("_", " ")}</p></section>}
        </div>
        <footer style={{ position: "sticky", bottom: 0, padding: 18, display: "flex", gap: 8, background: "#fff", borderTop: "1px solid #e5ece7" }}><button type="button" onClick={() => { window.location.href = "/alumni/" + selectedAlumnus.id; }} style={{ flex: 1, padding: "10px 14px", border: 0, borderRadius: 8, background: brand, color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Open full profile</button><button type="button" onClick={() => setSelectedAlumnus(null)} style={{ padding: "10px 14px", border: "1px solid #d9e4dd", borderRadius: 8, background: "#fff", color: brand, fontSize: 13, fontWeight: 750, cursor: "pointer" }}>Close</button></footer>
      </aside>
    </div>}
    <div style={{ marginTop: 14, color: "#7c8982", fontSize: 13 }}>Import tip: export the “Master Alumni Database” worksheet from your workbook as CSV (UTF-8), then upload it here. The import keeps all records and skips duplicate Alumni IDs.</div>
  </div>;
}
