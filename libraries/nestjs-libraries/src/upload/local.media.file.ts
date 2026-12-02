import { existsSync } from 'fs';
import { join, resolve, sep } from 'path';

/**
 * SmallCloud: with local storage, media is saved under UPLOAD_DIRECTORY but its
 * path is stored as a public URL (`${FRONTEND_URL}/uploads/...`). Publishing
 * then fetched our own URL over HTTP, which fails when FRONTEND_URL is a
 * private address (the SSRF guard blocks it, and the host may not be
 * reachable from the worker). This maps such a path back to the file on disk.
 *
 * Returns the absolute file path, or null when the path isn't a local upload
 * (remote URL, other storage provider, or outside UPLOAD_DIRECTORY).
 */
export function localMediaFile(
  path: unknown,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  if (typeof path !== 'string' || !path) {
    return null;
  }
  if (env.STORAGE_PROVIDER !== 'local' || !env.UPLOAD_DIRECTORY) {
    return null;
  }

  const base = resolve(env.UPLOAD_DIRECTORY);
  const inside = (file: string) =>
    file.startsWith(base + sep) ? file : null;

  const frontend = (env.FRONTEND_URL || '').replace(/\/+$/, '');
  const publicPrefix = frontend ? `${frontend}/uploads/` : '';
  if (publicPrefix && path.startsWith(publicPrefix)) {
    const relative = decodeURIComponent(
      path.slice(publicPrefix.length).split(/[?#]/)[0]
    );
    return inside(resolve(join(base, relative)));
  }

  // A path that already is the file on disk (written back by updateMedia, or
  // rewritten by the old database trigger).
  if (path.startsWith(base + sep) && existsSync(path)) {
    return inside(resolve(path));
  }

  return null;
}
