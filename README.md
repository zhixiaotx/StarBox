# 星匣工具箱（StarBox）

全新品牌、三端统一的本地工具平台：

| 端 | 技术栈 | 目录 | 状态 |
|---|---|---|---|
| 电脑端 | Electron | `apps/desktop/` | 可运行，已打包 Windows 便携版到 `dist/星匣工具箱-win32-x64/` |
| 网页端 | 原生 HTML/CSS/JS PWA | `apps/web/` | 可运行（`node apps/web/server.mjs`），支持离线缓存与安装到桌面 |
| 安卓端 | Flutter | `apps/android/` | 完整工程源码；当前构建环境没有 Flutter / Android SDK，未产出 APK（构建步骤见下文） |

三端共用同一份插件目录（`plugins/catalog.json`）、插件图标（`plugins/icons/`）与品牌视觉（深色 + 紫青渐变 + 星匣图标）。交付物中不包含原软件的 exe、apk，也不包含旧站点域名等品牌信息。

---

## 一、目录结构

```
星匣工具箱/
├─ apps/
│  ├─ desktop/                 Electron 电脑端宿主
│  │  ├─ src/main.js           主进程：窗口、IPC、图标协议
│  │  ├─ src/plugin-runtime.js 插件运行时：安装 / 加载 / 打开 / 关闭 / 卸载
│  │  ├─ src/component-manager.js 组件管理：本地组件目录、安装到 tools 目录、本地组件市场服务
│  │  ├─ src/download-manager.js 下载中心
│  │  ├─ src/zip.js            零依赖 ZIP 解压
│  │  ├─ src/preload.js        渲染进程 API 桥
│  │  ├─ renderer/             全新界面（首页 / 插件中心 / 组件中心 / 已安装 / 本地工具 / 下载任务 / 设置）
│  │  └─ assets/               品牌图标 icon.png / icon.ico
│  ├─ web/                    网页端 PWA
│  │  ├─ index.html / style.css / app.js
│  │  ├─ manifest.webmanifest / sw.js
│  │  ├─ icons/                生成好的 PWA 图标
│  │  └─ server.mjs            零依赖本地服务器（含 /market/* 映射）
│  └─ android/                Flutter 安卓端工程
│     ├─ lib/                  main.dart、pages、services、widgets
│     ├─ assets/               catalog.json、插件图标、brand.png、离线工具页 tools.html
│     └─ android/              Gradle 工程与资源（manifest、MainActivity、mipmap 图标等）
├─ plugins/                   去品牌后的星匣插件库
│  ├─ catalog.json            282 个插件目录（分类、描述、大小、sha256 等）
│  ├─ icons/                  282 个插件图标
│  └─ zpk/                    282 个 .zpk 插件包（ZIP：manifest.json + main.js + kit/ + lib/ + ui/）
├─ components/                本地组件库（组件中心使用）
│  ├─ catalog.json            5 个运行时组件目录（FFmpeg / yt-dlp / QuickJS / 红果解码器 / Sandboxie-Plus）
│  └─ packages/<id>/<version>/<可执行文件>
├─ scripts/
│  ├─ fetch-components.mjs    从组件源站下载组件包到本地并生成 components/catalog.json
│  ├─ debrand-plugins.mjs     去品牌 + 重新打包 + 生成 catalog.json + 校验
│  ├─ gen-icons.mjs           生成三端品牌图标（零依赖 PNG 编码）
│  ├─ sync-android-assets.mjs 同步目录与图标到安卓端 assets
│  └─ pack-desktop.mjs        用本地 Electron 运行时生成 Windows 便携版
├─ dist/
│  └─ 星匣工具箱-win32-x64/    已打包好的电脑端便携版，运行 星匣工具箱.exe 即可
└─ README.md
```

---

## 二、电脑端（Electron）

### 直接使用

运行 `dist/星匣工具箱-win32-x64/星匣工具箱.exe`。

