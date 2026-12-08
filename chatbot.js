const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const groqEndpoint = 'https://api.groq.com/openai/v1/chat/completions';
const groqModel = 'openai/gpt-oss-120b';
const requests = new Map();
const minute = 60_000;

function isRateLimited(req) {
  const now = Date.now();
  for (const [ip, entry] of requests) {
    if (entry.expires <= now) requests.delete(ip);
  }
  const ip = (req.get('x-vercel-forwarded-for') || req.ip).split(',')[0].trim();
  const entry = requests.get(ip) || { count: 0, expires: now + minute };
  if (entry.count >= 12 || requests.size >= 2048 && !requests.has(ip)) return true;
  entry.count++;
  requests.set(ip, entry);
  return false;
}

module.exports = async function chatbot(req, res) {
  if (req.get('sec-fetch-site') === 'cross-site') {
    return res.status(403).json({ message: 'Chỉ hỗ trợ chatbot từ trang NoteTasks.' });
  }

  const { messages, tools } = req.body || {};
  const roles = new Set(['system', 'user', 'assistant']);
  if (!Array.isArray(messages) || messages.length < 2 || messages.length > 13 ||
      !messages.every(message => roles.has(message?.role) && typeof message.content === 'string') ||
      !Array.isArray(tools) || tools.length > 20 || !tools.every(tool => tool?.type === 'function')) {
    return res.status(400).json({ message: 'Yêu cầu chatbot không hợp lệ.' });
  }

  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) {
    return res.status(503).json({ message: 'Máy chủ chưa cấu hình GROQ_API_KEY. Các lệnh /help, /add và /stats vẫn dùng được.' });
  }
  if (isRateLimited(req)) {
    return res.status(429).json({ message: 'Chatbot đang nhận quá nhiều yêu cầu. Thử lại sau một phút.' });
  }

  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]);
  try {
    const upstream = await fetch(groqEndpoint, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: groqModel,
        messages: messages.map(({ role, content }) => ({ role, content })),
        ...(tools.length && { tools, tool_choice: 'auto' }),
        stream: true,
        max_completion_tokens: 1000,
        reasoning_effort: 'low',
      }),
      signal,
    });

    if (upstream.ok && upstream.body && upstream.headers.get('content-type')?.includes('text/event-stream')) {
      res.set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      });
      await pipeline(Readable.fromWeb(upstream.body), res);
      return;
    }

    await upstream.body?.cancel();
    const errors = {
      401: 'Groq từ chối API key. Hãy kiểm tra GROQ_API_KEY trên máy chủ.',
      402: 'Groq yêu cầu thanh toán cho yêu cầu này.',
      403: 'Groq từ chối quyền truy cập của API key.',
      429: 'Groq đang giới hạn yêu cầu. Vui lòng thử lại sau.',
    };
    res.status([402, 429].includes(upstream.status) ? upstream.status : 502).json({
      message: errors[upstream.status] || 'Groq chưa phản hồi. Vui lòng thử lại.',
    });
  } catch (error) {
    if (res.headersSent || res.destroyed) return;
    const timedOut = error.name === 'TimeoutError';
    res.status(timedOut ? 504 : 502).json({
      message: timedOut ? 'Groq phản hồi quá lâu. Vui lòng thử lại.' : 'Không kết nối được Groq. Vui lòng thử lại.',
    });
  }
};
