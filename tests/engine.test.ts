import assert from "node:assert/strict";
import test from "node:test";
import { runSegmentationEngine } from "../src/lib/engine";
import {
  buildAuditJson,
  buildBucketCsv,
  buildBucketHtml,
  buildBucketTsv,
  buildBucketTxt,
  buildBucketXml,
  buildMasterZipBytes,
  buildRejectedCsv,
  buildRejectedHtml,
  buildRejectedTsv,
  buildRejectedXml,
} from "../src/lib/exporters";
import { SAMPLE_EMAIL_DATASET } from "../src/lib/sampleData";

test("P1->P8 deterministic routing cascade classifies all major providers accurately", () => {
  const input = [
    "alice@gmail.com",
    "bob@googlemail.com",
    "carol@yahoo.co.uk",
    "dave@ymail.com",
    "erin@outlook.com",
    "frank@hotmail.de",
    "grace@icloud.com",
    "heidi@me.com",
    "ivan@aol.com",
    "judy@stripe.com",
    "mallory@mit.edu",
    "oscar@uetmardan.edu.pk",
    "peggy@proton.me",
  ].join("\n");

  const res = runSegmentationEngine({ rawText: input });

  assert.equal(res.telemetry.validUniqueCount, 13);
  assert.equal(res.buckets.gmail.count, 2);
  assert.equal(res.buckets.yahoo.count, 2);
  assert.equal(res.buckets.outlook.count, 2);
  assert.equal(res.buckets.icloud.count, 2);
  assert.equal(res.buckets.aol.count, 1);
  assert.equal(res.buckets.corporate.count, 1);
  assert.equal(res.buckets.institutional.count, 2);
  assert.equal(res.buckets.other.count, 1);
});

test("Custom P0 rules evaluate with highest precedence before P1 Gmail", () => {
  const input = [
    "vip@stripe.com",
    "founder@linear.app",
    "ceo@gmail.com",
    "contact@mycompany.pk",
  ].join("\n");

  const res = runSegmentationEngine({
    rawText: input,
    options: {
      customP0Rules: [
        {
          id: "p0-targets",
          label: "Target Accounts",
          pattern: "stripe.com, linear.app",
          accentHex: "#8B5CF6",
        },
        {
          id: "p0-cctld",
          label: "Regional ccTLD",
          pattern: "*.pk",
          accentHex: "#10B981",
        },
      ],
    },
  });

  assert.equal(res.telemetry.validUniqueCount, 4);
  assert.equal(res.buckets.p0_custom?.count, 3);
  assert.equal(res.buckets.gmail.count, 1);
  assert.equal(res.records[0].priority, "P0");
  assert.equal(res.records[0].bucketId, "p0_custom");
});

test("Disposable domain detection and role-based inbox tagging", () => {
  const input = [
    "tempuser@mailinator.com",
    "burner@10minutemail.com",
    "admin@stripe.com",
    "support@linear.app",
    "billing+tax@acme.com",
    "alex.smith@stripe.com",
  ].join("\n");

  const res = runSegmentationEngine({
    rawText: input,
    options: {
      excludeDisposableDomains: true,
      flagRoleAccounts: true,
    },
  });

  // 2 burner emails rejected
  assert.equal(res.telemetry.rejectedMalformedCount, 2);
  const rejCodes = res.rejected.map((r) => r.reasonCode);
  assert.ok(rejCodes.includes("DISPOSABLE_DOMAIN"));

  // 4 valid emails, 3 are role-based
  assert.equal(res.telemetry.validUniqueCount, 4);
  const validRecords = res.records;
  const adminRec = validRecords.find((r) => r.localPart === "admin");
  const supportRec = validRecords.find((r) => r.localPart === "support");
  const billingRec = validRecords.find((r) => r.email.startsWith("billing"));
  const alexRec = validRecords.find((r) => r.localPart === "alex.smith");

  assert.equal(adminRec?.isRoleAccount, true);
  assert.equal(supportRec?.isRoleAccount, true);
  assert.equal(billingRec?.isRoleAccount, true);
  assert.equal(alexRec?.isRoleAccount, false);
});

test("Smart wrapper stripping, deduplication, and Gmail +tag stripping work deterministically", () => {
  const input = [
    '"Sarah Jenkins" <SARAH.JENKINS@GMAIL.COM>',
    "sarah.jenkins@gmail.com",
    "sarah.jenkins+promo@gmail.com",
    "mailto:ops@cloudflare.com",
  ].join("\n");

  const res = runSegmentationEngine({
    rawText: input,
    options: {
      deduplicate: true,
      stripWrappers: true,
      lowercaseOutput: true,
      stripPlusAliases: true,
    },
  });

  assert.equal(res.telemetry.validUniqueCount, 2);
  assert.equal(res.telemetry.duplicatesRemoved, 2);
  assert.equal(res.buckets.gmail.emails[0], "sarah.jenkins@gmail.com");
  assert.equal(res.buckets.corporate.emails[0], "ops@cloudflare.com");
});

test("Malformed entries produce explicit structured rejection codes", () => {
  const input = [
    "missing-at.com",
    "double@@domain.com",
    "bad..dots@gmail.com",
    "no-tld@localhost",
    "numeric-tld@example.123",
  ].join("\n");

  const res = runSegmentationEngine({ rawText: input });
  assert.equal(res.telemetry.validUniqueCount, 0);
  assert.equal(res.telemetry.rejectedMalformedCount, 5);

  const codes = res.rejected.map((r) => r.reasonCode);
  assert.deepEqual(codes, [
    "MISSING_AT_SYMBOL",
    "MULTIPLE_AT_SYMBOLS",
    "CONSECUTIVE_DOTS",
    "MISSING_DOMAIN_DOT",
    "INVALID_TLD",
  ]);
});

test("Pure-TypeScript PKZIP archive generator produces valid PK header & Deflate bundle files", async () => {
  const res = runSegmentationEngine({ rawText: SAMPLE_EMAIL_DATASET });
  const zipBytes = await buildMasterZipBytes(res);

  // Verify PKZIP local file header signature (0x50 0x4b 0x03 0x04)
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);

  const decodedText = new TextDecoder().decode(zipBytes);
  assert.ok(decodedText.includes("MANIFEST.txt"));
  assert.ok(decodedText.includes("buckets/01_gmail.txt"));
  assert.ok(decodedText.includes("master_segmented_leads.csv"));
  assert.ok(decodedText.includes("rejected_malformed_audit.csv"));
  assert.ok(decodedText.includes("segmentation_audit_report.json"));

  // Verify CSV, TSV, TXT, XML, HTML, and JSON helpers
  assert.ok(buildBucketTxt(res, "gmail").includes("sarah.jenkins@gmail.com"));
  assert.ok(buildBucketCsv(res, "all").startsWith("email,local_part,domain"));
  assert.ok(buildBucketTsv(res, "all").startsWith("email\tlocal_part\tdomain"));
  assert.ok(buildBucketXml(res, "all").includes("<mailfilter"));
  assert.ok(buildBucketHtml(res, "all").includes("<!DOCTYPE html>"));
  assert.ok(buildRejectedCsv(res).startsWith("line_number,raw_token"));
  assert.ok(buildRejectedTsv(res).startsWith("line_number\traw_token"));
  assert.ok(buildRejectedXml(res).includes("<mailfilter"));
  assert.ok(buildRejectedHtml(res).includes("<!DOCTYPE html>"));
  const parsedJson = JSON.parse(buildAuditJson(res));
  assert.equal(parsedJson.engine, "MailFilter Studio Next");
});
