import { defineConfig } from 'vite';

// GitHub Pages 部署需要设置 base path
// 本地开发使用根路径，生产构建使用仓库名作为 base path
// 可以通过 VITE_BASE_PATH 环境变量覆盖默认值
const base = process.env.VITE_BASE_PATH 
  ? process.env.VITE_BASE_PATH
  : process.env.GITHUB_REPOSITORY 
    ? `/${process.env.GITHUB_REPOSITORY.split('/')[1]}/`
    : process.env.NODE_ENV === 'production' ? '/lucky-draw-3d/' : '/';

export default defineConfig({
  base,
  server: {
    port: 8000,
    open: true,
    host: true,
    headers: {
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Opener-Policy': 'same-origin'
    },
    fs: {
      strict: false
    }
  },
  plugins: [
    {
      name: 'configure-response-headers',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          // 设置 WASM 文件的正确 MIME 类型
          if (req.url.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
            res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
            res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
          }
          // 设置其他 MediaPipe 资源文件的 MIME 类型
          else if (req.url.endsWith('.data')) {
            res.setHeader('Content-Type', 'application/octet-stream');
          }
          else if (req.url.endsWith('.tflite')) {
            res.setHeader('Content-Type', 'application/octet-stream');
          }
          else if (req.url.endsWith('.binarypb')) {
            res.setHeader('Content-Type', 'application/octet-stream');
          }
          next();
        });
      },
      transformIndexHtml(html) {
        // 在构建时替换 HTML 中的脚本路径，添加 base path
        if (base !== '/') {
          return html.replace(
            /src="\.\/js\//g,
            `src="${base}js/`
          );
        }
        return html;
      }
    }
  ],
  // 配置静态资源处理
  assetsInclude: ['**/*.wasm', '**/*.data', '**/*.tflite', '**/*.binarypb'],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: './index.html'
      }
    },
    // 复制 docs 目录到构建输出
    copyPublicDir: true
  },
  publicDir: 'public',
  optimizeDeps: {
    exclude: ['@mediapipe/hands']
  }
});
