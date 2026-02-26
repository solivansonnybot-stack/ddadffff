import { GoogleGenAI } from '@google/genai';

let genaiClient: GoogleGenAI | null = null;

function getGenAiClient() {
  if (!genaiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is missing.');
    }
    genaiClient = new GoogleGenAI({ apiKey });
  }
  return genaiClient;
}

type QueueItem = {
  text: string;
  resolve: (stream: ReadableStream) => void;
  reject: (err: Error) => void;
};

const queue: QueueItem[] = [];
let isProcessing = false;

export function enqueueSentence(text: string): Promise<ReadableStream> {
  return new Promise((resolve, reject) => {
    queue.push({ text, resolve, reject });
    processQueue();
  });
}

async function processQueue() {
  if (isProcessing || queue.length === 0) return;
  isProcessing = true;

  const item = queue.shift()!;
  try {
    const stream = await convertToSpeech(item.text);
    item.resolve(stream);
  } catch (err: any) {
    item.reject(err);
  } finally {
    isProcessing = false;
    processQueue();
  }
}

async function convertToSpeech(text: string): Promise<ReadableStream> {
  const ai = getGenAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash-preview-tts',
    contents: [{ parts: [{ text }] }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Charon' }
        }
      }
    }
  });

  const base64Data = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Data) {
    throw new Error('No audio data returned from Gemini TTS');
  }
  const audioBuffer = Buffer.from(base64Data, 'base64');

  return new ReadableStream({
    start(controller) {
      const bytes = new Uint8Array(audioBuffer.buffer, audioBuffer.byteOffset, audioBuffer.byteLength);
      controller.enqueue(bytes);
      controller.close();
    }
  });
}
