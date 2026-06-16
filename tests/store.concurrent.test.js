import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFile, unlink } from 'node:fs/promises';
import { writeJSON, readJSON } from '../server/lib/store.js';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const TEST_FILE = join(tmpdir(), `cms-test-${randomBytes(4).toString('hex')}.json`);

describe('Store — concurrent writes', () => {
  beforeEach(async () => {
    await writeJSON(TEST_FILE, []);
  });

  afterEach(async () => {
    try { await unlink(TEST_FILE); } catch { /* ignore */ }
  });

  it('survives 50 concurrent writes without corruption', async () => {
    const writes = Array.from({ length: 50 }, (_, i) =>
      writeJSON(TEST_FILE, [{ index: i, data: 'x'.repeat(1000) }])
    );
    await Promise.all(writes);

    const final = await readJSON(TEST_FILE);
    expect(final).toBeDefined();
    expect(Array.isArray(final)).toBe(true);
    expect(final[0].index).toBe(49);
  });

  it('readJSON returns [] for non-existent files', async () => {
    const result = await readJSON(join(tmpdir(), `nonexistent-${randomBytes(4).toString('hex')}.json`));
    expect(result).toEqual([]);
  });

  it('writeJSON produces valid JSON that can be read back', async () => {
    const data = [{ id: 'test-1', value: 'hello' }];
    await writeJSON(TEST_FILE, data);
    const result = await readJSON(TEST_FILE);
    expect(result).toEqual(data);
  });
});
