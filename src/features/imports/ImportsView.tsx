import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { ORDER_STATUS_CLASS, extractErrorMessage, formatVnd } from "@/lib/format";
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
  const [logs, setLogs] = useState<ImportLog[]>([]);

  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshLogs() {
    try {
      setLogs(await listImportLogs());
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
    <div className="space-y-6">
      <header>
        <h2 className="text-xl font-semibold tracking-tight text-[#1f1d1b] dark:text-[#f5f2ee]">
          {t.imports.title}
        </h2>
        <p className="mt-1 text-sm text-[#6f6861] dark:text-[#9c948b]">
          {t.imports.subtitle}
        </p>
      </header>

      {notice && (
        <p className="inline-flex w-full items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </p>
      )}
      {error && (
        <p className="inline-flex w-full items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </p>
      )}

      {/* Step 1: Pick file */}
      <section className="rounded-xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
              <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                {t.imports.step1Title}
              </h3>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#6f6861] dark:text-[#9c948b]">
              {t.imports.step1Desc}
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsing || committing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9f3b49] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#87303d] disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4" strokeWidth={1.75} />
              {parsing ? t.imports.parsing : t.imports.pickFile}
            </button>
          </div>
        </div>
      </section>

      {/* Step 2 & 3: Preview, edit & commit */}
      {preview && (
        <section className="space-y-4 rounded-xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ece7e1] pb-3 dark:border-[#2b2825]">
            <div>
              <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                {t.imports.step2Title} — <span className="font-mono">{preview.file_name}</span>
              </h3>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#6f6861] dark:text-[#9c948b]">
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
                className="rounded-lg border border-[#dbd4cc] px-3 py-1.5 text-xs font-medium text-[#4a4540] hover:bg-[#f5f2ee] dark:border-[#35312c] dark:text-[#c7c0b8] dark:hover:bg-[#252320]"
              >
                {t.imports.resetPreview}
              </button>
              <button
                type="button"
                disabled={committing || selectedBatchCount === 0}
                onClick={() => void handleCommit()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#9f3b49] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#87303d] disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                {committing ? t.imports.committing : t.imports.commitBtn}
              </button>
            </div>
          </div>

          {preview.already_imported && (
            <p className="inline-flex w-full items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{t.imports.duplicateWarn}</span>
            </p>
          )}

          <div className="space-y-4">
            {batches.map((b, bi) => (
              <div
                key={`${b.sheet_name}-${bi}`}
                className={`rounded-lg border p-4 ${
                  b.include
                    ? "border-[#e0d9d0] bg-[#faf8f5] dark:border-[#322e2a] dark:bg-[#1f1d1a]"
                    : "border-[#ece7e1] bg-[#faf9f7] opacity-60 dark:border-[#262320] dark:bg-[#161513]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={b.include}
                      onChange={() => toggleBatch(bi)}
                      className="h-4 w-4 accent-[#9f3b49]"
                    />
                    <input
                      className="w-32 rounded-md border border-[#dbd4cc] bg-white px-2 py-1 text-sm font-semibold dark:border-[#35312c] dark:bg-[#141311]"
                      value={b.batch_code}
                      onChange={(e) => updateBatchCode(bi, e.target.value)}
                    />
                    <span className="text-xs text-[#6f6861] dark:text-[#9c948b]">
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
                    <span className="text-xs text-[#6f6861] dark:text-[#9c948b]">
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
                    <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#e7e2dc] text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                          <th className="py-1.5 pr-2 font-medium">{t.imports.colInclude}</th>
                          <th className="py-1.5 pr-2 font-medium">{t.imports.colRow}</th>
                          <th className="py-1.5 pr-3 font-medium">{t.imports.colShop}</th>
                          <th className="py-1.5 pr-3 font-medium">{t.imports.colItems}</th>
                          <th className="py-1.5 pr-3 text-right font-medium">{t.imports.colPaid}</th>
                          <th className="py-1.5 pr-3 font-medium">{t.imports.colStatus}</th>
                          <th className="py-1.5 font-medium">{t.imports.colWarnings}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ece7e1] dark:divide-[#2a2724]">
                        {b.orders.map((o, oi) => {
                          const allWarnings = [
                            ...o.warnings,
                            ...o.items.flatMap((it) => it.warnings),
                          ];
                          return (
                            <tr key={`${o.row_number}-${oi}`} className={o.include ? "" : "opacity-50"}>
                              <td className="py-2 pr-2">
                                <input
                                  type="checkbox"
                                  checked={o.include}
                                  onChange={() => toggleOrder(bi, oi)}
                                  className="h-3.5 w-3.5 accent-[#9f3b49]"
                                />
                              </td>
                              <td className="py-2 pr-2 font-mono text-[#756d65] tabular-nums dark:text-[#9c948b]">
                                {o.row_number}
                              </td>
                              <td className="py-2 pr-3">
                                <p className="font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                                  {o.shop_name || "—"}
                                </p>
                                {o.shop_order_code && (
                                  <p className="font-mono text-[11px] text-[#756d65] dark:text-[#9c948b]">
                                    {o.shop_order_code}
                                  </p>
                                )}
                              </td>
                              <td className="py-2 pr-3">
                                {o.items.map((it, ii) => (
                                  <p key={ii} className="text-[#1f1d1b] dark:text-[#f5f2ee]">
                                    {it.product_name}{" "}
                                    <span className="text-[#6f6861] dark:text-[#9c948b]">
                                      ({it.color || "—"} / {it.size} × {it.qty})
                                    </span>
                                  </p>
                                ))}
                              </td>
                              <td className="py-2 pr-3 text-right font-medium tabular-nums">
                                {formatVnd(o.paid_vnd)}
                              </td>
                              <td className="py-2 pr-3">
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
                              <td className="py-2 text-amber-700 dark:text-amber-300">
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
      <section className="rounded-xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
        <div className="flex items-center gap-2">
          <Download className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
          <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
            {t.imports.exportTitle}
          </h3>
        </div>
        <p className="mt-1 text-xs text-[#6f6861] dark:text-[#9c948b]">
          {t.imports.exportDesc}
        </p>

        <div className="mt-4 flex flex-wrap gap-2.5">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#dbd4cc] bg-white px-3.5 py-2 text-xs font-medium text-[#3b3632] transition hover:border-[#9f3b49] hover:text-[#9f3b49] disabled:opacity-50 dark:border-[#35312c] dark:bg-[#22201d] dark:text-[#e8e3dd] dark:hover:border-[#e68a98] dark:hover:text-[#e68a98]"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              {btn.label}
            </button>
          ))}
        </div>
      </section>

      {/* Import History */}
      <section className="rounded-xl border border-[#e7e2dc] bg-white p-5 dark:border-[#2b2825] dark:bg-[#1a1917]">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
          <h3 className="text-sm font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
            {t.imports.historyTitle}
          </h3>
        </div>
        {logs.length === 0 ? (
          <p className="mt-3 text-sm text-[#6f6861] dark:text-[#9c948b]">
            {t.imports.noHistory}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e7e2dc] text-[#6f6861] dark:border-[#2b2825] dark:text-[#9c948b]">
                  <th className="py-2 pr-3 font-medium">{t.imports.colFile}</th>
                  <th className="py-2 pr-3 font-medium">{t.imports.colTime}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t.imports.colCounts}</th>
                  <th className="py-2 font-medium">{t.imports.colBackup}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe5] dark:divide-[#262320]">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 font-medium text-[#1f1d1b] dark:text-[#f5f2ee]">
                      {log.file_name}
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-[#6f6861] dark:text-[#9c948b]">
                      {formatTimestamp(log.imported_at, lang)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {log.batches_imported} / {log.orders_imported} / {log.items_imported}
                    </td>
                    <td className="py-2 font-mono text-[#6f6861] dark:text-[#9c948b]">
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