- **首页**：插件与下载概览、精选插件、快捷工具。
- **插件中心**：282 个插件，按名称/描述/ID 搜索，按分类筛选；点卡片看详情，支持一键「安装到本地」；右上角「从文件安装」可导入任意 `.zpk`。
- **组件中心**：5 个运行组件（FFmpeg 8.1.2、yt-dlp 2026.12.12、QuickJS 0.18.0、红果解码器 librempeg 1.0.0、Sandboxie-Plus 1.19.2）已提前下载到本地并随电脑端打包，无需联网；点击「安装到本地」会校验 sha256 并安装到 `%APPDATA%/星匣工具箱/tools/<id>/<version>/win32-x64/<可执行文件>`，插件（音视频处理、解析下载、程序多开等）自动识别；支持更新、卸载、打开所在位置。组件中心同时启动一个只监听 `127.0.0.1` 的本地组件市场服务，兼容插件 kit 自带的 `tools.install()` / `tools.list()` / `tools.status()`，插件的「安装组件」入口在离线环境下也能走本地组件包完成安装。
- **已安装**：打开 / 停止 / 查看详情与运行日志 / 打开插件目录 / 卸载。
- **本地工具**：JSON 格式化、Base64、URL 编解码、时间戳转换、哈希（SHA-256/1/512）、文本统计、正则测试（全部本地处理）。
- **下载任务**：插件通过 `ctx.download()` 发起的下载统一显示进度、速度，可取消、打开文件、定位文件、打开下载目录。
- **设置**：默认下载目录、配置目录、版本信息。

用户数据位置：`%APPDATA%/星匣工具箱/`（`plugins/` 为已安装插件，`plugin-data/<插件id>/` 为插件数据，`tools/` 为已安装组件，`settings.json` 为设置，`plugins/registry.json` 为插件安装注册表，`tools/registry.json` 为组件安装注册表）。

### 组件中心与本地组件包

- 组件目录：`components/catalog.json`
- 组件包：`components/packages/<id>/<version>/<可执行文件>`（已随软件打包到 `dist/星匣工具箱-win32-x64/resources/components/`）
- 重新下载/更新组件：`node scripts/fetch-components.mjs --source <组件源站地址>`（下载后按源站 sha256 校验）
- 插件侧兼容：
  - 插件 kit 的 `tools.resolve(name)` / `tools.status(name)` / `tools.list()` 直接读取同一份 `%APPDATA%/星匣工具箱/tools/registry.json`，组件中心安装后立即生效；
  - `ctx.host.tools` 提供 `list / status / resolve / path / install`，`install` 直接使用本地组件包并回传进度；
  - `ctx.marketUrl` 指向电脑端内置的本地组件市场服务，插件自身的「组件市场」入口可离线安装本地组件。

### 开发运行

```bash
cd apps/desktop
npm install        # 安装 electron（开发依赖）
npm start          # 启动电脑端
```

### 重新打包便携版

```bash
# 1) 准备一个 Electron 运行时目录（需包含 resources 目录，例如 electron 官方 zip 解压目录，或已有的 Electron 应用运行时）
# 2) 打包
node scripts/pack-desktop.mjs --electron "D:/path/to/electron-runtime"
# 可选：用 rcedit 写入 exe 图标与版本信息（npm i rcedit 后可指定 rcedit-x64.exe）
node scripts/pack-desktop.mjs --electron "D:/path/to/electron-runtime" --rcedit "D:/path/to/rcedit-x64.exe"
```

也可以用 `apps/desktop/package.json` 里的 electron-builder 配置打安装包（`npm run pack`，即 `electron-builder`）。

---

## 三、网页端（PWA）

```bash
node apps/web/server.mjs        # 默认 http://127.0.0.1:8787
# 可指定端口与监听地址：
PORT=9000 HOST=0.0.0.0 node apps/web/server.mjs
```

- 服务器把 `/market/*` 映射到 `plugins/`，因此网页端可以直接浏览插件市场、查看详情、下载 `.zpk` 插件包。
- 浏览器支持时，页面右上角会出现「安装到桌面」（PWA），`sw.js` 会缓存应用外壳与目录，离线也能打开。
- 部署为静态站点时，把 `plugins/catalog.json`、`plugins/icons/`、`plugins/zpk/` 复制为站点下的 `market/catalog.json`、`market/icons/`、`market/zpk/` 即可（无需后端）。
- 网页端内置与电脑端一致的 7 个本地工具，全部在浏览器本地计算。

