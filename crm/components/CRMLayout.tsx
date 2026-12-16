"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useState, type CSSProperties } from "react";
import { createClient } from "@/lib/supabase/client";
import { getEffectiveModules, type CrmModule, type CrmRole } from "@/lib/permissions";

type Orientation = "vertical" | "horizontal";

type BrandingPreferences = {
  crmName?: string;
  organizationName?: string;
  tagline?: string;
  navigationOrientation?: Orientation;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  bannerImageDataUrl?: string;
};

type NavItem = {
  label: string;
  href: string;
  module: CrmModule;
};

const nav: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", module: "dashboard" },
  { label: "Leads", href: "/leads", module: "leads" },
  { label: "Walk-ins & Front Desk", href: "/walk-ins", module: "walk_ins" },
  { label: "School Database", href: "/schools", module: "schools" },
  { label: "Student Enrolment", href: "/enrolment", module: "pipeline" },
  { label: "Tasks", href: "/tasks", module: "tasks" },
  { label: "School Phone Inquiries", href: "/call-centre", module: "call_centre" },
  { label: "WhatsApp Enquiries", href: "/whatsapp", module: "whatsapp" },
  { label: "Student Sources & Referrals", href: "/student-sources", module: "student_sources" },
  { label: "Strategy & Planning", href: "/strategy", module: "strategy" },
  { label: "Partnerships", href: "/partnerships", module: "partnerships" },
  { label: "Alumni", href: "/alumni", module: "alumni" },
  { label: "Short Courses", href: "/shortcourses", module: "shortcourses" },
  { label: "Reports", href: "/reports", module: "reports" },
  { label: "Settings", href: "/settings", module: "settings" },
];

const LOGO_KEY = "ciu_crm_logo";
const PREFERENCES_KEY = "ciu_crm_preferences";
const DEFAULT_BRANDING: Required<BrandingPreferences> = {
  crmName: "CIU Business CRM",
  organizationName: "Clarke International University",
  tagline: "Lead Â· Innovate Â· Transform",
  navigationOrientation: "vertical",
  primaryColor: "#00695c",
  secondaryColor: "#8bc63f",
  accentColor: "#36a6c5",
  bannerImageDataUrl: "",
};

function isOrientation(value: unknown): value is Orientation {
  return value === "vertical" || value === "horizontal";
}

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

