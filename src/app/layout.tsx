import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { ToastProvider } from "@/components/Toast";
import { SyncAccount } from "@/features/account/SyncAccount";
import { GroupsNav, GroupsNavShell } from "@/features/group/GroupsNav";
import { RefreshGroupDates } from "@/features/group/RefreshGroupDates";
import { RefreshStatusBar } from "@/features/theme/RefreshStatusBar";
import { THEME_SCRIPT } from "@/features/theme/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Pages set only their own part: "Trip to Bagan" -> "Trip to Bagan · Shinn".
  title: { default: "Shinn", template: "%s · Shinn" },
  description: "Split group expenses and see who owes whom.",
  // The card a chat app shows for a link; the picture is opengraph-image.png.
  // Next.js copies each page's title and description into it.
  openGraph: { siteName: "Shinn", type: "website" },
  twitter: { card: "summary_large_image" },
};

// The page reaches the screen's edges and leaves the room they need itself
// (globals.css › --edge-top), so a bottom bar stays clear of the home line.
export const viewport: Viewport = { viewportFit: "cover" };

// The inline script sets data-theme on <html> from this device's stored
// choice before first paint (preventing-flash-before-hydration.md › Themes).
// It reads only localStorage, so this layout stays static. React's tree has
// no data-theme, hence suppressHydrationWarning, which covers only <html>'s
// own attributes (docs/decisions/ui.md › Theme choice).
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col md:flex-row">
        {/* GroupsNav reads the pathname: with cacheComponents a layout needs
            a Suspense boundary for that (use-pathname.md). The fallback is the
            same frame without the list, so the prerendered shell has it. */}
        {/* Toasts (Toast.tsx): a save anywhere, the group deleted before
            going home included, shows its note here. */}
        <ToastProvider>
          <Suspense fallback={<GroupsNavShell />}>
            <GroupsNav />
          </Suspense>
          <RefreshGroupDates />
          <SyncAccount />
          <RefreshStatusBar />
          <div className="flex min-w-0 flex-1 flex-col">{children}</div>
        </ToastProvider>
      </body>
    </html>
  );
}
