// 模拟数据源 - 工业场景（机械臂 + 粒子效果）
// 注意：此文件必须在客户端运行，因为 Three.js 依赖浏览器 API

import * as THREE from 'three'
import { 
  SceneDataSource, 
  SceneDataSourceConfig, 
  DataSourceStatus, 
  DataSourceType,
  SceneObject 
} from './types'

export class MockDataSource implements SceneDataSource {
  readonly type: DataSourceType = 'threejs'
  
  private _status: DataSourceStatus = 'disconnected'
  private config: SceneDataSourceConfig
  private sceneObjects: SceneObject[] = []
  private scene: THREE.Scene | null = null
  private animationId: number | null = null
  private startTime: number = 0
  private lastTime: number = 0
  
  // 回调
  onFrame?: (context: any) => void
  onError?: (error: Error) => void
  onStatusChange?: (status: DataSourceStatus) => void
  
  get status(): DataSourceStatus {
    return this._status
  }
  
  constructor(config: SceneDataSourceConfig) {
    this.config = {
      autoReconnect: true,
      reconnectInterval: 3000,
      ...config
    }
  }
  
  private setStatus(status: DataSourceStatus) {
    this._status = status
    this.onStatusChange?.(status)
  }
  
  async connect(): Promise<void> {
    this.setStatus('connecting')
    
    try {
      // 模拟连接延迟
      await new Promise(resolve => setTimeout(resolve, 500))
      this.setStatus('connected')
    } catch (error) {
      this.setStatus('error')
      this.onError?.(error as Error)
      throw error
    }
  }
  
