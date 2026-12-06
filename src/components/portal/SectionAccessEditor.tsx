import { useLang } from "@/lib/lang-context";
import { type AppRole } from "@/lib/access/roles";
import { ACCESS_LEVELS, SECTION_KEYS, SECTION_LABELS, defaultSections, entryAllowed, sectionLocked, type SectionMap } from "@/lib/access/sections";
import { Button } from "@/components/ui/button";
import { RotateCcw, LockKeyhole } from "lucide-react";

export function SectionAccessEditor({ role, value, onChange }: { role: AppRole; value: SectionMap; onChange: (value: SectionMap) => void }) {
  const { lang } = useLang();
  const labels = { hidden: lang === "ar" ? "مخفي" : "Hidden", read: lang === "ar" ? "قراءة" : "Read", entry: lang === "ar" ? "إدخال" : "Entry" };
  if (role === "admin") return <p className="text-sm text-muted-foreground">{lang === "ar" ? "المدير يملك جميع الأقسام وصلاحية الاعتماد." : "The director has all sections and approval authority."}</p>;
  return <section className="space-y-3" aria-label={lang === "ar" ? "صلاحيات الأقسام" : "Section permissions"}>
    <header className="flex items-center justify-between gap-2"><h3 className="font-semibold">{lang === "ar" ? "صلاحيات الأقسام" : "Section permissions"}</h3><Button type="button" variant="outline" size="sm" onClick={() => onChange(defaultSections(role))}><RotateCcw size={14}/>{lang === "ar" ? "استعادة افتراضي الدور" : "Restore role defaults"}</Button></header>
    <div className="divide-y divide-border">
      {SECTION_KEYS.map(key => {
        const locked = sectionLocked(role, key);
        return <fieldset key={key} disabled={locked} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${locked ? "opacity-50" : ""}`} data-section-key={key}>
          <legend className="sr-only">{SECTION_LABELS[key][lang]}</legend>
          <span className="inline-flex items-center gap-2 text-sm">{locked && <LockKeyhole size={13}/>} {SECTION_LABELS[key][lang]}</span>
          <div className="flex gap-1" role="radiogroup" aria-label={SECTION_LABELS[key][lang]}>{ACCESS_LEVELS.map(access => <Button type="button" key={access} role="radio" aria-checked={value[key] === access} disabled={locked || (access === "entry" && !entryAllowed(role, key))} variant={value[key] === access ? "secondary" : "ghost"} size="sm" onClick={() => onChange({ ...value, [key]: access })}>{labels[access]}</Button>)}</div>
        </fieldset>;
      })}
    </div>
  </section>;
}