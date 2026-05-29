"use client";

import { useState, useEffect } from "react";
import { useKeyboardShortcuts } from "@/lib/hooks/use-keyboard-shortcuts";
import KeyboardShortcutsModal from "@/components/keyboard-shortcuts-modal";
import CommandPaletteModal from "@/components/command-palette-modal";

export function KeyboardShortcutsProvider() {
  const [showHelp, setShowHelp] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);

  useKeyboardShortcuts(
    () => setShowHelp(true),
    () => setShowCommandPalette(true)
  );

  // Listen for custom events from header/menu buttons
  useEffect(() => {
    const handleShowShortcuts = () => setShowHelp(true);
    const handleShowCommandPalette = () => setShowCommandPalette(true);

    window.addEventListener("show-keyboard-shortcuts", handleShowShortcuts);
    window.addEventListener("show-command-palette", handleShowCommandPalette);

    return () => {
      window.removeEventListener("show-keyboard-shortcuts", handleShowShortcuts);
      window.removeEventListener("show-command-palette", handleShowCommandPalette);
    };
  }, []);

  return (
    <>
      <KeyboardShortcutsModal isOpen={showHelp} onClose={() => setShowHelp(false)} />
      <CommandPaletteModal
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        onShowShortcuts={() => {
          setShowCommandPalette(false);
          setShowHelp(true);
        }}
      />
    </>
  );
}
