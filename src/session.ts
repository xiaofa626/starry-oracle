/**
 * session.ts — 塔罗 Agent 会话编排层
 *
 * 把真 Agent（tarot provider + 4 工具）接到主项目的水晶球界面：
 *   用户输入(语音/文字) → agent.prompt()
 *     → message_update 事件 → 流式文字渲染进 .chat-log
 *     → tool_execution_end 事件 → 抽牌/解读/藏品卡片渲染
 *   beforeToolCall 弹窗确认已在 agent/setup.ts 内接好。
 *
 * 不改水晶球 UI，只提供 send() 入口与事件渲染。
 */
import type { AgentEvent } from "@earendil-works/pi-agent-core";
import type { Agent } from "@earendil-works/pi-agent-core";
import { createTarotAgent, DEFAULT_MODEL_ID, DEFAULT_BASE_URL } from "./agent/setup";
import type { DrawDetails, MintDetails, QuestionsDetails, ReadingDetails } from "./tools";
import { toContractRarity, isContractConfigured } from "./mint/config";
import {
  mintCard,
  mintErrorMessage,
  watchAsset,
  formatEther,
  readMintPrice,
  connectWallet,
} from "./mint/chain";

type ToolDetails = QuestionsDetails | DrawDetails | ReadingDetails | MintDetails;

const KEY_STORE = "tarot.apiKey";
const MODEL_STORE = "tarot.modelId";
const BASE_URL_STORE = "tarot.baseUrl";

const majorArcanaGlyph = (nameCn: string): string => {
  const map: Record<string, string> = {
    愚者: "🃏", 魔术师: "🎩", 女祭司: "🌙", 皇后: "👑", 皇帝: "🏛", 教皇: "⛪",
    恋人: "💞", 战车: "🏇", 力量: "🦁", 隐士: "🏮", 命运之轮: "🎡", 正义: "⚖",
    倒吊人: "🙃", 死神: "💀", 节制: "🍶", 恶魔: "😈", 高塔: "🗼", 星星: "⭐",
    月亮: "🌕", 太阳: "☀", 审判: "📯", 世界: "🌍",
  };
  for (const k of Object.keys(map)) if (nameCn.includes(k)) return map[k];
  if (nameCn.includes("权杖")) return "🔥";
  if (nameCn.includes("圣杯")) return "💧";
  if (nameCn.includes("宝剑")) return "⚔";
  if (nameCn.includes("星币")) return "🪙";
  return "🔮";
};

export interface SessionCallbacks {
  /** 状态文案更新（接到主项目 chat-status） */
  onStatus?: (text: string, state: "idle" | "thinking" | "replying") => void;
  /** 星语想说的整段文本（可用于 TTS 朗读） */
  onSpeak?: (text: string) => void;
  /** 铸造藏品结果回调（用于播放音效） */
  onMint?: (kind: 'start' | 'success' | 'fail') => void;
  /** 用户在问题卡片点选备选项，交给上层发送给 Agent（让点选也能推进对话） */
  onChipPick?: (text: string) => void;
}

/**
 * 塔罗会话：封装 agent 生命周期 + 事件渲染。
 * 渲染目标为传入的 chatLog 容器（主项目 .chat-log）。
 */
export class TarotSession {
  private agent: Agent | null = null;
  private busy = false;
  private aborted = false; // 标记是否被外部中断，抑制错误提示
  private currentAssistantEl: HTMLElement | null = null;
  // 自动续跑安全网
  private minted = false;
  private streamErrored = false;
  private lastToolKind: string | null = null;
  /** 流式 TTS：已发送给朗读的字符偏移量（在当前 assistant 消息内） */
  private ttsSentLen = 0;

  constructor(
    private chatLog: HTMLElement,
    private cbs: SessionCallbacks = {},
  ) {
    ensureStyle();
  }

  get isBusy(): boolean {
    return this.busy;
  }

  /** 是否已配置 API Key */
  hasApiKey(): boolean {
    return Boolean((localStorage.getItem(KEY_STORE) ?? "").trim());
  }

