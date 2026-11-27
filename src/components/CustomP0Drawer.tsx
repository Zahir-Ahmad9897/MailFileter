"use client";

import React, { useRef, useState } from "react";
import type { CustomP0Rule } from "@/types/mailfilter";

interface CustomP0DrawerProps {
  customRules: CustomP0Rule[];
  onChange: (rules: CustomP0Rule[]) => void;
}

export function CustomP0Drawer({ customRules, onChange }: CustomP0DrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newPattern, setNewPattern] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleAddRule = () => {
    if (!newPattern.trim()) return;
    const rule: CustomP0Rule = {
      id: `p0-${Date.now()}`,
      label: newLabel.trim() || newPattern.trim(),
      pattern: newPattern.trim(),
      accentHex: "#8B5CF6",
    };
    onChange([...customRules, rule]);
    setNewLabel("");
    setNewPattern("");
  };

  const handleRemoveRule = (id: string) => {
    onChange(customRules.filter((r) => r.id !== id));
  };

  const handleExportJson = () => {
    const json = JSON.stringify(customRules, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "custom_p0_rules.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target?.result as string) as CustomP0Rule[];
        if (Array.isArray(parsed)) {
          onChange(parsed);
        }
      } catch (err) {
        alert("Failed to parse custom rules JSON file.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <section className="mf-card mf-p0-drawer-section">
      <div
        className="mf-p0-drawer-toggle"
        onClick={() => setIsOpen(!isOpen)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setIsOpen(!isOpen);
          }
        }}
      >
        <div className="mf-p0-toggle-left">
          <span className="mf-p0-badge">P0 PRECEDENCE</span>
          <h3 className="mf-p0-title">
            Custom `P0` Priority Rule Drawer ({customRules.length} Active)
          </h3>
          <span className="mf-p0-desc">
            VIP domains (e.g. stripe.com, linear.app) &amp; regional ccTLDs (*.pk, *.ae) evaluated before P1 Gmail
          </span>
        </div>
        <div className="mf-p0-toggle-right">
          <span className="mf-p0-arrow">{isOpen ? "▲ Hide Drawer" : "▼ Configure P0 Rules"}</span>
        </div>
      </div>

      {isOpen && (
        <div className="mf-p0-drawer-content">
          <div className="mf-p0-actions-bar">
            <button
              type="button"
              className="mf-btn-pill mf-btn-pill-subtle"
              onClick={handleExportJson}
              disabled={customRules.length === 0}
            >
              Export Rules JSON
            </button>
            <button
              type="button"
              className="mf-btn-pill mf-btn-pill-subtle"
              onClick={() => fileInputRef.current?.click()}
            >
              Import Rules JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="mf-sr-only"
              onChange={handleImportJson}
            />
          </div>

          {/* Add Rule Form */}
          <div className="mf-p0-form-row">
            <div className="mf-p0-field">
              <label htmlFor="p0-label" className="mf-p0-label">
                Rule Label:
              </label>
              <input
                id="p0-label"
                type="text"
                placeholder="e.g., Target Enterprise Leads"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="mf-p0-input"
              />
            </div>
            <div className="mf-p0-field mf-p0-field-wide">
              <label htmlFor="p0-pattern" className="mf-p0-label">
                Domain / ccTLD Pattern(s):
              </label>
              <input
                id="p0-pattern"
                type="text"
                placeholder="e.g., stripe.com, linear.app, *.pk, *.ae"
                value={newPattern}
                onChange={(e) => setNewPattern(e.target.value)}
                className="mf-p0-input"
              />
            </div>
            <button
              type="button"
              className="mf-btn mf-btn-primary mf-btn-sm mf-p0-add-btn"
              onClick={handleAddRule}
              disabled={!newPattern.trim()}
            >
              + Add P0 Rule
            </button>
          </div>

          {/* Active Rules List */}
          {customRules.length > 0 ? (
            <div className="mf-p0-rules-list">
              {customRules.map((r) => (
                <div key={r.id} className="mf-p0-rule-chip">
                  <span className="mf-p0-chip-priority">P0</span>
                  <div className="mf-p0-chip-info">
                    <strong>{r.label}</strong>
                    <code>{r.pattern}</code>
                  </div>
                  <button
                    type="button"
                    className="mf-p0-chip-del"
                    onClick={() => handleRemoveRule(r.id)}
                    aria-label={`Remove ${r.label}`}
                  >
                    &times;
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="mf-p0-empty-note">
              No custom P0 rules configured. Add target accounts or regional ccTLD patterns above.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
