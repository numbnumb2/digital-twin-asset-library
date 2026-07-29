'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ReferenceFile } from '@/types/model-configs'
import { getFileExtension } from '@/utils/fileUpload'

interface FilePreviewModalProps {
  file: ReferenceFile
  onClose: () => void
}

// Mock 文件内容
const MOCK_FILE_CONTENTS: Record<string, string> = {
  '.py': `# Python 示例代码
import numpy as np
import pandas as pd

def process_data(file_path: str):
    """数据处理函数"""
    data = pd.read_csv(file_path)
    
    # 数据清洗
    cleaned_data = data.dropna()
    
    # 特征提取
    features = extract_features(cleaned_data)
    
    return features

def extract_features(data):
    """特征提取"""
    features = {
        'mean': data.mean(),
        'std': data.std(),
        'max': data.max()
    }
    return features

# 主程序
if __name__ == "__main__":
    result = process_data("data.csv")
    print(result)
`,
  '.json': `{
  "name": "digital-twin-asset-library",
  "version": "1.0.0",
  "description": "数字孪生资产管理平台",
  "dependencies": {
    "react": "^18.2.0",
    "typescript": "^5.0.0",
    "tailwindcss": "^3.4.0"
  },
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  }
}
`,
  '.yaml': `# 配置文件示例
server:
  host: localhost
  port: 3000
  env: development

database:
  type: postgresql
  host: localhost
  port: 5432
  name: digital_twin
  username: admin
  password: \${DB_PASSWORD}

features:
  authentication: true
  file_upload: true
  real_time_sync: true

logging:
  level: info
  format: json
`,
  '.yml': `# CI/CD 配置
name: Build and Deploy

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  build:
    runs-on: ubuntu-latest
    
    steps:
      - uses: actions/checkout@v2
      
      - name: Setup Node.js
        uses: actions/setup-node@v2
        with:
          node-version: '18'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Build
        run: npm run build
`,
  '.md': `# 数字孪生资产管理平台

## 项目简介

这是一个基于 **React** 和 **TypeScript** 构建的现代化数字孪生资产管理平台。

## 核心功能

### 1. 模型管理
- 3D 模型上传与预览
- 模型分类管理
- 版本控制

### 2. 场景配置
- 工业场景构建
- 设备布局设计
- 实时数据接入

### 3. 数据分析
- 设备状态监控
- 性能指标分析
- 预测性维护

## 技术栈

- **前端**: React + TypeScript + Tailwind CSS
- **3D 引擎**: Three.js
- **状态管理**: React Context
- **构建工具**: Vite

## 快速开始

\`\`\`bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 构建生产版本
npm run build
\`\`\`

## 许可证

MIT License
`,
  '.txt': `数字孪生资产管理平台 - 项目说明

一、项目背景
随着工业4.0的发展，数字孪生技术越来越受到重视。本项目旨在为企业提供一个
高效、直观的数字孪生资产管理解决方案。

二、核心价值
1. 可视化管理：通过3D模型直观展示资产状态
2. 实时监控：实时采集设备数据，及时发现问题
3. 智能分析：基于历史数据进行预测性维护
4. 协同工作：支持多人协作，提高工作效率

三、应用场景
- 制造业：生产线设备监控
- 能源行业：发电设备管理
- 建筑：楼宇设施管理
- 物流：仓储设备管理

四、联系方式
技术支持：support@example.com
官方网站：https://example.com
`
}

// 获取 Mock 文件内容
function getMockFileContent(filename: string): string {
  const ext = getFileExtension(filename)
  return MOCK_FILE_CONTENTS[ext] || '暂无内容'
}

