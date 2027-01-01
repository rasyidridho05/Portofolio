import { Tabs as T } from "radix-ui";
import type { ReactNode } from "react";

export function Tabs({ tabs }: { tabs: { id: string; label: string; content: ReactNode }[] }) {
  return (
    <T.Root defaultValue={tabs[0]?.id}>
      <T.List className="mb-4 flex gap-1 border-b border-hairline">
        {tabs.map((t) => (
          <T.Trigger key={t.id} value={t.id} className="min-h-10 border-b-2 border-transparent px-3 text-sm text-secondary data-[state=active]:border-metal-highlight data-[state=active]:text-primary">
            {t.label}
          </T.Trigger>
        ))}
      </T.List>
      {tabs.map((t) => (
        <T.Content key={t.id} value={t.id} className="space-y-4">{t.content}</T.Content>
      ))}
    </T.Root>
  );
}
