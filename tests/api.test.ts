import assert from "node:assert/strict";
import test from "node:test";
import { GET as getHealth } from "../src/app/api/health/route";
import { GET as getRules } from "../src/app/api/rules/route";
import { POST as postFilter } from "../src/app/api/filter/route";
import { POST as postExport } from "../src/app/api/export/route";
import { POST as postVerifyMx } from "../src/app/api/verify-mx/route";
import { runSegmentationEngine } from "../src/lib/engine";

test("API: GET /api/health returns operational telemetry", async () => {
  const res = await getHealth();
  assert.equal(res.status, 200);
  const data = (await res.json()) as { status: string; engineVersion: string; ruleBucketsCount: number };
  assert.equal(data.status, "operational");
  assert.equal(data.engineVersion, "3.0.0");
  assert.ok(data.ruleBucketsCount >= 8);
});

test("API: GET /api/rules returns domain rule definitions and default options", async () => {
  const res = await getRules();
  assert.equal(res.status, 200);
  const data = (await res.json()) as { engineVersion: string; defaultOptions: { deduplicate: boolean }; rules: Array<{ id: string }> };
  assert.equal(data.engineVersion, "3.0.0");
  assert.equal(data.defaultOptions.deduplicate, true);
  assert.ok(data.rules.length >= 8);
});

test("API: POST /api/filter processes JSON payload successfully", async () => {
  const req = new Request("http://localhost:3000/api/filter", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      rawText: "user1@gmail.com\nuser2@yahoo.com\nadmin@stripe.com\ntemp@mailinator.com",
      fileName: "test_leads.txt",
      options: {
        excludeDisposableDomains: true,
        flagRoleAccounts: true,
      },
    }),
  });

  const res = await postFilter(req);
  assert.equal(res.status, 200);
  const data = (await res.json()) as {
    telemetry: { validUniqueCount: number; rejectedMalformedCount: number };
    records: Array<{ email: string; isRoleAccount: boolean }>;
  };
  assert.equal(data.telemetry.validUniqueCount, 3);
  assert.equal(data.telemetry.rejectedMalformedCount, 1);
  const adminRec = data.records.find((r) => r.email === "admin@stripe.com");
  assert.equal(adminRec?.isRoleAccount, true);
});

test("API: POST /api/filter processes multipart/form-data file uploads", async () => {
  const formData = new FormData();
  const fileContent = "contact@linear.app\nfounder@zoho.com\ncontact@linear.app";
  const blob = new Blob([fileContent], { type: "text/plain" });
  formData.append("file", blob, "form_leads.txt");
  formData.append("options", JSON.stringify({ deduplicate: true }));

  const req = new Request("http://localhost:3000/api/filter", {
    method: "POST",
    body: formData,
  });

  const res = await postFilter(req);
  assert.equal(res.status, 200);
  const data = (await res.json()) as { telemetry: { validUniqueCount: number; duplicatesRemoved: number } };
  assert.equal(data.telemetry.validUniqueCount, 2);
  assert.equal(data.telemetry.duplicatesRemoved, 1);
});

test("API: POST /api/filter enforces 4.2 MB security payload guard with HTTP 413", async () => {
  const req = new Request("http://localhost:3000/api/filter", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Content-Length": "4500000",
    },
    body: JSON.stringify({ rawText: "dummy" }),
  });

  const res = await postFilter(req);
  assert.equal(res.status, 413);
  const data = (await res.json()) as { error: string };
  assert.ok(data.error.includes("Payload Too Large"));
});

test("API: POST /api/export handles zip, csv, txt, rejected_csv, and json exports", async () => {
  const segResult = runSegmentationEngine({
    rawText: "alpha@gmail.com\nbeta@stripe.com\nmalformed@@email.com",
  });

  // 1. zip export
  const zipReq = new Request("http://localhost:3000/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format: "zip", result: segResult }),
  });
  const zipRes = await postExport(zipReq);
  assert.equal(zipRes.status, 200);
  assert.equal(zipRes.headers.get("Content-Type"), "application/zip");
  const zipBytes = new Uint8Array(await zipRes.arrayBuffer());
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);

  // 2. csv export
  const csvReq = new Request("http://localhost:3000/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format: "csv", result: segResult }),
  });
  const csvRes = await postExport(csvReq);
  assert.equal(csvRes.status, 200);
  assert.ok((await csvRes.text()).includes("email,local_part,domain"));

  // 3. txt export
  const txtReq = new Request("http://localhost:3000/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format: "txt", result: segResult }),
  });
  const txtRes = await postExport(txtReq);
  assert.equal(txtRes.status, 200);
  assert.ok((await txtRes.text()).includes("alpha@gmail.com"));

  // 4. rejected_csv export
  const rejReq = new Request("http://localhost:3000/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format: "rejected_csv", result: segResult }),
  });
  const rejRes = await postExport(rejReq);
  assert.equal(rejRes.status, 200);
  assert.ok((await rejRes.text()).includes("MULTIPLE_AT_SYMBOLS"));

  // 5. json export
  const jsonReq = new Request("http://localhost:3000/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format: "json", result: segResult }),
  });
  const jsonRes = await postExport(jsonReq);
  assert.equal(jsonRes.status, 200);
  const parsed = (await jsonRes.json()) as Array<{ email: string }>;
  assert.ok(Array.isArray(parsed));
  assert.ok(parsed.length > 0);

  // 6. tsv export
  const tsvReq = new Request("http://localhost:3000/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format: "tsv", result: segResult }),
  });
  const tsvRes = await postExport(tsvReq);
  assert.equal(tsvRes.status, 200);
  assert.ok((await tsvRes.text()).startsWith("email\tlocal_part\tdomain"));

  // 7. xml export
  const xmlReq = new Request("http://localhost:3000/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format: "xml", result: segResult }),
  });
  const xmlRes = await postExport(xmlReq);
  assert.equal(xmlRes.status, 200);
  assert.ok((await xmlRes.text()).includes("<mailfilter"));

  // 8. html export
  const htmlReq = new Request("http://localhost:3000/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format: "html", result: segResult }),
  });
  const htmlRes = await postExport(htmlReq);
  assert.equal(htmlRes.status, 200);
  assert.ok((await htmlRes.text()).includes("<!DOCTYPE html>"));
});

test("API: POST /api/verify-mx verifies domain MX records with caching", async () => {
  const req = new Request("http://localhost:3000/api/verify-mx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      domains: ["gmail.com", "this-is-an-invalid-fake-domain-12345.xyz"],
    }),
  });

  const res = await postVerifyMx(req);
  assert.equal(res.status, 200);
  const data = (await res.json()) as {
    results: Array<{ domain: string; hasMx: boolean; primaryExchange: string | null }>;
  };
  assert.equal(data.results.length, 2);

  const gmailResult = data.results.find((r) => r.domain === "gmail.com");
  const fakeResult = data.results.find((r) => r.domain === "this-is-an-invalid-fake-domain-12345.xyz");

  assert.ok(gmailResult);
  assert.equal(gmailResult.hasMx, true);
  assert.ok(gmailResult.primaryExchange);

  assert.ok(fakeResult);
  assert.equal(fakeResult.hasMx, false);
  assert.equal(fakeResult.primaryExchange, null);
});
