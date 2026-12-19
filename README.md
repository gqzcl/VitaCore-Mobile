# VitaCore Mobile

[VitaCore (`pavo`)](https://github.com/gqzcl/VitaCore) 的移动端管理客户端，基于 **Expo (SDK 58) + React Native + TypeScript + Expo Router** 构建。

## 核心功能

- **概览（核）**：实时查看 `/healthz` 连接延迟、服务端召回熔断状态与核心记忆计数；支持一键切换服务端默认情境（`full` / `work_isolated` / `incognito`）、快速记录记忆、新建档案及触发夜间离线做梦。
- **统一待审箱**：集中处理夜间做梦提案（支持展开 `DREAMS.md` 日记、`Unified Diff` 与勾选部分采纳）、候选事实 / 候选情景 / 记忆修改提案、知识档案库（KB）待审提案与假面课业编辑审批。
- **记忆与墓园**：混合 RRF 召回搜索、情景记忆流水（支持作用域筛选、置顶与遗忘/立墓碑）以及历史死胡同避坑四元组查询。
- **知识档案库（KB）**：分类筛选与检索、Markdown 详情阅读（支持 `[[CODE]]` 双链点击跳转）、关联档案浏览、追加时间线日志以及新建档案。
- **设置与治理**：多服务器配置、连接诊断（`/healthz` + `/mcp`）、生物识别锁（指纹/面容）、L0 人格与宪法只读概览、假面启停与采集开关、记忆抽取模型测试与配置。

## 连接模式

1. **Cloudflare Access（推荐，后端零改动）**：输入部署好的管理域名后，在内置 WebView 完成现有的 GitHub + Cloudflare Access 登录。客户端会复用会话 Cookie，并在原生请求中携带规范的 `Origin` 与 `Sec-Fetch-Site: same-origin` 请求头；检测到会话过期时自动提示重新登录。
2. **直连 API Key（局域网 / Tailscale）**：填入服务地址与 `PAVO_ADMIN_API_KEY`，密钥通过系统硬件级安全存储（`expo-secure-store`）保存。

## 本地开发与验证

```bash
npm install
npx tsc --noEmit
npm test
npx expo start
```

## 构建 Android APK 与自动发版

### 本地正式签名打包

本机密钥存放在 `~/.config/vitacore-mobile/vitacore-release.jks` 与 `signing.env`（不入库）。通过 Expo Config Plugin [with-android-release-signing.js](./plugins/with-android-release-signing.js) 在 `prebuild` 阶段自动注入签名与版本覆盖逻辑，执行以下命令即可构建并校验签名：

```bash
./scripts/build-release.sh
```

输出产物与 SHA-256 校验文件位于 `dist/`。

### GitHub Actions CI / 自动发版

- **CI（`.github/workflows/ci.yml`）**：每次推送 `main` 或发起 PR 自动运行 `tsc --noEmit`、单元测试和 `expo prebuild` 签名插件校验。
- **自动发版（`.github/workflows/android-release.yml`）**：推送 `v*` 标签即可自动构建正式签名 APK、校验 `apksigner` 证书并发布 GitHub Release（同时支持 `workflow_dispatch` 手动触发）：

```bash
git tag -a v0.2.0 -m "VitaCore Mobile v0.2.0"
git push origin v0.2.0
```

仓库需配置以下 4 个 GitHub Actions Secrets：
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
