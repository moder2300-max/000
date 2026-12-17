import os from 'node:os';
import path from 'node:path';

function isHostedPreviewRuntime(): boolean {
  if (process.env['GOOGLE_RUNTIME'] || process.env['K_SERVICE'] || process.env['CLOUD_RUN_JOB']) {
    return true;
  }
  const appUrl = (process.env['APP_URL'] || '').trim();
  if (appUrl) {
    try {
      const host = new URL(appUrl).hostname.toLowerCase();
      if (host.endsWith('.run.app')) {
        return true;
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }
  return false;
}

/**
 * Resolves the local runtime data directory.
 * - Uses OBS_DATA_DIR when explicitly configured.
 * - Keeps preview-container DB/PID files in the OS temp dir so exported project workspaces stay source-only.
 * - Uses ./data on local Windows/macOS/Linux installations.
 */
export function resolveDataDir(): string {
  const override = (process.env['OBS_DATA_DIR'] || '').trim();
  if (override) {
    return path.resolve(override);
  }
  if (isHostedPreviewRuntime()) {
    return path.join(os.tmpdir(), 'obs-donation-party-preview-data');
  }
  return path.resolve(process.cwd(), 'data');
}
