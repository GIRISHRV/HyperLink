"use client";

import { useState, useEffect } from "react";
import { useRequireAuth } from "@/lib/hooks/use-require-auth";
import { supabase } from "@/lib/supabase/client";
import AppHeader from "@/components/app-header";
import Link from "next/link";
import { useAdminStatus } from "@/lib/hooks/use-admin-status";
import { useTranslations } from "next-intl";

export default function AdminDashboardPage() {
  const t = useTranslations("admin");
  const { user } = useRequireAuth();
  const { isAdmin, loading: adminLoading } = useAdminStatus(user?.id);
  const [stats, setStats] = useState({
    totalIncidents: 0,
    activeIncidents: 0,
    resolvedIncidents: 0,
  });

  useEffect(() => {
    if (!user) return;

    const fetchStats = async () => {
      const [{ count: totalIncidents }, { count: resolvedIncidents }, { count: activeIncidents }] =
        await Promise.all([
          supabase.from("incidents").select("id", { count: "exact", head: true }),
          supabase
            .from("incidents")
            .select("id", { count: "exact", head: true })
            .eq("status", "resolved"),
          supabase
            .from("incidents")
            .select("id", { count: "exact", head: true })
            .neq("status", "resolved"),
        ]);

      setStats({
        totalIncidents: totalIncidents ?? 0,
        activeIncidents: activeIncidents ?? 0,
        resolvedIncidents: resolvedIncidents ?? 0,
      });
    };

    fetchStats();
  }, [user]);

  if (adminLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-white">{t("loading")}</div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background text-white">
        <AppHeader variant="app" />
        <main className="max-w-6xl mx-auto p-6 py-12">
          <div className="bg-bauhaus-red/10 border-l-4 border-bauhaus-red p-8 text-center">
            <div className="w-24 h-24 mx-auto mb-6 bg-bauhaus-red/20 border border-bauhaus-red/30 flex items-center justify-center">
              <span className="material-symbols-outlined text-bauhaus-red text-5xl">{"block"}</span>
            </div>
            <h1 className="text-3xl font-black uppercase tracking-tight mb-3">
              {t("accessDenied.title")}
            </h1>
            <p className="text-gray-400 mb-6">{t("accessDenied.subtitle")}</p>
            <p className="text-sm text-gray-500 font-mono">{t("accessDenied.contact")}</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-white" data-testid="admin-page">
      <AppHeader variant="app" />

      <main className="max-w-6xl mx-auto p-6 py-12" data-testid="admin-main">
        <div className="mb-8">
          <h1 className="text-4xl font-black uppercase tracking-tight mb-2">
            {t("dashboard.title")}
          </h1>
          <p className="text-gray-400 text-sm font-mono">{t("dashboard.subtitle")}</p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="bg-surface border border-subtle p-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-12 h-12 bg-bauhaus-blue/20 border border-bauhaus-blue/30 flex items-center justify-center">
                <span className="material-symbols-outlined text-bauhaus-blue text-2xl">
                  {"list_alt"}
                </span>
              </div>
              <div>
                <div className="text-3xl font-black text-bauhaus-blue">{stats.totalIncidents}</div>
                <div className="text-xs text-gray-400 uppercase font-bold">
                  {t("stats.totalIncidents")}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-surface border border-subtle p-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-12 h-12 bg-bauhaus-yellow/20 border border-bauhaus-yellow/30 flex items-center justify-center">
                <span className="material-symbols-outlined text-bauhaus-yellow text-2xl">
                  {"warning"}
                </span>
              </div>
              <div>
                <div className="text-3xl font-black text-bauhaus-yellow">
                  {stats.activeIncidents}
                </div>
                <div className="text-xs text-gray-400 uppercase font-bold">
                  {t("stats.activeIncidents")}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-surface border border-subtle p-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-12 h-12 bg-green-500/20 border border-green-500/30 flex items-center justify-center">
                <span className="material-symbols-outlined text-green-500 text-2xl">
                  {"check_circle"}
                </span>
              </div>
              <div>
                <div className="text-3xl font-black text-green-500">{stats.resolvedIncidents}</div>
                <div className="text-xs text-gray-400 uppercase font-bold">
                  {t("stats.resolved")}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="bg-surface border border-subtle p-6 mb-8">
          <h2 className="text-xl font-black uppercase tracking-tight mb-4">
            {t("quickActions.title")}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Link
              href="/admin/incidents"
              className="bg-surface-inset border border-subtle hover:border-bauhaus-blue p-6 flex items-center gap-4 transition-colors group"
            >
              <div className="w-16 h-16 bg-bauhaus-blue/20 border border-bauhaus-blue/30 flex items-center justify-center shrink-0 group-hover:bg-bauhaus-blue/30 transition-colors">
                <span className="material-symbols-outlined text-bauhaus-blue text-3xl">
                  {"report"}
                </span>
              </div>
              <div>
                <h3 className="text-lg font-bold text-white mb-1">
                  {t("quickActions.manageIncidents")}
                </h3>
                <p className="text-sm text-gray-400">{t("quickActions.manageIncidentsDesc")}</p>
              </div>
            </Link>

            <Link
              href="/status"
              className="bg-surface-inset border border-subtle hover:border-primary p-6 flex items-center gap-4 transition-colors group"
            >
              <div className="w-16 h-16 bg-primary/20 border border-primary/30 flex items-center justify-center shrink-0 group-hover:bg-primary/30 transition-colors">
                <span className="material-symbols-outlined text-primary text-3xl">
                  {"monitor_heart"}
                </span>
              </div>
              <div>
                <h3 className="text-lg font-bold text-white mb-1">
                  {t("quickActions.viewStatus")}
                </h3>
                <p className="text-sm text-gray-400">{t("quickActions.viewStatusDesc")}</p>
              </div>
            </Link>
          </div>
        </div>

        {/* Admin Info */}
        <div className="bg-bauhaus-blue/5 border border-bauhaus-blue/20 p-6">
          <div className="flex items-start gap-4">
            <span className="material-symbols-outlined text-bauhaus-blue text-2xl shrink-0">
              {"info"}
            </span>
            <div>
              <p className="text-sm text-gray-300 mb-2">
                <span className="font-bold text-white">{t("info.adminAccess")}</span>{" "}
                {t("info.adminAccessDesc")}
              </p>
              <p className="text-xs text-gray-400 font-mono">
                {t("info.loggedInAs", { email: user?.email || "" })}
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
