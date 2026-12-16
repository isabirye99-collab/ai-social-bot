import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"content-type, apikey, authorization","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:Record<string,unknown>,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return json({error:"Method not allowed."},405);
 try {
  const b=await req.json(); if(typeof b.website==="string"&&b.website.trim()) return json({success:true});
  const val=(k:string,n=300)=>typeof b[k]==="string"?b[k].trim().slice(0,n):"";
  const name=val("name",150),phone=val("phone",50),email=val("email",254),programme=val("programme",200),notes=val("notes",2000);
  const month=Number(b.intake_month)||null,year=Number(b.intake_year)||null;
  if(!name||!phone||b.consent!==true) return json({error:"Please provide your name, telephone number and consent."},400);
  if(email&&!/^\S+@\S+\.\S+$/.test(email)) return json({error:"Please enter a valid email address."},400);
  if(!month||!year) return json({error:"Please select your intended intake month and year."},400);
  if(![2,4,8,11].includes(month)) return json({error:"Please select a valid intake month."},400);
  if(year<2026||year>2040) return json({error:"Please enter a valid intake year."},400);
  const nowParts=new Intl.DateTimeFormat("en-US",{timeZone:"Africa/Kampala",year:"numeric",month:"numeric"}).formatToParts(new Date());
  const currentYear=Number(nowParts.find(p=>p.type==="year")?.value),currentMonth=Number(nowParts.find(p=>p.type==="month")?.value);
  if(year*12+month < currentYear*12+currentMonth) return json({error:"That intake has already passed. Please choose the current or next available intake."},400);
  const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"); if(!url||!key)return json({error:"Inquiry service is not configured."},500);
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  let lead:any=null;
  const {data:byPhone,error:phoneError}=await db.from("leads").select("id,name,phone,email,product_service,intake_year,intake_month").eq("phone",phone).limit(1);
  if(phoneError){console.error(phoneError);return json({error:"Could not check existing records. Please try again later."},500);}
  lead=byPhone?.[0]||null;
  if(!lead&&email){const {data:byEmail,error:emailError}=await db.from("leads").select("id,name,phone,email,product_service,intake_year,intake_month").ilike("email",email).limit(1);if(emailError){console.error(emailError);return json({error:"Could not check existing records. Please try again later."},500);}lead=byEmail?.[0]||null;}
  const existingLead=!!lead;
  if(!lead) {
   const {data:created,error:leadError}=await db.from("leads").insert({name,phone,email:email||null,product_service:programme||null,intake_year:year,intake_month:month,original_intake_year:year,original_intake_month:month,status:"new",follow_up_status:"Pending",next_follow_up_at:null,assigned_to:null}).select("id,name,intake_year,intake_month").single();
   if(leadError||!created){console.error(leadError);return json({error:"Could not save your inquiry. Please contact CIU reception."},500);} lead=created;
  }
  const {data:visit,error:visitError}=await db.from("walk_in_visits").insert({lead_id:lead.id,visitor_name:name,phone,email:email||null,programme:programme||null,intake_year:year,intake_month:month,inquiry_notes:notes||null,entry_method:"qr_code"}).select("id").single();
  if(visitError||!visit){console.error(visitError);return json({error:"Your inquiry could not be recorded. Please contact CIU reception."},500);}
  const {data:people}=await db.from("profiles").select("id").eq("role","salesperson").eq("is_active",true).limit(50);
  const assignee=people?.[0]?.id||null;
  const {data:task,error:taskError}=await db.from("tasks").insert({title:"Follow up with walk-in: "+name,description:"QR-code walk-in inquiry. "+(notes||"Please contact the student and record the outcome."),task_type:"call",lead_id:lead.id,assigned_to:assignee,due_at:new Date(Date.now()+2*86400000).toISOString(),status:"pending",priority:"high",intake_year:year,intake_month:month}).select("id").maybeSingle();
  if(taskError) console.error("Walk-in follow-up task creation failed",taskError);
  if(task?.id) await db.from("walk_in_visits").update({follow_up_task_id:task.id}).eq("id",visit.id);
  return json({success:true,task_created:!taskError,existing_lead:existingLead});
 } catch(e){console.error(e);return json({error:"Invalid request. Please try again."},400);}
});