export function normalizeRecruitmentStage(value: string | null | undefined) {
  return (value || "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

const ADMISSION_STAGES = new Set([
  "admitted",
  "admission",
  "admission confirmed",
  "admitted student",
  "applied/admitted",
  "accepted",
  "offer made",
  "acceptance paid",
  "acceptance fee paid",
  "paid acceptance fee",
  "enrolled",
  "registered",
  "registration complete",
  "student registered",
]);

const ENROLLED_STAGES = new Set([
  "enrolled",
  "registered",
  "registration complete",
  "student registered",
]);

export function isAdmissionStage(value: string | null | undefined) {
  return ADMISSION_STAGES.has(normalizeRecruitmentStage(value));
}

export function isEnrolledStage(value: string | null | undefined) {
  return ENROLLED_STAGES.has(normalizeRecruitmentStage(value));
}
