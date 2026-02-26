import { NextResponse } from 'next/server';
import { enqueueSentence } from '@/backend/tts/speechQueue';

export async function POST(req: Request) {
  try {
    const { text } = await req.json();

    if (!text) {
      return NextResponse.json({ error: 'Text is required' }, { status: 400 });
    }

    const stream = await enqueueSentence(text);

    return new Response(stream, {
      headers: {
        'Content-Type': 'audio/pcm; rate=24000; format=s16le',
        'X-Sample-Rate': '24000',
        'Transfer-Encoding': 'chunked'
      }
    });
  } catch (error: any) {
    console.error('TTS API Error:', error);
    return NextResponse.json(
      { error: error.message || 'An error occurred during the TTS request.' },
      { status: 500 }
    );
  }
}
