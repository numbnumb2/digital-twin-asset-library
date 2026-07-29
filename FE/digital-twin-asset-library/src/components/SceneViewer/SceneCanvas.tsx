// Three.js 渲染容器

'use client'

import { useRef, useEffect, useState, useCallback } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
import { MockDataSource } from '@/lib/data-sources'

interface SceneCanvasProps {
  dataSource: MockDataSource
  onReady?: () => void
  onFPSUpdate?: (fps: number) => void
}

export function SceneCanvas({ dataSource, onReady, onFPSUpdate }: SceneCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const animationIdRef = useRef<number | null>(null)
  const lastTimeRef = useRef<number>(0)
  const frameCountRef = useRef<number>(0)
  const fpsUpdateTimeRef = useRef<number>(0)
  const [isMounted, setIsMounted] = useState(false)

  // 缩放控制
  const zoomIn = useCallback(() => {
    if (cameraRef.current) {
      cameraRef.current.position.multiplyScalar(0.9)
    }
  }, [])

  const zoomOut = useCallback(() => {
    if (cameraRef.current) {
      cameraRef.current.position.multiplyScalar(1.1)
    }
  }, [])

  const resetView = useCallback(() => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(5, 4, 5)
      controlsRef.current.target.set(0, 1, 0)
      controlsRef.current.update()
    }
  }, [])

  useEffect(() => {
    setIsMounted(true)
  }, [])

  useEffect(() => {
    if (!containerRef.current || !isMounted) return

    const container = containerRef.current
    const width = container.clientWidth
    const height = container.clientHeight
    
    if (width === 0 || height === 0) return

    let cleanupFn: (() => void) | undefined

    const initThree = async () => {
      // 创建场景
      const scene = new THREE.Scene()
      sceneRef.current = scene

      // 创建相机
      const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000)
      camera.position.set(5, 4, 5)
      camera.lookAt(0, 1, 0)
      cameraRef.current = camera

      // 创建渲染器
      const renderer = new THREE.WebGLRenderer({ 
        antialias: true, 
        alpha: true,
        powerPreference: 'high-performance'
      })
      renderer.setSize(width, height)
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.2
      container.appendChild(renderer.domElement)
      rendererRef.current = renderer

      // 创建控制器
      const controls = new OrbitControls(camera, renderer.domElement)
      controls.enableDamping = true
      controls.dampingFactor = 0.05
      controls.minDistance = 2
      controls.maxDistance = 15
      controls.target.set(0, 1, 0)
      controls.update()
      controlsRef.current = controls

      // 初始化数据源场景
      dataSource.initializeScene(scene, camera)

      // 动画循环
      const startTime = performance.now()
      lastTimeRef.current = startTime
      fpsUpdateTimeRef.current = startTime
      
      const animate = () => {
        animationIdRef.current = requestAnimationFrame(animate)
        
        const currentTime = performance.now()
        const deltaTime = (currentTime - lastTimeRef.current) / 1000
        lastTimeRef.current = currentTime
        
        // 更新控制器
        controls.update()
        
        // 更新数据源
        dataSource.update()
        
        // 渲染
        renderer.render(scene, camera)
        
        // FPS 计算
        frameCountRef.current++
        if (currentTime - fpsUpdateTimeRef.current >= 1000) {
          onFPSUpdate?.(frameCountRef.current)
          frameCountRef.current = 0
          fpsUpdateTimeRef.current = currentTime
        }
      }
      animate()

      onReady?.()

      // ResizeObserver
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width: w, height: h } = entry.contentRect
          if (w === 0 || h === 0) continue
          
          camera.aspect = w / h
          camera.updateProjectionMatrix()
          renderer.setSize(w, h)
        }
      })
      resizeObserver.observe(container)

      // 清理函数
      cleanupFn = () => {
        if (animationIdRef.current !== null) {
          cancelAnimationFrame(animationIdRef.current)
        }
        resizeObserver.disconnect()
        controls.dispose()
        renderer.dispose()
        
        if (container.contains(renderer.domElement)) {
          container.removeChild(renderer.domElement)
        }
      }
    }

    initThree()

    return () => {
      if (cleanupFn) cleanupFn()
    }
  }, [isMounted, dataSource, onReady, onFPSUpdate])

  if (!isMounted) {
    return <div className="w-full h-full" />
  }

  return <div ref={containerRef} className="w-full h-full" />
}

// 导出控制函数类型
export type SceneCanvasControls = {
  zoomIn: () => void
  zoomOut: () => void
  resetView: () => void
}
