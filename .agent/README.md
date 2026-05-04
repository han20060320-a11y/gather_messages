# Agent Deploy Docs

这一组文档构成 EDU-PUBLISH 的 agent 部署与运行规范。

任意支持终端执行的 AI agent 只需读取入口文件即可完成整条部署链路。

## 文件说明

| 文件 | 说明 |
|------|------|
| `SETUP.md` | **主入口**。支持 QQ（Docker）和企业微信（Worker）两种部署方式：环境检测 → 消息接入配置 → 端到端验收 |
| `PUBLISH.md` | 可选的网站部署阶段。仅在本地链路跑通且用户确认后，继续静态站点发布 |
| `SKILLS.md` | 项目级 skill 安装约定。规定从 `EDU-PUBLISH-skills` 安装哪些 skills 到 `./skills/` |

## 使用方式

推荐使用方式：

```text
阅读 .agent/SETUP.md 并按步骤执行。
```

在进入这一步之前，用户应先：

```text
1. 在 GitHub 网页端 fork guiguisocute/EDU-PUBLISH
2. 把自己的 fork clone 到本地
3. 让 agent 在本地仓库根目录读取 .agent/SETUP.md
```

## 链路概览

```
SETUP.md
  → 企业微信自建应用创建与配置
  → Cloudflare Worker 部署（wrangler deploy）
  → 回调 URL 配置与验证
  → 消息测试、KV 同步、归档验证
  → 端到端验收结论
  → PUBLISH.md（可选）
    → 询问是否继续网页部署
    → CF Pages Git 直连 / GitHub Actions / 其它平台
```

## 目录结构依赖

部署过程会创建/使用以下目录：

```
gather-messages/
├── skills/                    # 项目级 skills（本地依赖，gitignore）
├── archive/                   # 消息归档落盘（gitignore 内容）
├── workers/wework-receiver/   # 企业微信消息接收 Worker
└── public/generated/          # 编译产物（gitignore）
```
