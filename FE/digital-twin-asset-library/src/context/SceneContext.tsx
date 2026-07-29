// 场景上下文 - 管理场景状态和导航

'use client'

import { createContext, useContext, useState, useCallback, ReactNode } from 'react'
import { IndustrialScene } from '@/data/mockScenes'

export type PageType = 'ai' | 'assets' | 'scene-mgmt' | 'scene-runner'

interface SceneContext {
  // 当前选中的场景
  currentScene: IndustrialScene | null
  // 设置当前场景
  setCurrentScene: (scene: IndustrialScene | null) => void
  // 清除当前场景
  clearCurrentScene: () => void
  // 场景导航
  navigateToScene: (sceneId: string, target: PageType) => void
  // 设置页面切换回调（由 page.tsx 注入）
  setActivePageCallback: (callback: (page: PageType) => void) => void
  // 更新场景数据
  updateScene: (sceneId: string, updates: Partial<IndustrialScene>) => void
}

const SceneContext = createContext<SceneContext | undefined>(undefined)

export function SceneProvider({ children }: { children: ReactNode }) {
  const [currentScene, setCurrentSceneState] = useState<IndustrialScene | null>(null)
  const [activePageCallback, setActivePageCallback] = useState<((page: PageType) => void) | null>(null)
  const [scenes, setScenes] = useState<Map<string, IndustrialScene>>(new Map())

  const setCurrentScene = useCallback((scene: IndustrialScene | null) => {
    setCurrentSceneState(scene)
    if (scene) {
      localStorage.setItem('currentSceneId', scene.id)
      setScenes(prev => new Map(prev).set(scene.id, scene))
    } else {
      localStorage.removeItem('currentSceneId')
    }
  }, [])

  const clearCurrentScene = useCallback(() => {
    setCurrentSceneState(null)
    localStorage.removeItem('currentSceneId')
  }, [])

  const navigateToScene = useCallback((sceneId: string, target: PageType) => {
    console.log(`导航到场景 ${sceneId}，目标页面: ${target}`)
    
    // 获取场景数据
    const scene = scenes.get(sceneId)
    if (scene) {
      setCurrentSceneState(scene)
    }
    
    // 调用页面切换回调
    if (activePageCallback) {
      activePageCallback(target)
    }
  }, [activePageCallback, scenes])

  const setActivePageCallbackHandler = useCallback((callback: (page: PageType) => void) => {
    setActivePageCallback(() => callback)
  }, [])

  const updateScene = useCallback((sceneId: string, updates: Partial<IndustrialScene>) => {
    setScenes(prev => {
      const newMap = new Map(prev)
      const existingScene = newMap.get(sceneId)
      if (existingScene) {
        newMap.set(sceneId, { ...existingScene, ...updates })
      }
      return newMap
    })
    
    // 如果更新的是当前场景，同步更新 currentScene
    if (currentScene?.id === sceneId) {
      setCurrentSceneState(prev => prev ? { ...prev, ...updates } : null)
    }
  }, [currentScene])

  return (
    <SceneContext.Provider
      value={{
        currentScene,
        setCurrentScene,
        clearCurrentScene,
        navigateToScene,
        setActivePageCallback: setActivePageCallbackHandler,
        updateScene
      }}
    >
      {children}
    </SceneContext.Provider>
  )
}

export function useScene() {
  const context = useContext(SceneContext)
  if (context === undefined) {
    throw new Error('useScene must be used within a SceneProvider')
  }
  return context
}
