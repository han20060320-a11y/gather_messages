# SETUP — Agent 可执行部署指引（企业微信版）

> **你是一个 AI agent，正在阅读本文件以完成 Gather Messages 项目的自动化部署。**
> 按下面的步骤顺序执行。遇到需要用户输入的地方，停下来等用户回复。

## 前置条件

- 用户已经在 GitHub 网页端 fork 了项目仓库
- 当前工作目录已经是用户 fork 下来的项目根目录（含 `config/`、`content/`、`scripts/` 等）
- 用户已有一个企业微信管理员账号
- 用户已注册 Cloudflare 账号

---

## Step 0：确认当前目录与 fork 状态

先确认当前目录就是用户 fork 下来的仓库根目录：

```bash
git rev-parse --show-toplevel
git branch --show-current
git remote -v
ls config/site.yaml config/subscriptions.yaml config/widgets.yaml
```

应满足：

- `origin` 指向用户自己的 fork

> 如果用户还没有 fork 或 clone，先让用户去 GitHub 网页端 fork，再把 fork clone 到本地。

---

## Step 1：环境检测

```bash
# 检查 Node.js 版本 (需要 >= 22)
node -v

# 检查 pnpm
command -v pnpm > /dev/null 2>&1 && echo "PNPM_OK" || echo "NEED_PNPM"

# 检查 wrangler
command -v npx > /dev/null 2>&1 && echo "NPX_OK" || echo "NEED_NPX"
```

如果 pnpm 未安装：
```bash
npm install -g pnpm
```

---

## Step 2：安装项目依赖

```bash
pnpm install
```

---

## Step 3：创建企业微信自建应用

告诉用户执行以下操作：

