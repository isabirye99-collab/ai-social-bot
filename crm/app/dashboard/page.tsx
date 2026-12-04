"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useIntakeSelection } from "@/lib/use-intake-selection";
import { isAdmissionStage, isEnrolledStage, normalizeRecruitmentStage } from "@/lib/student-enrolment-status";
import type { CrmRole } from "@/lib/permissions";

type Lead = {
  id: string;
  ciu_number: string | null;
  name: string | null;
  product_service: string | null;
  assigned_to: string | null;
  status: string | null;
  follow_up_status?: string | null;
  intake_year?: number | null;
  intake_month?: number | null;
  next_follow_up_at: string | null;
  created_at: string;
};

type Opportunity = {
  id: string;
  lead_id?: string | null;
  assigned_to: string | null;
  value: number | null;
  status: string | null;
  probability: number | null;
  stage_id: string | null;
  created_at: string | null;
  updated_at: string | null;
};

type PipelineStage = {
  id: string;
  name: string;
  position: number;
  probability: number | null;
  is_won: boolean | null;
  is_lost: boolean | null;
};

type Task = {
  id: string;
  assigned_to: string | null;
  due_at: string | null;
  status: string | null;
  intake_year?: number | null;
  intake_month?: number | null;
};

type Engagement = { id: string; lead_id: string | null; outcome: string | null; contacted_at: string | null };

type Profile = {
  id: string;
  full_name: string | null;
  role: CrmRole | null;
};

type IntakeTarget = {
  intake_month: number;
  programme: string;
  target_applications: number;
  target_admissions: number;
  target_registrations: number;
  strategy_year: number;
  plan_status: string;
};

function sameDay(
  dateValue: string | null | undefined,
  reference = new Date(),
) {
  if (!dateValue) return false;

  const date = new Date(dateValue);

  return (
    date.getFullYear() === reference.getFullYear() &&
    date.getMonth() === reference.getMonth() &&
    date.getDate() === reference.getDate()
  );
}

function isThisMonth(dateValue: string | null | undefined) {
  if (!dateValue) return false;

  const date = new Date(dateValue);
  const now = new Date();

  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth()
  );
}

function money(value: number) {
  return new Intl.NumberFormat("en-UG", {
    style: "currency",
    currency: "UGX",
    maximumFractionDigits: 0,
  }).format(value);
}

function percentage(value: number) {
  return `${Math.round(value)}%`;
}

function normalizeStageName(value: string | null | undefined) {
  return (value || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function Icon({
  name,
  size = 20,
}: {
  name: string;
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  switch (name) {
    case "users":
      return (
        <svg {...common}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );

    case "target":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1.5" />
        </svg>
      );

    case "briefcase":
      return (
        <svg {...common}>
          <rect x="3" y="7" width="18" height="13" rx="2" />
          <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          <path d="M3 12h18" />
        </svg>
      );

    case "trend":
      return (
        <svg {...common}>
          <path d="M3 17l6-6 4 4 7-8" />
          <path d="M14 7h6v6" />
        </svg>
      );

    case "calendar":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="17" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      );

    case "check":
      return (
        <svg {...common}>
          <path d="m5 12 4 4L19 6" />
        </svg>
      );

    case "arrow":
      return (
        <svg {...common}>
          <path d="M5 12h13" />
          <path d="m13 6 6 6-6 6" />
        </svg>
      );

    case "refresh":
      return (
        <svg {...common}>
          <path d="M20 11a8.1 8.1 0 0 0-14.8-4L3 10" />
          <path d="M3 4v6h6" />
          <path d="M4 13a8.1 8.1 0 0 0 14.8 4L21 14" />
          <path d="M21 20v-6h-6" />
        </svg>
      );

    case "clock":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );

    case "student":
      return (
        <svg {...common}>
          <path d="m3 9 9-5 9 5-9 5-9-5Z" />
          <path d="M7 11v5c2.5 2 7.5 2 10 0v-5" />
          <path d="M21 9v6" />
        </svg>
      );

    case "chart":
      return (
        <svg {...common}>
          <path d="M4 19V5" />
          <path d="M4 19h17" />
          <path d="m7 15 4-4 3 2 5-6" />
        </svg>
      );

    case "chevron":
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" />
        </svg>
      );

    case "bolt":
      return (
        <svg {...common}>
          <path d="m13 2-9 12h7l-1 8 9-12h-7l1-8Z" />
        </svg>
      );

    case "alert":
      return (
        <svg {...common}>
          <path d="M10.3 3.8 2.5 17a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.8a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
        </svg>
      );

    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
      );

    case "layers":
      return (
        <svg {...common}>
          <path d="m12 3 9 5-9 5-9-5 9-5Z" />
          <path d="m3 12 9 5 9-5" />
          <path d="m3 16 9 5 9-5" />
        </svg>
      );

    default:
      return null;
  }
}

