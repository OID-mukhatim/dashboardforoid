import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useLang } from "@/lib/lang-context";
import { at } from "@/lib/access/text";
import { isOrgRole, isProfileActive } from "@/lib/access/roles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lock } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{ title: "تسجيل الدخول | OID" }, { name: "description", content: "الدخول إلى مكتب الإشراف والتطوير المؤسسي وبوابة المؤسسات." }, { property: "og:title", content: "تسجيل الدخول | OID" }, { property: "og:description", content: "الدخول الخاص لحسابات المكتب والمؤسسات." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), ssr: false, component: AuthPage,
});
function AuthPage() {
  const navigate = useNavigate(), qc = useQueryClient(); const { lang, dir, setLang } = useLang(); const t = (k: Parameters<typeof at>[1]) => at(lang,k);
  const [email,setEmail] = useState(""), [password,setPassword] = useState(""), [error,setError] = useState(""), [busy,setBusy] = useState(false);
  return <main dir={dir} className="min-h-screen bg-background flex items-center justify-center p-6"><div className="w-full max-w-md space-y-6"><div className="flex justify-center gap-2" aria-label={t("login.language")}>{(["ar","en"] as const).map(l => <Button key={l} size="sm" aria-pressed={lang === l} variant={lang === l ? "default" : "outline"} onClick={() => setLang(l)}>{l === "ar" ? "العربية" : "English"}</Button>)}</div><div className="text-center"><Lock className="mx-auto text-primary mb-4" size={30}/><h1 className="text-2xl font-bold">{t("login.title")}</h1><p className="text-sm text-muted-foreground mt-2">{lang === "ar" ? "مكتب الإشراف والتطوير المؤسسي — OID" : "Oversight and Institutional Development (OID)"}</p></div><form className="space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); const r = await supabase.auth.signInWithPassword({email,password}); if(r.error || !r.data.user) { setError(t("login.invalid")); setBusy(false); return; } const p = await supabase.from("user_roles").select("role,is_active,expires_at").eq("user_id",r.data.user.id).maybeSingle(); if(p.error || !isProfileActive(p.data)) { await supabase.auth.signOut(); qc.clear(); setError(t("login.blocked")); setBusy(false); return; } await supabase.rpc("set_my_language", {p_lang:lang}); await qc.invalidateQueries(); await navigate({to:isOrgRole(p.data?.role) ? "/portal" : "/dashboard"}); setBusy(false); }}><label className="block text-sm space-y-1">{t("acc.email")}<Input required type="email" dir="ltr" value={email} autoComplete="username" onChange={e => setEmail(e.target.value)}/></label><label className="block text-sm space-y-1">{t("login.password")}<Input required type="password" dir="ltr" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/></label>{error && <p role="alert" className="text-destructive text-sm">{error}</p>}<Button className="w-full" disabled={busy}>{t("login.submit")}</Button><p className="text-xs text-muted-foreground text-center">{t("login.selfSignup")}</p></form></div></main>;
}
