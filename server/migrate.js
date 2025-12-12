// migrate_data.js
const Database = require('better-sqlite3');
const { createClient } = require('@supabase/supabase-js');

// 🔴 请在这里填入你的 Supabase 信息
const SUPABASE_URL = 'https://ntzaajoteukjgubtiahl.supabase.co';  //// 'https://你的项目ID.supabase.co'; 
const SUPABASE_SERVICE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im50emFham90ZXVramd1YnRpYWhsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUzMTU4NzksImV4cCI6MjA4MDg5MTg3OX0.trybNwpMRd2jUFMnIOG-6NxR2AYs5qS1qRRDpXTo5p4';
//你的 service_role key (以 eyJ 开头的长字符串)';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
const sqlite = new Database('rides.db'); // 确保 rides.db 在同级目录

async function migrate() {
    console.log("🚀 开始迁移数据...");

    // 1. 迁移 rides
    const rides = sqlite.prepare('SELECT * FROM rides').all();
    if (rides.length > 0) {
        console.log(`正在迁移 ${rides.length} 条行程数据...`);
        const { error } = await supabase.from('rides').upsert(rides);
        if (error) console.error('Rides 迁移失败:', error);
        else console.log('✅ Rides 迁移成功');
    }

    // 2. 迁移 visitors
    const visitors = sqlite.prepare('SELECT * FROM visitors').all();
    if (visitors.length > 0) {
        // 分批处理，防止一次请求过大
        console.log(`正在迁移 ${visitors.length} 条访客数据...`);
        const batchSize = 100;
        for (let i = 0; i < visitors.length; i += batchSize) {
            const batch = visitors.slice(i, i + batchSize);
            const { error } = await supabase.from('visitors').upsert(batch);
            if (error) console.error(`Visitors 批次 ${i} 失败:`, error);
        }
        console.log('✅ Visitors 迁移成功');
    }

    // 3. 迁移 global_stats
    const stats = sqlite.prepare('SELECT * FROM global_stats').all();
    if (stats.length > 0) {
        const { error } = await supabase.from('global_stats').upsert(stats);
        if (error) console.error('Stats 迁移失败:', error);
        else console.log('✅ Global Stats 迁移成功');
    }
    
    // Notification 相关的历史记录如果是临时的，可以不迁移，或者是同样的方法迁移
    console.log("🎉 所有数据迁移完成！");
}

migrate();