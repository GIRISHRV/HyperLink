"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Virtuoso } from "react-virtuoso";

interface TerminalLogProps {
  logs: string[];
  className?: string;
  defaultCollapsed?: boolean;
}

type LogFilter = "all" | "system" | "network" | "security" | "error";

const FILTER_OPTIONS: Array<{ key: LogFilter; label: string }> = [
  { key: "all", label: "All" },
  { key: "system", label: "System" },
  { key: "network", label: "Network" },
  { key: "security", label: "Security" },
  { key: "error", label: "Error" },
];

function getLogCategory(log: string): Exclude<LogFilter, "all"> {
  if (/\[err\]|error|failed|cancelled|timeout|disconnected/i.test(log)) {
    return "error";
  }

  if (/\[sec\]|security|encrypt|decrypt|password|aes|key/i.test(log)) {
    return "security";
  }

  if (/\[net\]|\[sdp\]|peer|connection|webrtc|ice|ack|chunk|route/i.test(log)) {
    return "network";
  }

  return "system";
}

export default function TerminalLog({
  logs,
  className = "",
  defaultCollapsed = false,
}: TerminalLogProps) {
  const t = useTranslations("common");
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [activeFilter, setActiveFilter] = useState<LogFilter>("all");

  const hasErrorLog = logs.some((log) => /\[err\]|error|failed|cancelled/i.test(log));
  const filteredLogs = useMemo(() => {
    if (activeFilter === "all") {
      return logs;
    }
    return logs.filter((log) => getLogCategory(log) === activeFilter);
  }, [activeFilter, logs]);

  useEffect(() => {
    if (hasErrorLog) {
      setCollapsed(false);
      setActiveFilter("error");
    }
  }, [hasErrorLog, setCollapsed]);

  const handleCopyLogs = async () => {
    const payload = (filteredLogs.length > 0 ? filteredLogs : ["No logs for selected filter"]).join(
      "\n"
    );

    try {
      await navigator.clipboard.writeText(payload);
      toast.success("Log copied to clipboard.");
    } catch {
      toast.error("Failed to copy log.");
    }
  };

  const handleExportLogs = () => {
    const payload = (filteredLogs.length > 0 ? filteredLogs : ["No logs for selected filter"]).join(
      "\n"
    );
    const blob = new Blob([payload], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `transfer-log-${Date.now()}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className={`w-full border border-white/5 bg-surface-deep/50 rounded-sm overflow-hidden flex flex-col ${className}`}
    >
      <div className="bg-white/5 px-4 py-2 border-b border-white/5 flex items-center gap-2 flex-shrink-0">
        <span className="w-2 h-2 rounded-full bg-red-500/50"></span>
        <span className="w-2 h-2 rounded-full bg-yellow-500/50"></span>
        <span className="w-2 h-2 rounded-full bg-green-500/50"></span>
        <span className="ml-2 text-[10px] font-mono text-white/30 uppercase tracking-widest">
          {"transfer_log"}
        </span>
        <span className="text-[10px] font-mono text-white/30 uppercase tracking-widest">
          {filteredLogs.length} entries
        </span>
        {!collapsed && (
          <>
            <button
              type="button"
              onClick={() => {
                void handleCopyLogs();
              }}
              className="text-[10px] font-mono text-white/40 hover:text-white/70 uppercase tracking-widest transition-colors"
              aria-label="Copy technical log"
            >
              {t("copyWord")}
            </button>
            <button
              type="button"
              onClick={handleExportLogs}
              className="text-[10px] font-mono text-white/40 hover:text-white/70 uppercase tracking-widest transition-colors"
              aria-label="Export technical log"
            >
              {t("exportWord")}
            </button>
          </>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="ml-auto text-[10px] font-mono text-white/40 hover:text-white/70 uppercase tracking-widest transition-colors"
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Show technical log" : "Hide technical log"}
        >
          {collapsed ? "Show technical log" : "Hide technical log"}
        </button>
      </div>
      {collapsed ? (
        <div className="px-4 py-3 text-xs font-mono text-white/40 border-t border-white/5">
          {logs.length > 0 ? logs.at(-1) : "No transfer events yet."}
        </div>
      ) : (
        <>
          <div className="px-3 py-2 border-b border-white/5 flex flex-wrap gap-2 bg-black/20">
            {FILTER_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setActiveFilter(option.key)}
                className={`px-2 py-1 text-[10px] font-mono uppercase tracking-widest border transition-colors ${
                  activeFilter === option.key
                    ? "border-primary text-primary bg-primary/10"
                    : "border-white/10 text-white/40 hover:text-white/70 hover:border-white/20"
                }`}
                aria-pressed={activeFilter === option.key}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div
            className="font-mono text-xs leading-5 text-white/50 flex-1 overflow-hidden"
            style={{ height: "384px", minHeight: "384px" }}
          >
            <Virtuoso
              data={filteredLogs}
              followOutput="auto"
              className="terminal-scrollbar"
              style={{ height: "384px", minHeight: "384px" }}
              itemContent={(index, log) => (
                <div key={index} className="flex gap-2 py-1 px-4 animate-reveal-simple">
                  <span className="text-primary font-bold opacity-80">&gt;</span>
                  <span className="break-words">{log}</span>
                </div>
              )}
              components={{
                Header: () =>
                  filteredLogs.length === 0 ? (
                    <p className="text-white/30 p-4">{t("noLogEntries")}</p>
                  ) : null,
                Footer: () =>
                  filteredLogs.length > 0 ? (
                    <div className="flex gap-2 mt-1 py-1 px-4">
                      <span className="text-primary font-bold opacity-50">&gt;</span>
                      <span className="inline-block w-2.5 h-3.5 bg-primary/70 animate-pulse"></span>
                    </div>
                  ) : null,
              }}
            />
          </div>
        </>
      )}
      <style>{`
        .terminal-scrollbar::-webkit-scrollbar {
          width: 8px;
        }
        .terminal-scrollbar::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.02);
        }
        .terminal-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.1);
          border-radius: 4px;
        }
        .terminal-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.2);
        }
      `}</style>
    </div>
  );
}
