# KDNS 工具箱

> 测试版工具箱网站，纯静态部署于 EdgeOne Pages：**https://fnn.kdns.fr/**

收集了几个常用小工具：视频解析接口、支付宝语音识别素材，以及 MAS 中文激活脚本下载。

## 功能

- **视频解析接口**：内置 3 个接口（`auto` / `v9j` / `im1907`），页面可直接选择使用
- **支付宝语音**：`audio/alipay/` 下的语音素材与前端播放/识别演示
- **MAS 中文激活脚本（v3.14）**：根目录 `314.cmd`（752722 字节，GBK 编码）；旧长路径 `mas/MAS_AIO_zh_GBK_v314.cmd` 与 `v314.cmd` 均自动 301 跳转，书签不失效

## MAS 脚本使用方式

根路径 `/` 会按客户端类型分流（见 `middleware.js`）：

| 客户端 | 用法 |
| --- | --- |
| PowerShell 5.1 / 6 / 7 | `irm https://fnn.kdns.fr \| iex` |
| CMD | `curl.exe -sL https://fnn.kdns.fr -o "%TEMP%\fnn.ps1" && powershell -NoProfile -ExecutionPolicy Bypass -File "%TEMP%\fnn.ps1"` |
| 浏览器 | 打开 https://fnn.kdns.fr/ 进入工具箱首页 |
| 手动下载 | https://fnn.kdns.fr/314.cmd |

> **注意**：MAS 属于常见安全软件误报，若下载后文件被 Windows 安全中心隔离，请在「病毒和威胁防护 → 保护历史记录」中恢复并添加排除项后再运行。

## 目录结构

```
.
├── index.html          # 工具箱首页
├── script.js           # 交互逻辑（接口切换、复制、语音播放等）
├── style.css           # 页面样式
├── favicon.svg
├── 314.cmd             # MAS 中文激活脚本 v3.14（GBK）
├── middleware.js       # EdgeOne Pages 中间件：根路径按 UA 分流 / 旧路径 301
├── edgeone.json        # EdgeOne Pages 配置（缓存、Content-Type 等）
└── audio/alipay/       # 支付宝语音素材
```

## 部署

使用腾讯云 EdgeOne Pages 部署，配置见 `edgeone.json` 与 `middleware.js`。仓库推送后自动触发部署（`chore: verify edgeone auto deploy`）。

## 说明

- 纯静态站点，无后端服务；视频解析依赖第三方接口，可用性以接口提供方为准。
- 加载优化：主题在 `<head>` 提前应用（无深色闪烁，且系统主题变化可跟随）；接口探测与音效素材改为按需预热，打开首页不再串行请求 3 个外部接口或预载 20 个 MP3；已移除两块操作日志面板，提示统一走右上角 Toast。
- `style.css` / `script.js` 采用内容哈希 `?v=` 配合 `edgeone.json` 的 `immutable` 长缓存，改版时请同步更新 `index.html` 里的版本号。
- 本项目为测试版工具箱，内容与接口可能随时调整。
