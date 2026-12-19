// SQLite 存档模块测试：建库、报告元数据、会话快照存取与覆盖更新。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDb } from '../db.mjs';

const hasSqlite = await (async () => { try { await import('node:sqlite'); return true; } catch { return false; } })();

test('db：报告与会话存档读写', { skip: hasSqlite ? false : '当前 Node 无内置 SQLite' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-db-'));
  const db = await initDb(dir);
  assert.equal(db.enabled, true);
  assert.ok(fs.existsSync(path.join(dir, 'kuaizhen.db')));

  assert.equal(db.saveReport({ id: 'T1', name: '测试企业', secs: 480, asked: 10, guardN: 280, guardHits: 0, llmModel: 'm', files: { pdf: '/files/T1/a.pdf' } }), true);
  const list = db.listReports(10);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '测试企业');
  assert.equal(list[0].guard.hits, 0);
  assert.equal(list[0].files.pdf, '/files/T1/a.pdf');

  assert.equal(db.saveSession('S1', '测试企业', 'asking', { session: { id: 'S1' }, msgs: [{ role: 'agent', text: 'q1' }] }), true);
  const snap = db.loadSession('S1');
  assert.equal(snap.name, '测试企业');
  assert.equal(snap.state.msgs.length, 1);
  db.saveSession('S1', '测试企业', 'done', { session: { id: 'S1' }, msgs: [1, 2, 3] });
  assert.equal(db.loadSession('S1').phase, 'done');
  assert.equal(db.loadSession('S1').state.msgs.length, 3);
  assert.equal(db.loadSession('NOPE'), null);
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('db：旧版 Node 降级为仅文件模式', async () => {
  // 模拟不可用路径：传一个不存在的目录让建库失败，接口应安全返回 false/null/[]
  const db = await initDb(path.join(os.tmpdir(), 'kz-db-missing-' + Date.now(), 'no', 'such'));
  if (!db.enabled) {
    assert.equal(db.saveReport({ id: 'X' }), false);
    assert.equal(db.saveSession('X', '', '', {}), false);
    assert.equal(db.loadSession('X'), null);
    assert.deepEqual(db.listReports(), []);
  }
  db.close();
});
