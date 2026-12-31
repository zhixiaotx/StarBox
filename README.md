# 星匣工具箱（StarBox）

全新品牌、三端统一的本地工具平台：

| 端 | 技术栈 | 目录 | 状态 |
|---|---|---|---|
| 电脑端 | Electron | `apps/desktop/` | 可运行，已打包 Windows 便携版到 `dist/星匣工具箱-win32-x64/`（已写入品牌图标与版本信息资源） |
| 网页端 | 原生 HTML/CSS/JS PWA | `apps/web/` | 可运行（`node apps/web/server.mjs`），11 个功能模块完整实现，支持离线缓存与安装到桌面 |
| 安卓端 | Flutter | `apps/android/` | 11 个功能模块完整源码；当前构建环境没有 Flutter / Android SDK，未产出 APK（构建步骤见下文） |

三端统一功能矩阵（11 个模块）：**首页概览、账号工作台、插件中心、组件中心、下载中心、应用中心、本地工具箱（10 个工具）、个人中心、社区聊天室、公告与需求/问题反馈、设置与诊断**。在线服务全部本地化 / 离线等价实现：三端数据均保存在本机；账号 Cookie 捕获、批量导入导出、备份恢复、本地账户/会员/卡密/订单/授权/邀请、聊天室、公告、需求与反馈、下载任务管理、诊断日志等均可离线完成。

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
│  │  ├─ renderer/             全新界面（首页 / 账号工作台 / 插件中心 / 组件中心 / 下载中心 / 应用中心 / 本地工具 / 个人中心 / 聊天室 / 公告与需求 / 设置与诊断）
│  │  └─ assets/               品牌图标 icon.png / icon.ico
│  ├─ web/                    网页端 PWA（11 个视图，与电脑端同一套共享核心库）
│  │  ├─ index.html / style.css / web-extra.css
│  │  ├─ core.js               从 shared/starbox-core.js 同步的共享核心库
│  │  ├─ store.js              本地数据层（localStorage 键 starbox.web.v1）
│  │  ├─ ui.js / download-manager.js
│  │  ├─ web-accounts.js / web-plugins.js / web-tools.js / web-system.js / web-app.js
│  │  ├─ manifest.webmanifest / sw.js
│  │  ├─ icons/                生成好的 PWA 图标
│  │  └─ server.mjs            零依赖本地服务器（静态 + /market/* + /components/*）
│  ├─ android/                Flutter 安卓端工程
│  │  ├─ lib/                  main.dart、pages（账号/插件/首页/我的/工具/组件/应用/下载/聊天/公告/设置）、services（store/download/catalog）、widgets
│  │  ├─ assets/               catalog.json、插件图标、brand.png、离线工具页 web/tools.html + web/core.js
│  │  └─ android/              Gradle 工程与资源（manifest、MainActivity、mipmap 图标等）
├─ shared/
│  └─ starbox-core.js         三端共享核心：平台预设、工具、套餐、公告、卡密/哈希/工具函数（UMD）
├─ LICENSE                    专有非商业许可协议（保留所有权利，禁止未经授权商业使用）
├─ plugins/                   去品牌后的星匣插件库
│  ├─ catalog.json            282 个插件目录（分类、描述、大小、sha256 等）
│  ├─ icons/                  282 个插件图标
│  └─ zpk/                    282 个 .zpk 插件包（ZIP：manifest.json + main.js + kit/ + lib/ + ui/）
├─ components/                本地组件库（组件中心使用）
│  ├─ catalog.json            5 个运行时组件目录（FFmpeg / yt-dlp / QuickJS / 红果解码器 / Sandboxie-Plus）
│  └─ packages/<id>/<version>/<可执行文件>（不纳入 Git，发布在 components-v1 Release 资产中，按需下载）
├─ .github/
│  └─ workflows/deploy.yml    GitHub Actions：自动版本号 + 网页端 Pages 部署 + 桌面便携包 + 安卓 APK + Release
├─ scripts/
│  ├─ fetch-components.mjs    从组件源站下载组件包到本地并生成 components/catalog.json
│  ├─ fetch-components-from-release.mjs 从 components-v1 Release 资产下载并校验组件包
│  ├─ debrand-plugins.mjs     去品牌 + 重新打包 + 生成 catalog.json + 校验
│  ├─ gen-icons.mjs           生成三端品牌图标（零依赖 PNG 编码）
│  ├─ sync-shared.mjs         同步共享核心库到电脑端 / 网页端 / 安卓端
│  ├─ sync-android-assets.mjs 同步目录与图标到安卓端 assets
│  └─ pack-desktop.mjs        用本地 Electron 运行时生成 Windows 便携版（支持 --version）
├─ dist/
│  └─ 星匣工具箱-win32-x64/    已打包好的电脑端便携版，运行 星匣工具箱.exe 即可
└─ README.md
```

---

## GitHub 工作流（自动构建与发布）

`.github/workflows/deploy.yml` 参考 `zhixiaotx/muyuanyihua` 项目的发布流水线，按本项目三端架构适配：

- **触发方式**：推送到 `main` / `master`、推送 `v*` 标签、或在 Actions 页面手动 `workflow_dispatch`。
- **prepare-version**：读取 `apps/desktop/package.json` 作为基础版本；推送 `v*` 标签时直接使用该标签；普通推送自动递增补丁版本（首次为 `v1.0.0`，之后 `v1.0.1`…），同时输出 `version_number` 与 `build_number`（run number）。标签与 Release 由流水线自动创建。
- **build-web-and-gh-pages**：不打包组件包；把 `apps/web/` 应用外壳、`plugins/`（`catalog.json` / `icons` / `zpk`）与 `components/catalog.json` 组装成轻量静态站点 `web_dist/`，并在组装时把组件目录里的 `package` 字段改写为 `components-v1` Release 资产直链，再通过官方 Pages 动作部署到 GitHub Pages（含 `.nojekyll`、`version.txt`）。网页端所有目录、图标、插件包与 Service Worker 均已改为相对路径，兼容项目页子路径部署。
- **build-desktop-releases**（windows-latest）：不下载也不打包组件包；在 CI 安装 Electron 33.4.11 运行时与 `rcedit`，执行 `node scripts/pack-desktop.mjs --version <版本号>` 生成 Windows 便携版（写入图标、产品名与版本信息资源，资源目录只包含 `components/catalog.json`），并压缩为 `starbox-<版本>-windows-x64-portable.zip` 上传产物。
- **build-android-apk**（ubuntu-latest）：安装 JDK 17、Flutter 3.24.5 与 Android SDK（platform 34 / build-tools 34.0.0），运行 `sync-shared` 与 `sync-android-assets` 后同步版本到 `pubspec.yaml`，执行 `flutter build apk --release`，产出 `starbox-<版本>-android.apk`。支持可选的固定签名 Secrets：`ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`（未配置时使用工程内 debug 签名构建 Release 包）。
- **github-release**：下载桌面便携包与安卓 APK，生成含版本号、构建时间、更新提交记录与三端安装说明的 Release Notes，通过 `softprops/action-gh-release` 创建/更新对应版本的 GitHub Release 并上传全部产物。

使用前准备：

1. 仓库 **Settings → Pages → Build and deployment** 建议设为 **GitHub Actions**（工作流中的 `configure-pages` 也会尝试自动启用）。
2. 工作流默认权限为 `contents: write`、`pages: write`、`id-token: write`，无需额外配置即可推送 Release；若组织策略限制，请在仓库 Actions 权限中放行。
3. 安卓正式签名可在 **Settings → Secrets and variables → Actions** 配置上述 4 个签名 Secrets。
4. 组件包发布在独立 Release `components-v1` 中（资产命名：`<id>-<version>-<executable>`，例如 `ffmpeg-8.1.2-ffmpeg.exe`）。三端构建产物均不包含组件包，构建时无需下载；应用运行时由组件中心按需从该 Release 下载并校验 sha256。组件版本更新时用 `gh release upload components-v1 <新文件> --clobber` 替换对应资产并同步 `components/catalog.json` 的版本/大小/sha256。本地开发仍可执行 `node scripts/fetch-components-from-release.mjs` 预缓存组件包。

---

## 二、电脑端（Electron）

### 直接使用

运行 `dist/星匣工具箱-win32-x64/星匣工具箱.exe`。

三端统一功能矩阵（11 个模块，全部在本地完成）：

- **首页概览**：品牌 Hero、公告横幅、统计卡片（账号/插件/组件/任务/快捷入口/未读公告）、11 个功能入口、精选插件、常用工具。
- **账号工作台**：多平台账号管理（11 个平台预设 + 自定义平台）、分组、平台库、自定义字段模板、账号档案与动态字段、Cookie 捕获与编辑（内嵌隔离浏览器窗口，可读取/粘贴/解析/保存并注入）、Cookie 工具箱（解析/格式化/批量导出）、批量导入预览（TSV/CSV 自动识别表头与字段）、批量导出（CSV/JSON/Cookie JSON/Cookie 文本）、批量管理（换分组/导出/打开/绑定插件/清缓存/删除）、备份导出与导入恢复、账号详情绑定窗口插件。
- **插件中心**：282 个插件，按名称/描述/ID 搜索，按分类筛选；点卡片看详情，支持一键「安装到本地」；右上角「从文件安装」可导入任意 `.zpk`；「已安装」标签支持打开 / 停止 / 查看详情与运行日志 / 打开插件目录 / 卸载。
- **组件中心**：5 个运行组件（FFmpeg 8.1.2、yt-dlp 2026.12.12、QuickJS 0.18.0、红果解码器 librempeg 1.0.0、Sandboxie-Plus 1.19.2）**不随安装包分发**；点击「安装到本地」时优先使用本地缓存 `components/packages`，没有缓存则从 `components-v1` Release 资产按需下载并校验 sha256，再安装到 `%APPDATA%/星匣工具箱/tools/<id>/<version>/win32-x64/<可执行文件>`，插件（音视频处理、解析下载、程序多开等）自动识别；支持更新、卸载、打开所在位置。组件中心同时启动一个只监听 `127.0.0.1` 的本地组件市场服务，兼容插件 kit 自带的 `tools.install()` / `tools.list()` / `tools.status()`，本地无缓存时下载接口会 302 跳转到 Release 资产。
- **下载中心**：插件通过 `ctx.download()` 与市场插件包下载统一进入下载任务列表，显示进度、速度，支持暂停/继续/取消/重试/移除/清空已结束。
- **应用中心**：独立程序与快捷入口管理、平台导航。
- **本地工具箱（10 个离线工具）**：JSON 格式化、Base64 编解码、URL 编解码、时间戳转换、哈希（SHA-256/SHA-1/SHA-512）、文本统计、正则测试、Cookie 解析、UUID / 随机密码、编码转换（UTF-8 / Base64 / URL / Unicode）。
- **个人中心**：本地账户注册/登录/改密、会员套餐开通、卡密生成与兑换（`SBX-XXXXX-XXXXX-XXX` 带校验）、订单记录、授权/权益记录、邀请码与邀请列表、设备管理、桌宠挂件。
- **社区聊天室**：本地留言板（发送、清空）。
- **公告与需求/问题反馈**：3 条本地公告与已读状态、软件需求提交与列表、关联插件的问题反馈。
- **设置与诊断**：下载目录、启动模式保持器（Keeper / 插件模式）、插件市场与组件目录、备份与恢复、清理缓存、创建快捷方式、导出诊断包（脱敏 JSON）、日志查看/复制/清空、进程信息、检查更新、关于。

> 说明：原先依赖旧站在线的会员/反馈/公告/社区/应用中心等功能均以本地离线等价方式实现，功能完整可用，数据仅保存在本机。

用户数据位置：`%APPDATA%/星匣工具箱/`（`plugins/` 为已安装插件，`plugin-data/<插件id>/` 为插件数据，`tools/` 为已安装组件，`settings.json` 为设置，`plugins/registry.json` 为插件安装注册表，`tools/registry.json` 为组件安装注册表）。

### 组件中心与本地组件包

- 组件目录：`components/catalog.json`（纳入 Git 仓库；桌面端打包到 `resources/components/catalog.json`，网页端部署到 `components/catalog.json`）
- 组件包：不纳入 Git / LFS 仓库，作为独立 Release **`components-v1`** 的资产发布（`ffmpeg-8.1.2-ffmpeg.exe`、`yt-dlp-2026.12.12-yt-dlp.exe`、`quickjs-0.18.0-qjs.exe`、`librempeg-1.0.0-librempeg.exe`、`sandboxie-plus-1.19.2-Sandboxie-Plus-x64-v1.19.2.exe`）
- **构建产物不打包组件包**：电脑端便携版 zip、网页端 Pages 站点、安卓 APK 均不包含组件包文件；电脑端仅在资源目录携带 `catalog.json`，网页端构建时把目录中的 `package` 改写为 Release 资产直链
- 运行时按需下载：
  - 电脑端组件中心：本地缓存 `components/packages` 优先；缺失时从 Release 资产流式下载到临时文件并校验 sha256 后安装，本地组件市场下载接口在无缓存时 302 跳转到 Release 资产；
  - 网页端：目录中已是 Release 资产直链，由浏览器下载管理器直接下载并保存；本地开发服务器在本地缺少包时同样 302 跳转到 Release 资产；
  - 安卓端：按配置的服务器获取组件目录与包（或由服务器/目录指向 Release 资产），不随 APK 打包
- 本地预缓存（可选）：`node scripts/fetch-components-from-release.mjs`（按 `components/catalog.json` 下载到 `components/packages/<id>/<version>/<可执行文件>` 并校验大小与 sha256；本地已存在且校验通过则跳过）
- 可选环境变量：`STARBOX_COMPONENTS_TAG`（默认 `components-v1`）、`STARBOX_COMPONENTS_REPO`（默认当前 `GITHUB_REPOSITORY` 或 `zhixiaotx/StarBox`）
- 从原组件源站重新生成目录/包仍可使用：`node scripts/fetch-components.mjs --source <组件源站地址>`（随后需将新组件作为资产上传到 `components-v1`）
- 插件侧兼容：
  - 插件 kit 的 `tools.resolve(name)` / `tools.status(name)` / `tools.list()` 直接读取同一份 `%APPDATA%/星匣工具箱/tools/registry.json`，组件中心安装后立即生效；
  - `ctx.host.tools` 提供 `list / status / resolve / path / install`，`install` 优先使用本地缓存，缺失时从 Release 资产下载并回传进度；
  - `ctx.marketUrl` 指向电脑端内置的本地组件市场服务，有本地缓存时离线安装，无缓存时跳转 Release 资产下载。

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
node scripts/pack-desktop.mjs --electron "D:/path/to/electron-runtime" --rcedit "D:/path/to/rcedit-x64.exe" --version 1.0.0
```

也可以用 `apps/desktop/package.json` 里的 electron-builder 配置打安装包（`npm run pack`，即 `electron-builder`）。

---

## 三、网页端（PWA）

```bash
node apps/web/server.mjs        # 默认 http://127.0.0.1:8787
# 可指定端口与监听地址：
PORT=9000 HOST=0.0.0.0 node apps/web/server.mjs
```

- 服务器把 `/market/*` 映射到 `plugins/`、`/components/*` 映射到 `components/`，网页端可直接浏览插件市场与组件中心、下载 `.zpk` 插件包与组件原始包。
- 网页端使用与电脑端相同的共享核心库 `shared/starbox-core.js`（构建时同步为 `apps/web/core.js`），实现与电脑端一致的 11 个功能模块：首页、账号工作台、插件中心（市场 / 已安装）、组件中心、下载中心、应用中心、本地工具 10 个、个人中心、社区聊天室、公告与需求/反馈、设置与诊断。全部数据保存在浏览器 `localStorage`（键 `starbox.web.v1`），支持刷新后持久化与离线使用。
- 浏览器支持时，页面右上角会出现「安装到应用」（PWA），`sw.js` 会缓存应用外壳与目录，离线也能打开；若浏览器不弹出安装提示，会提示通过浏览器菜单「安装应用 / 添加到主屏幕」。
- 部署为静态站点时，把 `plugins/catalog.json`、`plugins/icons/`、`plugins/zpk/` 复制为站点下的 `market/catalog.json`、`market/icons/`、`market/zpk/`，把 `components/` 复制为站点下的 `components/` 即可（无需后端）。
- 电脑端与安卓端均针对 390px 手机视口做了响应式适配（侧栏抽屉化、卡片单列、底部导航/工具栏不溢出）。

### 网页端能力边界（如实说明）

- 浏览器安全模型不允许网页内嵌跨域登录页并自动读取 Cookie，因此账号工作台提供「打开登录页（新窗口）+ Cookie 助手」：可粘贴 Cookie 文本/原始请求头/JSON 并解析预览、保存注入，也提供 Cookie 工具箱与批量导入导出。
- 网页端「安装插件」= 下载 `.zpk` 插件包到浏览器保存路径并登记为已安装；实际运行插件请在电脑端插件中心「从文件安装」。
- 网页端下载由浏览器保存机制接管（流式读取进度 + Blob 保存）；暂停/继续/重试会重新发起下载。
- 网页端组件中心下载的是组件原始可执行文件，需要时由用户在电脑端使用；组件中心、应用中心、检查更新等需要网页端服务器地址可访问。

---

## 四、安卓端（Flutter）

工程位置 `apps/android/`，实现与电脑端、网页端一致的功能矩阵（本地离线完整版）：

- **首页**：品牌 Hero、公告横幅、6 项统计、10 个功能入口、精选插件横向列表、10 个常用工具快捷入口、关于。底部导航支持启动模式保持器（Keeper：[首页/账号/插件/工具/我的]；插件模式：[首页/插件/工具/我的]）。
- **账号工作台**：分组筛选与搜索、账号卡片与批量栏（换分组/导出 Cookie/导出账号/绑定插件/清缓存/删除）、添加/编辑账号（平台预设、分组、自定义字段与建议字段）、分组管理、平台库（自定义平台）、字段模板、批量导入预览（TSV/CSV）、导出账号、Cookie 工具箱、备份导出/导入恢复、换分组与批量绑定插件弹窗；账号详情（资料、Cookie 助手、窗口插件绑定、打开登录页）；内嵌 WebView 登录页登录后读取 `document.cookie` 并可合并保存；支持复制 Cookie。
- **插件中心**：合并内置 **14 个安卓 Web 插件**（`assets/android_plugins.json` + `assets/bundled_plugins/*.zpk`，移植并去品牌自原安卓 Web 插件，纯 WebView 原生运行、离线可用）与 282 个电脑端插件目录（`assets/catalog.json`；默认在线刷新地址为公开站点 `https://zhixiaotx.github.io/StarBox`，失败自动回退内置目录）；市场 / 已安装双标签，搜索、分类筛选、下拉刷新。
  - **安卓内置插件**：点击「打开运行（安卓内置插件）」从 APK 解压安装到 `星匣工具箱/plugins/<id>/<version>` 并加载界面；WebView 注入 `window.ZCAndroid` 宿主桥接（协议对齐原安卓壳：`http.request`、`storage.get/set/remove`、`download.start/saveToGallery`、`app.toast/copy/readClipboard/getSharedText/openPlugin`、`device.info/clipboardSet/clipboardGet` 等，基于 Flutter 原生 HTTP/文件/剪贴板实现，绕开浏览器 CORS 限制）；未实现的传感器/手电筒/分贝等接口自动回退插件自身浏览器实现。
  - **电脑端插件**：支持下载 `.zpk` 到 `星匣工具箱/zpk/`（进度/暂停/继续/取消/重试、302 重定向与 sha256 校验）、下载后自动解压安装、已安装打开运行（WebView + `window.__kitBridge` 兼容桥接）；依赖电脑端 Node/Electron 主进程或 Windows 组件的能力在安卓端会返回明确提示；支持重新下载、卸载插件（删除已解压文件）、反馈问题（自动带入插件）。
- **组件中心**：从服务器 `${serverBase}/components/catalog.json` 读取 5 个组件（默认公开 Pages 目录中已是 `components-v1` Release 资产直链），查看版本与哈希说明，下载组件包到 `星匣工具箱/components/`（支持重定向与 sha256 校验），支持进度与已下载记录、移除记录、复制下载地址。
- **下载中心**：插件/组件下载任务统一管理，显示进度、大小、状态、保存路径，支持暂停/继续/取消/重试/移除/清空已结束/清空全部。
- **应用中心**：自定义 URL 快捷入口（添加/打开/移除、合法性校验）+ 平台导航（打开 / 复制网址）。
- **本地工具（10 个）**：WebView 加载离线页 `assets/web/tools.html`，引入共享核心库 `assets/web/core.js`，实现 JSON、Base64、URL、时间戳、哈希、文本统计、正则、Cookie 解析、UUID/随机密码、编码转换；首页常用工具可直接定位到对应工具。
- **我的（个人中心）**：本地账号注册/登录/退出；已登录后 4 个标签：会员与卡密（4 个套餐开通、订单、权益记录、生成本地体验卡密并兑换）、邀请好友（邀请码复制/绑定/邀请列表）、账号与设备（修改密码、设备信息、本地存储说明）、桌宠设置（开关/形象/名字，页面右下角显示可关闭的宠物挂件）；并含设置、公告需求、聊天室、下载中心、组件中心、应用中心入口。
- **社区聊天室**：本地气泡留言板（发送 / 清空）。
- **公告与需求/问题反馈**：3 条本地公告与已读/全部已读；软件需求提交与删除；问题反馈关联已安装插件、提交与删除。
- **设置与诊断**：服务器地址配置（默认公开站点 `https://zhixiaotx.github.io/StarBox`，真机无需电脑端或模拟器地址即可下载插件/组件；也可改为自建镜像）、刷新目录、启动模式保持器、备份入口、清空 Cookie 缓存、检查更新、诊断信息、导出诊断包（脱敏 JSON，保存到应用文档 `starbox_exports` 并可复制）、查看/复制/清空日志、关于。

### 安卓端能力边界（如实说明）

- 本地交付环境没有 Flutter / Android SDK，安卓端源码通过 GitHub Actions（JDK 17 + Flutter 3.24.5 + Android SDK 34）编译生成 APK；本地未做真机运行验证。
- 安卓端不依赖第三方加密包，SHA-256 / FNV / 卡密校验算法为纯 Dart 实现，输出格式与共享核心库一致。
- 受系统 WebView 与浏览器同源策略限制，内嵌登录页只能读取 `document.cookie`，`HttpOnly` Cookie 需在登录后手动粘贴到 Cookie 助手保存（界面中已有说明）。
- 安卓端无系统文件选择器依赖，导入采用粘贴文本/剪贴板方式；导出文件写入应用文档目录 `starbox_exports`，可复制内容并自行分享。
- **安卓 Web 插件（14 个内置）**：按原安卓壳的机制在 WebView 中运行，不依赖 Node/Electron；HTML/CSS/JS 界面 + `window.ZCAndroid` 原生桥接（HTTP 请求、本地 KV 存储、dataURL/URL 下载到应用文档 `星匣工具箱/downloads`、剪贴板、Toast、设备信息等），离线可用；文件/下载保存在应用文档目录。
- **电脑端插件（282 个）**：`.zpk` 会下载到 `星匣工具箱/zpk/` 并解压到 `星匣工具箱/plugins/<id>/<version>/`，可在安卓端打开 WebView 兼容界面（设置读写、剪贴板、窗口关闭等 `kit:*` 基础桥接）；其 Node/Electron 主进程与 Windows 本地组件（FFmpeg、yt-dlp、Sandboxie-Plus 等）无法在 Android 原生执行，调用此类方法会返回明确的「安卓端暂不支持插件主进程方法」提示，纯界面/离线配置类功能可正常展示与操作。
- 默认使用公开 Pages 站点下载插件与组件目录，离线时插件目录自动回退到内置 `assets/catalog.json`；如公开站点不可达，可在「设置与诊断」改为自建镜像地址。

### 构建 APK（需要 Flutter 3.10+ 与 Android SDK）

```bash
cd apps/android
flutter pub get

# 工程已内置 Gradle 8.6 Wrapper（gradlew / gradlew.bat / gradle-wrapper.jar）与各密度启动图标；
# 如后续升级 Flutter / AGP 需要重建平台脚手架，可执行：
flutter create --platforms=android --org com.starbox --project-name starbox_toolbox .

flutter build apk --release
# 产物：build/app/outputs/flutter-apk/app-release.apk
```

> 说明：本地交付环境没有 Flutter / Android SDK，因此没有在本地直接编译出 APK；源码、Gradle 配置与 Gradle Wrapper、各密度启动图标、离线工具页与依赖清单均已准备齐全，推送后可由 GitHub Actions 自动构建 APK。`android/app/build.gradle` 默认沿用模板的 debug 签名，正式发布建议在 Actions Secrets 配置固定签名（参见「GitHub 工作流」章节）。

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
2. **在线服务**：旧品牌域名统一替换为保留示例域名 `starbox.example`。宿主自身的会员、反馈、公告、社区、应用中心等已全部改为本地离线等价实现（功能完整可用）；个别插件内部硬编码访问旧站 API 的联网子功能在离线时仍会提示失败，不依赖云端的核心功能可正常使用。
3. **平台**：原插件绝大多数声明 `platforms: ["windows"]`，本交付的电脑端便携版为 Windows；macOS / Linux 可使用 `apps/desktop` 源码在对应平台自行构建。安卓端为 Flutter 源码（未编译），网页端为 PWA。
4. **外部组件**：FFmpeg、yt-dlp、QuickJS、红果解码器、Sandboxie-Plus 5 个组件不随构建产物（web / Windows / 安卓）打包；电脑端组件中心优先使用本地缓存，缺失时从 `components-v1` Release 资产按需下载并校验 sha256，安装后插件 kit 的 `tools.resolve/status/list` 可直接识别。网页端/安卓端组件中心负责按需下载原始组件包，插件运行宿主仍为电脑端；首次安装需要可访问 GitHub Release 资产。
5. **视频号下载**：自研 `com.mysph.sphdl` 1.1.0 的单条/批量解析下载已在先前实测通过；作者作品接口受视频号官方限制时，插件按设计给出替代方案（批量粘贴链接）。
6. **组件中心**：组件包均为 Windows `win32-x64` 可执行文件（来自组件源站最新版本）；Sandboxie-Plus 为安装程序形态，需按插件引导完成或按其自身许可使用。组件包不随构建产物分发，组件中心使用本地缓存或按需从 `components-v1` Release 资产下载；插件自身界面里的「组件市场」入口通过本地组件市场服务工作（无本地缓存时跳转 Release 资产）。
7. **网页端 / 安卓端**：两端的浏览器/WebView 安全模型限制详见各自章节的「能力边界」，均为三端功能完整对齐下的本地等价实现。

---

## 六、已完成的实测记录

- 打包版 `dist/星匣工具箱-win32-x64/星匣工具箱.exe` 启动正常，首页、插件中心、本地工具、下载任务、设置渲染正常，无控制台报错。
- 282 个插件全部出现在市场；在干净的用户数据下依次安装并打开：
  - `com.starbox.aippt`（AI 一键生成可编辑 PPT，体积较大的旧插件）→ 窗口正常打开；
  - `com.mysph.sphdl`（自研视频号下载 1.1.0）→ 窗口正常，界面为「链接下载 / 作者全部视频 / 下载任务 / 设置」；
  - `com.starbox.sph`（旧版视频号下载，kit 插件）→ 正常启动并创建窗口；
  - `com.demo.douyintool`（非 kit 旧插件，抖音工具箱）→ 正常启动并创建窗口，数据写入 `plugin-data/com.demo.douyintool`。
- 网页端：`/market/catalog.json`、`/market/icons/*`、`/market/zpk/*`、`/components/catalog.json`、`/components/packages/*` 均返回 200；Chrome 无头渲染桌面与移动视口均正常，市场显示 282 个插件、组件 5 个、11 个导航视图。
- 网页端全流程自动化实测（Chrome headless + CDP）：
  - 账号工作台：添加/编辑/平台与自定义字段、分组管理、平台库、字段模板、Cookie 解析与保存注入、批量导入预览与导入、导出（CSV/JSON/Cookie）、批量换分组/绑定/清缓存/删除、备份导出与导入恢复；
  - 插件中心 / 组件中心 / 应用中心 / 下载中心：搜索与分类、详情、下载（暂停/继续/取消/重试）、已安装搜索与卸载重下、组件下载记录与移除、应用快捷入口添加/打开/移除与非法地址校验、下载任务清理；
  - 个人中心 / 聊天室 / 公告与需求反馈：注册登录、套餐开通、卡密生成与兑换、订单与授权、邀请绑定与列表、改密、设备、桌宠开关与拖动关闭、聊天发送清空、公告已读、需求与反馈提交删除；
  - 本地工具 10 个：JSON/Base64/URL/时间戳/哈希/文本统计/正则/Cookie/UUID 密码/编码转换全部通过（含非法输入提示）；
  - 设置与诊断：启动模式切换、备份、检查更新、诊断信息、日志、导出诊断 JSON、清缓存、PWA 注册；刷新后 localStorage 数据完整持久化；390×844 手机视口各页面无横向溢出（工具标签栏为有意横向滚动）。
- 电脑端最终打包版实测（CDP 驱动）：插件 282、组件 5、导航 11 项；插件安装与详情页卸载按钮、确认、卸载后状态复位与弹窗关闭正常；桌宠挂载/关闭正常；下载中心、10 个本地工具、设置与首页渲染正常，页面无报错；`rcedit` 已写入图标、产品名「星匣工具箱」、版本 1.0.0.0、公司「星匣工作室」等资源。
- 安卓端：完成 11 模块页面与服务层源码（本地数据 StoreService、统一下载 DownloadService、目录 CatalogService、共享核心库离线工具页 `assets/web/tools.html`），通过括号/引号平衡与引用静态检查；受环境限制未编译、未真机实测。

---

## 七、许可证与商业使用

本项目**不是** MIT / Apache-2.0 等允许商用的宽松开源协议，而是采用「保留所有权利」的专有非商业许可，完整条款见根目录 [LICENSE](LICENSE)：

- 著作权归星匣工作室所有，**保留所有权利**；
- 未经事先书面授权，禁止复制、修改、分发、再许可、出售、出租、反向工程、反编译或创建衍生作品；
- **禁止任何形式的商业使用**（销售、收费服务、订阅、广告变现、整合进商业产品或商业服务等）；如需商业授权，请通过仓库所属方或 Issues 联系星匣工作室取得书面许可；
- 个人仅可在非商业目的下试用官方发布的正式二进制版本；
- 随附或兼容的第三方插件与运行组件（FFmpeg、yt-dlp、QuickJS、librempeg、Sandboxie-Plus 等）仍适用其各自许可协议，本协议不替代第三方许可。

`apps/desktop/package.json` 的 `license` 字段已同步改为 `UNLICENSED`（指向 `LICENSE` 中的专有许可）。
- 组件中心（最终打包版实测）：
  - 5 个组件（FFmpeg 8.1.2 / yt-dlp 2026.12.12 / QuickJS 0.18.0 / 红果解码器 librempeg 1.0.0 / Sandboxie-Plus 1.19.2，共 289.8 MB）的 sha256 与组件源站一致，全部随电脑端打包在 `resources/components/`；
  - 组件中心一键安装全部成功（本地校验并复制到 `%APPDATA%/星匣工具箱/tools/<id>/<version>/win32-x64/`，FFmpeg 约 0.6s、其余毫秒级），卸载 / 重装正常；
  - 本地组件市场服务 `http://127.0.0.1:<随机端口>` 的 `tools.php` 返回 5 个组件，`tool_download.php` 下载 quickjs 大小与 sha256 校验通过；
  - 旧插件 `com.demo.videodl` 打开后自动识别「托管 ffmpeg」：日志输出 `使用托管 ffmpeg: ...\tools\ffmpeg\8.1.2\win32-x64\ffmpeg.exe`，说明插件 kit 与组件中心共享同一组件目录。
- 去品牌校验：所有插件文本文件与 manifest 均不含旧品牌字样；交付目录中不含原安装包 exe / apk。
