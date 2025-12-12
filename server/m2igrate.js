// migrate_data.js
const Database = require('better-sqlite3');
const { createClient } = require('@supabase/supabase-js');

// 🔴 请在这里填入你的 Supabase 信息
const SUPABASE_URL = 'https://ntzaajoteukjgubtiahl.supabase.co'; //https://你的项目ID.supabase.co'; 
const SUPABASE_SERVICE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im50emFham90ZXVramd1YnRpYWhsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUzMTU4NzksImV4cCI6MjA4MDg5MTg3OX0.trybNwpMRd2jUFMnIOG-6NxR2AYs5qS1qRRDpXTo5p4';
//你的 service_role key (以 eyJ 开头的长字符串)';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
const sqlite = new Database('rides.db'); // 确保 rides.db 在同级目录

/**
 * 🛠️ 数据清洗函数：修复不合法的时间格式
 * 专门处理 "2025-12-08 24:07:28" -> "2025-12-08 23:59:59"
 */
function sanitizeRideData(ride) {
    // 检查 created_at 是否包含 " 24:"
    if (typeof ride.created_at === 'string' && ride.created_at.includes(' 24:')) {
        const oldTime = ride.created_at;
        // 使用正则将 " 24:xx:xx" 替换为 " 23:59:59"
        // 逻辑：找到日期部分，直接拼接一天的最后一秒
        ride.created_at = ride.created_at.replace(/ 24:\d{2}:\d{2}.*$/, ' 23:59:59');
        console.log(`⚠️ [自动修复] ID ${ride.id} 时间异常: "${oldTime}" ➔ 修正为 "${ride.created_at}"`);
    }
    
    // 如果 created_at 是空的，补充一个当前时间，防止数据库报错
    if (!ride.created_at) {
        ride.created_at = new Date().toISOString();
    }

    return ride;
}

async function migrate() {
    console.log("🚀 开始迁移数据 (健壮模式)...");

    // 1. 迁移 rides
    const ridesRaw = sqlite.prepare('SELECT * FROM rides').all();
    
    if (ridesRaw.length > 0) {
        console.log(`\n📦 准备迁移 ${ridesRaw.length} 条行程数据...`);
        
        // 第一步：清洗数据
        const rides = ridesRaw.map(sanitizeRideData);

        // 第二步：尝试批量上传
        const { error } = await supabase.from('rides').upsert(rides);

        if (!error) {
            console.log('✅ Rides 批量迁移成功！');
        } else {
            console.error('❌ Rides 批量迁移失败 (可能是某个隐藏的坏数据导致整体失败):', error.message);
            console.log('🔄 正在启动“逐条上传”容错模式...');

            // 第三步：容错模式 - 逐条上传
            // 这样可以确保好数据能存进去，坏数据单独报错
            let successCount = 0;
            for (const ride of rides) {
                const { error: singleError } = await supabase.from('rides').upsert(ride);
                if (singleError) {
                    console.error(`   ❌ ID ${ride.id} 上传失败:`, singleError.message);
                } else {
                    successCount++;
                }
            }
            console.log(`✅ 逐条补救完成: 成功 ${successCount} 条 / 失败 ${rides.length - successCount} 条`);
        }
    }

    // 2. 迁移 visitors (同样加上 try-catch 保护)
    const visitors = sqlite.prepare('SELECT * FROM visitors').all();
    if (visitors.length > 0) {
        console.log(`\n📦 正在迁移 ${visitors.length} 条访客数据...`);
        const batchSize = 100;
        try {
            for (let i = 0; i < visitors.length; i += batchSize) {
                const batch = visitors.slice(i, i + batchSize);
                const { error } = await supabase.from('visitors').upsert(batch);
                if (error) throw error; // 抛出错误进入 catch
            }
            console.log('✅ Visitors 迁移成功');
        } catch (err) {
            console.error('❌ Visitors 迁移报错:', err.message);
            // 这里也可以加逐条重试逻辑，但访客数据通常不那么关键，暂时略过
        }
    }

    // 3. 迁移 global_stats
    const stats = sqlite.prepare('SELECT * FROM global_stats').all();
    if (stats.length > 0) {
        const { error } = await supabase.from('global_stats').upsert(stats);
        if (error) console.error('❌ Stats 迁移失败:', error.message);
        else console.log('✅ Global Stats 迁移成功');
    }
    
    console.log("\n🎉 所有步骤执行完毕！");
}

migrate();