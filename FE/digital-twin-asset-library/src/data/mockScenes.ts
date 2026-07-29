// 模拟工业场景数据

export interface IndustrialScene {
  id: string
  name: string
  description: string
  thumbnail: string // 使用 emoji 或颜色渐变作为占位
  gradient: string // 背景渐变色
  likes: number
  author: string
  authorAvatar: string
  tags: string[]
  createdAt: Date
  modelUrl?: string
  // 新增字段
  status: 'running' | 'idle' | 'maintenance' | 'offline' // 场景运行状态
  isFavorite: boolean // 是否收藏
  assetCount: number // 关联资产数量
  lastUpdate: string // 最近更新时间描述
}

export const mockScenes: IndustrialScene[] = [
  {
    id: 'scene-1',
    name: '智能仓储中心',
    description: '自动化立体仓库，配备AGV小车和智能货架系统',
    thumbnail: '🏭',
    gradient: 'from-blue-600/20 to-cyan-600/20',
    likes: 328,
    author: '工程师张',
    authorAvatar: '👨‍💼',
    tags: ['仓储', 'AGV', '自动化'],
    createdAt: new Date('2024-01-15'),
    status: 'running',
    isFavorite: true,
    assetCount: 12,
    lastUpdate: '今天'
  },
  {
    id: 'scene-2',
    name: '汽车装配线',
    description: '现代化汽车生产线，包含焊接机器人和传送带',
    thumbnail: '🚗',
    gradient: 'from-orange-600/20 to-red-600/20',
    likes: 256,
    author: '设计师李',
    authorAvatar: '👩‍🎨',
    tags: ['汽车', '装配', '机器人'],
    createdAt: new Date('2024-01-12'),
    status: 'idle',
    isFavorite: false,
    assetCount: 18,
    lastUpdate: '昨天'
  },
  {
    id: 'scene-3',
    name: '数字化车间',
    description: '数控机床车间，实时监控设备运行状态',
    thumbnail: '⚙️',
    gradient: 'from-purple-600/20 to-pink-600/20',
    likes: 412,
    author: '技术员王',
    authorAvatar: '👨‍🔧',
    tags: ['车间', '数控', '监控'],
    createdAt: new Date('2024-01-10'),
    status: 'running',
    isFavorite: true,
    assetCount: 15,
    lastUpdate: '今天'
  },
  {
    id: 'scene-4',
    name: '物流分拣中心',
    description: '高速分拣系统，智能识别包裹并自动分拣',
    thumbnail: '📦',
    gradient: 'from-green-600/20 to-emerald-600/20',
    likes: 189,
    author: '产品经理赵',
    authorAvatar: '👨‍💻',
    tags: ['物流', '分拣', '智能'],
    createdAt: new Date('2024-01-08'),
    status: 'maintenance',
    isFavorite: false,
    assetCount: 8,
    lastUpdate: '3天前'
  },
  {
    id: 'scene-5',
    name: '智能工厂全景',
    description: '数字化工厂全景模型，集成生产、仓储、物流',
    thumbnail: '🏗️',
    gradient: 'from-indigo-600/20 to-blue-600/20',
    likes: 567,
    author: '架构师陈',
    authorAvatar: '🧑‍💼',
    tags: ['工厂', '全景', '数字化'],
    createdAt: new Date('2024-01-05'),
    status: 'running',
    isFavorite: false,
    assetCount: 25,
    lastUpdate: '今天'
  },
  {
    id: 'scene-6',
    name: '港口集装箱码头',
    description: '自动化集装箱码头，龙门吊和AGV协同作业',
    thumbnail: '🚢',
    gradient: 'from-cyan-600/20 to-teal-600/20',
    likes: 234,
    author: '工程师刘',
    authorAvatar: '👨‍🔬',
    tags: ['港口', '集装箱', '自动化'],
    createdAt: new Date('2024-01-03'),
    status: 'idle',
    isFavorite: true,
    assetCount: 20,
    lastUpdate: '1周前'
  },
  {
    id: 'scene-7',
    name: '能源监控中心',
    description: '智能电网监控中心，实时监测电力分配',
    thumbnail: '⚡',
    gradient: 'from-yellow-600/20 to-amber-600/20',
    likes: 145,
    author: '分析师周',
    authorAvatar: '👩‍💼',
    tags: ['能源', '电网', '监控'],
    createdAt: new Date('2024-01-01'),
    status: 'offline',
    isFavorite: false,
    assetCount: 5,
    lastUpdate: '2周前'
  },
  {
    id: 'scene-8',
    name: '食品加工车间',
    description: '无菌食品生产线，符合食品安全标准',
    thumbnail: '🍞',
    gradient: 'from-rose-600/20 to-pink-600/20',
    likes: 178,
    author: '品控师吴',
    authorAvatar: '👨‍🍳',
    tags: ['食品', '加工', '无菌'],
    createdAt: new Date('2023-12-28'),
    status: 'maintenance',
    isFavorite: false,
    assetCount: 10,
    lastUpdate: '1周前'
  }
]

// 快速操作入口数据
export interface QuickAction {
  id: string
  title: string
  description: string
  icon: string
  type: 'recent' | 'template' | 'tutorial'
}

export const quickActions: QuickAction[] = [
  {
    id: 'qa-1',
    title: '继续上次场景',
    description: '智能仓储中心 - 未完成',
    icon: '🔄',
    type: 'recent'
  },
  {
    id: 'qa-2',
    title: '快速创建场景',
    description: '从模板开始',
    icon: '⚡',
    type: 'template'
  },
  {
    id: 'qa-3',
    title: '场景设计教程',
    description: '学习最佳实践',
    icon: '📚',
    type: 'tutorial'
  }
]
