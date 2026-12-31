import { useEffect, useState } from "react";
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Database,
  FolderOpen,
  RotateCcw,
  Save,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  BackupInfo,
  WorkspaceStatus,
  createBackup,
  formatError,
  getWorkspaceStatus,
  listBackups,
  restoreBackup,
  setDataRoot,
} from "./api";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUnixTime(secs: number, lang: "vi" | "en"): string {
  if (!secs) return "—";
  return new Date(secs * 1000).toLocaleString(lang === "en" ? "en-US" : "vi-VN");
}

interface SettingsViewProps {
  onWorkspaceReady?: () => void;
}

export function SettingsView({ onWorkspaceReady }: SettingsViewProps = {}) {
  const { t, lang } = useI18n();
  const [status, setStatus] = useState<WorkspaceStatus | null>(null);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [dataRootInput, setDataRootInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const ws = await getWorkspaceStatus();
      setStatus(ws);
      setDataRootInput(ws.layout?.root ?? ws.suggested_data_root);
      if (ws.configured) {
        const items = await listBackups();
        setBackups(items);
      } else {
        setBackups([]);
      }
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleSaveDataRoot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const ws = await setDataRoot(dataRootInput);
      setStatus(ws);
      setMessage(t.settings.initSuccess);
      setBackups(await listBackups());
      if (ws.configured) {
        onWorkspaceReady?.();
      }
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateBackup() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const info = await createBackup("manual");
      setMessage(t.settings.backupCreated(info.filename));
      await refresh();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreBackup(filename: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const ws = await restoreBackup(filename);
      setStatus(ws);
      setMessage(t.settings.restored(filename));
      setBackups(await listBackups());
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-[#e7e2dc] bg-white p-6 text-sm text-[#6f6861] dark:border-[#2b2825] dark:bg-[#1a1917] dark:text-[#9c948b]">
        {t.settings.loading}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-[#e7e2dc] bg-white p-6 dark:border-[#2b2825] dark:bg-[#1a1917]">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
          <h2 className="text-base font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
            {status?.configured ? t.settings.folderTitle : t.settings.firstTimeTitle}
          </h2>
        </div>
        <p className="mt-1.5 text-sm text-[#6f6861] dark:text-[#9c948b]">
          {t.settings.folderDesc}
        </p>

        <form onSubmit={handleSaveDataRoot} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={dataRootInput}
            onChange={(e) => setDataRootInput(e.target.value)}
            placeholder="~/EmXinhHouse"
            className="flex-1 rounded-lg border border-[#dbd4cc] bg-white px-3 py-2 text-sm text-[#1f1d1b] focus:border-[#9f3b49] focus:outline-none focus:ring-2 focus:ring-[#9f3b49]/20 dark:border-[#35312c] dark:bg-[#141311] dark:text-[#f5f2ee] dark:focus:border-[#e68a98]"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#9f3b49] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#87303d] disabled:opacity-50"
          >
            <FolderOpen className="h-4 w-4" strokeWidth={1.75} />
            {status?.configured ? t.settings.changeFolder : t.settings.initAndUse}
          </button>
        </form>

        {message && (
          <p className="mt-3 inline-flex w-full items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{message}</span>
          </p>
        )}
        {error && (
          <p className="mt-3 inline-flex w-full items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </p>
        )}
      </section>

      {status?.configured && status.layout && (
        <>
          <section className="rounded-xl border border-[#e7e2dc] bg-white p-6 dark:border-[#2b2825] dark:bg-[#1a1917]">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
                <h2 className="text-base font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                  {t.settings.dbStatusTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleCreateBackup}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#dbd4cc] bg-white px-3 py-1.5 text-sm font-medium text-[#3b3632] transition hover:bg-[#f5f2ee] disabled:opacity-50 dark:border-[#35312c] dark:bg-[#22201d] dark:text-[#e8e3dd] dark:hover:bg-[#2b2824]"
              >
                <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                {t.settings.backupNow}
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-lg bg-[#f7f4f0] p-3 dark:bg-[#22201d]">
                <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                  {t.settings.dbSize}
                </dt>
                <dd className="mt-1 font-semibold tabular-nums text-[#1f1d1b] dark:text-[#f5f2ee]">
                  {formatBytes(status.db_size_bytes)}
                </dd>
              </div>
              <div className="rounded-lg bg-[#f7f4f0] p-3 dark:bg-[#22201d]">
                <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                  {t.settings.tableCount}
                </dt>
                <dd className="mt-1 font-semibold tabular-nums text-[#1f1d1b] dark:text-[#f5f2ee]">
                  {status.table_count}
                </dd>
              </div>
              <div className="rounded-lg bg-[#f7f4f0] p-3 dark:bg-[#22201d]">
                <dt className="text-xs text-[#6f6861] dark:text-[#9c948b]">
                  {t.settings.backupCount}
                </dt>
                <dd className="mt-1 font-semibold tabular-nums text-[#1f1d1b] dark:text-[#f5f2ee]">
                  {status.backup_count}
                </dd>
              </div>
            </dl>

            <div className="mt-4 space-y-1 text-xs text-[#6f6861] dark:text-[#9c948b]">
              <p>
                DB:{" "}
                <span className="font-mono text-[#3b3632] dark:text-[#d6d0c9]">
                  {status.layout.db_path}
                </span>
              </p>
              <p>
                Backups:{" "}
                <span className="font-mono text-[#3b3632] dark:text-[#d6d0c9]">
                  {status.layout.backups_dir}
                </span>
              </p>
              <p>
                Attachments:{" "}
                <span className="font-mono text-[#3b3632] dark:text-[#d6d0c9]">
                  {status.layout.attachments_dir}
                </span>
              </p>
              <p>
                Exports:{" "}
                <span className="font-mono text-[#3b3632] dark:text-[#d6d0c9]">
                  {status.layout.exports_dir}
                </span>
              </p>
            </div>
          </section>

          <section className="rounded-xl border border-[#e7e2dc] bg-white p-6 dark:border-[#2b2825] dark:bg-[#1a1917]">
            <div className="flex items-center gap-2">
              <Archive className="h-4 w-4 text-[#9f3b49] dark:text-[#e68a98]" strokeWidth={1.75} />
              <h2 className="text-base font-semibold text-[#1f1d1b] dark:text-[#f5f2ee]">
                {t.settings.backupListTitle}
              </h2>
            </div>
            {backups.length === 0 ? (
              <p className="mt-3 text-sm text-[#6f6861] dark:text-[#9c948b]">
                {t.settings.noBackups}
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#f0ebe5] dark:divide-[#262320]">
                {backups.map((b) => (
                  <li
                    key={b.filename}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <p className="font-mono text-xs text-[#1f1d1b] dark:text-[#f5f2ee]">
                        {b.filename}
                      </p>
                      <p className="mt-0.5 text-xs tabular-nums text-[#6f6861] dark:text-[#9c948b]">
                        {formatUnixTime(b.created_unix_secs, lang)} · {formatBytes(b.size_bytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreBackup(b.filename)}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-900/70 dark:text-red-300 dark:hover:bg-red-950/50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {t.settings.restore}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
