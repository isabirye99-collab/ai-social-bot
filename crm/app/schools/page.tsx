"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type School = {
  id: string;
  school_name: string;
  school_type: string;
  district: string | null;
  region: string | null;
  address: string | null;
  contact_person: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  estimated_s6_students: number;
  status: string;
  last_visit_date: string | null;
  next_visit_date: string | null;
  notes: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
};

type SchoolForm = {
  school_name: string;
  school_type: string;
  district: string;
  region: string;
  address: string;
  contact_person: string;
  contact_phone: string;
  contact_email: string;
  estimated_s6_students: string;
  status: string;
  last_visit_date: string;
  next_visit_date: string;
  notes: string;
  assigned_to: string;
};

type Staff = { id: string; full_name: string | null; role: string | null };
type IntakeOption = { value: string; year: number; month: number; label: string };
const FALLBACK_INTAKES: IntakeOption[] = [
  { value: "2027-2", year: 2027, month: 2, label: "February 2027" },
  { value: "2027-4", year: 2027, month: 4, label: "April 2027" },
  { value: "2027-8", year: 2027, month: 8, label: "August 2027" },
  { value: "2027-11", year: 2027, month: 11, label: "November 2027" },
  { value: "2028-2", year: 2028, month: 2, label: "February 2028" },
  { value: "2028-8", year: 2028, month: 8, label: "August 2028" },
];
type StudentContact = { id: string; school_id: string; student_name: string; contact: string; email: string | null; program: string; created_at: string; school?: { school_name: string } | null };
type LeadIntakeMatch = { phone: string | null; email: string | null; intake_year: number | null; intake_month: number | null };
type StudentContactForm = { school_id: string; student_name: string; contact: string; email: string; program: string };
const EMPTY_STUDENT_FORM: StudentContactForm = { school_id: "", student_name: "", contact: "", email: "", program: "" };

const EMPTY_FORM: SchoolForm = {
  school_name: "", school_type: "Secondary", district: "", region: "",
  address: "", contact_person: "", contact_phone: "", contact_email: "",
  estimated_s6_students: "0", status: "Prospect", last_visit_date: "",
  next_visit_date: "", notes: "", assigned_to: "",
};
const STATUSES = ["Prospect", "Contacted", "Visit Planned", "Visited", "Partner", "Inactive"];
const TYPES = ["Secondary", "Primary", "International", "Technical/Vocational", "Other"];
const supabase = createClient();

function fieldClass() {
  return "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";
}

