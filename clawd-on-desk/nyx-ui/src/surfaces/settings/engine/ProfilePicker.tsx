import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { StringKey, T } from "@/i18n";
import type { ProfileId } from "@/lib/bridge/engine";

const PROFILES: { id: ProfileId; name: StringKey; desc: StringKey }[] = [
  { id: "lightweight", name: "settings.engine.lightweight", desc: "settings.engine.lightweightDesc" },
  { id: "balanced", name: "settings.engine.balanced", desc: "settings.engine.balancedDesc" },
  { id: "performance", name: "settings.engine.performance", desc: "settings.engine.performanceDesc" },
];

/** The three runtime profiles as radio rows. Settings and onboarding share it. */
export function ProfilePicker({
  value,
  onChange,
  recommended,
  current,
  disabled,
  t,
}: {
  value: ProfileId;
  onChange(next: ProfileId): void;
  recommended: ProfileId;
  /** The profile the engine runs now; marked "In use". */
  current?: ProfileId;
  disabled?: boolean;
  t: T;
}) {
  return (
    <RadioGroup
      value={value}
      onValueChange={(next) => !disabled && onChange(next as ProfileId)}
      aria-label={t("settings.engine.profileLabel")}
      className="gap-0 [&>label+label]:border-t [&>label+label]:border-border/60"
    >
      {PROFILES.map((profile) => (
        <label
          key={profile.id}
          htmlFor={"profile-" + profile.id}
          className={cn(
            "flex cursor-pointer items-start gap-4 px-4 py-3.5 transition-colors hover:bg-foreground/[0.03]",
            value === profile.id && "bg-primary/[0.08]",
          )}
        >
          <RadioGroupItem
            id={"profile-" + profile.id}
            value={profile.id}
            disabled={disabled}
            aria-labelledby={"profile-" + profile.id + "-name"}
            aria-describedby={"profile-" + profile.id + "-desc"}
            className="mt-0.5 border-muted-foreground/60"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span id={"profile-" + profile.id + "-name"} className="text-sm font-medium">
                {t(profile.name)}
              </span>
              {recommended === profile.id ? (
                <Badge variant="secondary" className="bg-[color:var(--nyx-ok)]/15 text-[color:var(--nyx-ok)]">
                  {t("settings.engine.recommended")}
                </Badge>
              ) : null}
              {current === profile.id ? <Badge variant="outline">{t("settings.engine.current")}</Badge> : null}
            </div>
            <p id={"profile-" + profile.id + "-desc"} className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">
              {t(profile.desc)}
            </p>
          </div>
        </label>
      ))}
    </RadioGroup>
  );
}