  saveConfig(cfg: { apiKey: string; baseUrl?: string; modelId?: string }): void {
    localStorage.setItem(KEY_STORE, cfg.apiKey.trim());
    localStorage.setItem(BASE_URL_STORE, (cfg.baseUrl ?? DEFAULT_BASE_URL).trim() || DEFAULT_BASE_URL);
    localStorage.setItem(MODEL_STORE, (cfg.modelId ?? DEFAULT_MODEL_ID).trim() || DEFAULT_MODEL_ID);
    this.agent = null; // 配置变了，重新装配
  }

  private ensureAgent(): Agent | null {
    if (this.agent) return this.agent;
    const apiKey = (localStorage.getItem(KEY_STORE) ?? "").trim();
    if (!apiKey) {
      this.cbs.onStatus?.("请先配置 API Key", "idle");
      return null;
    }
    try {
      this.agent = createTarotAgent({
        apiKey,
        baseUrl: (localStorage.getItem(BASE_URL_STORE) ?? "").trim() || DEFAULT_BASE_URL,
        modelId: (localStorage.getItem(MODEL_STORE) ?? "").trim() || DEFAULT_MODEL_ID,
      });
      this.agent.subscribe((ev) => this.onAgentEvent(ev));
    } catch (err) {
      this.cbs.onStatus?.(`装配失败：${err instanceof Error ? err.message : String(err)}`, "idle");
      return null;
    }
    return this.agent;
  }

  /** 中断当前正在进行的占卜流程 */
  abort(): void {
    this.aborted = true;
    this.agent?.abort();
    this.busy = false;
    this.currentAssistantEl = null;
    this.minted = false;
    this.streamErrored = false;
    this.ttsSentLen = 0;
  }

  /** 发送一轮用户输入，驱动占卜流程 */
  async send(text: string, opts: { silentUser?: boolean } = {}): Promise<void> {
    if (this.busy) return;
    const clean = text.trim();
    if (!clean) return;
    const agent = this.ensureAgent();
    if (!agent) return;

    if (!opts.silentUser) this.appendUser(clean);
    this.busy = true;
    this.cbs.onStatus?.("星语正在凝神……", "thinking");
    try {
      await this.runFlow(agent, clean);
      if (!this.aborted) this.cbs.onStatus?.("静候你的提问", "idle");
    } catch (err) {
      if (!this.aborted && !isAbortError(err)) {
        this.cbs.onStatus?.(`出错：${err instanceof Error ? err.message : String(err)}`, "idle");
      }
    } finally {
      // abort 时 busy 已被 abort() 释放，这里不再碰 busy，避免冲掉新会话
      if (!this.aborted) this.busy = false;
      this.currentAssistantEl = null;
      this.aborted = false;
    }
  }

  // 驱动一次占卜流程：模型正常应连锁 draw_cards → reveal_reading → mint_collectible。
  // 若某轮以纯文字结束且流程未走完，自动推它继续。
  private async runFlow(agent: Agent, initialText: string): Promise<void> {
    this.minted = false;
    let text = initialText;
    let autoContinue = 0;
    const MAX_AUTO = 3;
    while (true) {
      this.lastToolKind = null;
      this.streamErrored = false;
      await agent.prompt(text);
      if (this.minted) break;
      if (this.lastToolKind === "questions") break; // 已展示问题，等待用户回答
      if (this.streamErrored) break;
      if (autoContinue >= MAX_AUTO) break;
      if (!this.lastToolKind) break; // 本轮没调任何工具 → 自然停下，等用户
      autoContinue++;
      this.cbs.onStatus?.("星语正在继续……", "thinking");
      text =
        "请继续本次占卜的下一步：若尚未抽牌请立即调用 draw_cards；若已抽牌请调用 reveal_reading；若已解读请调用 mint_collectible。只调用工具，不要只回复文字。";
    }
  }

