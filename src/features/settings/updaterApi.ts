import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";

export interface UpdateCheckResult {
  current_version: string;
  available: boolean;
  latest_version: string | null;
  notes: string | null;
  pub_date: string | null;
  is_prerelease: boolean;
  release_url: string | null;
  has_updater_manifest: boolean;
}

export interface UpdateProgressEvent {
  stage: "downloading" | "installing" | "restarting" | string;
  downloaded: number;
  total: number | null;
}

export function getAppVersion(): Promise<string> {
  return invoke<string>("get_app_version");
}

export function checkForUpdate(
  includePrerelease: boolean
): Promise<UpdateCheckResult> {
  return invoke<UpdateCheckResult>("check_for_update", {
    includePrerelease,
  });
}

export function installPendingUpdate(): Promise<void> {
  return invoke<void>("install_pending_update");
}

export function listenUpdateProgress(
  handler: (event: UpdateProgressEvent) => void
): Promise<UnlistenFn> {
  return listen<UpdateProgressEvent>("updater://progress", (e) => {
    handler(e.payload);
  });
}
