import { GoogleGenAI, Modality, ThinkingLevel } from '@google/genai';
import { SYSTEM_INSTRUCTION, MODELS } from './constants.ts';

interface WorkerFetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerWebSocket extends WebSocket {
  accept(): void;
}

declare const WebSocketPair: {
  new (): { 0: WorkerWebSocket; 1: WorkerWebSocket };
};

interface WorkerResponseInit extends ResponseInit {
  webSocket?: WorkerWebSocket;
}

export interface Env {
  ASSETS: WorkerFetcher;
  GEMINI_API_KEY?: string;
  GEMINI_API_KEY_2?: string;
  API_KEY?: string;
  EXPLABS_API_KEY?: string;
  EXPLABS_BASE_URL?: string;
  EXPLABS_MODEL?: string;
  GENSPARK_API_KEY?: string;
  GENSPARK_BASE_URL?: string;
  GENSPARK_MODEL?: string;
}

const DEFAULT_EXPLABS_BASE_URL = 'https://api.experientiallabs.ai';
const DEFAULT_GENSPARK_BASE_URL = 'https://www.genspark.ai/api/v1';

const ALLOWED_PROVIDER_HOSTS = new Set([
  'api.experientiallabs.ai',
  'www.genspark.ai',
  'genspark.ai',
  'generativelanguage.googleapis.com',
]);

function getValidatedBaseUrl(rawUrl: string | undefined, fallback: string): string {
  const candidate = (rawUrl || fallback).trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || !ALLOWED_PROVIDER_HOSTS.has(parsed.hostname)) {
      return fallback;
    }
    return candidate;
  } catch {
    return fallback;
  }
}

function getValidGeminiApiKeys(env: Env): string[] {
  const rawKeys = [env.GEMINI_API_KEY, env.GEMINI_API_KEY_2, env.API_KEY];
  const seen = new Set<string>();
  for (const candidate of rawKeys) {
    const key = (candidate || '').trim();
    if (key && !key.startsWith('__AI')) {
      seen.add(key);
    }
  }
  return Array.from(seen);
}

function getExplabsConfig(env: Env) {
  const apiKey = (env.EXPLABS_API_KEY || '').trim();
  if (!apiKey) return null;
  return {
    apiKey,
    baseUrl: getValidatedBaseUrl(env.EXPLABS_BASE_URL, DEFAULT_EXPLABS_BASE_URL),
    preferredModel: (env.EXPLABS_MODEL || '').trim(),
  };
}

function getGensparkConfig(env: Env) {
  const apiKey = (env.GENSPARK_API_KEY || '').trim();
  if (!apiKey) return null;
  return {
    apiKey,
    baseUrl: getValidatedBaseUrl(env.GENSPARK_BASE_URL, DEFAULT_GENSPARK_BASE_URL),
    preferredModel: (env.GENSPARK_MODEL || '').trim(),
  };
}

function createGeminiClient(apiKey: string, baseUrl?: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      ...(baseUrl ? { baseUrl } : {}),
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const modelCache = new Map<string, { models: string[]; expiresAt: number }>();

async function discoverOpenAIModels(baseUrl: string, apiKey: string): Promise<string[]> {
  const cacheKey = `${baseUrl}:${apiKey.slice(0, 8)}`;
  const cached = modelCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.models;
  }

  const modelsUrl = baseUrl.endsWith('/v1') ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
  try {
    const resp = await fetch(modelsUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'User-Agent': 'aistudio-build',
      },
    });
    if (!resp.ok) return [];
    const json: any = await resp.json();
    const list: string[] = Array.isArray(json?.data)
      ? json.data.map((m: any) => m?.id).filter((id: any): id is string => typeof id === 'string')
      : [];
    modelCache.set(cacheKey, { models: list, expiresAt: Date.now() + 5 * 60 * 1000 });
    return list;
  } catch {
    return [];
  }
}

