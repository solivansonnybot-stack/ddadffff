'use client';

import { useState, useRef, useEffect } from 'react';
import { Send, Mic, AudioLines, Cpu, Volume2, VolumeX } from 'lucide-react';
import AIOrb from '@/components/AIOrb';

type QueueItem = {
  pcmData: Float32Array;
  sentenceId: number;
  msgId: string;
  sampleRate: number;
};

class AudioQueue {
  private queue: QueueItem[] = [];
  private isPlaying = false;
  private audioCtx: AudioContext | null = null;
  private currentSource: AudioBufferSourceNode | null = null;
  public onPlayStateChange: (isPlaying: boolean, sentenceId?: number, msgId?: string) => void = () => {};

  init() {
    if (!this.audioCtx) {
      this.audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 44100 });
    }
  }
  
  async resume() {
    this.init();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }
  }

  enqueue(pcmData: Float32Array, sentenceId: number, msgId: string, sampleRate: number) {
    this.queue.push({ pcmData, sentenceId, msgId, sampleRate });
    this.processQueue();
  }

  private processQueue() {
    if (this.isPlaying || this.queue.length === 0) return;
    
    if (!this.audioCtx) this.init();
    if (this.audioCtx?.state === 'suspended') {
      this.audioCtx.resume();
    }

    if (!this.audioCtx) return;

    this.isPlaying = true;
    const item = this.queue.shift()!;
    this.onPlayStateChange(true, item.sentenceId, item.msgId);

    const sr = item.sampleRate || 44100;
    const audioBuffer = this.audioCtx.createBuffer(1, item.pcmData.length, sr);
    audioBuffer.getChannelData(0).set(item.pcmData);

    this.currentSource = this.audioCtx.createBufferSource();
    this.currentSource.buffer = audioBuffer;
    this.currentSource.connect(this.audioCtx.destination);

    this.currentSource.onended = () => {
      this.isPlaying = false;
      this.currentSource = null;
      if (this.queue.length === 0) {
        this.onPlayStateChange(false);
      }
      this.processQueue();
    };

    this.currentSource.start();
  }

  clear() {
    this.queue = [];
    if (this.currentSource) {
      this.currentSource.stop();
      this.currentSource = null;
    }
    this.isPlaying = false;
    this.onPlayStateChange(false);
  }
}