> 请登录 [企业微信管理后台](https://work.weixin.qq.com/wework_admin/frame#apps)，完成以下步骤：
>
> **3a. 创建自建应用**
> 1. 进入「应用管理」→「自建」→「创建应用」
> 2. 填写应用名称（如"通知助手"）和可见范围
> 3. 创建完成后，记录以下信息：
>    - **CorpID**（在「我的企业」页面底部）
>    - **AgentID**（应用详情页顶部）
>
> **3b. 配置接收消息**
> 1. 在应用详情页 →「接收消息」→「设置API接收」
> 2. 先不要填 URL — 等 Worker 部署完成后再填
> 3. 随机生成 **Token**（建议 10-32 位英文字母或数字）
> 4. 随机生成 **EncodingAESKey**（点"随机生成"按钮，43 位）
> 5. 先**不要点保存**，我们后面会回来配置
>
> 请将 CorpID、AgentID、Token、EncodingAESKey 告诉我。

等待用户提供这些信息，存储到 `.env` 文件中：

```bash
# 在 .env 文件中写入
echo "WEWORK_CORP_ID=<用户提供的CorpID>" >> .env
echo "WEWORK_TOKEN=<用户提供的Token>" >> .env
echo "WEWORK_ENCODING_AES_KEY=<用户提供的EncodingAESKey>" >> .env
echo "WEWORK_AGENT_ID=<用户提供的AgentID>" >> .env
```

---

## Step 4：部署 Cloudflare Worker

### 4a. 创建 KV 命名空间

```bash
cd workers/wework-receiver
npx wrangler kv:namespace create "WEWORK_MESSAGES"
```

记录输出的 `id`，更新 `workers/wework-receiver/wrangler.toml` 中 `[[kv_namespaces]]` 的 `id` 字段。

### 4b. 设置 Worker 密钥

```bash
npx wrangler secret put WEWORK_TOKEN
# 提示时输入用户提供的 Token

npx wrangler secret put WEWORK_ENCODING_AES_KEY
# 提示时输入用户提供的 EncodingAESKey
```

### 4c. 更新 wrangler.toml 中的 CorpID

编辑 `workers/wework-receiver/wrangler.toml`，将 `WEWORK_CORP_ID` 的值设为用户提供的 CorpID。

### 4d. 部署 Worker

```bash
npx wrangler deploy
```

记录输出的 Worker URL（格式：`https://wework-receiver.<your-subdomain>.workers.dev`）。

### 4e. 确认 Worker 正常运行

```bash
curl -s "https://<worker-url>/callback" | head -5
# 预期返回 "Missing echostr" (400) — 这说明 Worker 在运行
```

---

## Step 5：配置企业微信回调 URL

现在回到企业微信管理后台，完成回调配置：

> 请在「接收消息」→「设置API接收」中填写：
> - **URL**: `https://<worker-url>/callback`
> - **Token**: 之前生成的 Token
> - **EncodingAESKey**: 之前生成的 EncodingAESKey
>
> 点击「保存」，企业微信会发送验证请求到 Worker。
> 如果配置正确，应该显示「保存成功」。

如果保存失败：
- 检查 Worker URL 是否正确
- 检查 Token 和 EncodingAESKey 是否一致
- 查看 Worker 日志：`npx wrangler tail`

验证成功后，在企业微信管理后台：
1. 进入「应用管理」→ 应用详情 →「可见范围」
2. 将应用添加到需要监听的群聊中
3. 在目标群聊中，将应用添加为群成员

---

## Step 6：端到端消息测试

**告诉用户**：

> 请在已添加应用的群中发送一条测试消息。

发送后，验证消息链路：

### 6a. 检查 KV 存储

```bash
TODAY=$(date +%Y-%m-%d 2>/dev/null || echo "手动输入今天日期")
cd workers/wework-receiver
npx wrangler kv:key get "wework:messages:$(node -e "console.log(new Date().toISOString().slice(0,10))")" --namespace-id=<KV_NAMESPACE_ID>
```

### 6b. 同步到本地 archive

回到项目根目录，运行同步脚本：

```bash
node scripts/sync-wework-kv.mjs
```

检查输出：
```bash
cat archive/$(node -e "console.log(new Date().toISOString().slice(0,10))")/messages.md
```

**成功标志**：
- KV 中有新消息
- 本地 `archive/YYYY-MM-DD/messages.md` 中出现了测试消息
- 消息格式与 `BOT_RULES.md` 中定义的一致

---

## Step 7：配置 KV 同步环境变量

在 `.env` 中补全 Cloudflare 相关变量，确保 Agent 后续可自动同步：

```bash
# 获取 KV Namespace ID
cd workers/wework-receiver && npx wrangler kv:namespace list

# 获取 Account ID (32位hex)
# 方法：Cloudflare Dashboard 首页右侧 → Account ID
# 或: wrangler whoami (需要先 npx wrangler login)
```

更新 `.env`：
```bash
CF_KV_NAMESPACE_ID=<KV_NAMESPACE_ID>
CF_API_TOKEN=<创建有 Workers KV 读权限的 API Token>
CF_ACCOUNT_ID=<Account ID>
```

---

## Step 8：输出验收结论

根据以上检查结果，向用户输出结论：

```
## 部署验收结论

### 企业微信消息链路
- [ ] 企业微信自建应用已创建
- [ ] Worker 已部署
- [ ] 回调 URL 配置成功
- [ ] KV 存储写入正常
- [ ] 同步脚本落盘正常

### 环境
- [ ] Node.js >= 22
- [ ] pnpm 已安装
- [ ] 项目依赖已安装
- [ ] .env 配置完整

### 常用运维命令
- 查看 Worker 日志：cd workers/wework-receiver && npx wrangler tail
- 重新部署 Worker：cd workers/wework-receiver && npx wrangler deploy
- 同步消息：node scripts/sync-wework-kv.mjs
- 同步全部消息：node scripts/sync-wework-kv.mjs --all
- 列出可用日期：node scripts/sync-wework-kv.mjs --list
- 查看本地归档：ls archive/$(node -e "console.log(new Date().toISOString().slice(0,10))")/
```

---

## Step 9：前端构建验证

验收通过后，验证前端项目能否正常构建：

```bash
pnpm install
pnpm run build
```

**如果构建报错**：
- 阅读错误信息，尝试修复
- 常见问题：Node.js 版本不对（需要 22）、缺少依赖、配置文件格式错误
- 修复后重新 `pnpm run build` 直到构建成功

---

## Step 10：本地预览与清空 Demo 数据

启动开发服务器让用户预览前端效果：

```bash
pnpm run dev
```

**告诉用户**：

> 前端开发服务器已启动，请访问 http://localhost:3000 查看效果。
> 当前展示的是项目自带的 Demo 数据。是否需要清空这些 Demo 内容？

### 如果用户选择清空

```bash
rm -rf content/card/demo/
rm -rf public/attachments/demo/
rm -f content/card/covers/*
rm -f public/covers/*
```

> 不要把 `config/subscriptions.yaml` 清空为 `units: []` 或空数组。

重新构建：
```bash
pnpm run build
pnpm run dev
```

如果用户希望进一步收缩到"最小可编译空内容态"，把 `config/subscriptions.yaml` 改为：

```yaml
categories:
  - 其它分类

schools:
  - slug: empty-campus
    name: 空白站点
    short_name: 空白
    order: 1
    icon: /img/default-unit-icon.svg
    subscriptions:
      - title: 待接入
        enabled: false
        order: 1
        icon: /img/default-unit-icon.svg
```

---

## Step 11：自定义站点配置与订阅源

向用户输出以下指引：

> 本地预览确认无误后，通过修改 `config/` 目录下的 YAML 文件来定制站点：
>
> **1. 站点信息（`config/site.yaml`）**
> - `site_name` / `site_short_name`：网站名称及简称
> - `organization_name`：你的大学/组织名
> - `footer` / `seo`：页脚链接、SEO 描述
> - `palette.preset`：主题色（red/blue/green/amber）
>
> **2. 订阅源（`config/subscriptions.yaml`）**
> 这是最重要的文件：
> - `categories`：通知分类枚举
> - `schools`：学院/单位层级，每项需要 slug + name
> - `subscriptions`：具体的群聊订阅源，`title` 会与消息中的群名匹配
>
> 修改 YAML 后**重新执行 `pnpm run dev`** 使配置生效。

---

## Step 12：询问是否继续部署网页

先停止开发服务器（Ctrl+C），然后询问用户：

> 消息接收链路已经跑通，前端也已验证。是否继续把站点部署为可访问的网页？

如果用户确认，继续阅读同目录下的 `PUBLISH.md`。

---

## 故障排查速查

| 症状 | 排查 |
|------|------|
| 回调 URL 验证失败 | 检查 Worker URL 是否正确；确认 Token 和 EncodingAESKey 与 wrangler secret 一致 |
| Worker 接收不到消息 | 检查应用是否已添加到群；检查可见范围设置 |
| KV 无数据 | `npx wrangler tail` 查看 Worker 日志；确认 CorpID 是否正确 |
| sync 脚本报错 | 检查 `.env` 中的 `CF_API_TOKEN`、`CF_ACCOUNT_ID`、`CF_KV_NAMESPACE_ID` 是否正确 |
| archive/ 无内容 | 检查 sync 脚本是否正常执行；检查 KV 中是否有数据 |
| 构建失败 | 检查 Node.js >= 22；删除 `node_modules` 重新 `pnpm install` |
| 端口冲突 | 修改 `vite.config.ts` 中的 dev server 端口 |
