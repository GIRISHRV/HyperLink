"use client";

import Link from "next/link";
import AppHeader from "@/components/app-header";
import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";

export default function AboutPage() {
  const t = useTranslations("about");

  return (
    <div className="bg-background-dark min-h-screen text-white" data-testid="about-page">
      <AppHeader variant="landing" />

      {/* Hero Section */}
      <div className="max-w-5xl mx-auto px-6 py-20" data-testid="about-hero">
        <div className="flex items-center gap-2 mb-6">
          <div className="h-1 w-12 bg-bauhaus-blue" />
          <span className="text-xs font-bold uppercase tracking-widest text-gray-500">
            {t("hero.eyebrow")}
          </span>
        </div>

        <h1
          className="text-6xl md:text-8xl font-black leading-[0.9] tracking-tighter uppercase mb-8"
          data-testid="about-heading"
        >
          {t.rich("hero.title", {
            highlight: (chunks) => <span className="text-primary">{chunks}</span>,
          })}
        </h1>

        <p className="text-xl text-gray-400 max-w-3xl leading-relaxed">
          {t.rich("hero.description", {
            bold: (chunks) => <span className="text-white font-bold">{chunks}</span>,
          })}
        </p>
      </div>

      {/* How It Works - Step by Step */}
      <div className="max-w-5xl mx-auto px-6 py-16 border-t border-subtle">
        <h2 className="text-4xl font-black uppercase tracking-tight mb-12">
          {t.rich("transfer.sectionTitle", {
            highlight: (chunks) => <span className="text-bauhaus-blue">{chunks}</span>,
          })}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Step 1 */}
          <div className="flex gap-6 group">
            <div className="flex-shrink-0 w-16 h-16 rounded-full bg-bauhaus-blue/20 border-2 border-bauhaus-blue flex items-center justify-center font-black text-2xl text-bauhaus-blue">
              01
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-bold uppercase">{t("transfer.step1.title")}</h3>
              <p className="text-gray-400 leading-relaxed">{t("transfer.step1.description")}</p>
            </div>
          </div>

          {/* Step 2 */}
          <div className="flex gap-6 group">
            <div className="flex-shrink-0 w-16 h-16 rounded-full bg-primary/20 border-2 border-primary flex items-center justify-center font-black text-2xl text-primary">
              02
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-bold uppercase">{t("transfer.step2.title")}</h3>
              <p className="text-gray-400 leading-relaxed">{t("transfer.step2.description")}</p>
            </div>
          </div>

          {/* Step 3 */}
          <div className="flex gap-6 group">
            <div className="flex-shrink-0 w-16 h-16 rounded-full bg-bauhaus-red/20 border-2 border-bauhaus-red flex items-center justify-center font-black text-2xl text-bauhaus-red">
              03
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-bold uppercase">{t("transfer.step3.title")}</h3>
              <p className="text-gray-400 leading-relaxed">{t("transfer.step3.description")}</p>
            </div>
          </div>

          {/* Step 4 */}
          <div className="flex gap-6 group">
            <div className="flex-shrink-0 w-16 h-16 rounded-full bg-green-500/20 border-2 border-green-500 flex items-center justify-center font-black text-2xl text-green-500">
              04
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-bold uppercase">{t("transfer.step4.title")}</h3>
              <p className="text-gray-400 leading-relaxed">{t("transfer.step4.description")}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Technology Stack */}
      <div className="max-w-5xl mx-auto px-6 py-16 border-t border-subtle">
        <h2 className="text-4xl font-black uppercase tracking-tight mb-12">
          {t.rich("techStack.sectionTitle", {
            highlight: (chunks) => <span className="text-bauhaus-blue">{chunks}</span>,
          })}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="bg-surface border border-subtle p-6">
            <div className="w-12 h-12 rounded bg-bauhaus-blue flex items-center justify-center mb-4">
              <span className="material-symbols-outlined text-2xl text-white">{"hub"}</span>
            </div>
            <h3 className="text-xl font-bold uppercase mb-3">{t("techStack.webrtc.title")}</h3>
            <p className="text-gray-400 text-sm leading-relaxed">
              {t("techStack.webrtc.description")}
            </p>
          </div>

          <div className="bg-surface border border-subtle p-6">
            <div className="w-12 h-12 rounded bg-primary flex items-center justify-center mb-4">
              <span className="material-symbols-outlined text-2xl text-black">{"encrypted"}</span>
            </div>
            <h3 className="text-xl font-bold uppercase mb-3">{t("techStack.dtls.title")}</h3>
            <p className="text-gray-400 text-sm leading-relaxed">
              {t("techStack.dtls.description")}
            </p>
          </div>

          <div className="bg-surface border border-subtle p-6">
            <div className="w-12 h-12 rounded bg-bauhaus-red flex items-center justify-center mb-4">
              <span className="material-symbols-outlined text-2xl text-white">{"memory"}</span>
            </div>
            <h3 className="text-xl font-bold uppercase mb-3">{t("techStack.stack.title")}</h3>
            <p className="text-gray-400 text-sm leading-relaxed">
              {t("techStack.stack.description")}
            </p>
          </div>
        </div>
      </div>

      {/* Security & Privacy */}
      <div className="max-w-5xl mx-auto px-6 py-16 border-t border-subtle">
        <h2 className="text-4xl font-black uppercase tracking-tight mb-12">
          {t.rich("security.sectionTitle", {
            highlight: (chunks) => <span className="text-bauhaus-red">{chunks}</span>,
          })}
        </h2>

        <div className="space-y-6">
          <div className="flex gap-4 items-start">
            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center">
              <span className="material-symbols-outlined text-lg text-green-500">{"check"}</span>
            </div>
            <div>
              <h3 className="text-lg font-bold mb-1">{t("security.e2e.title")}</h3>
              <p className="text-gray-400">{t("security.e2e.description")}</p>
            </div>
          </div>

          <div className="flex gap-4 items-start">
            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center">
              <span className="material-symbols-outlined text-lg text-green-500">{"check"}</span>
            </div>
            <div>
              <h3 className="text-lg font-bold mb-1">{t("security.zeroStorage.title")}</h3>
              <p className="text-gray-400">{t("security.zeroStorage.description")}</p>
            </div>
          </div>

          <div className="flex gap-4 items-start">
            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center">
              <span className="material-symbols-outlined text-lg text-green-500">{"check"}</span>
            </div>
            <div>
              <h3 className="text-lg font-bold mb-1">{t("security.openSource.title")}</h3>
              <p className="text-gray-400">{t("security.openSource.description")}</p>
            </div>
          </div>
        </div>
      </div>

      {/* FAQ */}
      <div className="max-w-5xl mx-auto px-6 py-16 border-t border-subtle">
        <h2 className="text-4xl font-black uppercase tracking-tight mb-12">
          {t.rich("faq.sectionTitle", {
            highlight: (chunks) => <span className="text-primary">{chunks}</span>,
          })}
        </h2>

        <div className="space-y-8">
          <div>
            <h3 className="text-xl font-bold mb-2">{t("faq.fileSize.question")}</h3>
            <p className="text-gray-400">{t("faq.fileSize.answer")}</p>
          </div>

          <div>
            <h3 className="text-xl font-bold mb-2">{t("faq.connectionDrop.question")}</h3>
            <p className="text-gray-400">{t("faq.connectionDrop.answer")}</p>
          </div>

          <div>
            <h3 className="text-xl font-bold mb-2">{t("faq.browsers.question")}</h3>
            <p className="text-gray-400">{t("faq.browsers.answer")}</p>
          </div>

          <div>
            <h3 className="text-xl font-bold mb-2">{t("faq.cantConnect.question")}</h3>
            <p className="text-gray-400">{t("faq.cantConnect.answer")}</p>
          </div>
        </div>
      </div>

      {/* CTA */}
      <div className="max-w-5xl mx-auto px-6 py-16 border-t border-subtle">
        <div className="bg-gradient-to-br from-bauhaus-blue/20 to-bauhaus-red/20 border-2 border-primary/30 p-12 text-center">
          <h2 className="text-4xl font-black uppercase tracking-tight mb-4">{t("cta.title")}</h2>
          <p className="text-gray-400 mb-8 max-w-2xl mx-auto">{t("cta.description")}</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button
              asChild
              size="lg"
              className="bg-bauhaus-blue hover:bg-blue-600 text-white w-full sm:w-auto"
            >
              <Link href="/send">{t("cta.sendFile")}</Link>
            </Button>
            <Button asChild size="lg" variant="destructive" className="w-full sm:w-auto">
              <Link href="/receive">{t("cta.receiveFile")}</Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="mt-auto border-t border-subtle">
        <div className="flex h-2 w-full">
          <div className="flex-1 bg-bauhaus-blue" />
          <div className="flex-1 bg-bauhaus-red" />
          <div className="flex-1 bg-primary" />
        </div>
        <div className="bg-surface-preview py-8 px-8">
          <div className="max-w-5xl mx-auto flex justify-between items-center">
            <div className="flex items-center gap-1">
              <span className="font-black text-xl tracking-tighter uppercase text-white">
                {t("footer.brand1")}
              </span>
              <span className="font-black text-xl tracking-tighter uppercase text-gray-500">
                {t("footer.brand2")}
              </span>
            </div>
            <Link
              href="/"
              className="text-gray-500 hover:text-white text-sm uppercase tracking-wider transition-colors"
            >
              {t("footer.backHome")}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
