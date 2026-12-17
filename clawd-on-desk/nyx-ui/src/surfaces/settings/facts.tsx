// A list of read-only facts (version, address, path): the label above, the value below, free to
// wrap and to be selected and copied. Rows are not the right shape for these, because a Row's
// control never wraps.
export function Facts({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="divide-y divide-border/60">
      {items.map((item) => (
        <div key={item.label} className="px-4 py-3">
          <dt className="text-[13px] text-muted-foreground">{item.label}</dt>
          <dd className="mt-0.5 text-sm leading-5 break-words select-text">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
