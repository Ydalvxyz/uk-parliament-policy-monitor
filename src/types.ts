export type SourceName =
  | "uk-parliament-bills"
  | "uk-ministerial-statements";

export interface ActorInput {
  sources?: SourceName[];
  keywords?: string[];
  sinceDate?: string;
  maxItems?: number;
  maxItemsPerSource?: number;
}

export interface UkPolicyRecord {
  recordId: string;
  source: SourceName;
  jurisdiction: "UK";
  documentType: "BILL" | "MINISTERIAL_STATEMENT";
  externalId: string;
  title: string;
  summary: string | null;
  house: string | null;
  departmentOrSponsor: string | null;
  stageOrStatus: string | null;
  isAct: boolean | null;
  publishedAt: string | null;
  nextSittingDate: string | null;
  sourceUrl: string;
  contentHash: string;
  scrapedAt: string;
}
