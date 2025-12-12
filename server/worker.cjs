// worker.cjs
// 这是一个独立的进程，专门负责扫描数据库和发送通知
require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const axios = require("axios");
const { DateTime } = require("luxon");

// --- 配置 ---
const PUSHOVER_USER = "gvt2ga4ekhi6r6cg96drdus1uv2ifm"; //utavm97vtvp11wk41db4ccrgtc6v71";
const PUSHOVER_TOKEN = "awqptfjxgxmhc7bx61h7xyiub9c3ez";

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

console.log(">>> Worker Module (Ride Reminder) Started...");

// 发送工具
async function sendPushover(title, message, url = "") {
  try {
    await axios.post("https://api.pushover.net/1/messages.json", {
      token: PUSHOVER_TOKEN,
      user: PUSHOVER_USER,
      title: title,
      message: message,
      url: url,
      sound: "cashregister", // 提醒的声音
    });
    console.log(`[Sent] ${title}`);
    return true;
  } catch (error) {
    console.error(`[Push Fail] ${error.message}`);
    return false;
  }
}

function formatFancyTime(dateStr, timeStr) {
  // 简单的时间格式化
  return `${dateStr} ${timeStr}`;
}

// -----------------------------------------------------
// 任务 1: 处理新发布的行程通知 (每1秒、或5秒检查一次)
// -----------------------------------------------------
setInterval(async () => {
  const { data: tasks } = await supabase
    .from('notification_queue')
    .select('*')
    .eq('status', 'pending')
    .limit(1);//5);

  if (tasks && tasks.length > 0) {
    for (const task of tasks) {
      try {
        const d = JSON.parse(task.payload);
        const title = `🆕 新行程: ${d.from} -> ${d.to}`;
        const msg = `时间: ${d.date} ${d.time}\n联系: ${d.idn}\n备注: ${d.note2}`;
        
        await sendPushover(title, msg, "http://pincarpool.com");
        await supabase.from('notification_queue').update({ status: 'done' }).eq('id', task.id);
      } catch (e) {
        await supabase.from('notification_queue').update({ status: 'failed' }).eq('id', task.id);
      }
    }
  }
}, 5000);

// -----------------------------------------------------
// 任务 2: 扫描即将发车的行程 (每1分钟检查一次)
// -----------------------------------------------------
setInterval(async () => {
  const now = DateTime.now().setZone("America/New_York");
  
  // 获取未归档的行程
  const { data: rides } = await supabase
    .from('rides')
    .select('*')
    .or('is_archived.eq.0,is_archived.is.null');

  if (!rides) return;

  for (const ride of rides) {
    if (!ride.date) continue;
    const timeStr = (ride.time && ride.time.length >= 4) ? ride.time : "00:00";
    const rideTime = DateTime.fromISO(`${ride.date}T${timeStr}`, { zone: "America/New_York" });
    
    if (!rideTime.isValid) continue;

    // 计算差值（秒）
    const diffSec = rideTime.diff(now, "seconds").seconds;

    // 1. 自动归档 (过期24小时)
    if (diffSec < -86400) { 
        // 标记为归档，不用发通知
        await supabase.from('rides').update({ is_archived: 1 }).eq('id', ride.id);
        continue;
    }

    // 2. 发送提醒
    // 为了防止定时器误差，我们使用一个区间范围 (比如前后35秒内都算)
    // 你的要求: 48h, 24h, 4h, 1h, 10m
    
    let type = null;
    let label = "";

    const check = (targetSec, code, text) => {
        // 如果 diffSec 在 [target - 35, target + 35] 之间，说明刚好踩点
        if (Math.abs(diffSec - targetSec) < 35) {
            type = code;
            label = text;
        }
    };

    check(172800, "T_minus_48h", "48小时后");
    check(86400,  "T_minus_24h", "24小时后");
    check(14400,  "T_minus_4h",  "4小时后");
    check(3600,   "T_minus_1h",  "1小时后");
    check(600,    "T_minus_10m", "10分钟后");
    // check(60,     "T_minus_1m",  "1分钟后"); // 暂不开启

    if (type) {
        // 检查数据库，防止重复发送 (notification_history 表)
        const { data: history } = await supabase
            .from('notification_history')
            .select('*')
            .eq('ride_id', ride.id)
            .eq('trigger_type', type)
            .single();
        
        if (!history) {
            const success = await sendPushover(
                `⏰ 行程提醒: ${label}出发`,
                `ID: ${ride.idn}\n路线: ${ride.from_place} -> ${ride.to_place}\n时间: ${ride.time}`
            );
            if (success) {
                // 记录已发送
                await supabase.from('notification_history').insert({
                    ride_id: ride.id, 
                    trigger_type: type 
                });
            }
        }
    }
  }
}, 60 * 1000); // 每分钟执行一次