import { useState } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, ChevronLeft, ChevronRight } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { at, type AccessKey } from "@/lib/access/text";
import { notificationBody, notificationTitle, NOTIFICATION_TYPES } from "@/lib/notifications";
import { notificationPageQueryOptions, openNotification, type NotificationSearch } from "@/lib/notifications.functions";
import { markNotifications } from "@/lib/submissions/submissions.functions";
import { NotificationBell } from "@/components/portal/NotificationBell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const route = getRouteApi("/_authenticated/notifications");
const selectClass = "h-10 rounded-md border border-input bg-background px-3 text-sm";

export function NotificationCenterPage() {
  const search = route.useSearch();
  const navigate = useNavigate();
  const { lang, dir, setLang } = useLang();
  const { isOrgUser } = useAuth();
  const queryClient = useQueryClient();
  const open = useServerFn(openNotification);
  const markAll = useServerFn(markNotifications);
  const { data } = useSuspenseQuery(notificationPageQueryOptions(search));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const t = (key: AccessKey) => at(lang, key);
  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));

  const updateSearch = (patch: Partial<NotificationSearch>) => {
    setUnavailable(null);
    void navigate({
      to: "/notifications",
      replace: true,
      search: { ...search, ...patch, page: patch.page ?? 1 },
    });
  };

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["notification-page"] }),
      queryClient.invalidateQueries({ queryKey: ["submission-data"] }),
    ]);
  };

  const openRow = async (id: string) => {
    setBusyId(id);
    setUnavailable(null);
    try {
      const result = await open({ data: { id } });
      await invalidate();
      if (result.status === "available" && result.link) {
        await navigate({ to: result.link as "/dashboard" });
      } else {
        setUnavailable(id);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div dir={dir} className="min-h-screen bg-background">
      <header className="header-grad text-primary-foreground px-4 md:px-8 py-4 flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-3">
          <BellRing size={22} />
          <h1 className="text-xl font-bold">{t("notif.title")}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setLang(lang === "ar" ? "en" : "ar")}>{lang === "ar" ? "English" : "العربية"}</Button>
          <NotificationBell />
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4 md:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to={isOrgUser ? "/portal" : "/dashboard"} className="text-primary text-sm underline">{t("acc.back")}</Link>
          <Button
            variant="outline"
            disabled={!data.notifications.some((row) => !row.read_at)}
            onClick={async () => { await markAll(); await invalidate(); }}
          >
            {t("notif.markAll")}
          </Button>
        </div>

        <section aria-label={t("notif.filters")} className="grid gap-3 rounded-lg border border-border bg-card p-4 md:grid-cols-2 lg:grid-cols-5">
          <label className="space-y-1 text-sm">
            <span>{t("notif.type")}</span>
            <select className={`${selectClass} w-full`} value={search.type ?? ""} onChange={(event) => updateSearch({ type: (event.target.value || undefined) as NotificationSearch["type"] })}>
              <option value="">{t("notif.allTypes")}</option>
              {NOTIFICATION_TYPES.map((type) => <option key={type} value={type}>{at(lang, `notif.${type}` as AccessKey)}</option>)}
            </select>
          </label>
          {!isOrgUser && (
            <label className="space-y-1 text-sm">
              <span>{t("notif.org")}</span>
              <select className={`${selectClass} w-full`} value={search.org ?? ""} onChange={(event) => updateSearch({ org: event.target.value || undefined })}>
                <option value="">{t("notif.allOrgs")}</option>
                {data.organizations.map((org) => <option key={org.id} value={org.id}>{lang === "ar" ? org.name_ar : org.name_en}</option>)}
              </select>
            </label>
          )}
          <label className="space-y-1 text-sm">
            <span>{t("notif.status")}</span>
            <select className={`${selectClass} w-full`} value={search.status ?? ""} onChange={(event) => updateSearch({ status: (event.target.value || undefined) as NotificationSearch["status"] })}>
              <option value="">{t("notif.allStatus")}</option>
              <option value="unread">{t("notif.unread")}</option>
              <option value="read">{t("notif.read")}</option>
            </select>
          </label>
          <label className="space-y-1 text-sm"><span>{t("notif.fromDate")}</span><Input type="date" dir="ltr" value={search.from ?? ""} onChange={(event) => updateSearch({ from: event.target.value || undefined })} /></label>
          <label className="space-y-1 text-sm"><span>{t("notif.toDate")}</span><Input type="date" dir="ltr" value={search.to ?? ""} onChange={(event) => updateSearch({ to: event.target.value || undefined })} /></label>
        </section>

        <p className="text-sm text-muted-foreground">{t("notif.total")}: {data.total}</p>
        <section className="divide-y divide-border rounded-lg border border-border bg-card" aria-live="polite">
          {!data.notifications.length && <p className="p-8 text-center text-muted-foreground">{t("notif.empty")}</p>}
          {data.notifications.map((row) => (
            <article key={row.id} className={!row.read_at ? "bg-muted/60" : ""}>
              <button className="w-full p-4 text-start space-y-2 disabled:opacity-60" disabled={busyId === row.id} onClick={() => void openRow(row.id)}>
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{notificationTitle(row, lang)}</strong>
                  <time className="text-xs text-muted-foreground" dir="ltr">{new Date(row.created_at).toLocaleString(lang)}</time>
                </span>
                <span className="block text-sm text-muted-foreground break-words">{notificationBody(row, lang, data.organizations)}</span>
                <span className="inline-block text-xs text-primary">{row.read_at ? t("notif.read") : t("notif.unread")} · {t("sub.open")}</span>
              </button>
              {unavailable === row.id && <p role="alert" className="px-4 pb-4 text-sm text-destructive">{t("notif.unavailable")}</p>}
            </article>
          ))}
        </section>

        <nav className="flex items-center justify-center gap-3" aria-label={t("notif.pagination")}>
          <Button variant="outline" size="sm" disabled={data.page <= 1} onClick={() => updateSearch({ page: data.page - 1 })}><ChevronRight size={16} />{t("notif.previous")}</Button>
          <span className="text-sm">{data.page} / {pageCount}</span>
          <Button variant="outline" size="sm" disabled={data.page >= pageCount} onClick={() => updateSearch({ page: data.page + 1 })}>{t("notif.next")}<ChevronLeft size={16} /></Button>
        </nav>
      </main>
    </div>
  );
}
