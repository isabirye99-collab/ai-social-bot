"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { useIntakeSelection } from "@/lib/use-intake-selection";
import { isAdmissionStage, isEnrolledStage } from "@/lib/student-enrolment-status";

type Lead = {
  id: string;
  ciu_number: string | null;
  name: string | null;
  phone: string | null;
  email: string | null;
  product_service: string | null;
  status: string | null;
  follow_up_status: string | null;
  feedback: string | null;
  next_follow_up_at: string | null;
  assigned_to: string | null;
  intake_year: number | null;
  intake_month: number | null;
  created_at: string;
};
type Staff = { id: string; full_name: string | null; role: string | null; is_active: boolean | null };
type Task = { id: string; title: string; description: string | null; lead_id: string | null; assigned_to: string | null; due_at: string | null; status: string; priority: string | null; created_at: string; completed_at: string | null };
type Interaction = { id: string; lead_id: string | null; outcome: string | null; contacted_at: string | null; assigned_to: string | null };
type Admission = { id: string; lead_id: string | null; stage: string | null; intake_year: number | null; intake_month: number | null };
type IntakeHistory = { id: string; lead_id: string; previous_intake_year: number | null; previous_intake_month: number | null; new_intake_year: number | null; new_intake_month: number | null; changed_at: string };
type ContactDraft = { name: string; phone: string; email: string; ciu_number: string; product_service: string; status: string; intake_year: string; intake_month: string };
type ImportDuplicate = { name: string; phone: string; matchedName: string; matchedPhone: string; reason: string; matchedLeadId: string | null };

const supabase = createClient();
const norm = (v: string | null | undefined) => (v || "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
const isRegistered = (lead: Lead) => isEnrolledStage(lead.status) || isEnrolledStage(lead.follow_up_status);
const isAdmittedStatus = (value: string | null | undefined) => isAdmissionStage(value);
const dateLabel = (value: string | null | undefined) => value ? new Date(value).toLocaleDateString("en-UG", { day: "2-digit", month: "short", year: "numeric" }) : "Not scheduled";
const intakeKey = (lead: Lead) => lead.intake_month && lead.intake_year ? `${lead.intake_year}-${lead.intake_month}` : "unassigned";
const intakeLabel = (lead: Lead) => lead.intake_month && lead.intake_year ? `${new Date(lead.intake_year, lead.intake_month - 1, 1).toLocaleString("en", { month: "short" })} ${lead.intake_year}` : "Intake not set";
const activeTask = (task: Task) => !["completed", "cancelled"].includes(norm(task.status));
const csvCell = (value: unknown) => { const text = String(value ?? ""); return /[",\r\n]/.test(text) ? "\"" + text.replace(/\"/g, "\"\"") + "\"" : text; };
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let quoted = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (ch === "\"" && quoted && text[i + 1] === "\"") { cell += "\""; i++; } else if (ch === "\"") quoted = !quoted; else if (ch === "," && !quoted) { row.push(cell); cell = ""; } else if ((ch === "\n" || ch === "\r") && !quoted) { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); if (row.some(v => v.trim())) rows.push(row); row = []; cell = ""; } else cell += ch; }
  row.push(cell); if (row.some(v => v.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => h.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/[^a-z0-9_]/g, ""));
  return rows.slice(1).map(values => Object.fromEntries(headers.map((header, i) => [header, (values[i] || "").trim()])));
}

