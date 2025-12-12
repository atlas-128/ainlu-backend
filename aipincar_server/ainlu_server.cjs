// ainlu_server.cjs
require("dotenv").config(); // 读取 .env 文件
const express = require("express");
const cors = require("cors");
const { createClient } = require("@supabase/supabase-js");
const notificationService = require("./notificationService.cjs");
const axios = require("axios");

const app = express();
const PORT = process.env.PORT || 3000;

// ---------------------------
// 初始化 Supabase 客户端
// ---------------------------
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// 启动通知监控服务 (传入 supabase 实例)
notificationService.startService(supabase);

app.set("trust proxy", true);
app.use(cors());
app.use(express.json());

// ---------------------------
// 工具：IP 地理信息缓存
// ---------------------------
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
// API: 获取访客统计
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

    // 3. 获取独立 IP 数与热度
    const { count } = await supabase.from('visitors').select('*', { count: 'exact', head: true });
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
// API: 发布行程 (POST /api/rides) - 旧版手动发布
// ==========================================
app.post("/api/rides", async (req, res) => {
  try {
    const body = req.body;
    if (!body.idn || !body.from || !body.to || !body.date) {
      return res.status(400).json({ error: "Missing fields" });
    }

    // 格式化美东时间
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
      idnote: body.idnote || "",
      noteid: body.noteid || "",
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

    const { error } = await supabase.from('rides').upsert(rideData);
    if (error) throw error;

    console.log("New ride saved:", rideData.id);
    res.status(201).json({ ok: true });

    // 加入通知队列
    notificationService.enqueueNewRide(supabase, {
      id: rideData.id,
      idn: rideData.idn,
      from: rideData.from_place,
      to: rideData.to_place,
      date: rideData.date,
      time: rideData.time,
      type: rideData.type,
      note2: rideData.note2,
      created_at: rideData.created_at,
    });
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

// ==========================================
// API: 接收 AI 识别的拼车数据并存入数据库 (New)
// POST /api/ainlu_rides
// ==========================================
app.post("/api/ainlu_rides", async (req, res) => {
  try {
    const body = req.body;

    // 1. 简单的校验
    if (!body.origin || !body.destination) {
      return res.status(400).json({ error: "Missing origin or destination" });
    }

    // 2. 构造要写入 Supabase 的数据对象
    // 注意：我们将 Swift 发来的驼峰命名 (origin) 映射到数据库的下划线命名 (from_place)
    const newRide = {
      type: body.type || "unknown",
      from_place: body.origin,
      to_place: body.destination,
      time_str: body.time,        // 暂存为字符串，后续可加逻辑转为标准 datetime
      seats: body.seats || 0,
      contact: body.contact || "",
      original_text: body.originalText || "", // 记录原始文本
      status: "active"
    };

    // 3. 写入 ainlu_rides 表
    const { data, error } = await supabase
      .from('ainlu_rides')
      .insert(newRide)
      .select();

    if (error) {
      console.error("Supabase Write Error:", error);
      throw error;
    }

    console.log("✅ AI Ride Saved:", data);
    res.status(201).json({ ok: true, data: data });

  } catch (err) {
    console.error("Save AI Ride Error:", err);
    res.status(500).json({ error: "Failed to save ride" });
  }
});

// ==========================================
// 启动服务
// ==========================================
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Connected to Supabase Project: ${process.env.SUPABASE_URL}`);
});