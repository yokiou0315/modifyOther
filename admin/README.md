# Clack Clack 动图后台

一个零依赖的本地网页后台，用来**上传 / 替换 / 删除**桌宠的动画图（GIF / PNG / WEBP / JPEG）。

## 启动

- **Windows**：双击项目根目录下的 `启动后台.bat`。
- 或命令行：
  ```bash
  node admin/server.js
  ```
- 启动后访问：<http://127.0.0.1:4317>（会自动打开浏览器）

> 只依赖本机已安装的 Node.js（本机为 v24），**不需要 npm install**（本机 npm 被 PowerShell 执行策略禁用也能用）。

## 功能

| 操作 | 说明 |
| --- | --- |
| 新增动图 | 右上角「＋ 新增动图」，填写标识名（英文/数字/-/_）+ 选择图片 |
| 替换动图 | 卡片上「替换」按钮，或直接把图片**拖拽**到卡片上 |
| 删除动图 | 卡片上「删除」按钮 |
| 预览 | 点缩略图 / 「预览」看大图 |
| 实时预览 | 卡片缩略图本身就是动图，会直接播放 |

- 支持格式：GIF / PNG / WEBP / JPEG，单文件 ≤ 25MB。
- 会校验文件头（魔术字节），仅改扩展名的假图会被拒绝。
- 首次启动自动把项目里的 `typing.gif / mouse.gif / handover.gif` 导入为默认动图。

## 目录

```
admin/
  server.js            # 后台服务（Node 内置模块，零依赖）
  public/              # 管理页面（index.html / app.js / styles.css）
  uploads/             # 动图实际文件
  data/animations.json # 动图清单（标识名 -> 文件 / 大小 / 更新时间）
```

## 接口（REST）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/animations` | 列出所有动图 |
| PUT | `/api/animations/{slot}?label=显示名` | 上传/替换动图（请求体为原始文件二进制） |
| DELETE | `/api/animations/{slot}` | 删除动图 |
| GET | `/uploads/{file}` | 访问动图静态文件 |

## 和桌宠应用对接

后台每个动图都带有公开地址 `/uploads/xxx.gif`。等你能拿到桌宠应用（闭源 Tauri 应用）的源码/配置时，把对应动画的资源路径指向：
`http://127.0.0.1:4317/uploads/{file}`，即可让「后台换图 → 桌宠显示」联动。若应用只读本地打包资源，则需要在其设置里开放「动画目录」或替换其资源包（需源码支持）。

## 环境变量

- `PORT`：端口，默认 `4317`
- `HOST`：监听地址，默认 `127.0.0.1`
- `NO_OPEN=1`：启动时不自动打开浏览器
