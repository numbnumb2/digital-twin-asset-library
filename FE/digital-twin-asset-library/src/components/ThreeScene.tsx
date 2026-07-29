'use client'

import { useRef, useEffect, useState } from 'react'
import { useWebSocketControls } from './SceneViewer/hooks/useWebSocketControls'

interface SceneProps {
  modelUrl?: string
}

export function Scene({ modelUrl }: SceneProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isMounted, setIsMounted] = useState(false)
  const { latestMessage } = useWebSocketControls()
  const sceneRef = useRef<any>(null)

  useEffect(() => {
    setIsMounted(true)
  }, [])

  // 监听 WebSocket 消息并更新场景
  useEffect(() => {
    if (!latestMessage || !sceneRef.current) return

    console.log('收到 WebSocket 指令:', latestMessage)

    const { topic, action, targetId, color } = latestMessage

    if (topic === 'equipment_status') {
      // 遍历场景中的物体，根据 targetId 寻找目标并修改颜色
      sceneRef.current.traverse((child: any) => {
        // 如果没有 targetId 或者匹配 targetId
        if (child.isMesh && (!targetId || child.name.includes(targetId) || child.uuid.includes(targetId))) {
          if (action === 'alert') {
            // 记录原始颜色以便恢复
            if (!child.userData.originalColor) {
              child.userData.originalColor = child.material.color.getHex()
            }
            child.material.color.set(color || 0xff0000)
          } else if (action === 'normal') {
            const originalColor = child.userData.originalColor || 0x3b82f6
            child.material.color.set(originalColor)
          }
        }
      })
    }
  }, [latestMessage])

  useEffect(() => {
    if (!containerRef.current || !isMounted) return

    let cleanupFn: (() => void) | undefined

    const initThree = () => {
      const container = containerRef.current
      if (!container) return

      const width = container.clientWidth
      const height = container.clientHeight
      if (width === 0 || height === 0) return false

      // Dynamically import THREE and dependencies only on client side
      const init = async () => {
        const THREE = await import('three')
        const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls')
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader')
        const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader')

        // Scene setup
        const scene = new THREE.Scene()
        sceneRef.current = scene // 保存引用
        scene.background = new THREE.Color(0x1a1a2e)

        // Camera setup
        const camera = new THREE.PerspectiveCamera(
          75,
          width / height,
          0.1,
          1000
        )
        camera.position.set(5, 5, 5)

        // Renderer setup
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
        renderer.setSize(width, height)
        renderer.setPixelRatio(window.devicePixelRatio)
        renderer.shadowMap.enabled = true
        renderer.shadowMap.type = THREE.PCFSoftShadowMap
        container.appendChild(renderer.domElement)

        // Controls
        const controls = new OrbitControls(camera, renderer.domElement)
        controls.enableDamping = true
        controls.dampingFactor = 0.05
        controls.minDistance = 2
        controls.maxDistance = 20

        // Lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.7)
        scene.add(ambientLight)

        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8)
        directionalLight.position.set(10, 15, 10)
        directionalLight.castShadow = true
        directionalLight.shadow.mapSize.width = 2048
        directionalLight.shadow.mapSize.height = 2048
        scene.add(directionalLight)

        const fillLight = new THREE.DirectionalLight(0x6a8fff, 0.3)
        fillLight.position.set(-10, 5, -10)
        scene.add(fillLight)

        // Accent lights for Hyper3D style
        const purpleLight = new THREE.PointLight(0xa855f7, 0.4, 20)
        purpleLight.position.set(-5, 3, 5)
        scene.add(purpleLight)

        const pinkLight = new THREE.PointLight(0xec4899, 0.3, 20)
        pinkLight.position.set(5, 3, -5)
        scene.add(pinkLight)

        // Grid
        const gridHelper = new THREE.GridHelper(20, 20, 0x4a3a6a, 0x2a2a4e)
        gridHelper.position.y = -0.01
        scene.add(gridHelper)

        // Ground plane for shadows
        const groundGeometry = new THREE.PlaneGeometry(20, 20)
        const groundMaterial = new THREE.ShadowMaterial({ opacity: 0.15 })
        const ground = new THREE.Mesh(groundGeometry, groundMaterial)
        ground.rotation.x = -Math.PI / 2
        ground.receiveShadow = true
        scene.add(ground)

        // Load model or show placeholder
        const addPlaceholderCube = () => {
          const geometry = new THREE.BoxGeometry(2, 2, 2)
          const material = new THREE.MeshStandardMaterial({
            color: 0x3b82f6,
            metalness: 0.2,
            roughness: 0.4,
          })
          const cube = new THREE.Mesh(geometry, material)
          cube.castShadow = true
          cube.receiveShadow = true
          scene.add(cube)
        }

        // Helper function to get file extension
        const getFileExtension = (url: string): string => {
          const extension = url.split('.').pop()?.toLowerCase() || ''
          return extension
        }

        // Unified model loading function
        const loadModel = async (url: string): Promise<THREE.Object3D | null> => {
          const extension = getFileExtension(url)
          
          try {
            if (extension === 'fbx') {
              const loader = new FBXLoader()
              return new Promise((resolve, reject) => {
                loader.load(
                  url,
                  (model) => resolve(model),
                  (xhr) => {
                    console.log(`FBX loading: ${(xhr.loaded / xhr.total) * 100}%`)
                  },
                  (error) => {
                    console.error('FBX loading error:', error)
                    reject(error)
                  }
                )
              })
            } else if (extension === 'glb' || extension === 'gltf') {
              const loader = new GLTFLoader()
              return new Promise((resolve, reject) => {
                loader.load(
                  url,
                  (gltf) => resolve(gltf.scene),
                  (xhr) => {
                    console.log(`GLB/GLTF loading: ${(xhr.loaded / xhr.total) * 100}%`)
                  },
                  (error) => {
                    console.error('GLB/GLTF loading error:', error)
                    reject(error)
                  }
                )
              })
            } else {
              console.error(`Unsupported model format: ${extension}`)
              return null
            }
          } catch (error) {
            console.error('Model loading failed:', error)
            return null
          }
        }

        // Load model or show placeholder
        if (modelUrl) {
          try {
            const model = await loadModel(modelUrl)
            
            if (model) {
              // Calculate bounding box and normalize scale
              const box = new THREE.Box3().setFromObject(model)
              const center = box.getCenter(new THREE.Vector3())
              const size = box.getSize(new THREE.Vector3())
              const maxDim = Math.max(size.x, size.y, size.z)
              const scale = 3 / maxDim

              // Center and scale the model
              model.position.sub(center.multiplyScalar(scale))
              model.scale.setScalar(scale)

              // Enable shadows for all meshes
              model.traverse((child) => {
                if (child instanceof THREE.Mesh) {
                  child.castShadow = true
                  child.receiveShadow = true
                }
              })

              scene.add(model)
            } else {
              addPlaceholderCube()
            }
          } catch (error) {
            console.error('Failed to load model:', error)
            addPlaceholderCube()
          }
        } else {
          addPlaceholderCube()
        }

        // Animation loop
        let animationId: number
        const animate = () => {
          animationId = requestAnimationFrame(animate)
          controls.update()
          renderer.render(scene, camera)
        }
        animate()

        // ResizeObserver for container-level size changes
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

        // Cleanup function
        cleanupFn = () => {
          cancelAnimationFrame(animationId)
          resizeObserver.disconnect()
          controls.dispose()
          renderer.dispose()
          if (container.contains(renderer.domElement)) {
            container.removeChild(renderer.domElement)
          }
        }
      }

      init()
      return true
    }

    // Try immediate init; if container has no size yet, wait for ResizeObserver
    if (initThree()) return

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: w, height: h } = entry.contentRect
        if (w > 0 && h > 0) {
          ro.disconnect()
          initThree()
        }
      }
    })
    ro.observe(containerRef.current)

    return () => {
      ro.disconnect()
      if (cleanupFn) cleanupFn()
    }
  }, [modelUrl, isMounted])

  if (!isMounted) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  return <div ref={containerRef} className="w-full h-full" />
}
