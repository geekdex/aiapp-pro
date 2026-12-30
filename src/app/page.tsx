import { Suspense } from 'react';
import { Metadata } from 'next';
import {
  getCategoriesSync,
  getInitialToolsPage,
  getSnapshotMeta,
  getSystemConfigSync,
} from '@/lib/static-data';
import { HomeClient } from '@/components/HomeClient';

export const metadata: Metadata = {
  title: 'AIAPP.PRO - 全球 AI 工具导航与深度实战指南',
  description:
    '汇聚 1,150+ 款全球顶尖 AI 工具、大语言模型与智能体应用，提供全流程深度实操指南与评测，让 AI 真正赋能生产力。',
  keywords: [
    'AI工具导航',
    'AI导航',
    '人工智能软件',
    'ChatGPT',
    'DeepSeek',
    'AI写作',
    'AI绘画',
    'AI编程',
    '智能体',
  ],
  openGraph: {
    title: 'AIAPP.PRO - 全球 AI 工具导航与深度实战指南',
    description: '汇聚 1,150+ 款全球顶尖 AI 工具与深度实操指南。',
    url: 'https://aiapp.pro',
    siteName: 'AIAPP.PRO',
    locale: 'zh_CN',
    type: 'website',
  },
};

export default function HomePage() {
  const categories = getCategoriesSync();
  const toolsResult = getInitialToolsPage(100);
  const systemConfig = getSystemConfigSync();
  const meta = getSnapshotMeta();

  return (
    <Suspense fallback={null}>
      <HomeClient
        categories={categories}
        initialTools={toolsResult.items}
        initialPagination={toolsResult.pagination}
        systemConfig={systemConfig}
        dataVersion={meta.version}
      />
    </Suspense>
  );
}
