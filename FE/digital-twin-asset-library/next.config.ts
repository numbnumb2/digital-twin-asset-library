import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // 实验性功能
  experimental: {
    optimizePackageImports: [
      '@react-three/fiber',
      '@react-three/drei',
    ],
  },
  turbopack: {
    // 显式指定 Turbopack 根目录以消除工作区根目录推断警告
    root: path.resolve(__dirname, "../../"),
    rules: {
      '*.svg': {
        loaders: ['@svgr/webpack'],
        as: '*.js',
      },
    },
  },
  // 实验性功能
  experimental: {
    optimizePackageImports: [
      '@react-three/fiber',
      '@react-three/drei',
    ],
  },
  // 服务端外部依赖 - 防止 Three.js 在服务端被打包
  serverExternalPackages: ['three'],
};

export default nextConfig;
