// ==================== API 管理数据模型 ====================

// 模型能力类型
export type ModelCapability = 
  | 'text_generation'      // 文本生成
  | 'code_completion'      // 代码补全
  | 'function_calling'     // 函数调用
  | 'image_understanding'  // 图像理解
  | 'web_search'           // 联网搜索
  | 'data_analysis'        // 数据分析

// 输出端口类型
export type OutputPortType = 
  | 'text'              // 纯文本
  | 'json'              // JSON结构化
  | 'streaming'         // 流式输出
  | 'batch'             // 批处理

export interface ApiConfig {
  id: string
  name: string              // API 名称，如 "OpenAI GPT-4"
  url: string               // API URL
  apiKey?: string           // API Key (可选，密码字段)
  modelName: string         // 模型名称，如 "gpt-4"
  capabilities?: ModelCapability[]      // 模型能力（选填）
  contextWindow?: number                // 上下文窗口大小（选填）
  outputPort?: OutputPortType           // 输出端口类型（选填）
  createdAt: string
  updatedAt: string
}

// ==================== Skills 管理数据模型 ====================

// 参考资料文件
export interface ReferenceFile {
  id: string
  name: string              // 文件名
  size: number              // 文件大小（字节）
  type: string              // 文件 MIME 类型
  url: string               // 文件 URL
  uploadedAt: string        // 上传时间
  status: 'uploading' | 'success' | 'error'  // 上传状态
  progress?: number         // 上传进度 0-100
}

export interface SkillConfig {
  id: string
  name: string              // Skill 名称
  description: string       // Skill 描述
  codeContent: string       // 代码内容（多行文本）
  toolCallType: string      // 工具调用形式
  references: ReferenceFile[] // 参考资料文件列表
  isEnabled: boolean        // 是否启用
  createdAt: string
  updatedAt: string
}

// ==================== Database 连接数据模型 ====================
export type DatabaseType = 'MySQL' | 'PostgreSQL' | 'MongoDB'

export type ConnectionStatus = 'connected' | 'disconnected' | 'error' | 'unknown'

export interface DatabaseConfig {
  id: string
  name: string              // 连接名称
  type: DatabaseType        // 数据库类型
  host: string              // 主机地址
  port: number              // 端口
  databaseName: string      // 数据库名
  username: string          // 用户名
  password: string          // 密码
  createdAt: string
  updatedAt: string
  connectionStatus?: ConnectionStatus  // 连接状态
  lastCheckedAt?: string               // 最后检查时间
  errorMessage?: string                // 错误信息
}

// ==================== Tools 模块数据模型 ====================

// 工具文件
export interface ToolFile {
  id: string
  name: string              // 文件名
  size: number              // 文件大小（字节）
  type: string              // 文件类型
  uploadedAt: string        // 上传时间
  url?: string              // 文件 URL
}

export interface ToolConfig {
  id: string
  name: string              // 工具名称
  description: string       // 描述
  callType: string          // 工具调用形式
  files: ToolFile[]         // 文件列表
  createdAt: string
  updatedAt: string
}

// ==================== Toast 通知数据模型 ====================
export interface ToastData {
  message: string
  type: 'success' | 'error' | 'info'
}

// ==================== Mock 初始数据 ====================
export const mockApiConfigs: ApiConfig[] = [
  {
    id: 'api-1',
    name: 'OpenAI GPT-4',
    url: 'https://api.openai.com/v1',
    apiKey: 'sk-xxxxxxxxxxxxx',
    modelName: 'gpt-4',
    capabilities: ['text_generation', 'code_completion', 'function_calling', 'image_understanding'],
    contextWindow: 128000,
    outputPort: 'text',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z'
  },
  {
    id: 'api-2',
    name: 'Claude 3 Opus',
    url: 'https://api.anthropic.com',
    apiKey: 'sk-yyyyyyyyyyyyy',
    modelName: 'claude-3-opus',
    capabilities: ['text_generation', 'code_completion', 'image_understanding'],
    contextWindow: 200000,
    outputPort: 'streaming',
    createdAt: '2024-01-16T14:30:00Z',
    updatedAt: '2024-01-16T14:30:00Z'
  }
]

export const mockSkillConfigs: SkillConfig[] = [
  {
    id: 'skill-1',
    name: '代码生成助手',
    description: '自动生成工业设备控制代码',
    codeContent: `function generateControlCode(deviceType, params) {
  // 根据设备类型生成控制代码
  switch(deviceType) {
    case 'robot':
      return generateRobotCode(params);
    case 'conveyor':
      return generateConveyorCode(params);
    default:
      return generateDefaultCode(params);
  }
}`,
    toolCallType: 'function_call',
    references: [],
    isEnabled: true,
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z'
  },
  {
    id: 'skill-2',
    name: '场景分析器',
    description: '分析工业场景并提供优化建议',
    codeContent: `function analyzeScene(sceneData) {
  // 分析场景数据
  const metrics = calculateMetrics(sceneData);
  const suggestions = generateSuggestions(metrics);
  return { metrics, suggestions };
}`,
    toolCallType: 'prompt_template',
    references: [],
    isEnabled: false,
    createdAt: '2024-01-16T09:00:00Z',
    updatedAt: '2024-01-16T09:00:00Z'
  }
]

export const mockDatabaseConfigs: DatabaseConfig[] = [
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
    updatedAt: '2024-01-15T10:00:00Z'
  }
]

export const mockToolConfigs: ToolConfig[] = [
  {
    id: 'tool-1',
    name: '数据处理器',
    description: '处理传感器数据并生成报告',
    callType: 'function_call',
    files: [
      {
        id: 'file-1',
        name: 'data_processor.py',
        size: 2048,
        type: '.py',
        uploadedAt: '2024-01-15T10:00:00Z'
      }
    ],
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z'
  },
  {
    id: 'tool-2',
    name: '模型验证器',
    description: '验证3D模型的完整性和格式正确性',
    callType: 'local_script',
    files: [
      {
        id: 'file-2',
        name: 'model_validator.js',
        size: 1536,
        type: '.js',
        uploadedAt: '2024-01-16T14:00:00Z'
      }
    ],
    createdAt: '2024-01-16T14:00:00Z',
    updatedAt: '2024-01-16T14:00:00Z'
  }
]
