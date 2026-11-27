import type {
  BucketId,
  CustomP0Rule,
  DomainRuleDefinition,
  FilterOptions,
} from "@/types/mailfilter";

export const ENGINE_VERSION = "3.0.0";

export const DEFAULT_FILTER_OPTIONS: FilterOptions = {
  deduplicate: true,
  stripWrappers: true,
  lowercaseOutput: true,
  stripPlusAliases: false,
  isolateSecondaryWebmail: true,
  excludeDisposableDomains: true,
  flagRoleAccounts: true,
  previewLimit: 250,
  customP0Rules: [],
};

export const DISPOSABLE_DOMAINS = new Set<string>([
  "mailinator.com",
  "tempmail.com",
  "10minutemail.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "guerrillamail.org",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
  "trashmail.com",
  "sharklasers.com",
  "dispostable.com",
  "throwawaymail.com",
  "getairmail.com",
  "maildrop.cc",
  "burnermail.io",
  "temp-mail.org",
  "fakeinbox.com",
  "mytemp.email",
  "crazymailing.com",
  "nada.ltd",
  "mohmal.com",
  "internxt.com",
]);

export const ROLE_PREFIXES = new Set<string>([
  "admin",
  "administrator",
  "info",
  "support",
  "sales",
  "billing",
  "contact",
  "help",
  "office",
  "jobs",
  "careers",
  "inquiries",
  "press",
  "marketing",
  "security",
  "compliance",
  "privacy",
  "legal",
  "accounting",
  "finance",
  "ops",
  "operations",
  "team",
  "hello",
  "hi",
  "noreply",
  "no-reply",
  "donotreply",
  "postmaster",
  "webmaster",
  "hostmaster",
  "root",
  "abuse",
]);

const GMAIL_DOMAINS = new Set<string>([
  "gmail.com",
  "googlemail.com",
]);

const YAHOO_EXACT_DOMAINS = new Set<string>([
  "yahoo.com",
  "ymail.com",
  "rocketmail.com",
  "yahoo.co.uk",
  "yahoo.co.in",
  "yahoo.ca",
  "yahoo.com.au",
  "yahoo.fr",
  "yahoo.de",
  "yahoo.es",
  "yahoo.it",
  "yahoo.co.jp",
  "yahoo.com.br",
  "yahoo.com.mx",
  "yahoo.com.sg",
  "yahoo.com.ar",
  "yahoo.co.id",
  "yahoo.com.ph",
  "yahoo.com.tw",
  "yahoo.com.hk",
  "yahoo.com.vn",
]);

const OUTLOOK_EXACT_DOMAINS = new Set<string>([
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "passport.com",
  "windowslive.com",
  "outlook.co.uk",
  "outlook.de",
  "outlook.fr",
  "outlook.es",
  "outlook.it",
  "outlook.jp",
  "outlook.in",
  "outlook.com.au",
  "outlook.com.br",
  "outlook.ca",
  "outlook.sa",
  "outlook.ae",
  "hotmail.co.uk",
  "hotmail.fr",
  "hotmail.de",
  "hotmail.es",
  "hotmail.it",
  "hotmail.ca",
  "hotmail.com.au",
  "hotmail.com.br",
  "hotmail.co.jp",
  "live.co.uk",
  "live.ca",
  "live.com.au",
  "live.fr",
  "live.de",
  "live.it",
  "live.nl",
]);

const ICLOUD_EXACT_DOMAINS = new Set<string>([
  "icloud.com",
  "me.com",
  "mac.com",
]);

const AOL_EXACT_DOMAINS = new Set<string>([
  "aol.com",
  "aim.com",
  "verizon.net",
  "aol.co.uk",
]);

const SECONDARY_WEBMAIL_DOMAINS = new Set<string>([
  "proton.me",
  "protonmail.com",
  "protonmail.ch",
  "pm.me",
  "zoho.com",
  "zohomail.com",
  "gmx.com",
  "gmx.net",
  "gmx.de",
  "gmx.at",
  "gmx.ch",
  "mail.com",
  "email.com",
  "yandex.com",
  "yandex.ru",
  "yandex.ua",
  "fastmail.com",
  "fastmail.fm",
  "tutanota.com",
  "tutanota.de",
  "tuta.io",
  "tuta.com",
  "hey.com",
  "rediffmail.com",
  "qq.com",
  "163.com",
  "126.com",
  "sina.com",
  "naver.com",
  "daum.net",
  "hanmail.net",
  "rambler.ru",
  "mail.ru",
  "bk.ru",
  "inbox.ru",
  "list.ru",
  "web.de",
  "t-online.de",
  "orange.fr",
  "wanadoo.fr",
  "free.fr",
  "libero.it",
  "virgilio.it",
  "comcast.net",
  "sbcglobal.net",
  "att.net",
  "bellsouth.net",
  "cox.net",
  "charter.net",
  "earthlink.net",
  "btinternet.com",
  "sky.com",
  "virginmedia.com",
]);

