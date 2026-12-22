import type { UkPolicyRecord } from "../types.js";
import {
  cleanString,
  computeContentHash,
  computeRecordId,
  fetchJsonWithRetry,
  normalizeDateToIso,
} from "../utils.js";

export interface UkWrittenStatementValue {
  id: number;
  uin?: string | null;
  house?: string | null;
  dateMade?: string | null;
  answeringBodyName?: string | null;
  memberRole?: string | null;
  title?: string | null;
  text?: string | null;
}

interface UkWrittenStatementsResponse {
  results?: { value?: UkWrittenStatementValue }[];
}

export function normalizeUkStatementItem(
  item: UkWrittenStatementValue,
  scrapedAt: string
): UkPolicyRecord {
  const externalId = cleanString(item.uin) ?? `WS-${item.id}`;
  const title = cleanString(item.title) ?? `Ministerial Statement ${externalId}`;
  const fullText = cleanString(item.text);
  const summary = fullText
    ? fullText.length > 600
      ? `${fullText.slice(0, 597)}...`
      : fullText
    : null;
  const publishedAt = normalizeDateToIso(item.dateMade);
  const house =
    cleanString(item.house) ??
    (externalId.startsWith("HL")
      ? "Lords"
      : externalId.startsWith("HC")
        ? "Commons"
        : null);
  const departmentOrSponsor =
    cleanString(item.answeringBodyName) ?? cleanString(item.memberRole);
  const datePart = publishedAt ? publishedAt.slice(0, 10) : "latest";
  const sourceUrl = `https://questions-statements.parliament.uk/written-statements/detail/${datePart}/${encodeURIComponent(externalId)}`;

  return {
    recordId: computeRecordId("uk-ministerial-statements", String(item.id)),
    source: "uk-ministerial-statements",
    jurisdiction: "UK",
    documentType: "MINISTERIAL_STATEMENT",
    externalId,
    title,
    summary,
    house,
    departmentOrSponsor,
    stageOrStatus: externalId,
    isAct: null,
    publishedAt,
    nextSittingDate: null,
    sourceUrl,
    contentHash: computeContentHash({
      source: "uk-ministerial-statements",
      externalId,
      title,
      stageOrStatus: externalId,
      publishedAt,
    }),
    scrapedAt,
  };
}

export async function fetchUkMinisterialStatements(
  maxItems: number,
  scrapedAt: string
): Promise<UkPolicyRecord[]> {
  const results: UkPolicyRecord[] = [];
  const take = Math.min(50, Math.max(1, maxItems));
  const maxPages = Math.min(5, Math.ceil(maxItems / take));

  for (let page = 0; page < maxPages && results.length < maxItems; page++) {
    const params = new URLSearchParams({
      take: String(take),
      skip: String(page * take),
    });
    const url = `https://questions-statements-api.parliament.uk/api/writtenstatements/statements?${params.toString()}`;
    const data = await fetchJsonWithRetry<UkWrittenStatementsResponse>(url);
    const items = data.results ?? [];
    if (items.length === 0) break;

    for (const row of items) {
      if (!row.value || typeof row.value.id !== "number") continue;
      results.push(normalizeUkStatementItem(row.value, scrapedAt));
      if (results.length >= maxItems) break;
    }
  }

  return results;
}
