/**
 * 模型管理配置类型定义
 * 
 * 定义了API、Skills、Database、Tools四个模块的数据接口
 */

// ==================== API 管理数据模型 ====================
export interface ApiConfig {
  id: string
  name: string              // API 名称，如 "OpenAI GPT-4"
  url: string               // API URL
  apiKey?: string           // API Key (可选，密码字段)
  modelName: string         // 模型名称，如 "gpt-4"
  createdAt: string
  updatedAt: string
}

// ==================== Skills 管理数据模型 ====================
export interface SkillConfig {
  id: string
  name: string              // Skill 名称
  description: string       // Skill 描述
  codeContent: string       // 代码内容（多行文本）
  isEnabled: boolean        // 是否启用
  createdAt: string
  updatedAt: string
}

// ==================== Database 连接数据模型 ====================
export type DatabaseType = 'MySQL' | 'PostgreSQL' | 'MongoDB'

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
}

// ==================== Tools 模块数据模型 ====================
export interface ToolConfig {
  id: string
  fileName: string          // 文件名
  fileSize: number          // 文件大小（字节）
  fileType: string          // 文件类型（.py, .js）
  uploadedAt: string
}

// ==================== Mock 初始数据 ====================
export const mockApiConfigs: ApiConfig[] = [
  {
    id: 'api-1',
    name: 'OpenAI GPT-4',
    url: 'https://api.openai.com/v1',
    apiKey: 'sk-xxxxx',
    modelName: 'gpt-4',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z'
  },
  {
    id: 'api-2',
    name: 'Claude 3',
    url: 'https://api.anthropic.com',
    apiKey: 'sk-yyyyy',
    modelName: 'claude-3-opus',
    createdAt: '2024-01-16T14:30:00Z',
    updatedAt: '2024-01-16T14:30:00Z'
  }
]

export const mockSkillConfigs: SkillConfig[] = [
  {
    id: 'skill-1',
    name: '代码生成助手',
    description: '自动生成工业设备控制代码',
    codeContent: `function generateCode(params) {
  // 代码生成逻辑
  const { deviceType, functionality } = params;
  
  // 根据设备类型生成代码
  if (deviceType === 'robot') {
    return generateRobotCode(functionality);
  }
  
  return generatedCode;
}`,
    isEnabled: true,
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z'
  },
  {
    id: 'skill-2',
    name: '数据分析工具',
    description: '处理传感器数据并生成报告',
    codeContent: `function analyzeData(sensorData) {
  // 数据分析逻辑
  const processedData = sensorData.map(data => ({
    timestamp: data.timestamp,
    value: normalizeValue(data.value)
  }));
  
  return generateReport(processedData);
}`,
    isEnabled: false,
    createdAt: '2024-01-16T11:00:00Z',
    updatedAt: '2024-01-16T11:00:00Z'
  }
]

export const mockDatabaseConfigs: DatabaseConfig[] = [
  {
    id: 'db-1',
    name: '生产数据库',
    type: 'PostgreSQL',
    host: 'localhost',
    port: 5432,
    databaseName: 'digital_twin',
    username: 'admin',
    password: '******',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z'
  },
  {
    id: 'db-2',
    name: '测试数据库',
    type: 'MySQL',
    host: 'localhost',
    port: 3306,
    databaseName: 'digital_twin_test',
    username: 'test_user',
    password: '******',
    createdAt: '2024-01-16T09:00:00Z',
    updatedAt: '2024-01-16T09:00:00Z'
  }
]

export const mockToolConfigs: ToolConfig[] = [
  {
    id: 'tool-1',
    fileName: 'data_processor.py',
    fileSize: 2048,
    fileType: '.py',
    uploadedAt: '2024-01-15T10:00:00Z'
  },
  {
    id: 'tool-2',
    fileName: 'model_converter.js',
    fileSize: 1536,
    fileType: '.js',
    uploadedAt: '2024-01-16T12:00:00Z'
  }
]
