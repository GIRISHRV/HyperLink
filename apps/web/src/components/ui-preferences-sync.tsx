"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  applyUiPreferencesToDocument,
  readUiPreferences,
  type UiPreferences,
} from "@/lib/ui-preferences";

function isUiPreferencesEvent(event: Event): event is CustomEvent<UiPreferences> {
  return "detail" in event;
}

export default function UiPreferencesSync() {
  const pathname = usePathname();

  useEffect(() => {
    applyUiPreferencesToDocument(readUiPreferences());

    const handleStorage = () => {
      applyUiPreferencesToDocument(readUiPreferences());
    };

    const handlePreferencesChanged = (event: Event) => {
      if (isUiPreferencesEvent(event) && event.detail) {
        applyUiPreferencesToDocument(event.detail);
        return;
      }

      applyUiPreferencesToDocument(readUiPreferences());
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("hl-ui-preferences-changed", handlePreferencesChanged);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("hl-ui-preferences-changed", handlePreferencesChanged);
    };
  }, [pathname]);

  return null;
}