const INSTITUTIONAL_PRIMARY_TLDS = new Set<string>([
  "edu",
  "gov",
  "mil",
  "int",
  "museum",
]);

const INSTITUTIONAL_SECOND_LEVEL_SUFFIXES: readonly string[] = [
  ".edu.",
  ".gov.",
  ".mil.",
  ".ac.",
  ".edu.pk",
  ".ac.uk",
  ".edu.au",
  ".edu.cn",
  ".edu.sg",
  ".edu.in",
  ".edu.my",
  ".edu.sa",
  ".edu.eg",
  ".edu.tr",
  ".edu.ng",
  ".edu.br",
  ".edu.mx",
  ".edu.ar",
  ".edu.co",
  ".gov.uk",
  ".gov.au",
  ".gov.in",
  ".gov.pk",
  ".gov.br",
  ".gov.ca",
  ".gov.cn",
  ".org.uk",
  ".org.au",
  ".org.in",
  ".org.pk",
];

export const P0_CUSTOM_RULE_DEF: DomainRuleDefinition = {
  id: "p0_custom",
  priority: "P0",
  rank: 0,
  label: "P0 Custom Priority Targets",
  shortLabel: "Custom P0",
  tagline: "User-defined target domains and ccTLD rules",
  accentHex: "#8B5CF6",
  badgeBgHex: "#F5F3FF",
  exactDomains: [],
  patternHints: ["User-defined targets", "ccTLD patterns", "Pre-P1 VIP accounts"],
  matchDescription: "Matches user-configured VIP domains, target accounts, or regional ccTLD patterns before P1 Gmail.",
};

export const DOMAIN_RULES: readonly DomainRuleDefinition[] = [
  {
    id: "gmail",
    priority: "P1",
    rank: 1,
    label: "Google & Gmail Network",
    shortLabel: "Gmail",
    tagline: "Consumer & Googlemail addresses",
    accentHex: "#EA4335",
    badgeBgHex: "#FCE8E6",
    exactDomains: Array.from(GMAIL_DOMAINS),
    patternHints: ["gmail.com", "googlemail.com"],
    matchDescription: "Direct matching for Google's consumer email network, including canonical +tag normalization.",
  },
  {
    id: "yahoo",
    priority: "P2",
    rank: 2,
    label: "Yahoo Mail Network",
    shortLabel: "Yahoo",
    tagline: "Global Yahoo & legacy Rocketmail",
    accentHex: "#6001D2",
    badgeBgHex: "#F3E8FD",
    exactDomains: Array.from(YAHOO_EXACT_DOMAINS),
    patternHints: ["yahoo.*", "ymail.com", "rocketmail.com"],
    matchDescription: "Covers all regional Yahoo ccTLDs (e.g. yahoo.co.uk, yahoo.fr) plus ymail and rocketmail.",
  },
  {
    id: "outlook",
    priority: "P3",
    rank: 3,
    label: "Microsoft Consumer Webmail",
    shortLabel: "Outlook",
    tagline: "Outlook, Hotmail, Live & MSN",
    accentHex: "#0078D4",
    badgeBgHex: "#E5F2FC",
    exactDomains: Array.from(OUTLOOK_EXACT_DOMAINS),
    patternHints: ["outlook.*", "hotmail.*", "live.*", "msn.com"],
    matchDescription: "Aggregates Microsoft consumer email networks across legacy Hotmail, Live, MSN and regional Outlook addresses.",
  },
  {
    id: "icloud",
    priority: "P4",
    rank: 4,
    label: "Apple Ecosystem",
    shortLabel: "iCloud",
    tagline: "iCloud, Me & Mac accounts",
    accentHex: "#5E5CE6",
    badgeBgHex: "#EFEBFE",
    exactDomains: Array.from(ICLOUD_EXACT_DOMAINS),
    patternHints: ["icloud.com", "me.com", "mac.com"],
    matchDescription: "Deterministic capture of Apple consumer ecosystem addresses.",
  },
  {
    id: "aol",
    priority: "P5",
    rank: 5,
    label: "AOL & Verizon Network",
    shortLabel: "AOL",
    tagline: "AOL, AIM & Verizon legacy ISP",
    accentHex: "#FF0B00",
    badgeBgHex: "#FFEBEA",
    exactDomains: Array.from(AOL_EXACT_DOMAINS),
    patternHints: ["aol.com", "aim.com", "verizon.net"],
    matchDescription: "Legacy consumer ISP and portal addresses under the AOL and Verizon umbrellas.",
  },
  {
    id: "corporate",
    priority: "P6",
    rank: 6,
    label: "Corporate & B2B Custom Domains",
    shortLabel: "Corporate",
    tagline: "Private business & enterprise leads",
    accentHex: "#0B6E69",
    badgeBgHex: "#E5F3F2",
    exactDomains: [],
    patternHints: ["Custom company domains", "B2B MX inboxes", "Isolated from free webmail"],
    matchDescription: "High-value business accounts. Strictly isolated from consumer webmail and institutional prefixes.",
  },
  {
    id: "institutional",
    priority: "P7",
    rank: 7,
    label: "Institutional & Public Sector",
    shortLabel: "Institutional",
    tagline: "Higher ed, government & research",
    accentHex: "#0284C7",
    badgeBgHex: "#E0F2FE",
    exactDomains: [],
    patternHints: [".edu", ".gov", ".mil", ".ac.*", ".edu.*", ".gov.*"],
    matchDescription: "Universities, government agencies, military, and academic entities matched via TLD and SLD suffixes.",
  },
  {
    id: "other",
    priority: "P8",
    rank: 8,
    label: "Secondary & Privacy Webmail",
    shortLabel: "Secondary",
    tagline: "Proton, Zoho, GMX, Yandex & regional",
    accentHex: "#71717A",
    badgeBgHex: "#F4F4F5",
    exactDomains: Array.from(SECONDARY_WEBMAIL_DOMAINS),
    patternHints: ["proton.me", "zoho.com", "gmx.com", "yandex.com", "fastmail.com"],
    matchDescription: "Free and privacy consumer webmail services segregated away from primary corporate domains.",
  },
];

