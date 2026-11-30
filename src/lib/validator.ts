import type { FilterOptions, RejectionReasonCode } from "@/types/mailfilter";
import { DISPOSABLE_DOMAINS, ROLE_PREFIXES } from "./rules";

export interface ParsedEmailSuccess {
  ok: true;
  canonicalEmail: string;
  localPart: string;
  domain: string;
  isRoleAccount: boolean;
}

export interface ParsedEmailFailure {
  ok: false;
  rawToken: string;
  normalizedCandidate: string;
  reasonCode: RejectionReasonCode;
  reasonDetail: string;
}

export type ParsedEmailOutcome = ParsedEmailSuccess | ParsedEmailFailure;

const LOCAL_PART_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const DOMAIN_LABEL_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const TLD_REGEX = /^[a-zA-Z]{2,24}$/;
/** Invisible characters that copy/paste and spreadsheet exports leave around addresses. */
const LEADING_INVISIBLE = /^[ ​-‍⁠﻿�]+/;
/**
 * Trailing encoding debris: invisible chars, U+FFFD, and the characters that make up its
 * single/double mojibake ("ï¿½", "Ã¯Â¿Â½") or NBSP mojibake ("Â"). None can appear in a domain.
 */
const TRAILING_ENCODING_JUNK = /[ ​-‍⁠﻿�ÂÃ¯½¿ï]+$/;

/**
 * Extracts candidate tokens from raw text supporting newline-delimited lists,
 * CSV/TSV rows, semicolon/comma-separated strings, and "Display Name <email@domain.com>" entries.
 */
export function tokenizeRawInput(rawText: string): Array<{ lineNumber: number; token: string }> {
  const results: Array<{ lineNumber: number; token: string }> = [];
  const lines = rawText.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const line = lines[i].trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) {
      continue;
    }

    // Split by comma, semicolon, tab, or pipe when multiple entries share one line
    const fragments = line.split(/[,;\t|]+/);
    for (const frag of fragments) {
      const trimmed = frag.trim();
      if (!trimmed) continue;

      // If fragment contains whitespace (e.g. "Jane Doe <jane@acme.com>" or CSV label + email),
      // extract tokens containing '@' if present, otherwise pass trimmed token to validator for audit logging.
      if (/\s/.test(trimmed)) {
        const angleMatches = trimmed.match(/<([^<>\s]+@[^<>\s]+)>/g);
        if (angleMatches && angleMatches.length > 0) {
          for (const m of angleMatches) {
            results.push({ lineNumber, token: m });
          }
          continue;
        }

        const spaceParts = trimmed.split(/\s+/);
        const atParts = spaceParts.filter((p) => p.includes("@"));
        if (atParts.length > 0) {
          for (const ap of atParts) {
            results.push({ lineNumber, token: ap });
          }
          continue;
        }
      }

      results.push({ lineNumber, token: trimmed });
    }
  }

  return results;
}

/**
 * Cleans wrappers (quotes, angle brackets, mailto: prefix, trailing punctuation)
 * and validates RFC-inspired email syntax with explicit structured rejection reasons,
 * disposable domain exclusion, and role mailbox tagging.
 */
