import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useLang } from "@/lib/lang-context";
import { at } from "@/lib/access/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
export function PasswordChange() {
 const {lang,dir}=useLang();const t=(k:Parameters<typeof at>[1])=>at(lang,k);const qc=useQueryClient();
 const [password,setPassword]=useState(""),[confirm,setConfirm]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 return <main className="min-h-screen bg-background flex items-center justify-center p-6" dir={dir}><form className="w-full max-w-md space-y-4" onSubmit={async e=>{e.preventDefault();if(password!==confirm){setError(t("pwd.mismatch"));return;}setBusy(true);const r=await supabase.auth.updateUser({password});if(r.error)setError(lang==="ar"?"تعذّر تغيير كلمة المرور":"Could not change password");else{const result=await supabase.rpc("clear_password_change");if(result.error)setError(lang==="ar"?"تعذّر حفظ التغيير":"Could not save change");else await qc.invalidateQueries({queryKey:["my-roles"]});}setBusy(false);}}><h1 className="text-2xl font-bold">{t("pwd.title")}</h1><p className="text-muted-foreground text-sm">{t("pwd.hint")}</p><label className="block space-y-1">{t("pwd.new")}<Input required minLength={8} type="password" dir="ltr" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password"/></label><label className="block space-y-1">{t("pwd.confirm")}<Input required type="password" dir="ltr" value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="new-password"/></label>{error&&<p role="alert" className="text-destructive">{error}</p>}<Button disabled={busy} className="w-full">{t("acc.save")}</Button></form></main>;
}
