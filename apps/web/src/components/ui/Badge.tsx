import type { ReactNode } from "react";

type BadgeVariant = "default" | "primary" | "success" | "warning" | "danger" | "info";

const variantClasses: Record<BadgeVariant, string> = {
  default: "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-default)]",
  primary: "bg-[var(--brand-primary)] text-[var(--brand-primary-foreground)] border-transparent",
  success: "bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-transparent",
  warning: "bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-transparent",
  danger: "bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] border-transparent",
  info: "bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-transparent",
};

export function Badge({
  children,
  variant = "default",
  className = "",
}: {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${variantClasses[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
