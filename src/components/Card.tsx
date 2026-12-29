import type { HTMLAttributes } from "react";
import { cx } from "@/lib/cx";

export type CardProps = HTMLAttributes<HTMLDivElement>;

export function Card({ className, ...props }: CardProps) {
  return (
    <div
      className={cx(
        "rounded-card border border-border bg-surface p-4 shadow-card sm:p-6",
        className,
      )}
      {...props}
    />
  );
}
