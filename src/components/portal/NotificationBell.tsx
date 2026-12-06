import { formatDate, formatDateTime } from "@/lib/date-format";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Bell, AlertTriangle } from "lucide-react";
import { loadSubmissionData, markNotifications } from "@/lib/submissions/submissions.functions";
import { generatePerfReminders } from "@/lib/perf/documents.functions";
import { openNotification } from "@/lib/notifications.functions";
import { notificationBody, notificationTitle } from "@/lib/notifications";
import { useLang } from "@/lib/lang-context";
import { at, ACCESS_TEXT_KEYS, type AccessKey } from "@/lib/access/text";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { useLiveAlerts } from "@/lib/use-live-alerts";

export function NotificationBell() {
  const { lang, dir, t } = useLang();
  const { active, user, profile } = useAuth();
  const load = useServerFn(loadSubmissionData);
  const mark = useServerFn(markNotifications);
  const remind = useServerFn(generatePerfReminders);
  const open = useServerFn(openNotification);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [unavailable, setUnavailable] = useState(false);
  const { data } = useQuery({ queryKey: ["submission-data", user?.id], queryFn: () => load(), enabled: active });
  useQuery({ queryKey: ["notification-reminders", user?.id], queryFn: () => remind({ data: {} }), enabled: active, staleTime: 60 * 60 * 1000 });
  const { data: allAlerts = [], isError, isPending } = useLiveAlerts();
  const orgId = profile?.org_id;
  const list = data?.notifications ?? [];
  const alerts = orgId ? allAlerts.filter((alert) => alert.org_id === orgId) : allAlerts;
  const unread = data?.unreadCount ?? list.filter((row) => !row.read_at).length;
  const count = unread + alerts.length;

  const readable = (text: string | null) => {
    let output = text ?? "";
    for (const org of data?.organizations ?? []) output = output.split(/([\s·،:]+)/).map((token) => token === org.id ? (lang === "ar" ? org.name_ar : org.name_en) : token).join("");
    for (const key of ACCESS_TEXT_KEYS) {
      if (key.startsWith("sub.module.") || key.startsWith("sub.status.")) output = output.split(/([\s·،:]+)/).map((token) => token === key || token === key.slice(key.lastIndexOf(".") + 1) ? at(lang, key) : token).join("");
    }
    return output;
  };

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["submission-data"] }),
      queryClient.invalidateQueries({ queryKey: ["notification-page"] }),
    ]);
  };

  const openRow = async (id: string) => {
    setUnavailable(false);
    const result = await open({ data: { id } });
    await invalidate();
    if (result.status === "available" && result.link) await navigate({ to: result.link as "/dashboard" });
    else setUnavailable(true);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" title={at(lang, "notif.bell")} aria-label={at(lang, "notif.bell")}>
          <Bell size={18} />
          {count > 0 && <span className="absolute -top-1 -end-1 bg-destructive text-destructive-foreground rounded-full text-xs min-w-5 h-5 px-1 flex justify-center items-center">{count}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent dir={dir} align="end" className="w-96 max-w-[calc(100vw-2rem)]">
        <Tabs defaultValue="notifications" dir={dir}>
          <TabsList className="w-full">
            <TabsTrigger value="notifications" className="flex-1">{at(lang, "notif.title")} ({unread})</TabsTrigger>
            <TabsTrigger value="alerts" className="flex-1">{at(lang, "notif.alerts")} ({alerts.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="notifications">
            <div className="flex justify-end mb-2">
              <Button size="sm" variant="ghost" disabled={!unread} onClick={async () => { await mark(); await invalidate(); }}>{at(lang, "notif.markAll")}</Button>
            </div>
            {unavailable && <p role="alert" className="mb-2 text-sm text-destructive">{at(lang, "notif.unavailable")}</p>}
            <div className="max-h-96 overflow-y-auto space-y-2">
              {!list.length && <p className="text-muted-foreground text-sm">{at(lang, "notif.empty")}</p>}
              {list.map((row) => (
                <button key={row.id} onClick={() => void openRow(row.id)} className={`w-full text-start block p-2 border-b border-border text-sm ${!row.read_at ? "bg-muted" : ""}`}>
                  <strong>{notificationTitle(row, lang)}</strong>
                  <span className="block text-xs text-muted-foreground break-words">{notificationBody(row, lang, data?.organizations ?? [])} · <bdi dir="ltr">{formatDateTime(row.created_at, lang)}</bdi></span>
                </button>
              ))}
            </div>
          </TabsContent>
          <TabsContent value="alerts">
            <div className="max-h-96 overflow-y-auto space-y-2">
              {!alerts.length && <p className="text-muted-foreground text-sm">{isError ? t("notifications.loadError") : isPending ? t("dashboard.loading") : t("dashboard.noAlerts")}</p>}
              {alerts.map((alert) => (
                <a key={alert.id} href={orgId ? "/portal" : `/${alert.section}`} className="flex gap-2 border-b border-border py-3 text-sm">
                  <AlertTriangle size={16} className={alert.severity === "critical" ? "text-destructive shrink-0" : "text-warning shrink-0"} />
                  <span><strong>{readable(alert.title)}</strong><span className="block text-xs text-muted-foreground break-words">{readable(alert.message)}</span></span>
                </a>
              ))}
            </div>
          </TabsContent>
        </Tabs>
        <div className="mt-3 border-t border-border pt-3 text-center">
          <Link to="/notifications" search={{ page: 1 }} className="text-sm text-primary underline">{at(lang, "notif.viewAll")}</Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
