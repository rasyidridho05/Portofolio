/** Dialog dan Sheet (pola shadcn di atas Radix Dialog). */
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

const SIDES = {
  center: "left-1/2 top-1/2 max-h-[85svh] w-[min(34rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-md border",
  right: "inset-y-0 right-0 w-[min(40rem,100vw)] border-l",
  left: "inset-y-0 left-0 w-72 border-r",
  full: "inset-2 rounded-md border",
};

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: keyof typeof SIDES;
  children: ReactNode;
}

export function Modal({ open, onClose, title, side = "center", children }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70" />
        <Dialog.Content aria-describedby={undefined} className={cn("fixed z-50 flex flex-col border-hairline bg-surface text-primary", SIDES[side])}>
          <div className="flex items-center justify-between gap-4 border-b border-hairline py-2 pl-5 pr-2">
            <Dialog.Title className="font-display text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Close aria-label="Tutup" className="flex size-10 items-center justify-center rounded-sm hover:bg-elevated">
              <X aria-hidden className="size-4" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