function pickBestChatModel(
  availableModels: string[],
  preferredModel: string,
  candidates: string[]
): string {
  if (preferredModel) return preferredModel;
  if (availableModels.length > 0) {
    for (const candidate of candidates) {
      const exact = availableModels.find((m) => m === candidate);
      if (exact) return exact;
      const partial = availableModels.find((m) => m.toLowerCase().includes(candidate.toLowerCase()));
      if (partial) return partial;
    }
    return availableModels[0];
  }
  return candidates[0];
}

function parseSuggestions(rawText: string): { text: string; suggestions: string[] } {
  let text = rawText || '';
  let suggestions: string[] = [];
  const suggestionMatch = text.match(/<SUGGESTIONS>([\s\S]*?)<\/SUGGESTIONS>/);
  if (suggestionMatch) {
    try {
      const parsed = JSON.parse(suggestionMatch[1]);
      if (Array.isArray(parsed)) {
        suggestions = parsed.filter((item): item is string => typeof item === 'string');
      }
      text = text.replace(/<SUGGESTIONS>[\s\S]*?<\/SUGGESTIONS>/, '').trim();
    } catch {
      // ignore malformed suggestions
    }
  }
  return { text, suggestions };
}

interface ChatProviderResult {
  providerName: string;
  text: string;
  grounding: Array<{ url: string; title: string }>;
  suggestions: string[];
}

async function callOpenAICompatibleChat(params: {
  providerName: string;
  baseUrl: string;
  apiKey: string;
  preferredModel: string;
  fallbackCandidates: string[];
  prompt: string;
  image?: string | null;
  systemInstruction?: string;
}): Promise<ChatProviderResult> {
  const {
    providerName,
    baseUrl,
    apiKey,
    preferredModel,
    fallbackCandidates,
    prompt,
    image,
    systemInstruction = SYSTEM_INSTRUCTION,
  } = params;
  const endpoint = baseUrl.endsWith('/v1')
    ? `${baseUrl}/chat/completions`
    : `${baseUrl}/v1/chat/completions`;

  const availableModels = await discoverOpenAIModels(baseUrl, apiKey);
  const model = pickBestChatModel(availableModels, preferredModel, fallbackCandidates);

  const userContent: any = image
    ? [
        ...(prompt ? [{ type: 'text', text: prompt }] : []),
        { type: 'image_url', image_url: { url: image } },
      ]
    : prompt || 'سلام';

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'User-Agent': 'aistudio-build',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    const err: any = new Error(errText || `Provider returned status ${response.status}`);
    err.status = response.status;
    throw err;
  }

  const data: any = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  const rawText =
    typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content.map((p: any) => p?.text || '').join('\n')
        : '';

  const { text, suggestions } = parseSuggestions(rawText);
  return { providerName, text, grounding: [], suggestions };
}

