"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

export default function PrivacyPage() {
  const t = useTranslations("privacy");

  return (
    <div
      className="min-h-screen flex flex-col font-display bg-transparent relative overflow-x-hidden selection:bg-primary selection:text-black"
      data-testid="privacy-page"
    >
      <main
        className="relative z-10 flex-1 w-full max-w-4xl mx-auto p-6 md:p-8 lg:p-12"
        data-testid="privacy-main"
      >
        {/* Page Header */}
        <div className="mb-12">
          <div className="flex items-center gap-2 mb-4">
            <div className="h-1 w-12 bg-primary"></div>
            <span className="text-xs font-bold uppercase tracking-widest text-gray-500">
              {t("eyebrow")}
            </span>
          </div>
          <h1 className="text-6xl md:text-8xl font-black leading-[0.9] tracking-tighter uppercase mb-4 text-white">
            {t("title")}
            <span className="text-primary">.</span>
          </h1>
          <p className="text-lg font-medium text-gray-400 max-w-2xl">{t("lastUpdated")}</p>
        </div>

        <div className="space-y-8 text-gray-300">
          <section className="bg-white/5 backdrop-blur-xl border-l-4 border-primary border-y border-r border-white/5 p-6">
            <h2 className="text-xl font-black uppercase tracking-tight text-white mb-3">
              {t("overview.title")}
            </h2>
            <p className="leading-relaxed">
              {t.rich("overview.p1", {
                bold: (chunks) => <strong className="text-white">{chunks}</strong>,
              })}
            </p>
          </section>

          <section className="bg-white/5 backdrop-blur-xl border-l-4 border-bauhaus-blue border-y border-r border-white/5 p-6">
            <h2 className="text-xl font-black uppercase tracking-tight text-white mb-3">
              {t("collect.title")}
            </h2>
            <ul className="space-y-2 leading-relaxed">
              <li>
                {t.rich("collect.account", {
                  bold: (chunks) => <span className="text-primary font-bold">{chunks}</span>,
                })}
              </li>
              <li>
                {t.rich("collect.metadata", {
                  bold: (chunks) => <span className="text-primary font-bold">{chunks}</span>,
                })}
              </li>
              <li>
                {t.rich("collect.profile", {
                  bold: (chunks) => <span className="text-primary font-bold">{chunks}</span>,
                })}
              </li>
              <li>
                {t.rich("collect.content", {
                  bold: (chunks) => <span className="text-bauhaus-red font-bold">{chunks}</span>,
                })}
              </li>
            </ul>
          </section>

          <section className="bg-white/5 backdrop-blur-xl border-l-4 border-primary border-y border-r border-white/5 p-6">
            <h2 className="text-xl font-black uppercase tracking-tight text-white mb-3">
              {t("use.title")}
            </h2>
            <ul className="space-y-2 leading-relaxed">
              <li>{t("use.item1")}</li>
              <li>{t("use.item2")}</li>
              <li>{t("use.item3")}</li>
              <li>{t("use.item4")}</li>
            </ul>
          </section>

          <section className="bg-white/5 backdrop-blur-xl border-l-4 border-bauhaus-blue border-y border-r border-white/5 p-6">
            <h2 className="text-xl font-black uppercase tracking-tight text-white mb-3">
              {t("thirdParty.title")}
            </h2>
            <ul className="space-y-2 leading-relaxed">
              <li>
                {t.rich("thirdParty.supabase", {
                  bold: (chunks) => <span className="text-white font-bold">{chunks}</span>,
                })}
              </li>
              <li>
                {t.rich("thirdParty.vercel", {
                  bold: (chunks) => <span className="text-white font-bold">{chunks}</span>,
                })}
              </li>
              <li>
                {t.rich("thirdParty.render", {
                  bold: (chunks) => <span className="text-white font-bold">{chunks}</span>,
                })}
              </li>
              <li>
                {t.rich("thirdParty.sentry", {
                  bold: (chunks) => <span className="text-white font-bold">{chunks}</span>,
                })}
              </li>
              <li>
                {t.rich("thirdParty.relay", {
                  bold: (chunks) => <span className="text-white font-bold">{chunks}</span>,
                })}
              </li>
            </ul>
          </section>

          <section className="bg-white/5 backdrop-blur-xl border-l-4 border-bauhaus-red border-y border-r border-white/5 p-6">
            <h2 className="text-xl font-black uppercase tracking-tight text-white mb-3">
              {t("rights.title")}
            </h2>
            <p className="mb-3">{t("rights.intro")}</p>
            <ul className="space-y-2 leading-relaxed">
              <li>
                {t.rich("rights.access", {
                  bold: (chunks) => <span className="text-white font-bold">{chunks}</span>,
                })}
              </li>
              <li>
                {t.rich("rights.delete", {
                  bold: (chunks) => <span className="text-white font-bold">{chunks}</span>,
                })}
              </li>
              <li>
                {t.rich("rights.portability", {
                  bold: (chunks) => <span className="text-white font-bold">{chunks}</span>,
                })}
              </li>
              <li>
                {t.rich("rights.object", {
                  bold: (chunks) => <span className="text-white font-bold">{chunks}</span>,
                })}
              </li>
            </ul>
          </section>

          <section className="bg-white/5 backdrop-blur-xl border-l-4 border-primary border-y border-r border-white/5 p-6">
            <h2 className="text-xl font-black uppercase tracking-tight text-white mb-3">
              {t("retention.title")}
            </h2>
            <p className="leading-relaxed">{t("retention.text")}</p>
          </section>

          <section className="bg-white/5 backdrop-blur-xl border-l-4 border-bauhaus-blue border-y border-r border-white/5 p-6">
            <h2 className="text-xl font-black uppercase tracking-tight text-white mb-3">
              {t("contact.title")}
            </h2>
            <p className="leading-relaxed">
              {t.rich("contact.text", {
                link: () => (
                  <a
                    href="https://github.com/GIRISHRV/HyperLink"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline hover:text-yellow-300 transition-colors"
                  >
                    {"github.com/GIRISHRV/HyperLink"}
                  </a>
                ),
              })}
            </p>
          </section>

          <div className="pt-4">
            <Link
              href="/"
              data-testid="privacy-back-home"
              className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-gray-400 hover:text-white transition-colors"
            >
              <span className="material-symbols-outlined text-lg">{"arrow_back"}</span>
              {t("backHome")}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
