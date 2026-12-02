import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { loadAlerts } from "./alerts.functions";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "./lang-context";

export function useLiveAlerts() {
  const { user, active } = useAuth();
  const { lang } = useLang();
  const load = useServerFn(loadAlerts);
  return useQuery({ queryKey: ["live-alerts", lang, user?.id], queryFn: () => load({ data: { lang } }), enabled: active, refetchInterval: 10000 });
}