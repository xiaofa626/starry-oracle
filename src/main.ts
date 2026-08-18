// Bootstrap is loaded first so the theme can selectively override its defaults.
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap';
import './style.css';
import { TarotSession } from './session';
import { DEFAULT_MODEL_ID, DEFAULT_BASE_URL } from './agent/setup';
import { showCollectionPanel } from './mint/collection';
import { speakOracleAliyun, stopAliyunTTS } from './aliyun-tts';
import { audioManager } from './audio-manager';

type Reading = {
  title: string;
  symbol: string;
  keywords: string[];
  message: string;
  question?: string;
};

const readings: Reading[] = [
  { title: '星轨正在向你倾斜', symbol: '✦', keywords: ['契机', '笃定', '新生'], message: '你等待的答案已在途中。放下对完美时机的执念，今天向前迈出一小步。', question: '我该如何面对眼前的选择？' },
  { title: '月光照见隐藏的路', symbol: '☾', keywords: ['直觉', '静观', '答案'], message: '不必急于证明什么。安静下来，你最先听到的那个声音，正是此刻的指引。', question: '我现在最需要注意什么？' },
  { title: '命运之轮开始转动', symbol: '☉', keywords: ['转机', '相遇', '行动'], message: '一段新的连结即将出现。保持开放，回应那个让你感到好奇的邀请。', question: '接下来会有转机吗？' },
  { title: '守护之星与你同行', symbol: '✧', keywords: ['治愈', '边界', '温柔'], message: '你无需独自承受所有。把力量留给真正重要的人与事，温柔也是一种坚定。', question: '我该如何照顾好自己？' },
  { title: '水晶映出未来的回声', symbol: '◈', keywords: ['灵感', '创造', '表达'], message: '那个反复出现的念头值得被认真对待。记录它，并在七天内让它拥有形状。', question: '我的灵感值得坚持吗？' }
];

const app = document.querySelector<HTMLDivElement>('#app')!;

app.innerHTML = `
  <main class="sanctum">
    <div class="veil"></div>
    <div class="stars" aria-hidden="true"></div>
    <header class="nav d-flex align-items-center justify-content-between">
      <div class="brand-menu dropdown">
        <button class="brand-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false" aria-label="打开星月占卜菜单">
          <span class="brand-star">✧</span>
        </button>
        <div class="dropdown-menu dropdown-menu-dark celestial-menu">
          <p class="menu-caption">星月指引</p>
          <button class="dropdown-item" type="button" data-action="divine"><span>✦</span> 开始占卜</button>
          <button class="dropdown-item" type="button" data-action="constellation"><span>☾</span> 今日星象</button>
          <button class="dropdown-item" type="button" data-action="energy"><span>◈</span> 能量档案</button>
          <button class="dropdown-item" type="button" data-action="collection"><span>💎</span> 我的收藏</button>
          <div class="dropdown-divider"></div>
          <button class="dropdown-item" type="button" data-action="config"><span>⚙</span> 配置 API Key</button>
        </div>
        <a class="brand" href="#" aria-label="星月占卜首页">星月占卜</a>
      </div>
      <div class="nav-actions">
        <button class="sound" aria-label="切换语音录入氛围" aria-pressed="false"><span></span><span></span><span></span></button>
      </div>
    </header>

    <section class="hero container-fluid">
      <aside class="chat" aria-label="占卜对话记录">
        <div class="chat-head">
          <span class="chat-orb" aria-hidden="true">✦</span>
          <div class="chat-id">
            <p class="chat-name">JARVIS · 星月</p>
            <p class="chat-status"><i></i> 静候你的提问</p>
          </div>
        </div>
        <div class="chat-log" role="log" aria-live="polite">
          <div class="chat-empty">按住水晶球，向星辰许下你的疑问……</div>
        </div>
      </aside>

      <div class="copy col-12 col-md-5">
        <p class="eyebrow">· CELESTIAL GUIDANCE ·</p>
        <p class="intro">将你的疑问交给星辰。<br/>闭上双眼，深呼吸，按住水晶说出你的疑问。</p>
      </div>

      <button class="orb btn p-0 border-0" type="button" aria-label="开始占卜">
        <span class="orbit orbit-one"></span>
        <span class="orbit orbit-two"></span>
        <span class="orb-core">
          <i class="orb-mist mist-one"></i>
          <i class="orb-mist mist-two"></i>
          <b>✦</b>
        </span>
        <span class="orb-label">按住水晶</span>
      </button>

      <div class="hint"><span></span> 向下探索</div>
    </section>

  </main>
`;

