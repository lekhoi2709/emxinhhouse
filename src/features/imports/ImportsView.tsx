import { useEffect, useRef, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  History,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { useI18n } from "@/lib/i18n";
import { ORDER_STATUS_CLASS, extractErrorMessage, formatVnd } from "@/lib/format";
import { getCached, setCached } from "@/lib/viewCache";
import {
  ImportLog,
  ImportPreview,
  PreviewBatch,
  commitXlsxImport,
  exportXlsx,
  listImportLogs,
  previewXlsxBytes,
} from "./api";

function formatTimestamp(iso: string, lang: "vi" | "en"): string {
  if (!iso) return "—";
  const normalized = iso.includes("T") ? iso : iso.replace(" ", "T") + "Z";
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(lang === "en" ? "en-US" : "vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ImportsView() {
  const { t, lang } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [batches, setBatches] = useState<PreviewBatch[]>([]);
  const [logs, setLogs] = useState<ImportLog[]>(() => getCached<ImportLog[]>("import_logs") ?? []);

  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshLogs() {
    try {
      const list = await listImportLogs();
      setCached("import_logs", list);
      setLogs(list);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  useEffect(() => {
    void refreshLogs();
  }, []);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    setError(null);
    setNotice(null);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = Array.from(new Uint8Array(buffer));
      const res = await previewXlsxBytes(file.name, bytes);
      setPreview(res);
      setBatches(res.batches);
    } catch (err) {
      setError(extractErrorMessage(err));
      setPreview(null);
      setBatches([]);
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function toggleBatch(idx: number) {
    setBatches((prev) =>
      prev.map((b, i) => (i === idx ? { ...b, include: !b.include } : b))
    );
  }

  function updateBatchCode(idx: number, code: string) {
    setBatches((prev) =>
      prev.map((b, i) => (i === idx ? { ...b, batch_code: code } : b))
    );
  }

  function toggleOrder(batchIdx: number, orderIdx: number) {
    setBatches((prev) =>
      prev.map((b, bi) => {
        if (bi !== batchIdx) return b;
        return {
          ...b,
          orders: b.orders.map((o, oi) =>
            oi === orderIdx ? { ...o, include: !o.include } : o
          ),
        };
      })
    );
  }

  function updateOrderStatus(batchIdx: number, orderIdx: number, status: string) {
    setBatches((prev) =>
      prev.map((b, bi) => {
        if (bi !== batchIdx) return b;
        return {
          ...b,
          orders: b.orders.map((o, oi) =>
            oi === orderIdx ? { ...o, status } : o
          ),
        };
      })
    );
  }

  async function handleCommit() {
    if (!preview) return;
    setCommitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await commitXlsxImport({
        file_name: preview.file_name,
        file_hash: preview.file_hash,
        template_type: preview.template_type,
        batches,
      });
      setNotice(
        t.imports.commitSuccess(
          res.batches_imported,
          res.orders_imported,
          res.items_imported,
          res.backup_filename
        )
      );
      setPreview(null);
      setBatches([]);
      await refreshLogs();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setCommitting(false);
    }
  }

  async function handleExport(kind: "inventory" | "sales" | "batches") {
    setExporting(kind);
    setError(null);
    setNotice(null);
    try {
      const res = await exportXlsx(kind);
      setNotice(t.imports.exportSuccess(res.filename, res.row_count, res.path));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setExporting(null);
    }
  }

  const statusLabel = (s: string) => {
    switch (s) {
      case "ordered":
        return t.status.ordered;
      case "in_transit":
        return t.status.in_transit;
      case "received":
        return t.status.received;
      case "cancelled":
        return t.status.cancelled;
      default:
        return s;
    }
  };

  const selectedBatchCount = batches.filter((b) => b.include).length;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx"
        onChange={handleFileChange}
        className="hidden"
      />

      <PageHeader
        title={t.imports.title}
        subtitle={t.imports.subtitle}
        actions={
          <button
            type="button"
            disabled={parsing || committing}
            onClick={() => fileInputRef.current?.click()}
            className="btn-accent inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{parsing ? t.imports.parsing : t.imports.pickFile}</span>
          </button>
        }
      />

      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
      {error && <AlertBanner tone="error">{error}</AlertBanner>}

      {/* Step 1: Import instructions / quick upload surface */}
      {!preview && (
        <section
          onClick={() => !parsing && !committing && fileInputRef.current?.click()}
          className="atelier-sheet cursor-pointer rounded-2xl border border-dashed border-border-strong bg-surface p-6 transition-colors hover:border-accent-soft hover:bg-surface-hover/40"
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
              <Upload className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-[16px] font-medium text-foreground">
                {t.imports.step1Title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {t.imports.step1Desc}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Step 2 & 3: Preview, edit & commit */}
      {preview && (
        <section className="atelier-sheet space-y-4 rounded-2xl border border-border/90 bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 pb-3.5">
            <div>
              <h3 className="font-display text-[16px] font-medium text-foreground">
                {t.imports.step2Title} — <span className="font-mono text-sm">{preview.file_name}</span>
              </h3>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                <span>{t.imports.safetyNote}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setBatches([]);
                }}
                className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                {t.imports.resetPreview}
              </button>
              <button
                type="button"
                disabled={committing || selectedBatchCount === 0}
                onClick={() => void handleCommit()}
                className="btn-accent inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                {committing ? t.imports.committing : t.imports.commitBtn}
              </button>
            </div>
          </div>

          {preview.already_imported && (
            <AlertBanner tone="warning">{t.imports.duplicateWarn}</AlertBanner>
          )}

          <div className="space-y-4">
            {batches.map((b, bi) => (
              <div
                key={`${b.sheet_name}-${bi}`}
                className={`rounded-lg border p-4 ${
                  b.include
                    ? "border-border bg-surface-subtle"
                    : "border-border bg-surface-subtle opacity-60"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={b.include}
                      onChange={() => toggleBatch(bi)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    <input
                      className="w-32 rounded-md border border-border-strong bg-surface px-2 py-1 text-sm font-semibold"
                      value={b.batch_code}
                      onChange={(e) => updateBatchCode(bi, e.target.value)}
                    />
                    <span className="text-xs text-muted">
                      {b.platform.toUpperCase()} · {t.imports.ordersCount(b.orders.length)} ·{" "}
                      {t.imports.trackingCount(b.tracking_codes.length)}
                    </span>
                    {b.already_exists && (
                      <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                        {t.imports.batchExistsTag}
                      </span>
                    )}
                  </div>
                  {b.description && (
                    <span className="text-xs text-muted">
                      {b.description}
                    </span>
                  )}
                </div>

                {b.warnings.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {b.warnings.map((w, wi) => (
                      <p key={wi} className="text-xs text-amber-700 dark:text-amber-300">
                        • {w}
                      </p>
                    ))}
                  </div>
                )}

                {b.include && (
                  <div className="mt-3 overflow-x-auto">
                    <table className="atelier-table-sm min-w-[720px]">
                      <thead>
                        <tr className="border-b border-border text-muted">
                          <th className="px-2 py-2 font-medium">{t.imports.colInclude}</th>
                          <th className="px-2 py-2 font-medium">{t.imports.colRow}</th>
                          <th className="px-3 py-2 font-medium">{t.imports.colShop}</th>
                          <th className="px-3 py-2 font-medium">{t.imports.colItems}</th>
                          <th className="px-3 py-2 text-right font-medium">{t.imports.colPaid}</th>
                          <th className="px-3 py-2 font-medium">{t.imports.colStatus}</th>
                          <th className="px-3 py-2 font-medium">{t.imports.colWarnings}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {b.orders.map((o, oi) => {
                          const allWarnings = [
                            ...o.warnings,
                            ...o.items.flatMap((it) => it.warnings),
                          ];
                          return (
                            <tr key={`${o.row_number}-${oi}`} className={`transition-colors hover:bg-surface-hover ${o.include ? "" : "opacity-50"}`}>
                              <td className="px-2 py-2">
                                <input
                                  type="checkbox"
                                  checked={o.include}
                                  onChange={() => toggleOrder(bi, oi)}
                                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                                />
                              </td>
                              <td className="px-2 py-2 font-mono text-muted tabular-nums">
                                {o.row_number}
                              </td>
                              <td className="px-3 py-2">
                                <p className="font-medium text-foreground">
                                  {o.shop_name || "—"}
                                </p>
                                {o.shop_order_code && (
                                  <p className="font-mono text-[11px] text-muted">
                                    {o.shop_order_code}
                                  </p>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                {o.items.map((it, ii) => (
                                  <p key={ii} className="text-foreground">
                                    {it.product_name}{" "}
                                    <span className="text-muted">
                                      ({it.color || "—"} / {it.size} × {it.qty})
                                    </span>
                                  </p>
                                ))}
                              </td>
                              <td className="px-3 py-2 text-right font-medium tabular-nums">
                                {formatVnd(o.paid_vnd)}
                              </td>
                              <td className="px-3 py-2">
                                <select
                                  value={o.status}
                                  onChange={(e) => updateOrderStatus(bi, oi, e.target.value)}
                                  className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${ORDER_STATUS_CLASS[o.status] ?? ""}`}
                                >
                                  <option value="ordered">{statusLabel("ordered")}</option>
                                  <option value="in_transit">{statusLabel("in_transit")}</option>
                                  <option value="received">{statusLabel("received")}</option>
                                  <option value="cancelled">{statusLabel("cancelled")}</option>
                                </select>
                              </td>
                              <td className="px-3 py-2 text-amber-700 dark:text-amber-300">
                                {allWarnings.length > 0 ? allWarnings.join(" ") : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Export .xlsx panel */}
      <section className="atelier-sheet rounded-2xl border border-border/90 bg-surface p-5">
        <div className="flex items-center gap-2">
          <Download className="h-4 w-4 text-accent" strokeWidth={1.75} />
          <h3 className="font-display text-[16px] font-medium text-foreground">
            {t.imports.exportTitle}
          </h3>
        </div>
        <p className="mt-1 text-xs text-muted">
          {t.imports.exportDesc}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {(
            [
              { kind: "inventory", label: t.imports.exportInventory },
              { kind: "sales", label: t.imports.exportSales },
              { kind: "batches", label: t.imports.exportBatches },
            ] as const
          ).map((btn) => (
            <button
              key={btn.kind}
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExport(btn.kind)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong/90 bg-surface px-3.5 text-xs font-medium text-subtle shadow-2xs transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              {btn.label}
            </button>
          ))}
        </div>
      </section>

      {/* Import History */}
      <section className="atelier-sheet overflow-hidden rounded-2xl border border-border/90 bg-surface">
        <div className="flex items-center gap-2 border-b border-border/80 px-5 py-3.5">
          <History className="h-4 w-4 text-accent" strokeWidth={1.75} />
          <h3 className="font-display text-[16px] font-medium text-foreground">
            {t.imports.historyTitle}
          </h3>
        </div>
        {logs.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">
            {t.imports.noHistory}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="atelier-table min-w-[600px]">
              <thead>
                <tr className="border-b border-border bg-surface text-muted">
                  <th className="px-4 py-2.5 font-medium">{t.imports.colFile}</th>
                  <th className="px-4 py-2.5 font-medium">{t.imports.colTime}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t.imports.colCounts}</th>
                  <th className="px-4 py-2.5 font-medium">{t.imports.colBackup}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logs.map((log) => (
                  <tr key={log.id} className="transition-colors hover:bg-surface-hover">
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      {log.file_name}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-muted">
                      {formatTimestamp(log.imported_at, lang)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {log.batches_imported} / {log.orders_imported} / {log.items_imported}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-muted">
                      {log.backup_file || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
