import type { Metadata, Viewport } from "next";
import "./globals.css";
import "@/components/assessment-reading-polish.css";
import "@/components/product-pages.css";
import { AppThemeProvider } from "@/components/app-theme";
import { BRAND_NAME, BRAND_SHORT_NAME, BRAND_TAGLINE } from "@/components/brand";
import { AuthProvider } from "@/components/auth-provider";
import { BundleQuizAvailabilityGuard } from "@/components/bundle-quiz-availability-guard";
import { GlobalKeyboardShortcuts } from "@/components/global-keyboard-shortcuts";
import { LocaleProvider } from "@/components/locale-provider";
import { InstructorTeachingProvider } from "@/components/teaching-scope";
import { UxProvider } from "@/components/ux-provider";
import { VisitorCounter } from "@/components/visitor-counter";
import "@/components/interaction-foundations.css";
import "@/components/notification-interactions.css";
import "@/components/continuity.css";
import "@/components/phase3-learning.css";
import "@/components/phase4-polish.css";
import "@/components/phase-five-ux.css";
import "@/components/phase-five-shell.css";
import "@/components/phase-five-achievements.css";
import "@/components/completion-ux.css";
import "@/components/notebook-completion.css";
import "@/components/study-guides-completion.css";
import "@/components/bundles-completion.css";
import "@/components/bundle-sidebar-fix.css";
import "@/components/bundle-quiz-availability.css";
import "@/components/settings-completion.css";
import "@/components/assessment-authoring-completion.css";
import "@/components/admin-operations-completion.css";
import "@/components/frontend-route-theme-audit.css";
import "@/components/dashboard-visual-fix.css";
import "@/components/internal-medical-visuals.css";
import "@/components/flashcard-3d.css";
import "@/components/google-auth.css";
import "@/components/locale.css";
import "@/components/platform-completion.css";
import "@/components/mobile-completion.css";
import "@/components/runtime-performance.css";
import "@/components/reference-light-palette.css";
import "@/components/reference-light-palette-exact.css";
import "@/components/reference-light-palette-metallic.css";
import "@/components/brand-light-navbar.css";
import "@/components/assessment-session-responsive-fix.css";
import "@/components/logout-modal-polish.css";
import "@/components/section9-polish.css";
import "@/components/final-theme-fixes.css";
import "@/components/release-regression-fixes.css";
import "@/components/register-submit-fix.css";
import "@/components/requested-ui-alignment-fixes.css";
import "@/components/public-home-viewport-fix.css";
import "@/components/student-navbar-spacing-fix.css";
import "@/components/requested-product-polish.css";
import "@/components/authenticated-mobile-rendering-fix.css";
import "@/components/assessment-authoring-mobile-fix.css";

import "@/components/readable-ui.css";
import "@/components/public-and-study.css";
import "@/components/theme-motion.css";
import "@/components/living-study.css";
import "@/components/lamp-style.css";
import "@/components/neuron-field.css";

export const metadata: Metadata = {
  title: BRAND_NAME,
  description: BRAND_TAGLINE,
  // Name under the icon when the site is added to a phone's home screen. Left as a normal
  // browser shortcut: a standalone app would have its own sign-in and use up a device.
  appleWebApp: { capable: false, title: BRAND_SHORT_NAME },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning>
    <head>
      {/* Blocking on purpose: next/script runs it only once the bundle has loaded, after the wrong theme has been painted. */}
      {/* eslint-disable-next-line @next/next/no-sync-scripts */}
      <script src="/preference-bootstrap.js" />
      {/* eslint-disable-next-line @next/next/no-sync-scripts */}
      <script src="/early-input.js" />
    </head>
    <body><LocaleProvider><AppThemeProvider><AuthProvider><VisitorCounter /><UxProvider><GlobalKeyboardShortcuts /><BundleQuizAvailabilityGuard /><InstructorTeachingProvider>{children}</InstructorTeachingProvider></UxProvider></AuthProvider></AppThemeProvider></LocaleProvider></body>
  </html>;
}