const stars = document.querySelector<HTMLDivElement>('.stars')!;
for (let i = 0; i < 42; i++) {
  const star = document.createElement('i');
  star.style.setProperty('--x', `${Math.random() * 100}%`);
  star.style.setProperty('--y', `${Math.random() * 100}%`);
  star.style.setProperty('--d', `${1.8 + Math.random() * 4}s`);
  star.style.setProperty('--s', `${1 + Math.random() * 3}px`);
  stars.append(star);
}

const welcome = document.querySelector<HTMLDivElement>('#welcome');
if (welcome) {
  const welcomeStars = welcome.querySelector<HTMLDivElement>('.welcome-stars');
  if (welcomeStars) {
    for (let i = 0; i < 36; i++) {
      const star = document.createElement('i');
      star.style.setProperty('--x', `${Math.random() * 100}%`);
      star.style.setProperty('--y', `${Math.random() * 100}%`);
      star.style.setProperty('--d', `${1.8 + Math.random() * 4}s`);
      star.style.setProperty('--s', `${1 + Math.random() * 3}px`);
      welcomeStars.append(star);
    }
  }

  let dismissed = false;
  const enterMainPage = () => {
    if (dismissed) return;
    dismissed = true;
    welcome.classList.add('welcome-exit');
    welcome.addEventListener('transitionend', () => welcome.remove(), { once: true });
  };

  const autoTimer = window.setTimeout(enterMainPage, 2800);
  welcome.addEventListener('click', () => {
    window.clearTimeout(autoTimer);
    enterMainPage();
  });
}

const orb = document.querySelector<HTMLButtonElement>('.orb')!;
const sanctum = document.querySelector<HTMLElement>('.sanctum')!;
const orbLabel = document.querySelector<HTMLElement>('.orb-label')!;
const chatLog = document.querySelector<HTMLDivElement>('.chat-log')!;
const chatStatus = document.querySelector<HTMLParagraphElement>('.chat-status')!;

// 塔罗 Agent 会话（真 AI 占卜驱动）
const session = new TarotSession(chatLog, {
  onStatus: (text, state) => setChatStatus(text, state),
  onSpeak: (text) => speakOracle(text, () => {}),
  onMint: (kind) => {
    if (kind === 'success') {
      audioManager.playMintConfirm();
      setTimeout(() => audioManager.playMintSuccess(), 400);
    }
  },
  // 问题卡片点选备选项 → 作为回答发送给 Agent，继续占卜
  onChipPick: (text) => {
    if (busy) return;
    busy = true;
    audioManager.duckBGM();
    void session.send(text).finally(() => {
      busy = false;
      audioManager.restoreBGM(600);
    });
  },
});

// 首次无 API Key 时提示配置
if (!session.hasApiKey()) {
  setChatStatus('需要先配置 API Key', 'idle');
  chatLog.querySelector('.chat-empty')!.textContent = '点击右上角 ✧ 菜单 → 配置 API Key，然后开始占卜';
}

let previous = -1;
let channelTimer: number | undefined;
let releaseTimers: number[] = [];
let skipNextOrbClick = false;
let busy = false;

