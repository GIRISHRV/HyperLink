"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { useTranslations } from "next-intl";

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowShortcuts?: () => void;
}

interface CommandItem {
  id: string;
  label: string;
  description: string;
  keywords: string[];
  run: () => void;
}

export default function CommandPaletteModal({
  isOpen,
  onClose,
  onShowShortcuts,
}: CommandPaletteModalProps) {
  const t = useTranslations("common");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const commands = useMemo<CommandItem[]>(
    () => [
      {
        id: "send",
        label: "New Transfer",
        description: "Open Send page",
        keywords: ["send", "transfer", "upload", "file"],
        run: () => router.push("/send"),
      },
      {
        id: "receive",
        label: "Receive Files",
        description: "Open Receive page",
        keywords: ["receive", "download", "incoming"],
        run: () => router.push("/receive"),
      },
      {
        id: "dashboard",
        label: "Open Dashboard",
        description: "Go to dashboard overview",
        keywords: ["dashboard", "home", "overview"],
        run: () => router.push("/dashboard"),
      },
      {
        id: "history",
        label: "Open History",
        description: "Review recent transfers",
        keywords: ["history", "logs", "archive", "transfers"],
        run: () => router.push("/history"),
      },
      {
        id: "saved",
        label: "Open Saved Peers",
        description: "Manage trusted peers",
        keywords: ["saved", "peers", "contacts", "friends"],
        run: () => router.push("/saved"),
      },
      {
        id: "settings",
        label: "Open Settings",
        description: "Adjust profile and transfer preferences",
        keywords: ["settings", "profile", "preferences", "compatibility"],
        run: () => router.push("/settings"),
      },
      {
        id: "status",
        label: "Open Status",
        description: "Check system and network status",
        keywords: ["status", "health", "incident", "network"],
        run: () => router.push("/status"),
      },
      {
        id: "shortcuts",
        label: "Show Keyboard Shortcuts",
        description: "Open shortcut help",
        keywords: ["shortcut", "keyboard", "help", "keys"],
        run: () => onShowShortcuts?.(),
      },
    ],
    [onShowShortcuts, router]
  );

  const normalizedQuery = query.trim().toLowerCase();

  const filteredCommands = useMemo(() => {
    if (!normalizedQuery) {
      return commands;
    }

    return commands.filter((command) => {
      const haystack =
        `${command.label} ${command.description} ${command.keywords.join(" ")}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [commands, normalizedQuery]);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setActiveIndex(0);
      return;
    }

    setActiveIndex(0);
  }, [isOpen, normalizedQuery]);

  const executeCommand = (command: CommandItem) => {
    command.run();
    onClose();
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!filteredCommands.length) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((previous) => (previous + 1) % filteredCommands.length);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((previous) => (previous === 0 ? filteredCommands.length - 1 : previous - 1));
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const command = filteredCommands.at(activeIndex) || filteredCommands.at(0);
      if (command) {
        executeCommand(command);
      }
    }
  };

  if (!isOpen) {
    return null;
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      showCloseButton={false}
      ariaLabel="Command Palette"
      backdropAriaLabel="Close command palette dialog"
      containerClassName="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]"
      backdropClassName="absolute inset-0 bg-black/80 backdrop-blur-sm"
      contentClassName="relative z-10 w-full max-w-2xl border border-white/15 bg-surface shadow-2xl"
    >
      <div className="border-b border-white/10 p-4">
        <label className="relative block">
          <span
            className="absolute left-3 top-1/2 -translate-y-1/2 material-symbols-outlined text-sm text-gray-500"
            aria-hidden="true"
          >
            {"search"}
          </span>
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Type a command (send, receive, history, saved...)"
            aria-label="Search commands"
            autoFocus
            className="w-full h-11 pl-10 pr-3 bg-black/30 border border-white/15 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
          />
        </label>
      </div>

      <div className="max-h-[380px] overflow-y-auto p-2">
        {filteredCommands.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-sm text-gray-400">{t("noCommandsMatch")}</p>
          </div>
        ) : (
          filteredCommands.map((command, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={command.id}
                type="button"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => executeCommand(command)}
                className={`w-full text-left px-3 py-3 border transition-colors ${
                  isActive
                    ? "border-primary/40 bg-primary/10"
                    : "border-transparent hover:border-white/20 hover:bg-white/5"
                }`}
              >
                <p className="text-sm font-bold text-white">{command.label}</p>
                <p className="text-xs text-gray-400 mt-1">{command.description}</p>
              </button>
            );
          })
        )}
      </div>

      <div className="border-t border-white/10 px-4 py-3 flex flex-wrap items-center gap-2 text-[11px] text-gray-400 font-mono">
        <span className="inline-flex items-center gap-1 border border-white/15 px-2 py-1">
          {t("navigate")}
        </span>
        <span className="inline-flex items-center gap-1 border border-white/15 px-2 py-1">
          {t("enterRun")}
        </span>
        <span className="inline-flex items-center gap-1 border border-white/15 px-2 py-1">
          {t("escClose")}
        </span>
      </div>
    </Modal>
  );
}
