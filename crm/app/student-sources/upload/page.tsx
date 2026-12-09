"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type StoredFile = { name: string; id: string; created_at: string; metadata?: { size?: number } | null };
const bucket = "referral-source-lists";
const field = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800";
const button = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50";
const primary = "rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50";

export default function ReferralListUploadPage() {
  const supabase = createClient();
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [selected, setSelected] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.storage.from(bucket).list("", { limit: 100, sortBy: { column: "created_at", order: "desc" } });
    if (e) setError(e.message);
    else setFiles((data || []) as StoredFile[]);
  }, [supabase]);

  useEffect(() => { void load(); }, [load]);

  async function upload() {
    if (!selected) { setError("Choose the original Excel workbook first."); return; }
    if (!/\.(xlsx|xls|csv)$/i.test(selected.name)) { setError("Upload an Excel workbook (.xlsx or .xls) or CSV file."); return; }
    if (selected.size > 20 * 1024 * 1024) { setError("The file must be 20 MB or smaller."); return; }
    setBusy(true); setError(""); setNotice("");
    const safeName = selected.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${new Date().toISOString().replace(/[:.]/g, "-")}_${safeName}`;
    const { error: e } = await supabase.storage.from(bucket).upload(path, selected, { upsert: false, contentType: selected.type || "application/octet-stream" });
    if (e) setError(e.message);
    else { setNotice("Workbook uploaded securely. Finance-authorised staff can download the original file below."); setSelected(null); const input = document.getElementById("referral-workbook") as HTMLInputElement | null; if (input) input.value = ""; await load(); }
    setBusy(false);
  }

  async function download(file: StoredFile) {
    setError(""); setNotice("");
    const { data, error: e } = await supabase.storage.from(bucket).createSignedUrl(file.name, 60);
    if (e || !data?.signedUrl) { setError(e?.message || "Could not create a download link."); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  return <main className="mx-auto max-w-4xl space-y-5 p-4 pb-24 sm:p-7">
    <header><a href="/student-sources" className="text-sm font-semibold text-emerald-800 underline">← Back to Student Sources & Referrals</a><p className="mt-4 text-xs font-bold uppercase tracking-[.16em] text-emerald-800">Finance handover</p><h1 className="mt-1 text-2xl font-extrabold text-slate-900">Upload referral source list</h1><p className="mt-2 text-sm text-slate-600">Upload the original workbook for secure storage and Finance handover. This stores the file as-is; it does not import rows into the CRM or calculate tuition/commission amounts.</p></header>
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <label htmlFor="referral-workbook" className="block text-sm font-bold text-slate-800">Choose the workbook or CSV</label>
      <input id="referral-workbook" type="file" accept=".xlsx,.xls,.csv" className={field+" block w-full"} onChange={e=>setSelected(e.target.files?.[0] || null)} />
      {selected && <p className="text-sm text-slate-600">{selected.name} · {(selected.size / 1024).toFixed(0)} KB</p>}
      <button className={primary} disabled={busy || !selected} onClick={()=>void upload()}>{busy ? "Uploading…" : "Upload list securely"}</button>
      <p className="text-xs text-slate-500">Private storage · Maximum 20 MB · Accessible only to signed-in active staff in Finance, Marketing, Management or CRM administration.</p>
    </section>
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-slate-900">Available Finance handover files</h2><button className={button} onClick={()=>void load()}>Refresh list</button></div>
      {files.length===0 ? <p className="text-sm text-slate-500">No files uploaded yet.</p> : <div className="divide-y divide-slate-100">{files.filter(f=>f.name && !f.name.endsWith("/")).map(f=><div key={f.name} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="break-all text-sm font-semibold text-slate-800">{f.name.replace(/^\d{4}-\d{2}-\d{2}T[^_]+_/, "")}</p><p className="text-xs text-slate-500">{f.created_at ? new Date(f.created_at).toLocaleString() : "Stored in CRM"}</p></div><button className={button} onClick={()=>void download(f)}>Download for Finance</button></div>)}</div>}
    </section>
  </main>;
}
