import { writeFile, readFile, rename, mkdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { dirname } from 'node:path';
import { existsSync } from 'node:fs';

// 串行化写链：所有写操作排队执行
let writeChain = Promise.resolve();

export class StoreError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'StoreError';
    this.cause = cause;
  }
}

/**
 * 读取 JSON 文件，文件不存在时返回空数组
 */
export async function readJSON(file) {
  try {
    const raw = await readFile(file, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return []; // 首次启动，文件尚不存在
    }
    if (err instanceof SyntaxError) {
      throw new StoreError(`JSON parse error in ${file}: ${err.message}`, err);
    }
    throw new StoreError(`Failed to read ${file}: ${err.message}`, err);
  }
}

/**
 * 原子写入 JSON 文件（临时文件 + rename）
 */
export function writeJSON(file, data) {
  writeChain = writeChain.then(() => writeAtomic(file, data));
  return writeChain;
}

async function writeAtomic(file, data) {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await rename(tmp, file);
  } catch (err) {
    // 尝试清理临时文件
    try { await writeFile(tmp, ''); } catch { /* ignore cleanup error */ }
    throw new StoreError(`Failed to write ${file}: ${err.message}`, err);
  }
}
