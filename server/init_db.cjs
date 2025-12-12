const db = require("./db.cjs");

console.log("正在初始化数据库表结构...");

// 1. global_stats 表
db.prepare(`
  CREATE TABLE IF NOT EXISTS global_stats (
    key TEXT PRIMARY KEY,
    value INTEGER
  )
`).run();
// 初始化 views 计数
db.prepare("INSERT OR IGNORE INTO global_stats (key, value) VALUES ('views', 0)").run();

// 2. notification_history 表
db.prepare(`
  CREATE TABLE IF NOT EXISTS notification_history (
    ride_id INTEGER,
    trigger_type TEXT,
    sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (ride_id, trigger_type)
  )
`).run();

// 3. notification_queue 表
db.prepare(`
  CREATE TABLE IF NOT EXISTS notification_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT,
    payload TEXT,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`).run();

// 4. rides 表 (核心表)
db.prepare(`
  CREATE TABLE IF NOT EXISTS rides (
    id INTEGER PRIMARY KEY,
    idn TEXT NOT NULL,
    idnote TEXT,
    noteid TEXT,
    from_place TEXT NOT NULL,
    to_place TEXT NOT NULL,
    date TEXT NOT NULL,
    time TEXT,
    seats INTEGER NOT NULL DEFAULT 1,
    price TEXT,
    note2 TEXT,
    type TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    is_archived INTEGER DEFAULT 0
  )
`).run();

// 5. visitors 表 (用于访客统计)
db.prepare(`
  CREATE TABLE IF NOT EXISTS visitors (
    ip TEXT PRIMARY KEY,
    country TEXT,
    region TEXT,
    city TEXT,
    isp TEXT,
    org TEXT,
    lat REAL,
    lon REAL,
    timezone TEXT,
    zip TEXT,
    query_at TEXT,
    created_at TEXT,
    last_seen TEXT,
    visit_count INTEGER DEFAULT 0
  )
`).run();

// 6. 创建索引 (根据截图)
try {
  db.prepare("CREATE INDEX IF NOT EXISTS idx_rides_date_time ON rides(date, time)").run();
  db.prepare("CREATE INDEX IF NOT EXISTS idx_rides_date_type_from_to ON rides(date, type, from_place, to_place)").run();
} catch (e) {
  console.log("索引可能已存在");
}

console.log("数据库初始化完成！文件位于 rides.db");
