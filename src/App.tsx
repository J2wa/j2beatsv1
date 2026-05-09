/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect } from "react";
import { 
  Upload, 
  Music, 
  FileAudio, 
  Settings, 
  Play, 
  Pause,
  Activity, 
  CheckCircle2, 
  AlertCircle,
  Copy,
  Download,
  Trash2,
  ChevronRight,
  Volume2,
  VolumeX
} from "lucide-react";
import { animate, motion, AnimatePresence } from "motion/react";
import ReactMarkdown from "react-markdown";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { annotateAudio, refineAnnotation } from "./services/geminiService";

/** Utility for Tailwind class merging */
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [sections, setSections] = useState<any[]>([]);
  const [activeSegment, setActiveSegment] = useState<{ start: number; end: number | null; index: number } | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isSimplified, setIsSimplified] = useState(false);
  const [isSimplifiedSegmentation, setIsSimplifiedSegmentation] = useState(false);
  const [isHighAccuracy, setIsHighAccuracy] = useState(false);
  const [isInstrumental, setIsInstrumental] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [globalMetadata, setGlobalMetadata] = useState<{
    tempo?: string;
    key?: string;
    setting?: string;
    harmony?: string;
    chords?: string;
    rhythm?: string;
    genre?: string;
    dominantInstruments?: string;
    playingStyle?: string;
    wowFactor?: string;
    emotion?: string;
    mix?: string;
    fidelity?: string;
    vocal?: string;
    lyrics?: string;
  }>({});
  const [credits, setCredits] = useState<number>(() => {
    const saved = localStorage.getItem('j2_credits_v2');
    if (saved !== null) return parseInt(saved, 10);
    
    // Check old credits to potentially migrate, or just start at 1000
    const oldSaved = localStorage.getItem('j2_credits');
    const oldAmount = oldSaved !== null ? parseInt(oldSaved, 10) : 100;
    return oldAmount > 1000 ? oldAmount : 1000;
  });

  useEffect(() => {
    localStorage.setItem('j2_credits_v2', credits.toString());
  }, [credits]);
  
  const GENERATE_COST = 10;
  const REFINE_COST = 5;
  
  const [userFeedback, setUserFeedback] = useState("");
  const [isRefining, setIsRefining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const parseSections = (text: string) => {
    const sectionBlocks = text.split(/Timeline Sections/i)[1]?.split(/Global Analysis/i)[0] || text;
    const items = sectionBlocks.split(/^(?:-\s*)?(?:\*\*)?Start Time:?(?:\*\*)?\s*/im).filter(s => s.trim());
    
    // Helper to safely extract a field that might span multiple lines until the next common field header
    const extractSectionField = (str: string, fieldName: string) => {
      const regex = new RegExp(`(?:\\*\\*)?${fieldName}:?(?:\\*\\*)?\\s*([\\s\\S]*?)(?=\\n\\s*(?:-\\s*)?(?:\\*\\*)?(?:Section Type|Narrative Description|Instruments|Vibe Tags|Melody|Tempo|Key)[\\s:]|$)`, 'i');
      const match = str.match(regex);
      return match ? match[1].replace(/^\*\*|\*\*$/g, "").trim() : "";
    };

    const parsed = items.map((item, index) => {
      const timeMatch = item.match(/\[?(\d{1,2}:\d{2})\]?/);
      let instruments = extractSectionField(item, "Instruments");
      
      const type = extractSectionField(item, "Section Type") || "Unknown";
      const description = extractSectionField(item, "Narrative Description") || extractSectionField(item, "Description");
      const vibe = extractSectionField(item, "Vibe Tags") || extractSectionField(item, "Vibe");
      const melody = extractSectionField(item, "Melody");
      
      // Heuristic for uncertainty: search for question marks or specific keywords
      const isUnsure = instruments.includes('?') || 
                       /likely|possibly|maybe|unsure|uncertain/i.test(instruments) ||
                       /likely|possibly|maybe|unsure|uncertain/i.test(description);

      return {
        startTime: timeMatch ? timeMatch[1] : "00:00",
        type,
        description,
        instruments,
        vibe,
        melody,
        isUnsure,
        fullText: item
      };
    });

    const globalBlock = text.split(/Global Analysis/i)[1] || text;
    const extractGlobal = (key: string) => {
      const escapedKey = key.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
      const match = globalBlock.match(new RegExp(`(?:\\*\\*)?\\s*${escapedKey}[^:]*(?:\\*\\*)?:\\s*(?:\\*\\*)?\\s*(.*)`, "i"));
      let val = match?.[1]?.trim() || "";
      val = val.replace(/^\*\*|\*\*$/g, "").trim();
      return val;
    };

    setGlobalMetadata({
      tempo: extractGlobal("Tempo"), // Note: also matches Tempo for whole music
      key: extractGlobal("Key"), // Note: also matches Key for whole music
      setting: extractGlobal("Setting"),
      harmony: extractGlobal("Harmony"),
      chords: extractGlobal("Chords"),
      rhythm: extractGlobal("Rhythm & Groove"),
      genre: extractGlobal("Genre / Era / Scene"),
      dominantInstruments: extractGlobal("Dominant Instruments"),
      playingStyle: extractGlobal("Playing Style"),
      wowFactor: extractGlobal("Wow Factor"),
      emotion: extractGlobal("Emotion & Vibe"),
      mix: extractGlobal("Mix & Production"),
      fidelity: extractGlobal("Sonic Fidelity"),
      vocal: extractGlobal("Vocal Expression"),
      lyrics: extractGlobal("Lyrical Evocation")
    });

    setSections(parsed);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelection(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelection = (selectedFile: File) => {
    if (selectedFile.type.startsWith("audio/") || selectedFile.name.endsWith(".mp3") || selectedFile.name.endsWith(".wav")) {
      setFile(selectedFile);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl(URL.createObjectURL(selectedFile));
      setResult(null);
      setSections([]);
      setError(null);
    } else {
      setError("Please upload a valid audio file (MP3, WAV, etc.)");
    }
  };

  const handleProcess = async () => {
    if (!file) return;
    if (credits < GENERATE_COST) {
      setError("Insufficient credits. You need 10 credits for a new generation.");
      return;
    }
    
    setIsProcessing(true);
    setIsEditing(false);
    setUserFeedback("");
    setError(null);
    try {
      const annotation = await annotateAudio(file, isSimplified, isSimplifiedSegmentation, isHighAccuracy, isInstrumental);
      setCredits(prev => prev - GENERATE_COST);
      setResult(annotation);
      parseSections(annotation);
    } catch (err) {
      console.error(err);
      setError("Analysis failed. Please check your API key and try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRefine = async () => {
    if (!file || !result || !userFeedback.trim()) return;
    if (credits < REFINE_COST) {
      setError("Insufficient credits. You need 5 credits for refinement.");
      return;
    }
    
    setIsRefining(true);
    setError(null);
    try {
      const refinedAnnotation = await refineAnnotation(file, result, userFeedback, isSimplified, isSimplifiedSegmentation, isHighAccuracy, isInstrumental);
      setCredits(prev => prev - REFINE_COST);
      setResult(refinedAnnotation);
      parseSections(refinedAnnotation);
      setUserFeedback("");
    } catch (err) {
      console.error(err);
      setError("Refinement failed. Please try again.");
    } finally {
      setIsRefining(false);
    }
  };

  const copyToClipboard = (text: string) => {
    if (text) {
      navigator.clipboard.writeText(text);
    }
  };

  const CopyBadge = ({ text, label, className }: { text: string; label: string; className?: string }) => {
    const [copied, setCopied] = useState(false);
    
    const handleCopy = (e: React.MouseEvent) => {
      e.stopPropagation();
      copyToClipboard(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    };

    return (
      <button 
        onClick={handleCopy}
        className={cn(
          "flex items-center gap-1.5 px-2 py-0.5 rounded text-[8px] font-bold uppercase tracking-widest transition-all",
          copied 
            ? "bg-green-500/20 text-green-500 border border-green-500/30" 
            : "bg-white/5 text-dim border border-white/5 hover:border-accent/40 hover:text-accent",
          className
        )}
      >
        {copied ? <CheckCircle2 className="w-2 h-2" /> : <Copy className="w-2 h-2" />}
        {label}
      </button>
    );
  };

  const reset = () => {
    setFile(null);
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setResult(null);
    setSections([]);
    setError(null);
    setIsProcessing(false);
  };

  const parseTimeToSeconds = (timeStr: string): number => {
    const parts = timeStr.replace(/[\[\]]/g, '').split(':');
    if (parts.length === 2) {
      return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    }
    return 0;
  };

  const seekAndPlaySegment = (index: number) => {
    if (audioRef.current) {
      const currentSection = sections[index];
      const nextSection = sections[index + 1];
      
      const start = parseTimeToSeconds(currentSection.startTime);
      const end = nextSection ? parseTimeToSeconds(nextSection.startTime) : null;
      
      // If we are already playing this segment, toggle pause
      if (activeSegment?.index === index && !audioRef.current.paused) {
        audioRef.current.pause();
      } else {
        audioRef.current.currentTime = start;
        setActiveSegment({ start, end, index });
        audioRef.current.play();
      }
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
      if (activeSegment && activeSegment.end !== null) {
        if (audioRef.current.currentTime >= activeSegment.end) {
          audioRef.current.pause();
          setActiveSegment(null);
        }
      }
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration);
    }
  };

  const togglePlay = () => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        audioRef.current.play();
      }
    }
  };

  const handleProgressBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (audioRef.current && duration) {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const percentage = Math.max(0, Math.min(1, x / rect.width));
      audioRef.current.currentTime = percentage * duration;
    }
  };

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  const toggleMute = () => {
    setVolume(v => v === 0 ? 1 : 0);
  };

  const WaveformVisualizer = ({ active = false }: { active?: boolean }) => {
    return (
      <div className="flex items-center gap-[2px] h-6 px-2 overflow-hidden">
        {Array.from({ length: 48 }).map((_, i) => {
          const height = 20 + Math.sin(i * 0.5) * 15 + Math.random() * 10;
          return (
            <motion.div
              key={i}
              className={cn(
                "w-[2px] rounded-full",
                active ? "bg-accent" : "bg-dim/30",
                i / 48 < currentTime / duration ? "bg-accent" : ""
              )}
              animate={active ? {
                height: [height * 0.6, height, height * 0.4, height * 0.8],
              } : { height }}
              transition={active ? {
                duration: 0.8 + Math.random() * 0.5,
                repeat: Infinity,
                ease: "easeInOut",
              } : { duration: 0 }}
            />
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen p-4 md:p-8 flex flex-col items-center max-w-6xl mx-auto bg-bg-main selection:bg-accent/20">
      {/* Header */}
      <header className="w-full flex justify-between items-center mb-12 border-b border-border-dim pb-6">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 bg-accent rounded flex items-center justify-center">
            <div className="w-5 h-5 bg-bg-main rounded-sm flex items-center justify-center">
              <Music className="text-accent w-3 h-3" />
            </div>
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white">
              J2 <span className="text-accent">Beats</span>
            </h1>
            <p className="text-[10px] text-dim uppercase tracking-[0.2em] font-medium">
              music annotation v1.0
            </p>
          </div>
        </div>
        <div className="flex gap-4 md:gap-8 items-center">
          {sections.length > 0 && (
            <div className="flex items-center gap-2 px-3 py-1 rounded bg-accent/10 border border-accent/20">
              <span className="text-[10px] font-bold text-accent uppercase tracking-widest">{sections.length} Segments</span>
            </div>
          )}
          <div className="hidden md:flex gap-8 items-center">
            <div className="flex gap-6 text-[11px] font-medium uppercase tracking-widest text-secondary items-center">
              <span className="text-white border-b-2 border-accent pb-1">Project</span>
              <span className="hover:text-accent cursor-pointer transition-colors">Guidelines</span>
              <span className="hover:text-accent cursor-pointer transition-colors">Archive</span>
              <div className="bg-accent/10 border border-accent/20 px-3 py-1.5 rounded-full flex items-center gap-2 ml-4">
                 <span className="text-accent font-bold text-xs">{credits}</span>
                 <span className="text-[9px] text-dim">CR</span>
              </div>
            </div>
            <div className="h-6 w-[1px] bg-border-dim" />
            <div className="flex flex-col items-end">
              <span className="text-[9px] text-dim uppercase font-bold tracking-tighter">Status</span>
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
                <span className="text-[10px] text-accent mono text-white/60">READY</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="w-full grid lg:grid-cols-[320px_1fr] gap-8">
        {/* Left Control Panel */}
        <section className="space-y-6">
          <div className="hardware-card p-6 rounded-lg bg-bg-panel shadow-2xl">
            <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-secondary mb-5 flex items-center gap-2">
              <Settings className="w-3 h-3 text-accent" /> Ingestion Control
            </h2>
            
            <div 
              className={cn(
                "border border-border-dim rounded-md p-8 flex flex-col items-center justify-center transition-all cursor-pointer bg-bg-main/50 group",
                dragActive ? "border-accent bg-accent/5" : "hover:border-accent/40",
                file ? "border-accent/30 bg-accent/5" : ""
              )}
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <input 
                ref={fileInputRef}
                type="file" 
                className="hidden" 
                accept="audio/*"
                onChange={(e) => e.target.files?.[0] && handleFileSelection(e.target.files[0])}
              />
              
              {file ? (
                <div className="flex flex-col items-center text-center">
                  <FileAudio className={cn("w-12 h-12 mb-3 text-accent transition-transform duration-500", isProcessing && "scale-110")} />
                  <span className="text-xs font-semibold text-white truncate max-w-[180px]">
                    {file.name}
                  </span>
                  <span className="text-[9px] text-dim mono mt-1">
                    {(file.size / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center text-center">
                  <Upload className="w-8 h-8 mb-4 text-dim group-hover:text-accent/50 transition-colors" />
                  <span className="text-[10px] text-secondary font-bold tracking-widest uppercase">Select Track</span>
                  <p className="text-[9px] text-dim uppercase mt-1">MP3 / WAV / AIFF</p>
                </div>
              )}
            </div>

            <div className="space-y-3 pt-6">
              <button 
                disabled={!file || isProcessing}
                onClick={handleProcess}
                className={cn(
                  "w-full py-4 px-6 rounded-sm text-[11px] font-bold tracking-[0.15em] uppercase flex items-center justify-between transition-all",
                  file && !isProcessing 
                    ? "bg-accent text-bg-main hover:bg-[#d8b98e] active:scale-[0.98]" 
                    : "bg-white/5 text-dim cursor-not-allowed border border-white/5"
                )}
              >
                {isProcessing ? (
                  <div className="flex flex-col items-center gap-1 mx-auto">
                    <div className="flex items-center gap-3">
                      <Activity className="w-4 h-4 animate-spin" />
                      Processing...
                    </div>
                    <span className="text-[9px] text-accent/70 normal-case tracking-normal">Estimated time: ~45-60s</span>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3">
                      <Play className={cn("w-3.5 h-3.5 fill-current", !file && "opacity-20")} />
                      {result ? "Re-generate Analysis" : "Generate Annotation"}
                    </div>
                    {file && <span className="text-[9px] bg-black/20 px-2 py-0.5 rounded opacity-80">{GENERATE_COST} CR</span>}
                  </>
                )}
              </button>
              
              {file && !isProcessing && (
                <button 
                  onClick={reset}
                  className="w-full py-2 px-6 text-[9px] font-bold text-dim hover:text-white transition-colors flex items-center justify-center gap-1.5 uppercase tracking-widest mt-2"
                >
                  <Trash2 className="w-3 h-3" /> Eject File
                </button>
              )}

              <div className="pt-4 border-t border-white/5 mt-4 space-y-3">
                <div className="flex flex-col gap-1">
                  <h4 className="text-[9px] font-bold uppercase tracking-[0.2em] text-accent/70">Analysis Tone & Depth</h4>
                </div>
                
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button 
                      onClick={() => setIsSimplified(!isSimplified)}
                      className={cn(
                        "py-2 px-2 rounded text-[8px] font-black uppercase tracking-[0.1em] transition-all flex items-center justify-center gap-1.5 border",
                        isSimplified 
                          ? "bg-accent/10 text-accent border-accent/50 shadow-[0_0_10px_rgba(215,183,139,0.1)]" 
                          : "bg-white/5 border-white/5 text-dim hover:text-white"
                      )}
                    >
                      {isSimplified && <CheckCircle2 className="w-2.5 h-2.5" />}
                      Simplified
                    </button>

                    <button 
                      onClick={() => {
                        const nextState = !isSimplifiedSegmentation;
                        setIsSimplifiedSegmentation(nextState);
                        if (nextState) setIsHighAccuracy(false);
                      }}
                      className={cn(
                        "py-2 px-2 rounded text-[8px] font-black uppercase tracking-[0.1em] transition-all flex items-center justify-center gap-1.5 border",
                        isSimplifiedSegmentation 
                          ? "bg-accent/10 text-accent border-accent/50 shadow-[0_0_10px_rgba(215,183,139,0.1)]" 
                          : "bg-white/5 border-white/5 text-dim hover:text-white"
                      )}
                    >
                      {isSimplifiedSegmentation && <CheckCircle2 className="w-2.5 h-2.5" />}
                      Macro
                    </button>

                    <button 
                      onClick={() => {
                        const nextState = !isHighAccuracy;
                        setIsHighAccuracy(nextState);
                        if (nextState) setIsSimplifiedSegmentation(false);
                      }}
                      className={cn(
                        "py-2 px-2 rounded text-[8px] font-black uppercase tracking-[0.1em] transition-all flex items-center justify-center gap-1.5 border",
                        isHighAccuracy 
                          ? "bg-blue-600/10 text-blue-400 border-blue-500/50 shadow-[0_0_10px_rgba(37,99,235,0.1)]" 
                          : "bg-white/5 border-white/5 text-dim hover:text-white"
                      )}
                    >
                      {isHighAccuracy && <CheckCircle2 className="w-2.5 h-2.5" />}
                      High Acc
                    </button>

                    <button 
                      onClick={() => setIsInstrumental(!isInstrumental)}
                      className={cn(
                        "py-2 px-2 rounded text-[8px] font-black uppercase tracking-[0.1em] transition-all flex items-center justify-center gap-1.5 border",
                        isInstrumental 
                          ? "bg-emerald-600/10 text-emerald-400 border-emerald-500/50 shadow-[0_0_10px_rgba(16,185,129,0.1)]" 
                          : "bg-white/5 border-white/5 text-dim hover:text-white"
                      )}
                    >
                      {isInstrumental && <CheckCircle2 className="w-2.5 h-2.5" />}
                      Instrumental
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="hardware-card p-6 rounded-lg bg-bg-panel/50">
             <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-secondary mb-5">
              Processing Matrix
            </h2>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-[9px] mono uppercase tracking-wider">
                  <span className="text-dim">Analysis Depth</span>
                  <span className="text-accent">Exhaustive</span>
                </div>
                <div className="w-full h-1 bg-border-dim rounded-full overflow-hidden">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: "94%" }}
                    className="h-full bg-accent"
                  />
                </div>
              </div>
              <div className="flex justify-between items-center text-[9px] mono uppercase">
                <span className="text-dim">Latency Target</span>
                <span className="text-white/60">1.00 - 3.00m</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Output Area */}
        <section className="flex flex-col">
          <div className="hardware-card rounded-lg flex-1 flex flex-col min-h-[640px] overflow-hidden bg-bg-panel shadow-2xl">
            <div className="border-b border-border-dim px-6 py-4 flex justify-between items-center bg-bg-card/30">
              <div className="flex items-center gap-4">
                <div className={cn(
                  "w-1.5 h-1.5 rounded-full shadow-[0_0_8px_currentColor]",
                  isProcessing ? "text-accent animate-pulse" : result ? "text-green-500" : "text-dim"
                )} />
                <h3 className="text-[11px] font-bold tracking-[0.25em] uppercase text-secondary">
                  {isProcessing ? "Engine Active" : result ? "Transcription Finalized" : "Terminal Idle"}
                </h3>
              </div>
              
              {result && (
                <div className="flex gap-4">
                  <button 
                    onClick={() => setIsEditing(!isEditing)}
                    className={cn(
                      "flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest transition-colors",
                      isEditing ? "text-accent" : "text-dim hover:text-accent"
                    )}
                  >
                    {isEditing ? "Save Session" : "Review & Edit"}
                  </button>
                  <button 
                    onClick={() => copyToClipboard(result || "")}
                    className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-dim hover:text-accent transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy Raw
                  </button>
                  <button 
                    className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-dim hover:text-accent transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" /> Export
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-10 relative bg-[#0c0c0c]">
              <AnimatePresence mode="wait">
                {isProcessing ? (
                  <motion.div 
                    initial={{ opacity: 0 }} 
                    animate={{ opacity: 1 }} 
                    exit={{ opacity: 0 }}
                    className="h-full flex flex-col items-center justify-center space-y-8"
                  >
                    <div className="relative group">
                      <div className="w-20 h-20 border border-border-dim rounded-full flex items-center justify-center bg-bg-main">
                        <Activity className="w-10 h-10 text-accent animate-pulse" />
                      </div>
                      <div className="absolute inset-[-4px] border border-accent/20 rounded-full animate-[spin_4s_linear_infinite]" />
                      <div className="absolute inset-[-8px] border border-accent/5 rounded-full animate-[spin_8s_linear_infinite_reverse]" />
                    </div>
                    <div className="text-center space-y-3">
                      <p className="mono text-[11px] text-accent tracking-[0.3em] uppercase">Structural Parsing In Progress</p>
                      <p className="text-[9px] text-dim uppercase tracking-[0.4em] font-medium">Deconstructing Spectral data</p>
                    </div>
                  </motion.div>
                ) : error ? (
                  <motion.div 
                    initial={{ opacity: 0 }} 
                    animate={{ opacity: 1 }}
                    className="h-full flex flex-col items-center justify-center space-y-4"
                  >
                    <AlertCircle className="w-8 h-8 text-red-500/80 mb-2" />
                    <p className="text-[11px] uppercase tracking-widest text-red-400 font-bold">{error}</p>
                    <button onClick={() => setError(null)} className="text-[9px] uppercase tracking-[0.2em] text-red-400/60 hover:text-red-400 underline underline-offset-4 mt-4">Dismiss</button>
                  </motion.div>
                ) : result ? (
                  isEditing ? (
                    <motion.div 
                      initial={{ opacity: 0 }} 
                      animate={{ opacity: 1 }}
                      key="editing"
                      className="h-full"
                    >
                      <textarea 
                        value={result}
                        onChange={(e) => setResult(e.target.value)}
                        className="w-full h-full bg-transparent text-white/80 p-0 focus:outline-none mono text-sm resize-none"
                        spellCheck={false}
                      />
                    </motion.div>
                  ) : (
                    <motion.div 
                      initial={{ opacity: 0 }} 
                      animate={{ opacity: 1 }}
                      key="result"
                      className="space-y-12 max-w-4xl mx-auto pb-32"
                    >
                      {/* Feedback Section */}
                      <section className="bg-bg-panel/80 border border-white/5 rounded-lg p-6 mb-8 mt-2 shadow-inner">
                        <div className="flex justify-between items-center mb-4">
                          <h4 className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent flex items-center gap-2">
                             Correction Input Matrix
                          </h4>
                          <span className="text-[9px] text-dim uppercase">Alpha v1.0 Refiner</span>
                        </div>
                        <div className="relative">
                          <textarea 
                            value={userFeedback}
                            onChange={(e) => setUserFeedback(e.target.value)}
                            placeholder="Describe any inaccuracies in instrumentation, segmentation, or vocal gender (e.g., 'The section at 1:15 is actually a bridge, and the vocal is female'...)"
                            className="w-full bg-bg-main/50 border border-white/5 rounded p-4 text-xs text-white/70 focus:outline-none focus:border-accent/30 min-h-[80px] resize-none"
                            disabled={isRefining}
                          />
                          <div className="absolute bottom-3 right-3">
                            <button 
                              onClick={handleRefine}
                              disabled={!userFeedback.trim() || isRefining}
                              className={cn(
                                "py-2 px-4 rounded text-[9px] font-bold uppercase tracking-widest transition-all h-8 flex items-center gap-2",
                                userFeedback.trim() && !isRefining
                                  ? "bg-accent/20 text-accent hover:bg-accent hover:text-bg-main"
                                  : "bg-white/5 text-dim cursor-not-allowed"
                              )}
                            >
                              {isRefining ? (
                                <Activity className="w-3 h-3 animate-spin" />
                              ) : (
                                <>Apply Correction <span className={cn("px-1.5 py-0.5 rounded ml-1", userFeedback.trim() && !isRefining ? "bg-bg-main/20" : "bg-black/20")}>{REFINE_COST} CR</span></>
                              )}
                            </button>
                          </div>
                        </div>
                        <p className="text-[8px] text-dim uppercase mt-3 tracking-widest text-center opacity-40">System will re-process spectral data with provided context</p>
                      </section>

                      {/* Global Analysis Matrix */}
                      <div className="pt-8 space-y-8">
                        <div className="flex justify-between items-end border-b border-white/5 pb-2">
                          <h2 className="text-xs uppercase tracking-[0.3em] text-accent font-bold mb-0">Global Musical Matrix</h2>
                          <CopyBadge text={JSON.stringify(globalMetadata, null, 2)} label="Export Metadata JSON" />
                        </div>

                        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                           {[
                             { label: "Tempo", value: globalMetadata.tempo, id: "tempo" },
                             { label: "Setting", value: globalMetadata.setting, id: "setting" },
                             { label: "Harmony", value: globalMetadata.harmony, id: "harmony" },
                             { label: "Chords", value: globalMetadata.chords, id: "chords" },
                             { label: "Rhythm & Groove", value: globalMetadata.rhythm, id: "rhythm" },
                             { label: "Genre / Era / Scene", value: globalMetadata.genre, id: "genre" },
                             { label: "Dominant Instruments", value: globalMetadata.dominantInstruments, id: "dominantInstruments" },
                             { label: "Playing Style", value: globalMetadata.playingStyle, id: "playingStyle" },
                             { label: "Wow Factor", value: globalMetadata.wowFactor, id: "wowFactor" },
                             { label: "Emotion & Vibe", value: globalMetadata.emotion, id: "emotion" },
                             { label: "Mix & Production", value: globalMetadata.mix, id: "mix" },
                             { label: "Sonic Fidelity", value: globalMetadata.fidelity, id: "fidelity" },
                             { label: "Vocal Expression", value: globalMetadata.vocal, id: "vocal" },
                             { label: "Lyrical Evocation", value: globalMetadata.lyrics, id: "lyrics" },
                             { label: "Musical Key", value: globalMetadata.key, id: "key" },
                           ].map((item) => item.value && (
                             <div key={item.id} className="bg-bg-panel/40 border border-white/5 rounded-lg p-5 flex flex-col gap-3 group/item shadow-inner">
                               <div className="flex justify-between items-center mb-1">
                                 <div className="flex items-center gap-3">
                                   <CopyBadge 
                                      text={item.id === 'dominantInstruments' || item.id === 'instruments' ? (item.value.endsWith(',') ? item.value : `${item.value},`) : item.value} 
                                      label="Copy" 
                                      className="bg-accent/10 border-accent/20 text-accent hover:bg-accent hover:text-bg-main"
                                   />
                                   <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-dim">{item.label}</span>
                                 </div>
                               </div>
                               <p className="text-xs text-white/80 font-medium leading-relaxed">{item.value}</p>
                             </div>
                           ))}
                        </div>
                      </div>

                      {/* Sections List */}
                      {sections.length > 0 && (
                        <div className="space-y-4">
                          <div className="flex justify-between items-end mb-6 border-b border-white/5 pb-2">
                             <h2 className="text-xs uppercase tracking-[0.3em] text-accent font-bold mb-0 flex items-center gap-4">
                              Timeline Segmentation
                            </h2>
                            <div className="flex gap-4 items-center">
                               <CopyBadge text={sections.map(s => `[${s.startTime}] ${s.type}: ${s.description}`).join('\n')} label="Copy All Segments" />
                               <span className="text-[10px] font-mono text-dim uppercase tracking-widest">{sections.length} TOTAL SEGMENTS DETECTED</span>
                            </div>
                          </div>
                          <div className="grid gap-3">
                            {sections.map((section, idx) => (
                              <motion.div 
                                key={idx}
                                initial={{ opacity: 0, x: -10 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: idx * 0.05 }}
                                className="group relative hardware-card rounded-lg bg-bg-card/40 border border-white/5 hover:border-accent/40 transition-all p-5 flex gap-6"
                              >
                                <div className="flex flex-col items-center gap-2">
                                  <span className="mono text-[11px] text-accent font-bold mb-1">{section.startTime}</span>
                                  <button 
                                    onClick={() => seekAndPlaySegment(idx)}
                                    className={cn(
                                      "w-10 h-10 rounded-full flex items-center justify-center transition-all group-hover:scale-110 active:scale-95",
                                      activeSegment?.index === idx && isPlaying 
                                        ? "bg-accent text-bg-main" 
                                        : "bg-accent/10 text-accent hover:bg-accent hover:text-bg-main"
                                    )}
                                  >
                                    {activeSegment?.index === idx && isPlaying ? (
                                      <Pause size={14} fill="currentColor" />
                                    ) : (
                                      <Play size={14} fill="currentColor" />
                                    )}
                                  </button>
                                </div>
                                <div className="flex-1 space-y-2">
                                  <div className="flex justify-between items-start">
                                    <div className="flex items-center gap-3">
                                      <h4 className="text-sm font-bold text-white uppercase tracking-wider">{section.type}</h4>
                                      {section.isUnsure && (
                                        <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-500 text-[9px] font-bold uppercase tracking-widest animate-pulse">
                                          <AlertCircle className="w-2.5 h-2.5" /> Identity uncertain
                                        </div>
                                      )}
                                    </div>
                                    {section.vibe && (
                                      <span className="text-[10px] px-2 py-0.5 rounded bg-accent/10 text-accent/80 border border-accent/20">
                                        {section.vibe}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-white/70 leading-relaxed font-medium">
                                    {section.description}
                                  </p>
                                  {section.melody && (
                                    <div className="bg-white/[0.03] p-3 rounded border-l-2 border-accent/20 relative group/melody">
                                      <p className="text-[10px] uppercase text-accent/60 font-bold mb-1 tracking-wider">Melodic Motif</p>
                                      <p className="text-[11px] text-white/60 italic">{section.melody}</p>
                                    </div>
                                  )}
                                  <div className="pt-2 flex flex-wrap gap-2 items-center">
                                    {section.instruments.split(',').filter((inst: string) => inst.trim()).map((inst: string, i: number) => {
                                      return (
                                        <div key={i} className="flex items-center gap-1">
                                          <span className="text-[9px] text-dim uppercase tracking-tighter border border-white/5 px-1.5 py-0.5 rounded bg-white/[0.02]">
                                            {inst.trim()}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>

                                  <div className="pt-3 mt-3 border-t border-white/5 flex flex-wrap gap-2 items-center">
                                    <span className="text-[9px] uppercase tracking-widest text-white/30 font-bold mr-1">Copy:</span>
                                    <CopyBadge text={section.startTime} label="Time" />
                                    <CopyBadge text={section.description} label="Desc" />
                                    <CopyBadge 
                                      text={section.instruments.endsWith(',') ? section.instruments : `${section.instruments}${section.instruments ? ',' : ''}`} 
                                      label="Inst" 
                                    />
                                    {section.vibe && <CopyBadge text={section.vibe} label="Vibe" />}
                                    {section.melody && <CopyBadge text={section.melody} label="Melody" />}
                                  </div>
                                </div>
                              </motion.div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Raw Markdown Output */}
                      <div className="pt-12 border-t border-border-dim">
                        <div className="flex justify-between items-center mb-6">
                           <h2 className="text-xs uppercase tracking-[0.3em] text-accent font-bold">Raw Annotation Feed</h2>
                           <CopyBadge text={result} label="Copy Entire Analysis" />
                        </div>
                        <div className="markdown-body">
                          <ReactMarkdown>
                            {result}
                          </ReactMarkdown>
                        </div>
                      </div>
                    </motion.div>
                  )
                ) : error ? (
                  <motion.div 
                    initial={{ opacity: 0 }} 
                    animate={{ opacity: 1 }}
                    className="h-full flex flex-col items-center justify-center space-y-4"
                  >
                    <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center text-red-500">
                      <AlertCircle className="w-6 h-6" />
                    </div>
                    <p className="mono text-[10px] uppercase tracking-widest text-red-400">{error}</p>
                  </motion.div>
                ) : (
                  <motion.div 
                    initial={{ opacity: 0 }} 
                    animate={{ opacity: 1 }}
                    className="h-full flex flex-col items-center justify-center space-y-6 text-dim"
                  >
                    <div className="w-20 h-20 border border-dashed border-border-dim rounded-full flex items-center justify-center">
                      <FileAudio className="w-8 h-8 opacity-20" />
                    </div>
                    <div className="text-center space-y-2">
                      <p className="text-[10px] font-bold tracking-[0.4em] uppercase text-[#333]">Matrix Standby</p>
                      <p className="text-[9px] uppercase tracking-[0.2em] opacity-40">Awaiting audio stream for workshop analysis</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {result && (
              <div className="px-6 py-3 bg-bg-card/50 border-t border-border-dim flex justify-between items-center">
                 <div className="flex items-center gap-3 text-[9px] font-bold uppercase tracking-widest text-dim">
                  <div className="flex gap-1">
                    <CheckCircle2 className="w-3 h-3 text-accent" />
                  </div>
                  System Consensus: Verified
                </div>
                {audioUrl && (
                  <div className="flex-1 px-8 max-w-md hidden md:block">
                    <WaveformVisualizer active={isPlaying} />
                  </div>
                )}
                <div className="flex items-center gap-4 text-[9px] mono text-[#444] uppercase tracking-tighter">
                  <span>
                    {Math.floor(currentTime / 60)}:{Math.floor(currentTime % 60).toString().padStart(2, '0')} / {Math.floor(duration / 60)}:{Math.floor(duration % 60).toString().padStart(2, '0')}
                  </span>
                  <span>SMPTE: OK</span>
                  <span>BITRATE: 320KBPS</span>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="mt-16 pt-8 pb-32 border-t border-border-dim w-full">
        <div className="flex flex-col md:flex-row justify-between items-center gap-6 text-[10px] font-bold uppercase tracking-[0.3em] text-dim hover:text-secondary transition-colors cursor-default">
          <p>© MMXXVI J2 Beats Systems. Signal verified.</p>
          <div className="flex gap-8">
            <span className="hover:text-accent cursor-pointer transition-all flex items-center gap-2">Protocol <ChevronRight className="w-3 h-3" /></span>
            <span className="hover:text-accent cursor-pointer transition-all flex items-center gap-2">Manual <ChevronRight className="w-3 h-3" /></span>
            <span className="hover:text-accent cursor-pointer transition-all flex items-center gap-2">Auth <ChevronRight className="w-3 h-3" /></span>
          </div>
        </div>
      </footer>

      {/* Persistent Audio Logic */}
      {audioUrl && (
        <audio 
          ref={audioRef} 
          src={audioUrl} 
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          className="hidden"
        />
      )}

      {/* Floating Bottom Player */}
      <AnimatePresence>
        {audioUrl && (
          <motion.footer
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            className="fixed bottom-0 left-0 right-0 z-50 p-4"
          >
            <div className="max-w-5xl mx-auto hardware-card bg-bg-panel/90 backdrop-blur-2xl border border-white/10 rounded-2xl p-4 flex flex-col md:flex-row items-center gap-6 shadow-[0_-20px_50px_rgba(0,0,0,0.6)]">
              {/* Play Control */}
              <div className="flex items-center gap-4 shrink-0">
                <button 
                  onClick={togglePlay}
                  className="w-12 h-12 rounded-full bg-accent text-bg-main flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-[0_0_20px_rgba(215,183,139,0.3)]"
                >
                  {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ml-1" />}
                </button>
                <div className="flex flex-col">
                  <p className="text-[10px] font-black uppercase tracking-widest text-white max-w-[140px] truncate">{file?.name}</p>
                  <p className="text-[9px] text-accent/60 uppercase tracking-[0.2em] mono font-bold">
                    {Math.floor(currentTime / 60)}:{Math.floor(currentTime % 60).toString().padStart(2, '0')} 
                  </p>
                </div>
              </div>

              {/* Waveform & Scrubber */}
              <div className="flex-1 w-full flex flex-col gap-2">
                <div 
                  className="relative h-10 group cursor-pointer flex items-center"
                  onClick={handleProgressBarClick}
                >
                  <div className="absolute inset-0 flex items-center">
                    <WaveformVisualizer active={isPlaying} />
                  </div>
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full h-[2px] bg-white/5 rounded-full relative">
                      <motion.div 
                        className="absolute h-full bg-accent/40 rounded-full"
                        style={{ width: `${(currentTime / duration) * 100}%` }}
                      />
                      <motion.div 
                        className="absolute w-2 h-6 bg-accent rounded-full -top-[11px] shadow-[0_0_10px_rgba(215,183,139,0.5)]"
                        style={{ left: `calc(${(currentTime / duration) * 100}% - 4px)` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Volume & Stats */}
              <div className="hidden lg:flex items-center gap-6 px-6 border-l border-white/5 shrink-0">
                <div className="flex items-center gap-3">
                  <button onClick={toggleMute} className="text-dim hover:text-accent transition-colors">
                    {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={volume}
                    onChange={(e) => setVolume(parseFloat(e.target.value))}
                    className="w-20 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer accent-accent"
                  />
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-[8px] uppercase tracking-[0.3em] text-dim font-bold">Signal</span>
                  <span className="text-xs font-mono text-white/80 tabular-nums">
                    {Math.floor(duration / 60)}:{Math.floor(duration % 60).toString().padStart(2, '0')}
                  </span>
                </div>
              </div>
            </div>
          </motion.footer>
        )}
      </AnimatePresence>
    </div>
  );
}
