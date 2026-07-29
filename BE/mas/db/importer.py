# // File path: BE/mas/db/importer.py
import os
import sys
import re
import asyncio
import logging
from pathlib import Path
from typing import List, Dict, Any

# 1. 基础设置与环境准备
# 动态将项目根目录加入 sys.path，确保能正确解析 mas 模块
current_dir = Path(__file__).parent.absolute()
project_root = current_dir.parent.parent
if str(project_root) not in sys.path:
    sys.path.append(str(project_root))

from mas.db.database import db_manager
from mas.db.models import AssetDictionary

# 配置日志
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger("UnityAssetImporter")

# 正则表达式提取 GUID
GUID_PATTERN = re.compile(r"guid:\s*([a-f0-9]+)")

# 后缀名与分类映射表
EXTENSION_MAP = {
    '.fbx': 'model',
    '.obj': 'model',
    '.mat': 'material',
    '.prefab': 'prefab',
    '.png': 'texture',
    '.jpg': 'texture',
    '.tga': 'texture'
}

def get_category_from_extension(file_path: Path) -> str:
    """根据文件后缀获取资产分类"""
    ext = file_path.suffix.lower()
    return EXTENSION_MAP.get(ext, 'other')

async def extract_guid_from_meta(meta_path: Path) -> str:
    """从 Unity .meta 文件中提取 GUID"""
    try:
        # 异步读取文件内容（在脚本中可以使用线程池加速，或简单同步读取）
        content = meta_path.read_text(encoding='utf-8')
        match = GUID_PATTERN.search(content)
        if match:
            return match.group(1)
    except Exception as e:
        logger.error(f"Failed to read .meta file {meta_path}: {e}")
    return None

async def upsert_assets(assets_data: List[Dict[str, Any]]):
    """批量异步写入或更新资产数据 (Upsert 逻辑)"""
    if not assets_data:
        return
    
    async for session in db_manager.get_session():
        try:
            for data in assets_data:
                # 使用 session.merge 根据主键 (id/guid) 进行 Upsert
                # 如果 id 已存在则更新，不存在则插入
                asset = AssetDictionary(
                    id=data['id'],
                    asset_name=data['asset_name'],
                    category=data['category'],
                    description=data['description'],
                    domain=data['domain'],
                    sub_system=data['sub_system'],
                    tool_type=data['tool_type'],
                    resource_url=data['resource_url'],
                    is_deleted=False
                )
                await session.merge(asset)
            
            # get_session 生成器会自动处理 commit，但为了确保原子性我们可以显式 flush
            await session.flush()
            logger.info(f"Successfully processed batch of {len(assets_data)} assets.")
        except Exception as e:
            logger.error(f"Error during batch upsert: {e}")
            await session.rollback()

async def scan_and_import(target_path: str, batch_size: int = 100):
    """扫描指定目录并导入资产"""
    base_path = Path(target_path)
    if not base_path.exists():
        logger.error(f"Target path does not exist: {target_path}")
        return

    logger.info(f"Starting scan of directory: {target_path}")
    
    pending_assets = []
    total_count = 0
    
    # 递归遍历目录
    for root, dirs, files in os.walk(target_path):
        for file in files:
            if file.endswith('.meta'):
                meta_file_path = Path(root) / file
                # 对应的资产文件（去掉 .meta 后缀）
                asset_file_path = Path(root) / file[:-5]
                
                if not asset_file_path.exists():
                    continue
                
                # 提取 GUID 作为 ID
                guid = await extract_guid_from_meta(meta_file_path)
                if not guid:
                    continue
                
                # 构造资产数据
                asset_data = {
                    "id": guid,
                    "asset_name": asset_file_path.name,
                    "category": get_category_from_extension(asset_file_path),
                    "description": f"Imported from {asset_file_path.absolute()}",
                    "domain": "Unity",
                    "sub_system": "Local",
                    "tool_type": "Asset",
                    "resource_url": str(asset_file_path.relative_to(target_path))
                }
                
                pending_assets.append(asset_data)
                total_count += 1
                
                # 达到批次大小则写入
                if len(pending_assets) >= batch_size:
                    await upsert_assets(pending_assets)
                    pending_assets = []

    # 处理剩余的资产
    if pending_assets:
        await upsert_assets(pending_assets)
        
    logger.info(f"Import process completed. Total assets processed: {total_count}")

async def main():
    # 初始化数据库连接
    db_url = "mysql+aiomysql://root:password@localhost:3306/mas_db?charset=utf8mb4"
    logger.info("Initializing database manager...")
    db_manager.init_mysql(db_url, echo=False)
    
    # 执行扫描与导入
    # 请根据实际需求修改扫描路径
    target_scan_path = r"D:\my_memory\My project"
    
    try:
        await scan_and_import(target_scan_path)
    finally:
        # 关闭引擎连接池
        await db_manager.close()
        logger.info("Database connection closed.")

if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        logger.info("Process interrupted by user.")
    except Exception as e:
        logger.error(f"Fatal error: {e}")
