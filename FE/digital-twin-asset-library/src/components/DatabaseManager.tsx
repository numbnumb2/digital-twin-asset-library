'use client'

import { useState } from 'react'
import { DatabaseConfig, DatabaseType, ToastData, ConnectionStatus } from '@/types/model-configs'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { DatabaseConfigModal } from './DatabaseConfigModal'
import { ConnectionStatusBadge } from './ConnectionStatusBadge'

interface DatabaseManagerProps {
  onToast: (toast: ToastData) => void
}

// 数据库类型图标映射
const getDatabaseIcon = (type: DatabaseType) => {
  const icons = {
    PostgreSQL: { emoji: '🐘', label: 'PostgreSQL' },
    MySQL: { emoji: '🐬', label: 'MySQL' },
    MongoDB: { emoji: '🍃', label: 'MongoDB' }
  }
  return icons[type] || { emoji: '🗄️', label: type }
}

export function DatabaseManager({ onToast }: DatabaseManagerProps) {
  const [databases, setDatabases] = useState<DatabaseConfig[]>([
    {
      id: 'db-1',
      name: '生产数据库',
      type: 'PostgreSQL',
      host: 'localhost',
      port: 5432,
      databaseName: 'digital_twin_prod',
      username: 'admin',
      password: 'password123',
      createdAt: '2024-01-15T10:00:00Z',
      updatedAt: '2024-01-15T10:00:00Z',
      connectionStatus: 'connected' as ConnectionStatus,
      lastCheckedAt: '2024-01-15T10:00:00Z'
    }
  ])
  
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingDatabase, setEditingDatabase] = useState<DatabaseConfig | null>(null)
  const [isContentExpanded, setIsContentExpanded] = useState(true)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const handleSave = (data: Omit<DatabaseConfig, 'id' | 'createdAt' | 'updatedAt'>) => {
    try {
      if (editingDatabase) {
        // 编辑模式
        const updated = databases.map(db => 
          db.id === editingDatabase.id 
            ? { ...db, ...data, updatedAt: new Date().toISOString() }
            : db
        )
        setDatabases(updated)
        onToast({ message: '✅ 数据库配置已更新', type: 'success' })
      } else {
        // 添加模式
        const newDatabase: DatabaseConfig = {
          ...data,
          id: `db-${Date.now()}`,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
        setDatabases([...databases, newDatabase])
        onToast({ message: '✅ 数据库配置已添加', type: 'success' })
      }
      
      setIsModalOpen(false)
      setEditingDatabase(null)
    } catch (error) {
      onToast({ message: '❌ 保存失败', type: 'error' })
    }
  }

  const handleEdit = (database: DatabaseConfig) => {
    setEditingDatabase(database)
    setIsModalOpen(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('确定要删除这个数据库配置吗？')) return

    try {
      setDatabases(databases.filter(db => db.id !== id))
      onToast({ message: '✅ 数据库配置已删除', type: 'success' })
    } catch (error) {
      onToast({ message: '❌ 删除失败', type: 'error' })
    }
  }

  const handleQuickTest = async (id: string) => {
    const database = databases.find(db => db.id === id)
    if (!database) return

    // 更新状态为测试中
    setDatabases(databases.map(db => 
      db.id === id ? { ...db, connectionStatus: 'unknown' as ConnectionStatus } : db
    ))

    try {
      // TODO: 调用后端API测试连接
      await new Promise(resolve => setTimeout(resolve, 1500))
      
      const isSuccess = Math.random() > 0.3
      
      setDatabases(databases.map(db => 
        db.id === id ? {
          ...db,
          connectionStatus: isSuccess ? 'connected' as ConnectionStatus : 'error' as ConnectionStatus,
          errorMessage: isSuccess ? undefined : '连接超时，请检查网络设置',
          lastCheckedAt: new Date().toISOString()
        } : db
      ))
      
      onToast({
        message: isSuccess ? '✅ 连接成功' : '❌ 连接失败',
        type: isSuccess ? 'success' : 'error'
      })
    } catch (error) {
      onToast({ message: '❌ 测试失败', type: 'error' })
    }
  }

  return (
    <>
      <div className="space-y-3">
        {/* 添加按钮 */}
        <button
          onClick={() => {
            setEditingDatabase(null)
            setIsModalOpen(true)
          }}
          className="px-4 py-2 bg-gradient-to-r from-[#A855F7] to-[#EC4899] text-white rounded-lg hover:from-[#7C3AED] hover:to-[#DB2777] transition-all font-medium text-sm shadow-lg flex items-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          添加数据库连接
        </button>

        {/* 展开/收缩按钮 */}
        {databases.length > 0 && (
          <button
            onClick={() => setIsContentExpanded(!isContentExpanded)}
            className="w-full flex items-center justify-between px-4 py-3 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-all"
          >
            <span className="text-sm text-gray-400">已配置列表 ({databases.length})</span>
            {isContentExpanded ? (
              <ChevronDown className="w-5 h-5 text-gray-400 transition-transform duration-300" />
            ) : (
              <ChevronRight className="w-5 h-5 text-gray-400 transition-transform duration-300" />
            )}
          </button>
        )}

        {/* 已配置列表 - 紧凑列表布局 */}
        <div 
          className={`transition-all duration-300 ease-in-out overflow-hidden ${
            isContentExpanded ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0'
          }`}
        >
          <div className="space-y-2">
            {databases.map((database) => (
              <div key={database.id} className="space-y-2">
                {/* 主列表项 */}
                <div
                  className="bg-white/5 border border-white/10 rounded-xl p-4 hover:bg-white/[0.07] transition-all"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <span className="text-2xl">{getDatabaseIcon(database.type).emoji}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <h4 className="text-white font-medium truncate">{database.name}</h4>
                          <span className="px-2 py-0.5 bg-[#A855F7]/20 text-[#A855F7] text-xs rounded-full shrink-0">
                            {database.type}
                          </span>
                          <ConnectionStatusBadge 
                            status={database.connectionStatus || 'unknown'}
                            errorMessage={database.errorMessage}
                            lastCheckedAt={database.lastCheckedAt}
                          />
                        </div>
                        <p className="text-sm text-gray-400 truncate">{database.host}:{database.port}</p>
                        <p className="text-xs text-gray-500 mt-1">{database.databaseName}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => setExpandedId(expandedId === database.id ? null : database.id)}
                        className="p-2 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-white"
                        title="查看详情"
                      >
                        <svg className={`w-4 h-4 transition-transform ${expandedId === database.id ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleQuickTest(database.id)}
                        className="px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-all text-sm flex items-center gap-1.5"
                        title="快速测试连接"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                        测试
                      </button>
                      <button
                        onClick={() => handleEdit(database)}
                        className="px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-all text-sm"
                      >
                        编辑
                      </button>
                      <button
                        onClick={() => handleDelete(database.id)}
                        className="px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:text-red-400 hover:bg-red-500/10 transition-all text-sm"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                </div>

                {/* 展开的详情面板 */}
                {expandedId === database.id && (
                  <div className="bg-white/[0.03] border border-white/5 rounded-lg p-4 ml-8">
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-gray-500 text-xs mb-1">数据库类型</p>
                        <p className="text-gray-300">{database.type}</p>
                      </div>
                      <div>
                        <p className="text-gray-500 text-xs mb-1">数据库名</p>
                        <p className="text-gray-300">{database.databaseName}</p>
                      </div>
                      <div>
                        <p className="text-gray-500 text-xs mb-1">用户名</p>
                        <p className="text-gray-300">{database.username || '未设置'}</p>
                      </div>
                      <div>
                        <p className="text-gray-500 text-xs mb-1">创建时间</p>
                        <p className="text-gray-300">{new Date(database.createdAt).toLocaleString('zh-CN')}</p>
                      </div>
                      <div className="col-span-2">
                        <p className="text-gray-500 text-xs mb-1">连接字符串</p>
                        <code className="block px-3 py-2 bg-black/20 rounded text-xs text-gray-400 font-mono break-all">
                          {database.type.toLowerCase()}://{database.username}:***@{database.host}:{database.port}/{database.databaseName}
                        </code>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 空状态 */}
        {databases.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />
            </svg>
            <p className="text-sm">暂无数据库配置</p>
            <p className="text-xs mt-1">点击上方按钮添加</p>
          </div>
        )}
      </div>

      {/* 数据库配置弹窗 */}
      {isModalOpen && (
        <DatabaseConfigModal
          mode={editingDatabase ? 'edit' : 'add'}
          config={editingDatabase}
          onClose={() => {
            setIsModalOpen(false)
            setEditingDatabase(null)
          }}
          onSave={handleSave}
        />
      )}
    </>
  )
}
