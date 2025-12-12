// newServer.cjs
// 解耦合后的主后端程序：只负责 API 响应 + 写入任务队列
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { createClient } = require("@supabase/supabase-js");
const axios = require("axios");

const app = express();
const PORT = process.env.PORT || 3000;

// --- 配置 Pushover (用于后端自检报警) ---
const PUSHOVER_USER = "utavm97vtvp11wk41db4ccrgtc6v71";
const PUSHOVER_TOKEN = "awqptfjxgxmhc7bx61h7xyiub9c3ez";

// --- 初始化 Supabase ---
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

app.set("trust proxy", true);
app.use(cors());
app.use(express.json());

// ==========================================
// 1. 简易的后端保活逻辑 (替代原模块二)
// ==========================================
async function sendSystemAlert(title, message) {
  try {
    await axios.post("https://api.pushover.net/1/messages.json", {
      token: PUSHOVER_TOKEN,
      user: PUSHOVER_USER,
      title: title,
      message: message,
      sound: "magic",
    });
  } catch (e) {
    console.error("Pushover Error:", e.message);
  }
}

// 启动时发送一次报告
sendSystemAlert("🚀 API Server Started", `newServer.cjs 已启动\n端口: ${PORT}`);

// 每 60 分钟仅仅在控制台打个卡，不发 Pushover 节省额度
setInterval(() => {
  const now = new Date().toLocaleString("en-US", { timeZone: "America/New_York" });
  console.log(`[Heartbeat] Server is running at ${now}`);
  // 如果你需要每小时确认它活着，可以解开下面这行，但注意月额度：
  // sendSystemAlert("🟢 Server Alive", `Server is running at ${now}`);
}, 60 * 60 * 1000);


// ==========================================
// 2. 工具函数：IP 地理信息 (保留原有逻辑)
// ==========================================
const geoCache = new Map();

function getEmptyLocation() {
  return {
    country: "Unknown", region: "Unknown", city: "Unknown",
    isp: "", org: "", lat: null, lon: null, timezone: "", zip: "",
  };
}