export interface DomainClassification {
  bucketId: BucketId;
  matchedRule: string;
}

function matchesCustomPattern(domain: string, pattern: string): boolean {
  const parts = pattern.split(/[,;\s]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
  for (const p of parts) {
    if (!p) continue;
    if (p.startsWith("*.")) {
      const suffix = p.slice(1); // e.g. ".pk" or ".ae"
      if (domain.endsWith(suffix) || domain === p.slice(2)) {
        return true;
      }
    } else if (p.startsWith(".")) {
      if (domain.endsWith(p)) {
        return true;
      }
    } else {
      if (domain === p || domain.endsWith(`.${p}`)) {
        return true;
      }
    }
  }
  return false;
}

export function classifyDomain(
  normalizedDomain: string,
  options: FilterOptions
): DomainClassification {
  // P0: Custom Priority Rules (evaluated first before P1 Gmail)
  if (options.customP0Rules && options.customP0Rules.length > 0) {
    for (const customRule of options.customP0Rules) {
      if (customRule.pattern && matchesCustomPattern(normalizedDomain, customRule.pattern)) {
        return {
          bucketId: "p0_custom",
          matchedRule: `P0:custom(${customRule.label || customRule.pattern})`,
        };
      }
    }
  }

  // P1: Gmail & Googlemail
  if (GMAIL_DOMAINS.has(normalizedDomain)) {
    return { bucketId: "gmail", matchedRule: `P1:exact(${normalizedDomain})` };
  }

  // P2: Yahoo Mail Network
  if (
    YAHOO_EXACT_DOMAINS.has(normalizedDomain) ||
    normalizedDomain.startsWith("yahoo.")
  ) {
    return { bucketId: "yahoo", matchedRule: `P2:yahoo-network(${normalizedDomain})` };
  }

  // P3: Outlook / Hotmail / Live / MSN
  if (
    OUTLOOK_EXACT_DOMAINS.has(normalizedDomain) ||
    normalizedDomain.startsWith("outlook.") ||
    normalizedDomain.startsWith("hotmail.") ||
    normalizedDomain.startsWith("live.")
  ) {
    return { bucketId: "outlook", matchedRule: `P3:microsoft-consumer(${normalizedDomain})` };
  }

  // P4: Apple iCloud / Me / Mac
  if (ICLOUD_EXACT_DOMAINS.has(normalizedDomain)) {
    return { bucketId: "icloud", matchedRule: `P4:apple-icloud(${normalizedDomain})` };
  }

  // P5: AOL / AIM / Verizon
  if (AOL_EXACT_DOMAINS.has(normalizedDomain)) {
    return { bucketId: "aol", matchedRule: `P5:aol-verizon(${normalizedDomain})` };
  }

  // P7 check prior to Corporate so .edu / .org / .gov never bleed into Corporate B2B
  const lastDotIdx = normalizedDomain.lastIndexOf(".");
  const topTld = lastDotIdx >= 0 ? normalizedDomain.slice(lastDotIdx + 1) : "";
  if (INSTITUTIONAL_PRIMARY_TLDS.has(topTld)) {
    return { bucketId: "institutional", matchedRule: `P7:tld(.${topTld})` };
  }

  for (const suffix of INSTITUTIONAL_SECOND_LEVEL_SUFFIXES) {
    if (normalizedDomain.endsWith(suffix) || normalizedDomain.includes(suffix)) {
      return { bucketId: "institutional", matchedRule: `P7:suffix(${suffix})` };
    }
  }

  // P8: Secondary Consumer & Privacy Webmail isolation (when enabled)
  if (options.isolateSecondaryWebmail && SECONDARY_WEBMAIL_DOMAINS.has(normalizedDomain)) {
    return { bucketId: "other", matchedRule: `P8:secondary-webmail(${normalizedDomain})` };
  }

  // P6: Corporate & Custom B2B Domain
  return { bucketId: "corporate", matchedRule: "P6:custom-corporate-domain" };
}
