import { queryOptions } from "@tanstack/react-query";
import { loadFinance } from "./finance.functions";
import type { SavedReport, PartnerLite } from "./types";
export type FinanceWorkspace = {
  users: Record<string,string>;
  reports: SavedReport[];
  partners: PartnerLite[];
  advisor: { archived: boolean; reason: string | null } | null;
  activeYears: Record<string, number>;
  events: {
    id: string;
    report_id: string;
    from_status: string;
    to_status: string;
    reason: string | null;
    changed_at: string;
    changed_by: string | null;
  }[];
};
export const financeQueryOptions = queryOptions({
  queryKey: ["finance-data"],
  queryFn: async () => JSON.parse(await loadFinance()) as FinanceWorkspace,
});
