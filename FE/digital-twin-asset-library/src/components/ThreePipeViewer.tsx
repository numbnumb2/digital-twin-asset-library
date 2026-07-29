'use client'

import { useEffect, useRef, useState } from 'react'

interface ThreePipeViewerProps {
  modelUrl?: string
  className?: string
}

export function ThreePipeViewer({ modelUrl, className = '' }: ThreePipeViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isMounted, setIsMounted] = useState(false)

  useEffect(() => {
    setIsMounted(true)
  }, [])

  useEffect(() => {
    if (!containerRef.current || !isMounted) return

    const initThree = async () => {
      const THREE = await import('three')

      // Scene setup
      const scene = new THREE.Scene()
      scene.background = new THREE.Color(0x1a1a1a)

      // Camera setup
      const camera = new THREE.PerspectiveCamera(
        75,
        containerRef.current.clientWidth / containerRef.current.clientHeight,
        0.1,
        1000
      )
      camera.position.set(5, 5, 5)
      camera.lookAt(0, 0, 0)

      // Renderer setup
      const renderer = new THREE.WebGLRenderer({ antialias: true })
      renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight)
      renderer.setPixelRatio(window.devicePixelRatio)
      containerRef.current.appendChild(renderer.domElement)

      // Lighting
      const ambientLight = new THREE.AmbientLight(0xffffff, 0.6)
      scene.add(ambientLight)

      const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8)
      directionalLight.position.set(10, 10, 5)
      scene.add(directionalLight)

      // Add axes helper
      const axesHelper = new THREE.AxesHelper(3)
      scene.add(axesHelper)

      // Add grid
      const gridHelper = new THREE.GridHelper(10, 10)
      scene.add(gridHelper)

      // Add a simple cube as placeholder (model would be loaded here)
      const geometry = new THREE.BoxGeometry(1, 1, 1)
      const material = new THREE.MeshPhongMaterial({ color: 0x00ff00 })
      const cube = new THREE.Mesh(geometry, material)
      scene.add(cube)

      // Animation loop
      const animate = () => {
        requestAnimationFrame(animate)
        cube.rotation.x += 0.01
        cube.rotation.y += 0.01
        renderer.render(scene, camera)
      }
      animate()

      // Handle resize
      const handleResize = () => {
        if (!containerRef.current) return
        camera.aspect = containerRef.current.clientWidth / containerRef.current.clientHeight
        camera.updateProjectionMatrix()
        renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight)
      }
      window.addEventListener('resize', handleResize)

      // Cleanup
      return () => {
        window.removeEventListener('resize', handleResize)
        if (containerRef.current) {
          containerRef.current.removeChild(renderer.domElement)
        }
      }
    }

    initThree()
  }, [modelUrl, isMounted])

  if (!isMounted) {
    return (
      <div className={`w-full h-full flex items-center justify-center bg-slate-900 ${className}`}>
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className={`w-full h-full ${className}`}
      style={{ height: '100%' }}
    />
  )
}