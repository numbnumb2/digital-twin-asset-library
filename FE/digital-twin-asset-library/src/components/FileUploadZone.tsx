'use client'

import { useCallback, useState, useRef } from 'react'
import { useDropzone } from 'react-dropzone'
import { ReferenceFile } from '@/types/model-configs'
import {
  mockUploadFile,
  createReferenceFile,
  createUploadingFile,
  validateFileType,
  validateFileSize,
  formatFileSize,
  getFileExtension,
  FILE_TYPE_ICONS,
  ACCEPTED_EXTENSIONS,
  MAX_FILE_SIZE,
} from '@/utils/fileUpload'
import { FilePreviewModal } from './FilePreviewModal'

interface FileUploadZoneProps {
  files: ReferenceFile[]
  onFilesChange: (files: ReferenceFile[]) => void
}

export function FileUploadZone({ files, onFilesChange }: FileUploadZoneProps) {
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [previewFile, setPreviewFile] = useState<ReferenceFile | null>(null)
  
  // 使用 ref 跟踪当前文件列表，用于进度更新
  const filesRef = useRef<ReferenceFile[]>(files)
  filesRef.current = files

  // 确保 files 是数组
  const safeFiles = Array.isArray(files) ? files : []

  // 处理文件上传
  const handleUpload = useCallback(async (acceptedFiles: File[]) => {
    setError(null)

    // 验证文件
    const invalidFiles = acceptedFiles.filter(file => !validateFileType(file))
    if (invalidFiles.length > 0) {
      setError(`不支持的文件类型：${invalidFiles.map(f => f.name).join(', ')}`)
      return
    }

    const oversizedFiles = acceptedFiles.filter(file => !validateFileSize(file))
    if (oversizedFiles.length > 0) {
      setError(`文件过大（最大 10MB）：${oversizedFiles.map(f => f.name).join(', ')}`)
      return
    }

    // 创建上传中的文件对象
    const uploadingFiles = acceptedFiles.map(file => createUploadingFile(file))
    const newFilesList = [...safeFiles, ...uploadingFiles]
    onFilesChange(newFilesList)

    // 逐个上传文件
    for (let i = 0; i < acceptedFiles.length; i++) {
      const file = acceptedFiles[i]
      const uploadingFile = uploadingFiles[i]

      try {
        const result = await mockUploadFile(file, (progress) => {
          // 更新进度 - 使用当前最新的文件列表
          const currentFiles = filesRef.current
          const updatedFiles = currentFiles.map((f: ReferenceFile) => 
            f.id === uploadingFile.id ? { ...f, progress } : f
          )
          onFilesChange(updatedFiles)
        })

        // 上传成功，更新文件对象
        const newFile = createReferenceFile(file, result.url, result.id)
        const currentFiles = filesRef.current
        const updatedFiles = currentFiles.map((f: ReferenceFile) => 
          f.id === uploadingFile.id ? newFile : f
        )
        onFilesChange(updatedFiles)
      } catch (err) {
        // 上传失败
        const currentFiles = filesRef.current
        const updatedFiles = currentFiles.map((f: ReferenceFile) => 
          f.id === uploadingFile.id ? { ...f, status: 'error' as const } : f
        )
        onFilesChange(updatedFiles)
      }
    }
  }, [safeFiles, onFilesChange])

  // 删除文件
  const handleDelete = (fileId: string) => {
    setDeletingId(fileId)
    if (confirm('确定要删除这个文件吗？')) {
      onFilesChange(safeFiles.filter(f => f.id !== fileId))
    }
    setDeletingId(null)
  }

  // 预览文件
  const handlePreview = (file: ReferenceFile) => {
    setPreviewFile(file)
  }

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: handleUpload,
    accept: ACCEPTED_EXTENSIONS.reduce((acc, ext) => {
      acc[ext] = []
      return acc
    }, {} as Record<string, string[]>),
    maxSize: MAX_FILE_SIZE,
    multiple: true,
  })

  return (
    <div className="space-y-4">
      {/* 上传区域 */}
      <div
        {...getRootProps()}
        className={`
          border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all
          ${isDragActive 
            ? 'border-[#A855F7] bg-[#A855F7]/10' 
            : 'border-white/20 hover:border-[#A855F7]/50 hover:bg-white/5'
          }
        `}
      >
        <input {...getInputProps()} />
        <div className="flex flex-col items-center gap-3">
          <div className={`
            w-12 h-12 rounded-full flex items-center justify-center
            ${isDragActive ? 'bg-[#A855F7]/20 text-[#A855F7]' : 'bg-white/5 text-gray-400'}
          `}>
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
            </svg>
          </div>
          <div>
            <p className="text-white font-medium">
              {isDragActive ? '松开以上传' : '拖拽文件至此或点击上传'}
            </p>
            <p className="text-sm text-gray-500 mt-1">
              支持 {ACCEPTED_EXTENSIONS.join(', ')} 等格式，单个文件 ≤ 10MB
            </p>
          </div>
        </div>
      </div>

      {/* 错误提示 */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 flex items-center gap-2 text-red-400 text-sm">
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>{error}</span>
          <button 
            onClick={() => setError(null)}
            className="ml-auto hover:text-red-300"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* 已上传文件列表 */}
      {safeFiles.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-medium text-gray-400 flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            已上传文件
          </h4>
          <div className="space-y-2">
            {safeFiles.map((file) => {
              const ext = getFileExtension(file.name)
              const icon = FILE_TYPE_ICONS[ext] || '📄'
              
              return (
                <div
                  key={file.id}
                  className={`
                    bg-white/5 border border-white/10 rounded-lg p-3 flex items-center gap-3
                    ${file.status === 'error' ? 'border-red-500/50' : ''}
                  `}
                >
                  {/* 文件图标 */}
                  <span className="text-2xl">{icon}</span>
                  
                  {/* 文件信息 */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-white text-sm truncate">{file.name}</p>
                      {file.status === 'success' && (
                        <span className="shrink-0 text-green-400">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                        </span>
                      )}
                      {file.status === 'error' && (
                        <span className="shrink-0 text-red-400 text-xs">上传失败</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-500">
                      <span>{formatFileSize(file.size)}</span>
                      {file.status === 'uploading' && (
                        <>
                          <span>·</span>
                          <span className="text-[#A855F7]">上传中 {file.progress}%</span>
                        </>
                      )}
                    </div>
                    
                    {/* 上传进度条 */}
                    {file.status === 'uploading' && (
                      <div className="mt-2 h-1 bg-white/10 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-gradient-to-r from-[#A855F7] to-[#EC4899] transition-all duration-200"
                          style={{ width: `${file.progress}%` }}
                        />
                      </div>
                    )}
                  </div>
                  
                  {/* 操作按钮 */}
                  <div className="flex items-center gap-1">
                    {file.status === 'success' && (
                      <button
                        onClick={() => handlePreview(file)}
                        className="p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-all"
                        title="预览"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(file.id)}
                      disabled={file.status === 'uploading' || deletingId === file.id}
                      className={`
                        p-1.5 rounded-lg transition-all
                        ${file.status === 'uploading' 
                          ? 'text-gray-600 cursor-not-allowed' 
                          : 'text-gray-400 hover:text-red-400 hover:bg-red-500/10'
                        }
                      `}
                      title="删除"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* 文件预览模态框 */}
      {previewFile && (
        <FilePreviewModal
          file={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </div>
  )
}
