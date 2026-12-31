import { useEffect, useState } from "react";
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

function formatUnixTime(secs: number): string {
  if (!secs) return "—";
  return new Date(secs * 1000).toLocaleString("vi-VN");
}

export function SettingsView() {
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
      setMessage("Đã khởi tạo thư mục dữ liệu và database SQLite thành công.");
      setBackups(await listBackups());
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
      setMessage(`Đã tạo backup: ${info.filename}`);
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
      setMessage(`Đã khôi phục database từ ${filename} (đã tự tạo bản backup an toàn trước khi ghi đè).`);
      setBackups(await listBackups());
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600 shadow-sm dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
        Đang tải trạng thái dữ liệu local...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
          {status?.configured ? "Thư mục dữ liệu local" : "Thiết lập lần đầu"}
        </h2>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Toàn bộ database SQLite, ảnh đính kèm, file backup và file xuất Excel sẽ nằm gọn trong thư mục này trên máy tính.
        </p>

        <form onSubmit={handleSaveDataRoot} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={dataRootInput}
            onChange={(e) => setDataRootInput(e.target.value)}
            placeholder="~/EmXinhHouse"
            className="flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-200 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:ring-rose-900"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-rose-700 disabled:opacity-50"
          >
            {status?.configured ? "Đổi thư mục" : "Khởi tạo & Sử dụng"}
          </button>
        </form>

        {message && (
          <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            {message}
          </p>
        )}
        {error && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/60 dark:text-red-300">
            {error}
          </p>
        )}
      </section>

      {status?.configured && status.layout && (
        <>
          <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                Trạng thái Database
              </h2>
              <button
                type="button"
                onClick={handleCreateBackup}
                disabled={busy}
                className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-800 transition hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
              >
                Sao lưu ngay
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
              <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70">
                <dt className="text-neutral-500 dark:text-neutral-400">Kích thước DB</dt>
                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                  {formatBytes(status.db_size_bytes)}
                </dd>
              </div>
              <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70">
                <dt className="text-neutral-500 dark:text-neutral-400">Số bảng schema</dt>
                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                  {status.table_count}
                </dd>
              </div>
              <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70">
                <dt className="text-neutral-500 dark:text-neutral-400">Bản backup hiện có</dt>
                <dd className="mt-1 font-semibold text-neutral-900 dark:text-neutral-100">
                  {status.backup_count}
                </dd>
              </div>
            </dl>

            <div className="mt-4 space-y-1 text-xs text-neutral-500 dark:text-neutral-400">
              <p>
                DB:{" "}
                <span className="font-mono text-neutral-700 dark:text-neutral-300">
                  {status.layout.db_path}
                </span>
              </p>
              <p>
                Backups:{" "}
                <span className="font-mono text-neutral-700 dark:text-neutral-300">
                  {status.layout.backups_dir}
                </span>
              </p>
              <p>
                Attachments:{" "}
                <span className="font-mono text-neutral-700 dark:text-neutral-300">
                  {status.layout.attachments_dir}
                </span>
              </p>
              <p>
                Exports:{" "}
                <span className="font-mono text-neutral-700 dark:text-neutral-300">
                  {status.layout.exports_dir}
                </span>
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
              Danh sách Backup
            </h2>
            {backups.length === 0 ? (
              <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">
                Chưa có bản backup nào. Nhấn &ldquo;Sao lưu ngay&rdquo; để tạo bản chụp an toàn đầu tiên.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-neutral-100 dark:divide-neutral-800">
                {backups.map((b) => (
                  <li
                    key={b.filename}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <p className="font-mono text-neutral-800 dark:text-neutral-200">
                        {b.filename}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {formatUnixTime(b.created_unix_secs)} · {formatBytes(b.size_bytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreBackup(b.filename)}
                      disabled={busy}
                      className="rounded-lg border border-rose-200 px-3 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/60"
                    >
                      Khôi phục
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
