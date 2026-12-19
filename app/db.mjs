// 本机 SQLite 存档：报告元数据 + 问诊会话快照（刷新后可继续）。
// 用 Node 22.5+ 内置的 node:sqlite，零第三方依赖；旧版 Node 自动降级为“仅文件”模式，功能不受影响。
import path from 'node:path';

export async function initDb(dataDir) {
  let db = null;
  try {
    const { DatabaseSync } = await import('node:sqlite');
    db = new DatabaseSync(path.join(dataDir, 'kuaizhen.db'));
    db.exec(`
      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL,
        secs INTEGER NOT NULL DEFAULT 0, asked INTEGER NOT NULL DEFAULT 0,
        guard_n INTEGER NOT NULL DEFAULT 0, guard_hits INTEGER NOT NULL DEFAULT 0,
        llm_model TEXT NOT NULL DEFAULT '', files TEXT NOT NULL DEFAULT '{}'
      );
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', phase TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL, state TEXT NOT NULL
      );
    `);
  } catch { db = null; }

  const enabled = !!db;
  return {
    enabled,
    file: enabled ? path.join(dataDir, 'kuaizhen.db') : '',
    saveReport(r) {
      if (!db) return false;
      try {
        db.prepare(`INSERT INTO reports (id,name,created_at,secs,asked,guard_n,guard_hits,llm_model,files)
          VALUES (?,?,?,?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET name=excluded.name, created_at=excluded.created_at, secs=excluded.secs,
            asked=excluded.asked, guard_n=excluded.guard_n, guard_hits=excluded.guard_hits,
            llm_model=excluded.llm_model, files=excluded.files`)
          .run(r.id, r.name || '', r.createdAt || Date.now(), r.secs || 0, r.asked || 0,
            r.guardN || 0, r.guardHits || 0, r.llmModel || '', JSON.stringify(r.files || {}));
        return true;
      } catch { return false; }
    },
    saveSession(id, name, phase, state) {
      if (!db) return false;
      try {
        db.prepare(`INSERT INTO sessions (id,name,phase,updated_at,state) VALUES (?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET name=excluded.name, phase=excluded.phase,
            updated_at=excluded.updated_at, state=excluded.state`)
          .run(id, name || '', phase || '', Date.now(), JSON.stringify(state));
        return true;
      } catch { return false; }
    },
    loadSession(id) {
      if (!db) return null;
      try {
        const row = db.prepare('SELECT id,name,phase,updated_at,state FROM sessions WHERE id=?').get(id);
        if (!row) return null;
        return { id: row.id, name: row.name, phase: row.phase, updatedAt: row.updated_at, state: JSON.parse(row.state) };
      } catch { return null; }
    },
    listReports(limit = 50) {
      if (!db) return [];
      try {
        return db.prepare('SELECT id,name,created_at,secs,asked,guard_n,guard_hits,llm_model,files FROM reports ORDER BY created_at DESC LIMIT ?')
          .all(Math.max(1, Math.min(200, limit)))
          .map(r => ({ id: r.id, name: r.name, createdAt: r.created_at, secs: r.secs, asked: r.asked,
            guard: { n: r.guard_n, hits: r.guard_hits }, llmModel: r.llm_model, files: JSON.parse(r.files) }));
      } catch { return []; }
    },
    close() { try { db && db.close(); } catch {} }
  };
}
