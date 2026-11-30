import React from "react";
import type { Metadata } from "next";
import { SimpleCleaner } from "@/components/SimpleCleaner";

export const metadata: Metadata = {
  title: "Active vs Inactive Email Checker | MailFilter Studio",
  description:
    "Upload an email list and sort it into active, inactive and unknown addresses by checking each domain and mail server.",
};

export default function HomePage() {
  return (
    <main className="mf-main-page">
      <SimpleCleaner />
    </main>
  );
}
