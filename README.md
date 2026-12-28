# Acc 匿名封禁统计站

项目由 GitHub Pages 静态前端 + Cloudflare Worker 接收 API + GitHub 仓库存储组成。

## 数据字段

- 手机型号
- 安卓版本
- 封禁时长
- 封禁理由
- 日期
- 服务端自动生成的提交时间

不收集游戏账号、手机号、真实姓名、外挂配置或 Root 处理方式等个人或规避检测相关信息。

## 一、仓库结构

- `docs/`：GitHub Pages 网站
- `worker/`：Cloudflare Worker API
- `data/records/`：每条提交单独保存为 JSON（首次提交后自动创建）

## 二、配置 GitHub 仓库

仓库：`https://github.com/fak3adm1n/Acc`

将本项目文件放到仓库 `main` 分支根目录。

在 GitHub 仓库中打开 **Settings → Pages**：
1. Build and deployment 选择 `Deploy from a branch`
2. Branch 选择 `main`
3. Folder 选择 `/docs`
4. 保存

网站地址通常为：

`https://fak3adm1n.github.io/Acc/`

## 三、创建 GitHub Fine-grained Token

建议创建专用 Fine-grained personal access token：
1. GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens
2. Repository access 仅选择 `fak3adm1n/Acc`
3. Repository permissions 中只给 **Contents: Read and write**
4. 不要授予 Administration、Actions、Issues 等无关权限
5. 创建后复制 Token。不要把 Token 放进 `docs/`、前端 JS 或公开仓库。

## 四、部署 Worker

需要安装 Node.js 与 Wrangler，或使用 Cloudflare Dashboard 的 Workers 在线编辑器。

命令行方式：

```bash
cd worker
npm install -g wrangler
wrangler login
wrangler secret put GITHUB_TOKEN
wrangler deploy
```

粘贴上一步创建的 Token 作为 `GITHUB_TOKEN` Secret。

`worker/wrangler.toml` 已配置：
- `GITHUB_OWNER = fak3adm1n`
- `GITHUB_REPO = Acc`
- `GITHUB_BRANCH = main`
- `ALLOWED_ORIGIN = https://fak3adm1n.github.io`

部署成功后，Wrangler 会显示 Worker URL，例如：

`https://acc-ban-stats-api.<你的子域>.workers.dev`

## 五、配置前端 API 地址

编辑 `docs/config.js`：

```js
window.APP_CONFIG = {
  API_BASE_URL: "https://acc-ban-stats-api.<你的子域>.workers.dev"
};
```

提交并推送到 GitHub。等待 Pages 部署完成后访问：

`https://fak3adm1n.github.io/Acc/`

## 六、验证

打开：

`https://你的-worker-url/api/health`

应返回：

```json
{"ok":true}
```

网站提交一条测试记录后，检查仓库 `data/records/`，应出现一个独立 JSON 文件。前端记录列表通过 Worker 读取这些 JSON 文件。

## 安全与运营注意事项

- GitHub Token 只保存在 Worker Secret 中。
- 访客提交不需要 GitHub 登录。
- 数据会公开写入 GitHub 仓库；提交前应向填写者明确告知。
- 当前版本使用字段白名单、长度限制、Origin 检查和隐藏 honeypot 字段；这不是强防刷系统。公开收集前建议在 Cloudflare 为 Worker 配置 Rate Limiting，并启用 Turnstile。
- GitHub Contents API 有速率限制；当前列表读取最多取最近目录中的 500 个 JSON 文件。样本量很大时应改为按月分目录或使用索引文件。
- 不要把此公开站点当作安全、私密或医疗数据收集系统。
