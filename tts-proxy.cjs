/**
 * tts-proxy.cjs — 阿里云百炼 TTS 代理服务器
 *
 * 音色：longanhuan_v3.6（龙嫱）
 * 模型：qwen-audio-3.0-tts-flash
 * 用法：node tts-proxy.cjs
 * 前端 POST /api/tts { text, speech_rate?, pitch? } → 返回 audio/mpeg
 */
const http = require('http');
const https = require('https');

const PORT = 3000;

// ===== 阿里云百炼 凭证（从环境变量读取，禁止硬编码提交） =====
// 本地开发：在项目根目录 .env 中配置 ALIYUN_TTS_KEY / ALIYUN_TTS_WS_ID，
// 或启动前 export 环境变量。.env 已被 .gitignore 忽略，不会进入公开仓库。
function loadEnvFile() {
  try {
    const fs = require('fs');
    const path = require('path');
    const file = path.join(__dirname, '.env');
    if (!fs.existsSync(file)) return;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch (_) { /* 无 .env 时静默 */ }
}
loadEnvFile();

const ALIYUN_KEY = process.env.ALIYUN_TTS_KEY || '';
const WS_ID = process.env.ALIYUN_TTS_WS_ID || '';
if (!ALIYUN_KEY || !WS_ID) {
  console.warn('⚠️  未配置 ALIYUN_TTS_KEY / ALIYUN_TTS_WS_ID（请设置环境变量或在 .env 中填写），TTS 将不可用。');
}

// HTTP 端点（优先用带 workspace 的，回退 dashscope）
const EP = [
  { host: `${WS_ID}.cn-beijing.maas.aliyuncs.com`, path: '/api/v1/services/audio/tts/SpeechSynthesizer' },
  { host: 'dashscope.aliyuncs.com', path: '/api/v1/services/audio/text-to-speech/text-to-speech' },
];

// WebSocket（兜底方案）
let WebSocket = null;
try { WebSocket = require('ws'); } catch (_) {}

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (req.method === 'POST' && req.url === '/api/tts') {
    let responded = false;
    function done(code, ct, data) {
      if (responded) return;
      responded = true;
      res.writeHead(code, { 'Content-Type': ct });
      res.end(data);
    }
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try {
        const { text, speech_rate, pitch } = JSON.parse(body);
        if (!text) { done(400, 'application/json', '{"error":"text required"}'); return; }

        // 文本清洗：删除残留标记符号、emoji
        const cleanText = text
          .replace(/[【】\[\]《》「」""（）()]/g, '')
          .replace(/——/g, '，')
          .replace(/…{2,}/g, '。')
          .replace(/[""]/g, '')
          .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}]/gu, '')
          .replace(/关键词[：:]\s*/g, '')
          .trim();

        if (!cleanText) { done(400, 'application/json', '{"error":"empty after clean"}'); return; }

        const finalRate = speech_rate ?? 1.0;
        const finalPitch = pitch ?? 0.95;

        const ttsInput = {
          text: cleanText,
          voice: 'longanhuan_v3.6',
          format: 'mp3',
          sample_rate: 24000,
          speech_rate: finalRate,
          pitch: finalPitch,
        };

        const payload = JSON.stringify({
          model: 'qwen-audio-3.0-tts-flash',
          input: ttsInput,
        });

        let idx = 0;

        function tryHTTP() {
          if (idx >= EP.length) { tryWS(); return; }
          const ep = EP[idx++];
          const opts = {
            hostname: ep.host,
            path: ep.path,
            method: 'POST',
            headers: {
              Authorization: `Bearer ${ALIYUN_KEY}`,
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload),
            },
          };
          const pr = https.request(opts, (prRes) => {
            const ct = prRes.headers['content-type'] || '';
            if (ct.includes('audio') || ct.includes('octet-stream')) {
              if (responded) { prRes.destroy(); return; }
              responded = true;
              res.writeHead(200, { 'Content-Type': ct });
              prRes.pipe(res);
            } else {
              // JSON 响应 → 提取 audio URL
              let data = '';
              prRes.on('data', c => data += c);
              prRes.on('end', () => {
                try {
                  const j = JSON.parse(data);
                  const url = j?.output?.audio?.url;
                  if (url) {
                    const getter = url.startsWith('https') ? https.get : http.get;
                    getter(url, (aRes) => {
                      if (aRes.statusCode === 200) {
                        if (responded) { aRes.destroy(); return; }
                        responded = true;
                        res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
                        aRes.pipe(res);
                      } else {
                        prRes.destroy();
                        tryHTTP();
                      }
                    }).on('error', () => tryHTTP());
                  } else {
                    prRes.destroy();
                    tryHTTP();
                  }
                } catch (_) {
                  prRes.destroy();
                  tryHTTP();
                }
              });
            }
          });
          pr.on('error', () => tryHTTP());
          pr.write(payload);
          pr.end();
        }

        function tryWS() {
          if (!WebSocket) {
            done(500, 'application/json', '{"error":"all_failed"}');
            return;
          }
          try {
            const ws = new WebSocket(
              `wss://${WS_ID}.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference`,
              { headers: { Authorization: `Bearer ${ALIYUN_KEY}` } }
            );
            const chunks = [];
            const timeout = setTimeout(() => {
              ws.close();
              done(500, 'application/json', '{"error":"timeout"}');
            }, 12000);
            ws.on('open', () =>
              ws.send(JSON.stringify({
                header: { action: 'run-task' },
                payload: {
                  model: 'qwen-audio-3.0-tts-flash',
                  task: 'tts',
                  input: { text: cleanText },
                  parameters: {
                    voice: 'longanhuan_v3.6',
                    format: 'mp3',
                    sample_rate: 24000,
                  },
                },
              }))
            );
            ws.on('message', (d) => {
              if (Buffer.isBuffer(d)) chunks.push(d);
              else {
                try {
                  const m = JSON.parse(d.toString());
                  if (m?.header?.name === 'TaskFinished') {
                    clearTimeout(timeout);
                    ws.close();
                    if (chunks.length) {
                      done(200, 'audio/mpeg', Buffer.concat(chunks));
                    } else {
                      done(500, 'application/json', '{"error":"no_audio"}');
                    }
                  }
                } catch (_) {}
              }
            });
            ws.on('error', () => {
              clearTimeout(timeout);
              done(500, 'application/json', '{"error":"ws_error"}');
            });
            ws.on('close', () => {
              clearTimeout(timeout);
              if (chunks.length && !responded) {
                responded = true;
                res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
                res.end(Buffer.concat(chunks));
              }
            });
          } catch (e) {
            res.writeHead(500);
            res.end('{"error":"ws_fail"}');
          }
        }

        tryHTTP();
      } catch (e) {
        res.writeHead(400);
        res.end('{"error":"bad_request"}');
      }
    });
    return;
  }

  // 健康检查
  if (req.url === '/health') {
    res.writeHead(200);
    res.end('{"ok":true}');
    return;
  }

  res.writeHead(404);
  res.end('Not found');
}).listen(PORT, () => {
  console.log(`🔮 阿里云百炼 TTS 代理 → http://localhost:${PORT}`);
  console.log(`🎙️ 模型: qwen-audio-3.0-tts-flash | 音色: longanhuan_v3.6`);
});