  private onAgentEvent(ev: AgentEvent): void {
    if (ev.type === "message_start" && ev.message.role === "assistant") {
      this.currentAssistantEl = this.appendOracle("");
      this.ttsSentLen = 0; // 新消息，重置 TTS 流式偏移
    } else if (ev.type === "message_update" && ev.message.role === "assistant") {
      const text = extractText(ev.message);
      if (this.currentAssistantEl) this.currentAssistantEl.textContent = text;
      this.scroll();
      // 流式 TTS：等完整句子或攒够字数再发，避免切碎拼接
      if (text && text.length > this.ttsSentLen) {
        const delta = text.slice(this.ttsSentLen);
        // 优先等到句子结尾（。！？）
        const sentMatch = delta.match(/^(.+?[。！？])/);
        if (sentMatch) {
          this.cbs.onSpeak?.(sentMatch[1]);
          this.ttsSentLen += sentMatch[1].length;
        } else if (delta.length >= 20) {
          // 没句号但字数够了也发，避免等太久
          this.cbs.onSpeak?.(delta);
          this.ttsSentLen = text.length;
        }
      }
    } else if (ev.type === "message_end" && ev.message.role === "assistant") {
      const errMsg = (ev.message as { errorMessage?: string }).errorMessage;
      const stopReason = (ev.message as { stopReason?: string }).stopReason;
      if (errMsg || stopReason === "error") {
        // 用户主动打断不弹错误卡片（底层 fetch 流的 abort 异常）
        if (this.aborted || isAbortError({ message: errMsg })) {
          this.currentAssistantEl = null;
        } else {
          this.streamErrored = true;
          if (this.currentAssistantEl && !this.currentAssistantEl.textContent) this.currentAssistantEl.remove();
          const box = this.card("card-error");
          box.textContent = `出错：${errMsg ?? "请求失败，请检查 API Key / 地址 / 模型名称"}`;
          this.scroll();
        }
      } else if (this.currentAssistantEl) {
        const finalText = this.currentAssistantEl.textContent ?? "";
        if (!finalText) {
          this.currentAssistantEl.remove(); // 只有工具调用、无文字 → 移除空气泡
        } else {
          // 发送流式途中没来得及发的剩余文字（不足 3 字不发了，避免孤立标点）
          const remaining = finalText.slice(this.ttsSentLen);
          if (remaining.length >= 3) this.cbs.onSpeak?.(remaining);
        }
      }
      this.currentAssistantEl = null;
    } else if (ev.type === "tool_execution_end") {
      const details = (ev as { result?: { details?: ToolDetails } }).result?.details;
      if (details) {
        this.lastToolKind = details.kind;
        if (details.kind === "mint") {
          this.minted = true;
          this.cbs.onMint?.('success');
        }
        this.renderToolResult(details);
      }
    }
  }

  // ===== 渲染：复用主项目 chat 气泡结构 =====
  private appendUser(text: string): void {
    this.chatLog.querySelector(".chat-empty")?.remove();
    const row = document.createElement("div");
    row.className = "msg msg-user";
    row.innerHTML = `<div class="bubble"></div>`;
    row.querySelector(".bubble")!.textContent = text;
    this.chatLog.append(row);
    this.scroll();
  }

  private appendOracle(text: string): HTMLElement {
    this.chatLog.querySelector(".chat-empty")?.remove();
    const row = document.createElement("div");
    row.className = "msg msg-oracle";
    row.innerHTML = `<span class="msg-avatar" aria-hidden="true">✦</span><div class="bubble"></div>`;
    const bubble = row.querySelector<HTMLElement>(".bubble")!;
    bubble.textContent = text;
    this.chatLog.append(row);
    this.scroll();
    return bubble;
  }

  private card(cls: string): HTMLElement {
    this.chatLog.querySelector(".chat-empty")?.remove();
    const el = document.createElement("div");
    el.className = `tc-panel ${cls}`;
    this.chatLog.append(el);
    return el;
  }

