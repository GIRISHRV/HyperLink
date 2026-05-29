import React from "react";

export function PageHeaderSkeleton() {
  return (
    <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 animate-pulse">
      <div className="flex items-center gap-3">
        <div className="size-8 bg-white/10 rounded-md" />
        <div className="h-6 bg-white/10 rounded-full w-32" />
      </div>
      <div className="flex items-center gap-3">
        <div className="size-10 bg-white/10 rounded-md" />
        <div className="size-10 bg-white/10 rounded-md" />
        <div className="size-10 bg-white/10 rounded-full" />
      </div>
    </div>
  );
}

export function HeroSkeleton({
  titleWidth = "w-64",
  subtitleWidth = "w-96",
  className = "",
}: {
  titleWidth?: string;
  subtitleWidth?: string;
  className?: string;
}) {
  return (
    <div
      className={`animate-pulse rounded-xl border border-white/10 bg-gradient-to-r from-white/[0.05] to-white/[0.02] p-6 ${className}`.trim()}
    >
      <div className="h-10 bg-white/10 rounded-lg w-64 mb-4" />
      <div className={`h-4 bg-white/10 rounded-full ${subtitleWidth} max-w-full`} />
      <div className={`h-4 bg-white/10 rounded-full ${titleWidth} max-w-full mt-3`} />
    </div>
  );
}

export function MetricCardSkeleton() {
  return (
    <div className="rounded-xl bg-surface-elevated border border-white/10 p-5 relative overflow-hidden animate-pulse">
      <div className="h-3 w-24 rounded-full bg-white/10 mb-4" />
      <div className="h-10 w-20 rounded-lg bg-white/10 mb-3" />
      <div className="h-3 w-36 rounded-full bg-white/5" />
    </div>
  );
}

export function PanelSkeleton({ className = "h-48" }: { className?: string }) {
  return (
    <div className={`rounded-xl border border-white/10 bg-white/5 animate-pulse ${className}`} />
  );
}

export function SplitPaneSkeleton() {
  return (
    <div className="w-full max-w-[1200px] grid grid-cols-1 lg:grid-cols-2 gap-0 border border-subtle overflow-hidden rounded-xl">
      <div className="bg-surface p-12 lg:p-16 min-h-[400px] lg:min-h-[600px] flex items-center justify-center">
        <div className="w-full h-full border border-white/10 bg-gradient-to-br from-white/[0.08] to-white/[0.03] animate-pulse rounded-xl" />
      </div>
      <div className="bg-white dark:bg-background-dark p-8 lg:p-12 border-l border-subtle flex items-center justify-center">
        <div className="w-full max-w-md h-96 border border-white/10 bg-gradient-to-b from-white/[0.08] to-white/[0.03] animate-pulse rounded-xl" />
      </div>
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div className="rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.08] to-white/[0.03] p-6 animate-pulse">
      <div className="flex items-center gap-4 mb-4">
        <div className="w-12 h-12 bg-white/10 rounded-lg" />
        <div className="flex-1">
          <div className="h-4 bg-white/10 rounded-full w-3/4 mb-2" />
          <div className="h-3 bg-white/5 rounded-full w-1/2" />
        </div>
      </div>
      <div className="space-y-2">
        <div className="h-3 bg-white/5 rounded-full w-full" />
        <div className="h-3 bg-white/5 rounded-full w-5/6" />
      </div>
    </div>
  );
}

export function TableRowSkeleton() {
  return (
    <tr className="border-b border-white/5 animate-pulse">
      <td className="py-5 px-6">
        <div className="flex items-center gap-3">
          <div className="size-10 bg-white/10 rounded-lg" />
          <div className="h-4 bg-white/10 rounded-full w-48" />
        </div>
      </td>
      <td className="py-5 px-6">
        <div className="h-3 bg-white/5 rounded-full w-16" />
      </td>
      <td className="py-5 px-6">
        <div className="h-4 bg-white/10 rounded-full w-16" />
      </td>
      <td className="py-5 px-6">
        <div className="flex items-center gap-2">
          <div className="size-6 bg-white/10 rounded-full" />
          <div className="h-3 bg-white/10 rounded-full w-20" />
        </div>
      </td>
      <td className="py-5 px-6">
        <div className="h-6 bg-white/10 rounded-full w-24" />
      </td>
      <td className="py-5 px-6 text-right">
        <div className="h-3 bg-white/5 rounded-full w-32 ml-auto" />
      </td>
    </tr>
  );
}

export function ListSkeleton() {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="flex items-center gap-4 p-4 rounded-xl border border-white/10 bg-gradient-to-r from-white/[0.07] to-white/[0.03] animate-pulse"
        >
          <div className="size-12 bg-white/10 rounded-lg" />
          <div className="flex-1 space-y-2">
            <div className="h-4 bg-white/10 rounded-full w-3/4" />
            <div className="h-3 bg-white/5 rounded-full w-1/2" />
          </div>
          <div className="h-8 bg-white/10 rounded-full w-20" />
        </div>
      ))}
    </div>
  );
}
