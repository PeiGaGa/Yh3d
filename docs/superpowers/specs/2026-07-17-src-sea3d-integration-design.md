# src 与 sea3d 整合设计说明

日期：2026-07-17

## 目标

在全新的 `src3d` 目录中组合现有 `src` 展示页面与 `sea3d` 实时海水效果，不修改 `src` 和 `sea3d`。全屏静态海洋背景改为 Three.js/WebGL Shader 渲染；“中国方案”页面继续使用 `qualityFutureBackground.jpg`。

## 已确认边界

- 只替换 `src/index.html` 中作为全屏背景的 `.water-motion` / `oceanBackground.png`。
- 审计卡片和详情弹窗中作为局部纹理使用的 `oceanBackground.png` 保持不变。
- “中国方案”页面的 `.china-background` 始终指向 `image/qualityFutureBackground.jpg`。
- 不加载或播放 `流动海水.gif`。
- 原有 `src` 与 `sea3d` 目录保持不变，所有新增和整合代码只放在 `src3d`。

## 技术方案

`src3d` 建立独立 Vite 项目：复制 `src` 的 HTML、CSS、JavaScript 和图片资源，通过本地 npm 依赖加载 Three.js，并将 `sea3d` 中已经调校过的海水算法改造成页面级背景模块。

页面仍沿用现有静态 DOM 和交互逻辑，不将整套页面重写为 React。这样可以减少回归风险和代码量；Three.js 背景模块只负责 WebGL 生命周期、交互和性能降级。

## 页面和渲染结构

1. 将原来的全屏 `<img class="water-motion">` 替换为语义中立的背景容器。
2. 背景模块在容器中创建一个 WebGL Canvas。
3. Canvas 固定在内容层下方，不接收鼠标事件，不影响现有导航、按钮和弹窗。
4. 当前页面不是“中国方案”时，Canvas 持续绘制实时海面。
5. 进入“中国方案”时，Canvas 淡出并停止动画帧；离开后恢复。
6. WebGL2 初始化失败时使用现有深海色 CSS 渐变兜底，不再退回 GIF 或全屏海洋图片。

## 海水效果

- 使用 `PlaneGeometry` 生成大尺度水面。
- 顶点着色器组合多组 Gerstner 波，避免尖锐网格峰和明显方块感。
- 法线由同一套波形方程计算，保证几何和光照一致。
- 片元着色器实现深浅海水渐变、Fresnel 反射、太阳高光和细碎波纹。
- 使用程序化生成的小尺寸纹理补充高频细节，不加载外部海水图片。
- 鼠标或触控位置只造成轻微视角偏移，背景不抢夺页面操作。

## 页面状态联动

现有 `showSection` 是页面状态的唯一入口。整合版本在此同步更新 `#app` 的当前页面标识，并派发轻量页面变化事件。海水模块监听该事件：

- `china`：隐藏 Canvas、暂停渲染。
- 其他页面：显示 Canvas、恢复渲染。
- 浏览器标签页不可见：暂停渲染。
- 页面重新可见：按当前页面状态决定是否恢复。

这种联动保证中国方案只显示 `qualityFutureBackground.jpg`，同时减少 iPad 无意义的 GPU 占用。

## 性能策略

- 桌面端采用较高网格分段、5 组主波和受限设备像素比。
- 移动端/iPad 根据触控能力、屏幕尺寸和设备像素比降低网格分段、波浪组数和渲染分辨率。
- 窗口尺寸变化时更新相机和渲染尺寸。
- 页面隐藏、中国方案激活、WebGL 上下文丢失时停止动画循环。
- 释放事件监听、材质、几何体、纹理和渲染器资源。
- 尊重 `prefers-reduced-motion`，减少视角跟随和动画幅度。

## 文件结构

预计关键文件如下：

```text
src3d/
├── index.html
├── styles.css
├── app.js
├── sea-background.js
├── package.json
├── image/
└── docs/superpowers/specs/
```

构建产物为纯静态文件，可本地部署，也可托管在普通无 GPU 云服务器上；实时渲染由访问端浏览器的 GPU 完成。

## 验收标准

- `src` 和 `sea3d` 无文件变更。
- `src3d` 可通过开发服务器启动，并可成功执行生产构建。
- 首页及非中国方案页面只有一个 WebGL Canvas 作为全屏海水背景。
- 页面不播放 GIF，也不以 `oceanBackground.png` 作为全屏背景。
- 审计卡片和弹窗仍保留原来的 `oceanBackground.png` 局部纹理。
- 中国方案页面仍加载 `qualityFutureBackground.jpg`，且该页面的 3D Canvas 已隐藏、动画循环已暂停。
- 桌面浏览器和 iPad 横屏布局可用，页面交互不被 Canvas 阻挡。
- WebGL2 不可用时页面仍显示可读的深海渐变背景。

## 非目标

- 不重构原有页面业务逻辑或视觉布局。
- 不更换中国方案背景图。
- 不改造审计卡片和弹窗的局部背景纹理。
- 本轮不部署线上地址；完成代码与本地验证后再根据用户要求选择部署方式。
