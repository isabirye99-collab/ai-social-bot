"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const DISMISSED_KEY = "ciu_crm_install_prompt_dismissed";

export default function MobileInstallPrompt() {
  const pathname = usePathname();
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [iosInstructions, setIosInstructions] = useState(false);
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    const isPublicRoute = pathname === "/login" || pathname === "/lead-capture" || pathname.startsWith("/lead-capture/") || pathname === "/walk-in-inquiry" || pathname.startsWith("/walk-in-inquiry/");
    if (isPublicRoute) {
      setVisible(false);
      return;
    }

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setStandalone(isStandalone);
    if (isStandalone) return;

    try {
      if (window.localStorage.getItem(DISMISSED_KEY) === "true") return;
    } catch {}

    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!isMobile) return;

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
      setVisible(true);
    };

    const onAppInstalled = () => {
      setVisible(false);
      setPromptEvent(null);
      setStandalone(true);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);

    if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      setVisible(true);
      setIosInstructions(true);
    }

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.warn("CIU CRM service worker registration failed", error);
      });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, [pathname]);

  async function install() {
    if (!promptEvent) {
      setIosInstructions(true);
      return;
    }
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") setVisible(false);
    setPromptEvent(null);
  }

  function dismiss() {
    setVisible(false);
    setIosInstructions(false);
    try {
      window.localStorage.setItem(DISMISSED_KEY, "true");
    } catch {}
  }

  if (!visible || standalone) return null;

  return (
    <aside
      aria-label="Install CIU CRM"
      style={{
        position: "fixed",
        zIndex: 80,
        left: 12,
        right: 12,
        bottom: "max(12px, env(safe-area-inset-bottom))",
        maxWidth: 520,
        margin: "0 auto",
        padding: "15px 16px",
        border: "1px solid #cde5d6",
        borderRadius: 18,
        background: "#ffffff",
        color: "#173b2b",
        boxShadow: "0 12px 40px rgba(7, 84, 61, .18)",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        <img src="/ciu-crm-app-icon.svg" alt="" width={44} height={44} style={{ borderRadius: 12, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ display: "block", fontSize: 14 }}>Add CIU CRM to your phone</strong>
          <p style={{ margin: "5px 0 12px", color: "#60766a", fontSize: 12, lineHeight: 1.5 }}>
            Open the CRM quickly from your home screen. This installs the web app; the native Android and iPhone app is distributed separately.
          </p>
          {iosInstructions ? (
            <p style={{ margin: "0 0 12px", fontSize: 12, lineHeight: 1.5 }}>
              In Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
            </p>
          ) : null}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {!iosInstructions ? (
              <button onClick={() => void install()} style={{ background: "#08734f", color: "#fff", border: 0, borderRadius: 10, padding: "10px 13px", fontWeight: 700, fontSize: 12 }}>
                Install web app
              </button>
            ) : null}
            <button onClick={dismiss} style={{ background: "#f1f6f2", color: "#315343", border: "1px solid #dce8df", borderRadius: 10, padding: "10px 13px", fontWeight: 700, fontSize: 12 }}>
              Not now
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}