---

## 四、安卓端（Flutter）

工程位置 `apps/android/`，能力：

- **首页**：品牌头部、插件统计、精选插件横向列表、三端说明。
- **插件市场**：内置 282 个插件的 `assets/catalog.json`，支持搜索、分类筛选、下拉刷新（可切换为在线目录）；点开详情可下载 `.zpk` 到应用文档目录 `星匣工具箱/zpk/`，支持进度显示与取消。
- **本地工具**：WebView 加载离线页 `assets/web/tools.html`（JSON / Base64 / URL / 时间戳 / 哈希 / 文本统计 / 正则）。
- **我的**：插件服务器地址配置（默认 `http://10.0.2.2:8787`，模拟器可直接访问电脑上的 `apps/web/server.mjs`；真机填电脑局域网 IP）、刷新目录、下载记录、关于。

### 构建 APK（需要 Flutter 3.10+ 与 Android SDK）

```bash
cd apps/android
flutter pub get

# 若缺少 gradle wrapper（gradlew / gradle-wrapper.jar），执行一次以下命令补齐平台脚手架：
flutter create --platforms=android --org com.starbox --project-name starbox_toolbox .

flutter build apk --release
# 产物：build/app/outputs/flutter-apk/app-release.apk
```

> 说明：交付环境没有 Flutter / Android SDK，因此没有在此处直接编译出 APK；源码、Gradle 配置、图标、离线工具页与依赖清单均已准备齐全。`android/app/build.gradle` 默认沿用模板的 debug 签名，正式发布请替换为自己的签名。

---

## 五、插件去品牌与兼容

### 去品牌流程

`scripts/debrand-plugins.mjs` 读取反编译得到的 281 个旧插件与自研「视频号下载」插件，对全部文本类文件（js/mjs/cjs/json/html/css/md/txt/svg/ps1/py 等）做统一替换，然后重新打包为 `plugins/zpk/<id>-<version>.zpk`：

| 旧标识 | 星匣标识 |
|---|---|
| `111330工具箱` | `星匣工具箱` |
| `gongjuxiang.111330.com` | `market.starbox.example` |
| `111330.com` | `starbox.example` |
| `111330-downloads` | `starbox-downloads` |
| `com.111330.` | `com.starbox.` |
| 其余 `111330` | `starbox` |

同时：`manifest.author` 统一为「星匣工作室」，移除 `homepage`；自研视频号下载插件保留 id `com.mysph.sphdl`，作者改为「星匣自研」，名称「视频号下载」。

脚本在打包前逐个校验文本类文件与 manifest 是否还包含旧品牌字样，结果：**282 个插件全部通过，无旧品牌残留**。

重新生成：

```bash
node scripts/debrand-plugins.mjs
node scripts/gen-icons.mjs
node scripts/sync-android-assets.mjs
```

### 旧插件契约兼容

电脑端 `src/plugin-runtime.js` 按旧插件运行契约重新实现宿主：

- **插件包**：`.zpk` = ZIP 根目录 `manifest.json` + `main.js` + `kit/` + `lib/` + `ui/` + `icon.png`。
- **入口**：`module.exports = createApp({...})` 或导出 `activate(ctx)`；`deactivate()` 用于清理。
- **ctx**：`plugin{id,version,dir,name}`、`userData`、`partition`、`permissions`、`standalone`、`host`（`supports / accounts / groups / downloads / license / vars / tools / on` 的安全占位实现）、`bus`、`ui`、`log`、`handle(name, fn)`、`download(options, hooks)`、`cancelDownload(id)`、`getDownloadDir()`、`onDispose(fn)`。
- **插件窗口**：插件代码 `require('electron')` 拿到的是真实 Electron 的代理层，构造 `BrowserWindow` 时自动补 `--zc-plugin-id` 与 `--kit-plugin-id` 启动参数，插件自带 preload 与 `kit/preload.js` 的 `window.__kitBridge` 都能正常工作。
- **打开/关闭**：已激活插件通过 `ctx.handle('app:open')` 重新唤起窗口；关闭时调用插件的 `deactivate()` 并清理其创建的窗口。
- **下载**：`ctx.download()` 进入电脑端下载中心，支持 headers、分区会话 Cookie、进度回调、完成/取消/失败回调与取消。