// 代码语法高亮（简化版）
function highlightCode(code: string, language: string): string {
  // 关键字
  const keywords = {
    python: ['import', 'from', 'def', 'return', 'if', 'else', 'for', 'while', 'class', 'try', 'except', 'with', 'as', 'in', 'not', 'and', 'or', 'True', 'False', 'None'],
    json: ['true', 'false', 'null'],
    yaml: ['true', 'false', 'null', 'yes', 'no']
  }
  
  let highlighted = code
  
  // 转义 HTML
  highlighted = highlighted
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
  
  // 高亮字符串
  highlighted = highlighted.replace(/(["'`])(?:(?!\1)[^\\]|\\.)*?\1/g, '<span style="color: #10B981;">$&</span>')
  
  // 高亮注释
  if (language === 'python') {
    highlighted = highlighted.replace(/(#.*)$/gm, '<span style="color: #6B7280;">$1</span>')
  }
  
  // 高亮关键字
  const langKeywords = keywords[language as keyof typeof keywords] || []
  langKeywords.forEach(keyword => {
    const regex = new RegExp(`\\b(${keyword})\\b`, 'g')
    highlighted = highlighted.replace(regex, '<span style="color: #A855F7;">$1</span>')
  })
  
  // 高亮数字
  highlighted = highlighted.replace(/\b(\d+\.?\d*)\b/g, '<span style="color: #F59E0B;">$1</span>')
  
  return highlighted
}

// 渲染代码预览
function CodePreview({ code, language }: { code: string; language: string }) {
  const lines = code.split('\n')
  
  return (
    <div className="bg-[#0D0D1A] rounded-lg overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 bg-white/5 border-b border-white/10">
        <span className="text-sm text-gray-400">{language.toUpperCase()}</span>
        <div className="flex gap-1.5">
          <div className="w-3 h-3 rounded-full bg-red-500/60"></div>
          <div className="w-3 h-3 rounded-full bg-yellow-500/60"></div>
          <div className="w-3 h-3 rounded-full bg-green-500/60"></div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <pre className="p-4 text-sm leading-relaxed">
          <code>
            {lines.map((line, index) => (
              <div key={index} className="flex">
                <span className="w-12 text-right text-gray-600 select-none pr-4">
                  {index + 1}
                </span>
                <span 
                  dangerouslySetInnerHTML={{ 
                    __html: highlightCode(line || ' ', language === '.py' ? 'python' : language.slice(1)) 
                  }}
                  className="flex-1 text-gray-300"
                />
              </div>
            ))}
          </code>
        </pre>
      </div>
    </div>
  )
}

// 渲染图片预览
function ImagePreview({ url, name }: { url: string; name: string }) {
  return (
    <div className="flex items-center justify-center p-4 bg-[#0D0D1A] rounded-lg">
      <img 
        src={url || `https://placehold.co/800x600/1A1A2E/FFFFFF?text=${encodeURIComponent(name)}`}
        alt={name}
        className="max-w-full max-h-[60vh] object-contain rounded-lg"
      />
    </div>
  )
}

// 渲染 PDF 预览
function PDFPreview({ url }: { url: string }) {
  return (
    <div className="bg-[#0D0D1A] rounded-lg overflow-hidden h-[60vh]">
      <iframe 
        src={url}
        className="w-full h-full"
        title="PDF 预览"
      />
    </div>
  )
}

// 渲染 Markdown 预览
function MarkdownPreview({ content }: { content: string }) {
  // 简化的 Markdown 渲染
  const renderMarkdown = (text: string) => {
    return text
      .split('\n')
      .map(line => {
        // 标题
        if (line.startsWith('### ')) {
          return `<h3 class="text-lg font-semibold text-white mt-4 mb-2">${line.slice(4)}</h3>`
        }
        if (line.startsWith('## ')) {
          return `<h2 class="text-xl font-semibold text-white mt-6 mb-3">${line.slice(3)}</h2>`
        }
        if (line.startsWith('# ')) {
          return `<h1 class="text-2xl font-bold text-white mt-8 mb-4">${line.slice(2)}</h1>`
        }
        
        // 代码块
        if (line.startsWith('```')) {
          return `<div class="bg-[#0D0D1A] rounded px-3 py-1 text-gray-400 text-sm my-2">${line}</div>`
        }
        
        // 粗体
        line = line.replace(/\*\*(.*?)\*\*/g, '<strong class="text-white font-medium">$1</strong>')
        
        // 行内代码
        line = line.replace(/`([^`]+)`/g, '<code class="bg-[#0D0D1A] rounded px-2 py-0.5 text-[#A855F7] text-sm">$1</code>')
        
        // 列表
        if (line.startsWith('- ')) {
          return `<li class="text-gray-300 ml-4">${line.slice(2)}</li>`
        }
        if (line.match(/^\d+\. /)) {
          return `<li class="text-gray-300 ml-4 list-decimal">${line.replace(/^\d+\. /, '')}</li>`
        }
        
        // 空行
        if (!line.trim()) {
          return '<div class="h-2"></div>'
        }
        
        // 普通文本
        return `<p class="text-gray-300 leading-relaxed">${line}</p>`
      })
      .join('')
  }
  
  return (
    <div className="bg-[#0D0D1A] rounded-lg p-6 max-h-[60vh] overflow-y-auto">
      <div 
        dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }}
        className="prose prose-invert max-w-none"
      />
    </div>
  )
}

// 渲染文本预览
function TextPreview({ content }: { content: string }) {
  return (
    <div className="bg-[#0D0D1A] rounded-lg p-6 max-h-[60vh] overflow-y-auto">
      <pre className="text-gray-300 whitespace-pre-wrap font-sans text-sm leading-relaxed">
        {content}
      </pre>
    </div>
  )
}

export function FilePreviewModal({ file, onClose }: FilePreviewModalProps) {
  const ext = getFileExtension(file.name)
  
  // 防止滚动穿透
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])
  
  // 键盘快捷键：Esc 关闭
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])
  
  // 渲染预览内容
  const renderPreview = () => {
    // 图片文件
    if (['.png', '.jpg', '.jpeg'].includes(ext)) {
      return <ImagePreview url={file.url} name={file.name} />
    }
    
    // PDF 文件
    if (ext === '.pdf') {
      return <PDFPreview url={file.url} />
    }
    
    // 代码文件
    if (['.py', '.json', '.yaml', '.yml'].includes(ext)) {
      const content = getMockFileContent(file.name)
      return <CodePreview code={content} language={ext} />
    }
    
    // Markdown 文件
    if (ext === '.md') {
      const content = getMockFileContent(file.name)
      return <MarkdownPreview content={content} />
    }
    
    // 文本文件
    if (ext === '.txt') {
      const content = getMockFileContent(file.name)
      return <TextPreview content={content} />
    }
    
    // Word 文档
    if (ext === '.docx') {
      return (
        <div className="flex flex-col items-center justify-center h-[60vh] bg-[#0D0D1A] rounded-lg">
          <div className="text-6xl mb-4">📝</div>
          <p className="text-gray-400 text-lg mb-2">Word 文档暂不支持在线预览</p>
          <p className="text-gray-500 text-sm">请下载后使用 Microsoft Word 或 WPS 打开</p>
        </div>
      )
    }
    
    // 未知文件类型
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] bg-[#0D0D1A] rounded-lg">
        <div className="text-6xl mb-4">📄</div>
        <p className="text-gray-400 text-lg">无法预览此文件类型</p>
      </div>
    )
  }
  
  return createPortal(
    <>
      {/* 遮罩层 */}
      <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] transition-opacity duration-300"
        onClick={onClose}
      />
      
      {/* 模态框主体 */}
      <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
        <div 
          className="w-[900px] max-w-[90vw] max-h-[85vh] bg-[#1A1A2E]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-300"
          onClick={e => e.stopPropagation()}
        >
          {/* 标题栏 */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
            <h2 className="text-lg font-semibold text-white flex items-center gap-3 truncate">
              <span className="text-2xl">📄</span>
              <span className="truncate">{file.name}</span>
              <span className="text-sm text-gray-500 font-normal">
                ({file.size ? `${(file.size / 1024).toFixed(1)} KB` : '未知大小'})
              </span>
            </h2>
            <button
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-white"
              aria-label="关闭"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* 预览内容 */}
          <div className="flex-1 overflow-auto p-6">
            {renderPreview()}
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}
