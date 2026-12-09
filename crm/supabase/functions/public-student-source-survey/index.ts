import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const referrerTypes = new Set(["Alumni","Individuals","Other referral partners","Staff","Current students","Education agents","Schools or organisations"]);
const sources = new Set(["Friend or family","CIU alumnus/alumna","Current student","Staff member","School or education agent","Social media","CIU website or online search","Radio or television","Education fair or school visit","Employer or colleague","Other"]);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const body = await req.json();
    if (typeof body.website === "string" && body.website.trim()) return json({ success: true });
    const str = (key: string, max = 300) => typeof body[key] === "string" ? body[key].trim().slice(0, max) : "";
    const ciu_number = str("ciu_number",60), student_name = str("student_name",150), student_phone = str("student_phone",50), student_email = str("student_email",254);
    const programme = str("programme",200), first_source = str("first_source",120), influential_factor = str("influential_factor",120), referrer_category = str("referrer_category",80), referrer_name = str("referrer_name",150), referrer_contact = str("referrer_contact",254), other_source = str("other_source",300);
    const intake_year = Number(body.intake_year) || null, intake_month = Number(body.intake_month) || null;
    if (!ciu_number || !student_name || !student_phone || !first_source || body.privacy_consent !== true) return json({ error: "Student number, full name, telephone, source and consent are required." }, 400);
    if (!sources.has(first_source)) return json({ error: "Please select a valid source." }, 400);
    if (referrer_category && !referrerTypes.has(referrer_category)) return json({ error: "Please select a valid referrer category." }, 400);
    if (student_email && !/^\S+@\S+\.\S+$/.test(student_email)) return json({ error: "Please enter a valid email address." }, 400);
    if (intake_month && ![2,4,8,11].includes(intake_month)) return json({ error: "Please select a valid intake month." }, 400);
    if (intake_year && (intake_year < 2020 || intake_year > 2040)) return json({ error: "Please enter a valid intake year." }, 400);
    if ((referrer_category || referrer_name || referrer_contact) && (!referrer_category || !referrer_name)) return json({ error: "Please provide the referrer's category and full name." }, 400);
    const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return json({ error: "Survey service is not configured." }, 500);
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    // Match on CIU number and an additional contact field to reduce accidental linking.
    const { data: admission, error: matchError } = await db.from("admissions").select("id,ciu_number,telephone,email,program,intake_year,intake_month").ilike("ciu_number", ciu_number).maybeSingle();
    if (matchError) { console.error("Admission match failed", matchError); return json({ error: "We could not verify the student record right now. Please try again later." }, 500); }
    const phoneNorm = (v: string | null) => (v || "").replace(/\D/g,"").slice(-9);
    const emailNorm = (v: string | null) => (v || "").trim().toLowerCase();
    const contactMatches = !!admission && ((phoneNorm(admission.telephone) && phoneNorm(admission.telephone) === phoneNorm(student_phone)) || (student_email && emailNorm(admission.email) === emailNorm(student_email)));
    const matched = !!admission && contactMatches;
    const { data: response, error: insertError } = await db.from("student_source_responses").insert({
      admission_id: matched ? admission.id : null, ciu_number, student_name, student_phone, student_email: student_email || null,
      programme: programme || (matched ? admission.program : null), intake_year: intake_year || (matched ? admission.intake_year : null), intake_month: intake_month || (matched ? admission.intake_month : null),
      first_source, influential_factor: influential_factor || null, referrer_category: referrer_category || null, referrer_name: referrer_name || null,
      referrer_contact: referrer_contact || null, other_source: other_source || null, privacy_consent: true,
      match_status: matched ? "matched" : "review_required", verification_status: "pending"
    }).select("id").single();
    if (insertError || !response) { console.error("Source survey insert failed", insertError); return json({ error: "Unable to save your response. Please try again." }, 500); }
    // Referral commission rows are created only for named referral claims and start unapproved.
    if (referrer_category && referrer_name) {
      const { error: commissionError } = await db.from("referral_commissions").insert({
        source_response_id: response.id, admission_id: matched ? admission.id : null, referrer_category, referrer_name,
        referrer_contact: referrer_contact || null, programme: programme || (matched ? admission.program : null),
        intake_year: intake_year || (matched ? admission.intake_year : null), intake_month: intake_month || (matched ? admission.intake_month : null),
        status: "pending_verification", first_semester_tuition_fee: 0, commission_rate: 5, commission_amount: 0
      });
      if (commissionError) console.error("Commission review row creation failed", commissionError);
    }
    return json({ success: true, matched, message: "Response received." });
  } catch (error) { console.error("Public source survey error", error); return json({ error: "Invalid request." }, 400); }
});
