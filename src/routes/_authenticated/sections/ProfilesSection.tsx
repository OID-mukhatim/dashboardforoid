import { useState } from "react";
import { InstitutionProfileView } from "@/components/portal/PortalInstitutionProfile";
import { SectionTitle } from "./_shared";
import { useLang } from "@/lib/lang-context";
import { ORGS } from "@/lib/org-registry";

export function ProfilesSection() {
  const { lang, t } = useLang();
  const [orgId, setOrgId] = useState(ORGS[0]?.id ?? "");
  return <div className="space-y-6">
    <SectionTitle title={t("profiles.title")} subtitle={t("profiles.subtitle")}/>
    <label className="grid gap-1 text-sm max-w-md">{lang === "ar" ? "المؤسسة" : "Institution"}
      <select aria-label={lang === "ar" ? "مؤسسة الاستمارة" : "Profile institution"} className="h-10 rounded-md border border-input bg-background px-3" value={orgId} onChange={(e) => setOrgId(e.target.value)}>
        {ORGS.map((org) => <option key={org.id} value={org.id}>{lang === "ar" ? org.nameAr : org.nameEn}</option>)}
      </select>
    </label>
    {orgId && <InstitutionProfileView key={orgId} orgId={orgId}/>} 
  </div>;
}
