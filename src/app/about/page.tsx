import type { Metadata } from "next";
import { AboutContent } from "@/features/about/AboutContent";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <main className="flex flex-1 flex-col items-center px-4 py-6 sm:py-16">
      <AboutContent />
    </main>
  );
}
