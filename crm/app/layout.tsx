import "./globals.css";
import type { Metadata, Viewport } from "next";
import MobileInstallPrompt from "../components/MobileInstallPrompt";
import CRMLayout from "../components/CRMLayout";

export const metadata: Metadata = {
  title: "CIU CRM | Clarke International University",
  description: "Secure recruitment and student engagement CRM for Clarke International University.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "CIU CRM",
  },
  applicationName: "CIU CRM",
};

export const viewport: Viewport = {
  themeColor: "#08734f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <CRMLayout>{children}</CRMLayout>
        <MobileInstallPrompt />
      </body>
    </html>
  );
}