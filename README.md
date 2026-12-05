# Wnhchl

> 基于 **TurboWarp / Scratch 5** 的图形化编程编辑器，内置完整 **Python IDE**（Pyodide Worker 真运行 + Scratch 指令桥接）。

## ✨ 功能亮点

- **TurboWarp 官方编辑器**：完整保留 TurboWarp 的积木、舞台、设置、扩展和项目能力。
- **Python Tab 原生集成**：主编辑器第 4 个 Tab 是完整 Python IDE，右侧舞台自动切换成黑色控制台。
- **Pyodide Worker 真运行**：本地 Pyodide 0.26.4（Web Worker + WASM），不经过 JavaScript 编译层，`print / input / traceback` 原生支持。
- **Scratch 指令全集桥接**：Python 端 `wnhchl.*` 模块经主线程 [VmBridge](src/lib/python/vm-bridge.js) 直接调 scratch-vm target/runtime API，覆盖 motion / looks / sound / event / control / data / sensing 七大类。
- **wnhchl.sprite.move / .say / .nextCostume / .changeEffect …**：Python 里控制 Scratch 角色。
- **事件装饰器**：`@wnhchl.when_green_flag` 注册绿旗回调；运行自动触发。
- **本地账户 + 项目库**：浏览器 localStorage 存 `wnhchl.accounts` 和 `wnhchl.projects`（SB3 base64），无需联网。
- **画板默认色 HSB(57,83,100)**：`#2BA6FF`。

### Python Tab 长这样

```
┌────────┬────────┬────────┬────────┐
│ 代码   │ 造型   │ 声音   │ Python │ ← 第 4 个 Tab
├────────┴────────┴────────┼────────┤
│                           │ Python 控制台
│  CodeMirror 5 编辑器      │ （黑底）
│  Python 语法高亮           │  Ready
│  4 空格缩进               │  ─────────────
│  Cmd/Ctrl+S 保存          │  >>> print('hi')
│  Cmd/Ctrl+Enter 运行      │  hi
│                           │  ─────────────
│                           │  停止 / 清空
└───────────────────────────┴────────┘
```

## 🚀 快速开始

### 前置

- Node.js ≥ 16（推荐 20.x）
- npm（随 Node 一起装）

### 安装

```bash
cd Wnhchl
npm install
```

### 开发模式

```bash
npm run dev         # http://localhost:8601
```

### 生产构建

```bash
npm run build       # 产物在 build/
npm run start       # 本地跑 build/（Node Express）
```

### Python 功能首次加载

首次运行 Python Tab 会下载本地 Pyodide 静态包（`build/static/pyodide/`，约 12MB：`pyodide.js` + `pyodide.asm.wasm` + `python_stdlib.zip`），之后全部本地。

## 🐍 Python API 速查

```python
import wnhchl

# ===== Motion =====
await wnhchl.move(10)                # 按当前方向前进
await wnhchl.goToXY(0, 0)
await wnhchl.turnLeft(15)
await wnhchl.turnRight(15)
await wnhchl.pointInDirection(90)
await wnhchl.sprite.changeX(10)
await wnhchl.sprite.setX(0)
await wnhchl.sprite.bounceOnEdge()

# ===== Looks =====
await wnhchl.say('你好')
await wnhchl.sprite.sayFor('2 秒', 2)
await wnhchl.sprite.think('嗯……')
await wnhchl.sprite.show()
await wnhchl.sprite.hide()
await wnhchl.sprite.changeSize(10)
await wnhchl.sprite.setSize(80)
await wnhchl.sprite.nextCostume()
await wnhchl.sprite.changeEffect('color', 20)   # color / fisheye / whirl / pixelate / brightness / ghost
await wnhchl.sprite.clearEffects()
await wnhchl.sprite.goToFront()

# ===== Sound =====
await wnhchl.sound.setVolume(50)

# ===== Data =====
await wnhchl.data.setVar('score', 10)
await wnhchl.data.changeVar('score', 1)
score = await wnhchl.data.getVar('score')

# ===== Sensing =====
x = await wnhchl.sensing.getMouseX()
y = await wnhchl.sensing.getMouseY()
is_down = await wnhchl.sensing.mouseDown()
timer = await wnhchl.sensing.getTimer()

# ===== Event / Control =====
await wnhchl.broadcast('start')
await wnhchl.wait(0.5)
await wnhchl.stop('all')

# ===== 事件装饰器 =====
@wnhchl.when_green_flag
async def main():
    await wnhchl.sprite.show()
    await wnhchl.sprite.setSize(80)
    for i in range(4):
        await wnhchl.sprite.move(50)
        await wnhchl.sprite.turnLeft(90)
        await wnhchl.sprite.sayFor(f'第 {i+1} 步', 0.3)
    await wnhchl.sprite.goToXY(0, 0)
```

### 模块层级