async function lookupGeo(ip) {
  if (!ip || ip === "Unknown") return getEmptyLocation();
  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  try {
    const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,message,country,regionName,city,isp,org,lat,lon,timezone,zip`;
    const resp = await axios.get(url, { timeout: 2500 });
    const loc = getEmptyLocation();
    
    if (resp.data && resp.data.status === "success") {
      loc.country = resp.data.country || "Unknown";
      loc.region = resp.data.regionName || "Unknown";
      loc.city = resp.data.city || "Unknown";
      loc.isp = resp.data.isp || "";
      loc.org = resp.data.org || "";
      loc.lat = resp.data.lat || null;
      loc.lon = resp.data.lon || null;
      loc.timezone = resp.data.timezone || "";
      loc.zip = resp.data.zip || "";
    }
    geoCache.set(ip, { expiresAt: Date.now() + 24 * 60 * 60 * 1000, data: loc });
    return loc;
  } catch (e) {
    return getEmptyLocation();
  }
}

function getClientIp(req) {
  let ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || "";
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  return ip || "Unknown";
}

// ==========================================
// API: 获取访客统计 (GET /api/visit)
// ==========================================
app.get("/api/visit", async (req, res) => {
  try {
    const clientIp = getClientIp(req);
    const nowIso = new Date().toISOString();

    // 1. 增加总浏览量
    let { data: viewsData } = await supabase.from('global_stats').select('value').eq('key', 'views').single();
    let currentViews = viewsData ? viewsData.value : 0;
    await supabase.from('global_stats').upsert({ key: 'views', value: currentViews + 1 });

    // 2. 处理访客记录
    let { data: existingVisitor } = await supabase.from('visitors').select('*').eq('ip', clientIp).single();
    let locationData = getEmptyLocation();

    if (!existingVisitor) {
      locationData = await lookupGeo(clientIp);
      await supabase.from('visitors').insert({
        ip: clientIp,
        ...locationData,
        query_at: nowIso,
        created_at: nowIso,
        last_seen: nowIso,
        visit_count: 1
      });
    } else {
      locationData = { ...existingVisitor };
      await supabase.from('visitors').update({
        visit_count: (existingVisitor.visit_count || 0) + 1,
        last_seen: nowIso
      }).eq('ip', clientIp);
    }

    // 3. 获取独立 IP 数
    const { count } = await supabase.from('visitors').select('*', { count: 'exact', head: true });
    
    // 计算热度 (前端显示的特效)
    const uniqueIpCount = count || 0;
    const oddNumbers = [1, 3, 5, 7, 9, 11];
    const randomOdd = oddNumbers[Math.floor(Math.random() * oddNumbers.length)];

    res.json({
      ip: clientIp,
      location: locationData,
      totalViews: currentViews + 1,
      uniqueIpCount,
      heatScore: uniqueIpCount * randomOdd,
    });
  } catch (err) {
    console.error("Visit API Error:", err);
    res.json({ error: "Visit stat failed", totalViews: 0 });
  }
});

// ==========================================
// API: 获取行程 (GET /api/rides)
// ==========================================
app.get("/api/rides", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('rides')
      .select('*')
      .or('is_archived.eq.0,is_archived.is.null') // 筛选未归档
      .order('date', { ascending: true })
      .order('time', { ascending: true })
      .order('id', { ascending: false });

    if (error) throw error;
    res.json(data);
  } catch (err) {
    console.error("Fetch rides error:", err);
    res.status(500).json({ error: "Failed to fetch rides" });
  }
});

// ==========================================
// API: 发布行程 (POST /api/rides)
// ==========================================
app.post("/api/rides", async (req, res) => {
  try {
    const body = req.body;
    // 基础校验
    if (!body.idn || !body.from || !body.to || !body.date) {
      return res.status(400).json({ error: "Missing fields" });
    }

    // 格式化创建时间
    const now = new Date();
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    const parts = formatter.formatToParts(now);
    const getPart = (type) => parts.find((p) => p.type === type).value;
    const formattedCreatedAt = `${getPart("year")}-${getPart("month")}-${getPart("day")} ${getPart("hour")}:${getPart("minute")}:${getPart("second")}`;

    const rideData = {
      id: body.id ?? Date.now(),
      idn: body.idn,
      from_place: body.from,
      to_place: body.to,
      date: body.date,
      time: body.time || "",
      seats: body.seats ?? 1,
      price: body.price || "",
      note2: body.note2 || "",
      type: body.type || "driver",
      created_at: formattedCreatedAt,
      is_archived: 0
    };

    // 1. 存入 Rides 表 (核心业务)
    const { error } = await supabase.from('rides').upsert(rideData);
    if (error) throw error;

    console.log("New ride saved:", rideData.id);

    // 2. 存入 Notification Queue 表 (任务队列)
    // --- 这里是解耦合的关键：我们不直接发 Pushover，而是写数据库 ---
    const { error: queueError } = await supabase.from('notification_queue').insert({
      type: "new_ride",
      payload: JSON.stringify(rideData), // 把整个行程数据转成字符串存进去
      status: "pending" // 标记为待处理
    });
    
    if (queueError) {
      console.error("Warning: Failed to enqueue notification", queueError);
      // 注意：即使通知队列写入失败，行程本身已经保存成功，所以我们依然返回 201
    } else {
      console.log("Notification enqueued for worker.");
    }

    res.status(201).json({ ok: true });

  } catch (err) {
    console.error("Save ride error:", err);
    res.status(500).json({ error: "Failed to save ride" });
  }
});

// ==========================================
// API: 删除行程 (DELETE /api/rides/:id)
// ==========================================
app.delete("/api/rides/:id", async (req, res) => {
  try {
    const id = req.params.id;
    // 软删除：标记为归档
    const { error } = await supabase
      .from('rides')
      .update({ is_archived: 1 })
      .eq('id', id);

    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error("Delete ride error:", err);
    res.status(500).json({ error: "Failed to delete ride" });
  }
});

// 启动服务器
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Connected to Supabase Project: ${process.env.SUPABASE_URL}`);
});