  private renderToolResult(d: ToolDetails): void {
    if (d.kind === "questions") {
      const card = this.card("card-questions");
      card.innerHTML = `<div class="tc-card-title">🔮 占卜前，星语想先了解你</div>`;
      const list = document.createElement("div");
      list.className = "tc-q-list";
      d.questions.forEach((q, i) => {
        const item = document.createElement("div");
        item.className = "tc-q-item";
        const qtext = document.createElement("div");
        qtext.className = "tc-q-text";
        qtext.textContent = `${i + 1}. ${q.text}`;
        item.appendChild(qtext);
        if (q.options?.length) {
          const opts = document.createElement("div");
          opts.className = "tc-q-options";
          q.options.forEach((opt) => {
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "tc-q-chip";
            chip.textContent = opt;
            chip.addEventListener("click", () => {
              // 点选即作为回答发送给 Agent，推动占卜继续（演示/录制更顺畅）
              this.cbs.onChipPick?.(opt);
              this.cbs.onStatus?.(`已选：${opt}`, "idle");
            });
            opts.appendChild(chip);
          });
          item.appendChild(opts);
        }
        list.appendChild(item);
      });
      card.appendChild(list);
      const hint = document.createElement("div");
      hint.className = "tc-card-hint";
      hint.textContent = "对着水晶说出你的回答，或直接输入，继续占卜。";
      card.appendChild(hint);
    } else if (d.kind === "draw") {
      const card = this.card("card-draw");
      card.innerHTML = `<div class="tc-card-title">🎴 牌阵「${esc(d.spread)}」</div>
        <div class="tc-card-sub">聚焦：${esc(d.question)}</div>`;
      const row = document.createElement("div");
      row.className = "tc-cards-row";
      d.cards.forEach((c, i) => {
        const el = document.createElement("div");
        el.className = `tc-tarot-card${c.reversed ? " reversed" : ""}`;
        el.style.animationDelay = `${i * 120}ms`;
        el.innerHTML = `
          <div class="tc-glyph">${majorArcanaGlyph(c.nameCn)}</div>
          <div class="tc-cn">${esc(c.nameCn)}</div>
          <div class="tc-pos">${c.reversed ? "逆位" : "正位"}</div>
          <div class="tc-mean">${esc(c.meaningCn)}</div>`;
        row.appendChild(el);
      });
      card.appendChild(row);
    } else if (d.kind === "reading") {
      const card = this.card("card-reading");
      card.innerHTML = `<div class="tc-card-title">📖 解读</div>`;
      for (const p of d.perCard) {
        const line = document.createElement("div");
        line.className = "tc-reading-line";
        line.innerHTML = `<span class="tc-rl-name">${esc(p.nameCn)}（${p.reversed ? "逆位" : "正位"}）</span>${esc(p.text)}`;
        card.appendChild(line);
      }
      const overall = document.createElement("div");
      overall.className = "tc-reading-overall";
      overall.textContent = d.overall;
      card.appendChild(overall);
      this.cbs.onSpeak?.(d.overall);
    } else if (d.kind === "mint") {
      this.renderMintCard(d);
    }
    this.scroll();
  }

