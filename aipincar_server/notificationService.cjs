// notificationService.cjs
const axios = require("axios");
const cron = require("node-cron");
const { DateTime } = require("luxon");

const PUSHOVER_CONFIG = {
  userKey: "utavm97vtvp11wk41db4ccrgtc6v71",
  appToken: "awqptfjxgxmhc7bx61h7xyiub9c3ez",
  url: "https://api.pushover.net/1/messages.json",
};

// 推送函数
async function sendPushover(title, message, url = "") {
  try {
    await axios.post(PUSHOVER_CONFIG.url, {
      token: PUSHOVER_CONFIG.appToken,
      user: PUSHOVER_CONFIG.userKey,
      title: title,
      message: message,
      url: url,
      sound: "cashregister",
    });
    console.log(`[Pushover] Sent: ${title}`);
    return true;
  } catch (error) {
    console.error(`[Pushover] Failed: ${error.message}`);
    return false;
  }
}

// 时间格式化工具
function formatFancyTimeNoYear(dateStr, timeStr) {
  if (!dateStr) return "";
  const dateObj = new Date(dateStr.replace(/-/g, "/"));
  const month = dateObj.getMonth() + 1;
  const day = dateObj.getDate();
  const weekDay = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][dateObj.getDay()];
  
  let resultTime = "";
  if (timeStr) {
    const [h, m] = timeStr.split(":").map(Number);
    const suffix = h < 13 ? "Am" : "";
    resultTime = `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}${suffix}`;
  }
  return `${month}月${day}号${weekDay}${resultTime}`;
}

// -----------------------------------------------------
// 1. 队列工作者 (处理新发布的通知)
// -----------------------------------------------------
function startQueueWorker(supabase) {
  setInterval(async () => {
    // 异步查询 pending 任务
    const { data: tasks } = await supabase
      .from('notification_queue')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: true })
      .limit(5);

    if (!tasks || tasks.length === 0) return;

    for (const task of tasks) {
      try {
        const data = JSON.parse(task.payload);
        let title = "";
        let msg = "";

        if (task.type === "new_ride") {
           const typeText = data.type === "passenger" ? "[人找车]" : "[车找人]";
           const rideTimeFancy = formatFancyTimeNoYear(data.date, data.time);
           title = `🆕${typeText}${rideTimeFancy}`;
           msg = `ID: ${data.idn}\n从:${data.from}~:~到:${data.to}\n备注:${data.note2}`;
        }

        const success = await sendPushover(title, msg, "http://pincarpool.com");
        
        // 更新状态
        await supabase
          .from('notification_queue')
          .update({ status: success ? 'done' : 'failed' })
          .eq('id', task.id);

      } catch (err) {
        console.error("Queue Task Error:", err);
        await supabase.from('notification_queue').update({ status: 'failed' }).eq('id', task.id);
      }
    }
  }, 5000);
}

// -----------------------------------------------------
// 2. 定时调度工作者 (处理发车前提醒 & 自动归档)
// -----------------------------------------------------
function startScheduleWorker(supabase) {
  // 每分钟执行一次
  cron.schedule("* * * * *", async () => {
    const now = DateTime.now().setZone("America/New_York");

    // 获取所有未归档行程
    const { data: rides, error } = await supabase
      .from('rides')
      .select('*')
      .or('is_archived.eq.0,is_archived.is.null');

    if (error || !rides) return;

    for (const ride of rides) {
      if (!ride.date) continue;
      const timeStr = (ride.time && ride.time.length >= 4) ? ride.time : "00:00";
      const rideDateTime = DateTime.fromISO(`${ride.date}T${timeStr}`, { zone: "America/New_York" });

      if (!rideDateTime.isValid) continue;

      const diffSec = Math.floor(rideDateTime.diff(now, "seconds").seconds);

      // --- 自动归档逻辑 ---
      if (diffSec < 0) {
        const pastSec = Math.abs(diffSec);
        if (pastSec >= 86400 && pastSec <= 90000) { // 24小时后
           console.log(`[Archive] Archiving ride ${ride.id}`);
           await supabase.from('rides').update({ is_archived: 1 }).eq('id', ride.id);
        }
        continue;
      }

      // --- 提醒逻辑 ---
      let triggerType = null;
      let titlePrefix = "";
      
      if (diffSec === 259200) { triggerType = "T_minus_72h"; titlePrefix = "72小时后"; }
      else if (diffSec === 172800) { triggerType = "T_minus_48h"; titlePrefix = "48小时后"; }
      else if (diffSec === 86400) { triggerType = "T_minus_24h"; titlePrefix = "24小时后"; }
      else if (diffSec === 14400) { triggerType = "T_minus_4h"; titlePrefix = "4小时后"; }
      else if (diffSec === 3600) { triggerType = "T_minus_1h"; titlePrefix = "1小时后"; }
      else if (diffSec === 600) { triggerType = "T_minus_10min"; titlePrefix = "10分钟后"; }

      if (triggerType) {
        const rideTimeFancy = formatFancyTimeNoYear(ride.date, ride.time);
        const title = `由${ride.idn}发起的⏰行程, _${titlePrefix}于 ${rideTimeFancy}点火发车!`;
        
        // 检查历史避免重复发送
        const { data: history } = await supabase
          .from('notification_history')
          .select('ride_id')
          .eq('ride_id', ride.id)
          .eq('trigger_type', triggerType)
          .single();

        if (!history) {
           const success = await sendPushover(title, `路线: ${ride.from_place} -> ${ride.to_place}`);
           if (success) {
             await supabase.from('notification_history').insert({ ride_id: ride.id, trigger_type: triggerType });
           }
        }
      }
    }
  });
}

// -----------------------------------------------------
// 入口函数
// -----------------------------------------------------
async function enqueueNewRide(supabase, rideData) {
  try {
    await supabase.from('notification_queue').insert({
      type: "new_ride",
      payload: JSON.stringify(rideData)
    });
  } catch (e) { console.error("Enqueue error:", e); }
}

function startService(supabase) {
  startQueueWorker(supabase);
  startScheduleWorker(supabase);
  console.log(">>> Supabase 通知服务监控已启动");
}

module.exports = { startService, enqueueNewRide };
