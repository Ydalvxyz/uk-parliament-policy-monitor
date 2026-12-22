import { createHash } from "node:crypto";
import { Actor, log } from "apify";
import type { UkPolicyRecord } from "./types.js";

export const DEFAULT_USER_AGENT =
  "OrbitGuardLabs-UkParliamentPolicyMonitor/0.1 (+https://orbitguard-labs.example; Apify Actor)";

export function stripHtml(input: string | undefined | null): string {
  if (!input) return "";
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanString(val: string | undefined | null): string | null {
  if (val === undefined || val === null) return null;
  const cleaned = stripHtml(String(val));
  return cleaned.length > 0 ? cleaned : null;
}

export function normalizeDateToIso(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return `${cleaned}T00:00:00.000Z`;
  }
  const parsed = new Date(cleaned);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function computeRecordId(source: string, uniqueKey: string): string {
  const digest = createHash("sha256")
    .update(`${source}::${uniqueKey.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 16);
  return `${source}-${digest}`;
}

export function computeContentHash(parts: {
  source: string;
  externalId: string;
  title: string;
  stageOrStatus: string | null;
  publishedAt: string | null;
}): string {
  return createHash("sha256")
    .update(
      [
        parts.source,
        parts.externalId,
        parts.title,
        parts.stageOrStatus ?? "",
        parts.publishedAt ?? "",
      ].join("|")
    )
    .digest("hex");
}

export function matchesFilters(
  rec: UkPolicyRecord,
  opts: { keywords: string[]; sinceDate: string | null }
): boolean {
  if (opts.sinceDate && rec.publishedAt && rec.publishedAt < opts.sinceDate) {
    return false;
  }

  if (opts.keywords.length > 0) {
    const haystack = [
      rec.title,
      rec.summary ?? "",
      rec.departmentOrSponsor ?? "",
      rec.stageOrStatus ?? "",
      rec.house ?? "",
      rec.externalId,
    ]
      .join(" ")
      .toLowerCase();

    const matched = opts.keywords.some((kw) => haystack.includes(kw.toLowerCase()));
    if (!matched) return false;
  }

  return true;
}

export async function fetchJsonWithRetry<T>(
  url: string,
  retries = 2,
  timeoutMs = 15000
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": DEFAULT_USER_AGENT,
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function safeCharge(
  eventName: string,
  count = 1
): Promise<{ chargedCount: number }> {
  try {
    const res = await Actor.charge({ eventName, count });
    return { chargedCount: res?.chargedCount ?? 0 };
  } catch (err) {
    log.debug(`Charge skipped for "${eventName}" (local/non-PPE mode)`, {
      error: err instanceof Error ? err.message : String(err),
    });
    return { chargedCount: 0 };
  }
}
