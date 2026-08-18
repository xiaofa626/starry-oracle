# 🔮 星月占卜 · Star Oracle

> 一个「会说话」的 AI 塔罗占卜应用 —— 对着水晶球说出你的问题，AI 为你抽牌、解读，并把这次占卜铸造成链上 NFT 永久收藏。

<div align="center">

**语音交互占卜 ｜ AI 智能解读 ｜ 链上 NFT 铸造**

*GOAI 世界人工智能开源大赛参赛作品*

</div>

---

## ✨ 核心亮点

| 亮点 | 说明 |
|---|---|
| 🎙️ **开口即占** | 浏览器 Web Speech API 语音识别，长按水晶球说出问题，全程不用打字 |
| 🤖 **AI 深度解读** | Agent 多工具流程：提问分析 → 塔罗抽牌 → 逐张解读 → 整体指引 |
| 🗣️ **语音朗读** | 阿里云 CosyVoice「龙嫱」音色合成，占卜结果有声解读 |
| ⛓️ **NFT 上链** | 占卜结果铸造为专属 NFT（Monad 测试网），每个人拥有「只属于我的卡」 |
| 🎨 **沉浸视觉** | 星月主题 UI：旋转星盘、水晶球、塔罗牌阵与链上状态实时联动 |

## 🎬 Demo 演示

> 我用 AI 做了个会说话的塔罗占卜，开口即占，还能把结果铸成 NFT 链上收藏 | GOAI 开源大赛 Demo

▶️ **[B 站观看完整 Demo](https://www.bilibili.com/video/BV1aAbd6SEYB/)**

## 🛠️ 技术栈

- **前端**：TypeScript · Vite · Bootstrap
- **AI Agent**：`@earendil-works/pi-agent-core`（Anthropic 兼容网关）
- **语音**：浏览器 Web Speech API（ASR）+ 阿里云百炼 CosyVoice（TTS）
- **链上**：ethers v6 · Monad Testnet · ERC-721 风格合约

## 🚀 快速开始

### 1. 安装依赖

```bash
pnpm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env.local`，按需填写：

| 变量 | 说明 |
|---|---|
| `VITE_ANTHROPIC_TARGET` | Anthropic 兼容网关完整端点（**AI 对话必需**） |
| `VITE_ANTHROPIC_MODEL` | 模型 id（默认 `claude-3-5-sonnet-latest`） |
| `VITE_CONTRACT_ADDRESS` | MonadCardNFT 合约地址（启用链上铸造） |
| `ALIYUN_TTS_KEY` / `ALIYUN_TTS_WS_ID` | 阿里云百炼 TTS 凭证（启用语音朗读） |

> 🔒 **安全说明**：所有密钥只放在本地 `.env`（已被 `.gitignore` 忽略），公开仓库不含任何真实凭证。`.env.example` 是公开模板。

### 3. 启动开发服务器

```bash
pnpm dev
```

打开 `http://localhost:5173`。

**演示模式**（跳过工具确认弹窗，适合录制 demo / 路演）：
`http://localhost:5173/?demo=1`

### 4. 启动 TTS 代理（语音朗读需要）

```bash
node tts-proxy.cjs   # 监听 :3000
```

## 📦 目录结构

```
├── src/                     # 主应用源码
│   ├── agent/               # AI Agent 配置（工具流程、演示模式）
│   ├── mint/                # 链上铸造模块（Monad）
│   ├── stage/               # 语音对话舞台
│   ├── tools/               # Agent 工具：提问 / 抽牌 / 解读 / 铸造
│   └── ui/                  # 界面组件（工具确认弹窗等）
├── tts-proxy.cjs            # 阿里云 TTS 本地代理（从 env 读取凭证）
├── mingrate/                # 历史原型与合约 demo
│   └── monad-nft-card-demo/ # MonadCardNFT 合约 + 部署/提现脚本
├── nginx.conf               # 生产部署（HTTPS + Anthropic/TTS 反向代理）
└── docker-compose.yml       # 一键部署
```

## 🔗 链上合约

- 网络：**Monad Testnet**（chainId `10143`）
- 合约：`MonadCardNFT`（ERC-721 风格，mintPrice 约 0.00145 MON）
- 部署 / 提现脚本见 `mingrate/monad-nft-card-demo/scripts/`

## 📄 许可

MIT License