export function parseAndValidateToken(
  rawToken: string,
  options: FilterOptions
): ParsedEmailOutcome {
  let candidate = rawToken.trim();

  if (options.stripWrappers) {
    // Strip mailto: prefix
    candidate = candidate.replace(/^mailto:/i, "");
    // Strip surrounding angle brackets, quotes, parentheses, square brackets
    candidate = candidate.replace(/^[<"'(\[\s]+|[>"')\]\s.,;:]+$/g, "");
    // Strip encoding debris (invisible chars, "�" and its mojibake forms such as "ï¿½" / "Ã¯Â¿Â½").
    // Only at the edges: trailing junk sits after the TLD and can never be part of a domain.
    // Junk inside an address is left alone so the address is never silently altered.
    candidate = candidate.replace(LEADING_INVISIBLE, "").replace(TRAILING_ENCODING_JUNK, "");
    candidate = candidate.replace(/^[<"'(\[\s]+|[>"')\]\s.,;:]+$/g, "");
  }

  if (!candidate) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "EMPTY_TOKEN",
      reasonDetail: "Token became empty after wrapper stripping",
    };
  }

  if (candidate.length > 254) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "EMAIL_TOO_LONG",
      reasonDetail: `Total email length (${candidate.length}) exceeds RFC max 254 octets`,
    };
  }

  const atIndexFirst = candidate.indexOf("@");
  const atIndexLast = candidate.lastIndexOf("@");

  if (atIndexFirst === -1) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "MISSING_AT_SYMBOL",
      reasonDetail: "Token does not contain mandatory '@' delimiter",
    };
  }

  if (atIndexFirst !== atIndexLast) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "MULTIPLE_AT_SYMBOLS",
      reasonDetail: "Token contains more than one '@' character",
    };
  }

  let localPart = candidate.slice(0, atIndexFirst);
  let domain = candidate.slice(atIndexFirst + 1);

  if (!localPart) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "INVALID_LOCAL_PART",
      reasonDetail: "Local mailbox part is empty",
    };
  }

  if (localPart.length > 64) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "LOCAL_PART_TOO_LONG",
      reasonDetail: `Local part length (${localPart.length}) exceeds RFC max 64 octets`,
    };
  }

  if (localPart.startsWith(".") || localPart.endsWith(".")) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "INVALID_LOCAL_PART",
      reasonDetail: "Local part cannot start or end with a period",
    };
  }

  if (localPart.includes("..")) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "CONSECUTIVE_DOTS",
      reasonDetail: "Local part contains consecutive periods",
    };
  }

  if (!LOCAL_PART_REGEX.test(localPart)) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "INVALID_LOCAL_PART",
      reasonDetail: "Local part contains disallowed ASCII characters",
    };
  }

  if (!domain) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "INVALID_DOMAIN_SYNTAX",
      reasonDetail: "Domain part is empty",
    };
  }

  domain = domain.toLowerCase();

  // Strip trailing period if fully-qualified domain name (FQDN) dot
  if (domain.endsWith(".")) {
    domain = domain.slice(0, -1);
  }

  if (domain.includes("..")) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "CONSECUTIVE_DOTS",
      reasonDetail: "Domain contains consecutive periods",
    };
  }

  const dotIdx = domain.lastIndexOf(".");
  if (dotIdx === -1) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "MISSING_DOMAIN_DOT",
      reasonDetail: "Domain does not contain a period / TLD separator",
    };
  }

  const domainLabels = domain.split(".");
  for (const label of domainLabels) {
    if (!label) {
      return {
        ok: false,
        rawToken,
        normalizedCandidate: candidate,
        reasonCode: "INVALID_DOMAIN_SYNTAX",
        reasonDetail: "Domain contains empty label segment",
      };
    }
    if (!DOMAIN_LABEL_REGEX.test(label)) {
      return {
        ok: false,
        rawToken,
        normalizedCandidate: candidate,
        reasonCode: "INVALID_DOMAIN_SYNTAX",
        reasonDetail: `Domain label '${label}' contains invalid characters or leading/trailing hyphens`,
      };
    }
  }

  const tld = domain.slice(dotIdx + 1);
  if (!TLD_REGEX.test(tld)) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "INVALID_TLD",
      reasonDetail: `TLD '${tld}' is invalid (must be 2-24 alphabetic characters)`,
    };
  }

  // Check Disposable / Burner Domains
  if (options.excludeDisposableDomains && DISPOSABLE_DOMAINS.has(domain)) {
    return {
      ok: false,
      rawToken,
      normalizedCandidate: candidate,
      reasonCode: "DISPOSABLE_DOMAIN",
      reasonDetail: `Domain '${domain}' is a known disposable/burner email service`,
    };
  }

  // Canonical casing & alias normalization
  if (options.lowercaseOutput) {
    localPart = localPart.toLowerCase();
  }

  // Optional: Gmail +tag sub-address stripping
  if (
    options.stripPlusAliases &&
    (domain === "gmail.com" || domain === "googlemail.com")
  ) {
    const plusIdx = localPart.indexOf("+");
    if (plusIdx !== -1) {
      localPart = localPart.slice(0, plusIdx);
    }
  }

  const canonicalEmail = `${localPart}@${domain}`;

  // Role account detection (e.g. info@, admin@, sales@, etc.)
  let isRoleAccount = false;
  if (options.flagRoleAccounts) {
    const cleanPrefix = localPart.split(/[+._-]/)[0].toLowerCase();
    isRoleAccount = ROLE_PREFIXES.has(localPart.toLowerCase()) || ROLE_PREFIXES.has(cleanPrefix);
  }

  return {
    ok: true,
    canonicalEmail,
    localPart,
    domain,
    isRoleAccount,
  };
}
