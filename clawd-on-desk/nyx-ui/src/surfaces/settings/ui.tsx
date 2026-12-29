// Building blocks shared by every Settings section (and mounted by Task 10's sections):
// a page header, grouped cards of rows, and the few controls whose shadcn versions
// need a Windows-settings look or a proper accessible name.
import { useId, type ReactNode } from "react";
import { cn } from "cn";
import { Slider as SliderPrimitive, Switch as SwitchPrimitive } from "radix-ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export function SectionHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-6">
      <h1 className="text-[28px] leading-9 font-semibold tracking-tight">{title}</h1>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
    </header>
  );
}

/** A titled card; its rows are separated by hairlines. */
export function Group({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("mb-6", className)}>
      {title ? <h2 className="mb-2 px-1 text-sm font-semibold">{title}</h2> : null}
      <div className="overflow-hidden rounded-lg border border-border/70 bg-card shadow-xs [&>*+*]:border-t [&>*+*]:border-border/60">
        {children}
      </div>
    </section>
  );
}

type RowIds = { labelId: string; descId: string };

/** One setting: label and description on the left, the control on the right. */
export function Row({
  label,
  description,
  children,
  icon,
}: {
  label: string;
  description?: string;
  children?: ReactNode | ((ids: RowIds) => ReactNode);
  icon?: ReactNode;
}) {
  const base = useId();
  const ids = { labelId: base + "-label", descId: base + "-desc" };
  return (
    <div className="flex min-h-[60px] items-center gap-4 px-4 py-3">
      {icon ? <div className="shrink-0 text-muted-foreground [&>svg]:size-5">{icon}</div> : null}
      <div className="min-w-0 flex-1">
        <div id={ids.labelId} className="text-sm leading-5 font-medium">
          {label}
        </div>
        {description ? (
          <p id={ids.descId} className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {children ? <div className="flex shrink-0 items-center gap-3">{typeof children === "function" ? children(ids) : children}</div> : null}
    </div>
  );
}

/** A Windows-style switch: 40 by 20, outlined when off, filled when on. */
export function ToggleSwitch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "peer inline-flex h-5 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors outline-none",
        "focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
        "data-[state=unchecked]:border-muted-foreground/70 data-[state=unchecked]:bg-transparent",
        "data-[state=checked]:border-primary data-[state=checked]:bg-primary",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block size-3 rounded-full transition-transform",
          "data-[state=unchecked]:translate-x-[3px] data-[state=unchecked]:bg-muted-foreground",
          "data-[state=checked]:translate-x-[23px] data-[state=checked]:bg-primary-foreground",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export function SwitchRow({
  label,
  description,
  checked,
  onChange,
  disabled,
  icon,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange(next: boolean): void;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  return (
    <Row label={label} description={description} icon={icon}>
      {({ labelId, descId }) => (
        <ToggleSwitch
          checked={checked}
          disabled={disabled}
          onCheckedChange={onChange}
          aria-labelledby={labelId}
          aria-describedby={description ? descId : undefined}
        />
      )}
    </Row>
  );
}

/** A slider whose thumb carries the row's name. onCommit fires when the drag or key press ends. */
export function RangeControl({
  value,
  min,
  max,
  step = 1,
  labelledBy,
  onChange,
  onCommit,
  className,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  labelledBy: string;
  onChange(value: number): void;
  onCommit(value: number): void;
  className?: string;
}) {
  return (
    <SliderPrimitive.Root
      value={[value]}
      min={min}
      max={max}
      step={step}
      onValueChange={([v]) => onChange(v)}
      onValueCommit={([v]) => onCommit(v)}
      className={cn("relative flex h-5 w-44 touch-none items-center select-none", className)}
    >
      <SliderPrimitive.Track className="relative h-1 grow overflow-hidden rounded-full bg-muted-foreground/30">
        <SliderPrimitive.Range className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-labelledby={labelledBy}
        className="block size-4 rounded-full border-[3px] border-primary bg-card shadow-sm transition-transform outline-none hover:scale-110 focus-visible:ring-4 focus-visible:ring-ring/40"
      />
    </SliderPrimitive.Root>
  );
}

export type Choice<T extends string> = { value: T; label: string };

/** Two to four short options in one pill. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  labelledBy,
}: {
  value: T;
  options: Choice<T>[];
  onChange(next: T): void;
  labelledBy: string;
}) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next as T);
      }}
      aria-labelledby={labelledBy}
      className="gap-0.5 rounded-lg bg-muted p-0.5"
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          className="h-8 rounded-md px-4 text-[13px] font-medium text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-sm"
        >
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** A dropdown that opens under its trigger. */
export function ChoiceSelect<T extends string>({
  value,
  options,
  onChange,
  labelledBy,
  disabled,
  className,
}: {
  value: T;
  options: Choice<T>[];
  onChange(next: T): void;
  labelledBy: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select value={value} disabled={disabled} onValueChange={(next) => onChange(next as T)}>
      <SelectTrigger aria-labelledby={labelledBy} size="sm" className={cn("w-44 bg-card", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="end" sideOffset={4}>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
