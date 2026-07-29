'use client'

import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react'

export interface TechnicalParam {
  key: string
  label: string
  value: string
}

export interface Asset {
  id: string
  name: string
  description: string
  code: string
  deviceType: string
  sceneType: string
  thumbnail: string
  modelFile?: string
  modelUrl?: string
  csharpCode?: string
  technicalParams?: TechnicalParam[]
  createdAt: string
}

export interface DeviceType {
  id: string
  name: string
  icon?: string
  isDefault: boolean
}

export interface SceneType {
  id: string
  name: string
  icon?: string
  isDefault: boolean
}

interface AssetContextType {
  // Assets
  assets: Asset[]
  addAsset: (asset: Omit<Asset, 'id' | 'createdAt'>) => Promise<boolean>
  updateAsset: (id: string, asset: Partial<Asset>) => Promise<boolean>
  deleteAsset: (id: string) => Promise<boolean>
  getAsset: (id: string) => Asset | undefined

  // Device Types
  deviceTypes: DeviceType[]
  addDeviceType: (name: string, icon?: string) => void
  deleteDeviceType: (id: string) => void

  // Scene Types
  sceneTypes: SceneType[]
  addSceneType: (name: string, icon?: string) => void
  deleteSceneType: (id: string) => void

  // Search/Filter
  searchAssets: (query: string, deviceType?: string, sceneType?: string) => Asset[]
}

const AssetContext = createContext<AssetContextType | undefined>(undefined)

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

interface AssetProviderProps {
  children: ReactNode
}

// Default data
const defaultDeviceTypes: DeviceType[] = [
  { id: 'dt-1', name: '机器人', icon: '🤖', isDefault: false },
  { id: 'dt-2', name: '传感器', icon: '📡', isDefault: false },
  { id: 'dt-3', name: '机械臂', icon: '🦾', isDefault: false },
  { id: 'dt-4', name: '传送带', icon: '➡️', isDefault: false },
  { id: 'dt-5', name: '控制柜', icon: '🎛️', isDefault: false },
  { id: 'dt-6', name: '工业相机', icon: '📷', isDefault: false },
  { id: 'dt-other', name: '其它设备', icon: '📦', isDefault: true },
]

const defaultSceneTypes: SceneType[] = [
  { id: 'st-1', name: '智能制造', icon: '🏭', isDefault: false },
  { id: 'st-2', name: '仓储物流', icon: '📦', isDefault: false },
  { id: 'st-3', name: '装配线', icon: '🔧', isDefault: false },
  { id: 'st-4', name: '检测中心', icon: '🔬', isDefault: false },
  { id: 'st-5', name: '安全监控', icon: '🛡️', isDefault: false },
  { id: 'st-6', name: '能源管理', icon: '⚡', isDefault: false },
  { id: 'st-other', name: '其它场景', icon: '📍', isDefault: true },
]

const sampleAssets: Asset[] = [
  {
    id: 'asset-1',
    name: '六轴工业机器人',
    description: '高性能六轴工业机器人，适用于焊接、搬运、装配等多种工业场景。具有高精度、高速度的特点，支持多种末端执行器。',
    code: `// 控制代码示例
class RobotController {
  void MoveToPosition(float x, float y, float z) {
    // 移动到指定位置
  }
}`,
    deviceType: 'dt-1',
    sceneType: 'st-1',
    thumbnail: '🤖',
    modelFile: 'robot_arm.fbx',
    csharpCode: `using UnityEngine;

public class RobotArm : MonoBehaviour {
    public float speed = 5f;
    private Transform[] joints;

    void Start() {
        joints = GetComponentsInChildren<Transform>();
    }

    void Update() {
        // 机器人控制逻辑
    }
}`,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'asset-2',
    name: '温湿度传感器',
    description: '高精度温湿度传感器，实时监测环境温度和湿度，支持多种通讯协议，广泛应用于环境监测。',
    code: `// 传感器数据读取
SensorData data = sensor.Read();
Console.WriteLine($"温度: {data.Temperature}°C, 湿度: {data.Humidity}%");`,
    deviceType: 'dt-2',
    sceneType: 'st-1',
    thumbnail: '📡',
    modelFile: 'sensor.fbx',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'asset-3',
    name: '智能传送带',
    description: '智能化传送系统，支持速度调节、方向控制、物品检测等功能，适用于物流仓储场景。',
    code: `// 传送带控制
ConveyorBelt belt = new ConveyorBelt();
belt.SetSpeed(2.5m/s);
belt.Start();`,
    deviceType: 'dt-4',
    sceneType: 'st-2',
    thumbnail: '➡️',
    modelFile: 'conveyor.fbx',
    csharpCode: `using UnityEngine;

public class ConveyorBelt : MonoBehaviour {
    public float beltSpeed = 2f;
    public Vector3 direction = Vector3.right;

    void OnCollisionStay(Collision collision) {
        Rigidbody rb = collision.rigidbody;
        if (rb != null) {
            rb.MovePosition(rb.position + direction * beltSpeed * Time.deltaTime);
        }
    }
}`,
    createdAt: new Date().toISOString(),
  },
]

