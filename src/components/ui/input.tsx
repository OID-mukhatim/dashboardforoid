import * as React from "react";

import { cn } from "@/lib/utils";
import { dateInputDisplay, parseDateInput } from "@/lib/date-format";
import { useLang } from "@/lib/lang-context";

const DateInput = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(({ type, value, onChange, onBlur, ...props }, ref) => {
  const { lang } = useLang();
  const datetime = type === "datetime-local";
  const [text, setText] = React.useState(() => dateInputDisplay(String(value ?? ""), datetime));
  React.useEffect(() => setText(dateInputDisplay(String(value ?? ""), datetime)), [value, datetime]);
  return <input {...props} ref={ref} type="text" dir="ltr" lang={lang} inputMode={datetime ? "text" : "numeric"} placeholder={datetime ? "DD-MM-YYYY, HH:mm" : "DD-MM-YYYY"} value={text}
    onChange={event => {
      setText(event.target.value);
      const parsed = parseDateInput(event.target.value, datetime);
      event.target.setCustomValidity(parsed === null ? lang === "ar" ? "أدخل تاريخاً صحيحاً بصيغة يوم-شهر-سنة" : "Enter a valid day-month-year date" : "");
      if (parsed !== null) onChange?.({ ...event, target: { ...event.target, value: parsed }, currentTarget: { ...event.currentTarget, value: parsed } });
    }} onBlur={event => { const parsed = parseDateInput(event.target.value, datetime); if (parsed !== null) onBlur?.({ ...event, target: { ...event.target, value: parsed }, currentTarget: { ...event.currentTarget, value: parsed } }); }}/>
});
DateInput.displayName = "DateInput";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    if (type === "date" || type === "datetime-local") return <DateInput ref={ref} type={type} {...props} className={cn("flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 md:text-sm", className)}/>;
    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
