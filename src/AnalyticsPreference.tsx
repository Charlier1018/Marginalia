import { useState } from 'react';
import { trackProductEvent } from './productAnalytics';

export default function AnalyticsPreference() {
  const [enabled, setEnabled] = useState(() => { try { return localStorage.getItem('marginalia:analytics:mode') !== 'off'; } catch { return false; } });
  const env = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env;
  if (env.VITE_PRODUCT_ANALYTICS_ENABLED !== 'true') return null;
  return <div className="backup-help"><p>匿名使用统计仅记录操作类型，不上传文章、批注或聊天内容。匿名编号保存在当前浏览器。</p><button type="button" className="text-button" aria-pressed={enabled} onClick={() => {
    try {
      localStorage.setItem('marginalia:analytics:mode', enabled ? 'off' : '');
      setEnabled(!enabled);
      if (!enabled) trackProductEvent('app_opened');
    } catch { setEnabled(false); }
  }}>{enabled ? '关闭匿名使用统计' : '开启匿名使用统计'}</button></div>;
}
