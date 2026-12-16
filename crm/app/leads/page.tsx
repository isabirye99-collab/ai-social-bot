"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useIntakeSelection } from "@/lib/use-intake-selection";

type Lead = {
  id: string;
  ciu_number: string | null;
  name: string | null;
  phone: string | null;
  email: string | null;
  product_service: string | null;
  status: string | null;
  follow_up_status: string | null;
  next_follow_up_at: string | null;
  assigned_to: string | null;
  created_at: string;
  organization_id?: string | null;
  contact_id?: string | null;
  school_id?: string | null;
  intake_year?: number | null;
  intake_month?: number | null;
  original_intake_year?: number | null;
  original_intake_month?: number | null;
};

type SchoolOption = { id: string; school_name: string; district: string | null };
type IntakeOption = { value: string; year: number; month: number; label: string };

const DEFAULT_INTAKES: IntakeOption[] = [
  { value: "2026-11", year: 2026, month: 11, label: "November 2026" },
  { value: "2027-2", year: 2027, month: 2, label: "February 2027" },
  { value: "2027-4", year: 2027, month: 4, label: "April 2027" },
  { value: "2027-8", year: 2027, month: 8, label: "August 2027" },
  { value: "2027-11", year: 2027, month: 11, label: "November 2027" },
  { value: "2028-2", year: 2028, month: 2, label: "February 2028" },
];

type LeadCsvReviewItem = { candidate: Record<string, any>; match: Lead | null; decision: "merge" | "skip"; matchSource?: "existing" | "upload"; matchIndex?: number };

type Activity = {
  id: string;
  lead_id: string | null;
  type: string;
  subject: string;
  description: string | null;
  activity_at: string;
  created_by: string | null;
};

const displayStatuses = [
  "Pending",
  "Called",
  "WhatsApped",
  "Email sent",
  "Interested",
  "Follow up later",
  "Not interested",
  "Financial issues",
  "Lost Leads",
  "Dropped",
  "Ineffective Data",
  "Unreachable",
  "No Answer",
  "Wrong Number",
  "Moved to Pipeline",
];

const OUTCOMES = [
  "Called",
  "WhatsApped",
  "Email sent",
  "Interested",
  "Follow up later",
  "Not interested",
  "Financial issues",
  "Lost Leads",
  "Dropped",
  "Ineffective Data",
  "Unreachable",
  "No Answer",
  "Wrong Number",
  "Admitted",
  "Applied",
  "Application Submitted",
  "Paid Application Fee",
  "Acceptance Fee Paid",
  "Enrolled",
];

const statusMap: Record<string, string> = {
  new: "Pending",
  pending: "Pending",
  contacted: "Called",
  called: "Called",
  whatsapped: "WhatsApped",
  email_sent: "Email sent",
  "email sent": "Email sent",
  qualified: "Interested",
  interested: "Interested",
  follow_up_later: "Follow up later",
  "follow up later": "Follow up later",
  unqualified: "Not interested",
  financial: "Financial issues",
  "financial issues": "Financial issues",
  lost: "Lost Leads",
  dropped: "Dropped",
  ineffective: "Ineffective Data",
  unreachable: "Unreachable",
  "no answer": "No Answer",
  converted: "Moved to Pipeline",
};

function normalizeRecruitmentOutcome(value: string | null | undefined) {
  const normalized = (value || "").trim().toLowerCase().replace(/[ _-]+/g, " ");
  if (normalized === "paid acceptance fee") return "acceptance fee paid";
  if (normalized === "application fee paid") return "paid application fee";
  if (normalized === "new") return "pending";
  return normalized;
}

function getDisplayStatus(status: string | null) {
  if (!status) return "Pending";

  return (
    statusMap[status.toLowerCase()] ||
    status ||
    "Pending"
  );
}

function formatDate(date: string | null) {
  if (!date) return "—";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }

  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(date: string | null) {
  if (!date) return "—";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }

  return parsed.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusIsQualified(status: string | null) {
  return getDisplayStatus(status) === "Interested";
}

function statusIsClosed(status: string | null) {
  return [
    "Not interested",
    "Financial issues",
    "Lost Leads",
    "Dropped",
    "Ineffective Data",
    "Unreachable",
    "No Answer",
  ].includes(getDisplayStatus(status));
}

