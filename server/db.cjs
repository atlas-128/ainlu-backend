"use strict";
const Database = require("better-sqlite3");
const path = require("path");

// 数据库文件路径，建议放在项目根目录
const dbPath = path.join(__dirname, "rides.db");

const db = new Database(dbPath, { verbose: console.log });
// 开启 WAL 模式以提高并发性能
db.pragma("journal_mode = WAL");

module.exports = db;
