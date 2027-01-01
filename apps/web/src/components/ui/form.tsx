import { Switch as SwitchPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils";

const control = "w-full min-h-10 rounded-sm border border-hairline bg-elevated px-3 py-2 text-sm text-primary placeholder:text-muted disabled:opacity-50";

export const Input = ({ className, ...props }: ComponentProps<"input">) => <input className={cn(control, className)} {...props} />;
export const Textarea = ({ className, ...props }: ComponentProps<"textarea">) => <textarea rows={4} className={cn(control, className)} {...props} />;
export const Select = ({ className, ...props }: ComponentProps<"select">) => <select className={cn(control, className)} {...props} />;

export function Labeled({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="flex justify-between gap-2 text-secondary">
        {label}
        {hint}
      </span>
      {children}
    </label>
  );
}

export function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex min-h-10 items-center justify-between gap-3 text-sm">
      <span className="text-secondary">{label}</span>
      <SwitchPrimitive.Root checked={checked} onCheckedChange={onChange} disabled={disabled} className="h-6 w-11 shrink-0 rounded-full border border-hairline bg-elevated data-[state=checked]:bg-metal-highlight disabled:opacity-50">
        <SwitchPrimitive.Thumb className="block size-5 translate-x-0.5 rounded-full bg-metal-mid transition-transform data-[state=checked]:translate-x-5 data-[state=checked]:bg-canvas" />
      </SwitchPrimitive.Root>
    </label>
  );
}

export const FormError = ({ message }: { message?: string | null }) =>
  message ? <p role="alert" className="whitespace-pre-line rounded-sm border border-[#ef4444] bg-[#450a0a] p-3 text-sm text-white">{message}</p> : null;
