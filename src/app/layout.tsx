import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VitalPath — Personalized Metabolic & Health Assessment",
  description:
    "2-minute science-backed health assessment with server-side persistence, metabolic calculation, and personalized weight projection.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-cream-100 text-sage-900 font-sans selection:bg-coral-500/20">
        {children}
      </body>
    </html>
  );
}
