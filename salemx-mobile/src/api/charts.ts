import { api } from "./client";
import type { ChartsResult } from "../types/charts";

export type GetChartsOptions = {
  limit?: number;
  signal?: AbortSignal;
};

export function getCharts(options: GetChartsOptions = {}): Promise<ChartsResult> {
  const params = new URLSearchParams();
  if (
    typeof options.limit === "number" &&
    Number.isFinite(options.limit) &&
    options.limit > 0
  ) {
    params.set("limit", String(Math.floor(options.limit)));
  }

  const query = params.toString();
  const path = query ? `/api/v1/charts?${query}` : "/api/v1/charts";
  return api.get<ChartsResult>(path, undefined, { signal: options.signal });
}
