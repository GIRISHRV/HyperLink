import Link from "next/link";
import AppHeader from "@/components/app-header";
import { createClient } from "@/lib/supabase/server";
import { getTranslations } from "next-intl/server";

export default async function LandingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const t = await getTranslations("landing");

  return (
    <div
      className="bg-background-light dark:bg-background-dark text-background-dark dark:text-white overflow-x-hidden font-display flex flex-col flex-1"
      data-testid="landing-page"
    >
      {/* Navbar: Unified AppHeader */}
      <AppHeader variant="landing" />

      {/* Main Content Area */}
      <main className="flex flex-col flex-1" data-testid="landing-main">
        {/* Hero Section: Asymmetric Grid */}
        <div
          className="w-full max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 min-h-[600px] border-b border-subtle"
          data-testid="landing-hero"
        >
          {/* Text & Hero Content (Left/Top) */}
          <div className="lg:col-span-7 p-8 md:p-16 flex flex-col justify-center relative overflow-hidden">
            <div className="relative z-10 flex flex-col gap-6">
              <div className="flex items-center gap-2 mb-4">
                <div className="h-1 w-12 bg-bauhaus-red"></div>
                <span className="text-xs font-bold uppercase tracking-widest text-gray-500">
                  {t("hero.eyebrow")}
                </span>
              </div>

              <h1 className="text-6xl md:text-8xl font-black leading-[0.9] tracking-tighter uppercase">
                {t("hero.line1")}
                <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-bauhaus-blue to-blue-400">
                  {t("hero.line2")}
                </span>
                <br />
                {t("hero.line3")}
              </h1>

              <p className="text-lg md:text-xl font-medium text-gray-600 dark:text-gray-400 max-w-lg mt-4 leading-relaxed">
                {t("hero.description")}
              </p>

              <p className="text-sm font-mono text-gray-500 dark:text-gray-500 max-w-lg">
                {t("hero.signInHint")}
              </p>

              {/* WebRTC Status Indicator (Visual) */}
              <div className="flex items-center gap-3 mt-8">
                <div className="flex h-3 w-3 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
                </div>
                <span className="text-sm font-mono text-gray-400">{t("hero.statusLabel")}</span>
              </div>
            </div>
          </div>

          {/* Geometric Composition & CTAs (Right/Bottom) */}
          <div className="lg:col-span-5 border-l border-subtle flex flex-col">
            {/* Abstract Art Piece */}
            <div className="flex-1 relative bg-surface min-h-[300px] overflow-hidden flex items-center justify-center p-8 group">
              {/* This section represents the 'connection' visually */}
              <div className="relative w-64 h-64">
                {/* Blue Circle */}
                <div className="absolute top-0 left-0 w-40 h-40 rounded-full bg-bauhaus-blue mix-blend-screen opacity-90 transition-transform duration-700 group-hover:translate-x-4"></div>
                {/* Red Triangle */}
                <div className="absolute bottom-0 right-0 w-40 h-40 bg-bauhaus-red shape-triangle mix-blend-screen opacity-90 transition-transform duration-700 group-hover:-translate-x-4"></div>
                {/* Yellow Rectangle */}
                <div className="absolute top-[40%] left-[30%] w-24 h-24 bg-primary mix-blend-multiply opacity-90 rotate-12 transition-transform duration-500 group-hover:rotate-45"></div>
              </div>
            </div>

            {/* Action Blocks */}
            <div className="grid grid-cols-2 h-[200px] md:h-[240px]">
              {/* Send Block */}
              <Link
                href={user ? "/send" : "/auth"}
                data-testid="landing-send-link"
                className="bg-bauhaus-blue hover:bg-blue-600 text-white flex flex-col items-center justify-center gap-4 group transition-all duration-300 relative overflow-hidden"
              >
                <div className="absolute inset-0 bg-black opacity-0 group-hover:opacity-10 transition-opacity"></div>
                <span className="material-symbols-outlined text-4xl md:text-5xl group-hover:-translate-y-2 transition-transform">
                  {"arrow_upward"}
                </span>
                <div className="flex flex-col items-center text-center">
                  <span className="font-bold text-xl tracking-wider uppercase">
                    {t("send.label")}
                  </span>
                  <span className="text-xs text-white/70 uppercase tracking-wider">
                    {t("send.hint")}
                  </span>
                </div>
              </Link>

              {/* Receive Block */}
              <Link
                href={user ? "/receive" : "/auth"}
                data-testid="landing-receive-link"
                className="bg-bauhaus-red hover:bg-red-600 text-white flex flex-col items-center justify-center gap-4 group transition-all duration-300 relative overflow-hidden"
              >
                <div className="absolute inset-0 bg-black opacity-0 group-hover:opacity-10 transition-opacity"></div>
                <span className="material-symbols-outlined text-4xl md:text-5xl group-hover:translate-y-2 transition-transform">
                  {"arrow_downward"}
                </span>
                <div className="flex flex-col items-center text-center">
                  <span className="font-bold text-xl tracking-wider uppercase">
                    {t("receive.label")}
                  </span>
                  <span className="text-xs text-white/70 uppercase tracking-wider">
                    {t("receive.hint")}
                  </span>
                </div>
              </Link>
            </div>
          </div>
        </div>

        {/* Feature Grid: Asymmetric Columns */}
        <div
          className="w-full max-w-[1440px] mx-auto px-6 py-16 flex-1 flex flex-col justify-center bg-background-light dark:bg-background-dark"
          data-testid="landing-features"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-12">
            {/* Feature 1 */}
            <div className="flex flex-col gap-6 group">
              <div className="w-16 h-16 rounded-full bg-bauhaus-blue flex items-center justify-center text-white mb-2 shadow-[4px_4px_0px_0px_rgba(255,255,255,0.2)] group-hover:translate-x-1 group-hover:translate-y-1 group-hover:shadow-none transition-all">
                <span className="material-symbols-outlined text-3xl">{"encrypted"}</span>
              </div>
              <h3 className="text-2xl font-black uppercase tracking-tight">
                {t("features.e2e.title")}
              </h3>
              <p className="text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                {t("features.e2e.description")}
              </p>
              <div className="h-1 w-0 group-hover:w-full bg-bauhaus-blue transition-all duration-500 ease-out"></div>
            </div>

            {/* Feature 2 */}
            <div className="flex flex-col gap-6 group">
              <div className="w-16 h-16 rounded-full bg-primary flex items-center justify-center text-background-dark mb-2 shadow-[4px_4px_0px_0px_rgba(255,255,255,0.2)] group-hover:translate-x-1 group-hover:translate-y-1 group-hover:shadow-none transition-all">
                <span className="material-symbols-outlined text-3xl">{"bolt"}</span>
              </div>
              <h3 className="text-2xl font-black uppercase tracking-tight">
                {t("features.speed.title")}
              </h3>
              <p className="text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                {t("features.speed.description")}
              </p>
              <div className="h-1 w-0 group-hover:w-full bg-primary transition-all duration-500 ease-out"></div>
            </div>

            {/* Feature 3 */}
            <div className="flex flex-col gap-6 group">
              <div className="w-16 h-16 rounded-full bg-bauhaus-red flex items-center justify-center text-white mb-2 shadow-[4px_4px_0px_0px_rgba(255,255,255,0.2)] group-hover:translate-x-1 group-hover:translate-y-1 group-hover:shadow-none transition-all">
                <span className="material-symbols-outlined text-3xl">{"all_inclusive"}</span>
              </div>
              <h3 className="text-2xl font-black uppercase tracking-tight">
                {t("features.noLimits.title")}
              </h3>
              <p className="text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                {t("features.noLimits.description")}
              </p>
              <div className="h-1 w-0 group-hover:w-full bg-bauhaus-red transition-all duration-500 ease-out"></div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
