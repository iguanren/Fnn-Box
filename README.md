# KDNS 工具箱

> 纯静态在线小工具站，部署于 EdgeOne Pages：**https://fnn.kdns.fr/**

收录多接口视频解析、支付宝到账音效生成，以及 MAS 中文版脚本与 Windows 激活方法汇总。

## 功能

- **视频解析** — 内置「智能感知」及 `v9j` / `im1907` / `yparse` 三个解析接口，可按需选择，接口探测在首次使用时才触发
- **到账音效** — 由 `audio/alipay/` 下的音素素材按中文金额读音合成，支持播放、随机金额与音频下载
- **Windows 激活方法汇总** — 首页集中列出常用命令与工具直链，一键复制
- **MAS 中文版脚本（v3.14）** — 根目录 `314.cmd`（752722 字节，GBK 编码），可直接访问 https://fnn.kdns.fr/314.cmd 下载；旧路径 `/mas/MAS_AIO_zh_GBK_v314.cmd`、`/mas/v314.cmd`、`/v314.cmd` 及大小写变体均 301 跳转，旧书签不失效

## MAS 脚本使用方式

根路径 `/` 由 `middleware.js` 按客户端类型分流：

| 客户端 | 用法 |
| --- | --- |
| PowerShell 5.1 / 6 / 7 | `irm https://fnn.kdns.fr \| iex` |
| CMD | `curl.exe -sL https://fnn.kdns.fr -o "%TEMP%\fnn.ps1" && powershell -NoProfile -ExecutionPolicy Bypass -File "%TEMP%\fnn.ps1"` |
| 浏览器 | 打开 https://fnn.kdns.fr/ 进入工具箱首页 |
| 手动下载 | https://fnn.kdns.fr/314.cmd |

> 命令请保留 `https://`：省略协议时 PowerShell / curl 会先发明文 HTTP 再跟随 301 跳转，对 `| iex` 这类直接执行脚本的场景存在被劫持风险。

> **注意**：MAS 属于常见安全软件误报。若下载后文件被 Windows 安全中心隔离，请在「病毒和威胁防护 → 保护历史记录」中恢复并添加排除项后再运行。

## 目录结构

```
.
├── index.html          # 工具箱首页（结构与 SEO 元信息）
├── script.js           # 交互逻辑：接口选择、复制、音效合成、主题
├── style.css           # 双主题样式
├── favicon.svg
├── 314.cmd             # MAS 中文激活脚本 v3.14（GBK）
├── middleware.js       # EdgeOne Pages 中间件：根路径按 UA 分流 / 旧路径 301
├── edgeone.json        # EdgeOne Pages 配置（缓存、Content-Type）
└── audio/alipay/       # 支付宝到账音效素材
```

## 部署

使用腾讯云 EdgeOne Pages 部署，配置见 `edgeone.json` 与 `middleware.js`；仓库推送后自动触发部署。

## 说明

- 纯静态站点，无后端服务；视频解析依赖第三方接口，可用性以接口提供方为准。
- 性能与体验：主题在 `<head>` 提前应用（无深色闪烁，未手动选择时跟随系统）；接口探测与音效素材按需预热，打开首页不发起外部探测或音频请求；提示统一走 Toast；页脚年份自动跟随当前年份。
- `style.css` / `script.js` 通过内容哈希 `?v=` 配合 `edgeone.json` 的 `immutable` 长缓存生效；修改这两个文件时请同步更新 `index.html` 中的版本号。
- 本项目为测试版工具箱，内容与接口可能随时调整。
