/**
 * Universal document text & email extractor.
 * Supports: .txt, .csv, .tsv, .pdf, .docx, .doc, .xlsx, .xls, .ods, .odt, .rtf, .json, .xml, .html, .log
 * Extracts email strings directly from binary structures, office XMLs, PDF streams, or plaintext.
 */

const EMAIL_PATTERN_REGEX =
  /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+/g;

/**
 * Strips XML tags from Word or Excel document streams.
 */
function stripXmlTags(xml: string): string {
  return xml.replace(/<[^>]+>/g, " ");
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
 * Universal file reader extracting clean text & emails from any file type.
 */
export async function extractTextFromFile(
  file: File
): Promise<{ text: string; formatLabel: string; count: number }> {
  const fileName = file.name.toLowerCase();
  const ext = fileName.slice(fileName.lastIndexOf("."));

  // 1. Plaintext & structured text (txt, csv, tsv, log, json, xml, html)
  if (
    ext === ".txt" ||
    ext === ".csv" ||
    ext === ".tsv" ||
    ext === ".log" ||
    ext === ".json" ||
    ext === ".xml" ||
    ext === ".html" ||
    ext === ".list" ||
    file.type.startsWith("text/")
  ) {
    const text = await file.text();
    return {
      text,
      formatLabel: ext.replace(".", "").toUpperCase() || "TXT",
      count: 0,
    };
  }

  // 2. Binary Office & PDF formats (.docx, .doc, .xlsx, .xls, .pdf, .ods, .odt, .rtf)
  const buffer = await file.arrayBuffer();
  const foundEmails = extractEmailsFromBuffer(buffer);

  // If emails were found in binary document
  if (foundEmails.length > 0) {
    return {
      text: foundEmails.join("\n"),
      formatLabel: ext.replace(".", "").toUpperCase() || "DOC",
      count: foundEmails.length,
    };
  }

  // Fallback: try decoding as UTF-8 string with tag cleanup
  try {
    const utf8Decoder = new TextDecoder("utf-8", { fatal: false });
    const rawText = utf8Decoder.decode(buffer);
    const cleaned = stripXmlTags(rawText);
    const fallbackMatches = cleaned.match(EMAIL_PATTERN_REGEX) || [];
    if (fallbackMatches.length > 0) {
      return {
        text: Array.from(new Set(fallbackMatches)).join("\n"),
        formatLabel: ext.replace(".", "").toUpperCase() || "DOC",
        count: fallbackMatches.length,
      };
    }
    return {
      text: cleaned,
      formatLabel: ext.replace(".", "").toUpperCase() || "DOC",
      count: 0,
    };
  } catch {
    return {
      text: "",
      formatLabel: ext.replace(".", "").toUpperCase() || "DOC",
      count: 0,
    };
  }
}
