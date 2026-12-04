# 浏览器扩展下载分发

当前采用 ZIP 下载和手动加载，不上架扩展商店，也没有添加商店注册或付费流程。

## 用户入口

网站「导入文章 → 网页剪藏」提供下载安装包、Chrome / Edge 分步安装说明、使用方法、更新说明及失败时的粘贴导入选项。切换方式保留已有粘贴和手动导入输入。默认仍为整篇粘贴；扩展已送回的材料仍进入原有粘贴预览流程。

下载地址为 `/downloads/marginalia-clip.zip`，下载文件名中的版本直接取自扩展 manifest。扩展连接正式网站 `https://marginalia.icu/`，即使从本地预览下载也不会导入到本地开发站。

## 打包与更新

`pnpm dev` 和 `pnpm build` 在启动或构建前运行 `scripts/package-extension.mjs`；也可单独执行 `node scripts/package-extension.mjs`。生成的 `public/downloads/marginalia-clip.zip` 随 Vite 构建复制到 `dist/downloads/`。

白名单仅包含 `manifest.json`、`worker.js`、`extract.js` 和 `INSTALL.txt`，统一置于 `marginalia-clip/` 文件夹。安装时选择该文件夹，不选择 ZIP。包中不包含项目源码、环境文件、开发路径或 API 密钥。

更新扩展时先修改扩展版本，再重新构建网站；安装包会从当前源码重新生成。用户需覆盖原安装目录的对应文件，并在扩展管理页重新加载。以后上架商店时再替换分发入口。

## 打包检查与线上验收

已验证 ZIP 解压及 CRC、包内四个文件与源码逐字节一致、生产构建包含安装包；本地下载返回 `application/zip`，浏览器实际下载文件名为 `marginalia-clip-1.0.1.zip`。导入和剪藏相关 12 项测试通过，包含切换下载说明后保留粘贴草稿。不调用真实 AI。

更新网站或扩展后，检查正式网址的 ZIP 下载，并以新用户浏览器完成手动安装、剪藏、预览和保存。打包与本地下载验证不代表这条线上流程已经验收。
