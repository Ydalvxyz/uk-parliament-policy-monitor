import type { UkPolicyRecord } from "../types.js";
import {
  cleanString,
  computeContentHash,
  computeRecordId,
  fetchJsonWithRetry,
  normalizeDateToIso,
} from "../utils.js";

export interface UkParliamentBillItem {
  billId: number;
  shortTitle?: string | null;
  currentHouse?: string | null;
  originatingHouse?: string | null;
  lastUpdate?: string | null;
  billWithdrawn?: string | null;
  isDefeated?: boolean | null;
  isAct?: boolean | null;
  currentStage?: {
    description?: string | null;
    house?: string | null;
    stageSittings?: { date?: string | null }[] | null;
  } | null;
}

interface UkBillsResponse {
  items?: UkParliamentBillItem[];
}

export function normalizeUkBillItem(
  item: UkParliamentBillItem,
  scrapedAt: string
): UkPolicyRecord {
  const externalId = `BILL-${item.billId}`;
  const title = cleanString(item.shortTitle) ?? `UK Parliament Bill #${item.billId}`;
  const stageDesc = cleanString(item.currentStage?.description);
  const stageOrStatus = item.billWithdrawn
    ? "Withdrawn"
    : item.isDefeated
      ? "Defeated"
      : item.isAct
        ? "Royal Assent (Act)"
        : stageDesc;
  const publishedAt = normalizeDateToIso(item.lastUpdate);
  const nextSittingDate = normalizeDateToIso(
    item.currentStage?.stageSittings?.[0]?.date
  );
  const house =
    cleanString(item.currentHouse) ?? cleanString(item.originatingHouse);
  const sourceUrl = `https://bills.parliament.uk/bills/${item.billId}`;
  const summaryParts = [
    item.originatingHouse ? `Originated in ${item.originatingHouse}.` : null,
    stageOrStatus ? `Current stage: ${stageOrStatus}.` : null,
  ].filter(Boolean);

  return {
    recordId: computeRecordId("uk-parliament-bills", externalId),
    source: "uk-parliament-bills",
    jurisdiction: "UK",
    documentType: "BILL",
    externalId,
    title,
    summary: summaryParts.length > 0 ? summaryParts.join(" ") : null,
    house,
    departmentOrSponsor: null,
    stageOrStatus,
    isAct: typeof item.isAct === "boolean" ? item.isAct : null,
    publishedAt,
    nextSittingDate,
    sourceUrl,
    contentHash: computeContentHash({
      source: "uk-parliament-bills",
      externalId,
      title,
      stageOrStatus,
      publishedAt,
    }),
    scrapedAt,
  };
}

export async function fetchUkParliamentBills(
  maxItems: number,
  scrapedAt: string
): Promise<UkPolicyRecord[]> {
  const results: UkPolicyRecord[] = [];
  const take = Math.min(50, Math.max(1, maxItems));
  const maxPages = Math.min(5, Math.ceil(maxItems / take));

  for (let page = 0; page < maxPages && results.length < maxItems; page++) {
    const params = new URLSearchParams({
      Take: String(take),
      Skip: String(page * take),
      SortOrder: "DateUpdatedDescending",
    });
    const url = `https://bills-api.parliament.uk/api/v1/Bills?${params.toString()}`;
    const data = await fetchJsonWithRetry<UkBillsResponse>(url);
    const items = data.items ?? [];
    if (items.length === 0) break;

    for (const item of items) {
      if (typeof item.billId !== "number") continue;
      results.push(normalizeUkBillItem(item, scrapedAt));
      if (results.length >= maxItems) break;
    }
  }

  return results;
}
