import { ReferenceFile } from '@/types/model-configs'

// 支持的文件类型
export const ACCEPTED_FILE_TYPES = {
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'text/plain': ['.txt'],
  'text/markdown': ['.md'],
  'text/x-python': ['.py'],
  'application/json': ['.json'],
  'application/x-yaml': ['.yaml', '.yml'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
}

// 文件扩展名列表
export const ACCEPTED_EXTENSIONS = [
  '.pdf', '.docx', '.txt', '.md', '.py', '.json', '.yaml', '.yml', '.png', '.jpg', '.jpeg'
]

// 最大文件大小（10MB）
export const MAX_FILE_SIZE = 10 * 1024 * 1024

// 文件类型图标映射
export const FILE_TYPE_ICONS: Record<string, string> = {
  '.pdf': '📄',
  '.docx': '📝',
  '.txt': '📃',
  '.md': '📑',
  '.py': '🐍',
  '.json': '📋',
  '.yaml': '⚙️',
  '.yml': '⚙️',
  '.png': '🖼️',
  '.jpg': '🖼️',
  '.jpeg': '🖼️',
}

/**
 * 获取文件扩展名
 */
export function getFileExtension(filename: string): string {
  const lastDot = filename.lastIndexOf('.')
  return lastDot !== -1 ? filename.substring(lastDot).toLowerCase() : ''
}

/**
 * 验证文件类型
 */
export function validateFileType(file: File): boolean {
  const ext = getFileExtension(file.name)
  return ACCEPTED_EXTENSIONS.includes(ext)
}

/**
 * 验证文件大小
 */
export function validateFileSize(file: File): boolean {
  return file.size <= MAX_FILE_SIZE
}

/**
 * 格式化文件大小
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
}

/**
 * Mock 文件上传函数
 * 模拟上传延迟和进度回调
 */
export async function mockUploadFile(
  file: File,
  onProgress?: (progress: number) => void
): Promise<{ url: string; id: string }> {
  // 模拟上传延迟（1-3秒）
  const totalDuration = 1000 + Math.random() * 2000
  const startTime = Date.now()

  return new Promise((resolve) => {
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(100, Math.round((elapsed / totalDuration) * 100))
      
      onProgress?.(progress)
      
      if (progress >= 100) {
        clearInterval(interval)
        resolve({
          id: `file-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          url: `https://mock-storage.example.com/files/${Date.now()}-${encodeURIComponent(file.name)}`
        })
      }
    }, 50)
  })
}

/**
 * 创建 ReferenceFile 对象
 */
export function createReferenceFile(
  file: File,
  url: string,
  id: string
): ReferenceFile {
  return {
    id,
    name: file.name,
    size: file.size,
    type: file.type || 'application/octet-stream',
    url,
    uploadedAt: new Date().toISOString(),
    status: 'success',
    progress: 100
  }
}

/**
 * 创建上传中的 ReferenceFile 对象
 */
export function createUploadingFile(file: File): ReferenceFile {
  return {
    id: `uploading-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    name: file.name,
    size: file.size,
    type: file.type || 'application/octet-stream',
    url: '',
    uploadedAt: new Date().toISOString(),
    status: 'uploading',
    progress: 0
  }
}
