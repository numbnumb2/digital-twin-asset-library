# 稳定版部署指南

为了确保整个 `Project_SIL` 项目在其他电脑上能够一次性成功部署，并且**绝不会再次出现幽灵缓存（跨目录读取老文件）的 Bug**，请使用本目录下提供的自动化部署方案。

## 方案一：自动化环境搭建（推荐，仅限 Windows）
打包发给别人的时候，让他们按照以下步骤双击即可：
1. **双击运行 `deploy.bat`**
   该脚本会自动检查 Python，并且在当前文件夹下创建一个纯净、隔离的虚拟环境（`venv`），然后自动安装所有的外部依赖（如 `httpx`, `mcp`, `pydantic` 等）。
2. 在 `mas/config/models.yaml` 中配置你所需要的大模型 API Keys（由于此时尚未配置，它会是空的，你可以填入你想保留的。如果在别人电脑上，让他们填入他们自己的）。
3. **双击运行 `run.bat`**
   它会自动激活虚拟环境，并将运行路径（`PYTHONPATH`）强制锁定在当前文件夹。这能**从根源上斩断**以前那样“跑去其它盘读全局缓存模型记录”的行为！此时您可以手动敲 `python main.py` 或者 `python server.py` 启动工程。

## 方案二：手动部署 (Geek)
如果您或您的朋友更倾向于在命令行手动控制：

```bash
# 1. 在当前项目下建立隔离的虚拟环境
python -m venv venv

# 2. 激活虚拟环境
# Windows:
venv\Scripts\activate
# Mac/Linux:
source venv/bin/activate

# 3. 安装依赖文件
pip install --upgrade pip
pip install -r requirements.txt

# 4. 显式设定PYTHONPATH环境变量并启动
# Windows:
set PYTHONPATH=%cd%
# Mac/Linux:
export PYTHONPATH=$(pwd)

python main.py
```