// Web Speech: ASR captures the seeker's voice, TTS gives the oracle a voice back.
const SpeechRecognitionCtor: any =
  (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
let recognition: any = null;
let listening = false;
let listenGuard: number | undefined;

// Unified voice state. The crystal's hold gesture is the sole voice entry:
// press-and-hold opens the mic for the duration of the hold; releasing it
// turns the held words into a question (or a "did not hear you" prompt).
type AsrMode = 'hold';
let asrMode: AsrMode | null = null;
let asrTranscript = '';

function selectReading() {
  let index = Math.floor(Math.random() * readings.length);
  if (index === previous) index = (index + 1) % readings.length;
  previous = index;
  return readings[index];
}

function showReading(reading: Reading) {
  orbLabel.textContent = reading.title;
  orbLabel.classList.add('revealed');
}

function setChatStatus(text: string, state: 'idle' | 'thinking' | 'replying') {
  chatStatus.innerHTML = `<i></i> ${text}`;
  chatStatus.dataset.state = state;
}

function scrollChatToEnd() {
  chatLog.scrollTop = chatLog.scrollHeight;
}

function appendUserMessage(text: string) {
  chatLog.querySelector('.chat-empty')?.remove();
  const row = document.createElement('div');
  row.className = 'msg msg-user';
  row.innerHTML = `<div class="bubble"></div>`;
  row.querySelector('.bubble')!.textContent = text;
  chatLog.append(row);
  scrollChatToEnd();
}

// Speaks the oracle's reply through Aliyun Bailian CosyVoice "龙嫱",
// falling back to the browser's TTS engine if the proxy is unavailable.
function speakOracle(text: string, onEnd: () => void) {
  void speakOracleAliyun(text, onEnd);
}


// Full conversational turn: sends the seeker's question to the real Tarot Agent.
// The Agent streams its reply + tool cards into .chat-log via TarotSession.
//
// `question` 为空时（菜单"开始占卜"等静默抽牌场景）不再伪造一条默认用户气泡
// ——让占卜师以聚神流程自然开场。长按 hold 流程不会以空 transcript 进入此处。
function converse(reading: Reading, question?: string) {
  const silentDraw = !question;
  const q = question ?? reading.question ?? '请为我指引方向。';
  if (!session.hasApiKey()) {
    if (!silentDraw) appendUserMessage(q);
    setChatStatus('请先配置 API Key（右上角 ✧ 菜单）', 'idle');
    busy = false;
    return;
  }
  // TTS 期间 BGM ducking
  audioManager.duckBGM();
  // session.send 内部渲染用户气泡 + 流式回复 + 工具卡片，完成后释放 busy
  void session.send(q, { silentUser: silentDraw }).finally(() => {
    busy = false;
    // BGM 回升
    audioManager.restoreBGM(600);
  });
}

function revealReading(reading?: Reading) {
  const r = reading ?? selectReading();
  window.clearTimeout(channelTimer);
  sanctum.classList.remove('star-channeling');
  void sanctum.offsetWidth;
  sanctum.classList.add('star-channeling');
  orb.classList.remove('resting');
  orb.classList.add('channeling');
  channelTimer = window.setTimeout(() => {
    showReading(r);
    orb.classList.remove('channeling', 'resting');
    sanctum.classList.remove('star-channeling');
  }, 850);
  return r;
}

// A brief full-screen flash punctuates the end of the energy release, right
// before the reading surfaces — a visual "snap" of the ritual completing.
function flashUI() {
  sanctum.classList.remove('flash');
  void sanctum.offsetWidth;
  sanctum.classList.add('flash');
  window.setTimeout(() => sanctum.classList.remove('flash'), 520);
}

function releaseChargedEnergy() {
  const reading = selectReading();
  releaseTimers.forEach((timer) => window.clearTimeout(timer));
  releaseTimers = [];
  window.clearTimeout(channelTimer);
  orb.classList.remove('charging', 'channeling', 'resting', 'energy-burst');
  orb.classList.add('energy-dim');
  audioManager.playSpinStart(); // 命运之轮转动音

  releaseTimers.push(window.setTimeout(() => {
    orb.classList.remove('energy-dim');
    orb.classList.add('energy-burst');
    sanctum.classList.remove('star-channeling');
    void sanctum.offsetWidth;
    sanctum.classList.add('star-channeling');
  }, 160));

  releaseTimers.push(window.setTimeout(() => {
    audioManager.playSpinStop();
    orb.classList.remove('energy-burst', 'resting');
    sanctum.classList.remove('star-channeling');
    // Read the transcript HERE (not at pointerup): ASR delivers its final result
    // asynchronously after recognition.stop(), and by 790ms it has arrived.
    const spokenQuestion = asrTranscript.trim();
    asrTranscript = '';
    if (!spokenQuestion) {
      // 没听清 / 浏览器不支持 ASR：不抽牌，引导重新长按
      audioManager.playRecogFail();
      audioManager.restoreBGM(600);
      busy = false;
      setChatStatus(
        SpeechRecognitionCtor ? '没听清，请再试一次' : '浏览器不支持语音识别，请用 Chrome / Edge 长按水晶',
        'idle',
      );
      return;
    }
    // 听到了：完成能量释放的视觉收尾 + 抽牌解读
    showReading(reading);
    audioManager.playSpinSettle();
    audioManager.playCardReveal();
    // Strong finishing flash marks the release, then the conversation begins.
    flashUI();
    converse(reading, spokenQuestion);
  }, 790));
}

// ── Voice input on the crystal (ASR) ───────────────────────────────
// Speech recognition is shared across three gestures (tap the crystal, hold the
// crystal, or the persistent top-right aura button). `asrMode` records which
// gesture owns the current session so `onend` can route the transcript and,
// for continuous mode, relisten after the oracle finishes speaking.

function ensureRecognition() {
  if (!SpeechRecognitionCtor) return null;
  if (!recognition) {
    recognition = new SpeechRecognitionCtor();
    recognition.lang = 'zh-CN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: any) => {
      asrTranscript = Array.from(event.results)
        .map((r: any) => r[0]?.transcript ?? '')
        .join(' ')
        .trim();
    };

    recognition.onend = () => {
      listening = false;
      asrMode = null;
      window.clearTimeout(listenGuard);
      orb.classList.remove('listening');
      sanctum.classList.remove('orb-listening');
      // The hold flow settles its own energy-burst + reading on pointerup — it
      // only needs the transcript stashed, so nothing to do here besides cleanup.
    };

    recognition.onerror = () => {
      audioManager.playRecogFail();
      listening = false;
      asrMode = null;
      window.clearTimeout(listenGuard);
      orb.classList.remove('listening');
      sanctum.classList.remove('orb-listening');
      setChatStatus('语音识别不可用，请检查麦克风 / 浏览器权限', 'idle');
      audioManager.restoreBGM();
    };
  }
  return recognition;
}

