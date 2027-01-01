import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

const button = cva("inline-flex items-center justify-center gap-2 rounded-sm text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-40", {
  variants: {
    variant: {
      default: "bg-metal-highlight text-canvas hover:bg-white",
      outline: "border border-hairline bg-surface hover:bg-elevated",
      ghost: "hover:bg-elevated",
      danger: "border border-[#ef4444] bg-[#450a0a] text-white hover:bg-[#7f1d1d]",
    },
    size: { default: "min-h-10 px-4", icon: "size-10 shrink-0" },
  },
  defaultVariants: { variant: "default", size: "default" },
});

type Props = ComponentProps<"button"> & VariantProps<typeof button> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, type = "button", ...props }: Props) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp {...(asChild ? {} : { type })} className={cn(button({ variant, size }), className)} {...props} />;
}
