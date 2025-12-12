import sqlite3
import os

# --- 配置部分 ---
OLD_DB_PATH = 'oldride.db'  # 旧数据库文件名
NEW_DB_PATH = 'rides.db'    # 新数据库文件名

# 这是根据你截图 030/010 定义的目标表结构
# 我们只提取这些字段，忽略旧表中可能存在的乱七八糟的多余字段
TARGET_COLUMNS = [
    'id', 
    'idn', 
    'idnote', 
    'noteid', 
    'from_place', 
    'to_place', 
    'date', 
    'time', 
    'seats', 
    'price', 
    'note2', 
    'type', 
    'created_at', 
    'is_archived'
]

def migrate_data():
    # 检查文件是否存在
    if not os.path.exists(OLD_DB_PATH) or not os.path.exists(NEW_DB_PATH):
        print("错误：找不到数据库文件，请确保 oldride.db 和 rides.db 都在当前目录下。")
        return

    print(f"开始从 {OLD_DB_PATH} 迁移数据到 {NEW_DB_PATH}...")

    # 连接旧数据库
    try:
        conn_old = sqlite3.connect(OLD_DB_PATH)
        # 关键步骤：设置 row_factory 为 sqlite3.Row
        # 这样我们可以通过列名访问数据 (row['id'])，而不是索引
        conn_old.row_factory = sqlite3.Row 
        cur_old = conn_old.cursor()
        cur_old.execute("SELECT * FROM rides")
        old_rows = cur_old.fetchall()
    except Exception as e:
        print(f"读取旧数据库失败: {e}")
        return

    # 连接新数据库
    conn_new = sqlite3.connect(NEW_DB_PATH)
    cur_new = conn_new.cursor()

    success_count = 0
    skip_count = 0
    error_count = 0

    # 准备 SQL 插入语句
    # INSERT INTO rides (id, idn, ...) VALUES (?, ?, ...)
    placeholders = ','.join(['?'] * len(TARGET_COLUMNS))
    columns_str = ','.join(TARGET_COLUMNS)
    insert_sql = f"INSERT INTO rides ({columns_str}) VALUES ({placeholders})"

    print(f"找到旧数据 {len(old_rows)} 条，开始处理...\n")

    for row in old_rows:
        try:
            # 构建数据列表
            # 容错核心：如果旧表中缺少某个字段，我们尝试填入 None (NULL)
            # 这样即使旧表结构少了几列，脚本也能尝试运行
            data_to_insert = []
            row_id = "未知" # 用于报错日志
            
            # 尝试获取 ID 用于日志
            if 'id' in row.keys():
                row_id = row['id']

            for col in TARGET_COLUMNS:
                if col in row.keys():
                    data_to_insert.append(row[col])
                else:
                    # 如果旧表里根本没这个字段（结构错误），填 None
                    data_to_insert.append(None)

            # 执行插入
            cur_new.execute(insert_sql, data_to_insert)
            success_count += 1
            # print(f"成功: ID {row_id}") # 如果不需要刷屏，可以注释掉这行

        except sqlite3.IntegrityError:
            # 这是 ID 重复 (PRIMARY KEY constraint failed) 的情况
            skip_count += 1
            print(f"[跳过] ID {row_id} 已存在于新数据库中 (重复数据)")
        
        except Exception as e:
            # 其他错误，比如 NOT NULL 字段为空，或者类型严重不匹配
            error_count += 1
            print(f"[错误] 处理 ID {row_id} 时失败: {e}")

    # 提交更改并关闭
    conn_new.commit()
    conn_old.close()
    conn_new.close()

    print("-" * 30)
    print("迁移完成 Summary:")
    print(f"成功导入: {success_count} 条")
    print(f"重复跳过: {skip_count} 条")
    print(f"数据错误: {error_count} 条")

if __name__ == "__main__":
    migrate_data()