export function AssetProvider({ children }: AssetProviderProps) {
  const [assets, setAssets] = useState<Asset[]>([])
  const [deviceTypes, setDeviceTypes] = useState<DeviceType[]>([])
  const [sceneTypes, setSceneTypes] = useState<SceneType[]>([])

  // 从后端获取资产数据 - 增加防御性编程
  const fetchAssets = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/api/assets`);
      
      if (!response.ok) {
        throw new Error(`HTTP 错误! 状态码: ${response.status}`);
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(`非预期的响应格式: ${contentType}`);
      }

      const data = await response.json();
      if (!Array.isArray(data)) {
        throw new Error('API 返回数据格式不正确，预期为数组');
      }

      const mappedAssets = data.map((item: any) => ({
        id: item.id,
        name: item.asset_name,
        description: item.description || '',
        code: item.parameters_schema ? (typeof item.parameters_schema === 'string' ? item.parameters_schema : JSON.stringify(item.parameters_schema)) : '',
        deviceType: item.tool_type || 'dt-other',
        sceneType: item.domain || 'st-other',
        thumbnail: '📦',
        modelUrl: item.resource_url,
        technicalParams: Array.isArray(item.technical_params) 
          ? item.technical_params.map((param: any) => ({
              key: String(param.key || ''),
              label: String(param.label || ''),
              value: String(param.value || ''),
            }))
          : [],
        createdAt: item.created_at || new Date().toISOString(),
      }));
      
      setAssets(mappedAssets);
    } catch (error) {
      console.warn('无法连接到后端，已启用前端离线兜底模式:', error instanceof Error ? error.message : '连接超时');
      
      // 降级策略 1: 尝试从 localStorage 恢复
      try {
        const savedAssets = localStorage.getItem('assets');
        if (savedAssets) {
          const parsed = JSON.parse(savedAssets);
          if (Array.isArray(parsed)) {
            setAssets(parsed);
            return;
          }
        }
      } catch (e) {
        console.error('解析本地缓存资产失败:', e);
      }
      
      // 降级策略 2: 使用内置 Mock 数据
      setAssets(sampleAssets);
    }
  }, []);

  useEffect(() => {
    // 初始化设备和场景分类
    try {
      const savedDeviceTypes = localStorage.getItem('deviceTypes')
      const savedSceneTypes = localStorage.getItem('sceneTypes')
      setDeviceTypes(savedDeviceTypes ? JSON.parse(savedDeviceTypes) : defaultDeviceTypes)
      setSceneTypes(savedSceneTypes ? JSON.parse(savedSceneTypes) : defaultSceneTypes)
    } catch (e) {
      setDeviceTypes(defaultDeviceTypes)
      setSceneTypes(defaultSceneTypes)
    }

    // 触发数据获取
    fetchAssets();
  }, [fetchAssets])

  // 资产操作 - 同样增加防御逻辑
  const addAsset = async (asset: Omit<Asset, 'id' | 'createdAt'>): Promise<boolean> => {
    try {
      const newAsset: Asset = {
        ...asset,
        id: `asset-${Date.now()}`,
        createdAt: new Date().toISOString(),
      }
      
      const updatedAssets = [...assets, newAsset]
      setAssets(updatedAssets)
      localStorage.setItem('assets', JSON.stringify(updatedAssets))
      
      // 尝试向后端同步
      try {
        const payload = {
          asset_name: asset.name,
          category: 'model',
          description: asset.description,
          domain: asset.sceneType,
          tool_type: asset.deviceType,
          resource_url: asset.modelUrl || 'Assets/Unknown',
          parameters_schema: asset.code ? { code: asset.code } : {},
          technical_params: asset.technicalParams || []
        }
        
        await fetch(`${API_URL}/api/assets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
      } catch (e) {
        console.warn('后端同步失败，资产仅保存在本地存储');
      }
      
      return true
    } catch (error) {
      console.error('添加资产失败:', error)
      return false
    }
  }

  const updateAsset = async (id: string, updates: Partial<Asset>): Promise<boolean> => {
    try {
      const updatedAssets = assets.map(a => a.id === id ? { ...a, ...updates } : a)
      setAssets(updatedAssets)
      localStorage.setItem('assets', JSON.stringify(updatedAssets))

      try {
        const payload: any = {};
        if (updates.name) payload.asset_name = updates.name;
        if (updates.description) payload.description = updates.description;
        if (updates.sceneType) payload.domain = updates.sceneType;
        if (updates.deviceType) payload.tool_type = updates.deviceType;
        if (updates.modelUrl) payload.resource_url = updates.modelUrl;
        if (updates.code) payload.parameters_schema = { code: updates.code };
        if (updates.technicalParams) payload.technical_params = updates.technicalParams;

        await fetch(`${API_URL}/api/assets/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } catch (e) {
        console.warn('后端更新失败，仅在本地生效');
      }
      return true;
    } catch (error) {
      console.error('更新资产失败:', error)
      return false
    }
  }

  const deleteAsset = async (id: string): Promise<boolean> => {
    try {
      const updatedAssets = assets.filter(a => a.id !== id)
      setAssets(updatedAssets)
      localStorage.setItem('assets', JSON.stringify(updatedAssets))

      try {
        await fetch(`${API_URL}/api/assets/${id}`, { method: 'DELETE' });
      } catch (e) {
        console.warn('后端删除失败，仅在本地生效');
      }
      return true
    } catch (error) {
      console.error('删除资产失败:', error)
      return false
    }
  }

  const getAsset = (id: string) => assets.find(a => a.id === id)

  // Device type operations
  const addDeviceType = (name: string, icon?: string) => {
    const newType = { id: `dt-${Date.now()}`, name, icon, isDefault: false }
    const updated = [...deviceTypes, newType]
    setDeviceTypes(updated)
    localStorage.setItem('deviceTypes', JSON.stringify(updated))
  }

  const deleteDeviceType = (id: string) => {
    const typeToDelete = deviceTypes.find(t => t.id === id)
    if (typeToDelete?.isDefault) return
    const updated = deviceTypes.filter(t => t.id !== id)
    setDeviceTypes(updated)
    localStorage.setItem('deviceTypes', JSON.stringify(updated))
  }

  // Scene type operations
  const addSceneType = (name: string, icon?: string) => {
    const newType = { id: `st-${Date.now()}`, name, icon, isDefault: false }
    const updated = [...sceneTypes, newType]
    setSceneTypes(updated)
    localStorage.setItem('sceneTypes', JSON.stringify(updated))
  }

  const deleteSceneType = (id: string) => {
    const typeToDelete = sceneTypes.find(t => t.id === id)
    if (typeToDelete?.isDefault) return
    const updated = sceneTypes.filter(t => t.id !== id)
    setSceneTypes(updated)
    localStorage.setItem('sceneTypes', JSON.stringify(updated))
  }

  // Search/Filter
  const searchAssets = (query: string, deviceType?: string, sceneType?: string) => {
    return assets.filter(asset => {
      const matchesQuery = !query || 
        asset.name.toLowerCase().includes(query.toLowerCase()) ||
        asset.description.toLowerCase().includes(query.toLowerCase())
      
      const matchesDevice = !deviceType || asset.deviceType === deviceType
      const matchesScene = !sceneType || asset.sceneType === sceneType
      
      return matchesQuery && matchesDevice && matchesScene
    })
  }

  return (
    <AssetContext.Provider value={{
      assets,
      addAsset,
      updateAsset,
      deleteAsset,
      getAsset,
      deviceTypes,
      addDeviceType,
      deleteDeviceType,
      sceneTypes,
      addSceneType,
      deleteSceneType,
      searchAssets
    }}>
      {children}
    </AssetContext.Provider>
  )
}

export function useAssets() {
  const context = useContext(AssetContext)
  if (context === undefined) {
    throw new Error('useAssets must be used within an AssetProvider')
  }
  return context
}
