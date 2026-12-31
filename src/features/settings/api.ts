import { invokeCommand } from "@/lib/tauri";

export interface DataLayout {
  root: string;
  data_dir: string;
  db_path: string;
  backups_dir: string;
  attachments_dir: string;
  exports_dir: string;
}

export interface WorkspaceStatus {
  configured: boolean;
  suggested_data_root: string;
  layout: DataLayout | null;
  db_size_bytes: number;
  table_count: number;
  backup_count: number;
  init_error: string | null;
}

export interface BackupInfo {
  filename: string;
  path: string;
  size_bytes: number;
  created_unix_secs: number;
}

export interface CommandError {
  code?: string;
  message?: string;
}

export function formatError(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as CommandError).message ?? "Đã xảy ra lỗi không xác định");
  }
  return "Đã xảy ra lỗi không xác định";
}

export const getWorkspaceStatus = () =>
  invokeCommand<WorkspaceStatus>("get_workspace_status");

export const setDataRoot = (path: string) =>
  invokeCommand<WorkspaceStatus>("set_data_root", { path });

export const createBackup = (label?: string) =>
  invokeCommand<BackupInfo>("create_backup", { label });

export const listBackups = () =>
  invokeCommand<BackupInfo[]>("list_backups");

export const restoreBackup = (filename: string) =>
  invokeCommand<WorkspaceStatus>("restore_backup", { filename });