  /**
   * 铸造卡片:展示纪念藏品 + "连接钱包并铸造到链上"按钮(手动触发)。
   * 点击后弹 MetaMask 支付 mintPrice 铸造真实 NFT,成功后展示 Token ID /
   * 交易链接,并请求添加到 MetaMask。合约地址未配置时按钮降级为禁用提示。
   */
  private renderMintCard(d: MintDetails): void {
    const card = this.card(`card-mint rarity-${rarityKey(d.rarity)}`);
    card.innerHTML = `
      <div class="tc-mint-badge">${esc(d.rarity)}</div>
      <div class="tc-mint-glyph">✨</div>
      <div class="tc-mint-name">${esc(d.name)}</div>
      <div class="tc-mint-motif">${esc(d.motif)}</div>
      <div class="tc-mint-meta"><span>编号 ${esc(d.serial)}</span><span>${esc(d.tokenId)}</span></div>
      <div class="tc-mint-foot">🎁 星语为你准备了一枚纪念藏品</div>`;

    const chain = document.createElement("div");
    chain.className = "tc-mint-chain";
    card.appendChild(chain);

    if (!isContractConfigured()) {
      chain.innerHTML = `
        <button class="tc-mint-btn" type="button" disabled>⛓ 链上铸造未配置</button>
        <div class="tc-mint-status">未设置 VITE_CONTRACT_ADDRESS。填入已部署的合约地址后即可将此藏品铸造为 Monad 链上 NFT。</div>`;
      return;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tc-mint-btn";
    btn.textContent = "⛓ 连接钱包并铸造到 Monad 链上";
    const statusEl = document.createElement("div");
    statusEl.className = "tc-mint-status";
    chain.append(btn, statusEl);

    // 展示铸造价格(尽力而为,失败静默)
    void readMintPrice().then((price) => {
      if (!btn.dataset.minted) statusEl.textContent = `单张铸造价格约 ${formatEther(price)} MON + Gas`;
    });

    btn.addEventListener("click", () => {
      void this.handleOnChainMint(d, btn, statusEl);
    });
  }

  private async handleOnChainMint(
    d: MintDetails,
    btn: HTMLButtonElement,
    statusEl: HTMLElement,
  ): Promise<void> {
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      statusEl.textContent = "正在连接钱包…";
      await connectWallet();

      statusEl.textContent = "请在 MetaMask 中确认铸造交易…";
      const result = await mintCard({
        cardName: d.name,
        rarity: toContractRarity(d.rarity),
        tagline: d.motif,
      });

      btn.dataset.minted = "1";
      btn.textContent = "✓ 已铸造到链上";
      const tokenLabel = result.tokenId ? `NFT #${result.tokenId}` : "NFT";
      statusEl.innerHTML = "";

      const line = document.createElement("div");
      line.className = "tc-mint-ok";
      line.textContent = `🎉 ${tokenLabel} 已在 Monad 链上铸造成功。`;
      statusEl.appendChild(line);

      const links = document.createElement("div");
      links.className = "tc-mint-links";
      const txLink = document.createElement("a");
      txLink.href = result.explorerTxUrl;
      txLink.target = "_blank";
      txLink.rel = "noreferrer";
      txLink.textContent = "查看交易 ↗";
      links.appendChild(txLink);

      if (result.tokenId) {
        const watchBtn = document.createElement("button");
        watchBtn.type = "button";
        watchBtn.className = "tc-mint-link-btn";
        watchBtn.textContent = "添加到 MetaMask";
        watchBtn.addEventListener("click", () => void watchAsset(result.tokenId!));
        links.appendChild(watchBtn);
        // 铸造成功后主动请求一次添加到钱包展示
        void watchAsset(result.tokenId).then((added) => {
          if (added) watchBtn.textContent = "已请求添加 ✓";
        });
      }
      statusEl.appendChild(links);
      this.cbs.onSpeak?.(`${d.name} 已经在 Monad 链上铸造成功，成为属于你的数字藏品。`);
    } catch (error) {
      btn.disabled = false;
      statusEl.textContent = `铸造失败：${mintErrorMessage(error)}`;
    } finally {
      this.scroll();
    }
  }

  private scroll(): void {
    this.chatLog.scrollTop = this.chatLog.scrollHeight;
  }
}

function extractText(message: { content: unknown }): string {
  const content = message.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .filter((b) => b && typeof b === "object" && (b as { type?: string }).type === "text")
      .map((b) => (b as { text: string }).text)
      .join("");
  }
  return "";
}

function rarityKey(r: string): string {
  return ({ 普通: "common", 稀有: "rare", 史诗: "epic", 传说: "legendary" } as Record<string, string>)[r] ?? "common";
}

function esc(s: string): string {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

/** 判断错误是否是用户主动打断导致（Chrome 的 AbortError name 可能是 'TypeError'，message 也因浏览器而异） */
function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string };
  return e.name === 'AbortError' || /aborted|BodyStreamBuffer/i.test(e.message ?? '');
}

