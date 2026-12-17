import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

// Nyx edit: the theme comes from <html data-theme> (set by the surface host),
// not next-themes, so the shared dependency set stays without next-themes.
function documentTheme(): ToasterProps["theme"] {
  const value = typeof document === "undefined" ? undefined : document.documentElement.dataset.theme
  return value === "light" || value === "dark" ? value : "system"
}

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme={documentTheme()}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
