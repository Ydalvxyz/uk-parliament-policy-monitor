import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Ajv } from "ajv";
import { normalizeUkBillItem } from "../src/sources/ukBills.js";
import { normalizeUkStatementItem } from "../src/sources/ukStatements.js";
import { matchesFilters } from "../src/utils.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const datasetSchemaRaw = JSON.parse(
  readFileSync(resolve(__dirname, "../../.actor/dataset_schema.json"), "utf8")
);
const ajv = new Ajv({ strict: false });
const validateRecord = ajv.compile(datasetSchemaRaw.fields);

test("normalizeUkBillItem emits AJV-valid record including null optional fields", () => {
  const rec = normalizeUkBillItem(
    {
      billId: 4124,
      shortTitle: "Health Bill",
      currentHouse: "Lords",
      originatingHouse: "Commons",
      lastUpdate: "2026-12-22T16:26:46.434Z",
      isAct: false,
      currentStage: {
        description: "Report stage",
        stageSittings: [{ date: "2027-01-11T00:00:00" }],
      },
    },
    "2026-12-22T20:00:00.000Z"
  );

  assert.equal(rec.documentType, "BILL");
  assert.equal(rec.departmentOrSponsor, null);
  assert.equal(rec.isAct, false);
  assert.equal(validateRecord(rec), true, JSON.stringify(validateRecord.errors));
});

test("normalizeUkStatementItem emits AJV-valid record with null optional fields", () => {
  const rec = normalizeUkStatementItem(
    {
      id: 1973539,
      uin: "HLWS627",
      dateMade: "2026-12-17T00:00:00",
      answeringBodyName: "Ministry of Housing, Communities and Local Government",
      title: "Provisional Local Government Finance Settlement 2027-28",
      text: "<p>My Honourable Friend has made the following statement.</p>",
    },
    "2026-12-22T20:00:00.000Z"
  );

  assert.equal(rec.documentType, "MINISTERIAL_STATEMENT");
  assert.equal(rec.house, "Lords");
  assert.equal(rec.isAct, null);
  assert.equal(rec.nextSittingDate, null);
  assert.equal(validateRecord(rec), true, JSON.stringify(validateRecord.errors));
});

test("matchesFilters filters by keywords and sinceDate", () => {
  const rec = normalizeUkBillItem(
    {
      billId: 5000,
      shortTitle: "Digital Finance Regulation Bill",
      lastUpdate: "2026-12-22T10:00:00Z",
    },
    "2026-12-22T20:00:00.000Z"
  );
  assert.equal(matchesFilters(rec, { keywords: ["finance"], sinceDate: "2026-12-01T00:00:00.000Z" }), true);
  assert.equal(matchesFilters(rec, { keywords: ["agriculture"], sinceDate: null }), false);
  assert.equal(matchesFilters(rec, { keywords: [], sinceDate: "2026-12-25T00:00:00.000Z" }), false);
});
