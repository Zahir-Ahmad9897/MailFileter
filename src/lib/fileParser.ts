/**
 * Universal document text & email extractor.
 * Supports: .txt, .csv, .tsv, .tab, .log, .json, .xml, .html, .htm, .list,
 *           .pdf, .docx, .doc, .xlsx, .xls, .ods, .odt, .rtf
 * Extracts clean email lists from binary structures, office spreadsheets,
 * XML streams, JSON payloads, or plain tabular text.
 */

const EMAIL_PATTERN_REGEX =
  /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+/g;

/**
 * Strips XML and HTML tags while keeping text contents.
 */
function stripXmlTags(xml: string): string {
  return xml.replace(/<[^>]+>/g, " ");
}

/**
 * Extracts emails recursively from any parsed JSON object or array.
 */
function extractEmailsFromJson(data: unknown, acc: string[]): void {
  if (typeof data === "string") {
    const matches = data.match(EMAIL_PATTERN_REGEX);
    if (matches) acc.push(...matches);
    return;
  }
  if (Array.isArray(data)) {
    for (const item of data) {
      extractEmailsFromJson(item, acc);
    }
    return;
  }
  if (data && typeof data === "object") {
    for (const val of Object.values(data as Record<string, unknown>)) {
      extractEmailsFromJson(val, acc);
    }
  }
}

/**
 * Scans a Uint8Array buffer for all ASCII / UTF-8 email strings.
 */
function extractEmailsFromBuffer(buffer: ArrayBuffer): string[] {
  const decoderLatin1 = new TextDecoder("latin1");
  const rawStr = decoderLatin1.decode(buffer);
  const matches = rawStr.match(EMAIL_PATTERN_REGEX) || [];
  return Array.from(new Set(matches));
}

/**
 * Normalizes tabular content (CSV, TSV) so emails in any column are properly extracted
 * and formatted into clean line-delimited records.
 */
function parseTabularDelimitedText(rawText: string, delimiter: "," | "\t"): string {
  const lines = rawText.split(/\r?\n/);
  const extractedLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) continue;

    // Check if line contains delimiter
    if (trimmed.includes(delimiter)) {
      const cols = trimmed.split(delimiter);
      // Look for cell containing @
      const emailCol = cols.find((c) => {
        const t = c.trim().replace(/^["']|["']$/g, "");
        return t.includes("@") && EMAIL_PATTERN_REGEX.test(t);
      });

      if (emailCol) {
        const cleanVal = emailCol.trim().replace(/^["']|["']$/g, "");
        extractedLines.push(cleanVal);
        continue;
      }
    }

    // Fallback: check if entire line contains an email
    const lineMatches = trimmed.match(EMAIL_PATTERN_REGEX);
    if (lineMatches && lineMatches.length > 0) {
      extractedLines.push(...lineMatches);
    } else {
      extractedLines.push(trimmed);
    }
  }

  return extractedLines.join("\n");
}

/**
 * Universal file reader extracting clean text & emails from any file type.
 */
export async function extractTextFromFile(
  file: File
): Promise<{ text: string; formatLabel: string; count: number }> {
  const fileName = file.name.toLowerCase();
  const ext = fileName.includes(".")
    ? fileName.slice(fileName.lastIndexOf("."))
    : "";

  // 1. Plaintext & Tabular formats
  if (ext === ".txt" || ext === ".log" || ext === ".list") {
    const text = await file.text();
    return {
      text,
      formatLabel: "TXT",
      count: 0,
    };
  }

  if (ext === ".csv") {
    const text = await file.text();
    const normalized = parseTabularDelimitedText(text, ",");
    return {
      text: normalized || text,
      formatLabel: "CSV",
      count: 0,
    };
  }

  if (ext === ".tsv" || ext === ".tab") {
    const text = await file.text();
    const normalized = parseTabularDelimitedText(text, "\t");
    return {
      text: normalized || text,
      formatLabel: "TSV",
      count: 0,
    };
  }

  // 2. Structured data: JSON
  if (ext === ".json" || ext === ".ndjson") {
    const text = await file.text();
    try {
      const parsed = JSON.parse(text);
      const emails: string[] = [];
      extractEmailsFromJson(parsed, emails);
      if (emails.length > 0) {
        const unique = Array.from(new Set(emails));
        return {
          text: unique.join("\n"),
          formatLabel: "JSON",
          count: unique.length,
        };
      }
    } catch {
      // If parsing fails, fall back to regex scan
      const matches = text.match(EMAIL_PATTERN_REGEX);
      if (matches && matches.length > 0) {
        return {
          text: Array.from(new Set(matches)).join("\n"),
          formatLabel: "JSON",
          count: matches.length,
        };
      }
    }
    return {
      text,
      formatLabel: "JSON",
      count: 0,
    };
  }

  // 3. XML / HTML formats
  if (ext === ".xml" || ext === ".html" || ext === ".htm") {
    const text = await file.text();
    const matches = text.match(EMAIL_PATTERN_REGEX);
    if (matches && matches.length > 0) {
      const unique = Array.from(new Set(matches));
      return {
        text: unique.join("\n"),
        formatLabel: ext === ".xml" ? "XML" : "HTML",
        count: unique.length,
      };
    }
    const stripped = stripXmlTags(text);
    return {
      text: stripped,
      formatLabel: ext === ".xml" ? "XML" : "HTML",
      count: 0,
    };
  }

  // 4. Binary formats (.pdf, .docx, .doc, .xlsx, .xls, .ods, .odt, .rtf)
  const buffer = await file.arrayBuffer();
  const foundEmails = extractEmailsFromBuffer(buffer);

  if (foundEmails.length > 0) {
    const label = ext ? ext.replace(".", "").toUpperCase() : "DOC";
    return {
      text: foundEmails.join("\n"),
      formatLabel: label,
      count: foundEmails.length,
    };
  }

  // Fallback: UTF-8 decode with tag cleanup
  try {
    const utf8Decoder = new TextDecoder("utf-8", { fatal: false });
    const rawText = utf8Decoder.decode(buffer);
    const cleaned = stripXmlTags(rawText);
    const fallbackMatches = cleaned.match(EMAIL_PATTERN_REGEX) || [];
    const label = ext ? ext.replace(".", "").toUpperCase() : "DOC";

    if (fallbackMatches.length > 0) {
      return {
        text: Array.from(new Set(fallbackMatches)).join("\n"),
        formatLabel: label,
        count: fallbackMatches.length,
      };
    }
    return {
      text: cleaned,
      formatLabel: label,
      count: 0,
    };
  } catch {
    return {
      text: "",
      formatLabel: ext ? ext.replace(".", "").toUpperCase() : "DOC",
      count: 0,
    };
  }
}