export default function CRMLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [logo, setLogo] = useState("/ciu-seal-color.svg");
  const [bannerImage, setBannerImage] = useState("");
  const [branding, setBranding] = useState<Required<BrandingPreferences>>(DEFAULT_BRANDING);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [role, setRole] = useState<CrmRole | null>(null);
  const [modulePermissions, setModulePermissions] = useState<string[] | null>(null);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    const applyPreferences = (value: unknown) => {
      if (!value || typeof value !== "object") return;
      const prefs = value as BrandingPreferences;
      if (typeof prefs.bannerImageDataUrl === "string") setBannerImage(prefs.bannerImageDataUrl);

      setBranding((current) => ({
        ...current,
        ...(typeof prefs.crmName === "string" && prefs.crmName.trim()
          ? { crmName: prefs.crmName.trim() }
          : {}),
        ...(typeof prefs.organizationName === "string"
          ? { organizationName: prefs.organizationName }
          : {}),
        ...(typeof prefs.tagline === "string" ? { tagline: prefs.tagline } : {}),
        ...(isOrientation(prefs.navigationOrientation)
          ? { navigationOrientation: prefs.navigationOrientation }
          : isOrientation((prefs as BrandingPreferences & { layoutOrientation?: string }).layoutOrientation)
            ? { navigationOrientation: (prefs as BrandingPreferences & { layoutOrientation?: Orientation }).layoutOrientation! }
            : {}),
        ...(isHexColor(prefs.primaryColor) ? { primaryColor: prefs.primaryColor } : {}),
        ...(isHexColor(prefs.secondaryColor) ? { secondaryColor: prefs.secondaryColor } : {}),
        ...(isHexColor(prefs.accentColor) ? { accentColor: prefs.accentColor } : {}),
      }));
    };

    const loadSettings = async () => {
      try {

        const localPreferences = window.localStorage.getItem(PREFERENCES_KEY);
        if (localPreferences) {
          try {
            applyPreferences(JSON.parse(localPreferences));
          } catch {
            // Ignore malformed local preferences and continue to Supabase.
          }
        }

        const { data, error } = await supabase
          .from("crm_settings")
          .select("logo_data_url, preferences")
          .eq("id", 1)
          .maybeSingle();

        if (!active || error || !data) return;

        applyPreferences(data.preferences);
      } catch (error) {
        console.error("Unable to load CRM branding settings:", error);
      }
    };

    const handleBrandingUpdated = (event: Event) => {
      const detail = (event as CustomEvent<BrandingPreferences & { logo?: string }>).detail;
      if (!detail) {
        void loadSettings();
        return;
      }

      if (typeof detail.logo === "string") {
        setLogo(detail.logo);
        try {
          window.localStorage.setItem(LOGO_KEY, detail.logo);
        } catch {}
      }

      applyPreferences(detail);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === LOGO_KEY && typeof event.newValue === "string") {
        setLogo(event.newValue);
      }
      if (event.key === PREFERENCES_KEY && event.newValue) {
        try {
          applyPreferences(JSON.parse(event.newValue));
        } catch {}
      }
    };

    const loadUser = async () => {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;

        if (!user) {
          if (active) {
            setUserEmail("");
            setRole(null);
            setModulePermissions(null);
          }
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role, module_permissions, is_active")
          .eq("id", user.id)
          .maybeSingle();

        if (profileError) throw profileError;
        if (!active) return;

        setUserEmail(user.email || "");
        setRole((profile?.role as CrmRole) || null);
        setModulePermissions(
          profile?.module_permissions == null
            ? null
            : (profile.module_permissions as string[]),
        );
      } catch (error) {
        console.error("Unable to load CRM user permissions:", error);
        if (active) {
          setRole(null);
          setModulePermissions([]);
        }
      }
    };

    void loadSettings();
    void loadUser();

    // Refresh navigation permissions whenever Supabase authentication changes.
    // The callback schedules the profile read outside Supabase's auth callback
    // to avoid holding its internal auth lock while querying the database.
    const { data: authListener } = supabase.auth.onAuthStateChange(() => {
      window.setTimeout(() => {
        if (active) void loadUser();
      }, 0);
    });

    window.addEventListener("ciu-crm-logo-updated", handleBrandingUpdated);
    window.addEventListener("storage", handleStorage);

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
      window.removeEventListener("ciu-crm-logo-updated", handleBrandingUpdated);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const isPublicFormRoute =
    pathname === "/lead-capture" ||
    pathname === "/student-source-survey" ||
    pathname === "/walk-in-inquiry" ||
    pathname.startsWith("/short-courses/apply");

  if (pathname === "/login") return <>{children}</>;

  if (isPublicFormRoute) {
    return (
      <div style={{ minHeight: "100vh", background: "#f5f8f6" }}>
        <header
          aria-label="Clarke International University"
          style={{
            minHeight: 112,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "18px 20px",
            background: "#ffffff",
            borderBottom: "1px solid #e2ebe5",
          }}
        >
          <img
            src={logo || "/ciu-seal-color.svg"}
            alt="Clarke International University logo"
            style={{ display: "block", width: 82, height: 82, objectFit: "contain" }}
          />
        </header>
        {children}
      </div>
    );
  }

  const horizontal = branding.navigationOrientation === "horizontal";
  const allowedModules = getEffectiveModules(role, modulePermissions);
  const visibleNav = nav.filter((item) => allowedModules.includes(item.module));
  const isActive = (href: string) =>
    href === "/dashboard"
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);

  const initials =
    userEmail.split("@")[0].split(/[.\s_-]+/).filter(Boolean).slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase()).join("") || "U";

  const headerBrand = (
    <Link href="/dashboard" className="flex min-w-0 items-center gap-3 no-underline">
      <div
        className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-2"
        style={{ border: "1px solid #e2e8f0" }}
      >
        {logo ? (
          <img
            src={logo}
            alt="Organization logo"
            className="block max-h-full max-w-full object-contain"
          />
        ) : (
          <span className="text-xl font-black" style={{ color: branding.primaryColor }}>
            CIU
          </span>
        )}
      </div>
      <div className="min-w-0">
        <div className="truncate text-base font-bold" style={{ color: "#173b2b" }}>{branding.crmName}</div>
        <div className="truncate text-xs font-medium" style={{ color: "#6b7f74" }}>
          {branding.tagline}
        </div>
      </div>
    </Link>
  );

  const navLinks = (
    <nav
      aria-label="Main navigation"
      className={horizontal
        ? "flex min-w-0 flex-1 items-center justify-center gap-1 overflow-x-auto px-1 py-1"
        : "flex-1 space-y-1 overflow-y-auto px-3 py-5"}
    >
      {visibleNav.map((item) => (
        <Fragment key={item.href}>
        <Link
          href={item.href}
          onClick={() => setMobileOpen(false)}
          className={`${horizontal
            ? "shrink-0 whitespace-nowrap rounded-xl px-4 py-3 text-sm font-semibold transition-all"
            : "flex items-center rounded-xl px-4 py-3 text-sm font-semibold transition-all"} ${isActive(item.href) ? "text-[#123f35]" : horizontal ? "text-slate-600 hover:text-emerald-900 hover:bg-emerald-50"  : "text-[#29483a] hover:text-[#075442] hover:bg-[#edf6ef]"}`}
          style={{
            background: isActive(item.href) ? "#e8f6d8" : "transparent",
            boxShadow: isActive(item.href) && !horizontal ? "inset 4px 0 0 #65a30d" : "none",
          }}
        >
          {item.label}
        </Link>
        {item.label === "Partnerships" && isActive(item.href) && (
          <div className={horizontal ? "flex shrink-0 items-center gap-1 border-l border-slate-200 pl-2" : "ml-4 space-y-1 border-l-2 border-emerald-100 py-1 pl-3"}>
            <Link
              href="/partnerships/mous"
              onClick={() => setMobileOpen(false)}
              className={horizontal ? "shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold" : "block rounded-lg px-3 py-2 text-sm font-bold"}
              style={{ color: isActive("/partnerships/mous") ? "#075442" : "#29483a", background: isActive("/partnerships/mous") ? "#e8f6d8" : "transparent" }}
            >
              MOU
            </Link>
            {(pathname.startsWith("/partnerships/mous") || pathname === "/partnerships/work") && (<div className={horizontal ? "flex items-center gap-1" : "ml-3 space-y-1 border-l border-slate-200 pl-2"}>
              {[
                { label: "Daily Work", href: "/partnerships/work" },
                { label: "MOU Register", href: "/partnerships/mous" },
                { label: "Quarterly Reviews", href: "/partnerships/mous/reviews" },
                { label: "Commitments", href: "/partnerships/mous/commitments" },
                { label: "Performance", href: "/partnerships/mous/performance" },
              ].map((subItem) => (
                <Link
                  key={subItem.href}
                  href={subItem.href}
                  onClick={() => setMobileOpen(false)}
                  className={horizontal
                    ? "shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-colors"
                    : "block rounded-lg px-3 py-2 text-sm font-medium transition-colors"}
                  style={{
                    color: (subItem.href === "/partnerships/mous" ? pathname === subItem.href : isActive(subItem.href)) ? "#075442" : "#5b7065",
                    background: (subItem.href === "/partnerships/mous" ? pathname === subItem.href : isActive(subItem.href)) ? "#e8f6d8" : "transparent",
                  }}
                >
                  {subItem.label}
                </Link>
              ))}
            </div>)}
          </div>
        )}
        </Fragment>
      ))}
    </nav>
  );

  return (
    <div
      className={horizontal ? "flex min-h-screen flex-col" : "min-h-screen"}
      data-navigation-orientation={branding.navigationOrientation}
      style={{
        background: "#f7faf8",
        ["--ciu-primary" as string]: branding.primaryColor,
        ["--ciu-secondary" as string]: branding.secondaryColor,
        ["--brand" as string]: branding.primaryColor,
        ["--brand-dark" as string]: "color-mix(in srgb, " + branding.primaryColor + " 84%, black)",
        ["--ciu-accent" as string]: branding.accentColor,
        ["--brand-light" as string]: "color-mix(in srgb, " + branding.secondaryColor + " 16%, white)",
        ["--accent" as string]: branding.secondaryColor,
        ["--ciu-green" as string]: branding.primaryColor,
        ["--ciu-green-dark" as string]: branding.primaryColor,
        ["--ciu-green-deep" as string]: branding.primaryColor,
        ["--ciu-lime" as string]: branding.secondaryColor,
        ["--ciu-lime-soft" as string]: "color-mix(in srgb, " + branding.secondaryColor + " 12%, white)",
        ["--ciu-mint" as string]: "color-mix(in srgb, " + branding.secondaryColor + " 8%, white)",
      } as CSSProperties}
    >
      {mobileOpen && !horizontal && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/30 lg:hidden"
        />
      )}

      <aside
        className={horizontal
          ? "relative z-30 flex w-full items-center gap-x-4 border-b border-slate-200 bg-white px-5 py-3 shadow-sm"
          : `fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-slate-200 bg-white shadow-[8px_0_30px_rgba(15,23,42,0.04)] transition-transform duration-200 lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
        style={{ background: "#ffffff", borderColor: "#e2e8f0" }}
      >
        <div className={horizontal ? "flex shrink-0 items-center" : "flex min-h-24 items-center border-b border-slate-100 px-5 py-5"}
          style={{ borderColor: "#edf2ef", background: "#ffffff" }}>
          {headerBrand}
        </div>
        {navLinks}
        {horizontal && (
          <div className="ml-auto flex shrink-0 items-center justify-end gap-3">
            <span className="max-w-48 truncate text-sm text-slate-600">{userEmail || "Authenticated user"}</span>
            <button
              type="button"
              onClick={async () => {
                const supabase = createClient();
                const { error } = await supabase.auth.signOut();
                if (error) {
                  alert(error.message);
                  return;
                }
                window.location.replace("/login");
              }}
              className="rounded-lg bg-lime-400 px-4 py-2 text-sm font-bold text-emerald-950 transition-colors hover:bg-lime-300"
            >
              Sign out
            </button>
          </div>
        )}

        {!horizontal && (
          <div className="border-t border-[#e7eee9] p-4">
            <div className="mb-3 flex items-center gap-3 rounded-xl border border-[#e2ece5] bg-[#f7faf8] p-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lime-100 text-xs font-bold text-emerald-900">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#203b2f]">{userEmail || "Authenticated user"}</p>
                <p className="text-xs text-[#718078]">{branding.organizationName}</p>
              </div>
            </div>
            <button type="button" onClick={async () => {
              const supabase = createClient();
              const { error } = await supabase.auth.signOut();
              if (error) {
                alert(error.message);
                return;
              }
              window.location.replace("/login");
            }} className="w-full rounded-lg border border-[#d4e5d9] bg-white px-3 py-2.5 text-sm font-bold text-[#075442] transition-colors hover:bg-[#edf6ef]">
              Sign out
            </button>
          </div>
        )}
      </aside>

      <div className={horizontal ? "min-w-0 flex-1" : "lg:pl-72"}>
        {!horizontal && (
          <header className="sticky top-0 z-30 hidden h-[68px] items-center justify-between border-b border-[#e4ebe6] bg-white/95 px-7 shadow-[0_2px_12px_rgba(23,50,44,.025)] backdrop-blur lg:flex">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#789087]">Clarke International University</p>
              <p className="mt-0.5 text-sm font-bold text-[#173b2b]">Recruitment &amp; Admissions Workspace</p>
            </div>
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d7e8dc] bg-[#edf6ef] text-xs font-extrabold text-[#075442]">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="max-w-[260px] truncate text-sm font-bold text-[#203b2f]">{userEmail || "Authenticated user"}</p>
                <p className="text-xs text-[#718078]">{role ? role.replace(/_/g, " ") : "CIU CRM user"}</p>
              </div>
            </div>
          </header>
        )}
        {!horizontal && (
          <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white px-4 lg:hidden">
            <button type="button" onClick={() => setMobileOpen(true)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700">
              Menu
            </button>
            <span className="truncate text-sm font-bold text-slate-900">{branding.crmName}</span>
          </header>
        )}

        <main
          className={!["/alumni", "/login"].some((route) => pathname === route || pathname.startsWith(route + "/")) ? "min-h-screen ciu-shared-banner-active" : "min-h-screen"}
          style={!["/alumni", "/login"].some((route) => pathname === route || pathname.startsWith(route + "/")) ? ({
            ["--ciu-shared-banner-image" as string]: bannerImage
              ? `linear-gradient(90deg, rgba(0,83,59,.90) 0%, rgba(0,95,68,.70) 54%, rgba(0,95,68,.25) 100%), url("${bannerImage}")`
              : "linear-gradient(110deg, #00543d 0%, #00695c 60%, #4d8b70 100%)",
          } as React.CSSProperties) : undefined}
        >
          {children}
        </main>
      </div>

      {!horizontal && (
        <nav
          className="fixed inset-x-0 bottom-0 z-30 flex gap-1 overflow-x-auto border-t border-slate-200 bg-white px-2 shadow-lg lg:hidden"
          aria-label="Mobile navigation"
          style={{ paddingBottom: "max(env(safe-area-inset-bottom), 4px)", scrollbarWidth: "thin" }}
        >
          {visibleNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`flex min-h-14 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-3 py-3 text-xs font-semibold transition-colors ${isActive(item.href) ? "bg-[#e8f6d8] text-[#075442]" : "text-slate-500 hover:bg-emerald-50 hover:text-emerald-800"}`}
            >
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}






