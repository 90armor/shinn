import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { GroupsNav, GroupsNavShell } from "@/features/group/GroupsNav";
import { THEME_SCRIPT } from "@/features/theme/theme";
import { ThemeChoice } from "@/features/theme/ThemeChoice";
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
};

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
        <Suspense fallback={<GroupsNavShell />}>
          <GroupsNav />
        </Suspense>
        <div className="flex min-w-0 flex-1 flex-col">
          {children}
          <footer className="flex justify-center px-4 py-4 sm:justify-end">
            <ThemeChoice />
          </footer>
        </div>
      </body>
    </html>
  );
}
