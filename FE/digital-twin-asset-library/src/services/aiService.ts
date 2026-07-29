/**
 * AI服务接口层
 *
 * 已改造为真实 HTTP 请求，连接后端 API。
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

/**
 * 3D模型生成参数
 */
export interface Model3DGenerationParams {
  assetType?: string        // 资产类型（机器人、传送带等）
  name?: string             // 模型名称
  description?: string       // 模型描述
  size?: {
    length?: number        // 长度（米）
    width?: number         // 宽度（米）
    height?: number        // 高度（米）
  }
  material?: string         // 材质类型
  color?: string           // 颜色
  features?: string[]      // 特性列表
}

/**
 * 3D模型生成结果
 */
export interface Model3DGenerationResult {
  success: boolean
  message?: string
  modelData?: {
    url?: string           // 模型URL
    glbData?: string      // GLB格式数据
    thumbnail?: string     // 缩略图数据
    metadata?: {
      vertices?: number
      triangles?: number
      format?: string
    }
  }
  error?: string
}

/**
 * 资产推荐参数
 */
export interface AssetRecommendationParams {
  sceneType?: string       // 场景类型
  usage?: string           // 使用场景
  requirements?: string[]   // 需求列表
  budget?: string          // 预算/级别
}

/**
 * 资产推荐结果
 */
export interface AssetRecommendationResult {
  success: boolean
  recommendations?: {
    assetId: string
    assetName: string
    description: string
    matchScore: number    // 匹配度 0-100
    reasons: string[]     // 推荐理由
  }[]
  message?: string
  error?: string
}

/**
 * 代码生成参数
 */
export interface CodeGenerationParams {
  assetName?: string
  codeType?: 'javascript' | 'csharp' | 'python'
  functionality?: string[]   // 需要实现的功能
}

/**
 * 代码生成结果
 */
export interface CodeGenerationResult {
  success: boolean
  code?: string
  language?: string
  message?: string
  error?: string
}

/**
 * 3D模型生成任务状态
 */
export type TaskStatus = 'preparing' | 'writing' | 'rendering' | 'completed' | 'failed';

export interface GenerationTaskResponse {
  success: boolean;
  taskId: string;
  message?: string;
  error?: string;
}

export interface TaskStatusResponse {
  status: TaskStatus;
  progress: number; // 0-100
  message: string;
  result?: Model3DGenerationResult['modelData'];
  error?: string;
}

/**
 * AI服务接口类
 */
class AIService {
  /**
   * 通用 POST 请求封装
   */
  private async post<T>(endpoint: string, body: any): Promise<T> {
    try {
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      return await response.json() as T;
    } catch (error) {
      console.error(`API request failed for ${endpoint}:`, error);
      throw error;
    }
  }

  /**
   * 发起3D模型生成任务
   * 
   * @param params 3D模型生成参数
   * @returns 任务ID响应
   */
  async generate3DModel(params: Model3DGenerationParams): Promise<GenerationTaskResponse> {
    const result = await this.post<GenerationTaskResponse>('/api/generate/3d', params);
    if (!result.success) {
      throw new Error(result.error || result.message || '生成请求失败');
    }
    return result;
  }

  /**
   * 查询生成任务状态
   * 
   * @param taskId 任务ID
   * @returns 任务状态响应
   */
  async checkTaskStatus(taskId: string): Promise<TaskStatusResponse> {
    const response = await fetch(`${API_URL}/api/tasks/${taskId}`);
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || errorData.message || `HTTP error! status: ${response.status}`);
    }
    return await response.json() as TaskStatusResponse;
  }

  /**
   * 推荐资产
   *
   * @param params 推荐参数
   * @returns 推荐结果
   */
  async recommendAssets(params: AssetRecommendationParams): Promise<AssetRecommendationResult> {
    return this.post<AssetRecommendationResult>('/api/recommend/assets', params);
  }

  /**
   * 生成控制代码
   *
   * @param params 代码生成参数
   * @returns 代码生成结果
   */
  async generateCode(params: CodeGenerationParams): Promise<CodeGenerationResult> {
    return this.post<CodeGenerationResult>('/api/generate/code', params);
  }

  /**
   * 聊天对话 (流式请求)
   * 
   * @param message 用户消息
   * @param context 对话上下文（历史消息）
   * @param onChunk 接收到数据块时的回调函数
   * @returns 完整的 AI 回复文本
   */
  async chatStream(
    message: string, 
    context: string[] | undefined, 
    onChunk: (chunk: string) => void
  ): Promise<string> {
    const response = await fetch(`${API_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
      },
      body: JSON.stringify({ message, context, stream: true }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || errorData.message || `HTTP error! status: ${response.status}`);
    }

    if (!response.body) {
      throw new Error('ReadableStream not supported');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      
      // 处理 SSE 格式 (假设后端返回 data: 内容\n\n)
      const lines = chunk.split('\n');
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const content = line.slice(6);
          if (content === '[DONE]') continue;
          
          try {
            // 尝试解析 JSON (如果是 JSON 格式的数据块)
            const data = JSON.parse(content);
            const text = data.content || data.text || '';
            fullText += text;
            onChunk(text);
          } catch (e) {
            // 如果不是 JSON，直接当作文本处理
            fullText += content;
            onChunk(content);
          }
        }
      }
    }

    return fullText;
  }

  /**
   * 聊天对话 (同步，保留用于兼容)
   */
  async chat(message: string, context?: string[]): Promise<string> {
    try {
      const result = await this.post<{ reply: string }>('/api/chat', { message, context });
      return result.reply;
    } catch (error) {
      return '抱歉，AI 助手暂时无法响应。请检查后端连接（' + API_URL + '）是否正常。';
    }
  }

  /**
   * 辅助方法：清理名称为合法的类名
   */
  private sanitizeName(name?: string): string {
    if (!name) return 'Asset'
    return name
      .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '')
      .replace(/\s+/g, '')
      .substring(0, 50) || 'Asset'
  }
}

// 导出单例实例
export const aiService = new AIService()
