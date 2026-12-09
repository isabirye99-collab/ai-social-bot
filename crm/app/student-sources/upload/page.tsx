"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type ImportBatch = { id: string; original_file_name: string; status: string; total_rows: number; intake_summary: Record<string, number>; created_at: string };
type ImportRow = { id: string; sheet_name: string; source_row_number: number; intake_year: number | null; intake_month: number | null; intake_label: string; raw_data: Record<string, unknown>; row_issues: string[]; duplicate_key: string | null; publish_status: "pending" | "published" | "duplicate" | "skipped"; published_response_id: string | null; published_at: string | null };
type SheetJs = {
  read: (data: ArrayBuffer, opts: Record<string, unknown>) => { SheetNames: string[]; Sheets: Record<string, unknown> };
  utils: { sheet_to_json: (sheet: unknown, opts: Record<string, unknown>) => Record<string, unknown>[]; book_new: () => unknown; json_to_sheet: (rows: Record<string, unknown>[]) => unknown; book_append_sheet: (wb: unknown, ws: unknown, name: string) => void };
  writeFile: (wb: unknown, name: string) => void;
};
declare global { interface Window { XLSX?: SheetJs } }
const bucket = "referral-source-lists";
const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800";
const button = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50";
const primary = "rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50";
const monthNames = ["January","February","March","April","May","June","July","August","September","October","November","December"];
function inferIntake(sheetName: string, rows: Record<string, unknown>[]) {
  const text = sheetName.toLowerCase();
  const monthIndex = monthNames.findIndex(m => text.includes(m.toLowerCase()));
  const shortMonth = /\bfeb\b/i.test(text) ? 2 : /\baug\b/i.test(text) ? 8 : /\bjan\b/i.test(text) ? 1 : /\bmar\b/i.test(text) ? 3 : /\bapr\b/i.test(text) ? 4 : /\bmay\b/i.test(text) ? 5 : /\bjun\b/i.test(text) ? 6 : /\bjul\b/i.test(text) ? 7 : /\bsep\b/i.test(text) ? 9 : /\boct\b/i.test(text) ? 10 : /\bnov\b/i.test(text) ? 11 : /\bdec\b/i.test(text) ? 12 : 0;
  const month = monthIndex >= 0 ? monthIndex + 1 : shortMonth;
  const yearMatch = text.match(/20\d{2}/);
  let year = yearMatch ? Number(yearMatch[0]) : null;
  let detectedMonth = month || null;
  if ((!year || !detectedMonth) && rows.length) {
    const keys = Object.keys(rows[0]);
    const intakeKey = keys.find(k => /intake|cohort|semester/i.test(k));
    if (intakeKey) {
      const value = String(rows[0][intakeKey] ?? "");
      const vm = value.match(/(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[^0-9]*(20\d{2})/i);
      if (vm) {
        const token = vm[1].toLowerCase();
        detectedMonth = monthNames.findIndex(m => m.toLowerCase().startsWith(token.slice(0,3))) + 1;
        year = Number(vm[2]);
      }
    }
  }
  return { year, month: detectedMonth, label: year && detectedMonth ? new Date(year, detectedMonth - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "Unassigned" };
}
function normal(v: unknown) { return String(v ?? "").trim().toLowerCase().replace(/\s+/g, " "); }
function duplicateIdentity(row: Record<string, unknown>) {
  const entries = Object.entries(row);
  const find = (pattern: RegExp) => entries.find(([k,v]) => pattern.test(k) && normal(v));
  const phone = find(/phone|mobile|whatsapp|contact number|telephone/i)?.[1];
  const email = find(/e.?mail/i)?.[1];
  const name = find(/student.?name|full.?name|^name$/i)?.[1];
  if (phone) return "phone:" + normal(phone).replace(/[^\d+]/g, "");
  if (email) return "email:" + normal(email);
  if (name) return "name:" + normal(name);
  return null;
}
function rowIssues(row: Record<string, unknown>) {
  const entries = Object.entries(row);
  const issues: string[] = [];
  const nonEmpty = entries.filter(([,v]) => String(v ?? "").trim() !== "");
  if (!nonEmpty.length) issues.push("Empty row");
  const hasName = entries.some(([k,v]) => /student.?name|full.?name|^name$/i.test(k) && normal(v));
  if (nonEmpty.length && !hasName) issues.push("Student name not identified");
  const hasSource = entries.some(([k,v]) => /source|referrer|agent|school|referral/i.test(k) && normal(v));
  if (nonEmpty.length && !hasSource) issues.push("Source/referrer field not identified");
  return issues;
}

export default function ReferralListUploadPage() {
  const supabase = createClient();
  const [files, setFiles] = useState<{name:string;id:string;created_at:string}[]>([]);
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [activeBatch, setActiveBatch] = useState("");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [selected, setSelected] = useState<File | null>(null);
  const [intakeFilter, setIntakeFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [selectedRows, setSelectedRows] = useState<string[]>([]);

  const loadFiles = useCallback(async () => {
    const { data, error: e } = await supabase.storage.from(bucket).list("", { limit: 100, sortBy: { column: "created_at", order: "desc" } });
    if (e) setError(e.message); else setFiles((data || []).filter(x=>x.name && !x.name.endsWith("/")) as {name:string;id:string;created_at:string}[]);
  }, [supabase]);
  const loadBatches = useCallback(async () => {
    const { data, error: e } = await supabase.from("student_source_import_batches").select("id,original_file_name,status,total_rows,intake_summary,created_at").order("created_at",{ascending:false}).limit(50);
    if (e) { setError(e.message); return; }
    const found = (data || []) as ImportBatch[];
    setBatches(found);
    setActiveBatch(current => current && found.some(x=>x.id===current) ? current : found[0]?.id || "");
  }, [supabase]);
  const loadRows = useCallback(async (batchId: string) => {
    if (!batchId) { setRows([]); return; }
    setError("");
    const { data, error: e } = await supabase.from("student_source_import_rows").select("id,sheet_name,source_row_number,intake_year,intake_month,intake_label,raw_data,row_issues,duplicate_key,publish_status,published_response_id,published_at").eq("batch_id",batchId).order("sheet_name").order("source_row_number").limit(5000);
    if (e) setError(e.message); else setRows((data || []) as ImportRow[]);
  }, [supabase]);
  useEffect(() => { void loadFiles(); void loadBatches(); }, [loadFiles,loadBatches]);
  useEffect(() => { void loadRows(activeBatch); }, [activeBatch,loadRows]);

  const active = batches.find(x=>x.id===activeBatch);
  const intakeOptions = useMemo(() => {
    const found = new Map<string,string>();
    rows.forEach(r=>found.set(r.intake_year && r.intake_month ? `${r.intake_year}-${r.intake_month}` : "unassigned",r.intake_label));
    return [...found.entries()].sort((a,b)=>a[0]==="unassigned"?1:b[0]==="unassigned"?-1:a[0].localeCompare(b[0]));
  },[rows]);
  const filteredRows = useMemo(() => rows.filter(r => {
    const intakeOk = intakeFilter==="all" || (intakeFilter==="unassigned" ? !r.intake_year || !r.intake_month : intakeFilter===`${r.intake_year}-${r.intake_month}`);
    const q=search.toLowerCase().trim();
    return intakeOk && (!q || r.sheet_name.toLowerCase().includes(q) || Object.values(r.raw_data).some(v=>String(v??"").toLowerCase().includes(q)));
  }),[rows,intakeFilter,search]);
  const duplicateCount = useMemo(()=>filteredRows.filter(r=>r.duplicate_key && rows.filter(x=>x.duplicate_key===r.duplicate_key).length>1).length,[filteredRows,rows]);
  const issueCount = filteredRows.filter(r=>r.row_issues.length>0).length;
  const intakeCount = intakeFilter==="all" ? rows.length : filteredRows.length;
  const selectableRows = filteredRows.filter(r => r.publish_status === "pending");
  const selectedCount = selectedRows.filter(id => selectableRows.some(r => r.id === id)).length;

  async function ensureXlsx(): Promise<SheetJs> {
    if (window.XLSX) return window.XLSX;
    await new Promise<void>((resolve,reject)=>{
      const existing=document.querySelector<HTMLScriptElement>('script[data-sheetjs="true"]');
      if(existing){ existing.addEventListener("load",()=>resolve(),{once:true}); existing.addEventListener("error",()=>reject(new Error("Could not load Excel workbook reader.")),{once:true}); return; }
      const script=document.createElement("script"); script.src="https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; script.async=true; script.dataset.sheetjs="true";
      script.onload=()=>resolve(); script.onerror=()=>reject(new Error("Could not load Excel workbook reader. Check your internet connection and retry.")); document.head.appendChild(script);
    });
    if(!window.XLSX) throw new Error("Excel workbook reader did not initialise.");
    return window.XLSX;
  }

  async function uploadAndAnalyse() {
    if (!selected) { setError("Choose the original Excel workbook first."); return; }
    if (!/\.(xlsx|xls|csv)$/i.test(selected.name)) { setError("Choose an Excel workbook (.xlsx or .xls) or CSV file."); return; }
    if (selected.size > 20*1024*1024) { setError("The file must be 20 MB or smaller."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const XLSX=await ensureXlsx();
      const workbook=XLSX.read(await selected.arrayBuffer(),{type:"array",cellDates:true});
      const staged: Omit<ImportRow,"id">[]=[];
      const counts: Record<string,number>={};
      for (const sheetName of workbook.SheetNames) {
        const sheet=workbook.Sheets[sheetName];
        const raw=XLSX.utils.sheet_to_json(sheet,{defval:"",raw:false});
        const intake=inferIntake(sheetName,raw);
        for (let i=0;i<raw.length;i++) {
          const data=raw[i];
          if (!Object.values(data).some(v=>String(v??"").trim())) continue;
          const identity=duplicateIdentity(data);
          const issues=rowIssues(data);
          if(!intake.year || !intake.month) issues.push("Intake could not be identified");
          const key=intake.year&&intake.month ? `${intake.year}-${intake.month}` : "unassigned";
          counts[key]=(counts[key]||0)+1;
          staged.push({sheet_name:sheetName,source_row_number:i+2,intake_year:intake.year,intake_month:intake.month,intake_label:intake.label,raw_data:data,row_issues:issues,duplicate_key:identity,publish_status:"pending",published_response_id:null,published_at:null});
        }
      }
      if(!staged.length) throw new Error("No data rows were found in the workbook. Check that each sheet has a header row and data.");
      const {data:{user}}=await supabase.auth.getUser();
      const safeName=selected.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      const storagePath=`${new Date().toISOString().replace(/[:.]/g,"-")}_${safeName}`;
      const {error:storageError}=await supabase.storage.from(bucket).upload(storagePath,selected,{upsert:false,contentType:selected.type||"application/octet-stream"});
      if(storageError) throw new Error("Analysis was not saved because the original workbook could not be stored: "+storageError.message);
      const summary:Record<string,number>={};
      staged.forEach(r=>{const k=r.intake_year&&r.intake_month?r.intake_label:"Unassigned";summary[k]=(summary[k]||0)+1;});
      const {data:batch,error:batchError}=await supabase.from("student_source_import_batches").insert({original_file_name:selected.name,uploaded_by:user?.id||null,status:"review",total_rows:staged.length,intake_summary:summary}).select("id").single();
      if(batchError||!batch) throw new Error(batchError?.message||"Could not create import review batch.");
      for(let i=0;i<staged.length;i+=100) {
        const chunk=staged.slice(i,i+100).map(r=>({...r,batch_id:batch.id}));
        const {error:insertError}=await supabase.from("student_source_import_rows").insert(chunk as never[]);
        if(insertError) throw new Error(`Import batch created, but row upload stopped at ${i} of ${staged.length}: ${insertError.message}. Refresh and check the batch before retrying.`);
      }
      setNotice(`Workbook analysed and staged: ${staged.length.toLocaleString()} rows across ${workbook.SheetNames.length} sheets. Original file retained. No CRM student records were changed.`);
      setSelected(null); const input=document.getElementById("referral-workbook") as HTMLInputElement|null; if(input) input.value="";
      await loadFiles(); await loadBatches(); setActiveBatch(batch.id); setIntakeFilter("all");
    } catch(e) { setError(e instanceof Error?e.message:"Workbook upload failed."); }
    finally { setBusy(false); }
  }

  async function setBatchStatus(status:"approved"|"review") {
    if(!activeBatch) return;
    setBusy(true); setError(""); setNotice("");
    const {error:e}=await supabase.from("student_source_import_batches").update({status,updated_at:new Date().toISOString()}).eq("id",activeBatch);
    if(e) setError(e.message); else {setNotice(status==="approved"?"Import marked reviewed and approved for Finance export.":"Import returned to review."); await loadBatches();}
    setBusy(false);
  }
  const valueFor = (data:Record<string,unknown>, pattern:RegExp) => {
    const hit=Object.entries(data).find(([key,value])=>pattern.test(key)&&String(value??"").trim()!=="");
    return hit ? String(hit[1]).trim() : "";
  };
  const normKey = (value:string) => value.trim().toLowerCase().replace(/[^a-z0-9@+]/g,"");
  async function publishSelected() {
    if(!activeBatch || !selectedRows.length) {setError("Select one or more pending rows to publish.");return;}
    const chosen=filteredRows.filter(r=>selectedRows.includes(r.id)&&r.publish_status==="pending");
    if(!chosen.length) {setError("The selected rows have already been processed. Refresh the batch and select pending rows.");return;}
    if(!window.confirm("Publish "+chosen.length+" selected source/referral rows to Student Sources & Referrals? Records will remain pending verification and no commission claims or payments will be created.")) return;
    setBusy(true);setError("");setNotice("");
    let published=0,duplicates=0,skipped=0;
    try {
      const existing: {student_name:string;student_phone:string|null;student_email:string|null;intake_year:number|null;intake_month:number|null}[]=[];
      let from=0;
      while(true) {
        const {data,error:e}=await supabase.from("student_source_responses").select("student_name,student_phone,student_email,intake_year,intake_month").range(from,from+999);
        if(e) throw new Error("Could not check existing source records for duplicates: "+e.message);
        const page=(data||[]) as typeof existing;
        existing.push(...page);
        if(page.length<1000) break;
        from+=1000;
      }
      const knownPhones=new Set(existing.map(x=>normKey(x.student_phone||"")).filter(Boolean));
      const knownEmails=new Set(existing.map(x=>normKey(x.student_email||"")).filter(Boolean));
      const knownNames=new Set(existing.map(x=>normKey(x.student_name||"")).filter(Boolean));
      const categoryOptions=["Alumni","Individuals","Other referral partners","Staff","Current students","Education agents","Schools or organisations"];
      for(const row of chosen) {
        const data=row.raw_data;
        const studentName=valueFor(data,/student.?name|full.?name|^name$/i);
        const phone=valueFor(data,/phone|mobile|whatsapp|contact number|telephone/i);
        const email=valueFor(data,/e.?mail/i);
        const programme=valueFor(data,/programme|program|course/i);
        const referrer=valueFor(data,/referrer|referred by|specify.*name|person.*name|agent name/i);
        const explicitSource=valueFor(data,/first source|source channel|marketing source|lead source|how did you hear|source of/i);
        const month=row.intake_month;
        const identityPhone=normKey(phone), identityEmail=normKey(email), identityName=normKey(studentName);
        if(!studentName || !month || !row.intake_year || ![2,4,8,11].includes(month)) {
          await supabase.from("student_source_import_rows").update({publish_status:"skipped"}).eq("id",row.id);
          skipped++; continue;
        }
        if((identityPhone&&knownPhones.has(identityPhone))||(identityEmail&&knownEmails.has(identityEmail))||(!identityPhone&&!identityEmail&&identityName&&knownNames.has(identityName))) {
          await supabase.from("student_source_import_rows").update({publish_status:"duplicate"}).eq("id",row.id);
          duplicates++; continue;
        }
        const rawCategory=valueFor(data,/referrer category|referral category|partner category/i);
        const category=categoryOptions.find(c=>c.toLowerCase()===rawCategory.toLowerCase())||null;
        const payload={
          student_name:studentName, student_phone:phone||null, student_email:email||null,
          programme:programme||null, intake_year:row.intake_year, intake_month:month,
          first_source:explicitSource||"Other", influential_factor:explicitSource?null:"Imported from referral source list; original first-source category requires review",
          referrer_category:category, referrer_name:referrer||null, referrer_contact:null,
          privacy_consent:false, match_status:"review_required", verification_status:"pending",
          review_notes:"Imported from "+(active?.original_file_name||"source workbook")+" — sheet "+row.sheet_name+", row "+row.source_row_number+". Requires verification before any commission assessment."
        };
        const {data:inserted,error:e}=await supabase.from("student_source_responses").insert(payload).select("id").single();
        if(e) {
          if(/duplicate|unique/i.test(e.message)) {
            await supabase.from("student_source_import_rows").update({publish_status:"duplicate"}).eq("id",row.id);
            duplicates++; continue;
          }
          throw new Error("Published "+published+" rows before an insert failed at source row "+row.source_row_number+": "+e.message);
        }
        const {error:trackingError}=await supabase.from("student_source_import_rows").update({publish_status:"published",published_response_id:inserted.id,published_at:new Date().toISOString()}).eq("id",row.id);
        if(trackingError) throw new Error("The source record was published, but import tracking failed for source row "+row.source_row_number+": "+trackingError.message+". Refresh before retrying; duplicate checks will protect against re-insertion.");
        if(identityPhone) knownPhones.add(identityPhone);
        if(identityEmail) knownEmails.add(identityEmail);
        if(identityName) knownNames.add(identityName);
        published++;
      }
      const {error:batchError}=await supabase.from("student_source_import_batches").update({status:"approved",updated_at:new Date().toISOString()}).eq("id",activeBatch);
      if(batchError) throw new Error("Rows were processed, but batch status update failed: "+batchError.message);
      setSelectedRows([]);
      await loadRows(activeBatch);await loadBatches();
      setNotice("Publish complete: "+published+" added to Student Sources & Referrals; "+duplicates+" flagged as duplicates; "+skipped+" skipped because required student/contact/intake details were missing or unsupported. All published records remain pending verification; no commission claims were created.");
    } catch(e) {setError(e instanceof Error?e.message:"Could not publish the selected source rows.");}
    finally {setBusy(false);}
  }

  async function exportWorkbook() {
    if(!activeBatch||!active) return;
    setBusy(true); setError("");
    try {
      const XLSX=await ensureXlsx();
      const exportRows=filteredRows.map(r=>({Intake:r.intake_label,Source_Sheet:r.sheet_name,Source_Row:r.source_row_number,...r.raw_data,Review_Issues:r.row_issues.join("; "),Possible_Duplicate:r.duplicate_key&&rows.filter(x=>x.duplicate_key===r.duplicate_key).length>1?"Review duplicate":"",Publish_Status:r.publish_status,Published_Response_ID:r.published_response_id||"",}));
      const wb=XLSX.utils.book_new();
      if(exportRows.length) XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(exportRows),"Reviewed Source Data");
      const summary=[...intakeOptions.map(([key,label])=>({Intake:label,Records:rows.filter(r=>key==="unassigned"?(!r.intake_year||!r.intake_month):key===`${r.intake_year}-${r.intake_month}`).length}))];
      XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(summary),"Intake Summary");
      XLSX.writeFile(wb,`CIU_Student_Sources_${active.original_file_name.replace(/\.(xlsx|xls|csv)$/i,"")}.xlsx`);
      await supabase.from("student_source_import_batches").update({status:"exported",updated_at:new Date().toISOString()}).eq("id",activeBatch);
      await loadBatches(); setNotice(`Finance workbook generated with ${exportRows.length.toLocaleString()} records for the selected view.`);
    } catch(e) {setError(e instanceof Error?e.message:"Could not generate Finance workbook.");}
    finally {setBusy(false);}
  }
  async function downloadOriginal(file:{name:string}) {
    const {data,error:e}=await supabase.storage.from(bucket).createSignedUrl(file.name,60);
    if(e||!data?.signedUrl){setError(e?.message||"Could not create download link.");return;}
    window.open(data.signedUrl,"_blank","noopener,noreferrer");
  }

  return <main className="mx-auto max-w-[1500px] space-y-5 p-4 pb-24 sm:p-7">
    <header><a href="/student-sources" className="text-sm font-semibold text-emerald-800 underline">← Back to Student Sources &amp; Referrals</a><p className="mt-4 text-xs font-bold uppercase tracking-[.16em] text-emerald-800">Intake-aware data review</p><h1 className="mt-1 text-2xl font-extrabold text-slate-900">Upload &amp; Analyse Student Source Lists</h1><p className="mt-2 max-w-4xl text-sm text-slate-600">Upload and review referral/source rows by intake. Select eligible rows to publish into Student Sources &amp; Referrals; published records stay pending verification and this workflow never creates commission claims or authorises payment.</p></header>
    {error&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    {notice&&<div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-bold text-slate-900">1. Upload workbook for analysis</h2><input id="referral-workbook" type="file" accept=".xlsx,.xls,.csv" className={field+" block w-full"} onChange={e=>setSelected(e.target.files?.[0]||null)}/>{selected&&<p className="text-sm text-slate-600">{selected.name} · {(selected.size/1024).toFixed(0)} KB</p>}<button className={primary} disabled={busy||!selected} onClick={()=>void uploadAndAnalyse()}>{busy?"Processing workbook…":"Upload & Analyse Workbook"}</button><p className="text-xs text-slate-500">Private original-file storage · Maximum 20 MB · Analysis data is held separately from the CRM student database.</p></section>
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold text-slate-900">2. Review imported data</h2><button className={button} onClick={()=>{void loadBatches();void loadFiles();}}>Refresh</button></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold text-slate-700">Imported workbook<select className={field+" mt-1 block w-full"} value={activeBatch} onChange={e=>{setActiveBatch(e.target.value);setIntakeFilter("all");setSelectedRows([]);}}><option value="">Select an import</option>{batches.map(b=><option key={b.id} value={b.id}>{b.original_file_name} · {new Date(b.created_at).toLocaleString()}</option>)}</select></label><label className="text-sm font-semibold text-slate-700">Intake selector<select className={field+" mt-1 block w-full"} value={intakeFilter} onChange={e=>setIntakeFilter(e.target.value)}><option value="all">All Intakes</option>{intakeOptions.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
      {active&&<div className="flex flex-wrap items-center gap-2 text-sm"><span className="rounded-full bg-slate-100 px-3 py-1">Status: {active.status}</span><span className="rounded-full bg-slate-100 px-3 py-1">Workbook rows: {active.total_rows.toLocaleString()}</span><span className="rounded-full bg-slate-100 px-3 py-1">Selected view: {intakeCount.toLocaleString()}</span><span className="rounded-full bg-amber-50 px-3 py-1 text-amber-900">Rows with review flags: {issueCount}</span><span className="rounded-full bg-amber-50 px-3 py-1 text-amber-900">Possible duplicate rows: {duplicateCount}</span></div>}
      <div className="flex flex-wrap gap-2"><input className={field+" min-w-[220px] flex-1"} placeholder="Search student, referrer, source or sheet…" value={search} onChange={e=>setSearch(e.target.value)}/><button className={button} disabled={!activeBatch||busy} onClick={()=>void setBatchStatus("review")}>Return to review</button><button className={button} disabled={!activeBatch||busy} title="Approve the batch for review and Finance export" onClick={()=>{if((issueCount>0||duplicateCount>0)&&!window.confirm("There are rows with review flags or possible duplicates. Have you reviewed them and still want to approve this batch?")) return; void setBatchStatus("approved");}}>Approve Batch</button><button className={primary} disabled={!activeBatch||busy||selectedCount===0} title="Publish selected eligible rows to Student Sources & Referrals without creating commission claims" onClick={()=>void publishSelected()}>Approve &amp; Publish Selected ({selectedCount})</button><button className={button} disabled={!activeBatch||busy||!rows.length||!(active?.status==="approved"||active?.status==="exported")} title={active?.status==="approved"||active?.status==="exported"?"Generate reviewed Finance workbook":"Approve the batch before export"} onClick={()=>void exportWorkbook()}>Generate Finance Workbook (.xlsx)</button></div>
      {!activeBatch?<p className="text-sm text-slate-500">Upload a workbook to begin. Imported batches will appear here.</p>:filteredRows.length===0?<p className="text-sm text-slate-500">No rows match this intake/search selection.</p>:<><div className="mb-2 flex flex-wrap items-center gap-3 text-sm"><label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={selectableRows.length>0&&selectableRows.every(r=>selectedRows.includes(r.id))} onChange={e=>setSelectedRows(e.target.checked?Array.from(new Set([...selectedRows,...selectableRows.map(r=>r.id)])):selectedRows.filter(id=>!selectableRows.some(r=>r.id===id)))} disabled={!selectableRows.length||busy}/> Select all pending rows in this filtered view</label><span className="text-slate-500">{selectedCount} selected · {rows.filter(r=>r.publish_status==="published").length} published · {rows.filter(r=>r.publish_status==="duplicate").length} duplicates · {rows.filter(r=>r.publish_status==="skipped").length} skipped</span></div><div className="overflow-x-auto rounded-lg border border-slate-200"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-600"><tr><th className="p-3">Select</th><th className="p-3">Publish status</th><th className="p-3">Intake</th><th className="p-3">Sheet / row</th><th className="p-3">Student / first fields</th><th className="p-3">Review flags</th><th className="p-3">Duplicate check</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredRows.slice(0,250).map(r=><tr key={r.id} className="align-top"><td className="p-3"><input type="checkbox" aria-label={"Select source row "+r.source_row_number} checked={selectedRows.includes(r.id)} disabled={busy||r.publish_status!=="pending"} onChange={e=>setSelectedRows(old=>e.target.checked?[...new Set([...old,r.id])]:old.filter(id=>id!==r.id))}/></td><td className="p-3"><span className={r.publish_status==="published"?"font-semibold text-emerald-800":r.publish_status==="duplicate"?"font-semibold text-amber-800":r.publish_status==="skipped"?"text-slate-500":"text-slate-700"}>{r.publish_status.replaceAll("_"," ")}</span></td><td className="whitespace-nowrap p-3">{r.intake_label}</td><td className="p-3">{r.sheet_name}<div className="text-xs text-slate-500">Row {r.source_row_number}</div></td><td className="max-w-md p-3">{Object.entries(r.raw_data).slice(0,4).map(([k,v])=><div key={k} className="break-words"><span className="text-slate-500">{k}: </span>{String(v??"")||"—"}</div>)}</td><td className="p-3">{r.row_issues.length?r.row_issues.join("; "):<span className="text-emerald-800">No basic flags</span>}</td><td className="p-3">{r.duplicate_key&&rows.filter(x=>x.duplicate_key===r.duplicate_key).length>1?<span className="font-semibold text-amber-800">Possible duplicate</span>:<span className="text-slate-500">No match detected</span>}</td></tr>)}</tbody></table>{filteredRows.length>250&&<p className="p-3 text-xs text-slate-500">Showing first 250 of {filteredRows.length.toLocaleString()} matching rows. Export includes all matching rows.</p>}</div></>}
    </section>
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-bold text-slate-900">Original files</h2><p className="text-sm text-slate-600">Original uploaded workbooks are retained unchanged for audit and Finance reference.</p>{files.length===0?<p className="text-sm text-slate-500">No original files stored yet.</p>:<div className="divide-y divide-slate-100">{files.map(f=><div key={f.name} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="break-all text-sm font-semibold">{f.name.replace(/^\d{4}-\d{2}-\d{2}T[^_]+_/,"")}<div className="text-xs font-normal text-slate-500">{f.created_at?new Date(f.created_at).toLocaleString():"Stored securely"}</div></div><button className={button} onClick={()=>void downloadOriginal(f)}>Download original</button></div>)}</div>}</section>
  </main>;
}