async function fetchAllPages(baseQuery: any) {
  const allRows: any[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await baseQuery.range(offset, offset + pageSize - 1);
    if (error) return { data: null, error };
    const batch = data || [];
    allRows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return { data: allRows, error: null };
}

export default function StudentEnrolmentPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [intakeHistory, setIntakeHistory] = useState<IntakeHistory[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("all");
  const [selectedIntake, setSelectedIntake] = useIntakeSelection();
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [bulkIntakeBusy, setBulkIntakeBusy] = useState(false);
  const [studentOutcome, setStudentOutcome] = useState("Follow up later");
  const [feedbackDraft, setFeedbackDraft] = useState("");
  const [nextFollowUpDraft, setNextFollowUpDraft] = useState("");
  const [intakeYearDraft, setIntakeYearDraft] = useState("");
  const [intakeMonthDraft, setIntakeMonthDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [showContactForm, setShowContactForm] = useState(false);
  const [contactSaving, setContactSaving] = useState(false);
  const [csvUploading, setCsvUploading] = useState(false);
  const [importDuplicates, setImportDuplicates] = useState<ImportDuplicate[]>([]);
  const [selectedDuplicateLeadIds, setSelectedDuplicateLeadIds] = useState<string[]>([]);
  const [contactDraft, setContactDraft] = useState<ContactDraft>({ name: "", phone: "", email: "", ciu_number: "", product_service: "", status: "Admitted", intake_year: "", intake_month: "" });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Please sign in to view Student Enrolment.");
      setCurrentUserId(authData.user.id);
      let leadQuery = supabase.from("leads").select("id,ciu_number,name,phone,email,product_service,status,follow_up_status,feedback,next_follow_up_at,assigned_to,intake_year,intake_month,created_at").order("name", { ascending: true });
      const [leadResult, staffResult, taskResult, interactionResult, admissionResult, intakeHistoryResult] = await Promise.all([
        fetchAllPages(leadQuery),
        supabase.from("profiles").select("id,full_name,role,is_active").eq("is_active", true).order("full_name", { ascending: true }),
        fetchAllPages(supabase.from("tasks").select("id,title,description,lead_id,assigned_to,due_at,status,priority,created_at,completed_at").order("created_at", { ascending: false })),
        fetchAllPages(supabase.from("engagement_interactions").select("id,lead_id,outcome,contacted_at,assigned_to").order("contacted_at", { ascending: false })),
        fetchAllPages(supabase.from("admissions").select("id,lead_id,stage,intake_year,intake_month")),
        fetchAllPages(supabase.from("lead_intake_history").select("id,lead_id,previous_intake_year,previous_intake_month,new_intake_year,new_intake_month,changed_at").order("changed_at", { ascending: false })),
      ]);
      if (leadResult.error) throw leadResult.error;
      if (staffResult.error) throw staffResult.error;
      if (taskResult.error) throw taskResult.error;
      if (interactionResult.error) throw interactionResult.error;
      if (admissionResult.error) throw admissionResult.error;
      if (intakeHistoryResult.error) throw intakeHistoryResult.error;
      setLeads((leadResult.data || []) as Lead[]);
      setStaff((staffResult.data || []) as Staff[]);
      setTasks((taskResult.data || []) as Task[]);
      setInteractions((interactionResult.data || []) as Interaction[]);
      setAdmissions((admissionResult.data || []) as Admission[]);
      setIntakeHistory((intakeHistoryResult.data || []) as IntakeHistory[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load admitted students.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const admitted = useMemo(() => {
    const qualifies = (lead: Lead) =>
      isAdmittedStatus(lead.status) ||
      isAdmittedStatus(lead.follow_up_status) ||
      admissions.some(item => item.lead_id === lead.id && isAdmissionStage(item.stage)) ||
      interactions.some(item => item.lead_id === lead.id && isAdmissionStage(item.outcome));
    return leads.filter(lead => {
      if (!qualifies(lead)) return false;
      const terminalLeadStatus = ["lost", "lost lead", "dropped", "not interested", "unqualified"].includes(norm(lead.status));
      const terminalOutcome = ["not interested", "lost / withdrawn", "wrong number"].includes(norm(lead.follow_up_status));
      const hasAdmissionRecord = admissions.some(item => item.lead_id === lead.id && isAdmissionStage(item.stage));
      return !terminalLeadStatus || terminalOutcome || hasAdmissionRecord || isAdmittedStatus(lead.status);
    });
  }, [leads, interactions, admissions]);

  const rows = useMemo(() => admitted.map(lead => {
    const registered = isRegistered(lead) || admissions.some(item => item.lead_id === lead.id && isEnrolledStage(item.stage)) || interactions.some(item => item.lead_id === lead.id && isEnrolledStage(item.outcome));
    const leadTasks = tasks.filter(task => task.lead_id === lead.id);
    const openTasks = leadTasks.filter(activeTask).sort((a,b) => {
      if (!a.due_at) return 1;
      if (!b.due_at) return -1;
      return new Date(a.due_at).getTime() - new Date(b.due_at).getTime();
    });
    const nextTask = openTasks[0] || null;
    const lastContact = interactions.find(item => item.lead_id === lead.id) || null;
    const overdue = !registered && !!nextTask?.due_at && new Date(nextTask.due_at).getTime() < Date.now();
    return { lead, registered, openTasks, nextTask, lastContact, overdue };
  }), [admitted, tasks, interactions, admissions]);

  const intakeTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const lead of leads) {
      const key = intakeKey(lead);
      totals.set(key, (totals.get(key) || 0) + 1);
    }
    return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [leads]);
  const intakeOptions = useMemo(() => [...new Set(leads.map(intakeKey))].sort(), [leads]);
  const intakeRows = useMemo(
    () => rows.filter(row => !selectedIntake || selectedIntake === "all" || intakeKey(row.lead) === selectedIntake),
    [rows, selectedIntake],
  );
  const filtered = intakeRows.filter(row => {
    const text = [row.lead.name, row.lead.ciu_number, row.lead.phone, row.lead.email, row.lead.product_service, staff.find(s => s.id === row.lead.assigned_to)?.full_name].join(" ").toLowerCase();
    if (query && !text.includes(query.toLowerCase())) return false;
    if (section === "registered") return row.registered;
    if (section === "all") return true;
    if (row.registered) return false;
    if (section === "due") return row.overdue || (!row.nextTask && (!row.lead.next_follow_up_at || new Date(row.lead.next_follow_up_at).getTime() <= Date.now()));
    if (section === "progress") return !!row.lastContact || !!row.nextTask || !!row.lead.next_follow_up_at;
    if (section === "risk") return row.overdue || (!row.lastContact && !row.nextTask);
    return true;
  });

  const counts = useMemo(() => ({
    all: intakeRows.length,
    due: intakeRows.filter(r => !r.registered && (r.overdue || (!r.nextTask && (!r.lead.next_follow_up_at || new Date(r.lead.next_follow_up_at).getTime() <= Date.now())))).length,
    progress: intakeRows.filter(r => !r.registered && (!!r.lastContact || !!r.nextTask || !!r.lead.next_follow_up_at)).length,
    registered: intakeRows.filter(r => r.registered).length,
    risk: intakeRows.filter(r => !r.registered && (r.overdue || (!r.lastContact && !r.nextTask))).length,
  }), [intakeRows]);

  const startFollowUp = (lead: Lead) => {
    setSelectedLead(lead);
    setStudentOutcome(isRegistered(lead) ? "Enrolled" : "Follow up later");
    setFeedbackDraft(lead.feedback || "");
    setNextFollowUpDraft(lead.next_follow_up_at ? new Date(lead.next_follow_up_at).toISOString().slice(0, 16) : "");
    setIntakeYearDraft(lead.intake_year ? String(lead.intake_year) : "");
    setIntakeMonthDraft(lead.intake_month ? String(lead.intake_month) : "");
    setError("");
    setNotice("");
  };

  const saveStudentUpdate = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedLead || !studentOutcome) return;
    if (studentOutcome === "Other" && !feedbackDraft.trim()) {
      setError("Please explain the outcome in the feedback field.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const outcome = studentOutcome;
      const status = outcome === "Enrolled"
        ? "converted"
        : outcome === "Admitted" || outcome === "Acceptance Fee Paid" || outcome === "Application Fee Paid" || outcome === "Applied"
          ? "qualified"
          : ["Not interested", "Lost / withdrawn", "Wrong number"].includes(outcome)
            ? (outcome === "Wrong number" ? "unqualified" : "lost")
            : "contacted";
      const { error: updateError } = await supabase.from("leads").update({
        status,
        follow_up_status: outcome,
        feedback: feedbackDraft.trim() || null,
        intake_year: intakeYearDraft ? Number(intakeYearDraft) : null,
        intake_month: intakeMonthDraft ? Number(intakeMonthDraft) : null,
        updated_at: new Date().toISOString(),
        next_follow_up_at: outcome === "Enrolled" || ["Not interested", "Lost / withdrawn", "Wrong number"].includes(outcome)
          ? null
          : nextFollowUpDraft ? new Date(nextFollowUpDraft).toISOString() : null,
      }).eq("id", selectedLead.id);
      if (updateError) throw updateError;
      const { error: admissionIntakeError } = await supabase.from("admissions").update({ intake_year: intakeYearDraft ? Number(intakeYearDraft) : null, intake_month: intakeMonthDraft ? Number(intakeMonthDraft) : null }).eq("lead_id", selectedLead.id);
      if (admissionIntakeError) throw admissionIntakeError;
      setSelectedLead(null);
      setNotice(outcome === "Enrolled" ? "Student marked as enrolled." : "Student feedback and outcome saved.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the student's outcome. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const personName = (id: string | null) => id ? (staff.find(p => p.id === id)?.full_name || "Assigned staff member") : "Unassigned";
  const changeSelectedIntake = async () => {
    const selected = filtered.filter(row => selectedLeadIds.includes(row.lead.id));
    if (!selected.length) { setError("Select at least one student first."); return; }
    const options = [
      { label: "Needs intake assignment", year: null as number | null, month: null as number | null },
      { label: "November 2026", year: 2026, month: 11 },
      { label: "February 2027", year: 2027, month: 2 },
      { label: "April 2027", year: 2027, month: 4 },
      { label: "August 2027", year: 2027, month: 8 },
      { label: "November 2027", year: 2027, month: 11 },
      { label: "February 2028", year: 2028, month: 2 },
    ];
    const choice = window.prompt("Choose the new intake for " + selected.length + " selected student(s):\n" + options.map((option, index) => (index + 1) + ". " + option.label).join("\n"));
    const choiceNumber = Number(choice);
    if (choice === null) return;
    if (!choice.trim() || !Number.isInteger(choiceNumber) || choiceNumber < 1 || choiceNumber > options.length) { setError("Enter a valid intake number from the list."); return; }
    const intake = options[choiceNumber - 1];
    if (!window.confirm("Change intake to " + intake.label + " for " + selected.length + " selected student(s)? This updates their lead and admission records.")) return;
    setBulkIntakeBusy(true); setError(""); setNotice("");
    try {
      const ids = selected.map(row => row.lead.id);
      const { error: leadError } = await supabase.from("leads").update({ intake_year: intake.year, intake_month: intake.month, updated_at: new Date().toISOString() }).in("id", ids);
      if (leadError) throw leadError;
      const { error: admissionError } = await supabase.from("admissions").update({ intake_year: intake.year, intake_month: intake.month }).in("lead_id", ids);
      if (admissionError) throw admissionError;
      setSelectedLeadIds([]);
      setNotice("Changed intake to " + intake.label + " for " + selected.length + " selected student(s).");
      await loadData();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update the selected students intake."); }
    finally { setBulkIntakeBusy(false); }
  };

  const bulkUpdateSelectedStudents = async () => {
    const selected = filtered.filter(row => selectedLeadIds.includes(row.lead.id));
    if (!selected.length) { setError("Select at least one student first."); return; }
    const outcomes = ["Applied", "Admitted", "Application Fee Paid", "Acceptance Fee Paid", "Enrolled", "Follow up later", "Financial issues", "Still deciding", "No Answer", "Unreachable", "Deferred", "Not interested", "Lost / withdrawn", "Wrong number"];
    const outcomeChoice = window.prompt("Choose one outcome for all " + selected.length + " selected student(s):\n" + outcomes.map((value, index) => (index + 1) + ". " + value).join("\n"));
    if (outcomeChoice === null) return;
    const outcomeIndex = Number(outcomeChoice);
    if (!outcomeChoice.trim() || !Number.isInteger(outcomeIndex) || outcomeIndex < 1 || outcomeIndex > outcomes.length) { setError("Enter a valid outcome number from the list."); return; }
    const outcome = outcomes[outcomeIndex - 1];
    const intakeOptions = [
      { label: "Keep each student's current intake", year: undefined as number | null | undefined, month: undefined as number | null | undefined },
      { label: "Needs intake assignment", year: null as number | null, month: null as number | null },
      { label: "November 2026", year: 2026, month: 11 },
      { label: "February 2027", year: 2027, month: 2 },
      { label: "April 2027", year: 2027, month: 4 },
      { label: "August 2027", year: 2027, month: 8 },
      { label: "November 2027", year: 2027, month: 11 },
      { label: "February 2028", year: 2028, month: 2 },
    ];
    const intakeChoice = window.prompt("Choose intake for the same selected students:\n" + intakeOptions.map((value, index) => (index + 1) + ". " + value.label).join("\n"));
    if (intakeChoice === null) return;
    const intakeIndex = Number(intakeChoice);
    if (!intakeChoice.trim() || !Number.isInteger(intakeIndex) || intakeIndex < 1 || intakeIndex > intakeOptions.length) { setError("Enter a valid intake number from the list."); return; }
    const intake = intakeOptions[intakeIndex - 1];
    if (!window.confirm("Update " + selected.length + " student(s) to outcome '" + outcome + "' and " + intake.label + "?")) return;
    setBulkIntakeBusy(true); setError(""); setNotice("");
    try {
      const status = outcome === "Enrolled" ? "converted" : ["Applied", "Admitted", "Application Fee Paid", "Acceptance Fee Paid"].includes(outcome) ? "qualified" : ["Not interested", "Lost / withdrawn"].includes(outcome) ? "lost" : outcome === "Wrong number" ? "unqualified" : "contacted";
      const update: Record<string, unknown> = { status, follow_up_status: outcome, updated_at: new Date().toISOString() };
      if (intake.year !== undefined) { update.intake_year = intake.year; update.intake_month = intake.month; }
      if (["Enrolled", "Not interested", "Lost / withdrawn", "Wrong number"].includes(outcome)) update.next_follow_up_at = null;
      const ids = selected.map(row => row.lead.id);
      const { error: leadError } = await supabase.from("leads").update(update).in("id", ids);
      if (leadError) throw leadError;
      if (intake.year !== undefined) {
        const { error: admissionError } = await supabase.from("admissions").update({ intake_year: intake.year, intake_month: intake.month }).in("lead_id", ids);
        if (admissionError) throw admissionError;
      }
      setSelectedLeadIds([]);
      setNotice("Updated " + selected.length + " selected student(s): outcome " + outcome + "; intake " + intake.label + ".");
      await loadData();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update the selected students."); }
    finally { setBulkIntakeBusy(false); }
  };

  const addContact = async (event: FormEvent) => {
    event.preventDefault();
    if (!contactDraft.name.trim() || !contactDraft.phone.trim()) { setError("Enter at least the contact name and phone number."); return; }
    setContactSaving(true); setError(""); setNotice("");
    try {
      const { error: insertError } = await supabase.from("leads").insert({
        name: contactDraft.name.trim(), phone: contactDraft.phone.trim(), email: contactDraft.email.trim() || null,
        ciu_number: contactDraft.ciu_number.trim() || null, product_service: contactDraft.product_service.trim() || null,
        status: "new", follow_up_status: contactDraft.status, assigned_to: currentUserId || null,
        intake_year: contactDraft.intake_year ? Number(contactDraft.intake_year) : null,
        intake_month: contactDraft.intake_month ? Number(contactDraft.intake_month) : null,
        original_intake_year: contactDraft.intake_year ? Number(contactDraft.intake_year) : null,
        original_intake_month: contactDraft.intake_month ? Number(contactDraft.intake_month) : null,
      });
      if (insertError) throw insertError;
      setContactDraft({ name: "", phone: "", email: "", ciu_number: "", product_service: "", status: "Admitted", intake_year: "", intake_month: "" });
      setShowContactForm(false); setNotice("Contact added. Refreshing the Student Enrolment list."); await loadData();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not add contact."); }
    finally { setContactSaving(false); }
  };

  const downloadContactsCsv = () => {
    const headers = ["ciu_number", "name", "phone", "email", "product_service", "status", "intake_year", "intake_month", "assigned_to", "registered"];
    const lines = [headers.join(","), ...filtered.map(({ lead, registered }) => [lead.ciu_number, lead.name, lead.phone, lead.email, lead.product_service, lead.status, lead.intake_year, lead.intake_month, personName(lead.assigned_to), registered ? "Yes" : "No"].map(csvCell).join(","))];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "ciu-student-enrolment-contacts.csv"; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  };

  const bulkUpdateCsvDuplicates = async () => {
    const ids = Array.from(new Set(importDuplicates.map(item => item.matchedLeadId).filter((id): id is string => !!id && selectedDuplicateLeadIds.includes(id))));
    if (!ids.length) { setError("Select at least one duplicate that matches an existing CRM lead."); return; }
    const outcomes = ["Applied", "Admitted", "Application Fee Paid", "Acceptance Fee Paid", "Enrolled", "Follow up later", "Financial issues", "Still deciding", "No Answer", "Unreachable", "Deferred", "Not interested", "Lost / withdrawn", "Wrong number"];
    const outcomeChoice = window.prompt("Choose an outcome for " + ids.length + " selected existing lead(s):\\n" + outcomes.map((v,i) => (i+1) + ". " + v).join("\\n"));
    if (outcomeChoice === null) return;
    const oi = Number(outcomeChoice);
    if (!outcomeChoice.trim() || !Number.isInteger(oi) || oi < 1 || oi > outcomes.length) { setError("Enter a valid outcome number."); return; }
    const outcome = outcomes[oi-1];
    const intakes = [
      { label: "Keep each current intake", year: undefined as number | null | undefined, month: undefined as number | null | undefined },
      { label: "Needs intake assignment", year: null as number | null, month: null as number | null },
      { label: "November 2026", year: 2026, month: 11 }, { label: "February 2027", year: 2027, month: 2 },
      { label: "April 2027", year: 2027, month: 4 }, { label: "August 2027", year: 2027, month: 8 },
      { label: "November 2027", year: 2027, month: 11 }, { label: "February 2028", year: 2028, month: 2 },
    ];
    const intakeChoice = window.prompt("Choose intake for the selected leads:\\n" + intakes.map((v,i) => (i+1) + ". " + v.label).join("\\n"));
    if (intakeChoice === null) return;
    const ii = Number(intakeChoice);
    if (!intakeChoice.trim() || !Number.isInteger(ii) || ii < 1 || ii > intakes.length) { setError("Enter a valid intake number."); return; }
    const intake = intakes[ii-1];
    if (!window.confirm("Update " + ids.length + " existing lead(s) to '" + outcome + "' and intake '" + intake.label + "'?")) return;
    setBulkIntakeBusy(true); setError(""); setNotice("");
    try {
      const status = outcome === "Enrolled" ? "converted" : ["Applied", "Admitted", "Application Fee Paid", "Acceptance Fee Paid"].includes(outcome) ? "qualified" : ["Not interested", "Lost / withdrawn"].includes(outcome) ? "lost" : outcome === "Wrong number" ? "unqualified" : "contacted";
      const update: Record<string, unknown> = { status, follow_up_status: outcome, updated_at: new Date().toISOString() };
      if (["Enrolled", "Not interested", "Lost / withdrawn", "Wrong number"].includes(outcome)) update.next_follow_up_at = null;
      if (intake.year !== undefined) { update.intake_year = intake.year; update.intake_month = intake.month; }
      const { error: leadError } = await supabase.from("leads").update(update).in("id", ids);
      if (leadError) throw leadError;
      if (intake.year !== undefined) {
        const { error: admissionError } = await supabase.from("admissions").update({ intake_year: intake.year, intake_month: intake.month }).in("lead_id", ids);
        if (admissionError) throw admissionError;
      }
      setSelectedDuplicateLeadIds([]);
      setNotice("Updated " + ids.length + " existing lead(s) from the CSV duplicate list.");
      await loadData();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not bulk-update the selected CSV duplicates."); }
    finally { setBulkIntakeBusy(false); }
  };

  const uploadContactsCsv = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
    setCsvUploading(true); setError(""); setNotice(""); setImportDuplicates([]); setSelectedDuplicateLeadIds([]);
    try {
      const parsed = parseCsv(await file.text());
      const contacts = parsed.map(row => {
        const name = row.name || row.full_name || row.contact_name || "";
        const phone = row.phone || row.telephone || row.mobile || row.phone_number || "";
        return { name: name.trim(), phone: phone.trim(), email: (row.email || row.email_address || "").trim() || null,
          ciu_number: (row.ciu_number || row.student_number || row.registration_number || "").trim() || null,
          product_service: (row.product_service || row.programme || row.program || row.course || "").trim() || null,
          status: ["new", "contacted", "qualified", "lost", "converted", "unqualified"].includes(norm(row.status || "")) ? norm(row.status) : "new", follow_up_status: row.follow_up_status || row.outcome || (["applied", "application submitted", "paid application fee", "application fee paid"].includes(norm(row.status)) || isAdmissionStage(row.status) ? row.status : "Pending"),
          assigned_to: currentUserId || null,
          intake_year: row.intake_year && Number.isFinite(Number(row.intake_year)) ? Number(row.intake_year) : null,
          intake_month: row.intake_month && Number.isFinite(Number(row.intake_month)) ? Number(row.intake_month) : null };
      }).filter(row => row.name && row.phone);
      if (!contacts.length) throw new Error("No valid contacts found. Include a header row with name and phone columns, then at least one contact with both values.");

      const { data: existingData, error: existingError } = await fetchAllPages(
        supabase.from("leads").select("id,name,phone,email,ciu_number")
      );
      if (existingError) throw existingError;
      const existing = (existingData || []) as Pick<Lead, "id" | "name" | "phone" | "email" | "ciu_number">[];
      const key = (value: string | null | undefined) => (value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const seenPhones = new Set<string>();
      const seenEmails = new Set<string>();
      const seenCiuNumbers = new Set<string>();
      const uniqueContacts: typeof contacts = [];
      const duplicates: ImportDuplicate[] = [];

      for (const contact of contacts) {
        const phoneKey = key(contact.phone);
        const emailKey = key(contact.email);
        const ciuKey = key(contact.ciu_number);
        const matched = existing.find(lead =>
          (phoneKey && key(lead.phone) === phoneKey) ||
          (emailKey && key(lead.email) === emailKey) ||
          (ciuKey && key(lead.ciu_number) === ciuKey)
        );
        const repeatedInFile = (phoneKey && seenPhones.has(phoneKey)) ||
          (emailKey && seenEmails.has(emailKey)) ||
          (ciuKey && seenCiuNumbers.has(ciuKey));
        if (matched || repeatedInFile) {
          const reason = matched
            ? (phoneKey && key(matched.phone) === phoneKey ? "Phone number already exists" : emailKey && key(matched.email) === emailKey ? "Email already exists" : "CIU/student number already exists")
            : "Duplicate row in this CSV";
          duplicates.push({ name: contact.name, phone: contact.phone, matchedName: matched?.name || "Earlier row in this CSV", matchedPhone: matched?.phone || contact.phone, reason, matchedLeadId: matched?.id || null });
          continue;
        }
        uniqueContacts.push(contact);
        if (phoneKey) seenPhones.add(phoneKey);
        if (emailKey) seenEmails.add(emailKey);
        if (ciuKey) seenCiuNumbers.add(ciuKey);
      }

      if (uniqueContacts.length) {
        const { error: insertError } = await supabase.from("leads").insert(uniqueContacts);
        if (insertError) throw insertError;
      }
      const summary = uniqueContacts.length + " new contact" + (uniqueContacts.length === 1 ? "" : "s") + " imported.";
      setImportDuplicates(duplicates);
      setNotice(summary + (duplicates.length ? " " + duplicates.length + " duplicate row(s) found. Review the matches below and open an existing lead to update its status." : "") + " Rows without a name or phone were skipped. Existing contacts were not overwritten.");
      await loadData();
    } catch (err) { const detail = err instanceof Error ? err.message : (typeof err === "object" && err !== null && "message" in err ? String((err as { message: unknown }).message) : "Unknown import error"); setError("CSV import failed: " + detail); }
    finally { setCsvUploading(false); }
  };

  return <main className="mx-auto w-full max-w-[1500px] space-y-3 p-4 md:p-5">
    <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Admissions to registration</p><h1 className="mt-1 text-2xl font-bold text-slate-900">Student Enrolment</h1><p className="mt-1 text-sm text-slate-600">Follow admitted students through to confirmed registration.</p></div>
      <button onClick={() => void loadData()} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Refresh list</button>
    </div>
    {error && <div role="alert" className="whitespace-pre-wrap rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
    {importDuplicates.length > 0 && <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4" aria-labelledby="csv-duplicates-heading"><div><h2 id="csv-duplicates-heading" className="font-semibold text-slate-900">Duplicate leads from this CSV</h2><p className="mt-1 text-sm text-slate-600">Select one or more rows that match existing CRM leads, then update their outcome and intake together. Duplicates within the CSV that have no existing CRM match cannot be bulk-updated as existing records.</p><div className="mt-3 flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" checked={importDuplicates.some(d => !!d.matchedLeadId) && importDuplicates.filter(d => !!d.matchedLeadId).every(d => selectedDuplicateLeadIds.includes(d.matchedLeadId!))} onChange={e => setSelectedDuplicateLeadIds(e.target.checked ? Array.from(new Set(importDuplicates.map(d => d.matchedLeadId).filter((id): id is string => !!id))) : [])} />Select all matched duplicates</label><button type="button" disabled={bulkIntakeBusy || selectedDuplicateLeadIds.length===0} onClick={() => void bulkUpdateCsvDuplicates()} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{bulkIntakeBusy ? "Updating…" : "Update selected (" + selectedDuplicateLeadIds.length + ")"}</button></div></div><div className="overflow-x-auto rounded-lg border border-amber-200 bg-white"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Select</th><th className="px-3 py-2">CSV name</th><th className="px-3 py-2">CSV phone</th><th className="px-3 py-2">Match found</th><th className="px-3 py-2">Duplicate reason</th><th className="px-3 py-2">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{importDuplicates.map((d,i) => { const matchedLead = d.matchedLeadId ? leads.find(lead => lead.id === d.matchedLeadId) : undefined; return <tr key={`${d.matchedLeadId || d.phone}-${i}`} className={d.matchedLeadId && selectedDuplicateLeadIds.includes(d.matchedLeadId) ? "bg-emerald-50" : ""}><td className="px-3 py-3"><input type="checkbox" aria-label={"Select duplicate " + d.name} disabled={!d.matchedLeadId || bulkIntakeBusy} checked={!!d.matchedLeadId && selectedDuplicateLeadIds.includes(d.matchedLeadId)} onChange={e => setSelectedDuplicateLeadIds(current => e.target.checked ? Array.from(new Set([...current, d.matchedLeadId!])) : current.filter(id => id !== d.matchedLeadId))} /></td><td className="px-3 py-3 font-medium text-slate-800">{d.name}</td><td className="px-3 py-3 text-slate-600">{d.phone}</td><td className="px-3 py-3">{d.matchedLeadId ? <><p className="font-medium text-slate-800">{d.matchedName}</p><p className="text-xs text-slate-500">{d.matchedPhone}</p></> : <span className="text-slate-500">Duplicate within this CSV; no existing CRM lead to open</span>}</td><td className="px-3 py-3 text-slate-600">{d.reason}</td><td className="px-3 py-3">{matchedLead ? <button type="button" onClick={() => startFollowUp(matchedLead)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800">Open / update lead</button> : d.matchedLeadId ? <button type="button" onClick={() => { setQuery(d.phone); setSection("all"); setSelectedIntake("all"); setNotice("Search is set to the duplicate phone number. Find the lead in the list and open it to update the outcome."); }} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">Locate lead</button> : <span className="text-xs text-slate-500">No action available</span>}</td></tr>; })}</tbody></table></div><div className="flex justify-end"><button type="button" onClick={() => setImportDuplicates([])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700">Dismiss duplicate list</button></div></section>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {[
        {key:"all",label:"All admitted students",value:counts.all},
        {key:"due",label:"Follow-ups due",value:counts.due},
        {key:"progress",label:"Follow-up in progress",value:counts.progress},
        {key:"risk",label:"At risk",value:counts.risk},
        {key:"registered",label:"Registered",value:counts.registered},
      ].map(item => <button key={item.key} onClick={() => setSection(item.key)} className={`rounded-xl border bg-white p-4 text-left transition hover:border-emerald-400 ${section===item.key ? "border-emerald-600 ring-1 ring-emerald-600" : "border-slate-200"}`}><p className="text-xs font-medium text-slate-500">{item.label}</p><p className="mt-2 text-2xl font-bold text-slate-900">{loading ? "—" : item.value.toLocaleString()}</p></button>)}
    </div>
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4" aria-label="All CRM lead totals by intake">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-slate-900">Intake totals</h2>
        <p className="text-xs text-slate-500">All CRM leads, not only admitted students</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {intakeTotals.map(([key, total]) => {
          const label = key === "unassigned" ? "Intake not set" : (() => { const [year, month] = key.split("-").map(Number); return `${new Date(year, month - 1, 1).toLocaleString("en", { month: "short" })} ${year}`; })();
          return <button key={key} type="button" onClick={() => setSelectedIntake(key)} className={`rounded-lg border p-3 text-left transition hover:border-emerald-400 ${selectedIntake === key ? "border-emerald-600 bg-emerald-50" : "border-slate-200 bg-white"}`}>
            <span className="block text-xs font-medium text-slate-500">{label}</span>
            <span className="mt-1 block text-xl font-bold text-slate-900">{loading ? "—" : total.toLocaleString()}</span>
          </button>;
        })}
      </div>
    </section>
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
      <input aria-label="Search student enrolment" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name, student number, phone, programme…" className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600" />
      <select aria-label="Filter by intake" value={selectedIntake || "all"} onChange={e => setSelectedIntake(e.target.value)} className="min-w-[135px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="all">All intakes</option>{intakeOptions.map(i => <option key={i} value={i}>{i === "unassigned" ? "Intake not set" : (() => { const [year, month] = i.split("-").map(Number); return `${new Date(year, month - 1, 1).toLocaleString("en", { month: "short" })} ${year}`; })()}</option>)}</select>
      <button type="button" onClick={() => setShowContactForm(true)} className="shrink-0 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Add contact</button>
      <label className={`shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${csvUploading ? "pointer-events-none opacity-50" : ""}`}>{csvUploading ? "Importing…" : "Upload CSV"}<input type="file" accept=".csv,text/csv" onChange={uploadContactsCsv} disabled={csvUploading} className="hidden" /></label>
      <button type="button" onClick={downloadContactsCsv} className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Download CSV</button>
      <a href="/tasks" className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50">Open Tasks</a>
      <button type="button" disabled={bulkIntakeBusy || selectedLeadIds.length===0} onClick={() => void bulkUpdateSelectedStudents()} className="shrink-0 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{bulkIntakeBusy ? "Updating…" : "Bulk update (" + selectedLeadIds.length + ")"}</button>
      <button type="button" disabled={bulkIntakeBusy || selectedLeadIds.length===0} onClick={() => void changeSelectedIntake()} className="shrink-0 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">Change intake</button>
      <button type="button" onClick={() => setSelectedLeadIds([])} disabled={!selectedLeadIds.length || bulkIntakeBusy} className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 disabled:opacity-50">Clear selection</button>
    </div>
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><h2 className="font-semibold text-slate-900">{section === "registered" ? "Registered students" : section === "due" ? "Follow-ups due" : section === "progress" ? "Registration follow-up in progress" : section === "risk" ? "Students at risk" : "Admitted students"}</h2><span className="text-xs text-slate-500">{filtered.length} records</span></div>
      {loading ? <div className="p-10 text-center text-sm text-slate-500">Loading admitted students…</div> : filtered.length === 0 ? <div className="p-10 text-center"><p className="font-medium text-slate-700">No students found in this view.</p><p className="mt-1 text-sm text-slate-500">Check the intake filter or confirm that admission outcomes are recorded on the lead or interaction.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[1160px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-3"><input type="checkbox" aria-label="Select all visible students" checked={filtered.length>0 && filtered.every(row => selectedLeadIds.includes(row.lead.id))} onChange={event => setSelectedLeadIds(event.target.checked ? Array.from(new Set([...selectedLeadIds, ...filtered.map(row => row.lead.id)])) : selectedLeadIds.filter(id => !filtered.some(row => row.lead.id===id)))} /></th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Programme</th><th className="px-4 py-3">Current / previous intake</th><th className="px-4 py-3">Assigned to</th><th className="px-4 py-3">Next follow-up</th><th className="px-4 py-3">Last contact</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr></thead><tbody className="divide-y divide-slate-100">
        {filtered.map(({lead,registered,nextTask,lastContact,overdue}) => <tr key={lead.id} onClick={() => startFollowUp(lead)} className={selectedLeadIds.includes(lead.id) ? "cursor-pointer bg-emerald-50/70 hover:bg-emerald-50" : "cursor-pointer hover:bg-emerald-50/50"}><td className="px-3 py-3" onClick={event => event.stopPropagation()}><input type="checkbox" aria-label={"Select " + (lead.name || "student")} checked={selectedLeadIds.includes(lead.id)} onChange={event => setSelectedLeadIds(current => event.target.checked ? Array.from(new Set([...current, lead.id])) : current.filter(id => id!==lead.id))} /></td><td className="px-4 py-3"><button type="button" onClick={event => { event.stopPropagation(); startFollowUp(lead); }} className="text-left font-semibold text-emerald-800 underline-offset-2 hover:underline">{lead.name || "Name not recorded"}</button><p className="mt-0.5 text-xs text-slate-500">{lead.ciu_number || "No student number"}{lead.phone ? ` · ${lead.phone}` : ""}</p></td><td className="px-4 py-3"><p className="text-slate-800">{lead.product_service || "Programme not recorded"}</p></td><td className="px-4 py-3 whitespace-nowrap"><p className="font-medium text-slate-800">{intakeLabel(lead)}</p>{(() => { const history = intakeHistory.find(item => item.lead_id === lead.id); return history ? <p className="mt-1 text-xs text-amber-700">Previous recorded: {history.previous_intake_year && history.previous_intake_month ? new Date(history.previous_intake_year, history.previous_intake_month - 1, 1).toLocaleDateString("en", { month: "short", year: "numeric" }) : "Intake not set"}</p> : <p className="mt-1 text-xs text-slate-400">No previous intake recorded</p>; })()}</td><td className="px-4 py-3 text-slate-700">{personName(lead.assigned_to)}</td><td className="px-4 py-3"><p className={overdue ? "font-semibold text-red-700" : "text-slate-700"}>{nextTask ? dateLabel(nextTask.due_at) : dateLabel(lead.next_follow_up_at)}</p><p className="mt-0.5 max-w-[230px] truncate text-xs text-slate-500">{nextTask?.title || "No open follow-up task"}</p></td><td className="px-4 py-3 text-slate-600">{dateLabel(lastContact?.contacted_at)}</td><td className="px-4 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${registered ? "bg-emerald-50 text-emerald-700" : overdue ? "bg-red-50 text-red-700" : nextTask || lastContact ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{registered ? "Enrolled" : lead.follow_up_status ? lead.follow_up_status : overdue ? "Overdue" : nextTask || lastContact ? "Follow-up active" : "Needs follow-up"}</span></td><td className="px-4 py-3"><button onClick={event => { event.stopPropagation(); startFollowUp(lead); }} className={`rounded-lg px-3 py-2 text-xs font-semibold ${registered ? "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" : "bg-emerald-700 text-white hover:bg-emerald-800"}`}>{registered ? "View / update" : "Record feedback"}</button></td></tr>)}
      </tbody></table></div>}
    </div>
    <p className="text-xs leading-5 text-slate-500">Student lists are assembled from lead admission status and recorded engagement outcomes, then matched to existing tasks by lead ID. Registration status is based on the current CRM lead status or a recorded enrolled/registered interaction; this screen does not independently verify registration with Campus Dynamics.</p>
    {showContactForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="add-contact-heading"><form onSubmit={addContact} className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"><div className="flex items-start justify-between gap-3"><div><h2 id="add-contact-heading" className="text-lg font-bold text-slate-900">Add enrolment contact</h2><p className="mt-1 text-sm text-slate-500">Name and phone are required. The contact is saved as a CRM lead.</p></div><button type="button" onClick={() => setShowContactForm(false)} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">Full name *<input value={contactDraft.name} onChange={e => setContactDraft(v => ({...v,name:e.target.value}))} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
        <label className="block text-sm font-medium text-slate-700">Phone number *<input value={contactDraft.phone} onChange={e => setContactDraft(v => ({...v,phone:e.target.value}))} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
        <label className="block text-sm font-medium text-slate-700">Email<input type="email" value={contactDraft.email} onChange={e => setContactDraft(v => ({...v,email:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
        <label className="block text-sm font-medium text-slate-700">Student / CIU number<input value={contactDraft.ciu_number} onChange={e => setContactDraft(v => ({...v,ciu_number:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
        <label className="block text-sm font-medium text-slate-700">Programme<input value={contactDraft.product_service} onChange={e => setContactDraft(v => ({...v,product_service:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
        <label className="block text-sm font-medium text-slate-700">Admission status<select value={contactDraft.status} onChange={e => setContactDraft(v => ({...v,status:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"><option>Admitted</option><option>Applied</option><option>Applied/Admitted</option><option>Application Submitted</option><option>Acceptance Fee Paid</option><option>Enrolled</option><option>Registered</option></select></label>
        <label className="block text-sm font-medium text-slate-700">Intake year<input type="number" min="2020" max="2100" value={contactDraft.intake_year} onChange={e => setContactDraft(v => ({...v,intake_year:e.target.value}))} placeholder="e.g. 2027" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
        <label className="block text-sm font-medium text-slate-700">Intake month<select value={contactDraft.intake_month} onChange={e => setContactDraft(v => ({...v,intake_month:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"><option value="">Not set</option>{[{value:"2",label:"February"},{value:"4",label:"April"},{value:"8",label:"August"},{value:"11",label:"November"}].map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      </div><div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowContactForm(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button disabled={contactSaving} type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{contactSaving ? "Saving…" : "Save contact"}</button></div>
    </form></div>}
    {selectedLead && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="student-update-heading"><form onSubmit={saveStudentUpdate} className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Student enrolment record</p><h2 id="student-update-heading" className="mt-1 text-lg font-bold text-slate-900">{selectedLead.name || "Student"}</h2><p className="mt-1 text-sm text-slate-500">{selectedLead.ciu_number || "No student number"} · {selectedLead.product_service || "Programme not recorded"}</p><p className="mt-1 text-sm text-slate-500">{selectedLead.phone || "No phone"}{selectedLead.email ? " · " + selectedLead.email : ""}</p></div><button type="button" onClick={() => setSelectedLead(null)} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold text-slate-700">Intake year<input type="number" min="2020" max="2100" value={intakeYearDraft} onChange={e => setIntakeYearDraft(e.target.value)} placeholder="e.g. 2027" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label><label className="block text-sm font-semibold text-slate-700">Intake month<select value={intakeMonthDraft} onChange={e => setIntakeMonthDraft(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"><option value="">Not set</option><option value="2">February</option><option value="4">April</option><option value="8">August</option><option value="11">November</option></select></label></div>
      <label className="block text-sm font-semibold text-slate-700">Outcome<select value={studentOutcome} onChange={e => setStudentOutcome(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
        <option value="Applied">Applied / application submitted</option>
        <option value="Admitted">Admitted</option>
        <option value="Application Fee Paid">Application fee paid</option>
        <option value="Acceptance Fee Paid">Acceptance fee paid</option>
        <option value="Enrolled">Enrolled / registration confirmed</option>
        <option value="Follow up later">Not enrolled — follow up later</option>
        <option value="Financial issues">Not enrolled — financial issues / fees</option>
        <option value="Still deciding">Not enrolled — still deciding</option>
        <option value="No Answer">Not reached — no answer</option>
        <option value="Unreachable">Not reached — phone unreachable</option>
        <option value="Deferred">Not enrolled — deferred to another intake</option>
        <option value="Not interested">Not enrolled — not interested</option>
        <option value="Lost / withdrawn">Not enrolled — withdrawn / lost</option>
        <option value="Wrong number">Incorrect phone number</option>
        <option value="Other">Other reason</option>
      </select></label>
      <label className="block text-sm font-semibold text-slate-700">Feedback / reason<textarea value={feedbackDraft} onChange={e => setFeedbackDraft(e.target.value)} rows={4} placeholder="Record what the student said, any barriers, and the agreed next action…" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
      {studentOutcome !== "Enrolled" && !["Not interested", "Lost / withdrawn", "Wrong number"].includes(studentOutcome) && <label className="block text-sm font-semibold text-slate-700">Next follow-up (optional)<input type="datetime-local" value={nextFollowUpDraft} onChange={e => setNextFollowUpDraft(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /><span className="mt-1 block text-xs font-normal text-slate-500">Leave blank if a follow-up date has not been agreed.</span></label>}
      <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={() => { setSelectedLead(null); setError(""); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button disabled={saving} type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save student update"}</button></div>
    </form></div>}
  </main>;
}