type Sentence = {
  id: number;
  text: string;
};

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sentences?: Sentence[];
  isStreaming?: boolean;
};

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([
    { id: '1', role: 'assistant', content: 'Sistemas online. Como posso ajudar você hoje, senhor?' }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isLiveMode, setIsLiveMode] = useState(false);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isMutedRef = useRef(isMuted);
  const orbContainerRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<number | null>(null);
  const audioQueue = useRef<AudioQueue | null>(null);
  const abortControllersRef = useRef<Set<AbortController>>(new Set());
  const globalSentenceIdRef = useRef(0);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<any>(null);
  const isLiveModeRef = useRef(isLiveMode);
  const isSpeakingRef = useRef(isSpeaking);
  const isLoadingRef = useRef(isLoading);
  const liveRecorderRef = useRef<MediaRecorder | null>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const lastLiveSentRef = useRef<number>(0);
  const chatAbortRef = useRef<AbortController | null>(null);
  const lastAssistantIdRef = useRef<string | null>(null);

  useEffect(() => {
    isLiveModeRef.current = isLiveMode;
  }, [isLiveMode]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  useEffect(() => {
    isMutedRef.current = isMuted;
    if (isMuted) {
      abortControllersRef.current.forEach(c => c.abort());
      abortControllersRef.current.clear();
      if (audioQueue.current) {
        audioQueue.current.clear();
      }
      document.querySelectorAll('.speaking-highlight').forEach(el => el.classList.remove('speaking-highlight'));
    }
  }, [isMuted]);

  useEffect(() => {
    audioQueue.current = new AudioQueue();
    audioQueue.current.onPlayStateChange = (playing, sentenceId, msgId) => {
      setIsSpeaking(playing);
      setSpeakingMsgId(playing ? (msgId ?? null) : null);
      try {
        if (playing) {
          recognitionRef.current?.stop();
          if (liveRecorderRef.current && (liveRecorderRef.current as any).pause) {
            try { (liveRecorderRef.current as any).pause(); } catch {}
          }
          if (liveStreamRef.current) {
            liveStreamRef.current.getAudioTracks().forEach(t => { t.enabled = false; });
          }
          lastLiveSentRef.current = Date.now();
        } else {
          setTimeout(() => {
            if (isLiveModeRef.current && !isLoadingRef.current) {
              if (liveStreamRef.current) {
                liveStreamRef.current.getAudioTracks().forEach(t => { t.enabled = true; });
              }
              if (liveRecorderRef.current && (liveRecorderRef.current as any).resume) {
                try { (liveRecorderRef.current as any).resume(); } catch {}
              }
              try { recognitionRef.current?.start(); } catch {}
            }
          }, 600);
        }
      } catch {}
      
      document.querySelectorAll('.speaking-highlight').forEach(el => el.classList.remove('speaking-highlight'));
      
      if (playing && sentenceId !== undefined) {
        const el = document.querySelector(`[data-id="${sentenceId}"]`);
        if (el) el.classList.add('speaking-highlight');
      }

      if (!playing && isLiveModeRef.current && !isLoadingRef.current) {
        setTimeout(() => {
          if (isLiveModeRef.current && !isSpeakingRef.current && !isLoadingRef.current) {
            try { recognitionRef.current?.start(); } catch(e){}
          }
        }, 500);
      }
    };
    return () => {
      audioQueue.current?.clear();
      abortControllersRef.current.forEach(c => c.abort());
      abortControllersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (isSpeaking) {
      let startTime = performance.now();
      const animate = (time: number) => {
        const elapsed = time - startTime;
        const scaleY = 1.0 + Math.sin(elapsed * 0.005) * 0.04;
        if (orbContainerRef.current) {
          orbContainerRef.current.style.transform = `translate(-50%, -50%) scaleY(${scaleY})`;
        }
        animationRef.current = requestAnimationFrame(animate);
      };
      animationRef.current = requestAnimationFrame(animate);
    } else {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      if (orbContainerRef.current) {
        orbContainerRef.current.style.transform = `translate(-50%, -50%) scaleY(1)`;
      }
    }
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [isSpeaking]);

  const handleTTS = async (text: string, sentenceId: number, msgId: string) => {
    if (isMutedRef.current) return;
    
    const controller = new AbortController();
    abortControllersRef.current.add(controller);
    
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: controller.signal
      });
      if (!res.ok) return;
      
      const reader = res.body?.getReader();
      if (!reader) return;

      const chunks: Uint8Array[] = [];
      let totalLength = 0;
      while (true) {
        if (isMutedRef.current) {
          reader.cancel();
          break;
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          totalLength += value.length;
        }
      }

      if (isMutedRef.current || totalLength === 0) return;

      const allBytes = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        allBytes.set(chunk, offset);
        offset += chunk.length;
      }

      const sampleRateHeader = res.headers.get('X-Sample-Rate');
      const sampleRate = sampleRateHeader ? parseInt(sampleRateHeader, 10) : 24000;
      const validLength = Math.floor(allBytes.byteLength / 2) * 2;
      const dv = new DataView(allBytes.buffer, allBytes.byteOffset, validLength);
      const float32Data = new Float32Array(validLength / 2);
      for (let i = 0; i < validLength; i += 2) {
        const s16 = dv.getInt16(i, true);
        float32Data[i / 2] = Math.max(-1, Math.min(1, s16 / 32768));
      }
      audioQueue.current?.enqueue(float32Data, sentenceId, msgId, sampleRate);
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        console.error('TTS error', err);
      }
    } finally {
      abortControllersRef.current.delete(controller);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.lang = 'pt-BR';
      recognition.interimResults = false;
      recognition.continuous = false;

      recognition.onresult = (event: any) => {
        if (!isLiveModeRef.current) return;
        if (isSpeakingRef.current || isLoadingRef.current) return;
        const transcript = event.results[0][0].transcript;
        if (transcript.trim()) {
          sendMessageWithText(transcript);
        }
      };

      recognition.onerror = (event: any) => {
        if (event.error === 'aborted') return;
        if (event.error === 'no-speech') {
          if (isLiveModeRef.current) {
            setTimeout(() => {
              if (isLiveModeRef.current && !isSpeakingRef.current && !isLoadingRef.current) {
                try { recognition.start(); } catch(e){}
              }
            }, 500);
          }
          return;
        }
        // optional: console.debug('Speech recognition error', event.error);
        if (isLiveModeRef.current) {
          if (event.error === 'network') {
            try { recognition.stop(); } catch(e){}
            startLiveRecorder();
            return;
          }
          setTimeout(() => {
            if (isLiveModeRef.current && !isSpeakingRef.current && !isLoadingRef.current) {
              try { recognition.start(); } catch(e){}
            }
          }, 1000);
        }
      };

      recognition.onend = () => {
        if (isLiveModeRef.current && !isSpeakingRef.current && !isLoadingRef.current) {
          try { recognition.start(); } catch(e){}
        }
      };

      recognitionRef.current = recognition;
    }
  }, []);

  const startLiveRecorder = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      } as any);
      liveStreamRef.current = stream;
      const rec = new MediaRecorder(stream);
      liveRecorderRef.current = rec;
      rec.ondataavailable = async (e) => {
        if (e.data && e.data.size > 0) {
          const now = Date.now();
          if (!isLiveModeRef.current) return;
          if (isSpeakingRef.current || isLoadingRef.current) return;
          if (liveRecorderRef.current && (liveRecorderRef.current as any).state === 'paused') return;
          if (now - (lastLiveSentRef.current || 0) < 1500) return;
          lastLiveSentRef.current = now;
          try {
            setIsLoading(true);
            isLoadingRef.current = true;
            const formData = new FormData();
            formData.append('file', e.data, 'chunk.webm');
            const res = await fetch('/api/stt', { method: 'POST', body: formData });
            const data = await res.json();
            if (data.text && data.text.trim()) {
              await sendMessageWithText(data.text.trim());
            } else {
              setIsLoading(false);
              isLoadingRef.current = false;
            }
          } catch (err) {
            console.error('Live STT Error:', err);
            setIsLoading(false);
            isLoadingRef.current = false;
          }
        }
      };
      rec.start(1500);
    } catch (err) {
      console.error('Live recorder init failed:', err);
      alert('Não foi possível acessar o microfone para live mode.');
    }
  };

  const stopLiveRecorder = () => {
    try {
      liveRecorderRef.current?.stop();
    } catch {}
    liveRecorderRef.current = null;
    if (liveStreamRef.current) {
      liveStreamRef.current.getTracks().forEach(t => t.stop());
      liveStreamRef.current = null;
    }
  };

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
    } else {
      // Inicializar AudioContext para garantir que o áudio funcione
      if (!audioQueue.current) audioQueue.current = new AudioQueue();
      audioQueue.current.init();
      await audioQueue.current.resume();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        } as any);
        const mediaRecorder = new MediaRecorder(stream);
        mediaRecorderRef.current = mediaRecorder;
        audioChunksRef.current = [];

        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) {
            audioChunksRef.current.push(e.data);
          }
        };

        mediaRecorder.onstop = async () => {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          stream.getTracks().forEach(track => track.stop());
          
          const formData = new FormData();
          formData.append('file', audioBlob);
          
          try {
            setIsLoading(true);
            isLoadingRef.current = true;
            const res = await fetch('/api/stt', {
              method: 'POST',
              body: formData
            });
            const data = await res.json();
            if (data.text) {
              sendMessageWithText(data.text);
            } else {
              setIsLoading(false);
              isLoadingRef.current = false;
            }
          } catch (err) {
            console.error('STT Error:', err);
            setIsLoading(false);
            isLoadingRef.current = false;
          }
        };

        mediaRecorder.start();
        setIsRecording(true);
      } catch (err) {
        console.error('Error accessing microphone:', err);
        alert('Não foi possível acessar o microfone.');
      }
    }
  };

  useEffect(() => {
    if (isLiveMode && !isLoading && !isSpeaking) {
      try { recognitionRef.current?.start(); } catch(e){}
    }
  }, [isLoading, isSpeaking, isLiveMode]);

  const toggleLiveMode = () => {
    if (isLiveMode) {
      setIsLiveMode(false);
      try { recognitionRef.current?.stop(); } catch(e){}
      stopLiveRecorder();
      if (audioQueue.current) {
        audioQueue.current.clear();
      }
      setIsSpeaking(false);
      setIsLoading(false);
      if (chatAbortRef.current) {
        try { chatAbortRef.current.abort(); } catch(e){}
        chatAbortRef.current = null;
      }
      if (lastAssistantIdRef.current) {
        const id = lastAssistantIdRef.current;
        setMessages(prev => prev.map(m => m.id === id ? { ...m, isStreaming: false } : m));
        lastAssistantIdRef.current = null;
      }
    } else {
      if (!audioQueue.current) audioQueue.current = new AudioQueue();
      audioQueue.current.init();
      audioQueue.current.resume().catch(() => {});
      
      startLiveRecorder();
      setIsLiveMode(true);
      try {
        if (recognitionRef.current) {
          recognitionRef.current.start();
        }
      } catch(e){
        /* noop */
      }
    }
  };

  const sendMessageWithText = async (text: string) => {
    if (!text.trim()) return;

    abortControllersRef.current.forEach(c => c.abort());
    abortControllersRef.current.clear();
    if (audioQueue.current) {
      audioQueue.current.clear();
    }
    document.querySelectorAll('.speaking-highlight').forEach(el => el.classList.remove('speaking-highlight'));

    setIsSending(true);
    setTimeout(() => setIsSending(false), 300);
    
    const newUserMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: text,
    };
    
    setMessages((prev) => [...prev, newUserMessage]);
    setIsLoading(true);

    const assistantMessageId = (Date.now() + 1).toString();
    
    setMessages((prev) => [
      ...prev, 
      { id: assistantMessageId, role: 'assistant', content: '', sentences: [], isStreaming: true }
    ]);

    audioQueue.current?.init();
    let textBuffer = '';

    try {
      const ctrl = new AbortController();
      chatAbortRef.current = ctrl;
      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: text }),
        signal: ctrl.signal
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to get response');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No reader available');
      }

      lastAssistantIdRef.current = assistantMessageId;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') {
              let finalSentences: Sentence[] = [];
              if (textBuffer.trim()) {
                const sId = ++globalSentenceIdRef.current;
                finalSentences.push({ id: sId, text: textBuffer });
                handleTTS(textBuffer.trim(), sId, assistantMessageId);
              } else if (textBuffer) {
                const sId = ++globalSentenceIdRef.current;
                finalSentences.push({ id: sId, text: textBuffer });
              }

              setMessages((prev) => 
                prev.map((msg) => 
                  msg.id === assistantMessageId ? { 
                    ...msg, 
                    sentences: [...(msg.sentences || []), ...finalSentences],
                    content: '',
                    isStreaming: false 
                  } : msg
                )
              );
              break;
            }
            
            try {
              const parsed = JSON.parse(data);
              if (parsed.chunk) {
                const chunkText = parsed.chunk;
                textBuffer += chunkText;
                
                let newSentences: Sentence[] = [];
                while (true) {
                  let boundaryIndex = -1;
                  const boundaries = ['.', '?', '!', '\n'];
                  for (let i = 0; i < textBuffer.length; i++) {
                    if (boundaries.includes(textBuffer[i])) {
                      boundaryIndex = i;
                      break;
                    }
                  }
                  
                  if (boundaryIndex !== -1) {
                    const sentenceText = textBuffer.slice(0, boundaryIndex + 1);
                    const trimmed = sentenceText.trim();
                    if (trimmed) {
                      const sId = ++globalSentenceIdRef.current;
                      newSentences.push({ id: sId, text: sentenceText });
                      handleTTS(trimmed, sId, assistantMessageId);
                    } else {
                      const sId = ++globalSentenceIdRef.current;
                      newSentences.push({ id: sId, text: sentenceText });
                    }
                    textBuffer = textBuffer.slice(boundaryIndex + 1);
                  } else {
                    break;
                  }
                }

                setMessages((prev) => 
                  prev.map((msg) => 
                    msg.id === assistantMessageId 
                      ? { 
                          ...msg, 
                          sentences: [...(msg.sentences || []), ...newSentences],
                          content: textBuffer 
                        } 
                      : msg
                  )
                );
              }
            } catch (e) {
              console.error('Error parsing stream chunk:', e);
            }
          }
        }
      }
    } catch (error: any) {
      console.error('Error sending message:', error);
      setMessages((prev) => 
        prev.map((msg) => 
          msg.id === assistantMessageId 
            ? { ...msg, content: `Erro de conexão: ${error.message}. Verifique sua chave de API.`, isStreaming: false } 
            : msg
        )
      );
    } finally {
      setIsLoading(false);
      chatAbortRef.current = null;
      lastAssistantIdRef.current = null;
    }
  };

  const sendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim()) return;
    const text = input;
    setInput('');
    await sendMessageWithText(text);
  };

  return (
    <div className="flex flex-col h-[100dvh] bg-jarvis-bg relative overflow-hidden">
      {/* Animated Background Orb */}
      <div ref={orbContainerRef} className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-30 flex items-center justify-center">
        <AIOrb state={isSpeaking ? 'speaking' : (isLoading ? 'thinking' : 'idle')} />
      </div>

      {/* Header */}
      <header className="fixed top-0 w-full bg-jarvis-panel/80 backdrop-blur-md border-b border-white/5 z-10">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative flex items-center justify-center w-10 h-10 rounded-full bg-jarvis-bg border border-jarvis-accent/30 shadow-[0_0_15px_rgba(0,240,255,0.2)]">
              <Cpu className="text-jarvis-accent" size={20} />
              <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-green-500 rounded-full border-2 border-jarvis-panel" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-widest uppercase">Jarvis</h1>
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                <p className="text-[10px] text-jarvis-accent uppercase tracking-wider font-medium">Sistema Online</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-4 text-xs text-gray-400 uppercase tracking-widest">
              <span>Gemini 2.5</span>
              <span className="w-1 h-1 rounded-full bg-gray-600" />
              <span>Google AI</span>
            </div>
          </div>
        </div>
      </header>

      {/* Chat Area */}
      <main className="flex-1 overflow-y-auto pt-24 pb-32 px-4 scroll-smooth z-0 relative">
        <div className="max-w-5xl mx-auto space-y-8">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-4 animate-fade-in-up ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
            >
              {msg.role === 'assistant' && (
                <>
                  <div className="w-8 h-8 rounded-full bg-jarvis-panel border border-jarvis-accent/30 flex items-center justify-center shrink-0 shadow-[0_0_10px_rgba(0,240,255,0.1)] mt-1">
                    <Cpu size={14} className="text-jarvis-accent" />
                  </div>
                  <div 
                    className="voice-indicator" 
                    style={{ display: isSpeaking && speakingMsgId === msg.id ? 'flex' : 'none' }}
                  >
                    <span></span><span></span><span></span>
                  </div>
                </>
              )}
              
              <div className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-4 shadow-lg ${
                msg.role === 'user' 
                  ? 'bg-jarvis-accent text-jarvis-bg rounded-tr-sm font-medium' 
                  : 'bg-jarvis-panel/80 backdrop-blur-sm text-jarvis-text border border-white/5 rounded-tl-sm'
              }`}>
                <p className="whitespace-pre-wrap leading-relaxed text-[15px]">
                  {msg.role === 'assistant' && msg.sentences ? (
                    <>
                      {msg.sentences.map(s => (
                        <span key={s.id} data-id={s.id} className="sentence">{s.text}</span>
                      ))}
                      {msg.content}
                    </>
                  ) : (
                    msg.content
                  )}
                  {msg.isStreaming && (
                    <span className="inline-block w-1.5 h-4 ml-1 bg-jarvis-accent animate-pulse align-middle" />
                  )}
                </p>
              </div>
            </div>
          ))}
          
          {isLoading && !messages.some(m => m.isStreaming) && (
            <div className="flex gap-4 flex-row animate-fade-in-up">
              <div className="w-8 h-8 rounded-full bg-jarvis-panel border border-jarvis-accent/30 flex items-center justify-center shrink-0 shadow-[0_0_10px_rgba(0,240,255,0.1)] mt-1">
                <Cpu size={14} className="text-jarvis-accent" />
              </div>
              <div className="bg-jarvis-panel/80 backdrop-blur-sm border border-white/5 rounded-2xl rounded-tl-sm p-4 flex items-center gap-2 shadow-lg h-[56px]">
                <div className="w-1.5 h-1.5 bg-jarvis-accent rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1.5 h-1.5 bg-jarvis-accent rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1.5 h-1.5 bg-jarvis-accent rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          )}
          <div ref={messagesEndRef} className="h-4" />
        </div>
      </main>

      {/* Input Area */}
      <footer className="fixed bottom-0 w-full bg-gradient-to-t from-jarvis-bg via-jarvis-bg to-transparent pt-10 pb-6 px-4 z-10">
        <div className="max-w-5xl mx-auto">
          <form onSubmit={sendMessage} className="relative flex items-center gap-2 sm:gap-3">
            <div className="relative flex-1 group">
              <div className="absolute inset-0 bg-jarvis-accent/20 rounded-full blur-md opacity-0 group-focus-within:opacity-100 transition-opacity duration-500" />
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Mensagem para Jarvis..."
                disabled={isLoading}
                className="relative w-full bg-jarvis-panel/90 backdrop-blur-md border border-white/10 rounded-full py-4 pl-6 pr-14 text-white placeholder-gray-500 focus:outline-none focus:border-jarvis-accent/50 focus:ring-1 focus:ring-jarvis-accent/50 disabled:opacity-50 transition-all shadow-lg text-[15px]"
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className={`absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-jarvis-accent flex items-center justify-center text-jarvis-bg hover:bg-jarvis-accent-hover disabled:opacity-50 disabled:hover:bg-jarvis-accent transition-all ${isSending ? 'animate-send-click' : ''}`}
              >
                <Send size={18} className="ml-0.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={toggleRecording}
              className={`w-12 h-12 sm:w-14 sm:h-14 shrink-0 rounded-full bg-jarvis-panel/90 backdrop-blur-md border border-white/10 flex items-center justify-center transition-all shadow-lg ${isRecording ? 'text-red-400 hover:text-red-300 hover:border-red-400/30 animate-pulse' : 'text-white hover:text-white/80 hover:border-white/30'}`}
              title={isRecording ? "Parar Gravação" : "Entrada de Voz"}
            >
              <Mic size={22} />
            </button>
            
            <button
              type="button"
              onClick={toggleLiveMode}
              className={`w-12 h-12 sm:w-14 sm:h-14 shrink-0 rounded-full bg-jarvis-panel/90 backdrop-blur-md border flex items-center justify-center transition-all shadow-lg ${isLiveMode ? 'text-green-500 hover:text-green-400 border-green-500/50 shadow-[0_0_15px_rgba(34,197,94,0.3)] animate-pulse' : 'text-white hover:text-white/80 hover:border-white/30 border-white/10'}`}
              title={isLiveMode ? "Desativar Conversa por Voz" : "Conversa por Voz"}
            >
              <AudioLines size={22} />
            </button>
            
            <button
              type="button"
              onClick={() => setIsMuted(!isMuted)}
              className={`w-12 h-12 sm:w-14 sm:h-14 shrink-0 rounded-full bg-jarvis-panel/90 backdrop-blur-md border border-white/10 flex items-center justify-center transition-all shadow-lg ${isMuted ? 'text-red-400 hover:text-red-300 hover:border-red-400/30' : 'text-white hover:text-white/80 hover:border-white/30'}`}
              title={isMuted ? "Ativar Voz" : "Desativar Voz"}
            >
              {isMuted ? <VolumeX size={22} /> : <Volume2 size={22} />}
            </button>
          </form>
          <p className="text-center text-[11px] text-gray-500 mt-4 uppercase tracking-widest">
            Jarvis AI System • Respostas geradas por IA podem conter imprecisões
          </p>
        </div>
      </footer>
    </div>
  );
}