function stopListening() {
  if (!recognition || !listening) return;
  try { recognition.stop(); } catch { /* already stopped */ }
}

function beginListening(mode: AsrMode = 'hold') {
  if (busy || listening) return;

  if (!SpeechRecognitionCtor) {
    // 不支持 ASR：hold 由 releaseChargedEnergy 兜底提示，其它入口已禁用
    return;
  }

  // Cancel any lingering speech so the mic isn't fighting the previous reply.
  stopAliyunTTS();
  ensureRecognition();

  asrTranscript = '';
  asrMode = mode;

  try {
    audioManager.duckBGM(); // 录音时也压低 BGM
    // 长按期间让 ASR 不会因为用户中途短暂停顿就提前结束，
    // 直到 pointerup 调用 recognition.stop() 再收尾。
    recognition.continuous = true;
    recognition.start();
    listening = true;
    orb.classList.add('listening');
    sanctum.classList.add('orb-listening');
    setChatStatus('星辰正在聆听……', 'thinking');
    // 兜底：用户长按期间未松手时，9s 后强制停以确保 ASR 有最终结果
    listenGuard = window.setTimeout(stopListening, 9000);
  } catch {
    listening = false;
    asrMode = null;
    orb.classList.remove('listening');
    sanctum.classList.remove('orb-listening');
  }
}

