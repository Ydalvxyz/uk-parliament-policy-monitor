import { Actor, log } from "apify";
import { fetchUkParliamentBills } from "./sources/ukBills.js";
import { fetchUkMinisterialStatements } from "./sources/ukStatements.js";
import type { ActorInput, SourceName, UkPolicyRecord } from "./types.js";
import { matchesFilters, normalizeDateToIso, safeCharge } from "./utils.js";

const DEFAULT_SOURCES: SourceName[] = [
  "uk-parliament-bills",
  "uk-ministerial-statements",
];
const PUSH_BATCH_SIZE = 25;

await Actor.init();

try {
  const input = (await Actor.getInput<ActorInput>()) ?? {};
  const requestedSources =
    input.sources && input.sources.length > 0 ? input.sources : DEFAULT_SOURCES;
  const keywords = (input.keywords ?? []).map((k) => k.trim()).filter(Boolean);
  const sinceDate = normalizeDateToIso(input.sinceDate);
  const maxItems = Math.max(1, Math.min(500, input.maxItems ?? 60));
  const maxItemsPerSource = Math.max(
    1,
    Math.min(250, input.maxItemsPerSource ?? 30)
  );
  const scrapedAt = new Date().toISOString();

  await safeCharge("run-start", 1);

  const collected: UkPolicyRecord[] = [];
  const seenIds = new Set<string>();
  const sourceStats: Record<
    string,
    { fetched: number; emitted: number; error?: string }
  > = {};

  for (const source of requestedSources) {
    if (collected.length >= maxItems) break;
    try {
      let rawRecords: UkPolicyRecord[] = [];
      if (source === "uk-parliament-bills") {
        rawRecords = await fetchUkParliamentBills(maxItemsPerSource, scrapedAt);
      } else if (source === "uk-ministerial-statements") {
        rawRecords = await fetchUkMinisterialStatements(
          maxItemsPerSource,
          scrapedAt
        );
      }

      let emittedForSource = 0;
      for (const rec of rawRecords) {
        if (collected.length >= maxItems || emittedForSource >= maxItemsPerSource) {
          break;
        }
        if (seenIds.has(rec.recordId)) continue;
        if (!matchesFilters(rec, { keywords, sinceDate })) continue;

        seenIds.add(rec.recordId);
        collected.push(rec);
        emittedForSource++;
      }

      sourceStats[source] = {
        fetched: rawRecords.length,
        emitted: emittedForSource,
      };
      log.info(`Source "${source}" completed`, sourceStats[source]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sourceStats[source] = { fetched: 0, emitted: 0, error: message };
      log.error(`Source "${source}" failed: ${message}`);
    }
  }

  collected.sort((a, b) =>
    String(b.publishedAt ?? "").localeCompare(String(a.publishedAt ?? ""))
  );

  if (collected.length > 0) {
    for (let i = 0; i < collected.length; i += PUSH_BATCH_SIZE) {
      const batch = collected.slice(i, i + PUSH_BATCH_SIZE);
      await Actor.pushData(batch);
    }
    const charge = await safeCharge(
      "uk-policy-record-extracted",
      collected.length
    );
    log.info("Pushed UK Parliament policy records to dataset", {
      totalEmitted: collected.length,
      chargedCount: charge.chargedCount,
    });
  } else {
    log.warning("No UK Parliament policy records matched the configured filters.");
  }

  await Actor.setValue("RUN_SUMMARY", {
    actor: "uk-parliament-policy-monitor",
    scrapedAt,
    totalEmitted: collected.length,
    sourcesRequested: requestedSources,
    sourceStats,
    filters: {
      keywords,
      sinceDate: sinceDate ?? null,
      maxItems,
      maxItemsPerSource,
    },
  });

  await Actor.exit();
} catch (err) {
  log.exception(err as Error, "Actor failed");
  await Actor.fail((err as Error).message);
}
