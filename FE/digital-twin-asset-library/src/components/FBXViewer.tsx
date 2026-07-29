import React, { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useFBX } from '@react-three/drei';

interface FBXViewerProps {
  url: string;
}

// 内部的FBX加载与渲染组件
const FBXModel = ({ url }: { url: string }) => {
  // 使用 useFBX 钩子加载 FBX 模型
  const fbx = useFBX(url);
  
  // 渲染加载好的模型
  return <primitive object={fbx} scale={0.01} />; // FBX 模型通常很大，给一个初始缩放
};

// 简单的加载指示器
const Loader = () => {
  return (
    <mesh>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color="gray" wireframe />
    </mesh>
  );
};

export const FBXViewer: React.FC<FBXViewerProps> = ({ url }) => {
  return (
    <div style={{ width: '100%', height: '200px' }}>
      <Canvas camera={{ position: [0, 5, 10], fov: 50 }}>
        {/* 环境光，提供基础照明 */}
        <ambientLight intensity={0.5} />
        {/* 平行光，提供主光源 */}
        <directionalLight position={[10, 10, 10]} intensity={1} />
        
        <Suspense fallback={<Loader />}>
          <FBXModel url={url} />
        </Suspense>

        {/* 轨道控制器，支持旋转和缩放 */}
        <OrbitControls enableZoom={true} autoRotate={true} />
      </Canvas>
    </div>
  );
};

export default FBXViewer;
