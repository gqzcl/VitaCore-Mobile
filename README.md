# VitaCore Mobile

[VitaCore (`pavo`)](https://github.com/gqzcl/VitaCore) 的移动端管理客户端，基于 **Expo (SDK 58) + React Native + TypeScript + Expo Router** 构建。

## 核心功能

- **概览（核）**：实时查看 `/healthz` 连接延迟、服务端召回熔断状态与核心记忆计数；支持一键切换服务端默认情境（`full` / `work_isolated` / `incognito`）、快速记录记忆、新建档案及触发夜间离线做梦。
- **统一待审箱**：集中处理夜间做梦提案（先预览采纳后的正文或状态变化，可展开原版本、依据、技术详情、梦境日记与原始差异）、候选事实 / 候选情景 / 记忆修改提案、知识档案库（KB）待审提案与假面课业编辑审批。
- **记忆与墓园**：混合 RRF 召回搜索、情景记忆流水（支持作用域筛选、置顶与遗忘/立墓碑）以及历史死胡同避坑四元组查询。
- **知识档案库（KB）**：分类筛选与检索、Markdown 详情阅读（支持 `[[CODE]]` 双链点击跳转）、关联档案浏览、追加时间线日志以及新建档案。
- **设置与治理**：多服务器配置、连接诊断（`/healthz` + `/mcp`）、生物识别锁（指纹/面容）、L0 人格与宪法只读概览、假面启停与采集开关、记忆抽取模型测试与配置。

## 审阅梦境

在「待审 → 梦境」核对提案。心智模型会保存卡片里的标题和正文，依据供核对。点击卡片顶部勾选或取消，阅读正文和切换详情不会改变选择。提交会一次处理整轮，未勾选项会被驳回，不会留到下次。取消全选后只能整轮驳回，所有决定均需再次确认。

## 心智模型

在「记忆 → 心智模型」浏览当前权限内的页面，按正文、标题或假面搜索。展开后可查看最近一次来源梦境的引文和历史版本，修正内容或切换简报置顶。保存会生成新版本，原梦境因目标已变动无法整轮回滚。版本冲突时请先保留草稿，再下拉刷新。需服务端支持管理员接口 `/admin/api/mental-models`。

梦境审核完成后点「查看写入结果」，可直接查看这一轮涉及的页面。涉及多个假面的历史页面会标注来源。新提案若有同一对话的上一条回复，会在依据中与用户原话分开显示。

## 连接模式

1. **Cloudflare Access（推荐，后端零改动）**：默认调用**手机系统外部浏览器**（复用已保存的密码、通行密钥与 GitHub 登录态），通过 Cloudflare 官方 `edge_token_transfer` 端到端加密通道（同 `cloudflared access login`）自动回传凭证；同时保留内置 WebView 登录作为备用。凭证通过 `expo-secure-store` 安全保存，会话过期时自动提示重新登录。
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
