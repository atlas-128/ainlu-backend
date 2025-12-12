// monitor.cjs
// 专门嗅探网站是否活着的模块
const axios = require("axios");

const TARGET_URL = "http://www.pincarpool.com"; // 或者 http://localhost:3000
const CHECK_INTERVAL = 60 * 1000; // 每分钟
const PUSHOVER_USER = "utavm97vtvp11wk41db4ccrgtc6v71";
const PUSHOVER_TOKEN = "awqptfjxgxmhc7bx61h7xyiub9c3ez";

// 状态追踪
let isDown = false; 

async function sendAlert(title, message, priority = 0) {
  try {
    await axios.post("https://api.pushover.net/1/messages.json", {
      token: PUSHOVER_TOKEN,
      user: PUSHOVER_USER,
      title: title,
      message: message,
      priority: priority, // 1 = 高优先级
      sound: priority === 1 ? "siren" : "pushover", // 挂了用警报声
    });
  } catch (e) { console.error("Monitor Push Error"); }
}

async function checkSite() {
  const now = new Date().toLocaleTimeString();
  try {
    // 尝试访问，超时设置为 10秒
    await axios.get(TARGET_URL, { timeout: 10000 });
    
    if (isDown) {
      // 之前是挂的，现在好了 -> 发送“恢复通知”
      console.log(`[${now}] ✅ Site is back online!`);
      sendAlert("✅ 网站恢复正常", `pincarpool.com 能够访问了。\n时间: ${now}`, 0);
      isDown = false;
    } else {
      console.log(`[${now}] ✅ Site is alive.`);
      // 正常状态下，不要每分钟发 Pushover，否则额度不够。
      // 如果你非要每分钟发，解开下面这行：
      // sendAlert("🟢 保活报告", "网站正常访问中", -1); // -1 是静默消息
    }

  } catch (error) {
    console.error(`[${now}] ❌ Site DOWN! ${error.message}`);
    
    // 如果之前是好的，现在挂了 -> 马上报警
    // 或者持续报警（视需求而定，这里只报一次状态切换，防止手机炸了）
    if (!isDown) {
      sendAlert("🆘 网站挂了！", `无法访问 pincarpool.com\n错误: ${error.message}\n速查！`, 1);
      isDown = true;
    }
  }
}

console.log("Starting Monitor Service...");
// 立即检查一次
checkSite();
// 定时检查
setInterval(checkSite, CHECK_INTERVAL);