  disconnect(): void {
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId)
      this.animationId = null
    }
    
    // 清理场景对象
    this.sceneObjects.forEach(obj => {
      if (obj.mesh.parent) {
        obj.mesh.parent.remove(obj.mesh)
      }
    })
    this.sceneObjects = []
    
    this.setStatus('disconnected')
  }
  
  async reconnect(): Promise<void> {
    this.disconnect()
    await this.connect()
  }
  
  // 初始化场景内容
  initializeScene(scene: THREE.Scene, camera: THREE.Camera): void {
    this.scene = scene
    this.startTime = performance.now()
    this.lastTime = this.startTime
    
    // 设置场景背景
    scene.background = new THREE.Color(0x1a1a2e)
    
    // 添加灯光
    this.addLighting(scene)
    
    // 添加地面网格
    this.addGrid(scene)
    
    // 添加机械臂
    this.addRoboticArm(scene)
    
    // 添加粒子效果
    this.addParticles(scene)
    
    // 添加数据流管道
    this.addDataPipes(scene)
  }
  
  private addLighting(scene: THREE.Scene): void {
    // 环境光
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5)
    scene.add(ambientLight)
    
    // 主方向光
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8)
    directionalLight.position.set(10, 15, 10)
    directionalLight.castShadow = true
    scene.add(directionalLight)
    
    // Hyper3D 风格灯光
    const purpleLight = new THREE.PointLight(0xa855f7, 0.6, 15)
    purpleLight.position.set(-5, 3, 5)
    scene.add(purpleLight)
    
    const pinkLight = new THREE.PointLight(0xec4899, 0.5, 15)
    pinkLight.position.set(5, 3, -5)
    scene.add(pinkLight)
    
    const blueLight = new THREE.PointLight(0x3b82f6, 0.3, 12)
    blueLight.position.set(0, 5, 0)
    scene.add(blueLight)
  }
  
  private addGrid(scene: THREE.Scene): void {
    // 自定义网格 - Hyper3D 风格
    const gridHelper = new THREE.GridHelper(20, 20, 0x4a3a6a, 0x2a2a4e)
    gridHelper.position.y = -0.01
    scene.add(gridHelper)
    
    // 地面
    const groundGeometry = new THREE.PlaneGeometry(20, 20)
    const groundMaterial = new THREE.MeshStandardMaterial({ 
      color: 0x1a1a2e,
      metalness: 0.3,
      roughness: 0.8
    })
    const ground = new THREE.Mesh(groundGeometry, groundMaterial)
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.02
    ground.receiveShadow = true
    scene.add(ground)
  }
  
  private addRoboticArm(scene: THREE.Scene): void {
    // 创建机械臂组
    const armGroup = new THREE.Group()
    
    // 材质
    const metalMaterial = new THREE.MeshStandardMaterial({
      color: 0x4a5568,
      metalness: 0.8,
      roughness: 0.2
    })
    
    const accentMaterial = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      metalness: 0.6,
      roughness: 0.3,
      emissive: 0xa855f7,
      emissiveIntensity: 0.2
    })
    
    // 底座
    const baseGeometry = new THREE.CylinderGeometry(0.8, 1, 0.4, 32)
    const base = new THREE.Mesh(baseGeometry, metalMaterial)
    base.position.y = 0.2
    base.castShadow = true
    armGroup.add(base)
    
    // 底座装饰环
    const ringGeometry = new THREE.TorusGeometry(0.85, 0.05, 16, 32)
    const ring = new THREE.Mesh(ringGeometry, accentMaterial)
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.4
    armGroup.add(ring)
    
    // 旋转底座
    const rotatingBaseGeometry = new THREE.CylinderGeometry(0.5, 0.6, 0.3, 32)
    const rotatingBase = new THREE.Mesh(rotatingBaseGeometry, metalMaterial)
    rotatingBase.position.y = 0.55
    rotatingBase.castShadow = true
    armGroup.add(rotatingBase)
    
    // 第一关节（下臂）
    const lowerArmGroup = new THREE.Group()
    lowerArmGroup.position.y = 0.7
    
    const lowerArmGeometry = new THREE.BoxGeometry(0.25, 1.5, 0.25)
    const lowerArm = new THREE.Mesh(lowerArmGeometry, metalMaterial)
    lowerArm.position.y = 0.75
    lowerArm.castShadow = true
    lowerArmGroup.add(lowerArm)
    
    // 关节装饰
    const joint1Geometry = new THREE.SphereGeometry(0.15, 16, 16)
    const joint1 = new THREE.Mesh(joint1Geometry, accentMaterial)
    joint1.position.y = 1.5
    lowerArmGroup.add(joint1)
    
    armGroup.add(lowerArmGroup)
    
    // 第二关节（上臂）
    const upperArmGroup = new THREE.Group()
    upperArmGroup.position.y = 1.5
    
    const upperArmGeometry = new THREE.BoxGeometry(0.2, 1.2, 0.2)
    const upperArm = new THREE.Mesh(upperArmGeometry, metalMaterial)
    upperArm.position.y = 0.6
    upperArm.castShadow = true
    upperArmGroup.add(upperArm)
    
    // 关节装饰
    const joint2 = new THREE.Mesh(joint1Geometry, accentMaterial)
    joint2.scale.setScalar(0.8)
    upperArmGroup.add(joint2)
    
    lowerArmGroup.add(upperArmGroup)
    
    // 末端执行器
    const endEffectorGroup = new THREE.Group()
    endEffectorGroup.position.y = 1.2
    
    // 夹爪基座
    const gripperBaseGeometry = new THREE.BoxGeometry(0.15, 0.1, 0.15)
    const gripperBase = new THREE.Mesh(gripperBaseGeometry, accentMaterial)
    endEffectorGroup.add(gripperBase)
    
    // 夹爪手指
    const fingerGeometry = new THREE.BoxGeometry(0.03, 0.25, 0.08)
    const finger1 = new THREE.Mesh(fingerGeometry, metalMaterial)
    finger1.position.set(-0.05, -0.17, 0)
    endEffectorGroup.add(finger1)
    
    const finger2 = new THREE.Mesh(fingerGeometry, metalMaterial)
    finger2.position.set(0.05, -0.17, 0)
    endEffectorGroup.add(finger2)
    
    upperArmGroup.add(endEffectorGroup)
    
    // 添加到场景
    armGroup.position.set(0, 0, 0)
    scene.add(armGroup)
    
    // 添加动画
    this.sceneObjects.push({
      mesh: armGroup,
      update: (deltaTime: number, elapsedTime: number) => {
        // 旋转底座
        rotatingBase.rotation.y = elapsedTime * 0.3
        
        // 下臂摆动
        lowerArmGroup.rotation.z = Math.sin(elapsedTime * 0.8) * 0.3
        
        // 上臂摆动
        upperArmGroup.rotation.z = Math.sin(elapsedTime * 1.2 + 1) * 0.4
        
        // 夹爪开合
        const gripperOffset = Math.sin(elapsedTime * 2) * 0.02
        finger1.position.x = -0.05 - gripperOffset
        finger2.position.x = 0.05 + gripperOffset
      }
    })
  }
  
  private addParticles(scene: THREE.Scene): void {
    const particleCount = 200
    const positions = new Float32Array(particleCount * 3)
    const colors = new Float32Array(particleCount * 3)
    
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 10
      positions[i * 3 + 1] = Math.random() * 5
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10
      
      // 紫粉色粒子
      const isPurple = Math.random() > 0.5
      colors[i * 3] = isPurple ? 0.66 : 0.93     // R
      colors[i * 3 + 1] = isPurple ? 0.33 : 0.28 // G
      colors[i * 3 + 2] = isPurple ? 0.97 : 0.6  // B
    }
    
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    
    const material = new THREE.PointsMaterial({
      size: 0.05,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending
    })
    
    const particles = new THREE.Points(geometry, material)
    scene.add(particles)
    
    this.sceneObjects.push({
      mesh: particles,
      update: (deltaTime: number, elapsedTime: number) => {
        const positions = particles.geometry.attributes.position.array as Float32Array
        
        for (let i = 0; i < particleCount; i++) {
          positions[i * 3 + 1] += deltaTime * 0.5
          
          if (positions[i * 3 + 1] > 5) {
            positions[i * 3 + 1] = 0
            positions[i * 3] = (Math.random() - 0.5) * 10
            positions[i * 3 + 2] = (Math.random() - 0.5) * 10
          }
        }
        
        particles.geometry.attributes.position.needsUpdate = true
        particles.rotation.y = elapsedTime * 0.05
      }
    })
  }
  
  private addDataPipes(scene: THREE.Scene): void {
    // 创建数据流管道
    const pipeCount = 3
    
    for (let i = 0; i < pipeCount; i++) {
      const pipeGroup = new THREE.Group()
      
      // 管道外壳
      const pipeGeometry = new THREE.CylinderGeometry(0.08, 0.08, 4, 16)
      const pipeMaterial = new THREE.MeshStandardMaterial({
        color: 0x2a2a4e,
        metalness: 0.5,
        roughness: 0.5,
        transparent: true,
        opacity: 0.6
      })
      const pipe = new THREE.Mesh(pipeGeometry, pipeMaterial)
      pipe.rotation.z = Math.PI / 4
      pipeGroup.add(pipe)
      
      // 内部流动光效
      const flowGeometry = new THREE.CylinderGeometry(0.04, 0.04, 4, 16)
      const flowMaterial = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xa855f7 : i === 1 ? 0xec4899 : 0x3b82f6,
        transparent: true,
        opacity: 0.8
      })
      const flow = new THREE.Mesh(flowGeometry, flowMaterial)
      flow.rotation.z = Math.PI / 4
      pipeGroup.add(flow)
      
      pipeGroup.position.set(
        -3 + i * 3,
        2,
        2
      )
      
      scene.add(pipeGroup)
      
      this.sceneObjects.push({
        mesh: pipeGroup,
        update: (deltaTime: number, elapsedTime: number) => {
          // 流动效果
          flowMaterial.opacity = 0.5 + Math.sin(elapsedTime * 3 + i) * 0.3
        }
      })
    }
  }
  
  // 更新场景
  update(): void {
    if (this._status !== 'connected' || !this.scene) return
    
    const currentTime = performance.now()
    const deltaTime = (currentTime - this.lastTime) / 1000
    const elapsedTime = (currentTime - this.startTime) / 1000
    this.lastTime = currentTime
    
    // 更新所有场景对象
    this.sceneObjects.forEach(obj => {
      obj.update?.(deltaTime, elapsedTime)
    })
  }
}