orb.addEventListener('click', () => {
  if (skipNextOrbClick) {
    skipNextOrbClick = false;
    return;
  }
  // 首次手势：解锁 AudioContext + 启动 BGM（幂等）
  audioManager.unlock();
  audioManager.startBGM();
  if (busy) {
    // 正在回复中 → 打断（清残留定时器 + 停 TTS + 中止 Agent）
    releaseTimers.forEach((t) => window.clearTimeout(t));
    releaseTimers = [];
    window.clearTimeout(channelTimer);
    audioManager.playSpinStop();
    audioManager.playInterrupt();
    stopAliyunTTS();
    session.abort();
    busy = false;
    setChatStatus('已打断，重新按住水晶说话', 'idle');
    return;
  }
  if (listening) {
    stopListening();
    return;
  }
  // 短按水晶不再触发占卜/语音——长按才是唯一语音入口
  audioManager.playCrystalTouch();
  audioManager.playSparkle(3);
  setChatStatus('请按住久一点，向星辰说出你的疑问', 'idle');
});
// A short tap opens voice input (ASR); a deliberate press-and-hold charges the
// crystal for the release-to-divine flow. Once the hold crosses the threshold we
// light the sound-responsive aura AND open the mic so the crystal reacts to the
// seeker's voice while they speak their question — mirroring the top-right aura
// button. On release we stop listening and let the held words become the query.
let holdTimer: number | undefined;
let holdEngaged = false;

orb.addEventListener('pointerdown', (event) => {
  if (busy || listening) return;
  orb.setPointerCapture(event.pointerId);
  holdEngaged = false;
  holdTimer = window.setTimeout(() => {
    holdEngaged = true;
    orb.classList.add('charging');
    sanctum.classList.add('orb-holding');
    // Sound-responsive halo + live ASR for the duration of the hold.
    void startVoiceInput();
    beginListening('hold');
  }, 550);
});
orb.addEventListener('pointerup', (event) => {
  if (orb.hasPointerCapture(event.pointerId)) orb.releasePointerCapture(event.pointerId);
  window.clearTimeout(holdTimer);
  sanctum.classList.remove('orb-holding');
  // Only a real hold (charging engaged) releases stored energy; otherwise the
  // click handler fires and starts listening for the seeker's voice.
  if (!orb.classList.contains('charging')) return;
  skipNextOrbClick = true;
  holdEngaged = false;
  // Close the hold's mic + ASR; the transcript is stashed for releaseChargedEnergy.
  stopListening();
  stopVoiceInput();
  busy = true;
  releaseChargedEnergy();
});
orb.addEventListener('pointercancel', () => {
  window.clearTimeout(holdTimer);
  orb.classList.remove('charging');
  sanctum.classList.remove('orb-holding');
  if (holdEngaged) { stopListening(); stopVoiceInput(); holdEngaged = false; }
});
orb.addEventListener('lostpointercapture', () => {
  window.clearTimeout(holdTimer);
  orb.classList.remove('charging');
  sanctum.classList.remove('orb-holding');
  if (holdEngaged) { stopListening(); stopVoiceInput(); holdEngaged = false; }
});

const sound = document.querySelector<HTMLButtonElement>('.sound')!;
// Ambient toggle. It must NOT touch `voice-active` (that class is owned by the
// mic aura); instead it flips a self-contained ambience class so it never fights
// the voice halo. Also mutes/unmutes the oracle's TTS voice.
let ambientOn = false;
sound.addEventListener('click', () => {
  ambientOn = !ambientOn;
  sound.setAttribute('aria-pressed', String(ambientOn));
  sound.classList.toggle('active', ambientOn);
  sanctum.classList.toggle('ambient-active', ambientOn);
});

