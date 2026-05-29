"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect, useState } from "react";

const TRANSLATIONS: Record<string, { title: string; desc: string; reset: string }> = {
  en: {
    title: "Critical System Failure",
    desc: "An unexpected error occurred. The incident has been automatically logged for engineering audit.",
    reset: "Reset Connection",
  },
  es: {
    title: "Fallo Crítico del Sistema",
    desc: "Ocurrió un error inesperado. El incidente ha sido registrado automáticamente para una auditoría de ingeniería.",
    reset: "Restablecer Conexión",
  },
  ta: {
    title: "நிரல் முறிவு (அபாயம்)",
    desc: "எதிர்பாராத பிழை ஏற்பட்டது. பொறியியல் தணிக்கைக்காக இந்தச் சம்பவம் தானாகவே பதிவு செய்யப்பட்டுள்ளது.",
    reset: "இணைப்பை மீட்டமை",
  },
};

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset?: () => void;
}) {
  const [locale, setLocale] = useState("en");

  useEffect(() => {
    Sentry.captureException(error);

    // Resolve locale on the client side safely
    if (typeof window !== "undefined" && window.document) {
      const match = document.cookie.match(/(?:^|; )NEXT_LOCALE=([^;]*)/);
      if (match) {
        const val = decodeURIComponent(match[1]);
        if (val === "en" || val === "es" || val === "ta") {
          setLocale(val);
          return;
        }
      }
      // Fallback to browser language
      const lang = (navigator.language || "").split("-")[0];
      if (lang === "en" || lang === "es" || lang === "ta") {
        setLocale(lang);
      }
    }
  }, [error]);

  let t = TRANSLATIONS.en;
  switch (locale) {
    case "es":
      t = TRANSLATIONS.es;
      break;
    case "ta":
      t = TRANSLATIONS.ta;
      break;
    case "en":
    default:
      t = TRANSLATIONS.en;
      break;
  }

  return (
    <html lang={locale}>
      <body
        style={{
          backgroundColor: "#000",
          color: "#fff",
          fontFamily: "monospace",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          margin: 0,
          textAlign: "center",
          padding: "20px",
        }}
      >
        <div
          style={{
            border: "1px solid #ff3333",
            padding: "40px",
            maxWidth: "500px",
            backgroundColor: "#111",
          }}
        >
          <h2
            style={{
              color: "#ff3333",
              fontSize: "24px",
              letterSpacing: "2px",
              textTransform: "uppercase",
              marginBottom: "20px",
            }}
          >
            {t.title}
          </h2>
          <p
            style={{
              color: "#888",
              fontSize: "14px",
              lineHeight: "1.6",
              marginBottom: "30px",
            }}
          >
            {t.desc}
          </p>
          {reset && (
            <button
              onClick={() => reset()}
              style={{
                background: "#ff3333",
                color: "#000",
                border: "none",
                padding: "12px 24px",
                fontWeight: "bold",
                fontSize: "12px",
                letterSpacing: "1px",
                textTransform: "uppercase",
                cursor: "pointer",
                transition: "opacity 0.2s",
              }}
              onMouseOver={(e) => (e.currentTarget.style.opacity = "0.8")}
              onMouseOut={(e) => (e.currentTarget.style.opacity = "1")}
            >
              {t.reset}
            </button>
          )}
        </div>
      </body>
    </html>
  );
}
