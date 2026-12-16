"use client";
import { FormEvent, useState } from "react";

const months = [{m:2,n:"February"},{m:4,n:"April"},{m:8,n:"August"},{m:11,n:"November"}];
function getNextIntake() {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Kampala", year: "numeric", month: "numeric" }).formatToParts(new Date());
  const year = Number(parts.find(p => p.type === "year")?.value);
  const month = Number(parts.find(p => p.type === "month")?.value);
  const next = months.find(item => item.m >= month);
  return next ? { year, month: next.m } : { year: year + 1, month: 2 };
}
export default function WalkInInquiryPage() {
  const nextIntake = getNextIntake();
  const [form,setForm] = useState({name:"",phone:"",email:"",programme:"",intake_month:String(nextIntake.month),intake_year:String(nextIntake.year),notes:"",consent:false,website:""});
  const [saving,setSaving] = useState(false); const [done,setDone] = useState(false); const [error,setError] = useState("");
  const set = (k:string,v:string|boolean) => setForm(p=>({...p,[k]:v}));
  async function submit(e:FormEvent) {
    e.preventDefault(); setSaving(true); setError("");
    try {
      const base=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"";
      if(!base||!key) throw new Error("The inquiry form is temporarily unavailable. Please contact CIU reception.");
      const res=await fetch(`${base}/functions/v1/public-walk-in-inquiry`,{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:`Bearer ${key}`},body:JSON.stringify(form)});
      const data=await res.json(); if(!res.ok||!data.success) throw new Error(data.error||"Unable to submit inquiry.");
      setDone(true);
    } catch(e) { setError(e instanceof Error?e.message:"Unable to submit inquiry."); } finally { setSaving(false); }
  }
  const field:React.CSSProperties={width:"100%",padding:12,border:"1px solid #d1ded5",borderRadius:8,boxSizing:"border-box",background:"#fff"};
  const label:React.CSSProperties={display:"grid",gap:6,fontSize:13,fontWeight:700,color:"#29483a"};
  return <main style={{minHeight:"100vh",background:"#f4f8f5",padding:20,color:"#173b2b",fontFamily:"Arial,sans-serif"}}><section style={{maxWidth:700,margin:"0 auto",background:"white",padding:"clamp(20px,4vw,36px)",borderRadius:16,border:"1px solid #e0e9e3"}}>
    <header style={{textAlign:"center",marginBottom:24}}><p style={{color:"#08715b",fontWeight:800,letterSpacing:1,fontSize:12}}>CLARKE INTERNATIONAL UNIVERSITY</p><h1 style={{fontSize:28,margin:"8px 0"}}>Student Inquiry Form</h1><p style={{color:"#63766b",lineHeight:1.6}}>Welcome to CIU. Share your details and our admissions team will follow up with you.</p></header>
    {done?<div role="status" style={{padding:22,background:"#eff9f1",borderRadius:10,textAlign:"center"}}><h2>Thank you for visiting CIU!</h2><p>Your inquiry has been received. Our team will contact you using the details you provided.</p></div>:<form onSubmit={submit} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(230px,1fr))",gap:14}}>
      <label style={label}>Full name *<input required maxLength={150} value={form.name} onChange={e=>set("name",e.target.value)} style={field}/></label>
      <label style={label}>Telephone number *<input required maxLength={50} value={form.phone} onChange={e=>set("phone",e.target.value)} style={field}/></label>
      <label style={label}>Email address<input type="email" maxLength={254} value={form.email} onChange={e=>set("email",e.target.value)} style={field}/></label>
      <label style={label}>Programme of interest<input maxLength={200} value={form.programme} onChange={e=>set("programme",e.target.value)} style={field}/></label>
      <label style={label}>Intake month<select required value={form.intake_month} onChange={e=>set("intake_month",e.target.value)} style={field}>{months.map(x=><option key={x.m} value={x.m}>{x.n}</option>)}</select></label>
      <label style={label}>Intake year<input required type="number" min={nextIntake.year} max="2040" value={form.intake_year} onChange={e=>set("intake_year",e.target.value)} style={field}/></label>
      <label style={{...label,gridColumn:"1 / -1"}}>What would you like to know? <textarea maxLength={2000} rows={4} value={form.notes} onChange={e=>set("notes",e.target.value)} style={field}/></label>
      <input aria-hidden="true" tabIndex={-1} autoComplete="off" value={form.website} onChange={e=>set("website",e.target.value)} style={{position:"absolute",left:"-10000px",width:1,height:1}}/>
      <label style={{display:"flex",alignItems:"flex-start",gap:9,fontWeight:400,fontSize:13,lineHeight:1.5,gridColumn:"1 / -1"}}><input type="checkbox" required checked={form.consent} onChange={e=>set("consent",e.target.checked)}/>I agree that CIU may use these details to respond to my inquiry and contact me about admissions.</label>
      {error&&<p role="alert" style={{color:"#a32626",gridColumn:"1 / -1"}}>{error}</p>}
      <button disabled={saving} style={{gridColumn:"1 / -1",padding:14,border:0,borderRadius:8,background:"#00695c",color:"white",fontWeight:800}}>{saving?"Submitting…":"Submit inquiry"}</button>
    </form>}
  </section></main>;
}