export default function LeadsPage() {
  const supabase = createClient();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [programFilter, setProgramFilter] = useState("All");

  const [showAddLead, setShowAddLead] = useState(false);
  const [defaultIntakeValue, setDefaultIntakeValue] = useState("2027-2");
  const [saving, setSaving] = useState(false);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [csvSummary, setCsvSummary] = useState("");
  const [csvReviewItems, setCsvReviewItems] = useState<LeadCsvReviewItem[]>([]);
  const [showCsvReview, setShowCsvReview] = useState(false);
  const [confirmingCsv, setConfirmingCsv] = useState(false);
  const [csvInvalidCount, setCsvInvalidCount] = useState(0);

  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedLead, setSelectedLead] =
    useState<Lead | null>(null);
  const [intakeDraftYear, setIntakeDraftYear] = useState("2027");
  const [intakeDraftMonth, setIntakeDraftMonth] = useState("2");
  const [intakeChangeReason, setIntakeChangeReason] = useState("");
  const [savingIntake, setSavingIntake] = useState(false);
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [showAllOutcomes, setShowAllOutcomes] = useState(true);
  const [bulkIntakeYear, setBulkIntakeYear] = useState("2027");
  const [bulkIntakeMonth, setBulkIntakeMonth] = useState("2");
  const [bulkIntakeReason, setBulkIntakeReason] = useState("");
  const [savingBulkIntake, setSavingBulkIntake] = useState(false);

  const [showHistoryModal, setShowHistoryModal] =
    useState(false);
  const [historyLead, setHistoryLead] =
    useState<Lead | null>(null);

  const [activities, setActivities] =
    useState<Activity[]>([]);

  const [loadingHistory, setLoadingHistory] =
    useState(false);

  const [qualifyingLeadId, setQualifyingLeadId] =
    useState<string | null>(null);

  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [salespersonNames, setSalespersonNames] = useState<Record<string, string>>({});

  const [newLead, setNewLead] = useState({
    school_id: "",
    ciu_number: "",
    name: "",
    phone: "",
    email: "",
    product_service: "",
    intake_year: "2027",
    intake_month: "2",
    status: "new",
  });

  const [currentUserId, setCurrentUserId] =
    useState("");

  const [currentRole, setCurrentRole] =
    useState("");
  const [selectedIntake, setSelectedIntake] = useIntakeSelection();
  const [intakeOptions, setIntakeOptions] = useState<IntakeOption[]>(DEFAULT_INTAKES);

  useEffect(() => {
    // A selection made in one intake must not carry over into another intake.
    setSelectedLeadIds([]);
  }, [selectedIntake]);

  useEffect(() => {
    if (selectedLead) {
      setIntakeDraftYear(String(selectedLead.intake_year || 2027));
      setIntakeDraftMonth(String(selectedLead.intake_month || 2));
    }
  }, [selectedLead]);

  async function loadLeads() {
    try {
      setLoading(true);
      setError("");

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      if (!user) {
        throw new Error(
          "You must be signed in to view leads."
        );
      }

      setCurrentUserId(user.id);

      const {
        data: profile,
        error: profileError,
      } = await supabase
        .from("profiles")
        .select("id, full_name, role")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) {
        throw profileError;
      }

      const role = profile?.role || "";

      setCurrentRole(role);

      // Intake options are centrally managed in Settings and shared across the CRM.
      const { data: crmSettings } = await supabase.from("crm_settings").select("preferences").eq("id", 1).maybeSingle();
      const crmPreferences = crmSettings?.preferences as { intakes?: IntakeOption[]; defaultIntake?: string; defaultIntakeModules?: string[] } | null;
      const configuredIntakes = crmPreferences?.intakes;
      const configuredDefaultIntake = crmPreferences?.defaultIntake;
      const configuredModules = Array.isArray(crmPreferences?.defaultIntakeModules) ? crmPreferences.defaultIntakeModules : ["leads", "walk_ins", "tasks", "contacts"];
      const leadsUseDefault = configuredModules.includes("leads") || configuredModules.includes("walk_ins");
      if (leadsUseDefault && typeof configuredDefaultIntake === "string" && /^\d{4}-(?:[1-9]|1[0-2])$/.test(configuredDefaultIntake)) {
        const [year, month] = configuredDefaultIntake.split("-");
        setDefaultIntakeValue(configuredDefaultIntake);
        setNewLead((current) => ({ ...current, intake_year: year, intake_month: month }));
        setIntakeDraftYear(year);
        setIntakeDraftMonth(month);
        setBulkIntakeYear(year);
        setBulkIntakeMonth(month);
      }
      if (Array.isArray(configuredIntakes) && configuredIntakes.length) {
        const validIntakes = configuredIntakes.filter((item) => item && /^\d{4}-(?:[1-9]|1[0-2])$/.test(item.value) && Number.isInteger(Number(item.year)) && Number.isInteger(Number(item.month)) && Number(item.month) >= 1 && Number(item.month) <= 12 && Boolean(item.label));
        if (validIntakes.length) setIntakeOptions(validIntakes);
      }

      let query = supabase
        .from("leads")
        .select(`
          id,
          ciu_number,
          name,
          phone,
          email,
          product_service,
          status,
          follow_up_status,
          next_follow_up_at,
          assigned_to,
          created_at,
          organization_id,
          contact_id,
          school_id,
          intake_year,
          intake_month,
          original_intake_year,
          original_intake_month
        `)
        .order("created_at", {
          ascending: false,
        });

      if (role === "salesperson") {
        query = query.eq(
          "assigned_to",
          user.id
        );
      }

      // Supabase commonly caps a single response at 1,000 rows.
      // Page through the full result so the CRM can account for every lead.
      const allLeadRows: Lead[] = [];
      const pageSize = 1000;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await query.range(offset, offset + pageSize - 1);
        if (error) throw error;
        const batch = (data || []) as Lead[];
        allLeadRows.push(...batch);
        if (batch.length < pageSize) break;
      }

      setLeads(allLeadRows);

      // Resolve assigned staff names for manager visibility; missing profile access should not block Leads.
      const assignedIds = Array.from(new Set(allLeadRows.map((lead) => lead.assigned_to).filter(Boolean))) as string[];
      if (assignedIds.length) {
        const { data: assignedProfiles } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", assignedIds);
        const nameMap: Record<string, string> = {};
        (assignedProfiles || []).forEach((profile) => { nameMap[profile.id] = profile.full_name || "Assigned staff"; });
        setSalespersonNames(nameMap);
      } else {
        setSalespersonNames({});
      }

      // School linking is optional; a school-list failure must not block lead management.
      const { data: schoolData } = await supabase
        .from("schools")
        .select("id, school_name, district")
        .order("school_name", { ascending: true });
      setSchools((schoolData || []) as SchoolOption[]);
    } catch (err) {
      console.error(
        "Leads loading error:",
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : "Failed to load leads."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const intake = params.get("intake");
    const outcome = params.get("outcome");
    if (intake && (intake === "all" || intake === "unassigned" || /^\d{4}-(?:[1-9]|1[0-2])$/.test(intake))) {
      setSelectedIntake(intake);
    }
    if (outcome) setOutcomeFilter(outcome);
    loadLeads();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const leadId = params.get("leadId");
    if (!leadId || !leads.length) return;
    const match = leads.find((lead) => lead.id === leadId);
    if (match) {
      setSelectedLead(match);
      setShowViewModal(true);
    }
  }, [leads]);

  const programs = useMemo(() => {
    const values = leads
      .map(
        (lead) =>
          lead.product_service
      )
      .filter(Boolean) as string[];

    return Array.from(
      new Set(values)
    ).sort();
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const query =
      search.trim().toLowerCase();

    const [intakeYear, intakeMonth] = selectedIntake.split("-").map(Number);
    return leads.filter((lead) => {
      if (selectedIntake !== "all" && (selectedIntake === "unassigned" ? Boolean(lead.intake_year && lead.intake_month) : (lead.intake_year !== intakeYear || lead.intake_month !== intakeMonth))) return false;
      const displayStatus =
        getDisplayStatus(
          lead.status
        );

      const matchesSearch =
        !query ||
        [
          lead.ciu_number,
          lead.name,
          lead.phone,
          lead.email,
          lead.product_service,
          schools.find((school) => school.id === lead.school_id)?.school_name,
          displayStatus,
        ]
          .filter(Boolean)
          .some((value) =>
            String(value)
              .toLowerCase()
              .includes(query)
          );

      const matchesStatus =
        statusFilter === "All" ||
        displayStatus === statusFilter;

      const matchesProgram =
        programFilter === "All" ||
        (lead.product_service || "") === programFilter;

      const savedOutcome = normalizeRecruitmentOutcome(lead.follow_up_status);
      const expectedOutcome = normalizeRecruitmentOutcome(outcomeFilter);
      const matchesOutcome =
        !outcomeFilter ||
        outcomeFilter === "All Leads" ||
        (outcomeFilter === "Other / unrecognized outcome"
          ? Boolean(savedOutcome && savedOutcome !== "pending" && !["called", "whatsapped", "email sent", "interested", "follow up later", "not interested", "financial issues", "lost leads", "dropped", "ineffective data", "unreachable", "no answer", "wrong number"].includes(savedOutcome))
          : outcomeFilter === "Pending"
            ? !savedOutcome || savedOutcome === "pending"
            : savedOutcome === expectedOutcome);

      return (
        matchesSearch &&
        matchesStatus &&
        matchesProgram &&
        matchesOutcome
      );
    });
  }, [
    leads,
    search,
    statusFilter,
    programFilter,
    schools,
    selectedIntake,
    outcomeFilter,
  ]);

  const leadOutcomeBreakdown = useMemo(() => {
    const normalize = normalizeRecruitmentOutcome;
    const counts = new Map<string, number>();
    OUTCOMES.forEach((outcome) => counts.set(normalize(outcome), 0));
    let unrecorded = 0;
    const [intakeYear, intakeMonth] = selectedIntake.split("-").map(Number);
    const scopedLeads = leads.filter((lead) =>
      selectedIntake === "all" || (selectedIntake === "unassigned"
        ? !lead.intake_year || !lead.intake_month
        : lead.intake_year === intakeYear && lead.intake_month === intakeMonth)
    );
    scopedLeads.forEach((lead) => {
      const outcome = normalize(lead.follow_up_status);
      if (!outcome || outcome === "pending") {
        counts.set("pending", (counts.get("pending") || 0) + 1);
      } else if (counts.has(outcome)) {
        counts.set(outcome, (counts.get(outcome) || 0) + 1);
      } else {
        unrecorded += 1;
      }
    });
    return {
      total: scopedLeads.length,
      items: [
        { label: "Pending", count: counts.get("pending") || 0 },
        ...OUTCOMES.map((outcome) => ({
          label: outcome,
          count: counts.get(normalize(outcome)) || 0,
        })),
      ],
      unrecorded,
    };
  }, [leads, selectedIntake]);

  const [intakeYearForStats, intakeMonthForStats] = selectedIntake.split("-").map(Number);
  const intakeLeads = selectedIntake === "all" ? leads : leads.filter((lead) => selectedIntake === "unassigned" ? (!lead.intake_year || !lead.intake_month) : lead.intake_year === intakeYearForStats && lead.intake_month === intakeMonthForStats);
  async function handleAddLead(
    event: React.FormEvent
  ) {
    event.preventDefault();

    if (
      !newLead.name.trim() ||
      !newLead.phone.trim()
    ) {
      alert(
        "Please enter the student's name and telephone number."
      );
      return;
    }

    try {
      setSaving(true);

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      if (!user) {
        throw new Error(
          "You must be signed in to add a lead."
        );
      }

      let assignedSalespersonId =
        user.id;

      if (
        currentRole !==
        "salesperson"
      ) {
        const {
          data: salespeople,
          error:
            salespersonError,
        } = await supabase
          .from("profiles")
          .select(
            "id, full_name"
          )
          .eq(
            "role",
            "salesperson"
          )
          .eq(
            "is_active",
            true
          )
          .order(
            "full_name",
            {
              ascending: true,
            }
          );

        if (salespersonError) {
          throw salespersonError;
        }

        if (
          !salespeople ||
          salespeople.length === 0
        ) {
          throw new Error(
            "No active salesperson is available to receive this lead."
          );
        }

        const ids =
          salespeople.map(
            (person) =>
              person.id
          );

        const {
          data: assignedLeads,
          error:
            assignedLeadsError,
        } = await supabase
          .from("leads")
          .select(
            "assigned_to"
          )
          .in(
            "assigned_to",
            ids
          );

        if (assignedLeadsError) {
          throw assignedLeadsError;
        }

        const counts =
          new Map<
            string,
            number
          >();

        ids.forEach((id) =>
          counts.set(id, 0)
        );

        (
          assignedLeads || []
        ).forEach((lead) => {
          if (
            lead.assigned_to
          ) {
            counts.set(
              lead.assigned_to,
              (counts.get(
                lead.assigned_to
              ) || 0) + 1
            );
          }
        });

        const selected =
          salespeople.reduce(
            (
              current,
              person
            ) => {
              const currentCount =
                counts.get(
                  current.id
                ) || 0;

              const personCount =
                counts.get(
                  person.id
                ) || 0;

              return personCount <
                currentCount
                ? person
                : current;
            },
            salespeople[0]
          );

        assignedSalespersonId =
          selected.id;
      }

      const {
        data: createdLead,
        error,
      } = await supabase
        .from("leads")
        .insert({
          ciu_number:
            newLead.ciu_number.trim() ||
            null,

          name:
            newLead.name.trim(),

          phone:
            newLead.phone.trim(),

          email:
            newLead.email.trim() ||
            null,

          product_service:
            newLead.product_service.trim() ||
            null,

          intake_year: newLead.intake_year ? Number(newLead.intake_year) : null,
          intake_month: newLead.intake_month ? Number(newLead.intake_month) : null,
          original_intake_year: newLead.intake_year ? Number(newLead.intake_year) : null,
          original_intake_month: newLead.intake_month ? Number(newLead.intake_month) : null,

          school_id: newLead.school_id || null,

          status:
            newLead.status,

          follow_up_status:
            "Pending",

          next_follow_up_at:
            null,

          assigned_to:
            assignedSalespersonId,
        })
        .select("id,name,intake_year,intake_month")
        .single();

      if (error) {
        throw error;
      }

      // Every newly added lead should immediately appear in Tasks as an
      // outstanding follow-up for its assigned salesperson.
      const { error: taskError } = await supabase
        .from("tasks")
        .insert({
          title: `Follow up with ${createdLead.name || "Student"}`,
          description: "Initial follow-up task created automatically when the lead was added.",
          task_type: "call",
          lead_id: createdLead.id,
          assigned_to: assignedSalespersonId || null,
          due_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          status: "pending",
          priority: "medium",
          intake_year: createdLead.intake_year ?? null,
          intake_month: createdLead.intake_month ?? null,
          created_by: currentUserId || null,
        });

      if (taskError) {
        await loadLeads();
        throw new Error(`The lead was saved, but its follow-up task could not be created: ${taskError.message}`);
      }

      setNewLead({
        school_id: "",
        ciu_number: "",
        name: "",
        phone: "",
        email: "",
        product_service: "",
        intake_year: defaultIntakeValue.split("-")[0],
        intake_month: defaultIntakeValue.split("-")[1],
        status: "new",
      });

      setShowAddLead(false);

      await loadLeads();

      alert(
        currentRole ===
          "salesperson"
          ? "Lead added successfully and assigned to you."
          : "Lead added successfully and assigned to a salesperson."
      );
    } catch (err) {
      console.error(
        "Add lead error:",
        err
      );

      alert(
        err instanceof Error
          ? err.message
          : "Failed to add lead."
      );
    } finally {
      setSaving(false);
    }
  }

  function parseLeadCsv(text: string): string[][] {
    const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false;
    for (let i = 0; i < text.length; i++) { const ch = text[i];
      if (ch === '"' && quoted && text[i + 1] === '"' ) { cell += '"' ; i++; }
      else if (ch === '"' ) quoted = !quoted;
      else if (ch === "," && !quoted) { row.push(cell.trim()); cell = ""; }
      else if ((ch === "\n" || ch === "\r") && !quoted) { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell.trim()); if (row.some((v) => v !== "")) rows.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    row.push(cell.trim()); if (row.some((v) => v !== "")) rows.push(row); return rows;
  }

  async function handleLeadCsvUpload(file?: File) {
    if (!file) return;
    setUploadingCsv(true);
    setCsvSummary("");
    setError("");
    try {
      if (!file.name.toLowerCase().endsWith(".csv")) throw new Error("Please choose a .csv file.");
      if (file.size > 10 * 1024 * 1024) throw new Error("CSV must be 10 MB or smaller.");
      // Excel and other spreadsheet exports may prepend a UTF-8 BOM; remove it before parsing headers.
      const csvText = (await file.text()).replace(/^\uFEFF/, "");
      const parsed = parseLeadCsv(csvText);
      if (parsed.length < 2) throw new Error("The CSV has no data rows.");
      const headers = parsed[0].map((h) => h.replace(/^\uFEFF/, "").toLowerCase().replace(/[ _-]+/g, "").trim());
      const findColumn = (...names: string[]) => headers.findIndex((h) => names.includes(h));
      const ni = findColumn("name", "fullname", "studentname", "leadname"), pi = findColumn("phone", "telephone", "phonenumber", "mobile", "contact"), ei = findColumn("email", "emailaddress"), ci = findColumn("ciunumber", "studentnumber", "studentno", "registrationnumber"), gi = findColumn("program", "programme", "productservice", "course"), si = findColumn("status", "leadstatus"), iyi = findColumn("intakeyear", "recruitmentyear"), imi = findColumn("intakemonth", "recruitmentmonth");
      if (ni < 0 || pi < 0) throw new Error("CSV needs Name and Phone columns. Optional: Email, CIU Number, Programme, Status.");
      const csvLeadStatusMap: Record<string, string> = { new: "new", pending: "new", contacted: "contacted", called: "contacted", whatsapped: "contacted", whatsapp: "contacted", email_sent: "contacted", no_answer: "contacted", unreachable: "contacted", financial: "contacted", interested: "qualified", qualified: "qualified", unqualified: "unqualified", not_interested: "unqualified", lost: "lost", dropped: "lost", ineffective: "unqualified" };
      const candidates: Record<string, any>[] = [];
      let invalid = 0;
      parsed.slice(1).forEach((cells) => {
        const v = (n: number) => n < 0 ? "" : String(cells[n] || "").trim();
        const name = v(ni), phone = v(pi);
        const rawEmail = v(ei);
        const email = !rawEmail || ["-", "—", "n/a", "na", "none", "null", "not available"].includes(rawEmail.trim().toLowerCase()) ? "" : rawEmail;
        const nameHasLetters = /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(name);
        if (!name || !phone || !nameHasLetters) { invalid++; return; }
        const raw = v(si).toLowerCase().replace(/[ -]+/g, "_");
        const programme = v(gi) || null;
        const normalizedProgramme = (programme || "").trim().toUpperCase();
        const isNovember = normalizedProgramme === "PGDME" || normalizedProgramme === "MPH" || normalizedProgramme.startsWith("HEC") || normalizedProgramme.includes("ALLIED HEALTH");
        const explicitYear = Number(v(iyi)), explicitMonthRaw = v(imi).toLowerCase();
        const monthNames: Record<string, number> = { february: 2, feb: 2, april: 4, apr: 4, august: 8, aug: 8, november: 11, nov: 11 };
        const explicitMonth = Number(explicitMonthRaw) || monthNames[explicitMonthRaw] || 0;
        const defaultYear = isNovember ? 2026 : 2027;
        const defaultMonth = isNovember ? 11 : 2;
        const intakeYear = explicitYear >= 2020 && explicitYear <= 2100 ? explicitYear : programme ? defaultYear : null;
        const intakeMonth = [2, 4, 8, 11].includes(explicitMonth) ? explicitMonth : programme ? defaultMonth : null;
        if (!intakeYear || !intakeMonth) { invalid++; return; }
        candidates.push({ name, phone, email: email || null, ciu_number: v(ci) || null, product_service: programme, intake_year: intakeYear, intake_month: intakeMonth, original_intake_year: intakeYear, original_intake_month: intakeMonth, status: csvLeadStatusMap[raw] || "new", follow_up_status: raw ? raw.replace(/_/g, " ") : "Pending", next_follow_up_at: null, assigned_to: null });
      });
      if (!candidates.length) throw new Error("No valid leads found. Name and Phone are required.");

      // Read every lead page visible under the current user's access policies; do not stop at the first 5,000.
      const existing: Lead[] = [];
      const pageSize = 1000;
      for (let offset = 0; ; offset += pageSize) {
        const { data: existingRows, error: existingError } = await supabase
          .from("leads")
          .select("id,ciu_number,name,phone,email,product_service,status,follow_up_status,next_follow_up_at,assigned_to,created_at,intake_year,intake_month,original_intake_year,original_intake_month")
          .order("created_at", { ascending: false })
          .range(offset, offset + pageSize - 1);
        if (existingError) throw existingError;
        const batch = (existingRows || []) as Lead[];
        existing.push(...batch);
        if (batch.length < pageSize) break;
      }
      // Imports may only be assigned to active salespeople. Enforce the 400-lead cap separately for each intake.
      const { data: activeSalespeople, error: activeSalespeopleError } = await supabase
        .from("profiles")
        .select("id, full_name")
        .eq("role", "salesperson")
        .eq("is_active", true)
        .order("full_name", { ascending: true });
      if (activeSalespeopleError) throw activeSalespeopleError;
      if (!activeSalespeople?.length) throw new Error("No active salesperson is available to receive imported leads.");
      const eligibleSalespeople = currentRole === "salesperson"
        ? activeSalespeople.filter((person) => person.id === currentUserId)
        : activeSalespeople;
      if (!eligibleSalespeople.length) {
        throw new Error("Your account is not an active salesperson. Ask an administrator to assign this upload.");
      }
      const assignmentCounts = new Map<string, number>();
      const intakeKey = (year: unknown, month: unknown) => String(year || "") + "-" + String(month || "");
      const assignmentKey = (personId: string, year: unknown, month: unknown) => personId + ":" + intakeKey(year, month);
      eligibleSalespeople.forEach((person) => {
        existing.forEach((lead) => {
          if (lead.assigned_to === person.id && lead.intake_year && lead.intake_month) {
            const key = assignmentKey(person.id, lead.intake_year, lead.intake_month);
            assignmentCounts.set(key, (assignmentCounts.get(key) || 0) + 1);
          }
        });
      });
      // Fail before saving anything if any intake has insufficient eligible capacity.
      const plannedCounts = new Map(assignmentCounts);
      for (const candidate of candidates) {
        if (!candidate.intake_year || !candidate.intake_month) {
          throw new Error("Every imported lead must have an intake year and month. Add Intake Year and Intake Month columns, or include a programme that can be mapped to an intake.");
        }
        const eligible = eligibleSalespeople
          .map((person) => ({ person, count: plannedCounts.get(assignmentKey(person.id, candidate.intake_year, candidate.intake_month)) || 0 }))
          .filter((item) => item.count < 400)
          .sort((a, b) => a.count - b.count || String(a.person.full_name || "").localeCompare(String(b.person.full_name || "")));
        if (!eligible.length) {
          throw new Error("The upload cannot be assigned safely: all active salespeople are at the 400-lead limit for intake " + candidate.intake_month + "/" + candidate.intake_year + ". Reduce the upload or activate more sales capacity, then try again.");
        }
        const selected = eligible[0].person;
        candidate.assigned_to = selected.id;
        plannedCounts.set(assignmentKey(selected.id, candidate.intake_year, candidate.intake_month), eligible[0].count + 1);
      }
      const normalize = (value: unknown) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
      const digits = (value: unknown) => String(value || "").replace(/\D/g, "");
      const normalizedEmail = (value: unknown) => normalize(value);
      const isMatch = (lead: Record<string, any>, candidate: Record<string, any>) => {
        const sameName = normalize(lead.name) && normalize(lead.name) === normalize(candidate.name);
        const samePhone = digits(lead.phone) && digits(lead.phone) === digits(candidate.phone);
        const sameEmail = normalizedEmail(lead.email) && normalizedEmail(lead.email) === normalizedEmail(candidate.email);
        const sameCiu = normalize(lead.ciu_number) && normalize(lead.ciu_number) === normalize(candidate.ciu_number);
        return Boolean(sameName || samePhone || sameEmail || sameCiu);
      };
      const reviewItems: LeadCsvReviewItem[] = candidates.map((candidate, index) => {
        const existingMatch = existing.find((lead) => isMatch(lead as unknown as Record<string, any>, candidate));
        if (existingMatch) return { candidate, match: existingMatch, decision: "skip", matchSource: "existing" };
        const earlierIndex = candidates.slice(0, index).findIndex((earlier) => isMatch(earlier, candidate));
        if (earlierIndex >= 0) {
          const uploadMatch = { ...candidates[earlierIndex], id: "__csv_row_" + (earlierIndex + 2) } as unknown as Lead;
          return { candidate, match: uploadMatch, decision: "merge", matchSource: "upload", matchIndex: earlierIndex };
        }
        return { candidate, match: null, decision: "skip" };
      });
      setCsvInvalidCount(invalid);
      setCsvReviewItems(reviewItems);
      if (reviewItems.some((item) => item.match)) {
        setShowCsvReview(true);
        setCsvSummary("");
      } else {
        await finishLeadCsvImport(reviewItems, invalid);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV import failed.");
    } finally {
      setUploadingCsv(false);
    }
  }

  async function ensureImportedLeadHasTask(lead: { id: string; name: string | null; assigned_to: string | null; intake_year: number | null; intake_month: number | null; status: string | null; follow_up_status: string | null }) {
    const normalizedStatus = String(lead.status || "").toLowerCase();
    const normalizedFollowUp = String(lead.follow_up_status || "").toLowerCase().trim();
    const confirmedEnrollmentStages = ["applied", "admitted", "application submitted", "enrolled", "paid application fee", "acceptance fee paid"];
    if (normalizedStatus === "converted" && confirmedEnrollmentStages.includes(normalizedFollowUp)) return;
    const { data: activeTasks, error: taskLookupError } = await supabase
      .from("tasks")
      .select("id")
      .eq("lead_id", lead.id)
      .eq("status", "pending")
      .is("partnership_mou_id", null)
      .is("partnership_mou_review_id", null)
      .limit(1);
    if (taskLookupError) throw new Error("Lead saved, but its active task could not be checked: " + taskLookupError.message);
    if (activeTasks?.length) return;
    const { error: taskError } = await supabase.from("tasks").insert({
      title: "Follow up with " + (lead.name || "Student"),
      description: "Follow up on this imported lead. Verify contact details and current interest, then update the lead record after contact. Do not change recruitment stage unless confirmed.",
      task_type: "call",
      lead_id: lead.id,
      assigned_to: lead.assigned_to,
      due_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      status: "pending",
      priority: "medium",
      intake_year: lead.intake_year,
      intake_month: lead.intake_month,
      created_by: currentUserId || null,
    });
    if (taskError) throw new Error("Lead saved, but its follow-up task could not be created: " + taskError.message);
  }

  async function finishLeadCsvImport(items: LeadCsvReviewItem[], invalid = csvInvalidCount) {
    setConfirmingCsv(true);
    setError("");
    try {
      let merged = 0;
      let inserted = 0;
      let skipped = 0;
      let mergedFromUpload = 0;
      // Consolidate only the CSV rows the user explicitly chose to merge.
      items.forEach((item) => {
        if (item.matchSource === "upload" && item.decision === "merge" && typeof item.matchIndex === "number") {
          const target = items[item.matchIndex]?.candidate;
          if (target) {
            Object.keys(item.candidate).forEach((field) => {
              const oldValue = target[field];
              const newValue = item.candidate[field];
              if ((oldValue === null || oldValue === undefined || String(oldValue).trim() === "") && newValue !== null && newValue !== undefined && String(newValue).trim() !== "") target[field] = newValue;
            });
            mergedFromUpload++;
          }
        }
      });
      for (const item of items) {
        if (item.matchSource === "upload") {
          if (item.decision === "skip") skipped++;
          continue;
        }
        if (item.match && item.decision === "skip") {
          skipped++;
          continue;
        }
        if (item.match && item.decision === "merge") {
          const old = item.match;
          const incoming = item.candidate;
          // Merge conservatively: retain existing values and fill only fields that are blank.
          const updates: Record<string, any> = {};
          const fields = ["name", "phone", "email", "ciu_number", "product_service", "intake_year", "intake_month", "original_intake_year", "original_intake_month"] as const;
          fields.forEach((field) => {
            const oldValue = (old as any)[field];
            const newValue = incoming[field];
            if ((oldValue === null || oldValue === undefined || String(oldValue).trim() === "") && newValue !== null && newValue !== undefined && String(newValue).trim() !== "") updates[field] = newValue;
          });
          if (Object.keys(updates).length) {
            const { error: updateError } = await supabase.from("leads").update(updates).eq("id", old.id);
            if (updateError) throw updateError;
          }
          await ensureImportedLeadHasTask({
            id: old.id,
            name: old.name || incoming.name || null,
            assigned_to: old.assigned_to || incoming.assigned_to || null,
            intake_year: old.intake_year || incoming.intake_year || null,
            intake_month: old.intake_month || incoming.intake_month || null,
            status: old.status || null,
            follow_up_status: old.follow_up_status || incoming.follow_up_status || null,
          });
          merged++;
        } else {
          const { data: createdLead, error: insertError } = await supabase
            .from("leads")
            .insert(item.candidate)
            .select("id,name,assigned_to,intake_year,intake_month,status,follow_up_status")
            .single();
          if (insertError?.code === "23505") {
            skipped++;
            console.warn("Skipped duplicate lead during CSV import:", item.candidate.name, insertError.message);
            continue;
          }
          if (insertError) throw new Error("Could not import lead \"" + String(item.candidate.name || "Unnamed") + "\": " + insertError.message + (insertError.code ? " (code " + insertError.code + ")" : ""));
          inserted++;
          await ensureImportedLeadHasTask(createdLead);
        }
      }
      setShowCsvReview(false);
      setCsvReviewItems([]);
      setCsvInvalidCount(0);
      await loadLeads();
      setCsvSummary("Import complete: " + inserted + " new lead(s), " + merged + " existing record(s) updated only where fields were blank, " + mergedFromUpload + " duplicate CSV row(s) merged into an earlier row, " + skipped + " duplicate(s) skipped, and " + invalid + " invalid row(s) skipped. Existing lead records were not deleted.");
    } catch (err) {
      console.error("Leads CSV import failed:", err);
      setError(err instanceof Error ? "CSV import failed: " + err.message : "CSV import failed. Please check the file and try again.");
    } finally {
      setConfirmingCsv(false);
    }
  }

  async function handleBulkIntakeChange() {
    // Bulk changes are limited to records currently visible under the active intake/search/status filters.
    const selected = filteredLeads.filter((lead) => selectedLeadIds.includes(lead.id));
    if (!selected.length) { alert("Select at least one lead first."); return; }
    const nextYear = Number(bulkIntakeYear), nextMonth = Number(bulkIntakeMonth);
    const changed = selected.filter((lead) => lead.intake_year !== nextYear || lead.intake_month !== nextMonth);
    if (!changed.length) { alert("All selected leads are already assigned to that intake."); return; }
    const destination = new Date(nextYear, nextMonth - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    if (!window.confirm(`Move ${changed.length} selected lead(s) to ${destination}? An intake-transfer history entry will be recorded for each lead.`)) return;
    setSavingBulkIntake(true); setError("");
    const succeeded = new Map<string, Lead>(); const failures: string[] = [];
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Please sign in again.");
      for (const lead of changed) {
        const { error: transferError } = await supabase.rpc("move_lead_to_intake", { p_lead_id: lead.id, p_new_intake_year: nextYear, p_new_intake_month: nextMonth, p_reason: bulkIntakeReason.trim() || null });
        if (transferError) { failures.push(`${lead.name || lead.phone || lead.id}: ${transferError.message}`); continue; }
        succeeded.set(lead.id, { ...lead, intake_year: nextYear, intake_month: nextMonth, original_intake_year: lead.original_intake_year ?? lead.intake_year ?? nextYear, original_intake_month: lead.original_intake_month ?? lead.intake_month ?? nextMonth });
      }
      if (succeeded.size) {
        setLeads((current) => current.map((lead) => succeeded.get(lead.id) || lead));
        setSelectedLead((current) => current && succeeded.has(current.id) ? succeeded.get(current.id)! : current);
        setSelectedLeadIds((current) => current.filter((id) => !succeeded.has(id)));
      }
      setBulkIntakeReason("");
      if (failures.length) setError(`Moved ${succeeded.size} lead(s); ${failures.length} failed. Failed records were left unchanged. First error: ${failures[0]}`);
      else alert(`Successfully moved ${succeeded.size} lead(s) to ${destination}.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update selected lead intakes."); }
    finally { setSavingBulkIntake(false); }
  }

  function handleView(
    lead: Lead
  ) {
    setSelectedLead(lead);
    setShowViewModal(true);
  }

  function getLeadProgress(lead: Lead) {
    const outcome = (lead.follow_up_status || "").trim().toLowerCase().replace(/[_-]+/g, " ");
    const hasFollowUp = Boolean(outcome && outcome !== "pending");
    return [
      { label: "Lead captured", done: true },
      { label: "Contact outcome recorded", done: hasFollowUp },
      { label: "Follow-up scheduled", done: Boolean(lead.next_follow_up_at) },
    ];
  }

  async function openHistory(
    lead: Lead
  ) {
    if (
      currentRole ===
        "salesperson" &&
      lead.assigned_to !==
        currentUserId
    ) {
      alert(
        "You can only view history for leads assigned to you."
      );
      return;
    }

    setHistoryLead(lead);
    setActivities([]);
    setShowHistoryModal(true);
    setLoadingHistory(true);

    try {
      const {
        data,
        error,
      } = await supabase
        .from("activities")
        .select(`
          id,
          lead_id,
          type,
          subject,
          description,
          activity_at,
          created_by
        `)
        .eq(
          "lead_id",
          lead.id
        )
        .order(
          "activity_at",
          {
            ascending: false,
          }
        );

      if (error) {
        throw error;
      }

      setActivities(
        (data || []) as Activity[]
      );
    } catch (err) {
      console.error(
        "History error:",
        err
      );

      alert(
        err instanceof Error
          ? err.message
          : "Failed to load communication history."
      );
    } finally {
      setLoadingHistory(false);
    }
  }

  async function qualifyLead(
    lead: Lead
  ) {
    if (
      currentRole ===
        "salesperson" &&
      lead.assigned_to !==
        currentUserId
    ) {
      alert(
        "You can only qualify leads assigned to you."
      );
      return;
    }

    if (
      !lead.organization_id
    ) {
      alert(
        "This lead does not have an organization ID. The Pipeline opportunity cannot be created yet."
      );
      return;
    }

    setQualifyingLeadId(
      lead.id
    );

    setError("");

    try {
      const {
        data: stages,
        error:
          stageError,
      } = await supabase
        .from("pipeline_stages")
        .select(
          "id, name, probability"
        )
        .order(
          "position",
          {
            ascending: true,
          }
        );

      if (stageError) {
        throw stageError;
      }

      const interestedStage =
        (stages || []).find(
          (stage) =>
            stage.name
              .trim()
              .toLowerCase() ===
            "interested"
        );

      if (
        !interestedStage
      ) {
        throw new Error(
          'The "Interested" Pipeline stage could not be found.'
        );
      }

      const {
        data:
          existingOpportunity,
        error:
          opportunityLookupError,
      } = await supabase
        .from("opportunities")
        .select(
          "id, stage_id, status"
        )
        .eq(
          "lead_id",
          lead.id
        )
        .maybeSingle();

      if (
        opportunityLookupError
      ) {
        throw opportunityLookupError;
      }

      if (
        existingOpportunity
      ) {
        const {
          error:
            opportunityUpdateError,
        } = await supabase
          .from("opportunities")
          .update({
            stage_id:
              interestedStage.id,

            probability:
              Number(
                interestedStage.probability ||
                  0
              ),

            status:
              "open",

            updated_at:
              new Date().toISOString(),
          })
          .eq(
            "id",
            existingOpportunity.id
          );

        if (
          opportunityUpdateError
        ) {
          throw opportunityUpdateError;
        }
      } else {
        const {
          error:
            opportunityCreateError,
        } = await supabase
          .from("opportunities")
          .insert({
            lead_id:
              lead.id,

            organization_id:
              lead.organization_id,

            contact_id:
              lead.contact_id ||
              null,

            title:
              lead.name ||
              "Unnamed Lead",

            value: 0,

            currency:
              "UGX",

            stage_id:
              interestedStage.id,

            status:
              "open",

            probability:
              Number(
                interestedStage.probability ||
                  0
              ),

            assigned_to:
              lead.assigned_to,

            notes:
              "Qualified from Leads and moved into the Pipeline at Interested stage.",
          });

        if (
          opportunityCreateError
        ) {
          throw opportunityCreateError;
        }
      }

      const {
        error:
          leadUpdateError,
      } = await supabase
        .from("leads")
        .update({
          status:
            "qualified",

          follow_up_status:
            "Moved to Pipeline",

          next_follow_up_at:
            null,

          updated_at:
            new Date().toISOString(),
        })
        .eq(
          "id",
          lead.id
        );

      if (leadUpdateError) {
        throw leadUpdateError;
      }

      await loadLeads();

      alert(
        `${lead.name || "Lead"} has been qualified and moved to the Interested stage in Pipeline.`
      );
    } catch (err) {
      console.error(
        "Qualify lead error:",
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : "The lead could not be moved to Pipeline."
      );
    } finally {
      setQualifyingLeadId(
        null
      );
    }
  }

  return (
    <div className="ciu-page">
      <div className="ciu-page-inner">

        {/* HEADER */}
        <div className="ciu-hero leads-hero">
          <div className="leads-hero-copy">
            <div className="leads-eyebrow">Prospecting</div>
            <h1>{currentRole === "salesperson" ? "My Leads" : "Leads"}</h1>
            <p>Manage prospects, record interest and qualify students for the admissions pipeline.</p>
          </div>
          <div className="leads-hero-actions">
            <label className="ciu-btn-light leads-action-button" style={{ cursor: uploadingCsv ? "wait" : "pointer", opacity: uploadingCsv ? 0.65 : 1 }}>
              {uploadingCsv ? "Uploading CSV…" : "↑ Upload CSV"}
              <input type="file" accept=".csv,text/csv" disabled={uploadingCsv} style={{ display: "none" }} onChange={(event) => { const file = event.target.files?.[0]; void handleLeadCsvUpload(file); event.currentTarget.value = ""; }} />
            </label>
            <a className="ciu-btn-light leads-action-button" href="data:text/csv;charset=utf-8,Name%2CPhone%2CEmail%2CCIU%20Number%2CProgramme%2CStatus%2CIntake%20Year%2CIntake%20Month%0AExample%20Student%2C256700000000%2Cstudent%40example.com%2CCIU12345%2CBachelor%20of%20Business%2Cnew%2C2027%2C2" download="ciu-leads-template.csv">Download CSV template</a>
            <button type="button" onClick={() => { if (selectedIntake !== "unassigned" && selectedIntake !== "all") { const [year, month] = selectedIntake.split("-"); setNewLead((current) => ({ ...current, intake_year: current.intake_year || year, intake_month: current.intake_month || month })); } setShowAddLead(true); }} className="ciu-btn leads-action-button leads-add-button">+ Add New Lead</button>
            <button type="button" onClick={loadLeads} className="ciu-btn-light leads-action-button" disabled={loading}>{loading ? "Refreshing..." : "↻ Refresh"}</button>
          </div>
          {csvSummary && <p role="status" style={{ marginTop: 10, color: "#166534", fontSize: 13 }}>{csvSummary}</p>}

          {showCsvReview && (
            <div role="presentation" style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(15,23,42,.58)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
              <section role="dialog" aria-modal="true" aria-labelledby="lead-csv-review-title" style={{ width: "min(100%, 980px)", maxHeight: "90vh", overflow: "auto", background: "#fff", borderRadius: 16, padding: 22, boxShadow: "0 24px 80px rgba(0,0,0,.25)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start" }}>
                  <div>
                    <h2 id="lead-csv-review-title" style={{ margin: 0, color: "#075442", fontSize: 21 }}>Review possible duplicate leads</h2>
                    <p style={{ margin: "7px 0 0", color: "#52635b", fontSize: 13 }}>We found records with the same name, phone, email or CIU number. Merge to fill blank fields in the existing record, or skip the duplicate. Duplicate records cannot be imported separately. Nothing is saved until you confirm.</p>
                  </div>
                  <button type="button" disabled={confirmingCsv} onClick={() => setShowCsvReview(false)} style={{ border: "1px solid #d6e2da", borderRadius: 8, padding: "7px 11px", background: "#fff", color: "#334155" }}>Close</button>
                </div>
                <div style={{ marginTop: 16, border: "1px solid #e0e8e2", borderRadius: 10, overflow: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, minWidth: 700 }}>
                    <thead><tr style={{ background: "#f3f8f4", textAlign: "left" }}>
                      {["Uploaded record", "Possible existing match", "Decision"].map((heading) => <th key={heading} style={{ padding: 11, borderBottom: "1px solid #dce7df" }}>{heading}</th>)}
                    </tr></thead>
                    <tbody>
                      {csvReviewItems.map((item, index) => (
                        <tr key={index} style={{ borderBottom: "1px solid #edf1ee" }}>
                          <td style={{ padding: 11, verticalAlign: "top" }}>
                            <strong>{item.candidate.name}</strong><br />{item.candidate.phone}<br />{item.candidate.email || "No email"}<br />{item.candidate.ciu_number || "No CIU number"}<br /><span style={{ color: "#64748b" }}>{item.candidate.product_service || "No programme"}</span>
                          </td>
                          <td style={{ padding: 11, verticalAlign: "top" }}>
                            {item.match ? <><strong>{item.match.name}</strong><br />{item.match.phone || "No phone"}<br />{item.match.email || "No email"}<br />{item.match.ciu_number || "No CIU number"}<br /><span style={{ color: "#64748b" }}>{item.match.product_service || "No programme"}</span></> : <span style={{ color: "#64748b" }}>No match found — will be added as new</span>}
                          </td>
                          <td style={{ padding: 11, verticalAlign: "top", minWidth: 165 }}>
                            {item.match ? <div style={{ display: "grid", gap: 8 }}>
                              <label style={{ display: "flex", alignItems: "center", gap: 7 }}><input type="radio" name={"lead-csv-decision-" + index} checked={item.decision === "merge"} onChange={() => setCsvReviewItems((current) => current.map((row, i) => i === index ? { ...row, decision: "merge" } : row))} /> Merge (fill blank fields)</label>
                              <label style={{ display: "flex", alignItems: "center", gap: 7 }}><input type="radio" name={"lead-csv-decision-" + index} checked={item.decision === "skip"} onChange={() => setCsvReviewItems((current) => current.map((row, i) => i === index ? { ...row, decision: "skip" } : row))} /> Skip duplicate</label>
                            </div> : <span style={{ color: "#15803d", fontWeight: 600 }}>New lead</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 16 }}>
                  <p style={{ margin: 0, fontSize: 12, color: "#64748b" }}>{csvReviewItems.length} valid row(s) ready for review. Merge fills blank fields only. Skip duplicate avoids creating a record the database would reject.</p>
                  <div style={{ display: "flex", gap: 9 }}>
                    <button type="button" disabled={confirmingCsv} onClick={() => setShowCsvReview(false)} style={{ border: "1px solid #cbd5e1", borderRadius: 8, padding: "10px 14px", background: "#fff", color: "#334155" }}>Cancel</button>
                    <button type="button" disabled={confirmingCsv} onClick={() => void finishLeadCsvImport(csvReviewItems)} style={{ border: 0, borderRadius: 8, padding: "10px 16px", background: "#00695c", color: "#fff", fontWeight: 700, opacity: confirmingCsv ? .65 : 1 }}>{confirmingCsv ? "Processing…" : "Confirm import choices"}</button>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>

        <section className="leads-intake-bar">
          <div>
            <strong>Recruitment intake</strong>
            <p>Showing leads assigned to the selected intake.</p>
          </div>
          <select aria-label="Recruitment intake" value={selectedIntake} onChange={(event) => setSelectedIntake(event.target.value)} style={{ ...inputStyle, width: "auto", minWidth: 190 }}>
            <option value="all">All Intakes</option><option value="unassigned">Needs intake assignment</option>
            {intakeOptions.map((intake) => <option key={intake.value} value={intake.value}>{intake.label}</option>)}
          </select>
        </section>

        {/* LEAD OUTCOME BREAKDOWN */}
        <section aria-labelledby="lead-outcome-heading" className="lead-outcomes-panel">
          <div className="lead-outcomes-heading">
            <div>
              <h2 id="lead-outcome-heading">Recruitment progress</h2>
              <p>Select a stage to filter the lead records below.</p>
            </div>
            <button type="button" onClick={() => setOutcomeFilter("")} aria-pressed={!outcomeFilter} className={`lead-outcomes-total ${!outcomeFilter ? "lead-outcomes-total-active" : ""}`}>{leadOutcomeBreakdown.total.toLocaleString()} leads</button>
          </div>
          <div className="lead-outcomes-primary">
            {leadOutcomeBreakdown.items.filter((item) => [
              "Pending",
              "Interested",
              "Follow up later",
              "Not interested",
              "Financial issues",
              "Lost Leads",
              "Dropped",
              "Admitted",
              "Applied",
              "Application Submitted",
              "Paid Application Fee",
              "Acceptance Fee Paid",
              "Enrolled",
            ].includes(item.label)).map((item) => {
              const active = outcomeFilter === item.label;
              return (
                <button key={item.label} type="button" onClick={() => setOutcomeFilter(active ? "" : item.label)} aria-pressed={active} aria-label={`Filter to ${item.count} leads with outcome ${item.label}`} className={`lead-outcome-chip ${active ? "lead-outcome-chip-active" : ""}`}>
                  <span>{item.label}</span><strong>{item.count.toLocaleString()}</strong>
                </button>
              );
            })}
          </div>
        </section>

        {/* ERROR */}
        {error && (
          <div
            style={{
              marginTop: 16,
              padding: 13,
              borderRadius: 9,
              background: "#fff1f2",
              border:
                "1px solid #fecdd3",
              color: "#be123c",
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {/* FILTERS */}
        <div
          className="ciu-card"
          style={{
            marginTop: 18,
          }}
        >
          <div className="ciu-card-head">
            <div>
              <strong>
                Lead Records
              </strong>

              <span>
                Search, filter and manage
                your prospect records.
              </span>
            </div>

          </div>

          <div
            style={{
              padding: 18,
              display: "grid",
              gridTemplateColumns:
                "minmax(240px, 2fr) minmax(180px, 1fr) minmax(180px, 1fr)",
              gap: 12,
            }}
            className="ciu-lead-filters"
          >
            <div>
              <label
                style={labelStyle}
              >
                Search Leads
              </label>

              <input
                type="text"
                value={search}
                onChange={(event) =>
                  setSearch(
                    event.target.value
                  )
                }
                placeholder="Search name, CIU number, phone, email..."
                style={inputStyle}
              />
            </div>

            <div>
              <label
                style={labelStyle}
              >
                Status
              </label>

              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(
                    event.target.value
                  )
                }
                style={inputStyle}
              >
                <option value="All">
                  All statuses
                </option>

                {displayStatuses.map(
                  (status) => (
                    <option
                      key={status}
                      value={status}
                    >
                      {status}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label
                style={labelStyle}
              >
                Programme
              </label>

              <select
                value={programFilter}
                onChange={(event) =>
                  setProgramFilter(
                    event.target.value
                  )
                }
                style={inputStyle}
              >
                <option value="All">
                  All programmes
                </option>

                {programs.map(
                  (program) => (
                    <option
                      key={program}
                      value={program}
                    >
                      {program}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>
        </div>

        {/* LEADS TABLE */}
        <div
          className="ciu-card"
          style={{
            marginTop: 18,
          }}
        >
          <div className="ciu-card-head">
            <div>
              <strong>
                Lead register
              </strong>

              <span>
                Showing {filteredLeads.length.toLocaleString()} matching records{selectedIntake !== "all" ? " · " + (selectedIntake === "unassigned" ? "Needs intake assignment" : intakeOptions.find((intake) => intake.value === selectedIntake)?.label || "Selected intake") : ""}
              </span>
            </div>
          </div>

          <div style={{ padding: "14px 18px", borderBottom: "1px solid #e2ebe5", display: "flex", flexWrap: "wrap", alignItems: "end", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, paddingBottom: 9 }}>
              <input type="checkbox" aria-label="Select all filtered leads" checked={filteredLeads.length > 0 && filteredLeads.every((lead) => selectedLeadIds.includes(lead.id))} onChange={(event) => setSelectedLeadIds((current) => event.target.checked ? Array.from(new Set([...current, ...filteredLeads.map((lead) => lead.id)])) : current.filter((id) => !filteredLeads.some((lead) => lead.id === id)))} />
              <span style={{ fontSize: 13, color: "#36564e" }}>Select all {filteredLeads.length} shown</span>
            </div>
            <div style={{ minWidth: 190, flex: "0 1 210px" }}><label style={labelStyle}>Move selected to intake</label>
              <select aria-label="Bulk destination intake" value={`${bulkIntakeYear}-${bulkIntakeMonth}`} onChange={(event) => { const [year, month] = event.target.value.split("-"); setBulkIntakeYear(year); setBulkIntakeMonth(month); }} style={inputStyle}>
                {intakeOptions.map((intake) => <option key={intake.value} value={intake.value}>{intake.label}</option>)}
              </select>
            </div>
            <div style={{ minWidth: 190, flex: "1 1 240px" }}><label style={labelStyle}>Reason (optional)</label><input value={bulkIntakeReason} onChange={(event) => setBulkIntakeReason(event.target.value)} placeholder="e.g. intake correction" style={inputStyle} /></div>
            <button type="button" className="ciu-btn" disabled={savingBulkIntake || !filteredLeads.some((lead) => selectedLeadIds.includes(lead.id))} onClick={() => void handleBulkIntakeChange()} style={{ minHeight: 40, opacity: savingBulkIntake || !filteredLeads.some((lead) => selectedLeadIds.includes(lead.id)) ? 0.6 : 1 }}>{savingBulkIntake ? "Updating selected leads…" : `Change intake (${filteredLeads.filter((lead) => selectedLeadIds.includes(lead.id)).length})`}</button>
            {selectedLeadIds.length > 0 && <button type="button" className="ciu-btn-light" disabled={savingBulkIntake} onClick={() => setSelectedLeadIds([])} style={{ minHeight: 40 }}>Clear selection</button>}
          </div>
          {loading ? (
            <div
              style={{
                padding: 60,
                textAlign: "center",
                color: "#6b7f78",
              }}
            >
              Loading leads...
            </div>
          ) : filteredLeads.length ===
            0 ? (
            <div
              style={{
                padding: 60,
                textAlign: "center",
                color: "#6b7f78",
              }}
            >
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  color: "#36564e",
                  marginBottom: 6,
                }}
              >
                No leads found
              </div>

              <div
                style={{
                  fontSize: 13,
                }}
              >
                Try changing your search
                or filters.
              </div>
            </div>
          ) : (
            <div
              className="ciu-table-scroll"
              style={{
                maxHeight:
                  "calc(100vh - 330px)",
                minHeight: 320,
                overflowY: "auto",
                overflowX: "auto",
              }}
            >
              <table
                className="ciu-report-table"
                style={{
                  minWidth: 1510,
                }}
              >
                <thead
                  style={{
                    position: "sticky",
                    top: 0,
                    zIndex: 5,
                  }}
                >
                  <tr>
                    <th><span className="sr-only">Select</span></th>
                    <th>
                      CIU NUMBER
                    </th>

                    <th>
                      FULL NAMES
                    </th>

                    <th>
                      TELEPHONE NUMBER
                    </th>

                    <th>
                      EMAIL
                    </th>

                    <th>
                      PROGRAMME
                    </th>

                    <th>
                      SCHOOL
                    </th>

                    <th>
                      LEAD STATUS
                    </th>

                    <th>
                      ASSIGNED TO
                    </th>

                    <th>
                      NEXT FOLLOW-UP
                    </th>

                    <th>
                      CREATED
                    </th>

                    <th>
                      ACTIONS
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filteredLeads.map(
                    (lead) => {
                      const displayStatus =
                        getDisplayStatus(
                          lead.status
                        );

                      return (
                        <tr
                          key={
                            lead.id
                          }
                        >
                          <td><input type="checkbox" aria-label={`Select ${lead.name || "lead"}`} checked={selectedLeadIds.includes(lead.id)} onChange={(event) => setSelectedLeadIds((current) => event.target.checked ? [...current, lead.id] : current.filter((id) => id !== lead.id))} /></td>
                          <td>
                            {lead.ciu_number ||
                              "—"}
                          </td>

                          <td>
                            <div
                              style={{
                                fontWeight:
                                  750,
                                color:
                                  "#17322c",
                              }}
                            >
                              {lead.name ||
                                "Unnamed Lead"}
                            </div>
                          </td>

                          <td>
                            {lead.phone ||
                              "—"}
                          </td>

                          <td>
                            {lead.email ||
                              "—"}
                          </td>

                          <td>
                            {lead.product_service ||
                              "—"}
                          </td>

                          <td>
                            {schools.find((school) => school.id === lead.school_id)?.school_name || "—"}
                          </td>

                          <td>
                            <StatusBadge
                              status={
                                displayStatus
                              }
                            />
                          </td>

                          <td>
                            {lead.assigned_to ? (salespersonNames[lead.assigned_to] || "Assigned staff") : "Unassigned"}
                          </td>

                          <td>
                            {formatDateTime(lead.next_follow_up_at)}
                          </td>

                          <td>
                            {formatDate(
                              lead.created_at
                            )}
                          </td>

                          {/* ACTIONS — VIEW ONLY */}
                          <td>
                            <div
                              style={{
                                display:
                                  "flex",
                                alignItems:
                                  "center",
                                gap: 8,
                              }}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  handleView(
                                    lead
                                  )
                                }
                                className="ciu-btn-light"
                                style={{
                                  padding:
                                    "8px 14px",
                                  fontSize: 12,
                                  fontWeight:
                                    800,
                                }}
                              >
                                View
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* VIEW LEAD MODAL */}
        {showViewModal &&
          selectedLead && (
            <ModalOverlay
              onClose={() =>
                setShowViewModal(
                  false
                )
              }
            >
              <div
                style={{
                  width: "100%",
                  maxWidth: 620,
                  maxHeight: "90vh",
                  overflowY: "auto",
                  background: "#ffffff",
                  borderRadius: 16,
                  padding: 24,
                  boxShadow:
                    "0 25px 60px rgba(15, 23, 42, 0.25)",
                }}
              >
                <ModalHeader
                  title="Lead Details"
                  subtitle="Prospect information"
                  onClose={() =>
                    setShowViewModal(
                      false
                    )
                  }
                />

                {/* LEAD ACTIONS */}
                <div
                  style={{
                    marginTop: 24,
                    paddingTop: 20,
                    borderTop:
                      "1px solid #e5eeea",
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 850,
                      color: "#6b7f78",
                      textTransform:
                        "uppercase",
                      letterSpacing:
                        "0.05em",
                      marginBottom: 10,
                    }}
                  >
                    Lead Actions
                  </div>

                  <div
                    style={{
                      display:
                        "flex",
                      gap: 10,
                      flexWrap:
                        "wrap",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowViewModal(
                          false
                        );

                        openHistory(
                          selectedLead
                        );
                      }}
                      className="ciu-btn-light"
                      style={{
                        minHeight: 42,
                        padding:
                          "10px 16px",
                      }}
                    >
                      View History
                    </button>

                    {statusIsQualified(
                      selectedLead.status
                    ) &&
                      !statusIsClosed(
                        selectedLead.status
                      ) && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowViewModal(
                              false
                            );

                            qualifyLead(
                              selectedLead
                            );
                          }}
                          disabled={
                            qualifyingLeadId ===
                            selectedLead.id
                          }
                          className="ciu-btn"
                          style={{
                            minHeight: 42,
                            padding:
                              "10px 16px",
                            visibility:
                              "visible",
                            opacity: 1,
                          }}
                        >
                          {qualifyingLeadId ===
                          selectedLead.id
                            ? "Moving..."
                            : "Move to Pipeline"}
                        </button>
                      )}
                  </div>
                </div>

                {/* LEAD DETAILS */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(2, minmax(0, 1fr))",
                    gap: 14,
                    marginTop: 22,
                  }}
                  className="ciu-detail-grid"
                >
                  <DetailItem
                    label="CIU Number"
                    value={
                      selectedLead.ciu_number
                    }
                  />

                  <DetailItem
                    label="Full Name"
                    value={
                      selectedLead.name
                    }
                  />

                  <DetailItem
                    label="Telephone"
                    value={
                      selectedLead.phone
                    }
                  />

                  <DetailItem
                    label="Email"
                    value={
                      selectedLead.email
                    }
                  />

                  <DetailItem
                    label="Programme"
                    value={
                      selectedLead.product_service
                    }
                  />
                  <DetailItem
                    label="Original intake"
                    value={selectedLead.original_intake_month && selectedLead.original_intake_year ? `${({2:"February",4:"April",8:"August",11:"November"} as Record<number,string>)[selectedLead.original_intake_month]} ${selectedLead.original_intake_year}` : "Not recorded"}
                  />
                  <DetailItem
                    label="Current intake"
                    value={selectedLead.intake_month && selectedLead.intake_year ? `${({2:"February",4:"April",8:"August",11:"November"} as Record<number,string>)[selectedLead.intake_month]} ${selectedLead.intake_year}` : "Needs intake assignment"}
                  />

                  <DetailItem
                    label="Status"
                    value={getDisplayStatus(
                      selectedLead.status
                    )}
                  />

                  <DetailItem
                    label="Created"
                    value={formatDateTime(
                      selectedLead.created_at
                    )}
                  />

                  <DetailItem
                    label="Follow-up"
                    value="Managed from Tasks"
                  />
                </div>

                <section aria-label="Recruitment progress" style={{ marginTop: 18, padding: 14, border: "1px solid #dce9e0", borderRadius: 10, background: "#fbfdfb" }}>
                  <h3 style={{ margin: "0 0 5px", color: "#173b2b", fontSize: 14, fontWeight: 800 }}>Recruitment Progress</h3>
                  <p style={{ margin: "0 0 12px", color: "#64756d", fontSize: 12 }}>Based on this lead's saved status and follow-up outcome.</p>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(105px, 1fr))", gap: 8 }}>
                    {getLeadProgress(selectedLead).map((step, index) => (
                      <div key={step.label} style={{ border: `1px solid ${step.done ? "#b8dfc8" : "#e3e9e5"}`, borderRadius: 9, padding: "10px 9px", background: step.done ? "#eaf6ef" : "#fff", minWidth: 0 }}>
                        <div style={{ fontSize: 10, fontWeight: 850, color: step.done ? "#08704f" : "#819087", marginBottom: 5 }}>{step.done ? "✓ COMPLETE" : index === 1 && !step.done ? "NEXT ACTION" : "NOT RECORDED"}</div>
                        <div style={{ fontSize: 12, lineHeight: 1.3, fontWeight: 750, color: step.done ? "#174b37" : "#64756d" }}>{step.label}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <span style={{ fontSize: 12, color: "#52675c" }}>Saved follow-up outcome:</span>
                    <strong style={{ fontSize: 12, color: "#00695c" }}>{selectedLead.follow_up_status || "Pending / not recorded"}</strong>
                    <button type="button" onClick={() => { setShowViewModal(false); openHistory(selectedLead); }} className="ciu-btn-light" style={{ marginLeft: "auto", minHeight: 36, padding: "7px 11px" }}>View follow-up history</button>
                  </div>
                </section>

                <div style={{ marginTop: 18, padding: 14, border: "1px solid #dce9e0", borderRadius: 10, background: "#fbfdfb" }}>
                  <h3 style={{ margin: "0 0 10px", color: "#173b2b", fontSize: 14, fontWeight: 800 }}>Move lead to another intake</h3>
                  <div className="ciu-form-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div>
                      <label style={labelStyle}>New intake</label>
                      <select value={`${intakeDraftYear}-${intakeDraftMonth}`} onChange={(event) => { const [year, month] = event.target.value.split("-"); setIntakeDraftYear(year); setIntakeDraftMonth(month); }} style={inputStyle}>
                        {intakeOptions.map((intake) => <option key={intake.value} value={intake.value}>{intake.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={labelStyle}>Reason for transfer</label>
                      <input value={intakeChangeReason} onChange={(event) => setIntakeChangeReason(event.target.value)} placeholder="e.g. student deferred" style={inputStyle} />
                    </div>
                  </div>
                  <button type="button" disabled={savingIntake || !selectedLead} onClick={async () => {
                    if (!selectedLead) return;
                    const nextYear = Number(intakeDraftYear), nextMonth = Number(intakeDraftMonth);
                    if (selectedLead.intake_year === nextYear && selectedLead.intake_month === nextMonth) { alert("This lead is already assigned to that intake."); return; }
                    setSavingIntake(true);
                    try {
                      const { data: { user } } = await supabase.auth.getUser();
                      if (!user) throw new Error("Please sign in again.");
                      const { error: transferError } = await supabase.rpc("move_lead_to_intake", { p_lead_id: selectedLead.id, p_new_intake_year: nextYear, p_new_intake_month: nextMonth, p_reason: intakeChangeReason.trim() || null });
                      if (transferError) throw transferError;
                      const updatedLead = { ...selectedLead, intake_year: nextYear, intake_month: nextMonth, original_intake_year: selectedLead.original_intake_year ?? selectedLead.intake_year ?? nextYear, original_intake_month: selectedLead.original_intake_month ?? selectedLead.intake_month ?? nextMonth };
                      setSelectedLead(updatedLead);
                      setLeads((current) => current.map((lead) => lead.id === updatedLead.id ? updatedLead : lead));
                      setIntakeChangeReason("");
                      alert("Lead intake updated and transfer history recorded.");
                    } catch (e) {
                      alert(e instanceof Error ? e.message : "Could not update intake.");
                    } finally { setSavingIntake(false); }
                  }} style={{ marginTop: 12, border: 0, borderRadius: 8, background: "#00695c", color: "#fff", padding: "10px 14px", fontWeight: 800, cursor: "pointer", opacity: savingIntake ? .6 : 1 }}>
                    {savingIntake ? "Saving…" : "Save intake transfer"}
                  </button>
                </div>

                <div
                  style={{
                    marginTop: 22,
                    padding: 13,
                    borderRadius: 9,
                    background:
                      "#eaf5f2",
                    color: "#00695c",
                    fontSize: 13,
                  }}
                >
                  <strong>
                    CRM workflow:
                  </strong>{" "}
                  Lead prospecting is
                  handled here. Actual
                  calls, WhatsApp,
                  email follow-ups and
                  scheduled work are
                  managed from Tasks.
                </div>
              </div>
            </ModalOverlay>
          )}

        {/* HISTORY MODAL */}
        {showHistoryModal &&
          historyLead && (
            <ModalOverlay
              onClose={() =>
                setShowHistoryModal(
                  false
                )
              }
            >
              <div
                style={{
                  width: "100%",
                  maxWidth: 800,
                  maxHeight: "90vh",
                  overflowY: "auto",
                  background: "#ffffff",
                  borderRadius: 16,
                  padding: 24,
                  boxShadow:
                    "0 25px 60px rgba(15, 23, 42, 0.25)",
                }}
              >
                <ModalHeader
                  title="Communication History"
                  subtitle={
                    historyLead.name ||
                    "Lead"
                  }
                  onClose={() =>
                    setShowHistoryModal(
                      false
                    )
                  }
                />

                {loadingHistory ? (
                  <div
                    style={{
                      padding: 45,
                      textAlign:
                        "center",
                      color:
                        "#6b7f78",
                    }}
                  >
                    Loading
                    communication
                    history...
                  </div>
                ) : activities.length ===
                  0 ? (
                  <div
                    style={{
                      marginTop: 20,
                      padding: 40,
                      textAlign:
                        "center",
                      background:
                        "#f5f8f7",
                      borderRadius: 10,
                      color:
                        "#6b7f78",
                    }}
                  >
                    No communication
                    history has been
                    recorded for this
                    lead yet.
                  </div>
                ) : (
                  <div
                    style={{
                      display:
                        "grid",
                      gap: 12,
                      marginTop: 20,
                    }}
                  >
                    {activities.map(
                      (activity) => (
                        <div
                          key={
                            activity.id
                          }
                          style={{
                            border:
                              "1px solid #dfe9e5",
                            borderRadius:
                              12,
                            padding: 15,
                          }}
                        >
                          <div
                            style={{
                              display:
                                "flex",
                              justifyContent:
                                "space-between",
                              gap: 15,
                              flexWrap:
                                "wrap",
                              marginBottom:
                                8,
                            }}
                          >
                            <strong
                              style={{
                                color:
                                  "#17322c",
                              }}
                            >
                              {
                                activity.subject
                              }
                            </strong>

                            <span
                              style={{
                                color:
                                  "#6b7f78",
                                fontSize:
                                  12,
                              }}
                            >
                              {formatDateTime(
                                activity.activity_at
                              )}
                            </span>
                          </div>

                          {activity.description && (
                            <div
                              style={{
                                whiteSpace:
                                  "pre-wrap",
                                color:
                                  "#53665f",
                                fontSize:
                                  13,
                                lineHeight:
                                  1.6,
                              }}
                            >
                              {
                                activity.description
                              }
                            </div>
                          )}
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            </ModalOverlay>
          )}

        {/* ADD LEAD MODAL */}
        {showAddLead && (
          <ModalOverlay
            onClose={() => {
              if (!saving) {
                setShowAddLead(
                  false
                );
              }
            }}
          >
            <div
              onClick={(event) =>
                event.stopPropagation()
              }
              style={{
                width: "100%",
                maxWidth: 650,
                maxHeight: "90vh",
                overflowY: "auto",
                background: "#ffffff",
                borderRadius: 16,
                padding: 24,
                boxShadow:
                  "0 25px 60px rgba(15, 23, 42, 0.25)",
              }}
            >
              <ModalHeader
                title="Add New Lead"
                subtitle="Add a new prospective student to the CRM."
                onClose={() =>
                  setShowAddLead(
                    false
                  )
                }
              />

              <form
                onSubmit={
                  handleAddLead
                }
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(2, minmax(0, 1fr))",
                    gap: 16,
                    marginTop: 22,
                  }}
                  className="ciu-form-grid"
                >
                  <FormField
                    label="CIU Number"
                    value={
                      newLead.ciu_number
                    }
                    onChange={(value) =>
                      setNewLead({
                        ...newLead,
                        ciu_number:
                          value,
                      })
                    }
                    placeholder="CIU number"
                  />

                  <FormField
                    label="Full Name *"
                    value={
                      newLead.name
                    }
                    onChange={(value) =>
                      setNewLead({
                        ...newLead,
                        name: value,
                      })
                    }
                    placeholder="Student full name"
                  />

                  <FormField
                    label="Telephone Number *"
                    value={
                      newLead.phone
                    }
                    onChange={(value) =>
                      setNewLead({
                        ...newLead,
                        phone: value,
                      })
                    }
                    placeholder="+256..."
                  />

                  <FormField
                    label="Email"
                    value={
                      newLead.email
                    }
                    onChange={(value) =>
                      setNewLead({
                        ...newLead,
                        email:
                          value,
                      })
                    }
                    placeholder="student@email.com"
                    type="email"
                  />

                  <FormField
                    label="Programme"
                    value={newLead.product_service}
                    onChange={(value) => {
                      const normalized = value.trim().toUpperCase();
                      const isNovember = normalized === "PGDME" || normalized === "MPH" || normalized.startsWith("HEC") || normalized.includes("ALLIED HEALTH");
                      setNewLead({
                        ...newLead,
                        product_service: value,
                        intake_year: isNovember ? "2026" : (value.trim() ? "2027" : ""),
                        intake_month: isNovember ? "11" : (value.trim() ? "2" : ""),
                      });
                    }}
                    placeholder="Programme / course"
                  />
                  <div>
                    <label style={labelStyle}>Recruitment intake *</label>
                    <select required value={newLead.intake_year && newLead.intake_month ? `${newLead.intake_year}-${newLead.intake_month}` : ""} onChange={(event) => {
                      const [year, month] = event.target.value ? event.target.value.split("-") : ["", ""];
                      setNewLead({ ...newLead, intake_year: year, intake_month: month });
                    }} style={inputStyle}>
                      <option value="">Select intake</option>
                      {intakeOptions.map((intake) => <option key={intake.value} value={intake.value}>{intake.label}</option>)}
                    </select>
                  </div>

                  <div>
                    <label style={labelStyle}>School (optional)</label>
                    <select
                      value={newLead.school_id}
                      onChange={(event) => setNewLead({ ...newLead, school_id: event.target.value })}
                      style={inputStyle}
                    >
                      <option value="">Not linked to a school</option>
                      {schools.map((school) => (
                        <option key={school.id} value={school.id}>
                          {school.school_name}{school.district ? ` — ${school.district}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      style={
                        labelStyle
                      }
                    >
                      Initial Status
                    </label>

                    <select
                      value={
                        newLead.status
                      }
                      onChange={(
                        event
                      ) =>
                        setNewLead({
                          ...newLead,
                          status:
                            event
                              .target
                              .value,
                        })
                      }
                      style={
                        inputStyle
                      }
                    >
                      <option value="new">
                        Pending
                      </option>

                      <option value="contacted">
                        Called
                      </option>

                      <option value="qualified">
                        Interested
                      </option>

                      <option value="unqualified">
                        Not interested
                      </option>
                    </select>
                  </div>
                </div>

                <div
                  style={{
                    marginTop: 15,
                    padding: 12,
                    borderRadius: 9,
                    background:
                      "#f5f8f7",
                    color:
                      "#53665f",
                    fontSize: 12,
                  }}
                >
                  Follow-up scheduling
                  is handled in the
                  Tasks module, so
                  Leads are not assigned
                  duplicate follow-up
                  work here.
                </div>

                <div
                  style={{
                    display:
                      "flex",
                    justifyContent:
                      "flex-end",
                    gap: 10,
                    marginTop: 24,
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setShowAddLead(
                        false
                      )
                    }
                    disabled={
                      saving
                    }
                    className="ciu-btn-light"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={
                      saving
                    }
                    className="ciu-btn"
                    style={{
                      visibility:
                        "visible",
                      opacity: 1,
                    }}
                  >
                    {saving
                      ? "Saving..."
                      : "Save Lead"}
                  </button>
                </div>
              </form>
            </div>
          </ModalOverlay>
        )}

        {/* RESPONSIVE STYLES */}
        <style jsx>{`
          .leads-hero { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; }
          .leads-hero-copy { flex:1 1 250px; min-width:220px; }
          .leads-eyebrow { margin-bottom:5px; color:#8bc63f; font-size:11px; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
          .leads-hero-copy h1 { margin:0; }
          .leads-hero-copy p { margin:6px 0 0; color:#64756d; font-size:13px; }
          .leads-hero-actions { display:flex; align-items:center; justify-content:flex-end; gap:8px; flex:0 1 auto; flex-wrap:wrap; }
          .leads-action-button { min-height:40px; height:40px; padding:0 12px; display:inline-flex; align-items:center; justify-content:center; white-space:nowrap; font-size:12px; font-weight:750; text-decoration:none; }
          .leads-add-button { background:#00695c; }
          .leads-intake-bar { display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; margin-top:12px; padding:12px 16px; border:1px solid #dce8df; border-radius:12px; background:#fff; }
          .leads-intake-bar strong { color:#075442; font-size:13px; }
          .leads-intake-bar p { margin:3px 0 0; color:#68776f; font-size:12px; }
          .lead-outcomes-panel { margin-top:12px; padding:15px; border:1px solid #dce8e1; border-radius:14px; background:#fff; }
          .lead-outcomes-heading { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; }
          .lead-outcomes-heading h2 { margin:0; color:#173b30; font-size:15px; font-weight:800; }
          .lead-outcomes-heading p { margin:3px 0 0; color:#64756d; font-size:12px; }
          .lead-outcomes-total { flex-shrink:0; padding:6px 10px; border:1px solid #d8e5df; border-radius:999px; background:#f7fbf9; color:#075442; font-family:inherit; font-size:12px; font-weight:800; cursor:pointer; }
          .lead-outcomes-total-active { background:#00695c; border-color:#00695c; color:#fff; }
          .lead-outcomes-primary { display:grid; grid-template-columns:repeat(auto-fit,minmax(125px,1fr)); gap:7px; }
          .lead-outcome-chip { appearance:none; display:flex; align-items:center; justify-content:space-between; gap:7px; min-width:0; min-height:40px; padding:6px 8px; border:1px solid #d8e5df; border-radius:10px; background:#fff; color:#48635b; font-family:inherit; font-size:10px; font-weight:750; line-height:1.25; text-align:left; cursor:pointer; }
          .lead-outcome-chip span { min-width:0; overflow-wrap:anywhere; }
          .lead-outcome-chip strong { display:grid; place-items:center; flex-shrink:0; min-width:22px; height:22px; padding:0 5px; border-radius:999px; background:#edf3f0; color:#5f756c; font-size:10px; font-variant-numeric:tabular-nums; }
          .lead-outcome-chip-active { border-color:#00695c; background:#00695c; color:#fff; }
          .lead-outcome-chip-active strong { background:rgba(255,255,255,.18); color:#fff; }
          .lead-outcome-chip-warning { border-color:#f0d7a5; background:#fffbeb; color:#805b14; }
          .lead-outcome-chip-warning strong { background:#fef3c7; color:#805b14; }
          @media (max-width: 700px) {
            .leads-hero-actions { justify-content:flex-start; width:100%; }
            .leads-action-button { min-height:38px; height:38px; font-size:11px; }
            .leads-intake-bar { align-items:stretch; }
            .leads-intake-bar select { width:100% !important; }
            .lead-outcomes-primary { grid-template-columns:repeat(2,minmax(0,1fr)); }
          }

          @media (max-width: 1000px) {
            .ciu-kpi-grid {
              grid-template-columns: repeat(
                2,
                minmax(0, 1fr)
              ) !important;
            }

            .ciu-lead-filters {
              grid-template-columns: 1fr 1fr !important;
            }
          }

          @media (max-width: 700px) {
            .ciu-lead-filters {
              grid-template-columns: 1fr !important;
            }

            .ciu-detail-grid {
              grid-template-columns: 1fr !important;
            }

            .ciu-form-grid {
              grid-template-columns: 1fr !important;
            }
          }

          @media (max-width: 600px) {
            .ciu-kpi-grid {
              grid-template-columns: 1fr !important;
            }
          }
        `}</style>
      </div>
    </div>
  );
}

/* =========================
   KPI CARD
========================= */

function KpiCard({
  label,
  value,
  description,
  type,
}: {
  label: string;
  value: number;
  description: string;
  type:
    | "total"
    | "active"
    | "interested"
    | "closed";
}) {
  const styles = {
    total: {
      border: "#dbe8e4",
      background: "#ffffff",
      accent: "#00695c",
    },

    active: {
      border: "#dcebd4",
      background: "#fbfdf9",
      accent: "#5d8f1f",
    },

    interested: {
      border: "#cfe7df",
      background: "#f8fcfa",
      accent: "#00866f",
    },

    closed: {
      border: "#eadbdd",
      background: "#fffafa",
      accent: "#b45363",
    },
  };

  const selected =
    styles[type];

  return (
    <div
      style={{
        position: "relative",
        minWidth: 0,
        minHeight: 116,
        padding:
          "16px 17px 15px",
        border:
          `1px solid ${selected.border}`,
        borderRadius: 14,
        background:
          selected.background,
        boxShadow:
          "0 5px 18px rgba(23, 50, 44, 0.06)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: 4,
          background:
            selected.accent,
        }}
      />

      <div
        style={{
          fontSize: 10.5,
          fontWeight: 800,
          color: "#6b7f78",
          textTransform:
            "uppercase",
          letterSpacing:
            "0.04em",
        }}
      >
        {label}
      </div>

      <div
        style={{
          marginTop: 8,
          fontSize: 29,
          lineHeight: 1.05,
          fontWeight: 900,
          color: "#17322c",
        }}
      >
        {value}
      </div>

      <div
        style={{
          marginTop: 8,
          fontSize: 11,
          lineHeight: 1.45,
          color: "#6b7f78",
        }}
      >
        {description}
      </div>
    </div>
  );
}

/* =========================
   STATUS BADGE
========================= */

function StatusBadge({
  status,
}: {
  status: string;
}) {
  const positive =
    status === "Interested";

  const closed = [
    "Not interested",
    "Financial issues",
    "Lost Leads",
    "Dropped",
    "Ineffective Data",
    "Unreachable",
    "No Answer",
  ].includes(status);

  return (
    <span
      style={{
        display:
          "inline-block",
        padding: "5px 9px",
        borderRadius: 999,
        background: positive
          ? "#eaf5f2"
          : closed
          ? "#fff1f2"
          : "#f1f5f3",
        color: positive
          ? "#00695c"
          : closed
          ? "#be123c"
          : "#53665f",
        fontSize: 12,
        fontWeight: 700,
        whiteSpace:
          "nowrap",
      }}
    >
      {status}
    </span>
  );
}

/* =========================
   MODAL HEADER
========================= */

function ModalHeader({
  title,
  subtitle,
  onClose,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent:
          "space-between",
        alignItems:
          "flex-start",
        gap: 15,
      }}
    >
      <div>
        <h2
          style={{
            margin: 0,
            fontSize: 22,
            fontWeight: 800,
            color: "#17322c",
          }}
        >
          {title}
        </h2>

        <p
          style={{
            margin:
              "6px 0 0",
            color:
              "#6b7f78",
            fontSize: 13,
          }}
        >
          {subtitle}
        </p>
      </div>

      <button
        type="button"
        onClick={onClose}
        style={
          closeButtonStyle
        }
      >
        ×
      </button>
    </div>
  );
}