let audioContext: AudioContext | null = null;
let microphoneStream: MediaStream | null = null;
let audioFrame = 0;
let displayedLevel = 0;

function setVoiceLevel(level: number) {
  // A little amplification makes normal speaking visible without making room noise overpowering.
  const normalized = Math.min(1, Math.max(0, level));
  sanctum.style.setProperty('--voice-level', normalized.toFixed(3));
}

function stopVoiceInput() {
  window.cancelAnimationFrame(audioFrame);
  microphoneStream?.getTracks().forEach((track) => track.stop());
  microphoneStream = null;
  void audioContext?.close();
  audioContext = null;
  displayedLevel = 0;
  setVoiceLevel(0);
  sanctum.classList.remove('voice-active');
}

async function startVoiceInput() {
  // Reuse an already-running mic during a hold press.
  if (microphoneStream) { sanctum.classList.add('voice-active'); return; }
  audioManager.playMicPress();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    microphoneStream = stream;
    audioContext = new AudioContext();
    await audioContext.resume();

    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = .78;
    audioContext.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.frequencyBinCount);

    sanctum.classList.add('voice-active');

    const updateAtmosphere = () => {
      analyser.getByteFrequencyData(samples);
      let energy = 0;
      for (const sample of samples) energy += sample * sample;
      const rms = Math.sqrt(energy / samples.length) / 255;
      const target = Math.min(1, Math.max(0, (rms - .025) * 4.8));
      displayedLevel += (target - displayedLevel) * (target > displayedLevel ? .34 : .12);
      setVoiceLevel(displayedLevel);
      audioFrame = window.requestAnimationFrame(updateAtmosphere);
    };
    updateAtmosphere();
  } catch (error) {
    stopVoiceInput();
    setChatStatus('无法使用麦克风，请检查浏览器权限', 'idle');
    console.error('无法启动语音录入', error);
  }
}

window.addEventListener('pagehide', () => {
  stopVoiceInput();
  stopAliyunTTS();
  stopListening();
  audioManager.dispose();
});

document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((item) => {
  item.addEventListener('click', () => {
    // 首次手势：解锁 AudioContext + 启动 BGM（幂等）
    audioManager.unlock();
    audioManager.startBGM();
    const action = item.dataset.action;
    if (action === 'divine') {
      if (busy) return;
      busy = true;
      const reading = revealReading();
      converse(reading, undefined);
    }
    if (action === 'constellation') {
      showReading({ title: '今日星象：月亮渐盈', symbol: '☾', keywords: [], message: '' });
    }
    if (action === 'energy') {
      showReading({ title: '你的能量关键词：清醒 · 创造 · 连接', symbol: '◈', keywords: [], message: '' });
    }
    if (action === 'config') {
      showApiKeyConfig(session);
    }
    if (action === 'collection') {
      showCollectionPanel();
    }
  });
});

window.addEventListener('pointermove', (event) => {
  document.documentElement.style.setProperty('--mx', `${(event.clientX / innerWidth - .5) * 12}px`);
  document.documentElement.style.setProperty('--my', `${(event.clientY / innerHeight - .5) * 12}px`);
});

