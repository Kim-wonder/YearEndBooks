import type { ParsedQuery } from "@/lib/validation/search";

export interface RawBook {
  source: string;
  sourceBookId: string | null;
  isbn: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  publishDate: string | null;
  coverUrl: string | null;
  link: string | null;
}

export interface ProviderResult {
  items: RawBook[];
  page: number;
  hasNext: boolean;
  total: number | null;
}

export type ProviderErrorCode = "NOT_CONFIGURED" | "RATE_LIMITED" | "PROVIDER_UNAVAILABLE" | "PROVIDER_AUTH";

export class ProviderError extends Error {
  constructor(
    public code: ProviderErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface BookProvider {
  id: string;
  search(q: Extract<ParsedQuery, { ok: true }>, opts: { fetch?: typeof fetch; signal?: AbortSignal }): Promise<ProviderResult>;
}