### 已知限制（如实说明）

1. **运行方式**：为保持最大兼容性，插件在电脑端主进程内加载（不做子进程隔离）。插件崩溃可能影响宿主；请只安装可信来源的插件包。
2. **在线服务**：旧品牌域名统一替换为保留示例域名 `starbox.example`。依赖原市场会员校验、云端反馈、在线配置、旧站 API 的插件相关功能在离线/无该服务时会不可用或提示失败；不依赖云端的核心功能可正常使用。
3. **平台**：原插件绝大多数声明 `platforms: ["windows"]`，本交付的电脑端便携版为 Windows；macOS / Linux 可使用 `apps/desktop` 源码在对应平台自行构建。
4. **外部组件**：部分下载类插件依赖 ffmpeg 等外部组件（或旧组件市场），未内置时相关插件会提示缺失。
5. **视频号下载**：自研 `com.mysph.sphdl` 1.1.0 的单条/批量解析下载已在先前实测通过；作者作品接口受视频号官方限制时，插件按设计给出替代方案（批量粘贴链接）。
6. **组件中心**：组件包均为 Windows `win32-x64` 可执行文件（来自组件源站最新版本）；Sandboxie-Plus 为安装程序形态，需按插件引导完成或按其自身许可使用。组件中心使用本地组件包，不依赖外部网络；插件自身界面里的「组件市场」入口通过本地组件市场服务离线工作。

---

## 六、已完成的实测记录

- 打包版 `dist/星匣工具箱-win32-x64/星匣工具箱.exe` 启动正常，首页、插件中心、本地工具、下载任务、设置渲染正常，无控制台报错。
- 282 个插件全部出现在市场；在干净的用户数据下依次安装并打开：
  - `com.starbox.aippt`（AI 一键生成可编辑 PPT，体积较大的旧插件）→ 窗口正常打开；
  - `com.mysph.sphdl`（自研视频号下载 1.1.0）→ 窗口正常，界面为「链接下载 / 作者全部视频 / 下载任务 / 设置」；
  - `com.starbox.sph`（旧版视频号下载，kit 插件）→ 正常启动并创建窗口；
  - `com.demo.douyintool`（非 kit 旧插件，抖音工具箱）→ 正常启动并创建窗口，数据写入 `plugin-data/com.demo.douyintool`。
- 网页端：`/market/catalog.json`、`/market/icons/*`、`/market/zpk/*` 均返回 200；Chrome 无头渲染桌面与移动视口均正常，市场显示 282 个插件。
- 组件中心（最终打包版实测）：
  - 5 个组件（FFmpeg 8.1.2 / yt-dlp 2026.12.12 / QuickJS 0.18.0 / 红果解码器 librempeg 1.0.0 / Sandboxie-Plus 1.19.2，共 289.8 MB）的 sha256 与组件源站一致，全部随电脑端打包在 `resources/components/`；
  - 组件中心一键安装全部成功（本地校验并复制到 `%APPDATA%/星匣工具箱/tools/<id>/<version>/win32-x64/`，FFmpeg 约 0.6s、其余毫秒级），卸载 / 重装正常；
  - 本地组件市场服务 `http://127.0.0.1:<随机端口>` 的 `tools.php` 返回 5 个组件，`tool_download.php` 下载 quickjs 大小与 sha256 校验通过；
  - 旧插件 `com.demo.videodl` 打开后自动识别「托管 ffmpeg」：日志输出 `使用托管 ffmpeg: ...\tools\ffmpeg\8.1.2\win32-x64\ffmpeg.exe`，说明插件 kit 与组件中心共享同一组件目录。
- 去品牌校验：所有插件文本文件与 manifest 均不含旧品牌字样；交付目录中不含原安装包 exe / apk。
