"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "ciu-crm-selected-intake-v2";
const DEFAULT_INTAKE = "all";
const isValidIntake = (value: string) =>
  value === "all" ||
  value === "unassigned" ||
  /^\d{4}-(?:[1-9]|1[0-2])$/.test(value);

export function useIntakeSelection() {
  const [selectedIntake, setSelectedIntake] = useState(DEFAULT_INTAKE);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && isValidIntake(saved)) setSelectedIntake(saved);
    } catch {
      // Storage may be disabled; the page still works with the default intake.
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, selectedIntake);
    } catch {
      // Storage may be disabled; keep the in-page selection.
    }
  }, [selectedIntake]);

  return [selectedIntake, setSelectedIntake] as const;
}