| 模块 | 内容 |
|---|---|
| `wnhchl`（顶层快捷） | `move / goToXY / turnRight / turnLeft / pointInDirection / say / sayFor / think / show / hide / wait / broadcast / stop / when_green_flag …` |
| `wnhchl.sprite` | Motion + Looks 所有角色操作 + 查询（`getX / getY / getDirection / getSize / isVisible / getCostume`） |
| `wnhchl.sound` | `setVolume / changeVolume` |
| `wnhchl.data` | `setVar / changeVar / getVar` |
| `wnhchl.sensing` | `getMouseX / getMouseY / mouseDown / getTimer` |
| `wnhchl.control` | `wait / stop` |
| `wnhchl.event` | `broadcast / broadcastAndWait` |

### 已知限制（故意跳过的 Scratch 积木）

| Scratch block | 原因 | 替代 |
|---|---|---|
| `goTo TO` / `pointTowards TOWARDS` | `TO` 是 Scratch 下拉选的角色/舞台/鼠标/随机，Python 里没有对应 | 用 `goToXY(x,y)` / `pointInDirection(d)` |
| `glide SECS TO` / `glideTo SECS TO` | 需要 `TO` 查找 + stackFrame 插值 | `await wait(secs); await goToXY(x,y)` 手动插值 |
| `playSound SOUND` | runtime sound loader + 名称查找 | 暂跳过 |
| `createClone / deleteClone` | 跨角色 Python 难管理 | 暂跳过 |
| Pen 扩展 | scratch-vm Pen 是 extension 不是 blocks | 暂跳过 |

## 📁 项目结构

```
Wnhchl/
├── src/
│   ├── lib/python/                 # Python 端核心
│   │   ├── vm-bridge.js            # 主线程 scratch-vm 桥接（运动/外观/声音/事件/控制/变量/传感）
│   │   ├── python-runtime-client.js
│   │   ├── python-files.js         # IndexedDB 独立存储 .py
│   │   ├── python-worker-protocol.js
│   │   ├── python-errors.js
│   │   ├── ast-parser.js           # CPython AST + UTF-16 offset（Worker 侧）
│   │   ├── ast-adapter-registry.js
│   │   ├── projection-controller.js
│   │   ├── source-map.js
│   │   ├── python-blocks.js
│   │   ├── python-toolbox.js
│   │   └── adapters/wnhchl.js
│   ├── workers/python-worker.js    # Pyodide Worker 独立入口（pyodide.js + loadPyodide + runPythonAsync）
│   ├── components/python-editor-pane/
│   ├── components/python-console/  # 黑色控制台（stdin / stdout / stderr / traceback）
│   ├── containers/python-code-editor.jsx
│   ├── containers/gui.jsx          # 加 Python Tab + 激活态 + runtime-client 调度
│   ├── reducers/python-editor.js
│   ├── lib/app-state-hoc.jsx       # Redux store + 画板默认色 HSB(57,83,100)=#2BA6FF
│   └── components/menu-bar/        # Wnhchl Logo
├── build/static/pyodide/           # Pyodide 静态包（运行时复制自 node_modules/pyodide）
├── LICENSE                          # GNU AGPL-3.0（与上游 scratch-vm 一致）
└── README.md
```

## 🚢 部署

### 构建产物要求

生产部署需满足：
- WebAssembly (`pyodide.asm.wasm`) 和 `.zip` (`python_stdlib.zip`) MIME type 正确
- 静态文件 HTTP 长超时（首次加载 Pyodide ~12MB）
- 所有资源 URL 路径与 `webpack output.publicPath` / `__webpack_public_path__` 一致

### 已有测试通过的方式

- Trae Deployment function-web 适配（Node Express 静态服务，见 `.trae/` 下部署脚本）
- 本地 `npm run start` + Nginx 反向代理

### GitHub Pages（后续可选）

`npm run build` 后把 `build/` 推到 `gh-pages` 分支。

## 📜 许可证与 Attribution

本项目基于 [TurboWarp](https://github.com/TurboWarp/scratch-gui) / Scratch GUI + scratch-vm 改造，遵循 **GNU Affero General Public License v3.0**（见 [LICENSE](LICENSE)）。

运行时依赖及其许可证：

| 依赖 | 许可证 | 说明 |
|---|---|---|
| scratch-vm | AGPL-3.0 | Scratch 5 运行时（TurboWarp fork） |
| scratch-gui | AGPL-3.0 | 编辑器 UI |
| Pyodide | Apache-2.0 | 浏览器内 CPython 3.x（WASM） |
| CodeMirror 5 | MIT | Python 代码编辑器语法高亮 |
| React 16 | MIT | GUI 框架 |

上游许可证全文见各依赖的 `node_modules/<pkg>/LICENSE*` 文件。

---

> “Wnhchl 想让图形化编程不只是积木拖拽——Python 文本和 Scratch 积木在这里双向互通。”
