import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { AutoBackup, type BackupConfig, type BackupFile, type BackupSnapshot } from './autoBackup';
const managers: AutoBackup[] = [];
afterEach(() => { managers.forEach(m => m.stop()); managers.length = 0; vi.useRealTimers(); vi.unstubAllGlobals(); });
function setup(config?: BackupConfig) {
  vi.stubGlobal('crypto', webcrypto);
  const stream = { write: vi.fn().mockResolvedValue(undefined), close: vi.fn().mockResolvedValue(undefined), abort: vi.fn().mockResolvedValue(undefined) };
  const file: BackupFile = { name: 'backup.json', queryPermission: vi.fn().mockResolvedValue('granted'), requestPermission: vi.fn().mockResolvedValue('granted'), createWritable: vi.fn().mockResolvedValue(stream) };
  let saved = config;
  const store = { load: vi.fn().mockImplementation(async () => saved), save: vi.fn().mockImplementation(async (value: BackupConfig) => { saved = value; return 'active'; }), clear: vi.fn().mockImplementation(async () => { saved = undefined; }) };
  const read = vi.fn().mockResolvedValue({ version: 3, exportedAt: '2026-11-24', articles: [], annotations: [], knowledge: [], occurrences: [], baskets: [] } satisfies BackupSnapshot);
  const notify = vi.fn(); const manager = new AutoBackup(store, read, notify); managers.push(manager);
  return { manager, stream, file, store, read, notify };
}
it('writes a restorable version-3 JSON and records success only after close', async () => {
  const s = setup(); await s.manager.connect(s.file);
  expect(JSON.parse(s.stream.write.mock.calls[0][0])).toMatchObject({ version: 3, articles: [], baskets: [] });
  expect(s.stream.close).toHaveBeenCalledOnce();
  expect(s.notify.mock.lastCall![0]).toMatchObject({ phase: 'saved', name: 'backup.json' });
  expect(s.store.save.mock.lastCall![0].lastAt).toBeTruthy();
});
it('merges changes, ignores export timestamps, and stops future writes after disabling', async () => {
  const s = setup(); await s.manager.connect(s.file); vi.useFakeTimers();
  s.read.mockResolvedValue({ version: 3, exportedAt: 'new timestamp', articles: [], annotations: [], knowledge: [], occurrences: [], baskets: [] });
  s.manager.changed(); s.manager.changed();
  await vi.advanceTimersByTimeAsync(2000); await s.manager.flush();
  await vi.waitFor(() => expect(s.notify.mock.lastCall![0].phase).toBe('saved'));
  expect(s.stream.write).toHaveBeenCalledTimes(1);
  await s.manager.disable(); s.manager.changed(); await vi.advanceTimersByTimeAsync(3000);
  expect(s.stream.write).toHaveBeenCalledTimes(1); expect(s.store.clear).toHaveBeenCalled();
});
it('does not prompt in the background and allows explicit reauthorization', async () => {
  const s = setup(); vi.mocked(s.file.queryPermission).mockResolvedValue('prompt');
  await s.manager.connect(s.file);
  expect(s.notify.mock.lastCall![0].phase).toBe('permission');
  expect(s.file.requestPermission).not.toHaveBeenCalled(); expect(s.stream.write).not.toHaveBeenCalled();
  vi.mocked(s.file.queryPermission).mockResolvedValue('granted'); await s.manager.retry();
  expect(s.file.requestPermission).toHaveBeenCalledOnce(); expect(s.stream.write).toHaveBeenCalledOnce();
});
it('reports a failed close, aborts the writer, and does not mark success until retry', async () => {
  const s = setup(); s.stream.close.mockRejectedValueOnce(new Error('disk full'));
  await s.manager.connect(s.file); expect(s.notify.mock.lastCall![0].phase).toBe('error');
  expect(s.stream.abort).toHaveBeenCalledOnce(); expect(s.store.save.mock.calls[0][0].lastAt).toBeUndefined();
  await s.manager.retry(); expect(s.notify.mock.lastCall![0].phase).toBe('saved');
});
it('keeps a data change that arrives while writing queued for another snapshot', async () => {
  const s = setup(); let done!: () => void;
  s.stream.write.mockImplementationOnce(() => new Promise<void>(r => { done = r; }));
  const writing = s.manager.connect(s.file);
  await vi.waitFor(() => expect(s.stream.write).toHaveBeenCalledOnce());
  s.manager.changed(); done(); await writing;
  expect(s.notify.mock.lastCall![0].phase).toBe('pending');
});
it('loads an existing connection and cancels pending writes when disposed', async () => {
  const s = setup(); s.store.load.mockResolvedValue({ id: 'active', file: s.file });
  await s.manager.start(); expect(s.notify.mock.lastCall![0].phase).toBe('pending');
  s.manager.stop(); await s.manager.flush(); expect(s.stream.write).not.toHaveBeenCalled();
});