// ── API Key 配置弹窗 ───────────────────────────────────────────────
function showApiKeyConfig(sess: TarotSession) {
  const mask = document.createElement('div');
  mask.className = 'cfg-mask';
  mask.innerHTML = `
    <div class="cfg-modal" role="dialog" aria-modal="true">
      <div class="cfg-title">⚙ 配置占卜服务</div>
      <label class="cfg-label">API Key
        <input class="cfg-input" id="cfgKey" type="password" placeholder="sk-... 或网关 key" autocomplete="off" />
      </label>
      <label class="cfg-label">API 地址（默认 Anthropic 兼容网关）
        <input class="cfg-input" id="cfgUrl" type="text" placeholder="${DEFAULT_BASE_URL}" />
      </label>
      <label class="cfg-label">模型名称
        <input class="cfg-input" id="cfgModel" type="text" placeholder="${DEFAULT_MODEL_ID}" />
      </label>
      <div class="cfg-warn">⚠ 仅本地体验：Key 直接从浏览器发起请求，勿公开部署。</div>
      <div class="cfg-actions">
        <button class="cfg-btn cfg-cancel" type="button">取消</button>
        <button class="cfg-btn cfg-save" type="button">保存</button>
      </div>
    </div>`;
  document.body.appendChild(mask);
  requestAnimationFrame(() => mask.classList.add('cfg-show'));

  const keyEl = mask.querySelector<HTMLInputElement>('#cfgKey')!;
  const urlEl = mask.querySelector<HTMLInputElement>('#cfgUrl')!;
  const modelEl = mask.querySelector<HTMLInputElement>('#cfgModel')!;
  keyEl.value = localStorage.getItem('tarot.apiKey') ?? '';
  urlEl.value = localStorage.getItem('tarot.baseUrl') ?? DEFAULT_BASE_URL;
  modelEl.value = localStorage.getItem('tarot.modelId') ?? DEFAULT_MODEL_ID;

  const close = () => { mask.classList.remove('cfg-show'); setTimeout(() => mask.remove(), 260); };
  mask.querySelector('.cfg-cancel')!.addEventListener('click', close);
  mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
  mask.querySelector('.cfg-save')!.addEventListener('click', () => {
    const apiKey = keyEl.value.trim();
    if (!apiKey) { keyEl.focus(); return; }
    sess.saveConfig({ apiKey, baseUrl: urlEl.value.trim(), modelId: modelEl.value.trim() });
    setChatStatus('已配置，触碰水晶开始占卜', 'idle');
    const empty = chatLog.querySelector('.chat-empty');
    if (empty) empty.textContent = '按住水晶球，向星辰许下你的疑问……';
    close();
  });
  setTimeout(() => keyEl.focus(), 100);
}

// 配置弹窗样式
const cfgStyle = document.createElement('style');
cfgStyle.textContent = `
.cfg-mask{position:fixed;inset:0;z-index:1001;display:flex;align-items:center;justify-content:center;
  background:rgba(10,4,26,.62);backdrop-filter:blur(6px);opacity:0;transition:opacity .26s}
.cfg-mask.cfg-show{opacity:1}
.cfg-modal{width:min(92vw,400px);border-radius:20px;padding:24px;background:linear-gradient(160deg,#241246,#160a2e);
  border:1px solid rgba(198,129,241,.28);box-shadow:0 24px 80px rgba(0,0,0,.5);color:#ede7ff;
  font-family:'Noto Sans SC',system-ui,sans-serif;transform:translateY(14px) scale(.97);transition:transform .3s cubic-bezier(.2,.8,.2,1)}
.cfg-mask.cfg-show .cfg-modal{transform:none}
.cfg-title{font-size:17px;font-weight:600;margin-bottom:16px}
.cfg-label{display:block;font-size:12.5px;color:#a99cc9;margin-bottom:12px}
.cfg-input{width:100%;margin-top:5px;padding:9px 11px;border-radius:10px;border:1px solid rgba(198,129,241,.25);
  background:rgba(255,255,255,.05);color:#ede7ff;font-size:13px;font-family:inherit;box-sizing:border-box}
.cfg-input:focus{outline:none;border-color:rgba(198,129,241,.6)}
.cfg-warn{font-size:11.5px;color:#e0a94f;margin:4px 0 16px}
.cfg-actions{display:flex;gap:12px}
.cfg-btn{flex:1;padding:10px 0;border-radius:11px;border:0;cursor:pointer;font-size:14px;font-weight:600;font-family:inherit}
.cfg-save{background:linear-gradient(135deg,#8b5cf6,#c084fc);color:#fff}
.cfg-cancel{background:rgba(255,255,255,.08);color:#c9bfe6}`;
document.head.appendChild(cfgStyle);
