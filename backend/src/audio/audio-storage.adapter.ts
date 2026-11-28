import { randomUUID } from 'crypto';
import { createReadStream } from 'fs';
import type { Readable } from 'stream';
import { chmod, mkdir, readFile, rm, stat, writeFile } from 'fs/promises';
import { dirname, join, resolve } from 'path';

/**
 * Storage port for audio binaries. Phase 1 ships a LOCAL-DEV filesystem
 * adapter (no cloud dependency); a production object-storage adapter (S3-
 * compatible, per docs/audio-object-storage-design.md) implements the same
 * port later without touching callers.
 */
export interface AudioStoragePort {
  /** Persists the bytes; returns the storage key actually used. */
  save(storageKey: string, bytes: Uint8Array): Promise<void>;
  /** Reads the whole file (DSP worker path). */
  read(storageKey: string): Promise<Buffer>;
  /** Opens a read stream (authorized download endpoint). */
  stream(storageKey: string): Readable;
  exists(storageKey: string): Promise<boolean>;
  size(storageKey: string): Promise<number>;
  delete(storageKey: string): Promise<void>;
}

/**
 * Builds a storage key `nabra/<clinicId>/<assessmentId>/<uuid>.wav`. Every
 * segment is path-safety-validated (restricted charset, no dots-only names,
 * bounded length) and the resolved path is asserted to stay inside the
 * storage root by the adapter — path traversal is impossible.
 */
export function buildStorageKey(clinicId: string, assessmentId: string): string {
  const segment = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
  const safe = (v: string) => segment.test(v) && v !== '..' && v !== '.';
  if (!safe(clinicId) || !safe(assessmentId)) {
    throw new Error('Invalid clinic or assessment id for storage key');
  }
  return `nabra/${clinicId}/${assessmentId}/${randomUUID()}.wav`;
}

export class LocalAudioStorageAdapter implements AudioStoragePort {
  private readonly root: string;

  constructor(rootDir?: string) {
    const base = rootDir?.trim() || join(process.cwd(), 'var', 'audio');
    this.root = resolve(base);
  }

  /** Resolves a key to an absolute path, refusing anything outside the root. */
  private pathFor(storageKey: string): string {
    if (!storageKey.startsWith('nabra/') || storageKey.includes('..')) {
      throw new Error('Invalid storage key');
    }
    const p = resolve(this.root, storageKey);
    if (!p.startsWith(this.root)) throw new Error('Invalid storage key');
    return p;
  }

  async save(storageKey: string, bytes: Uint8Array): Promise<void> {
    const path = this.pathFor(storageKey);
    const parent = dirname(path);
    // 0700 for every created directory level: audio storage must be private —
    // a world-readable directory leaks which clinic/assessment UUIDs exist,
    // and may expose file names on systems where directory read access
    // substitutes for file access.
    await mkdir(parent, { recursive: true, mode: 0o700 });
    // Defense in depth: directories may pre-exist from another source (repo
    // checkout, manual mkdir) with looser modes; enforce privacy on the FULL
    // chain (root → nabra → clinic → assessment) before the bytes are
    // written, regardless of creation history.
    let current = this.root;
    await chmod(current, 0o700);
    for (const part of parent.slice(this.root.length).split(/[\\/]+/).filter(Boolean)) {
      current = join(current, part);
      await chmod(current, 0o700);
    }
    // 0600: file readable only by the service account — recordings are
    // clinical data and must never be world-readable on the host.
    await writeFile(path, bytes, { mode: 0o600 });
  }

  async read(storageKey: string): Promise<Buffer> {
    return readFile(this.pathFor(storageKey));
  }

  stream(storageKey: string): Readable {
    return createReadStream(this.pathFor(storageKey));
  }

  async exists(storageKey: string): Promise<boolean> {
    // Invalid keys must THROW (never be mistaken for a missing file).
    const path = this.pathFor(storageKey);
    try {
      await stat(path);
      return true;
    } catch {
      return false;
    }
  }

  async size(storageKey: string): Promise<number> {
    const s = await stat(this.pathFor(storageKey));
    return s.size;
  }

  async delete(storageKey: string): Promise<void> {
    await rm(this.pathFor(storageKey), { force: true });
  }
}