export default function DashboardPage() {
  const supabase = createClient();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [selectedIntake, setSelectedIntake] = useIntakeSelection();
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [pipelineStages, setPipelineStages] = useState<
    PipelineStage[]
  >([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [admissions, setAdmissions] = useState<
    { id: string; lead_id: string | null; assigned_to: string | null; stage: string | null; enrolled_at: string | null; intake_year: number | null; intake_month: number | null }[]
  >([]);
  const [approvedIntakeTargets, setApprovedIntakeTargets] = useState<IntakeTarget[]>([]);
  const [targetLookupAvailable, setTargetLookupAvailable] = useState(true);
  const [alumniCounts, setAlumniCounts] = useState({ total: 0, verified: 0 });
  const [partnershipRecords, setPartnershipRecords] = useState<{ id: string; status: string | null; category: string | null }[]>([]);
  const [alumniReportAvailable, setAlumniReportAvailable] = useState(true);
  const [partnershipReportAvailable, setPartnershipReportAvailable] = useState(true);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  async function loadDashboard(showRefresh = false) {
    if (showRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        throw new Error(
          "Your session has expired. Please sign in again.",
        );
      }

      const { data: profileData } = await supabase
        .from("profiles")
        .select("id,full_name,role")
        .eq("id", user.id)
        .maybeSingle();

      const currentProfile = profileData as Profile | null;

      setProfile(currentProfile);

      const salesperson =
        currentProfile?.role === "salesperson";

      const assignedFilter = (query: any) => {
        if (salesperson) {
          return query.eq("assigned_to", user.id);
        }

        return query;
      };

      const leadsQuery = assignedFilter(
        supabase
          .from("leads")
          .select(
            "id,ciu_number,name,product_service,assigned_to,status,follow_up_status,intake_year,intake_month,next_follow_up_at,created_at",
          ),
      );

      const opportunitiesQuery = assignedFilter(
        supabase
          .from("opportunities")
          .select(
            "id,lead_id,assigned_to,value,status,probability,stage_id,created_at,updated_at",
          ),
      );

      const pipelineStagesQuery = supabase
        .from("pipeline_stages")
        .select(
          "id,name,position,probability,is_won,is_lost",
        )
        .order("position", {
          ascending: true,
        });

      const tasksQuery = assignedFilter(
        supabase
          .from("tasks")
          .select("id,assigned_to,due_at,status,intake_year,intake_month"),
      );

      const admissionsQuery = supabase
        .from("admissions")
        .select("id,lead_id,assigned_to,stage,enrolled_at,intake_year,intake_month");
      const engagementsQuery = supabase
        .from("engagement_interactions")
        .select("id,lead_id,outcome,contacted_at")
        .order("contacted_at", { ascending: false });

      // Recruitment targets are sourced only from approved strategy plans.
      const approvedTargetsQuery = supabase
        .from("strategy_intake_plans")
        .select("intake_month,programme,target_applications,target_admissions,target_registrations,strategy_plans!inner(strategy_year,status)")
        .eq("strategy_plans.status", "approved");

      // Optional dashboard summaries: these must not block core admissions metrics.
      // Use exact server-side counts: PostgREST limits returned rows by default,
      // so selecting every alumni row would make the dashboard stop at 1,000.
      const alumniTotalQuery = supabase.from("alumni").select("id", { count: "exact", head: true });
      const alumniVerifiedQuery = supabase.from("alumni").select("id", { count: "exact", head: true }).ilike("verification_status", "verified");
      const partnershipsQuery = supabase.from("partnerships").select("id,status,category");

      // Fetch paginated core records. Supabase returns at most 1,000 rows
      // per response by default; dashboard totals must include every lead/task.
      const fetchAllPages = async (baseQuery: any) => {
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
      };

      const [
        leadsResult,
        opportunitiesResult,
        pipelineStagesResult,
        tasksResult,
        admissionsResult,
        engagementsResult,
        approvedTargetsResult,
        alumniTotalResult,
        alumniVerifiedResult,
        partnershipsResult,
      ] = await Promise.all([
        fetchAllPages(leadsQuery),
        opportunitiesQuery,
        pipelineStagesQuery,
        fetchAllPages(tasksQuery),
        fetchAllPages(admissionsQuery),
        fetchAllPages(engagementsQuery),
        approvedTargetsQuery,
        alumniTotalQuery,
        alumniVerifiedQuery,
        partnershipsQuery,
      ]);

      if (leadsResult.error) {
        throw leadsResult.error;
      }

      if (opportunitiesResult.error) {
        throw opportunitiesResult.error;
      }

      if (pipelineStagesResult.error) {
        throw pipelineStagesResult.error;
      }

      if (admissionsResult.error) {
        throw admissionsResult.error;
      }

      if (engagementsResult.error) {
        throw engagementsResult.error;
      }

      if (tasksResult.error) {
        throw tasksResult.error;
      }

      setLeads((leadsResult.data || []) as Lead[]);

      setOpportunities(
        (opportunitiesResult.data || []) as Opportunity[],
      );

      setPipelineStages(
        (pipelineStagesResult.data || []) as PipelineStage[],
      );

      setTasks((tasksResult.data || []) as Task[]);
      setEngagements((engagementsResult.data || []) as Engagement[]);
      setAdmissions((admissionsResult.data || []) as { id: string; lead_id: string | null; assigned_to: string | null; stage: string | null; enrolled_at: string | null; intake_year: number | null; intake_month: number | null }[]);
      const targetRows = (approvedTargetsResult.data || []) as unknown as Array<{ intake_month: number; programme: string; target_applications: number; target_admissions: number; target_registrations: number; strategy_plans: { strategy_year: number; status: string } }>;
      setTargetLookupAvailable(!approvedTargetsResult.error);
      setApprovedIntakeTargets(approvedTargetsResult.error ? [] : targetRows.map((row) => ({ intake_month: Number(row.intake_month), programme: row.programme || "", target_applications: Number(row.target_applications) || 0, target_admissions: Number(row.target_admissions) || 0, target_registrations: Number(row.target_registrations) || 0, strategy_year: Number(row.strategy_plans?.strategy_year) || 0, plan_status: row.strategy_plans?.status || "" })));
      setAlumniReportAvailable(!alumniTotalResult.error && !alumniVerifiedResult.error);
      setPartnershipReportAvailable(!partnershipsResult.error);
      setAlumniCounts({
        total: alumniTotalResult.error ? 0 : (alumniTotalResult.count ?? 0),
        verified: alumniVerifiedResult.error ? 0 : (alumniVerifiedResult.count ?? 0),
      });
      setPartnershipRecords(partnershipsResult.error ? [] : (partnershipsResult.data || []) as { id: string; status: string | null; category: string | null }[]);
    } catch (err: any) {
      console.error("Dashboard loading error:", err);

      setError(
        err?.message || "Unable to load dashboard data.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  function getStageName(stageId: string | null) {
    if (!stageId) return "";

    const stage = pipelineStages.find(
      (item) => item.id === stageId,
    );

    return normalizeStageName(stage?.name);
  }

  function opportunityIsInStage(
    opportunity: Opportunity,
    stageName: string,
  ) {
    const actual = getStageName(opportunity.stage_id);
    const expected = normalizeStageName(stageName);

    if (actual === expected) {
      return true;
    }

    const aliases: Record<string, string[]> = {
      leads: [
        "lead",
        "new lead",
        "new leads",
      ],

      applied: [
        "application",
        "application started",
        "paid application fee",
        "application fee paid",
        "admitted",
        "admission",
        "acceptance paid",
        "acceptance fee paid",
        "paid acceptance fee",
        "enrolled",
      ],

      "paid application fee": [
        "application fee paid",
        "paid application",
        "application fee",
        "paid app fee",
      ],

      "paid acceptance fee": [
        "acceptance fee paid",
        "acceptance paid",
        "acceptance fee",
        "fee paid",
      ],

      enrolled: [
        "enrollment",
        "enrolled student",
      ],
    };

    return aliases[expected]?.includes(actual) ?? false;
  }

  const selectedIntakeParts = selectedIntake === "unassigned" || selectedIntake === "all"
    ? null
    : selectedIntake.split("-").map(Number);
  const selectedIntakeLeads = useMemo(() => leads.filter((lead) => {
    if (selectedIntake === "unassigned") return !lead.intake_year || !lead.intake_month;
    if (selectedIntake === "all") return true;
    return lead.intake_year === selectedIntakeParts?.[0] && lead.intake_month === selectedIntakeParts?.[1];
  }), [leads, selectedIntake, selectedIntakeParts?.[0], selectedIntakeParts?.[1]]);
  const selectedLeadIds = useMemo(() => new Set(selectedIntakeLeads.map((lead) => lead.id)), [selectedIntakeLeads]);
  const selectedIntakeAdmissions = useMemo(
    () => admissions.filter(item => !!item.lead_id && selectedLeadIds.has(item.lead_id)),
    [admissions, selectedLeadIds],
  );
  const selectedIntakeTasks = useMemo(() => tasks.filter((task) => {
    if (selectedIntake === "unassigned") return !task.intake_year || !task.intake_month;
    if (selectedIntake === "all") return true;
    return task.intake_year === selectedIntakeParts?.[0] && task.intake_month === selectedIntakeParts?.[1];
  }), [tasks, selectedIntake, selectedIntakeParts?.[0], selectedIntakeParts?.[1]]);
  const selectedIntakeOpportunities = useMemo(() => opportunities.filter((item) => {
    if (selectedIntake === "all") return true;
    return Boolean(item.lead_id && selectedLeadIds.has(item.lead_id));
  }), [opportunities, selectedIntake, selectedLeadIds]);

  const stats = useMemo(() => {
    const openDeals = selectedIntakeOpportunities.filter(
      (item) =>
        item.status !== "closed" &&
        item.status !== "lost",
    );

    const applied = selectedIntakeOpportunities.filter((item) => opportunityIsInStage(item, "Applied"));
    const admissionLeadIds = new Set(selectedIntakeLeads.filter((lead) =>
      isAdmissionStage(lead.status) ||
      isAdmissionStage(lead.follow_up_status) ||
      selectedIntakeAdmissions.some(admission => admission.lead_id === lead.id && isAdmissionStage(admission.stage)) ||
      engagements.some(item => item.lead_id === lead.id && isAdmissionStage(item.outcome))
    ).filter(lead => {
      const terminal = ["lost", "lost lead", "dropped", "not interested", "unqualified"].includes(normalizeRecruitmentStage(lead.status));
      const terminalOutcome = ["not interested", "lost / withdrawn", "wrong number"].includes(normalizeRecruitmentStage(lead.follow_up_status));
      const hasAdmissionRecord = selectedIntakeAdmissions.some(admission => admission.lead_id === lead.id && isAdmissionStage(admission.stage));
      return !terminal || terminalOutcome || hasAdmissionRecord || isAdmissionStage(lead.status);
    }).map(lead => lead.id));
    const admittedTotal = admissionLeadIds.size;
    const enrolledLeadIds = new Set(selectedIntakeLeads.filter(lead =>
      admissionLeadIds.has(lead.id) && (
        isEnrolledStage(lead.status) ||
        isEnrolledStage(lead.follow_up_status) ||
        selectedIntakeAdmissions.some(admission => admission.lead_id === lead.id && isEnrolledStage(admission.stage)) ||
        engagements.some(item => item.lead_id === lead.id && isEnrolledStage(item.outcome))
      )
    ).map(lead => lead.id));
    const enrolledStudentTotal = enrolledLeadIds.size;

    const applicationFeePaid = selectedIntakeOpportunities.filter((item) =>
      opportunityIsInStage(
        item,
        "Paid Application Fee",
      ),
    );

    const acceptanceFeePaid = selectedIntakeOpportunities.filter((item) =>
      opportunityIsInStage(
        item,
        "Paid Acceptance Fee",
      ),
    );

    const enrolledTotal = enrolledStudentTotal;

    const weightedForecast = openDeals.reduce(
      (total, item) => {
        const value = Number(item.value) || 0;
        const probability =
          Number(item.probability) || 0;

        return (
          total +
          value * (probability / 100)
        );
      },
      0,
    );

    const followUpsDue = selectedIntakeLeads.filter((lead) => {
      if (!lead.next_follow_up_at) {
        return false;
      }

      return (
        new Date(lead.next_follow_up_at) <=
        new Date()
      );
    }).length;

    const tasksToday = selectedIntakeTasks.filter(
      (task) =>
        sameDay(task.due_at) &&
        task.status !== "completed" &&
        task.status !== "done",
    ).length;

    const interested = selectedIntakeLeads.filter((lead) => {
      const status = (lead.status || "").trim().toLowerCase().replace(/[_-]+/g, " ");
      return ["qualified", "interested"].includes(status);
    }).length;

    const dropped = selectedIntakeLeads.filter((lead) => {
      const status = (lead.status || "").trim().toLowerCase().replace(/[_-]+/g, " ");
      return ["dropped", "lost", "disqualified", "closed lost", "not interested"].includes(status);
    }).length;

    // Every lead belongs to exactly one dashboard bucket: interested, dropped or in progress.
    const inProgress = Math.max(0, selectedIntakeLeads.length - interested - dropped);

    const enrolled = enrolledStudentTotal;

    const completedTasks = selectedIntakeTasks.filter(
      (task) =>
        task.status === "completed" ||
        task.status === "done",
    ).length;

    const newLeads = selectedIntakeLeads.filter((lead) =>
      isThisMonth(lead.created_at),
    ).length;

    const enrolledCohortCount = selectedIntakeLeads.filter((lead) =>
      isEnrolledStage(lead.status) ||
      isEnrolledStage(lead.follow_up_status) ||
      selectedIntakeAdmissions.some(admission => admission.lead_id === lead.id && isEnrolledStage(admission.stage)) ||
      engagements.some(item => item.lead_id === lead.id && isEnrolledStage(item.outcome))
    ).length;
    const monthlyEnrolled = selectedIntakeAdmissions.filter(
      (admission) =>
        (admission.stage || "").toLowerCase() === "enrolled" &&
        isThisMonth(admission.enrolled_at),
    ).length;

    // This is cohort conversion, not same-month enrolments divided by new leads.
    const conversionRate = selectedIntakeLeads.length > 0
      ? (enrolledCohortCount / selectedIntakeLeads.length) * 100
      : 0;

    const pipelineValue = openDeals.reduce(
      (sum, item) =>
        sum + (Number(item.value) || 0),
      0,
    );

    const averageDeal =
      openDeals.length > 0
        ? pipelineValue / openDeals.length
        : 0;

    return {
      openDeals: openDeals.length,
      applied: applied.length,
      admittedTotal,
      enrolledTotal,
      applicationFeePaid:
        applicationFeePaid.length,
      acceptanceFeePaid:
        acceptanceFeePaid.length,
      weightedForecast,
      followUpsDue,
      tasksToday,
      interested,
      dropped,
      inProgress,
      enrolled,
      completedTasks,
      newLeads,
      conversionRate,
      pipelineValue,
      averageDeal,
      monthlyEnrolled,
    };
  }, [
    selectedIntakeLeads,
    selectedIntakeOpportunities,
    pipelineStages,
    selectedIntakeTasks,
    selectedIntakeAdmissions,
    engagements,
  ]);



  const pipelineOverview = useMemo(() => {
    const stages = [
      {
        label: "Early pipeline",
        description: "Open opportunities",
        count: stats.openDeals,
        value: stats.pipelineValue,
      },
      {
        label: "Weighted forecast",
        description: "Probability adjusted",
        count: stats.openDeals,
        value: stats.weightedForecast,
      },
      {
        label: "Enrolled",
        description: "Successful admissions",
        count: stats.enrolled,
        value: 0,
      },
    ];

    const max = Math.max(
      stats.pipelineValue,
      stats.weightedForecast,
      1,
    );

    return stages.map((stage) => ({
      ...stage,
      width:
        stage.value > 0
          ? Math.max(
              8,
              (stage.value / max) * 100,
            )
          : stage.count > 0
            ? 12
            : 4,
    }));
  }, [
    stats.openDeals,
    stats.pipelineValue,
    stats.weightedForecast,
    stats.enrolled,
  ]);

  const intakeSummary = useMemo(() => {
    const [yearText, monthText] = selectedIntake.split("-");
    const year = Number(yearText), month = Number(monthText);
    const intakeLeads = selectedIntake === "all" ? leads : selectedIntake === "unassigned"
      ? leads.filter((lead) => !lead.intake_year || !lead.intake_month)
      : leads.filter((lead) => lead.intake_year === year && lead.intake_month === month);
    const outcome = (lead: Lead) => (lead.follow_up_status || lead.status || "").trim().toLowerCase().replace(/[ _-]+/g, " ");
    const outcomes = intakeLeads.map(outcome);
    const count = (values: string[]) => outcomes.filter((value) => values.includes(value)).length;
    const programmes = new Map<string, number>();
    intakeLeads.forEach((lead) => {
      const programme = (lead.product_service || "Programme not recorded").trim() || "Programme not recorded";
      programmes.set(programme, (programmes.get(programme) || 0) + 1);
    });
    const intakeLeadIds = new Set(intakeLeads.map(lead => lead.id));
    const cohortAdmissions = admissions.filter(item => !!item.lead_id && intakeLeadIds.has(item.lead_id));
    const applied = intakeLeads.filter(lead => {
      const status = normalizeRecruitmentStage(lead.status);
      const followUp = normalizeRecruitmentStage(lead.follow_up_status);
      return ["applied", "application submitted", "paid application fee", "application fee paid", "converted"].includes(status) ||
        ["applied", "application submitted", "paid application fee", "application fee paid", "converted"].includes(followUp) ||
        cohortAdmissions.some(item => item.lead_id === lead.id && ["applied", "application submitted", "paid application fee", "application fee paid"].includes(normalizeRecruitmentStage(item.stage)));
    }).length;
    const leadHasStage = (lead: Lead, stages: string[]) => {
      const values = [lead.status, lead.follow_up_status, ...engagements.filter(item => item.lead_id === lead.id).map(item => item.outcome), ...cohortAdmissions.filter(item => item.lead_id === lead.id).map(item => item.stage)]
        .map(normalizeRecruitmentStage).filter(Boolean);
      return values.some(value => stages.includes(value));
    };
    const appliedStages = ["applied", "application submitted", "paid application fee", "application fee paid", "converted"];
    const admittedStages = ["admitted", "admission", "admission confirmed", "admitted student", "applied/admitted", "accepted", "offer made", "acceptance paid", "acceptance fee paid", "paid acceptance fee"];
    const enrolledStages = ["enrolled", "registered", "registration complete", "student registered"];
    const droppedStages = ["lost", "lost lead", "dropped", "not interested", "unqualified", "disqualified", "closed lost", "lost / withdrawn", "withdrawn"];
    const financialStages = ["financial issue", "financial issues", "unable to pay", "cannot afford", "fees problem", "fee problem", "financial difficulty", "financial difficulties", "payment difficulty", "awaiting funds", "deferred due to fees"];
    const admittedLeadIds = new Set(intakeLeads.filter(lead =>
      leadHasStage(lead, [...appliedStages, ...admittedStages])
    ).map(lead => lead.id));
    const enrolled = intakeLeads.filter(lead => leadHasStage(lead, enrolledStages)).length;
    const reconciliation = [
      { label: "Enrolled", count: 0, description: "Registered or enrolled" },
      { label: "Applied / Admitted", count: 0, description: "Application submitted or admission confirmed" },
      { label: "Dropped / Lost", count: 0, description: "Withdrawn, lost or not interested" },
      { label: "Financial issues", count: 0, description: "Fees or affordability barriers recorded" },
      { label: "Interested", count: 0, description: "Interested or qualified, not yet applied" },
      { label: "Pending follow-up", count: 0, description: "New, pending or still being followed up" },
      { label: "Other / needs review", count: 0, description: "Status is missing or does not match a category" },
    ];
    for (const lead of intakeLeads) {
      const stages = [lead.status, lead.follow_up_status, ...engagements.filter(item => item.lead_id === lead.id).map(item => item.outcome), ...cohortAdmissions.filter(item => item.lead_id === lead.id).map(item => item.stage)]
        .map(normalizeRecruitmentStage).filter(Boolean);
      const has = (values: string[]) => stages.some(value => values.includes(value));
      let bucket = "Other / needs review";
      if (has(enrolledStages)) bucket = "Enrolled";
      else if (has(droppedStages)) bucket = "Dropped / Lost";
      else if (has(financialStages) || stages.some(value => value.includes("financial") || value.includes("afford") || value.includes("cannot pay") || value.includes("unable to pay"))) bucket = "Financial issues";
      else if (has([...appliedStages, ...admittedStages])) bucket = "Applied / Admitted";
      else if (has(["interested", "qualified", "contacted", "follow up later", "follow-up later"])) bucket = "Interested";
      else if (has(["new", "pending", "pending follow up", "pending follow-up", "in progress", "follow up", "follow-up", "contact attempted"])) bucket = "Pending follow-up";
      reconciliation.find(item => item.label === bucket)!.count += 1;
    }
    const admitted = admittedLeadIds.size;
    const targets = selectedIntake === "all" || selectedIntake === "unassigned" ? []
      : approvedIntakeTargets.filter((target) => target.strategy_year === year && target.intake_month === month);
    const allProgrammes = targets.find((target) => normalizeStageName(target.programme) === "all programmes");
    const targetValue = (key: "target_applications" | "target_admissions" | "target_registrations") =>
      allProgrammes ? allProgrammes[key] : targets.reduce((total, target) => total + target[key], 0);
    const interested = count(["interested", "qualified"]);
    return {
      year, month, total: intakeLeads.length, interested, applied, admitted, enrolled, reconciliation,
      programmes: [...programmes.entries()].sort((left, right) => right[1] - left[1]).slice(0, 5),
      needsIntake: leads.filter((lead) => !lead.intake_year || !lead.intake_month).length,
      targets: targets.length ? { applications: targetValue("target_applications"), admissions: targetValue("target_admissions"), registrations: targetValue("target_registrations") } : null,
      conversion: {
        interested: intakeLeads.length ? interested / intakeLeads.length * 100 : null,
        applied: intakeLeads.length ? applied / intakeLeads.length * 100 : null,
        admitted: intakeLeads.length ? admitted / intakeLeads.length * 100 : null,
        enrolled: intakeLeads.length ? enrolled / intakeLeads.length * 100 : null,
      },
    };
  }, [leads, admissions, engagements, selectedIntake, approvedIntakeTargets]);

  const funnel = useMemo(() => {
    const stages = [
      { label: "Leads", value: intakeSummary.total, color: "#075442", tint: "#eaf4ef", href: "/leads" },
      { label: "Interested", value: intakeSummary.interested, color: "#8bc63f", tint: "#f1f8e8", href: "/leads" },
      { label: "Applied", value: intakeSummary.applied, color: "#075442", tint: "#eaf4ef", href: "/pipeline" },
      { label: "Admitted", value: intakeSummary.admitted, color: "#8bc63f", tint: "#f1f8e8", href: "/enrolment" },
      { label: "Enrolled", value: intakeSummary.enrolled, color: "#075442", tint: "#eaf4ef", href: "/enrolment" },
    ];
    const first = Math.max(stages[0].value, 1);
    return stages.map((stage) => ({
      ...stage,
      ratio: Math.min(100, (stage.value / first) * 100),
      conversion: stage.value > 0 ? Math.round((stage.value / first) * 100) : 0,
    }));
  }, [intakeSummary]);

  const performance = useMemo(() => {
    const monthLeads = selectedIntakeLeads.filter((lead) =>
      isThisMonth(lead.created_at),
    ).length;

    const monthInterested = selectedIntakeLeads.filter(
      (lead) =>
        isThisMonth(lead.created_at) &&
        (lead.status === "qualified" ||
          lead.status === "interested"),
    ).length;

    const monthEnrolled = selectedIntakeAdmissions.filter(
      (admission) =>
        (admission.stage || "").toLowerCase() === "enrolled" &&
        isThisMonth(admission.enrolled_at),
    ).length;

    return {
      leads: monthLeads,
      interested: monthInterested,
      enrolled: monthEnrolled,
    };
  }, [
    selectedIntakeLeads,
    selectedIntakeAdmissions,
    engagements,
    opportunities,
    pipelineStages,
  ]);

  const leadTrend = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 6 }, (_, index) => {
      const monthDate = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
      const nextMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1);
      const count = selectedIntakeLeads.filter((lead) => {
        const created = new Date(lead.created_at);
        return created >= monthDate && created < nextMonth;
      }).length;
      return {
        label: monthDate.toLocaleDateString("en-GB", { month: "short" }),
        count,
      };
    });
  }, [selectedIntakeLeads]);

  const upcomingFollowUps = useMemo(
    () => selectedIntakeLeads
      .filter((lead) => lead.next_follow_up_at && new Date(lead.next_follow_up_at).getTime() >= Date.now())
      .sort((a, b) => new Date(a.next_follow_up_at as string).getTime() - new Date(b.next_follow_up_at as string).getTime())
      .slice(0, 5),
    [selectedIntakeLeads],
  );

  const focusItems = [
    {
      label: "Follow-ups due",
      description:
        "Leads requiring immediate attention",
      value: stats.followUpsDue,
      href: "/leads",
      icon: "clock",
      tone: "amber",
    },
    {
      label: "Tasks today",
      description:
        "Outstanding work scheduled today",
      value: stats.tasksToday,
      href: "/tasks",
      icon: "calendar",
      tone: "green",
    },
    {
      label: "Interested",
      description: "Leads marked as interested or qualified",
      value: stats.interested,
      href: "/leads",
      icon: "target",
      tone: "lime",
    },
    {
      label: "Dropped",
      description: "Leads marked dropped, lost or not interested",
      value: stats.dropped,
      href: "/leads",
      icon: "alert",
      tone: "amber",
    },
    {
      label: "In progress",
      description: "Remaining leads still being worked",
      value: stats.inProgress,
      href: "/leads",
      icon: "clock",
      tone: "green",
    },
    {
      label: "Enrolled students",
      description:
        "Successful admissions",
      value: stats.enrolled,
      href: "/pipeline",
      icon: "student",
      tone: "dark",
    },
  ];

  const today = new Date();

  const currentHour = today.getHours();

  const greeting =
    currentHour < 12
      ? "Good morning"
      : currentHour < 17
        ? "Good afternoon"
        : "Good evening";

  const formattedDate =
    today.toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  const firstName = profile?.full_name
    ? profile.full_name.split(" ")[0]
    : "there";

  if (loading) {
    return (
      <div className="ciu-dashboard mx-auto max-w-[1540px] px-4 py-5 sm:px-6 lg:px-8">
        <div className="animate-pulse space-y-4">
          <div className="h-20 rounded-2xl bg-white" />

          <div className="grid gap-px overflow-hidden rounded-2xl border bg-[#e7ece9] sm:grid-cols-2 xl:grid-cols-5">
            {Array.from({ length: 5 }).map(
              (_, index) => (
                <div
                  key={index}
                  className="h-28 bg-white"
                />
              ),
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.65fr_.85fr]">
            <div className="h-[410px] rounded-2xl bg-white" />
            <div className="h-[410px] rounded-2xl bg-white" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="h-80 rounded-2xl bg-white" />
            <div className="h-80 rounded-2xl bg-white" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ciu-dashboard mx-auto max-w-[1540px] px-4 py-5 sm:px-6 lg:px-8">
      {/* =====================================================
          DASHBOARD HEADER
      ===================================================== */}

      <header className="ciu-animate-in relative mb-5 flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-[#dce8df] border-l-[5px] border-l-[#8bc63f] bg-white px-5 py-5 shadow-[0_5px_22px_rgba(20,70,40,.045)] md:flex-row md:items-center sm:px-6">
        <div className="relative z-10">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#8bc53f]" />

            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#557267]">
              CIU Admissions Dashboard
            </span>
          </div>

          <h1 className="mt-1 text-2xl font-black tracking-[-0.035em] text-[#075442] sm:text-[30px]">
            {greeting}, {firstName}
          </h1>

          <p className="mt-1 max-w-xl text-sm leading-6 text-[#5f7068]">
            {profile?.role === "salesperson" ? "Your recruitment targets, cohort progress and follow-ups at a glance." : "Institutional recruitment targets, cohort progress and performance at a glance."}
          </p>
        </div>

        <div className="relative z-10 flex items-center gap-2">
          <div className="hidden items-center gap-2 rounded-xl border border-[#dce8dc] bg-white/90 px-3 py-2.5 shadow-sm sm:flex">
            <Icon
              name="calendar"
              size={15}
            />

            <span className="text-[11px] font-semibold text-[#68776f]">
              {formattedDate}
            </span>
          </div>

          <button
            type="button"
            onClick={() =>
              loadDashboard(true)
            }
            disabled={refreshing}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dce6e0] bg-white px-3.5 text-[11px] font-bold text-[#075442] shadow-sm transition hover:border-[#9ad447] hover:bg-[#f7fbf3] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span
              className={
                refreshing
                  ? "animate-spin"
                  : ""
              }
            >
              <Icon
                name="refresh"
                size={14}
              />
            </span>

            {refreshing
              ? "Refreshing"
              : "Refresh"}
          </button>
        </div>
      </header>

      {/* =====================================================
          ERROR
      ===================================================== */}

      {error && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-[#f0ccc7] bg-[#fff8f7] px-4 py-3.5 text-[#9d3127]">
          <Icon
            name="alert"
            size={18}
          />

          <div>
            <p className="text-xs font-bold">
              Dashboard data could not be loaded
            </p>

            <p className="mt-1 text-[11px]">
              {error}
            </p>
          </div>
        </div>
      )}

      {/* =====================================================
          MAIN WORKSPACE
      ===================================================== */}

      <section className="ciu-animate-in ciu-animate-delay-1 grid gap-4 lg:grid-cols-[1.65fr_.85fr]">
        {/* Admissions funnel */}

        <div className="rounded-2xl border border-[#e2e9e5] bg-white shadow-[0_4px_18px_rgba(20,50,40,.035)]">
          <div className="flex items-center justify-between rounded-t-2xl border-b border-[#dfeadd] bg-[#f4f9ef] px-5 py-4">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#819087]">
                Student journey
              </p>

              <h2 className="mt-1 text-base font-black tracking-[-0.02em] text-[#17211b]">
                Recruitment Funnel
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="grid gap-1 text-[10px] font-bold text-[#40584e]">
                <span className="sr-only">Select intake</span>
                <select value={selectedIntake} onChange={(event) => setSelectedIntake(event.target.value)} aria-label="Select recruitment intake" className="min-w-[170px] rounded-lg border border-[#cfded4] bg-white px-3 py-2 text-xs font-semibold text-[#173b2b]">
                  <option value="unassigned">Needs intake assignment</option>
                  <option value="2026-11">November 2026</option>
                  <option value="2027-2">February 2027</option>
                  <option value="2027-4">April 2027</option>
                  <option value="2027-8">August 2027</option>
                  <option value="2027-11">November 2027</option>
                  <option value="2028-2">February 2028</option>
                </select>
              </label>
              <Link
                href="/pipeline"
                className="inline-flex items-center gap-1 text-[10px] font-bold text-[#075442] hover:text-[#5f8e2b]"
              >
                View pipeline
                <Icon name="arrow" size={12} />
              </Link>
            </div>
          </div>

          <div className="p-5">
            <div className="grid gap-3 md:grid-cols-5">
              {funnel.map(
                (stage, index) => (
                  <Link
                    key={stage.label}
                    href={stage.href}
                    aria-label="Open admission stage records"
                    className="ciu-dashboard-link ciu-funnel-stage relative block min-w-0 overflow-hidden rounded-xl border border-[#e0e9e2] p-3"
                    style={{ background: stage.tint }}
                  >
                    <div className="mb-3 min-h-[88px]">
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[11px] font-bold leading-snug text-[#354b3e]">
                          {stage.label}
                        </span>
                        <span className="shrink-0 rounded-full border border-white/80 bg-white/85 px-1.5 py-0.5 text-[9px] font-extrabold text-[#365f3c]">
                          {stage.conversion}%
                        </span>
                      </div>
                      <div className="mt-2 text-[24px] font-extrabold leading-none tracking-tight text-[#183c30]">
                        {stage.value.toLocaleString()}
                      </div>
                      <div className="mt-1.5 text-[10px] font-medium text-[#728177]">
                        records at this stage
                      </div>
                    </div>

                    <div className="relative h-[118px] overflow-hidden rounded-lg border border-white/80 bg-white/75">
                      <div className="absolute inset-x-0 bottom-0 h-full opacity-40" style={{ backgroundImage: "linear-gradient(to top, rgba(255,255,255,.2) 1px, transparent 1px)", backgroundSize: "100% 25%" }} />
                      <div
                        className="absolute bottom-0 left-0 right-0 rounded-t-md transition-all duration-500"
                        style={{
                          height: `${Math.max(stage.ratio, stage.value > 0 ? 8 : 2)}%`,
                          background: `linear-gradient(180deg, ${stage.color} 0%, ${stage.color}ee 100%)`,
                        }}
                      />
                    </div>

                    {index <
                      funnel.length -
                        1 && (
                      <div className="absolute -right-2 top-[105px] z-10 hidden text-[#a5b2ab] md:block">
                        <Icon
                          name="arrow"
                          size={13}
                        />
                      </div>
                    )}
                  </Link>
                ),
              )}
            </div>


          </div>
        </div>

        {/* Intake reconciliation: mutually exclusive buckets that sum to total leads */}
        <section className="mt-4 rounded-2xl border border-[#dfe8e1] bg-white shadow-[0_4px_18px_rgba(20,50,40,.035)]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e6ede7] px-5 py-4">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#819087]">Intake accountability</p>
              <h2 className="mt-1 text-base font-black tracking-[-0.02em] text-[#17211b]">Lead Reconciliation</h2>
              <p className="mt-1 text-xs text-[#728177]">Each lead is counted once. Applied and admitted are combined; enrolled is shown separately.</p>
            </div>
            <div className="rounded-xl border border-[#dce9df] bg-[#f5faf5] px-4 py-2 text-right">
              <div className="text-[10px] font-bold uppercase tracking-wide text-[#62766a]">Total leads</div>
              <div className="text-2xl font-black text-[#075442]">{intakeSummary.reconciliation.reduce((sum, item) => sum + item.count, 0).toLocaleString()} <span className="text-xs font-semibold text-[#728177]">/ {intakeSummary.total.toLocaleString()}</span></div>
            </div>
          </div>
          <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
            {intakeSummary.reconciliation.map((item) => (
              <div key={item.label} className="rounded-xl border border-[#e4ebe5] bg-[#fbfdfb] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-bold text-[#344b3d]">{item.label}</div>
                  <div className="text-xl font-black leading-none text-[#173b2b]">{item.count.toLocaleString()}</div>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-[#7b8980]">{item.description}</p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#e9efea]">
                  <div className="h-full rounded-full bg-[#8bc63f]" style={{ width: `${intakeSummary.total ? item.count / intakeSummary.total * 100 : 0}%` }} />
                </div>
                <p className="mt-1 text-right text-[10px] font-bold text-[#62766a]">{intakeSummary.total ? Math.round(item.count / intakeSummary.total * 100) : 0}% of intake</p>
              </div>
            ))}
          </div>
          <div className="border-t border-[#e6ede7] px-5 py-3 text-xs text-[#53665a]">
            Reconciliation check: <strong>{intakeSummary.reconciliation.reduce((sum, item) => sum + item.count, 0) === intakeSummary.total ? "Balanced — all leads accounted for" : "Mismatch — review lead statuses"}</strong>
          </div>
        </section>

        {/* Today's focus */}

        <div className="rounded-2xl border border-[#e2e9e5] bg-white shadow-[0_4px_18px_rgba(20,50,40,.035)]">
          <div className="flex items-center justify-between rounded-t-2xl border-b border-[#dfeadd] bg-[#f4f9ef] px-5 py-4">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#819087]">
                Daily operations
              </p>

              <h2 className="mt-1 text-base font-black tracking-[-0.02em] text-[#17211b]">
                Today&apos;s Focus
              </h2>
            </div>

            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f0f7e7] text-[#5f8e2b]">
              <Icon
                name="bolt"
                size={15}
              />
            </span>
          </div>

          <div className="divide-y divide-[#edf1ef]">
            {focusItems.map(
              (item) => {
                const tone =
                  item.tone === "amber"
                    ? "bg-[#fff5e7] text-[#b87918]"
                    : item.tone ===
                        "lime"
                      ? "bg-[#f0f7e7] text-[#5f8e2b]"
                      : item.tone ===
                          "dark"
                        ? "bg-[#e8f5ef] text-[#075442]"
                        : "bg-[#eaf4f1] text-[#28765f]";

                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    className="flex items-center justify-between px-5 py-4 transition hover:bg-[#fbfdfb]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}
                      >
                        <Icon
                          name={item.icon}
                          size={16}
                        />
                      </span>

                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-bold text-[#34433b]">
                          {item.label}
                        </p>

                        <p className="mt-0.5 truncate text-[9px] text-[#929e98]">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <div className="ml-3 flex items-center gap-2">
                      <span className="text-lg font-black text-[#17211b]">
                        {item.value}
                      </span>

                      <Icon
                        name="chevron"
                        size={13}
                      />
                    </div>
                  </Link>
                );
              },
            )}
          </div>


        </div>
      </section>

      {/* =====================================================
          ANALYTICS ROW
      ===================================================== */}

      <section className="ciu-animate-in ciu-animate-delay-2 mt-4 grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
        {/* Pipeline overview */}

        <div className="rounded-2xl border border-[#e2e9e5] bg-white shadow-[0_4px_18px_rgba(20,50,40,.035)]">
          <div className="flex items-center justify-between rounded-t-2xl border-b border-[#dfeadd] bg-[#f4f9ef] px-5 py-4">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#819087]">
                Revenue & admissions
              </p>

              <h2 className="mt-1 text-base font-black tracking-[-0.02em] text-[#17211b]">
                Pipeline Overview
              </h2>
            </div>

            <Link
              href="/reports"
              className="text-[10px] font-bold text-[#075442]"
            >
              Reports
            </Link>
          </div>

          <div className="p-5">
            <div className="mb-5 grid grid-cols-2 gap-3">
              <Link href="/pipeline" className="ciu-dashboard-link block rounded-xl bg-[#f6f9f7] px-4 py-3">
                <p className="text-[9px] font-bold uppercase tracking-wide text-[#84938b]">
                  Open value
                </p>

                <p className="mt-1 truncate text-lg font-black text-[#17211b]">
                  {money(
                    stats.pipelineValue,
                  )}
                </p>
              </Link>

              <Link href="/reports" className="ciu-dashboard-link block rounded-xl bg-[#f6f9f7] px-4 py-3">
                <p className="text-[9px] font-bold uppercase tracking-wide text-[#84938b]">
                  Weighted forecast
                </p>

                <p className="mt-1 truncate text-lg font-black text-[#075442]">
                  {money(
                    stats.weightedForecast,
                  )}
                </p>
              </Link>
            </div>

            <div className="space-y-5">
              {pipelineOverview.map(
                (stage, index) => (
                  <Link key={stage.label} href="/pipeline" className="ciu-dashboard-link block rounded-lg px-2 py-1 -mx-2">
                    <div className="mb-2 flex items-center justify-between">
                      <div>
                        <p className="text-[11px] font-bold text-[#34433b]">
                          {stage.label}
                        </p>

                        <p className="mt-0.5 text-[9px] text-[#929e98]">
                          {stage.description}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="text-[11px] font-black text-[#17211b]">
                          {stage.value
                            ? money(
                                stage.value,
                              )
                            : stage.count}
                        </p>

                        <p className="text-[9px] text-[#929e98]">
                          {stage.count}{" "}
                          records
                        </p>
                      </div>
                    </div>

                    <div className="h-2 overflow-hidden rounded-full bg-[#edf1ef]">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${stage.width}%`,
                          background:
                            index === 0
                              ? "#075442"
                              : index ===
                                  1
                                ? "#65a82f"
                                : "#9ad447",
                        }}
                      />
                    </div>
                  </Link>
                ),
              )}
            </div>

            <div className="mt-5 border-t border-[#edf1ef] pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-[#7f8e86]">
                  Average opportunity
                </span>

                <Link href="/pipeline" className="ciu-dashboard-link rounded-md text-[11px] font-black text-[#17211b]">
                  {money(
                    stats.averageDeal,
                  )}
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Performance */}

        <div className="rounded-2xl border border-[#e2e9e5] bg-white shadow-[0_4px_18px_rgba(20,50,40,.035)]">
          <div className="flex items-center justify-between rounded-t-2xl border-b border-[#dfeadd] bg-[#f4f9ef] px-5 py-4">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#819087]">
                Current month
              </p>

              <h2 className="mt-1 text-base font-black tracking-[-0.02em] text-[#17211b]">
                Recruitment Performance
              </h2>
            </div>

            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e8f5ef] text-[#075442]">
              <Icon
                name="chart"
                size={16}
              />
            </span>
          </div>

          <div className="p-5">
            <div className="mb-6 flex items-end justify-between">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wide text-[#87948e]">
                  Lead to enrolment
                </p>

                <Link href="/reports" className="ciu-dashboard-link mt-1 inline-block rounded-md text-3xl font-black tracking-[-0.05em] text-[#075442]">
                  {percentage(
                    stats.conversionRate,
                  )}
                </Link>
              </div>

              <div className="text-right">
                <p className="text-[9px] font-semibold text-[#8c9993]">
                  {performance.leads}{" "}
                  leads
                </p>

                <p className="mt-1 text-[9px] font-semibold text-[#8c9993]">
                  {performance.enrolled}{" "}
                  enrolled
                </p>
              </div>
            </div>

            <div className="flex h-[145px] items-end gap-4 border-b border-l border-[#edf1ef] px-3 pb-0">
              {[
                {
                  label: "Leads",
                  value:
                    performance.leads,
                  color: "#075442",
                },
                {
                  label: "Interested",
                  value:
                    performance.interested,
                  color: "#65a82f",
                },
                {
                  label: "Enrolled",
                  value:
                    performance.enrolled,
                  color: "#9ad447",
                },
              ].map((bar) => {
                const max = Math.max(
                  performance.leads,
                  performance.interested,
                  performance.enrolled,
                  1,
                );

                const height =
                  bar.value > 0
                    ? Math.max(
                        12,
                        (bar.value /
                          max) *
                          100,
                      )
                    : 4;

                return (
                  <Link
                    key={bar.label}
                    href={bar.label === "Enrolled" ? "/pipeline" : "/leads"}
                    aria-label="View chart records"
                    className="ciu-dashboard-link flex h-full flex-1 flex-col justify-end rounded-t-lg"
                  >
                    <div className="mb-1 text-center text-[9px] font-black text-[#55645c]">
                      {bar.value}
                    </div>

                    <div
                      className="mx-auto w-full max-w-[70px] rounded-t-lg transition-all duration-500"
                      style={{
                        height: `${height}%`,
                        background:
                          bar.color,
                      }}
                    />

                    <div className="mt-2 text-center text-[9px] font-bold text-[#7e8b85]">
                      {bar.label}
                    </div>
                  </Link>
                );
              })}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <Link href="/leads" className="ciu-dashboard-link block rounded-xl border border-[#e8eeea] px-3 py-3">
                <p className="text-[9px] font-bold uppercase tracking-wide text-[#8a9791]">
                  Interested rate
                </p>

                <p className="mt-1 text-lg font-black text-[#5f8e2b]">
                  {performance.leads
                    ? percentage(
                        (performance.interested /
                          performance.leads) *
                          100,
                      )
                    : "0%"}
                </p>
              </Link>

              <Link href="/pipeline" className="ciu-dashboard-link block rounded-xl border border-[#e8eeea] px-3 py-3">
                <p className="text-[9px] font-bold uppercase tracking-wide text-[#8a9791]">
                  Enrolment rate
                </p>

                <p className="mt-1 text-lg font-black text-[#075442]">
                  {performance.leads
                    ? percentage(
                        (performance.enrolled /
                          performance.leads) *
                          100,
                      )
                    : "0%"}
                </p>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================
          RECRUITMENT ACTIVITY
      ===================================================== */}
      <section className="ciu-animate-in ciu-animate-delay-3 mt-4 grid gap-4 xl:grid-cols-[1.15fr_1fr_.85fr]" aria-label="Recruitment activity">
        <div className="overflow-hidden rounded-2xl border border-[#e2e9e5] bg-white shadow-[0_4px_18px_rgba(20,50,40,.035)]">
          <div className="border-b border-[#e4ebe6] bg-[#f7faf8] px-5 py-4">
            <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#718078]">Six-month view</p>
            <h2 className="mt-1 text-base font-black text-[#173b2b]">Lead Trends</h2>
          </div>
          <div className="p-5">
            <div className="flex h-36 items-end gap-3 border-b border-l border-[#e8eeea] px-3 pb-0">
              {leadTrend.map((month) => {
                const max = Math.max(...leadTrend.map((item) => item.count), 1);
                const height = month.count > 0 ? Math.max(8, (month.count / max) * 100) : 3;
                return (
                  <Link key={month.label} href="/leads" aria-label="View monthly lead records" className="ciu-dashboard-link flex h-full min-w-0 flex-1 flex-col justify-end rounded-t-md">
                    <span className="mb-1 text-center text-[10px] font-bold text-[#50675b]">{month.count}</span>
                    <div className="mx-auto w-full max-w-[44px] rounded-t-md bg-[#8bc63f]" style={{ height: String(height) + "%" }} />
                    <span className="mt-2 text-center text-[10px] font-semibold text-[#718078]">{month.label}</span>
                  </Link>
                );
              })}
            </div>
            <p className="mt-4 text-xs text-[#718078]">New lead records by month, based on CRM creation dates.</p>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#e2e9e5] bg-white shadow-[0_4px_18px_rgba(20,50,40,.035)]">
          <div className="border-b border-[#e4ebe6] bg-[#f7faf8] px-5 py-4">
            <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#718078]">Quick access</p>
            <h2 className="mt-1 text-base font-black text-[#173b2b]">Reports & Insights</h2>
          </div>
          <div className="space-y-3 p-4">
            <Link href="/reports" className="group flex items-center gap-3 rounded-xl border border-[#e5ece7] p-3 transition hover:border-[#b8d9a7] hover:bg-[#f7fbf8]">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e8f4e0] text-[#075442]"><Icon name="chart" size={17} /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-[#263d31]">CRM Performance Reports</span><span className="mt-0.5 block text-xs text-[#718078]">Review recruitment and team activity</span></span>
              <span className="text-sm font-bold text-[#00695c]">→</span>
            </Link>
            <Link href="/pipeline" className="group flex items-center gap-3 rounded-xl border border-[#e5ece7] p-3 transition hover:border-[#b8d9a7] hover:bg-[#f7fbf8]">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e8f4e0] text-[#075442]"><Icon name="layers" size={17} /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-[#263d31]">Admissions Pipeline</span><span className="mt-0.5 block text-xs text-[#718078]">Track students by admission stage</span></span>
              <span className="text-sm font-bold text-[#00695c]">→</span>
            </Link>
            <Link href="/marketing" className="group flex items-center gap-3 rounded-xl border border-[#e5ece7] p-3 transition hover:border-[#b8d9a7] hover:bg-[#f7fbf8]">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e8f4e0] text-[#075442]"><Icon name="bolt" size={17} /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-[#263d31]">Campaign Activity</span><span className="mt-0.5 block text-xs text-[#718078]">Open campaigns and lead generation</span></span>
              <span className="text-sm font-bold text-[#00695c]">→</span>
            </Link>
            <Link href="/strategy" className="group flex items-center gap-3 rounded-xl border border-[#e5ece7] p-3 transition hover:-translate-y-0.5 hover:border-[#b8d9a7] hover:bg-[#f7fbf8] hover:shadow-sm">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e8f4e0] text-[#075442]"><Icon name="chart" size={17} /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-[#263d31]">Strategy & Planning</span><span className="mt-0.5 block text-xs text-[#718078]">Annual targets, budgets and outcomes</span></span>
              <span className="text-sm font-bold text-[#00695c]">→</span>
            </Link>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#e2e9e5] bg-white shadow-[0_4px_18px_rgba(20,50,40,.035)]">
          <div className="flex items-center justify-between border-b border-[#e4ebe6] bg-[#f7faf8] px-5 py-4">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#718078]">Next actions</p>
              <h2 className="mt-1 text-base font-black text-[#173b2b]">Upcoming Follow-ups</h2>
            </div>
            <Link href="/leads" className="text-xs font-bold text-[#00695c] hover:underline">View all →</Link>
          </div>
          <div className="divide-y divide-[#edf1ef]">
            {upcomingFollowUps.length ? upcomingFollowUps.map((lead) => (
              <Link key={lead.id} href="/leads" className="flex items-start gap-3 px-4 py-3 transition hover:bg-[#f8fbf9]">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#edf6ef] text-sm text-[#00695c]">↗</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-[#263d31]">{lead.name || lead.ciu_number || "Unnamed lead"}</p>
                  <p className="mt-1 text-[10px] text-[#718078]">{new Date(lead.next_follow_up_at as string).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
                </div>
              </Link>
            )) : <p className="px-4 py-8 text-sm text-[#718078]">No follow-ups have been scheduled.</p>}
          </div>
          <div className="border-t border-[#edf1ef] bg-[#fbfdfb] px-4 py-3">
            <Link href="/marketing" className="text-xs font-bold text-[#00695c] hover:underline">Open Marketing &amp; Campaigns →</Link>
          </div>
        </div>
      </section>

      {/* =====================================================
          ALUMNI & PARTNERSHIPS REPORT
      ===================================================== */}
      <section className="ciu-animate-in ciu-animate-delay-4 mt-4 grid gap-4 lg:grid-cols-2" aria-label="Alumni and partnerships reports">
        <div className="group rounded-2xl border border-[#e2e9e5] bg-white p-5 shadow-[0_4px_18px_rgba(20,50,40,.035)] transition-all duration-200 hover:-translate-y-1 hover:border-[#b9d9a1] hover:shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.12em] text-[#718078]">Community report</p>
              <h2 className="mt-1 text-lg font-bold text-[#173b2b]">Alumni Overview</h2>
              <p className="mt-1 text-sm text-[#718078]">Alumni records and verification progress</p>
              {!alumniReportAvailable && <p className="mt-1 text-xs text-amber-700">Summary unavailable for this account</p>}
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e8f4f0] text-[#00695c]">
              <Icon name="users" size={19} />
            </span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Link href="/alumni" className="ciu-dashboard-link block rounded-xl bg-[#f7faf8] p-3">
              <p className="text-xs font-medium text-[#718078]">Total alumni</p>
              <p className="mt-1 text-2xl font-black text-[#173b2b]">{alumniReportAvailable ? alumniCounts.total.toLocaleString() : "—"}</p>
            </Link>
            <Link href="/alumni" className="ciu-dashboard-link block rounded-xl bg-[#f7faf8] p-3">
              <p className="text-xs font-medium text-[#718078]">Verified</p>
              <p className="mt-1 text-2xl font-black text-[#00695c]">{alumniReportAvailable ? alumniCounts.verified.toLocaleString() : "—"}</p>
            </Link>
            <Link href="/alumni" className="ciu-dashboard-link block rounded-xl bg-[#f7faf8] p-3">
              <p className="text-xs font-medium text-[#718078]">Pending review</p>
              <p className="mt-1 text-2xl font-black text-[#8a6420]">{alumniReportAvailable ? Math.max(0, alumniCounts.total - alumniCounts.verified).toLocaleString() : "—"}</p>
            </Link>
          </div>
          <Link href="/alumni" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#00695c] hover:underline">
            Open Alumni register <Icon name="chevron" size={14} />
          </Link>
        </div>

        <div className="group rounded-2xl border border-[#e2e9e5] bg-white p-5 shadow-[0_4px_18px_rgba(20,50,40,.035)] transition-all duration-200 hover:-translate-y-1 hover:border-[#b9d9a1] hover:shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.12em] text-[#718078]">Relationship report</p>
              <h2 className="mt-1 text-lg font-bold text-[#173b2b]">Partnerships Overview</h2>
              <p className="mt-1 text-sm text-[#718078]">Partner pipeline and active relationships</p>
              {!partnershipReportAvailable && <p className="mt-1 text-xs text-amber-700">Summary unavailable for this account</p>}
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f0f7e7] text-[#5f8e2b]">
              <Icon name="layers" size={19} />
            </span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Link href="/partnerships" className="ciu-dashboard-link block rounded-xl bg-[#f7faf8] p-3">
              <p className="text-xs font-medium text-[#718078]">Total partners</p>
              <p className="mt-1 text-2xl font-black text-[#173b2b]">{partnershipReportAvailable ? partnershipRecords.length.toLocaleString() : "—"}</p>
            </Link>
            <Link href="/partnerships" className="ciu-dashboard-link block rounded-xl bg-[#f7faf8] p-3">
              <p className="text-xs font-medium text-[#718078]">Active</p>
              <p className="mt-1 text-2xl font-black text-[#00695c]">{partnershipReportAvailable ? partnershipRecords.filter((item) => (item.status || "").toLowerCase() === "active").length.toLocaleString() : "—"}</p>
            </Link>
            <Link href="/partnerships" className="ciu-dashboard-link block rounded-xl bg-[#f7faf8] p-3">
              <p className="text-xs font-medium text-[#718078]">In negotiation</p>
              <p className="mt-1 text-2xl font-black text-[#8a6420]">{partnershipReportAvailable ? partnershipRecords.filter((item) => ["negotiation", "engaging"].includes((item.status || "").toLowerCase())).length.toLocaleString() : "—"}</p>
            </Link>
          </div>
          <Link href="/partnerships" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#00695c] hover:underline">
            Open Partnerships register <Icon name="chevron" size={14} />
          </Link>
        </div>
      </section>

      {/* =====================================================
          LOWER WORKSPACE
      ===================================================== */}

      <section className="ciu-animate-in ciu-animate-delay-5 mt-4 grid gap-4 md:grid-cols-3">
        <Link
          href="/leads"
          className="group flex items-center justify-between rounded-xl border border-[#e2e9e5] bg-white px-4 py-3.5 shadow-[0_3px_14px_rgba(20,50,40,.025)] transition hover:border-[#b9d9a1] hover:shadow-md"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#e8f5ef] text-[#075442]">
              <Icon
                name="users"
                size={16}
              />
            </span>

            <div>
              <p className="text-[11px] font-bold text-[#34433b]">
                Manage leads
              </p>

              <p className="mt-0.5 text-[9px] text-[#929e98]">
                Review prospects and
                follow-ups
              </p>
            </div>
          </div>

          <Icon
            name="chevron"
            size={13}
          />
        </Link>

        <Link
          href="/pipeline"
          className="group flex items-center justify-between rounded-xl border border-[#e2e9e5] bg-white px-4 py-3.5 shadow-[0_3px_14px_rgba(20,50,40,.025)] transition hover:border-[#b9d9a1] hover:shadow-md"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f0f7e7] text-[#5f8e2b]">
              <Icon
                name="layers"
                size={16}
              />
            </span>

            <div>
              <p className="text-[11px] font-bold text-[#34433b]">
                Manage pipeline
              </p>

              <p className="mt-0.5 text-[9px] text-[#929e98]">
                Move applications through
                stages
              </p>
            </div>
          </div>

          <Icon
            name="chevron"
            size={13}
          />
        </Link>

        <Link
          href="/reports"
          className="group flex items-center justify-between rounded-xl border border-[#e2e9e5] bg-white px-4 py-3.5 shadow-[0_3px_14px_rgba(20,50,40,.025)] transition hover:border-[#b9d9a1] hover:shadow-md"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eaf4f1] text-[#28765f]">
              <Icon
                name="chart"
                size={16}
              />
            </span>

            <div>
              <p className="text-[11px] font-bold text-[#34433b]">
                View reports
              </p>

              <p className="mt-0.5 text-[9px] text-[#929e98]">
                Analyse admissions
                performance
              </p>
            </div>
          </div>

          <Icon
            name="chevron"
            size={13}
          />
        </Link>
      </section>

      {/* =====================================================
          FOOTER
      ===================================================== */}

      <footer className="flex flex-col items-center justify-between gap-2 px-1 py-5 sm:flex-row">
        <p className="text-[9px] font-medium text-[#a0aaa5]">
          CIU Admissions & Business Management
          System
        </p>

        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-[#7fbe3b]" />

          <span className="text-[9px] font-semibold text-[#89958f]">
            System connected
          </span>

          <span className="text-[#c4cbc7]">
            â€¢
          </span>

          <Link href="/tasks" className="ciu-dashboard-link rounded px-1 text-[9px] text-[#89958f]">
            {stats.completedTasks} tasks
            completed
          </Link>
        </div>
      </footer>
    </div>
  );
}