function dateLabel(value: string | null) {
  if (!value) return "—";
  const date = new Date(value + (value.length === 10 ? "T00:00:00" : ""));
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export default function SchoolsPage() {
  const [schools, setSchools] = useState<School[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [studentContacts, setStudentContacts] = useState<StudentContact[]>([]);
  const [studentForm, setStudentForm] = useState<StudentContactForm>(EMPTY_STUDENT_FORM);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);
  const [publicFormSchoolId, setPublicFormSchoolId] = useState("");
  const [form, setForm] = useState<SchoolForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [activeView, setActiveView] = useState<"students" | "schools">("students");
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferTargets, setTransferTargets] = useState({ crm: true, leads: true, tasks: true });
  const [transferIntakeYear, setTransferIntakeYear] = useState("2027");
  const [transferIntakeMonth, setTransferIntakeMonth] = useState("8");
  const [transferTaskType, setTransferTaskType] = useState("call");
  const [transferAssignedTo, setTransferAssignedTo] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [toolbarIntake, setToolbarIntake] = useState("2027-8");
  const [intakeOptions, setIntakeOptions] = useState<IntakeOption[]>(FALLBACK_INTAKES);
  const [leadIntakeMatches, setLeadIntakeMatches] = useState<LeadIntakeMatch[]>([]);
  const [viewIntake, setViewIntake] = useState("All");
  const [changingIntake, setChangingIntake] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [{ data: schoolRows, error: schoolError }, { data: staffRows, error: staffError }, { data: contactRows, error: contactError }, { data: leadRows, error: leadError }] = await Promise.all([
        supabase.from("schools").select("*").order("updated_at", { ascending: false }),
        supabase.from("profiles").select("id,full_name,role").eq("is_active", true).order("full_name"),
        supabase.from("school_student_contacts").select("id,school_id,student_name,contact,email,program,created_at,school:schools(school_name)").order("created_at", { ascending: false }),
        supabase.from("leads").select("phone,email,intake_year,intake_month"),
      ]);
      if (schoolError) throw schoolError;
      if (staffError) throw staffError;
      setSchools((schoolRows || []) as School[]);
      setStaff((staffRows || []) as Staff[]);
      if (contactError) throw contactError;
      setStudentContacts((contactRows || []) as unknown as StudentContact[]);
      if (leadError) throw leadError;
      setLeadIntakeMatches((leadRows || []) as LeadIntakeMatch[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load the School Database.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const normalizeMatch = (value: string | null | undefined) => (value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const visibleIntakeContacts = useMemo(() => {
    if (viewIntake === "All") return studentContacts;
    const [year, month] = viewIntake.split("-").map(Number);
    const matchingLeads = leadIntakeMatches.filter(lead => Number(lead.intake_year) === year && Number(lead.intake_month) === month);
    const phones = new Set(matchingLeads.map(lead => normalizeMatch(lead.phone)).filter(Boolean));
    const emails = new Set(matchingLeads.map(lead => normalizeMatch(lead.email)).filter(Boolean));
    return studentContacts.filter(contact => (normalizeMatch(contact.contact) && phones.has(normalizeMatch(contact.contact))) || (normalizeMatch(contact.email) && emails.has(normalizeMatch(contact.email))));
  }, [studentContacts, leadIntakeMatches, viewIntake]);

  useEffect(() => {
    if (!transferAssignedTo && staff.some(person => person.role === "salesperson")) {
      setTransferAssignedTo(staff.find(person => person.role === "salesperson")!.id);
    }
  }, [staff, transferAssignedTo]);

  useEffect(() => {
    let mounted = true;
    async function loadDefaultIntake() {
      const { data, error: settingsError } = await supabase.from("crm_settings").select("preferences").eq("id", 1).maybeSingle();
      if (settingsError || !mounted) return;
      const preferences = data?.preferences as { schoolDatabaseDefaultIntake?: string; intakes?: IntakeOption[] } | null;
      const configured = Array.isArray(preferences?.intakes) ? preferences.intakes.filter((item) => item && typeof item.value === "string" && /^\d{4}-(?:[1-9]|1[0-2])$/.test(item.value) && Number.isInteger(Number(item.year)) && Number.isInteger(Number(item.month)) && Number(item.month) >= 1 && Number(item.month) <= 12 && typeof item.label === "string" && !!item.label.trim()) : [];
      const options = (configured.length ? configured : FALLBACK_INTAKES).slice().sort((a, b) => a.year - b.year || a.month - b.month);
      setIntakeOptions(options);
      const savedDefault = preferences?.schoolDatabaseDefaultIntake;
      const value = typeof savedDefault === "string" && options.some((item) => item.value === savedDefault) ? savedDefault : "2027-8";
      const [year, month] = value.split("-");
      setTransferIntakeYear(year);
      setTransferIntakeMonth(month);
      setToolbarIntake(value);
    }
    void loadDefaultIntake();
    return () => { mounted = false; };
  }, []);

  const visibleSchools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schools.filter((school) => {
      const matchesStatus = statusFilter === "All statuses" || school.status === statusFilter;
      const matchesSearch = !q || [
        school.school_name, school.district, school.region, school.contact_person,
        school.contact_phone, school.contact_email,
      ].some((value) => (value || "").toLowerCase().includes(q));
      return matchesStatus && matchesSearch;
    });
  }, [schools, search, statusFilter]);

  const stats = useMemo(() => ({
    total: schools.length,
    prospects: schools.filter(s => s.status === "Prospect").length,
    visits: schools.filter(s => s.status === "Visit Planned").length,
    partners: schools.filter(s => s.status === "Partner").length,
    students: schools.reduce((sum, s) => sum + (Number(s.estimated_s6_students) || 0), 0),
  }), [schools]);

  function setValue<K extends keyof SchoolForm>(key: K, value: SchoolForm[K]) {
    setForm(current => ({ ...current, [key]: value }));
  }

  function startNew() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function startEdit(school: School) {
    setEditingId(school.id);
    setForm({
      school_name: school.school_name || "",
      school_type: school.school_type || "Secondary",
      district: school.district || "", region: school.region || "", address: school.address || "",
      contact_person: school.contact_person || "", contact_phone: school.contact_phone || "",
      contact_email: school.contact_email || "", estimated_s6_students: String(school.estimated_s6_students ?? 0),
      status: school.status || "Prospect", last_visit_date: school.last_visit_date || "",
      next_visit_date: school.next_visit_date || "", notes: school.notes || "",
      assigned_to: school.assigned_to || "",
    });
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  async function saveSchool(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(""); setSuccess("");
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Please sign in again before saving.");
      const payload = {
        school_name: form.school_name.trim(),
        school_type: form.school_type,
        district: form.district.trim() || null,
        region: form.region.trim() || null,
        address: form.address.trim() || null,
        contact_person: form.contact_person.trim() || null,
        contact_phone: form.contact_phone.trim() || null,
        contact_email: form.contact_email.trim() || null,
        estimated_s6_students: Math.max(0, Number.parseInt(form.estimated_s6_students || "0", 10) || 0),
        status: form.status,
        last_visit_date: form.last_visit_date || null,
        next_visit_date: form.next_visit_date || null,
        notes: form.notes.trim() || null,
        assigned_to: form.assigned_to || user.id,
        updated_at: new Date().toISOString(),
      };
      const result = editingId
        ? await supabase.from("schools").update(payload).eq("id", editingId)
        : await supabase.from("schools").insert({ ...payload, created_by: user.id });
      if (result.error) throw result.error;
      setSuccess(editingId ? "School record updated." : "School added to the database.");
      setShowForm(false); setEditingId(null); setForm(EMPTY_FORM);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save the school record.");
    } finally {
      setSaving(false);
    }
  }

  async function saveStudentContact(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setSuccess("");
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Please sign in again before saving.");
      const payload = { school_id: studentForm.school_id, student_name: studentForm.student_name.trim(), contact: studentForm.contact.trim(), email: studentForm.email.trim() || null, program: studentForm.program.trim(), updated_at: new Date().toISOString() };
      let savedStudentId = editingStudentId;
      if (editingStudentId) {
        const result = await supabase.from("school_student_contacts").update(payload).eq("id", editingStudentId);
        if (result.error) throw result.error;
      } else {
        const result = await supabase.from("school_student_contacts").insert({ ...payload, created_by: user.id }).select("id").single();
        if (result.error) throw result.error;
        savedStudentId = result.data.id;
      }

      let leadNotice = "";
      if (!editingStudentId && savedStudentId) {
        const phoneKey = (value: string | null | undefined) => (value || "").replace(/[^0-9+]/g, "");
        const normalizedPhone = phoneKey(payload.contact);
        const normalizedEmail = (payload.email || "").trim().toLowerCase();
        const { data: existingLeadRows, error: existingLeadError } = await supabase.from("leads").select("id,phone,email").limit(10000);
        if (existingLeadError) throw new Error("Student was saved, but automatic CRM lead creation failed while checking duplicates: " + existingLeadError.message);
        const duplicate = (existingLeadRows || []).some((lead: any) => phoneKey(lead.phone) === normalizedPhone || (normalizedEmail && (lead.email || "").trim().toLowerCase() === normalizedEmail));
        if (duplicate) {
          leadNotice = " An existing CRM lead matches this phone or email, so no duplicate lead was created.";
        } else {
          // Keep accountability with the staff member who entered this student.
          const assignedTo = user.id;
          const school = schools.find(item => item.id === payload.school_id);
          const { error: leadInsertError } = await supabase.from("leads").insert({
            name: payload.student_name, phone: payload.contact, email: payload.email,
            product_service: payload.program, school_id: payload.school_id,
            status: "new", score: 0, follow_up_status: "Pending", amount_paid: 0,
            assigned_to: assignedTo, intake_year: Number(transferIntakeYear || "2027"),
            intake_month: Number(transferIntakeMonth || "8"),
            notes: "Automatically created from School Database. School: " + (school?.school_name || "School Database") + ". Student contact ID: " + savedStudentId,
          });
          if (leadInsertError) throw new Error("Student was saved, but automatic CRM lead creation failed: " + leadInsertError.message);
          const assignedName = staff.find(person => person.id === assignedTo)?.full_name || (assignedTo === user.id ? "your account" : "assigned salesperson");
          leadNotice = " CRM lead created for " + (assignedName || "assigned salesperson") + " under " + new Date(Number(transferIntakeYear || "2027"), Number(transferIntakeMonth || "8") - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) + ".";
        }
      }
      setSuccess((editingStudentId ? "Student contact updated." : "Student contact added.") + leadNotice);
      setShowStudentForm(false); setEditingStudentId(null); setStudentForm(EMPTY_STUDENT_FORM); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save student contact."); }
    finally { setSaving(false); }
  }
  function editStudentContact(contact: StudentContact) {
    setEditingStudentId(contact.id); setStudentForm({ school_id: contact.school_id, student_name: contact.student_name, contact: contact.contact, email: contact.email || "", program: contact.program }); setShowStudentForm(true); setError(""); setSuccess("");
  }
  function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [], cell = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = !quoted;
      else if (ch === "," && !quoted) { row.push(cell.trim()); cell = ""; }
      else if ((ch === "\n" || ch === "\r") && !quoted) {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell.trim()); cell = "";
        if (row.some(value => value.length)) rows.push(row);
        row = [];
      } else cell += ch;
    }
    row.push(cell.trim());
    if (row.some(value => value.length)) rows.push(row);
    return rows;
  }

  async function importStudentCsv(file?: File) {
    if (!file) return;
    setImportingCsv(true); setError(""); setSuccess("");
    try {
      const parsed = parseCsv(await file.text());
      if (parsed.length < 2) throw new Error("The CSV is empty or has no student rows.");
      const headers = parsed[0].map(value => value.toLowerCase().replace(/[ _-]+/g, ""));
      const findColumn = (...names: string[]) => headers.findIndex(h => names.includes(h));
      const schoolCol = findColumn("school", "schoolname");
      const nameCol = findColumn("studentname", "name", "fullname");
      const contactCol = findColumn("contact", "phone", "telephone", "phonenumber");
      const emailCol = findColumn("email", "emailaddress");
      const programCol = findColumn("program", "programme", "course");
      if ([schoolCol, nameCol, contactCol, programCol].some(i => i < 0)) {
        throw new Error("CSV headers must include School name, Student name, Contact and Program. Email is optional.");
      }
      const schoolLookup = new Map(schools.map(s => [s.school_name.trim().toLowerCase(), s]));
      const rows = parsed.slice(1);
      const payload = rows.map((row, index) => {
        const school = schoolLookup.get((row[schoolCol] || "").trim().toLowerCase());
        const student_name = (row[nameCol] || "").trim();
        const contact = (row[contactCol] || "").trim();
        const program = (row[programCol] || "").trim();
        if (!school || !student_name || !contact || !program) {
          throw new Error("CSV row " + (index + 2) + " has a missing required value or a school name that does not match the School Database.");
        }
        return { school_id: school.id, student_name, contact, email: emailCol >= 0 ? ((row[emailCol] || "").trim() || null) : null, program };
      });
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Please sign in again before importing.");
      for (let i = 0; i < payload.length; i += 100) {
        const { error: insertError } = await supabase.from("school_student_contacts").insert(payload.slice(i, i + 100).map(row => ({ ...row, created_by: user.id })));
        if (insertError) throw insertError;
      }

      // CSV imports should follow the same CRM lead path as manually entered contacts.
      const existingLeadRows: any[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error: leadsError } = await supabase.from("leads").select("id,phone,email").range(offset, offset + 999);
        if (leadsError) throw new Error("Student contacts were imported, but the CRM lead duplicate check failed: " + leadsError.message);
        const batch = data || [];
        existingLeadRows.push(...batch);
        if (batch.length < 1000) break;
      }
      const phoneKey = (value: string | null | undefined) => (value || "").replace(/[^0-9+]/g, "");
      let leadsCreated = 0, leadsSkipped = 0;
      for (const row of payload) {
        const normalizedPhone = phoneKey(row.contact);
        const normalizedEmail = (row.email || "").trim().toLowerCase();
        const duplicate = existingLeadRows.some((lead: any) =>
          phoneKey(lead.phone) === normalizedPhone ||
          (!!normalizedEmail && (lead.email || "").trim().toLowerCase() === normalizedEmail)
        );
        if (duplicate) { leadsSkipped++; continue; }
        const { error: leadInsertError } = await supabase.from("leads").insert({
          name: row.student_name, phone: row.contact, email: row.email,
          product_service: row.program, school_id: row.school_id,
          status: "new", score: 0, follow_up_status: "Pending", amount_paid: 0,
          assigned_to: user.id, intake_year: Number(transferIntakeYear || "2027"),
          intake_month: Number(transferIntakeMonth || "8"),
          notes: "Imported from School Database CSV. School: " + (schools.find(school => school.id === row.school_id)?.school_name || "School Database") + ". Assigned to the importing staff member.",
        });
        if (leadInsertError) throw new Error("Student contacts were imported, but CRM lead creation failed: " + leadInsertError.message);
        existingLeadRows.push({ phone: row.contact, email: row.email });
        leadsCreated++;
      }
      setSuccess("Imported " + payload.length + " student contacts; created " + leadsCreated + " CRM leads assigned to you under " + new Date(Number(transferIntakeYear || "2027"), Number(transferIntakeMonth || "8") - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) + "." + (leadsSkipped ? " " + leadsSkipped + " existing lead matches were not duplicated." : ""));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to import the CSV.");
    } finally {
      setImportingCsv(false);
    }
  }

  async function copyStudentFormLink() {
    if (!publicFormSchoolId) { setError("Select a secondary school first to create its student form link."); return; }
    const school = schools.find(s => s.id === publicFormSchoolId);
    if (!school) return;
    const url = window.location.origin + "/school-student-registration?school_id=" + encodeURIComponent(school.id) + "&school_name=" + encodeURIComponent(school.school_name);
    try {
      await navigator.clipboard.writeText(url);
      setSuccess("Phone registration link copied for " + school.school_name + ". You can share it by WhatsApp or display it as a QR code.");
    } catch {
      setSuccess("Student form link: " + url);
    }
  }


  function downloadStudentContactsCsv() {
    const q = studentSearch.trim().toLowerCase();
    const rows = visibleIntakeContacts.filter(s => [s.student_name,s.contact,s.email,s.program,s.school?.school_name].some(v => (v || "").toLowerCase().includes(q)));
    const escape = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
    const csv = [["School name","Student name","Contact","Email","Program","Date added"], ...rows.map(s => [s.school?.school_name || schools.find(x => x.id === s.school_id)?.school_name || "",s.student_name,s.contact,s.email || "",s.program,dateLabel(s.created_at)])].map(row => row.map(escape).join(",")).join("\r\n");
    const blob = new Blob(["\ufeff",csv], {type:"text/csv;charset=utf-8;"});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "ciu-student-contacts.csv"; anchor.click();
    URL.revokeObjectURL(url);
  }

  async function changeSelectedIntake() {
    const selected = studentContacts.filter(contact => selectedStudentIds.includes(contact.id));
    if (!selected.length) { setError("Select at least one student contact first."); return; }
    const parts = toolbarIntake.split("-").map(Number);
    const year = parts[0], month = parts[1];
    if (!year || month < 1 || month > 12) { setError("Choose a valid intake."); return; }
    setChangingIntake(true); setError(""); setSuccess("");
    try {
      const normalizePhone = (value: string | null | undefined) => (value || "").replace(/[^0-9]/g, "");
      const {data: leadRows, error: leadReadError} = await supabase.from("leads").select("id,phone").limit(10000);
      if (leadReadError) throw leadReadError;
      const matching = (leadRows || []).filter((lead: {id:string;phone:string|null}) => selected.some(contact => normalizePhone(contact.contact) && normalizePhone(contact.contact) === normalizePhone(lead.phone)));
      if (!matching.length) throw new Error("No existing CRM leads matched the selected student contacts by phone number. No intake was changed.");
      let updatedTasks = 0;
      for (const lead of matching) {
        const {error: updateLeadError} = await supabase.from("leads").update({intake_year:year,intake_month:month}).eq("id",lead.id);
        if (updateLeadError) throw updateLeadError;
        const {data: taskRows,error:taskReadError} = await supabase.from("tasks").select("id").eq("lead_id",lead.id);
        if (taskReadError) throw taskReadError;
        const taskIds = (taskRows || []).map((task:{id:string})=>task.id);
        if (taskIds.length) {
          const {error:taskUpdateError} = await supabase.from("tasks").update({intake_year:year,intake_month:month}).in("id",taskIds);
          if (taskUpdateError) throw taskUpdateError;
          updatedTasks += taskIds.length;
        }
      }
      setSuccess("Intake changed for " + matching.length + " CRM lead(s) and " + updatedTasks + " linked task(s). Student contact records were preserved.");
      setSelectedStudentIds([]);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to change intake for the selected contacts.");
    } finally {
      setChangingIntake(false);
    }
  }

  function toggleStudentSelection(id: string) {
    setSelectedStudentIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  }

  async function transferSelectedStudents() {
    const selected = studentContacts.filter(contact => selectedStudentIds.includes(contact.id));
    if (!selected.length) { setError("Select at least one student contact first."); return; }
    if (!transferTargets.crm && !transferTargets.leads && !transferTargets.tasks) { setError("Choose at least one destination."); return; }
    setTransferring(true); setError(""); setSuccess("");
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Please sign in again before transferring contacts.");
      const schoolName = (contact: StudentContact) => contact.school?.school_name || schools.find(s => s.id === contact.school_id)?.school_name || "School Database";
      const phoneKey = (value: string | null | undefined) => (value || "").replace(/[^0-9+]/g, "");
      let crmCreated = 0, leadsCreated = 0, tasksCreated = 0, skipped = 0;
      const loadAll = async (table: "contacts" | "leads") => {
        const rows: any[] = [];
        for (let offset = 0; ; offset += 1000) {
          const result = table === "contacts"
            ? await supabase.from("contacts").select("id,phone,email").range(offset, offset + 999)
            : await supabase.from("leads").select("id,phone,email").range(offset, offset + 999);
          if (result.error) throw result.error;
          const batch = result.data || [];
          rows.push(...batch);
          if (batch.length < 1000) break;
        }
        return rows;
      };
      const existingContacts: any[] = (transferTargets.crm || transferTargets.tasks) ? await loadAll("contacts") : [];
      const existingLeads: any[] = transferTargets.leads ? await loadAll("leads") : [];
      for (const student of selected) {
        const phone = student.contact.trim();
        const email = (student.email || "").trim().toLowerCase();
        let contactId = existingContacts.find((item: any) => phoneKey(item.phone) === phoneKey(phone) || (email && (item.email || "").toLowerCase() === email))?.id as string | undefined;
        if ((transferTargets.crm || transferTargets.tasks) && !contactId) {
          const nameParts = student.student_name.trim().split(/\s+/);
          const { data: createdContact, error: createContactError } = await supabase.from("contacts").insert({
            first_name: nameParts[0] || student.student_name,
            last_name: nameParts.slice(1).join(" ") || null,
            phone, email: email || null,
            source: "School Database — " + schoolName(student),
            notes: "Programme interest: " + student.program + ". Originating student contact ID: " + student.id,
            assigned_to: transferAssignedTo || user.id,
          }).select("id").single();
          if (createContactError) throw createContactError;
          contactId = createdContact.id; existingContacts.push({ id: contactId, phone, email }); crmCreated++;
        } else if (contactId && transferTargets.crm) skipped++;

        let leadId: string | null = null;
        if (transferTargets.leads) {
          const duplicate = existingLeads.some((lead: any) => phoneKey(lead.phone) === phoneKey(phone) || (email && (lead.email || "").toLowerCase() === email));
          if (duplicate) { skipped++; }
          else {
            const { data: createdLead, error: createLeadError } = await supabase.from("leads").insert({
              name: student.student_name, phone, email: email || null, product_service: student.program,
              school_id: student.school_id, contact_id: contactId || null, status: "new", score: 0,
              follow_up_status: "Pending", amount_paid: 0, assigned_to: transferAssignedTo || user.id,
              intake_year: Number(transferIntakeYear), intake_month: Number(transferIntakeMonth),
              notes: "Transferred from School Database (" + schoolName(student) + "). Student contact ID: " + student.id,
            }).select("id").single();
            if (createLeadError) throw createLeadError;
            leadId = createdLead.id; existingLeads.push({ id: leadId, phone, email }); leadsCreated++;
          }
        }
        if (transferTargets.tasks) {
          const due = new Date(); due.setDate(due.getDate() + 7);
          const { error: taskError } = await supabase.from("tasks").insert({
            title: (transferTaskType === "call" ? "Call " : transferTaskType === "whatsapp" ? "WhatsApp " : transferTaskType === "email" ? "Email " : transferTaskType === "meeting" ? "Meet " : "Follow up with ") + student.student_name,
            description: "School outreach follow-up. School: " + schoolName(student) + ". Programme interest: " + student.program + ". Phone: " + phone + (email ? ". Email: " + email : ""),
            task_type: transferTaskType, lead_id: leadId, contact_id: contactId || null,
            assigned_to: transferAssignedTo || user.id, due_at: due.toISOString(), status: "pending",
            priority: "medium", created_by: user.id, intake_year: Number(transferIntakeYear), intake_month: Number(transferIntakeMonth),
          });
          if (taskError) throw taskError;
          tasksCreated++;
        }
      }
      setSuccess("Transfer complete — " + crmCreated + " CRM contacts created, " + leadsCreated + " leads created, " + tasksCreated + " follow-up tasks created." + (skipped ? " " + skipped + " existing contact/lead matches were kept to avoid duplicates." : ""));
      setSelectedStudentIds([]); setShowTransfer(false); await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to transfer selected contacts. Check CRM permissions and try again.");
    } finally { setTransferring(false); }
  }

  async function deleteStudentContact(contact: StudentContact) {
    if (!window.confirm("Delete student contact for " + contact.student_name + "?")) return;
    const { error: deleteError } = await supabase.from("school_student_contacts").delete().eq("id", contact.id);
    if (deleteError) { setError(deleteError.message); return; } setSuccess("Student contact deleted."); await load();
  }

  async function deleteSchool(school: School) {
    if (!window.confirm("Delete the record for " + school.school_name + "? This cannot be undone.")) return;
    setError(""); setSuccess("");
    const { error: deleteError } = await supabase.from("schools").delete().eq("id", school.id);
    if (deleteError) { setError(deleteError.message); return; }
    setSuccess("School record deleted.");
    await load();
  }

  return (
    <main className="space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Recruitment & Outreach</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">School Database</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">Maintain school contacts, plan outreach visits and estimate potential student recruitment.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setActiveView("students")} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${activeView === "students" ? "border-emerald-800 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-600"}`}>Student list ({studentContacts.length})</button>
          <button onClick={() => { setActiveView("schools"); setShowForm(false); }} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${activeView === "schools" ? "border-emerald-800 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-600"}`}>View schools ({schools.length})</button>
          <button onClick={() => { setActiveView("schools"); startNew(); }} className="inline-flex items-center justify-center rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-900">+ Add school</button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {success && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</div>}

      {activeView === "schools" && <>
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        {[
          { label: "Schools", value: stats.total },
          { label: "Prospects", value: stats.prospects },
          { label: "Visits planned", value: stats.visits },
          { label: "Partners", value: stats.partners },
          { label: "Estimated S6 students", value: stats.students.toLocaleString("en-UG") },
        ].map(item => <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">{item.label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{item.value}</p>
        </div>)}
      </section>

      </>}

      {activeView === "schools" && showForm && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div><h2 className="text-lg font-bold text-slate-900">{editingId ? "Edit school" : "Add a school"}</h2><p className="mt-1 text-sm text-slate-500">Record the school and its outreach contact details.</p></div>
          <button type="button" onClick={() => setShowForm(false)} className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-100">Cancel</button>
        </div>
        <form onSubmit={saveSchool} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <label className="space-y-1.5 text-sm font-medium text-slate-700">School name *<input required maxLength={180} className={fieldClass()} value={form.school_name} onChange={e => setValue("school_name", e.target.value)} /></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">School type<select className={fieldClass()} value={form.school_type} onChange={e => setValue("school_type", e.target.value)}>{TYPES.map(v => <option key={v}>{v}</option>)}</select></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">Outreach status<select className={fieldClass()} value={form.status} onChange={e => setValue("status", e.target.value)}>{STATUSES.map(v => <option key={v}>{v}</option>)}</select></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">District<input className={fieldClass()} value={form.district} onChange={e => setValue("district", e.target.value)} /></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">Region<input className={fieldClass()} value={form.region} onChange={e => setValue("region", e.target.value)} /></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">Estimated S6 students<input type="number" min="0" step="1" className={fieldClass()} value={form.estimated_s6_students} onChange={e => setValue("estimated_s6_students", e.target.value)} /></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">Contact person<input className={fieldClass()} value={form.contact_person} onChange={e => setValue("contact_person", e.target.value)} /></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">Contact phone<input type="tel" className={fieldClass()} value={form.contact_phone} onChange={e => setValue("contact_phone", e.target.value)} /></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">Contact email<input type="email" className={fieldClass()} value={form.contact_email} onChange={e => setValue("contact_email", e.target.value)} /></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">Last visit<input type="date" className={fieldClass()} value={form.last_visit_date} onChange={e => setValue("last_visit_date", e.target.value)} /></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">Next visit<input type="date" min={form.last_visit_date || undefined} className={fieldClass()} value={form.next_visit_date} onChange={e => setValue("next_visit_date", e.target.value)} /></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700">Assigned staff<select className={fieldClass()} value={form.assigned_to} onChange={e => setValue("assigned_to", e.target.value)}><option value="">Assign to me</option>{staff.map(person => <option key={person.id} value={person.id}>{person.full_name || "Unnamed staff"}{person.role ? " · " + person.role.replaceAll("_", " ") : ""}</option>)}</select></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700 sm:col-span-2 xl:col-span-3">Address<textarea rows={2} className={fieldClass()} value={form.address} onChange={e => setValue("address", e.target.value)} /></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700 sm:col-span-2 xl:col-span-3">Notes<textarea rows={3} className={fieldClass()} value={form.notes} onChange={e => setValue("notes", e.target.value)} /></label>
          </div>
          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4"><button type="button" onClick={() => setShowForm(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600">Cancel</button><button disabled={saving} className="rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : editingId ? "Save changes" : "Save school"}</button></div>
        </form>
      </section>}

      {activeView === "students" && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-4">
          <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
            <input aria-label="Search student contacts" placeholder="Search student, school, contact, program…" className={fieldClass() + " min-w-0 flex-1 xl:min-w-48"} value={studentSearch} onChange={e => setStudentSearch(e.target.value)} />
            <select aria-label="Filter student contacts by existing lead intake" className={fieldClass() + " min-w-0 xl:max-w-48"} value={viewIntake} onChange={e => { setViewIntake(e.target.value); setSelectedStudentIds([]); }}><option value="All">All contacts</option>{intakeOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
            <label className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-xl border border-emerald-200 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">{importingCsv ? "Uploading CSV…" : "Upload CSV"}<input type="file" accept=".csv,text/csv" className="sr-only" disabled={importingCsv} onChange={e => { void importStudentCsv(e.target.files?.[0]); e.currentTarget.value = ""; }} /></label>
            <button type="button" onClick={downloadStudentContactsCsv} className="shrink-0 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Download CSV</button>
            <button type="button" onClick={() => { setEditingStudentId(null); setStudentForm(EMPTY_STUDENT_FORM); setShowStudentForm(v => !v); }} className="shrink-0 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white">+ Add contact</button>
            <select aria-label="Intake for selected contacts" title="Choose the intake to assign to selected contacts" className={fieldClass() + " min-w-0 xl:max-w-48"} value={toolbarIntake} onChange={e => { setToolbarIntake(e.target.value); const parts=e.target.value.split("-"); setTransferIntakeYear(parts[0]); setTransferIntakeMonth(parts[1]); }}>{intakeOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
            <button type="button" disabled={!selectedStudentIds.length} onClick={() => { setShowTransfer(true); setError(""); }} className="shrink-0 rounded-xl border border-emerald-200 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50">Bulk update ({selectedStudentIds.length})</button>
            <button type="button" disabled={!selectedStudentIds.length || changingIntake} onClick={() => void changeSelectedIntake()} className="shrink-0 rounded-xl border border-emerald-200 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50">{changingIntake ? "Changing intake…" : "Change intake"}</button>
            <button type="button" disabled={!selectedStudentIds.length} onClick={() => setSelectedStudentIds([])} className="shrink-0 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 disabled:cursor-not-allowed disabled:opacity-50">Clear selection</button>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-500">{visibleIntakeContacts.length} contacts in selected view</p><p className="text-xs text-slate-500">Intake filter shows only contacts matched to CRM leads in that intake. Transfer intake is selected separately.</p></div>
        </div>
        {showStudentForm && <form onSubmit={saveStudentContact} className="grid grid-cols-1 gap-4 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1.5 text-sm font-medium text-slate-700">School name *<select required className={fieldClass()} value={studentForm.school_id} onChange={e => setStudentForm(v => ({...v, school_id:e.target.value}))}><option value="">Select secondary school</option>{schools.filter(s => s.school_type === "Secondary").map(s => <option key={s.id} value={s.id}>{s.school_name}</option>)}</select></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700">Student name *<input required className={fieldClass()} value={studentForm.student_name} onChange={e => setStudentForm(v => ({...v, student_name:e.target.value}))} /></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700">Contact / phone *<input required type="tel" className={fieldClass()} value={studentForm.contact} onChange={e => setStudentForm(v => ({...v, contact:e.target.value}))} /></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700">Email<input type="email" className={fieldClass()} value={studentForm.email} onChange={e => setStudentForm(v => ({...v, email:e.target.value}))} /></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700">Program *<input required placeholder="e.g. Bachelor of Nursing" className={fieldClass()} value={studentForm.program} onChange={e => setStudentForm(v => ({...v, program:e.target.value}))} /></label>
          <div className="flex items-end gap-2"><button disabled={saving} className="rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : editingStudentId ? "Save changes" : "Save student"}</button><button type="button" onClick={() => {setShowStudentForm(false); setEditingStudentId(null);}} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm">Cancel</button></div>
        </form>}
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-slate-500">{studentContacts.length} student contacts</p><input aria-label="Search student contacts" placeholder="Search student, school, contact, program…" className={fieldClass() + " sm:min-w-80"} value={studentSearch} onChange={e => setStudentSearch(e.target.value)} /></div>
        {(() => { const q = studentSearch.trim().toLowerCase(); const rows = studentContacts.filter(s => [s.student_name,s.contact,s.email,s.program,s.school?.school_name].some(v => (v || "").toLowerCase().includes(q))); return rows.length ? <div className="overflow-x-auto"><table className="min-w-[850px] w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3"><input type="checkbox" aria-label="Select all student contacts" checked={visibleIntakeContacts.filter(s => [s.student_name,s.contact,s.email,s.program,s.school?.school_name].some(v => (v || "").toLowerCase().includes(studentSearch.trim().toLowerCase()))).length > 0 && visibleIntakeContacts.filter(s => [s.student_name,s.contact,s.email,s.program,s.school?.school_name].some(v => (v || "").toLowerCase().includes(studentSearch.trim().toLowerCase()))).every(s => selectedStudentIds.includes(s.id))} onChange={e => { const visible = visibleIntakeContacts.filter(s => [s.student_name,s.contact,s.email,s.program,s.school?.school_name].some(v => (v || "").toLowerCase().includes(studentSearch.trim().toLowerCase()))); setSelectedStudentIds(current => e.target.checked ? Array.from(new Set([...current, ...visible.map(s => s.id)])) : current.filter(id => !visible.some(s => s.id === id))); }} /></th><th className="px-4 py-3">School name</th><th className="px-4 py-3">Student name</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Program</th><th className="px-4 py-3">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map(student => <tr key={student.id} className={selectedStudentIds.includes(student.id) ? "bg-amber-50 hover:bg-amber-50" : "hover:bg-slate-50/70"}><td className="px-4 py-3"><input type="checkbox" aria-label={"Select " + student.student_name} checked={selectedStudentIds.includes(student.id)} onChange={() => toggleStudentSelection(student.id)} /></td><td className="px-4 py-3 font-medium">{student.school?.school_name || schools.find(s => s.id === student.school_id)?.school_name || "—"}</td><td className="px-4 py-3">{student.student_name}</td><td className="px-4 py-3">{student.contact}</td><td className="px-4 py-3">{student.email || "—"}</td><td className="px-4 py-3">{student.program}</td><td className="px-4 py-3"><div className="flex gap-2"><button onClick={() => editStudentContact(student)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">Edit</button><button onClick={() => void deleteStudentContact(student)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-red-600">Delete</button></div></td></tr>)}</tbody></table></div> : <div className="p-8 text-center text-sm text-slate-500">No student contacts found. Add a contact to get started.</div>; })()}
      </section>}

      {activeView === "schools" && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/60 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div><h2 className="font-bold text-slate-900">Student registration link</h2><p className="mt-1 text-xs text-slate-500">Choose a secondary school and copy its student registration link.</p></div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select aria-label="Select secondary school" className={fieldClass() + " min-w-0 sm:min-w-56"} value={publicFormSchoolId} onChange={e => setPublicFormSchoolId(e.target.value)}><option value="">Select secondary school</option>{schools.filter(s => s.school_type.toLowerCase() === "secondary").map(s => <option key={s.id} value={s.id}>{s.school_name}</option>)}</select>
            <button type="button" onClick={() => void copyStudentFormLink()} className="shrink-0 rounded-xl border border-emerald-200 bg-white px-3 py-2.5 text-sm font-semibold text-emerald-800">Copy link</button>
          </div>
        </div>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div><h2 className="font-bold text-slate-900">Schools and outreach contacts</h2><p className="mt-1 text-xs text-slate-500">{visibleSchools.length} of {schools.length} records</p></div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input aria-label="Search schools" placeholder="Search school, district, contact…" className={fieldClass() + " sm:min-w-64"} value={search} onChange={e => setSearch(e.target.value)} />
            <select aria-label="Filter by outreach status" className={fieldClass() + " sm:min-w-40"} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option>All statuses</option>{STATUSES.map(v => <option key={v}>{v}</option>)}</select>
            <button onClick={() => void load()} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Refresh</button>
          </div>
        </div>
        {loading ? <div className="p-12 text-center text-sm text-slate-500">Loading school records…</div> : visibleSchools.length === 0 ? <div className="p-12 text-center"><p className="font-semibold text-slate-700">No schools found</p><p className="mt-1 text-sm text-slate-500">Add a school or change your search filters.</p></div> : <div className="overflow-x-auto">
          <table className="min-w-[950px] w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">School</th><th className="px-5 py-3 font-semibold">Location</th><th className="px-5 py-3 font-semibold">Contact</th><th className="px-5 py-3 font-semibold">S6 estimate</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-5 py-3 font-semibold">Next visit</th><th className="px-5 py-3 font-semibold">Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {visibleSchools.map(school => <tr key={school.id} className="hover:bg-slate-50/70">
                <td className="px-5 py-4"><p className="font-semibold text-slate-900">{school.school_name}</p><p className="mt-1 text-xs text-slate-500">{school.school_type}</p></td>
                <td className="px-5 py-4 text-slate-600">{[school.district, school.region].filter(Boolean).join(", ") || "—"}</td>
                <td className="px-5 py-4"><p className="font-medium text-slate-700">{school.contact_person || "No contact recorded"}</p><p className="mt-1 text-xs text-slate-500">{school.contact_phone || school.contact_email || "—"}</p></td>
                <td className="px-5 py-4 tabular-nums text-slate-700">{Number(school.estimated_s6_students || 0).toLocaleString("en-UG")}</td>
                <td className="px-5 py-4"><span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">{school.status}</span></td>
                <td className="px-5 py-4 text-slate-600">{dateLabel(school.next_visit_date)}</td>
                <td className="px-5 py-4"><div className="flex items-center gap-2"><button onClick={() => startEdit(school)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white">Edit</button><button onClick={() => void deleteSchool(school)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50">Delete</button></div></td>
              </tr>)}
            </tbody>
          </table>
        </div>}
      </section>}

      {showTransfer && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" role="dialog" aria-modal="true" aria-labelledby="transfer-title">
        <section className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
          <div className="flex items-start justify-between gap-3"><div><h2 id="transfer-title" className="text-lg font-bold text-slate-900">Highlight and transfer students</h2><p className="mt-1 text-sm text-slate-500">Transfer {selectedStudentIds.length} selected contact(s). Existing matches are retained to avoid duplicates.</p></div><button type="button" onClick={() => setShowTransfer(false)} className="rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-100">Close</button></div>
          <div className="mt-5 space-y-3"><p className="text-sm font-semibold text-slate-800">Send selected contacts to</p>
            {([{key:"crm",label:"General CRM contacts",desc:"Make the student available in the main contacts database."},{key:"leads",label:"Leads",desc:"Create a recruitment lead for programme follow-up."},{key:"tasks",label:"Tasks / follow-up",desc:"Create an assigned call, WhatsApp or email task."}] as const).map(target => <label key={target.key} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"><input type="checkbox" checked={transferTargets[target.key]} onChange={e => setTransferTargets(current => ({...current,[target.key]:e.target.checked}))} className="mt-1" /><span><span className="block text-sm font-semibold text-slate-800">{target.label}</span><span className="mt-0.5 block text-xs text-slate-500">{target.desc}</span></span></label>)}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700">Intake<select className={fieldClass()+" mt-1"} value={transferIntakeYear+"-"+transferIntakeMonth} onChange={e => {const [year,month]=e.target.value.split("-");setTransferIntakeYear(year);setTransferIntakeMonth(month);setToolbarIntake(e.target.value);}}>{intakeOptions.map(item => <option key={item.value} value={item.value}>{item.label}{item.value === "2027-8" ? " (default)" : ""}</option>)}</select></label>
              <label className="text-sm font-semibold text-slate-700">Assign follow-up to<select className={fieldClass()+" mt-1"} value={transferAssignedTo} onChange={e => setTransferAssignedTo(e.target.value)}>{staff.filter(person => person.role === "salesperson").map(person => <option key={person.id} value={person.id}>{person.full_name || "Unnamed salesperson"}</option>)}</select></label>
              {transferTargets.tasks && <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Follow-up method<select className={fieldClass()+" mt-1"} value={transferTaskType} onChange={e => setTransferTaskType(e.target.value)}><option value="call">Phone call</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="meeting">Meeting</option><option value="other">Other follow-up</option></select></label>}
            </div>
          </div>
          <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={() => setShowTransfer(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600">Cancel</button><button type="button" disabled={transferring || (!transferTargets.crm && !transferTargets.leads && !transferTargets.tasks)} onClick={() => void transferSelectedStudents()} className="rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{transferring ? "Transferring…" : "Confirm transfer"}</button></div>
        </section>
      </div>}
      </main>
  );
}
