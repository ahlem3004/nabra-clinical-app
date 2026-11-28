import { chmod, mkdtemp, readFile, rm, stat } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  buildStorageKey,
  LocalAudioStorageAdapter,
} from './audio-storage.adapter.js';

const dirs: string[] = [];

async function makeAdapter(): Promise<{ adapter: LocalAudioStorageAdapter; root: string }> {
  const root = await mkdtemp(join(tmpdir(), 'nabra-audio-test-'));
  dirs.push(root);
  return { adapter: new LocalAudioStorageAdapter(root), root };
}

afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe('buildStorageKey', () => {
  it('builds nabra/<clinic>/<assessment>/<uuid>.wav keys', () => {
    const key = buildStorageKey('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222');
    expect(key).toMatch(/^nabra\/11111111-1111-1111-1111-111111111111\/22222222-2222-2222-2222-222222222222\/[0-9a-f-]{36}\.wav$/);
  });

  it('rejects path traversal segments', () => {
    expect(() => buildStorageKey('../../etc', 'assessment-1')).toThrow();
    expect(() => buildStorageKey('clinic-1', '..\\windows')).toThrow();
    expect(() => buildStorageKey('', 'assessment-1')).toThrow();
    expect(() => buildStorageKey('a/b', 'assessment-1')).toThrow();
  });
});

describe('LocalAudioStorageAdapter', () => {
  it('round-trips bytes with 0600 permissions inside the root', async () => {
    const { adapter, root } = await makeAdapter();
    const key = buildStorageKey('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222');
    const bytes = Buffer.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]);
    await adapter.save(key, bytes);
    const path = join(root, key);
    const read = await readFile(path);
    expect(read).toEqual(bytes);
    expect(await adapter.exists(key)).toBe(true);
    expect(await adapter.size(key)).toBe(bytes.length);
    const mode = (await stat(path)).mode & 0o777;
    expect(mode).toBe(0o600); // clinical data: never world-readable
  });

  it('refuses keys that escape the storage root', async () => {
    const { adapter } = await makeAdapter();
    await expect(adapter.read('nabra/../../etc/passwd')).rejects.toThrow('Invalid storage key');
    await expect(adapter.read('/etc/passwd')).rejects.toThrow('Invalid storage key');
    await expect(adapter.exists('other/secret')).rejects.toThrow('Invalid storage key');
  });

  it('keeps the storage root AND parent directories private (0700)', async () => {
    const { adapter, root } = await makeAdapter();
    // Simulate a repo-checkout directory that was created world-readable.
    const clinic = '33333333-3333-3333-3333-333333333333';
    const assessment = '44444444-4444-4444-4444-444444444444';
    const { mkdir } = await import('fs/promises');
    await mkdir(join(root, 'nabra', clinic, assessment), { recursive: true, mode: 0o755 });
    await chmod(root, 0o755);
    const key = buildStorageKey(clinic, assessment);
    await adapter.save(key, Buffer.from([9, 8, 7]));
    // Root, nabra dir, clinic dir, and assessment dir must ALL be 0700.
    const rootMode = (await stat(root)).mode & 0o777;
    const nabraMode = (await stat(join(root, 'nabra'))).mode & 0o777;
    const clinicMode = (await stat(join(root, 'nabra', clinic))).mode & 0o777;
    const assessmentMode = (await stat(join(root, 'nabra', clinic, assessment))).mode & 0o777;
    expect(rootMode).toBe(0o700);
    expect(nabraMode).toBe(0o700);
    expect(clinicMode).toBe(0o700);
    expect(assessmentMode).toBe(0o700);
  });

  it('creates new directory levels directly as 0700', async () => {
    const { adapter, root } = await makeAdapter();
    const key = buildStorageKey('55555555-5555-5555-5555-555555555555', '66666666-6666-6666-6666-666666666666');
    await adapter.save(key, Buffer.from([1]));
    const dir = join(root, 'nabra', '55555555-5555-5555-5555-555555555555');
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
    expect((await stat(join(dir, '66666666-6666-6666-6666-666666666666'))).mode & 0o777).toBe(0o700);
  });

  it('deletes files and reports existence', async () => {
    const { adapter, root } = await makeAdapter();
    const key = buildStorageKey('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222');
    await adapter.save(key, Buffer.from([1, 2, 3]));
    await adapter.delete(key);
    expect(await adapter.exists(key)).toBe(false);
    // delete is idempotent (force)
    await expect(adapter.delete(key)).resolves.toBeUndefined();
    void root;
  });
});
