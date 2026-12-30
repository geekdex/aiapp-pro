import React from 'react';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  getAllToolsSync,
  getCategoriesSync,
  getRelatedToolsSync,
  getSnapshotMeta,
  getSystemConfigSync,
  getToolByIdSync,
} from '@/lib/static-data';
import { ToolDetailClient } from '@/components/ToolDetailClient';

interface ToolPageProps {
  params: Promise<{ id: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return getAllToolsSync().map((tool) => ({
    id: String(tool.id),
  }));
}

export async function generateMetadata({ params }: ToolPageProps): Promise<Metadata> {
  const { id } = await params;
  const tool = getToolByIdSync(id);

  if (!tool || !tool.data) {
    return {
      title: '工具未找到 - AIAPP.PRO',
    };
  }

  const title = tool.data.title;
  const desc = tool.data.description;

  return {
    title: `${title} - AI 工具详情与使用指南 | AIAPP.PRO`,
    description: desc,
    openGraph: {
      title: `${title} - AIAPP.PRO`,
      description: desc,
      type: 'article',
    },
  };
}

export default async function ToolDetailPage({ params }: ToolPageProps) {
  const { id } = await params;
  const tool = getToolByIdSync(id);

  if (!tool || !tool.data) {
    notFound();
  }

  const categories = getCategoriesSync();
  const systemConfig = getSystemConfigSync();
  const relatedTools = getRelatedToolsSync(tool.data.category_id, tool.id, 4);
  const meta = getSnapshotMeta();

  return (
    <ToolDetailClient
      tool={tool}
      categories={categories}
      systemConfig={systemConfig}
      allTools={relatedTools}
      relatedTools={relatedTools}
      dataVersion={meta.version}
    />
  );
}