async function callGeminiCompatibleChat(params: {
  providerName: string;
  apiKey: string;
  baseUrl?: string;
  prompt?: string;
  image?: string | null;
  audio?: string | null;
  features?: { useFast?: boolean; useThinking?: boolean; useSearch?: boolean };
  systemInstruction?: string;
}): Promise<ChatProviderResult> {
  const {
    providerName,
    apiKey,
    baseUrl,
    prompt,
    image,
    audio,
    features = {},
    systemInstruction = SYSTEM_INSTRUCTION,
  } = params;
  const ai = createGeminiClient(apiKey, baseUrl);

  let modelName = MODELS.CHAT_SMART;
  if (features.useFast) modelName = MODELS.CHAT_FAST;
  if (features.useSearch) modelName = MODELS.SEARCH;

  const requestConfig: any = {
    systemInstruction,
  };

  if (features.useThinking) {
    requestConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
  } else if (features.useFast) {
    requestConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  }

  if (features.useSearch) {
    requestConfig.tools = [{ googleSearch: {} }];
  }

  const parts: any[] = [];
  if (prompt) {
    parts.push({ text: prompt });
  }

  if (image) {
    const cleanImage = image.includes('base64,') ? image.split('base64,')[1] : image;
    const mimeMatch = image.match(/^data:([^;]+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    parts.push({
      inlineData: {
        mimeType,
        data: cleanImage,
      },
    });
  }

  if (audio) {
    const cleanAudio = audio.includes('base64,') ? audio.split('base64,')[1] : audio;
    const mimeMatch = audio.match(/^data:([^;]+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'audio/webm';
    parts.push({
      inlineData: {
        mimeType,
        data: cleanAudio,
      },
    });
  }

  const response = await ai.models.generateContent({
    model: modelName,
    contents: { parts },
    config: requestConfig,
  });

  const { text, suggestions } = parseSuggestions(response.text || '');
  const grounding =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks
      ?.map((c: any) => ({
        url: c.web?.uri || c.maps?.uri,
        title: c.web?.title || c.maps?.title || 'Source',
      }))
      .filter((c: any) => c.url) || [];

  return { providerName, text, grounding, suggestions };
}

function errorResponse(error: any, fallbackMessage: string): Response {
  const rawMessage = error?.message || fallbackMessage;
  const status = typeof error?.status === 'number' ? error.status : 500;

  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('API key not valid') ||
    rawMessage.includes('NO_API_KEY_CONFIGURED') ||
    (status === 400 && rawMessage.includes('API key')) ||
    status === 401
  ) {
    return Response.json(
      {
        error:
          'کلید API معتبر تنظیم نشده است. لطفاً متغیرهای محیطی (GEMINI_API_KEY، GEMINI_API_KEY_2، EXPLABS_API_KEY یا GENSPARK_API_KEY) را در تنظیمات Cloudflare Workers وارد کنید.',
        code: 'API_KEY_INVALID',
      },
      { status: status === 401 ? 401 : 400 }
    );
  }
  if (rawMessage.includes('PERMISSION_DENIED') || status === 403) {
    return Response.json(
      {
        error: 'دسترسی به API مجاز نیست. لطفاً کلیدهای API را در تنظیمات Cloudflare بررسی کنید.',
        code: 'PERMISSION_DENIED',
      },
      { status: 403 }
    );
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return Response.json(
      {
        error: 'سقف استفاده از API تکمیل شده است. لطفاً اعتبار یا کلید API خود را بررسی کنید.',
        code: 'RESOURCE_EXHAUSTED',
      },
      { status: 429 }
    );
  }

  return Response.json(
    { error: rawMessage },
    { status: status >= 400 && status < 600 ? status : 500 }
  );
}

async function handleLiveWebSocket(request: Request, env: Env): Promise<Response> {
  const upgradeHeader = request.headers.get('Upgrade');
  if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
    return new Response('Expected Upgrade: websocket', { status: 426 });
  }

  const geminiKeys = getValidGeminiApiKeys(env);
  const explabs = getExplabsConfig(env);
  const candidates: Array<{ apiKey: string; baseUrl: string }> = [
    ...geminiKeys.map((apiKey) => ({
      apiKey,
      baseUrl: 'https://generativelanguage.googleapis.com',
    })),
    ...(explabs ? [{ apiKey: explabs.apiKey, baseUrl: explabs.baseUrl }] : []),
  ];

  if (candidates.length === 0) {
    return errorResponse(new Error('NO_API_KEY_CONFIGURED'), 'No API key configured');
  }

  const pair = new WebSocketPair();
  const [clientSocket, workerSocket] = [pair[0], pair[1]];
  workerSocket.accept();

  let upstreamSocket: WorkerWebSocket | null = null;
  let lastError: any = null;

  for (const candidate of candidates) {
    try {
      const upstreamResp = await fetch(
        `${candidate.baseUrl}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent`,
        {
          headers: {
            Upgrade: 'websocket',
            'x-goog-api-key': candidate.apiKey,
            'User-Agent': 'aistudio-build',
          },
        }
      );
      const ws = (upstreamResp as unknown as { webSocket?: WorkerWebSocket }).webSocket;
      if (ws) {
        ws.accept();
        upstreamSocket = ws;
        break;
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (!upstreamSocket) {
    try {
      workerSocket.send(
        JSON.stringify({ error: lastError?.message || 'Failed to connect to Live API' })
      );
      workerSocket.close();
    } catch {
      // ignore
    }
    return new Response(null, { status: 101, webSocket: clientSocket } as WorkerResponseInit);
  }

  // Send initial Gemini Live setup configuration
  upstreamSocket.send(
    JSON.stringify({
      setup: {
        model: `models/${MODELS.LIVE}`,
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
        },
        systemInstruction: {
          parts: [{ text: SYSTEM_INSTRUCTION }],
        },
      },
    })
  );

  upstreamSocket.addEventListener('message', (event) => {
    try {
      const raw = typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data as ArrayBuffer);
      const message = JSON.parse(raw);

      if (message.setupComplete) {
        workerSocket.send(JSON.stringify({ status: 'connected' }));
      }
      for (const part of message.serverContent?.modelTurn?.parts ?? []) {
        if (part.inlineData?.data) {
          workerSocket.send(JSON.stringify({ audio: part.inlineData.data }));
        }
        if (part.text) {
          workerSocket.send(JSON.stringify({ text: part.text }));
        }
      }
      if (message.serverContent?.interrupted) {
        workerSocket.send(JSON.stringify({ interrupted: true }));
      }
    } catch {
      // ignore malformed frames
    }
  });

  workerSocket.addEventListener('message', (event) => {
    try {
      const parsed = JSON.parse(String(event.data));
      if (parsed.audio && upstreamSocket) {
        upstreamSocket.send(
          JSON.stringify({
            realtimeInput: {
              audio: {
                data: parsed.audio,
                mimeType: 'audio/pcm;rate=16000',
              },
            },
          })
        );
      }
    } catch {
      // ignore
    }
  });

  const closeBoth = () => {
    try {
      upstreamSocket?.close();
    } catch {
      // ignore
    }
    try {
      workerSocket.close();
    } catch {
      // ignore
    }
  };

  upstreamSocket.addEventListener('close', closeBoth);
  upstreamSocket.addEventListener('error', closeBoth);
  workerSocket.addEventListener('close', closeBoth);
  workerSocket.addEventListener('error', closeBoth);

  return new Response(null, { status: 101, webSocket: clientSocket } as WorkerResponseInit);
}

async function handleChat(request: Request, env: Env): Promise<Response> {
  try {
    const body: any = await request.json();
    const { prompt, image, audio, features = {} } = body || {};

    const explabs = getExplabsConfig(env);
    const genspark = getGensparkConfig(env);
    const geminiKeys = getValidGeminiApiKeys(env);

    if (!explabs && !genspark && geminiKeys.length === 0) {
      throw new Error('NO_API_KEY_CONFIGURED');
    }

    const tasks: Array<() => Promise<ChatProviderResult>> = [];

    if (explabs) {
      tasks.push(async () => {
        if (audio || features.useSearch) {
          try {
            return await callGeminiCompatibleChat({
              providerName: 'Experiential Labs (Gemini)',
              apiKey: explabs.apiKey,
              baseUrl: explabs.baseUrl,
              prompt,
              image,
              audio,
              features,
            });
          } catch {
            // fall through
          }
        }
        try {
          return await callOpenAICompatibleChat({
            providerName: 'Experiential Labs',
            baseUrl: explabs.baseUrl,
            apiKey: explabs.apiKey,
            preferredModel: explabs.preferredModel,
            fallbackCandidates: ['gemini-3.8-flash', 'gemini-4-argon', 'gpt-6-luna', 'gpt-4o'],
            prompt: prompt || (audio ? 'کاربر یک پیام صوتی ارسال کرده است.' : ''),
            image,
          });
        } catch {
          return await callGeminiCompatibleChat({
            providerName: 'Experiential Labs (Gemini)',
            apiKey: explabs.apiKey,
            baseUrl: explabs.baseUrl,
            prompt,
            image,
            audio,
            features,
          });
        }
      });
    }

    geminiKeys.forEach((apiKey, index) => {
      tasks.push(() =>
        callGeminiCompatibleChat({
          providerName: `Gemini Key ${index + 1}`,
          apiKey,
          prompt,
          image,
          audio,
          features,
        })
      );
    });

    if (genspark && !audio) {
      tasks.push(() =>
        callOpenAICompatibleChat({
          providerName: 'Genspark',
          baseUrl: genspark.baseUrl,
          apiKey: genspark.apiKey,
          preferredModel: genspark.preferredModel,
          fallbackCandidates: ['claude-sonnet-5-5', 'gemini', 'gpt-4o', 'deepseek'],
          prompt: prompt || '',
          image,
        })
      );
    }

    const shouldBrainstorm = !features.useFast && tasks.length >= 2 && Boolean(features.useThinking);

    if (shouldBrainstorm) {
      const settled = await Promise.allSettled(tasks.slice(0, 3).map((fn) => fn()));
      const successes = settled
        .filter(
          (r): r is PromiseFulfilledResult<ChatProviderResult> =>
            r.status === 'fulfilled' && Boolean(r.value.text)
        )
        .map((r) => r.value);

      if (successes.length === 0) {
        const firstRejection = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
        throw firstRejection?.reason || new Error('All configured AI providers failed');
      }

      if (successes.length === 1) {
        const single = successes[0];
        return Response.json({
          text: single.text,
          grounding: single.grounding,
          suggestions: single.suggestions,
        });
      }

      const mergedGroundingMap = new Map<string, { url: string; title: string }>();
      for (const s of successes) {
        for (const g of s.grounding) {
          if (g.url && !mergedGroundingMap.has(g.url)) {
            mergedGroundingMap.set(g.url, g);
          }
        }
      }

      const synthesisPrompt = [
        `سوال کاربر:\n${prompt || '(فایل صوتی یا تصویری ارسال شده)'}`,
        `\nنظرات چند مدل هوشمند مکانیک و برق خودرو برای همفکری:`,
        ...successes.map((s, idx) => `--- نظر کارشناس ${idx + 1} (${s.providerName}) ---\n${s.text}`),
        `\nوظیفه تو: به عنوان سرمهندس مکانیک و برق خودرو، تمام نکات دقیق، ایمنی و فنی این نظرات را با هم ترکیب کن، موارد تکراری را حذف کن، تناقض‌ها را اصلاح کن و یک پاسخ یکپارچه، جامع و دقیق مطابق قالب استاندارد همیشگی (با بخش‌های مشخص و تگ <SUGGESTIONS> در انتها) ارائه بده.`,
      ].join('\n\n');

      const synthesizerKey = geminiKeys[0];
      try {
        if (synthesizerKey) {
          const synthesized = await callGeminiCompatibleChat({
            providerName: 'Consensus Synthesizer',
            apiKey: synthesizerKey,
            prompt: synthesisPrompt,
            features: { useThinking: true },
          });
          return Response.json({
            text: synthesized.text,
            grounding: Array.from(mergedGroundingMap.values()),
            suggestions:
              synthesized.suggestions.length > 0
                ? synthesized.suggestions
                : successes[0].suggestions,
          });
        } else if (explabs) {
          const synthesized = await callOpenAICompatibleChat({
            providerName: 'Consensus Synthesizer',
            baseUrl: explabs.baseUrl,
            apiKey: explabs.apiKey,
            preferredModel: explabs.preferredModel,
            fallbackCandidates: ['gemini-3.8-flash', 'gemini-4-argon', 'gpt-6-luna', 'gpt-4o'],
            prompt: synthesisPrompt,
          });
          return Response.json({
            text: synthesized.text,
            grounding: Array.from(mergedGroundingMap.values()),
            suggestions:
              synthesized.suggestions.length > 0
                ? synthesized.suggestions
                : successes[0].suggestions,
          });
        }
      } catch {
        // fallback to first successful response
      }

      return Response.json({
        text: successes[0].text,
        grounding: Array.from(mergedGroundingMap.values()),
        suggestions: successes[0].suggestions,
      });
    }

    let lastError: any = null;
    for (const task of tasks) {
      try {
        const result = await task();
        return Response.json({
          text: result.text,
          grounding: result.grounding,
          suggestions: result.suggestions,
        });
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('All configured AI providers failed');
  } catch (error: any) {
    return errorResponse(error, 'Error processing chat request');
  }
}

async function handleImageGenerate(request: Request, env: Env): Promise<Response> {
  try {
    const body: any = await request.json();
    const { prompt } = body || {};
    const explabs = getExplabsConfig(env);
    const geminiKeys = getValidGeminiApiKeys(env);

    if (!explabs && geminiKeys.length === 0) {
      throw new Error('NO_API_KEY_CONFIGURED');
    }

    const clients: GoogleGenAI[] = [
      ...(explabs ? [createGeminiClient(explabs.apiKey, explabs.baseUrl)] : []),
      ...geminiKeys.map((k) => createGeminiClient(k)),
    ];

    let lastError: any = null;
    for (const ai of clients) {
      try {
        const response = await ai.models.generateContent({
          model: MODELS.IMAGE_GEN,
          contents: { parts: [{ text: prompt }] },
          config: { imageConfig: { aspectRatio: '16:9' } },
        });
        for (const part of response.candidates?.[0]?.content?.parts || []) {
          if (part.inlineData?.data) {
            const mime = part.inlineData.mimeType || 'image/png';
            return Response.json({ url: `data:${mime};base64,${part.inlineData.data}`, prompt });
          }
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('No image generated');
  } catch (error: any) {
    return errorResponse(error, 'Image generation failed');
  }
}

async function handleImageEdit(request: Request, env: Env): Promise<Response> {
  try {
    const body: any = await request.json();
    const { prompt, image } = body || {};
    const cleanImage = image.includes('base64,') ? image.split('base64,')[1] : image;
    const mimeMatch = image.match(/^data:([^;]+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';

    const explabs = getExplabsConfig(env);
    const geminiKeys = getValidGeminiApiKeys(env);

    if (!explabs && geminiKeys.length === 0) {
      throw new Error('NO_API_KEY_CONFIGURED');
    }

    const clients: GoogleGenAI[] = [
      ...(explabs ? [createGeminiClient(explabs.apiKey, explabs.baseUrl)] : []),
      ...geminiKeys.map((k) => createGeminiClient(k)),
    ];

    let lastError: any = null;
    for (const ai of clients) {
      try {
        const response = await ai.models.generateContent({
          model: MODELS.IMAGE_EDIT,
          contents: {
            parts: [{ inlineData: { mimeType, data: cleanImage } }, { text: prompt }],
          },
        });
        for (const part of response.candidates?.[0]?.content?.parts || []) {
          if (part.inlineData?.data) {
            const mime = part.inlineData.mimeType || 'image/png';
            return Response.json({ url: `data:${mime};base64,${part.inlineData.data}`, prompt });
          }
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('No edited image returned');
  } catch (error: any) {
    return errorResponse(error, 'Image edit failed');
  }
}

async function handleTts(request: Request, env: Env): Promise<Response> {
  try {
    const body: any = await request.json();
    const { text } = body || {};
    const explabs = getExplabsConfig(env);
    const geminiKeys = getValidGeminiApiKeys(env);

    if (!explabs && geminiKeys.length === 0) {
      throw new Error('NO_API_KEY_CONFIGURED');
    }

    const clients: GoogleGenAI[] = [
      ...(explabs ? [createGeminiClient(explabs.apiKey, explabs.baseUrl)] : []),
      ...geminiKeys.map((k) => createGeminiClient(k)),
    ];

    let lastError: any = null;
    for (const ai of clients) {
      try {
        const response = await ai.models.generateContent({
          model: MODELS.TTS,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: { style: 'Experienced professional mechanic advisor' },
                },
              ],
            },
          ],
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } },
          },
        });
        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (base64Audio) return Response.json({ audio: base64Audio });
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('No audio generated');
  } catch (error: any) {
    return errorResponse(error, 'TTS generation failed');
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/live') {
      return handleLiveWebSocket(request, env);
    }
    if (url.pathname === '/api/chat' && request.method === 'POST') {
      return handleChat(request, env);
    }
    if (url.pathname === '/api/image/generate' && request.method === 'POST') {
      return handleImageGenerate(request, env);
    }
    if (url.pathname === '/api/image/edit' && request.method === 'POST') {
      return handleImageEdit(request, env);
    }
    if (url.pathname === '/api/tts' && request.method === 'POST') {
      return handleTts(request, env);
    }

    return env.ASSETS.fetch(request);
  },
};
