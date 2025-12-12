// src/App.jsx
import { useState, useEffect, useMemo } from "react";
import "./App.css";

// 注意：请确保 API 地址正确
const API_BASE = "https://pincarpool.com"; 

export default function App() {
  // 表单字段的状态
  const [idn, setIdn] = useState("");
  // ✅ 已删除 noteid 和 idnote 的 state
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [seats, setSeats] = useState(4);
  const [price, setPrice] = useState("");
  const [note2, setNote2] = useState("");

  // 车找人 / 人找车
  const [rideType, setRideType] = useState("driver");

  // 拼车列表（来自服务器）
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // 排序方式 & 筛选方式
  const [sortMode, setSortMode] = useState("byDepartTime");
  const [filterMode, setFilterMode] = useState("all");

  // 访问者信息 / 统计信息
  const [visitInfo, setVisitInfo] = useState(null);
  const [visitLoading, setVisitLoading] = useState(true);

  // 设置浏览器标题
  useEffect(() => {
    document.title = "拼车车 · pinCarpooL · 实时拼车信息";
  }, []);

  // 获取访问统计
  useEffect(() => {
    async function fetchVisit() {
      try {
        setVisitLoading(true);
        const res = await fetch(`${API_BASE}/api/visit`);
        const data = await res.json();
        setVisitInfo(data);
      } catch (e) {
        console.error("fetch /api/visit failed:", e);
        setVisitInfo(null);
      } finally {
        setVisitLoading(false);
      }
    }
    fetchVisit();
  }, []);

  // 获取已有的拼车信息
  useEffect(() => {
    async function fetchRides() {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch(`${API_BASE}/api/rides`);
        if (!res.ok) {
          throw new Error("Failed to fetch rides");
        }
        const data = await res.json();
        setRides(data);
      } catch (err) {
        console.error(err);
        setError("加载拼车信息失败，请稍后再试");
      } finally {
        setLoading(false);
      }
    }
    fetchRides();
  }, []);

  // 提交表单
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!idn || !from || !to || !date) {
      alert("您的识别ID、出发地、目的地、日期…… 都要填一下为好～");
      return;
    }

    // ✅ 构建新数据对象：
    // 1. 删除了 idnote 和 noteid
    // 2. 将 from/to 映射为 from_place/to_place，以便前端立刻显示正确
    const newRide = {
      id: Date.now(),
      idn,
      from_place: from, // 关键修正：为了列表显示，这里用 DB 字段名
      to_place: to,     // 关键修正：为了列表显示，这里用 DB 字段名
      date,
      time,
      seats,
      price,
      note2,
      type: rideType,
    };

    // 乐观更新（立即显示在界面上）
    setRides((prev) => [newRide, ...prev]);

    // 发请求保存到服务器
    // 注意：后端接口接收 { from: ..., to: ... } 然后存入 from_place/to_place
    // 所以这里 body 还是传原始的 from 和 to 比较符合后端逻辑，
    // 或者我们直接传 newRide，但后端需要只取 body.from。
    // 为了保险起见，我们按照后端 newserver.cjs 的要求构造 body：
    const payload = {
        ...newRide,
        from: from, // 后端读取的是 body.from
        to: to      // 后端读取的是 body.to
    };

    try {
      const res = await fetch(`${API_BASE}/api/rides`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error("Failed to save ride");
      }
    } catch (err) {
      console.error(err);
      alert("保存到服务器失败，请检查 server 是否在运行");
    }

    // 清空表单
    setTime("");
    // 其他字段根据需求选择是否清空，这里保留原逻辑
  };

  // 删除一条行程
  const handleDelete = async (id) => {
    // 先在前端删掉
    setRides((prev) => prev.filter((ride) => ride.id !== id));

    // 再通知服务器删除
    try {
      const res = await fetch(`${API_BASE}/api/rides/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        throw new Error("Failed to delete ride");
      }
    } catch (err) {
      console.error(err);
      alert("从服务器删除失败，请检查 server 是否在运行");
    }
  };

  // 辅助显示函数
  const renderTypeLabel = (type) => {
    if (type === "passenger") return "人找车";
    return "车找人";
  };

  const getTypeClass = (type) => {
    if (type === "passenger") return "ride-type-badge passenger";
    return "ride-type-badge driver";
  };

  const formatTimeDisplay = (timeStr) => {
    if (!timeStr) return "";
    const [hStr, mStr] = timeStr.split(":");
    const h = Number(hStr);
    if (Number.isNaN(h)) return timeStr;
    const base = `${hStr}:${mStr ?? "00"}`;
    if (h < 12) return `${base}Am`;
    return base;
  };

  const formatDateDisplay = (dateStr) => {
    if (!dateStr) return "";
    const [y, m, d] = dateStr.split("-");
    const dateObj = new Date(Number(y), Number(m) - 1, Number(d));
    const weekNames = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    const week = weekNames[dateObj.getDay()];
    const monthDay = `${Number(m)}月${Number(d)}号`;
    return `${monthDay}${week}`;
  };

  const formatNowDisplay02 = () => {
    const now = new Date();
    const yy = now.getFullYear() % 100;
    const month = now.getMonth() + 1;
    const day = now.getDate();
    const h = now.getHours();
    const m = now.getMinutes();
    const hh = String(h).padStart(2, "0");
    const mm = String(m).padStart(2, "0");
    const timePart = h < 12 ? `${hh}:${mm}Am` : `${hh}:${mm}`;
    return `${yy}年${month}月${day}_${timePart}`;
  };

  const getRideDateObj = (ride) => {
    if (!ride.date) return null;
    const [y, m, d] = ride.date.split("-").map(Number);
    if (!y || !m || !d) return null;
    let hh = 0;
    let mm = 0;
    if (ride.time) {
      const parts = ride.time.split(":").map(Number);
      hh = parts[0] ?? 0;
      mm = parts[1] ?? 0;
    }
    return new Date(y, m - 1, d, hh, mm);
  };

  // 筛选与排序逻辑
  const visibleRides = useMemo(() => {
    let list = [...rides];
    const now = new Date();

    // 1. 筛选
    list = list.filter((ride) => {
      const rideDate = getRideDateObj(ride);
      const todayOnlyDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const diffMs = rideDate ? now - rideDate : null;
      const dayMs = 24 * 60 * 60 * 1000;

      switch (filterMode) {
        case "onlyPassenger": return ride.type === "passenger";
        case "onlyDriver": return ride.type !== "passenger";
        case "mixedStillFinding": return true;
        case "notExpired":
          if (!rideDate) return true;
          return rideDate >= todayOnlyDate;
        case "within1Month":
          if (!rideDate) return true;
          return diffMs !== null && diffMs <= 30 * dayMs && diffMs >= -1 * dayMs;
        case "within2Months":
            if (!rideDate) return true;
            return diffMs !== null && diffMs <= 60 * dayMs && diffMs >= -1 * dayMs;
        case "within3Months":
            if (!rideDate) return true;
            return diffMs !== null && diffMs <= 90 * dayMs && diffMs >= -1 * dayMs;
        case "within6Months":
            if (!rideDate) return true;
            return diffMs !== null && diffMs <= 180 * dayMs && diffMs >= -1 * dayMs;
        case "otherInfo": return ride.note2 && ride.note2.includes("非拼车");
        case "all":
        default: return true;
      }
    });

    // 2. 排序
    list.sort((a, b) => {
      const da = getRideDateObj(a);
      const db = getRideDateObj(b);

      switch (sortMode) {
        case "byDepartTime":
          if (da && db && da.getTime() !== db.getTime()) {
            return da.getTime() - db.getTime();
          }
          return b.id - a.id;
        case "byFromCity":
          // 注意：这里也要改成 from_place，防止排序失效（如果之前没显示，排序可能也有问题）
          // 但为了兼容乐观更新的 from，我们做个回退
          const fa = (a.from_place || a.from || "").toLowerCase();
          const fb = (b.from_place || b.from || "").toLowerCase();
          if (fa < fb) return -1;
          if (fa > fb) return 1;
          return b.id - a.id;
        case "byToCity":
          const ta = (a.to_place || a.to || "").toLowerCase();
          const tb = (b.to_place || b.to || "").toLowerCase();
          if (ta < tb) return -1;
          if (ta > tb) return 1;
          return b.id - a.id;
        case "byPostTime":
        default:
          return b.id - a.id;
      }
    });

    return list;
  }, [rides, sortMode, filterMode]);

  const renderVisitorLine = () => {
    if (visitLoading) return "正在识别您的网络信息...";
    if (!visitInfo) return "无法获取访客信息（请检查后端 /api/visit 是否可访问）";
    const ip = visitInfo.ip || "Unknown";
    const loc = visitInfo.location || {};
    return `你好，IP地址为：${ip}，来自 ${loc.country || "?"} · ${loc.region || "?"} · ${loc.city || "?"} 的朋友 ${(loc.isp ? `（ISP：${loc.isp}）` : "")}`;
  };

  const ipCheatWidget = useMemo(() => {
    const viewsRaw = visitInfo?.totalViews;
    const uniqueRaw = visitInfo?.uniqueIpCount;
    const views = Number(viewsRaw);
    const unique = Number(uniqueRaw);
    if (!Number.isFinite(views) || !Number.isFinite(unique) || views <= 0 || unique <= 0) {
      return { ok: false, A: 3, maxIP: null, limit: null };
    }
    let A = 1;
    const TWO_PI = Math.PI * 2;
    const limit = (views - 1) / TWO_PI;
    const target = limit / unique;
    A = Math.floor(target);
    if (A % 2 === 0) A -= 1;
    if (A < 1) A = 1;
    let maxIP = unique * A;
    if (maxIP >= limit) {
      if (A > 1) {
        A -= 2;
        maxIP = unique * A;
      } else {
        maxIP = unique;
      }
    }
    return { ok: true, A, maxIP, limit };
  }, [visitInfo]);

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-brand-row">
          <span className="brand-badge">pinCarpooL.com · 拼车车</span>
        </div>
        <h1>拼车车 · pinCarpooL · 实时拼车信息</h1>
        <p className="subtitle">安全便捷、同乡互助的拼车平台。结伴出行，欢乐满满😀</p>
        <div className="hotline">
          <span>客服电话：</span>
          <a href="tel:+16173977000">(+1) 617-397-7000</a>
          <span className="hotline-dot">·</span>
          <span>客服微信：pinCarpooL</span>
        </div>
      </header>

      <section className="card">
        <h2>访客信息 · Visitor</h2>
        <p className="subtitle" style={{ marginTop: 6, lineHeight: 1.8 }}>
          {renderVisitorLine()}
        </p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 10 }}>
          <div className="stat-box">
            <div className="stat-title">浏览次数 Views</div>
            <div className="stat-value">{visitInfo?.totalViews ?? "—"}</div>
          </div>
          <div className="stat-box">
            <div className="stat-title">独立IP Unique IP</div>
            <div className="stat-value">{ipCheatWidget.maxIP}</div>
          </div>
          <div className="stat-box">
            <div className="stat-title">网站热度 Heat</div>
            <div className="stat-value">{visitInfo?.heatScore ?? "—"}</div>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>发布拼车信息 · Post Ride</h2>
        <form className="form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label>您的识别 ID<span className="red-phone">*</span></label>
            <textarea
              id="identifyId"
              className="identify-input"
              placeholder="例如：您的微信号 / 电话号码 / Email 等，方便他人联系您"
              value={idn}
              onChange={(e) => setIdn(e.target.value)}
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>出发地 From<span className="red-phone">*</span></label>
              <input
                type="text"
                placeholder="例如：Boston, MA"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>目的地 To<span className="red-phone">*</span></label>
              <input
                type="text"
                placeholder="例如：New York, NY"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>类型 Type（车找人 / 人找车）<span className="red-phone">.</span></label>
              <div className="radio-group">
                <label>
                  <input type="radio" name="rideType" value="driver" checked={rideType === "driver"} onChange={(e) => setRideType(e.target.value)} />
                  车找人
                </label>
                <label>
                  <input type="radio" name="rideType" value="passenger" checked={rideType === "passenger"} onChange={(e) => setRideType(e.target.value)} />
                  人找车
                </label>
              </div>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>日期 Date<span className="red-phone">*</span></label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="form-group">
              <label>时间 Time</label>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>空位 Seats</label>
              <input type="number" min="1" max="7" value={seats} onChange={(e) => setSeats(Number(e.target.value))} />
            </div>
            <div className="form-group">
              <label>每位价格 Price (USD)</label>
              <input type="number" min="0" step="1" placeholder="例如：50" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
          </div>

          <div className="form-group">
            <label>备注 Notes</label>
            <textarea
              placeholder="例如：只带一个行李箱 / 无宠物 / prefer English or Chinese"
              value={note2}
              onChange={(e) => setNote2(e.target.value)}
            />
          </div>

          <button type="submit" className="primary-btn">
            发布拼车 / Post Ride
          </button>
        </form>
      </section>

      <section className="card">
        <h4>当前拼车信息<br />【截至 {formatNowDisplay02()} (美东)】</h4>
        
        {/* 工具栏 (Sort & Filter) */}
        <div className="toolbar">
          <div className="sort-group">
            <span className="toolbar-title">排序方式：</span>
            <button type="button" className={sortMode === "byDepartTime" ? "toolbar-btn active" : "toolbar-btn"} onClick={() => setSortMode("byDepartTime")}>① 按发车时间顺序</button>
            <button type="button" className={sortMode === "byFromCity" ? "toolbar-btn active" : "toolbar-btn"} onClick={() => setSortMode("byFromCity")}>② 按发车城市排序</button>
            <button type="button" className={sortMode === "byToCity" ? "toolbar-btn active" : "toolbar-btn"} onClick={() => setSortMode("byToCity")}>③ 按目的地城市排序</button>
            <button type="button" className={sortMode === "byPostTime" ? "toolbar-btn active" : "toolbar-btn"} onClick={() => setSortMode("byPostTime")}>④ 按发帖顺序排序</button>
          </div>
          <div className="filter-group">
             <span className="toolbar-title">筛选器：</span>
             <button type="button" className={filterMode === "all" ? "toolbar-btn active" : "toolbar-btn"} onClick={() => setFilterMode("all")}>0 显示全部</button>
             <button type="button" className={filterMode === "onlyPassenger" ? "toolbar-btn active" : "toolbar-btn"} onClick={() => setFilterMode("onlyPassenger")}>1 只列“人找车”</button>
             <button type="button" className={filterMode === "onlyDriver" ? "toolbar-btn active" : "toolbar-btn"} onClick={() => setFilterMode("onlyDriver")}>2 只列“车找人”</button>
             <button type="button" className={filterMode === "notExpired" ? "toolbar-btn active" : "toolbar-btn"} onClick={() => setFilterMode("notExpired")}>5 只列尚未过期</button>
             <button type="button" className={filterMode === "within1Month" ? "toolbar-btn active" : "toolbar-btn"} onClick={() => setFilterMode("within1Month")}>6 只列近 1 个月</button>
          </div>
        </div>

        {loading && <p className="empty">正在从服务器加载数据...</p>}
        {error && <p className="empty">{error}</p>}

        {!loading && !error && (
          <>
            {visibleRides.length === 0 ? (
              <p className="empty">没有符合当前筛选条件的拼车信息～</p>
            ) : (
              <ul className="ride-list">
                {visibleRides.map((ride) => (
                  <li key={ride.id} className="ride-item">
                    <div className="ride-main">
                      <div className={getTypeClass(ride.type)}>{renderTypeLabel(ride.type)}</div>
                      
                      {/* ✅ 修复 BUG 的核心位置：使用 from_place 和 to_place */}
                      <div className="ride-route">
                        <span className="from">{ride.from_place || ride.from}</span>
                        <span className="arrow">→</span>
                        <span className="to">{ride.to_place || ride.to}</span>
                      </div>

                      <div className="ride-meta">
                        <span>🗓 {formatDateDisplay(ride.date)} {formatTimeDisplay(ride.time)}</span>
                        <span>· 🚗 Seats: {ride.seats}</span>
                        {ride.price && <span>· 💵 ${ride.price}/seat</span>}
                        <div>
                          <span>发起人: <strong>{ride.idn}</strong></span>
                        </div>
                      </div>
                      {ride.note2 && <div className="ride-note">{ride.note2}</div>}
                    </div>
                    {/* ✅ 修复：函数名错误 (handleDelete001122345 -> handleDelete) */}
						{/*				<button className="delete-btn" onClick={() => handleDelete(ride.id)}></button> */}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}