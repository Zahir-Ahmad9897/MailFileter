import React from "react";
import type { Metadata } from "next";
import { SimpleCleaner } from "@/components/SimpleCleaner";

export const metadata: Metadata = {
  title: "Email List Cleaner — Fast, Private, Effortless | MailFilter Studio",
  description:
    "Clean, deduplicate, and validate email lists in seconds. Remove syntax errors, strip wrappers, and export clean lists effortlessly.",
};

export default function HomePage() {
  return (
    <main className="mf-main-page">
      <SimpleCleaner />
    </main>
  );
}