/* =========================
   DETAIL ITEM
========================= */

function DetailItem({
  label,
  value,
}: {
  label: string;
  value:
    | string
    | null
    | undefined;
}) {
  return (
    <div
      style={{
        padding: 13,
        border:
          "1px solid #dfe9e5",
        borderRadius: 9,
        background: "#f8fbfa",
      }}
    >
      <div
        style={{
          fontSize: 11,
          fontWeight: 800,
          color: "#6b7f78",
          textTransform:
            "uppercase",
          marginBottom: 5,
        }}
      >
        {label}
      </div>

      <div
        style={{
          fontSize: 14,
          fontWeight: 600,
          color: "#17322c",
        }}
      >
        {value || "—"}
      </div>
    </div>
  );
}

/* =========================
   MODAL OVERLAY
========================= */

function ModalOverlay({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background:
          "rgba(15, 23, 42, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent:
          "center",
        padding: 20,
        zIndex: 10000,
      }}
      onClick={onClose}
    >
      <div
        onClick={(event) =>
          event.stopPropagation()
        }
        style={{
          width: "100%",
          display: "flex",
          justifyContent:
            "center",
        }}
      >
        {children}
      </div>
    </div>
  );
}

/* =========================
   FORM FIELD
========================= */

function FormField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (
    value: string
  ) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <div>
      <label
        style={labelStyle}
      >
        {label}
      </label>

      <input
        type={type}
        value={value}
        onChange={(event) =>
          onChange(
            event.target.value
          )
        }
        placeholder={
          placeholder
        }
        style={inputStyle}
      />
    </div>
  );
}

/* =========================
   STYLES
========================= */

const labelStyle: React.CSSProperties =
  {
    display: "block",
    marginBottom: 6,
    fontSize: 13,
    fontWeight: 700,
    color: "#334155",
  };

const inputStyle: React.CSSProperties =
  {
    width: "100%",
    boxSizing:
      "border-box",
    padding:
      "11px 12px",
    border:
      "1px solid #d1d5db",
    borderRadius: 8,
    background:
      "#ffffff",
    color: "#172033",
    fontSize: 14,
    outline: "none",
  };

const closeButtonStyle: React.CSSProperties =
  {
    width: 36,
    height: 36,
    borderRadius: 8,
    border:
      "1px solid #dfe9e5",
    background:
      "#ffffff",
    cursor: "pointer",
    fontSize: 18,
    color: "#6b7f78",
  };