let styleInjected = false;
function ensureStyle(): void {
  if (styleInjected) return;
  styleInjected = true;
  const css = `
  .tc-panel{margin:10px 0;padding:14px 16px;border-radius:14px;background:rgba(255,255,255,.05);
    border:1px solid rgba(198,129,241,.2);color:#e7dfff;font-size:13.5px;line-height:1.6;
    animation:tcRise .4s cubic-bezier(.2,.8,.2,1) both}
  @keyframes tcRise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
  .tc-card-title{font-size:15px;font-weight:600;margin-bottom:6px}
  .tc-card-sub{font-size:12px;color:#a99cc9;margin-bottom:8px}
  .tc-card-hint{font-size:12px;color:#a99cc9;margin-top:10px}
  .tc-q-item{margin:8px 0}
  .tc-q-text{margin-bottom:6px}
  .tc-q-options{display:flex;flex-wrap:wrap;gap:6px}
  .tc-q-chip{padding:5px 11px;border-radius:999px;border:1px solid rgba(198,129,241,.35);
    background:rgba(198,129,241,.08);color:#d7cdf3;font-size:12px;cursor:pointer;font-family:inherit}
  .tc-q-chip:hover{background:rgba(198,129,241,.2)}
  .tc-cards-row{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px}
  .tc-tarot-card{flex:1;min-width:92px;padding:12px 8px;border-radius:12px;text-align:center;
    background:linear-gradient(160deg,#2a1550,#1a0e34);border:1px solid rgba(198,129,241,.25);
    animation:tcRise .5s both}
  .tc-tarot-card.reversed .tc-glyph{transform:rotate(180deg)}
  .tc-glyph{font-size:26px}
  .tc-cn{font-weight:600;margin-top:4px}
  .tc-pos{font-size:11px;color:#c084fc;margin:2px 0}
  .tc-mean{font-size:11.5px;color:#b3a7d1;line-height:1.5}
  .tc-reading-line{margin:6px 0}
  .tc-rl-name{color:#c084fc;font-weight:600;margin-right:6px}
  .tc-reading-overall{margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08);color:#f0eaff}
  .tc-panel.card-mint{text-align:center;background:linear-gradient(160deg,#2e1550,#1a0b38)}
  .tc-mint-badge{display:inline-block;padding:3px 12px;border-radius:999px;font-size:11px;
    background:rgba(240,200,80,.16);color:#f6c90e;margin-bottom:8px}
  .tc-mint-glyph{font-size:34px}
  .tc-mint-name{font-size:17px;font-weight:700;margin:4px 0}
  .tc-mint-motif{font-size:12.5px;color:#b3a7d1}
  .tc-mint-meta{display:flex;justify-content:center;gap:14px;font-size:11px;color:#8a7fa6;margin-top:8px}
  .tc-mint-foot{margin-top:8px;font-size:12px;color:#c084fc}
  .tc-mint-chain{margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08)}
  .tc-mint-btn{width:100%;padding:11px 0;border-radius:12px;border:0;cursor:pointer;
    font-size:13.5px;font-weight:700;font-family:inherit;color:#fff;
    background:linear-gradient(135deg,#8b5cf6,#c084fc);transition:filter .2s,transform .1s}
  .tc-mint-btn:hover:not(:disabled){filter:brightness(1.1)}
  .tc-mint-btn:active:not(:disabled){transform:scale(.98)}
  .tc-mint-btn:disabled{cursor:not-allowed;opacity:.6}
  .tc-mint-status{margin-top:9px;font-size:11.5px;color:#a99cc9;line-height:1.5}
  .tc-mint-ok{color:#7ee0b8;font-size:12.5px;font-weight:600}
  .tc-mint-links{display:flex;justify-content:center;gap:16px;margin-top:8px}
  .tc-mint-links a,.tc-mint-link-btn{color:#c4b5fd;font-size:12px;font-weight:700;
    background:none;border:0;cursor:pointer;font-family:inherit;padding:0}
  .tc-mint-links a:hover,.tc-mint-link-btn:hover{color:#e9d5ff}
  .tc-panel.card-error{border-color:rgba(233,69,96,.4);color:#ffb3c0}
  `;
  const el = document.createElement("style");
  el.textContent = css;
  document.head.appendChild(el);
}
