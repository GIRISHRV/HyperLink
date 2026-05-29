"use client";

import { useState, useEffect } from "react";
import { useRequireAuth } from "@/lib/hooks/use-require-auth";
import { supabase } from "@/lib/supabase/client";
import AppHeader from "@/components/app-header";
import { useAdminStatus } from "@/lib/hooks/use-admin-status";
import { Modal } from "@/components/ui/modal";
import { toast } from "sonner";
import { useTranslations } from "next-intl";

interface Incident {
  id: string;
  title: string;
  description: string;
  status: "investigating" | "identified" | "monitoring" | "resolved";
  severity: "minor" | "major" | "critical";
  started_at: string;
  resolved_at: string | null;
  created_at: string;
}

export default function IncidentsAdminPage() {
  const t = useTranslations("adminIncidents");
  const { user } = useRequireAuth();
  const { isAdmin, loading: adminLoading } = useAdminStatus(user?.id);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Incident | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    status: "investigating" as const,
    severity: "minor" as const,
    started_at: new Date().toISOString().slice(0, 16),
    resolved_at: "",
  });

  const fetchIncidents = async () => {
    const { data, error } = await supabase
      .from("incidents")
      .select("id, title, description, status, severity, started_at, resolved_at, created_at")
      .order("started_at", { ascending: false })
      .limit(100);

    if (!error && data) {
      setIncidents(data);
    } else if (error) {
      toast.error(`Failed to load incidents: ${error.message}`);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!user) return;
    fetchIncidents();
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    const incident = {
      ...formData,
      resolved_at: formData.resolved_at || null,
    };

    const { error } = await supabase.from("incidents").insert([incident]);

    if (!error) {
      setShowForm(false);
      setFormData({
        title: "",
        description: "",
        status: "investigating",
        severity: "minor",
        started_at: new Date().toISOString().slice(0, 16),
        resolved_at: "",
      });
      await fetchIncidents();
      toast.success("Incident created.");
    } else {
      toast.error(`Error creating incident: ${error.message}`);
    }

    setIsSubmitting(false);
  };

  const updateStatus = async (id: string, status: string, resolved: boolean) => {
    setStatusUpdatingId(id);
    const updates: any = { status };

    if (resolved && status === "resolved") {
      updates.resolved_at = new Date().toISOString();
    }

    const { error } = await supabase.from("incidents").update(updates).eq("id", id);

    if (!error) {
      await fetchIncidents();
      toast.success(`Incident marked ${status}.`);
    } else {
      toast.error(`Failed to update incident: ${error.message}`);
    }

    setStatusUpdatingId(null);
  };

  const requestDeleteIncident = (incident: Incident) => {
    setDeleteTarget(incident);
  };

  const confirmDeleteIncident = async () => {
    if (!deleteTarget) {
      return;
    }

    setIsDeleting(true);

    const { error } = await supabase.from("incidents").delete().eq("id", deleteTarget.id);

    if (error) {
      toast.error(`Error deleting incident: ${error.message}`);
      setIsDeleting(false);
      return;
    } else {
      toast.success("Incident deleted.");
    }

    setDeleteTarget(null);
    setIsDeleting(false);
    await fetchIncidents();
  };

  if (loading || adminLoading) {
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
    <div className="min-h-screen bg-background text-white" data-testid="admin-incidents-page">
      <AppHeader variant="app" />

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!isDeleting) {
            setDeleteTarget(null);
          }
        }}
        ariaLabel={t("deleteModal.title")}
      >
        <div className="space-y-4">
          <h2 className="text-xl font-black uppercase tracking-tight">{t("deleteModal.title")}</h2>
          <p className="text-sm text-gray-300 leading-relaxed">
            {deleteTarget?.title
              ? t("deleteModal.namedIncident", { title: deleteTarget.title })
              : t("deleteModal.genericIncident")}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              disabled={isDeleting}
              className="flex-1 h-11 border border-white/20 hover:border-white text-white text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
            >
              {t("deleteModal.cancel")}
            </button>
            <button
              type="button"
              onClick={() => {
                void confirmDeleteIncident();
              }}
              disabled={isDeleting}
              className="flex-1 h-11 bg-bauhaus-red/20 border border-bauhaus-red/40 hover:bg-bauhaus-red/30 text-bauhaus-red text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
            >
              {isDeleting ? t("deleteModal.deleting") : t("deleteModal.delete")}
            </button>
          </div>
        </div>
      </Modal>

      <main className="max-w-6xl mx-auto p-6 py-12" data-testid="admin-incidents-main">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-4xl font-black uppercase tracking-tight mb-2">{t("page.title")}</h1>
            <p className="text-gray-400 text-sm font-mono">{t("page.subtitle")}</p>
          </div>
          <button
            onClick={() => setShowForm(!showForm)}
            className="px-6 py-3 bg-primary text-black font-bold uppercase tracking-wider hover:bg-white transition-colors"
            disabled={isSubmitting}
          >
            {showForm ? t("buttons.cancelForm") : t("buttons.newIncident")}
          </button>
        </div>

        {/* Create Form */}
        {showForm && (
          <div className="bg-surface border border-subtle p-6 mb-8">
            <h2 className="text-xl font-black uppercase mb-4">{t("form.title")}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-bold mb-2">{t("form.fields.title")}</label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full bg-surface-inset border border-subtle p-3 text-white"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-bold mb-2">
                  {t("form.fields.description")}
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full bg-surface-inset border border-subtle p-3 text-white h-24"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold mb-2">{t("form.fields.status")}</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    className="w-full bg-surface-inset border border-subtle p-3 text-white"
                  >
                    <option value="investigating">{t("form.statusOptions.investigating")}</option>
                    <option value="identified">{t("form.statusOptions.identified")}</option>
                    <option value="monitoring">{t("form.statusOptions.monitoring")}</option>
                    <option value="resolved">{t("form.statusOptions.resolved")}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-bold mb-2">
                    {t("form.fields.severity")}
                  </label>
                  <select
                    value={formData.severity}
                    onChange={(e) => setFormData({ ...formData, severity: e.target.value as any })}
                    className="w-full bg-surface-inset border border-subtle p-3 text-white"
                  >
                    <option value="minor">{t("form.severityOptions.minor")}</option>
                    <option value="major">{t("form.severityOptions.major")}</option>
                    <option value="critical">{t("form.severityOptions.critical")}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold mb-2">
                    {t("form.fields.startedAt")}
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.started_at}
                    onChange={(e) => setFormData({ ...formData, started_at: e.target.value })}
                    className="w-full bg-surface-inset border border-subtle p-3 text-white"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold mb-2">
                    {t("form.fields.resolvedAt")}
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.resolved_at}
                    onChange={(e) => setFormData({ ...formData, resolved_at: e.target.value })}
                    className="w-full bg-surface-inset border border-subtle p-3 text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-primary text-black font-bold uppercase tracking-wider hover:bg-white transition-colors disabled:opacity-50"
                disabled={isSubmitting}
              >
                {isSubmitting ? t("form.submit.creating") : t("form.submit.create")}
              </button>
            </form>
          </div>
        )}

        {/* Incidents List */}
        <div className="space-y-4">
          {incidents.map((incident) => {
            const severityColors = {
              minor: {
                bg: "bg-bauhaus-blue/10",
                border: "border-bauhaus-blue/30",
                text: "text-bauhaus-blue",
              },
              major: {
                bg: "bg-bauhaus-yellow/10",
                border: "border-bauhaus-yellow/30",
                text: "text-bauhaus-yellow",
              },
              critical: {
                bg: "bg-bauhaus-red/10",
                border: "border-bauhaus-red/30",
                text: "text-bauhaus-red",
              },
            };
            let colors = severityColors.minor;
            if (incident.severity === "major") {
              colors = severityColors.major;
            } else if (incident.severity === "critical") {
              colors = severityColors.critical;
            }

            return (
              <div key={incident.id} className={`${colors.bg} border ${colors.border} p-6`}>
                <div className="flex items-start justify-between mb-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg font-black uppercase text-white">{incident.title}</h3>
                      <span
                        className={`px-2 py-1 text-xs font-bold uppercase ${colors.text} border ${colors.border}`}
                      >
                        {t(`form.severityOptions.${incident.severity}`)}
                      </span>
                      <span className="px-2 py-1 text-xs font-bold uppercase text-gray-400 border border-subtle">
                        {t(`form.statusOptions.${incident.status}`)}
                      </span>
                    </div>
                    <p className="text-sm text-gray-300 mb-3">{incident.description}</p>
                    <div className="text-xs text-gray-500 font-mono space-y-1">
                      <p>
                        {t("incidentCard.startedAt", {
                          date: new Date(incident.started_at).toLocaleString(),
                        })}
                      </p>
                      {incident.resolved_at && (
                        <p>
                          {t("incidentCard.resolvedAt", {
                            date: new Date(incident.resolved_at).toLocaleString(),
                          })}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {incident.status !== "resolved" && (
                  <div className="flex gap-2 mt-4">
                    <button
                      onClick={() => updateStatus(incident.id, "identified", false)}
                      disabled={statusUpdatingId === incident.id}
                      className="px-4 py-2 bg-surface-inset border border-subtle text-white text-xs font-bold uppercase hover:border-white transition-colors disabled:opacity-50"
                    >
                      {t("incidentCard.actions.markIdentified")}
                    </button>
                    <button
                      onClick={() => updateStatus(incident.id, "monitoring", false)}
                      disabled={statusUpdatingId === incident.id}
                      className="px-4 py-2 bg-surface-inset border border-subtle text-white text-xs font-bold uppercase hover:border-white transition-colors disabled:opacity-50"
                    >
                      {t("incidentCard.actions.markMonitoring")}
                    </button>
                    <button
                      onClick={() => updateStatus(incident.id, "resolved", true)}
                      disabled={statusUpdatingId === incident.id}
                      className="px-4 py-2 bg-green-500/20 border border-green-500/30 text-green-500 text-xs font-bold uppercase hover:bg-green-500/30 transition-colors disabled:opacity-50"
                    >
                      {t("incidentCard.actions.markResolved")}
                    </button>
                  </div>
                )}

                {/* Delete button - always visible */}
                <div className="flex justify-end mt-4">
                  <button
                    onClick={() => requestDeleteIncident(incident)}
                    disabled={isDeleting}
                    className="px-4 py-2 bg-bauhaus-red/20 border border-bauhaus-red/30 text-bauhaus-red text-xs font-bold uppercase hover:bg-bauhaus-red/30 transition-colors disabled:opacity-50"
                  >
                    {t("incidentCard.actions.deleteIncident")}
                  </button>
                </div>
              </div>
            );
          })}

          {incidents.length === 0 && (
            <div className="bg-surface border border-subtle p-12 text-center">
              <p className="text-gray-400">{t("empty")}</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
