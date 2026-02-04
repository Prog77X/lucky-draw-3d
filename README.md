# 年会抽奖系统

基于 Three.js 和 MediaPipe 的 3D 年会抽奖系统，支持手势与鼠标交互、粒子动画、数据持久化，为年会抽奖增光添彩。

## 📸 效果展示

![示例图片](https://prog77x.github.io/lucky-draw-3d/docs/images/image.png)

- 🌐 **在线访问**: [在线访问](https://prog77x.github.io/lucky-draw-3d/)

⚠️ **重要提示**：

1. **摄像头访问要求**：浏览器安全策略要求使用 **HTTPS** 或 **localhost** 才能访问摄像头。使用 HTTP（非 localhost）时，摄像头功能不可用，请使用鼠标模式。
2. **MediaPipe 头部要求**：MediaPipe 手势识别需要特定的 HTTP 头部（`Cross-Origin-Embedder-Policy` 和 `Cross-Origin-Opener-Policy`）。GitHub Pages 不支持自定义 HTTP 头部，建议部署到支持自定义头部的服务器（如 Nginx、Netlify、Vercel）。

## 功能特性

- 🎲 **3D 卡片展示**：使用 Three.js 渲染 3D 卡片效果
- 👋 **手势识别**：支持 MediaPipe 手势识别，点击选择卡片或握拳蓄力后张开手掌，拖动向上或向上滑动消散
- 🖱️ **鼠标操作**：支持鼠标点击和拖拽操作
- 💾 **数据持久化**：使用 localStorage 保存抽奖记录，排除已抽取到的人员
- 🎨 **炫酷动画**：粒子效果、翻转动画、跳动效果
- 📱 **响应式设计**：适配不同屏幕尺寸

## 快速开始

### 前置要求

- Node.js 16+ 
- npm 或 yarn

### 安装依赖

```bash
npm install
```

### 开发模式

```bash
npm run dev
```

开发服务器会自动启动在 `http://localhost:8000`，并自动打开浏览器。

### 构建生产版本

```bash
npm run build
```

构建产物会输出到 `dist/` 目录，可以直接部署到任何静态文件服务器。

**针对不同部署场景的构建命令：**

- **部署到根目录（如 nginx 根目录）**：
  ```bash
  npm run build:nginx
  ```
  或
  ```bash
  cross-env VITE_BASE_PATH=/ npm run build
  ```

- **部署到子目录（如 GitHub Pages）**：
  ```bash
  npm run build
  ```
  默认会使用 `/lucky-draw-3d/` 作为 base path

### 预览生产版本

```bash
npm run preview
```

## Nginx 部署说明：部署到根目录（推荐，更简单）

#### 1. 构建项目

```bash
npm run build:nginx
```

**重要**：必须使用 `build:nginx` 命令，这样 base path 会设置为 `/`

#### 2. 上传文件

将构建后的 `dist/` 目录下的**所有内容**复制到 nginx 的网站根目录。

#### 3. 配置 Nginx

参考 `nginx.conf.example` 文件配置您的 nginx。关键配置：

```nginx
server {
    listen 80;
    server_name your-domain.com;
    
    root /var/www/html;  # 指向 dist 内容所在目录
    index index.html;

    # MediaPipe 必需的 HTTP 头部
    add_header Cross-Origin-Embedder-Policy require-corp always;
    add_header Cross-Origin-Opener-Policy same-origin always;

    # SPA 路由回退
    location / {
        try_files $uri $uri/ /index.html;
    }
    
    # ... 其他配置见 nginx.conf.example
}
```

访问地址：`http://your-domain.com/`

### 4. 常见问题

**问题：模块脚本加载失败，MIME 类型错误**

- **原因**：nginx 没有设置正确的 MIME 类型
- **解决**：参考配置文件示例添加正确的 MIME 类型配置

**问题：摄像头手势识别无法使用**

- **原因**：
  1. 缺少必需的 HTTP 头部
  2. 使用 HTTP 协议时，浏览器可能忽略某些安全头部（建议使用 HTTPS）
- **解决**：
  1. 确保 nginx 配置中添加了 `Cross-Origin-Embedder-Policy` 和 `Cross-Origin-Opener-Policy` 头部
  2. 如果可能，使用 HTTPS 协议部署（HTTP 协议下这些头部可能被浏览器忽略）

## 配置说明

编辑 `src/config.js` 文件来配置奖项和参与者：

- `PRIZES_CONFIG`: 奖项配置（名称、数量、颜色）
- `PARTICIPANTS`: 参与者列表（ID、姓名）

## 使用说明

1. **选择奖项**：在左侧面板选择要抽取的奖项
2. **选择模式**：
   - **摄像头模式**：使用手势识别，点击选择卡片，握拳蓄力，松开揭晓，向上滑动消散
   - **鼠标模式**：使用鼠标操作，点击选择卡片，点击蓄力，松开揭晓，向上拖拽消散
3. **抽取流程**：
   - 移动鼠标/手势选择卡片
   - 握拳/点击蓄力
   - 松开揭晓中奖结果
   - 向上滑动/拖拽消除卡片
4. **查看历史**：右侧面板显示所有中奖记录
5. **重置**：点击"重置"按钮清空所有记录


## 许可证

本项目仅供学习和内部使用。
