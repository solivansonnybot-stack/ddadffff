import { NextResponse } from 'next/server';
import { GoogleGenAI, createUserContent, createPartFromInlineData } from '@google/genai';

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as Blob;
    
    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    const aiKey = process.env.GEMINI_API_KEY;
    if (!aiKey) {
      throw new Error('GEMINI_API_KEY environment variable is missing.');
    }

    const ai = new GoogleGenAI({ apiKey: aiKey });
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const content = createUserContent([
      createPartFromInlineData(buffer.toString('base64'), (file as any).type || 'audio/webm'),
      'Transcreva este áudio em português (pt-BR).'
    ]);

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: content,
    });

    const text = (response as any).text || response.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') || '';
    return NextResponse.json({ text });
  } catch (error: any) {
    console.error('STT API Error:', error);
    return NextResponse.json(
      { error: error.message || 'An error occurred during transcription.' },
      { status: 500 }
    );
  }
}
