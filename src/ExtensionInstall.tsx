import { useState } from 'react';
import { ArrowUpRight, Download, Puzzle } from 'lucide-react';
import manifest from '../clip-extension/manifest.json';
import './extensionInstall.css';

export default function ExtensionInstall() {
  const [browser, setBrowser] = useState<'chrome' | 'edge'>('chrome');
  const address = browser === 'chrome' ? 'chrome://extensions' : 'edge://extensions';
  return <section className="extension-install" aria-labelledby="extension-install-title">
    <div className="extension-intro"><Puzzle size={25} strokeWidth={1.5} /><div><h3 id="extension-install-title">在原网页，一键剪藏文章</h3><p>打开想读的文章，点击 Marginalia 扩展，将正文带回这里检查并保存。</p></div></div>
    <div className="extension-download"><a className="primary-button" href="/downloads/marginalia-clip.zip" download={`marginalia-clip-${manifest.version}.zip`}><Download size={16} />下载安装包（ZIP）</a><span>版本 {manifest.version} · 电脑端 Chrome / Edge</span></div>
    <p className="extension-note">当前采用手动安装，尚未上架扩展商店。下载后需要解压并加载，无法双击安装；手机端请使用整篇粘贴或手动导入。</p>
    <h4>第一次安装</h4>
    <div className="extension-browsers" role="group" aria-label="选择浏览器安装说明"><button aria-pressed={browser === 'chrome'} onClick={() => setBrowser('chrome')}>Chrome</button><button aria-pressed={browser === 'edge'} onClick={() => setBrowser('edge')}>Edge</button></div>
    <ol className="extension-steps"><li><strong>解压并保留文件夹</strong><p>把解压后的 <code>marginalia-clip</code> 放在固定位置，安装后不要删除或移动。</p></li><li><strong>打开扩展管理页</strong><p>复制 <code>{address}</code> 到浏览器地址栏并打开，再开启“开发者模式”。</p></li><li><strong>加载解压后的扩展</strong><p>点击“{browser === 'chrome' ? '加载已解压的扩展程序' : '加载解压缩的扩展'}”，选择包含 <code>manifest.json</code> 的文件夹，不能直接选择 ZIP。</p></li><li><strong>固定到工具栏</strong><p>在浏览器右上角扩展菜单中，找到“Marginalia 一键剪藏”并固定。</p></li></ol>
    <h4>已经安装？去原文章页面点击图标</h4>
    <p className="extension-use">打开原文章，等待正文显示完整 → 点击扩展图标 → 自动打开 <a href="https://marginalia.icu/" target="_blank" rel="noopener noreferrer">Marginalia 正式网站<ArrowUpRight size={12} /></a> → 检查材料、整理并保存。请在同一个浏览器中操作。</p>
    <p className="extension-note">仅在你点击时读取当前网页，不自动调用 AI。AI 整理需先登录，并使用账号额度；无需 AI 时可选择基础规则整理并保存。</p>
    <details><summary>提取失败或内容不完整怎么办？</summary><p>先确认正文已加载、原网站的登录或验证已正常完成。暂不支持 PDF、微信客户端、图片内文字和隐藏全文；仍无法提取时，切换到整篇粘贴或手动导入。</p></details>
    <details><summary>如何更新扩展？</summary><p>下载新版并解压，用新文件覆盖原安装文件夹的对应文件，再到扩展管理页点击 Marginalia 的“重新加载”。网站内已保存的文章不会因此删除。</p></details>
  </section>;
}
