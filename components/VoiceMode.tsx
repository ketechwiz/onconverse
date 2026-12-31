"use client";
// Voice mode: a simpler screen for talking instead of typing. Tap the circle and talk; recording stops by itself when you
// stop talking; the question is sent; the answer is spoken back (short, the important parts first). The conversation is
// the same chat as text mode, saved as text, so people can switch either way at any time.
import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Loader2, Mic, Square, Subtitles } from "lucide-react";
import { useDictation, type useReadAloud } from "@/components/Voice";
import type { Msg } from "@/lib/store";
import Md from "@/components/Md";

type Phase = "idle" | "listening" | "transcribing" | "thinking" | "speaking";
interface Props {
  msgs: Msg[]; busy: boolean; young: boolean; lang: { code: string; speech: string };
  voice: ReturnType<typeof useReadAloud>;
  onAsk: (text: string) => void; onExit: () => void;
  onFinish?: () => void; finishLabel?: string; say: (t: string) => void;
}

export default function VoiceMode({ msgs, busy, young, lang, voice, onAsk, onExit, onFinish, finishLabel, say }: Props) {
  const [phase, setPhase] = useState<Phase>("idle"); const [caption, setCaption] = useState(false); const [heard, setHeard] = useState("");
  const spokenFor = useRef<string | null>(null);
  const lastBot = [...msgs].reverse().find(m => m.role === "bot");

  const onText = useCallback((t: string, note?: string) => {
    if (note) say(note);
    if (!t.trim()) { setPhase("idle"); return; }
    setHeard(t); setPhase("thinking"); onAsk(t);
  }, [onAsk, say]); // eslint-disable-line react-hooks/exhaustive-deps
  const dict = useDictation(onText, lang.code, { autoStop: true });

  useEffect(() => { if (dict.state === "recording") setPhase("listening"); else if (dict.state === "working") setPhase("transcribing"); }, [dict.state]);
  useEffect(() => { if (busy) setPhase("thinking"); }, [busy]);
  // Speak each new answer, including answers opened from an existing text conversation.
  useEffect(() => {
    if (busy || !lastBot || spokenFor.current === lastBot.id || !lastBot.text) return;
    spokenFor.current = lastBot.id; setPhase("speaking");
    voice.speak(lastBot.id, lastBot.text, lang.speech).then(() => {
      if (spokenFor.current !== lastBot.id) return;
      setPhase("idle");
    });
  }, [lastBot?.id, lastBot?.text, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { voice.stop(); dict.cancel(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tap = () => {
    if (phase === "speaking") { voice.stop(); setPhase("idle"); return; }
    if (phase === "thinking" || phase === "transcribing") return;
    dict.toggle();
  };
  const label: Record<Phase, string> = young
    ? { idle: "Tap and talk", listening: "I'm listening…", transcribing: "Got it…", thinking: "Let me think…", speaking: "Tap to stop me" }
    : { idle: "Tap to talk", listening: "Listening… just stop talking when you're done", transcribing: "Writing down what you said…", thinking: "Thinking…", speaking: "Speaking · tap to stop" };
  const live = phase === "listening";
  return (<div className={"vmode" + (young ? " young" : "")} aria-live="polite">
    <div className="vtop"><span className="vtag">Voice mode</span><span className="grow" />
      {!young && <button className={"hbtn" + (caption ? " on" : "")} onClick={() => setCaption(c => !c)} aria-pressed={caption} title="Show the words"><Subtitles size={18} /></button>}
      <button className="btn alt sm" onClick={() => { voice.stop(); dict.cancel(); onExit(); }}><Keyboard size={15} />{young ? "Type instead" : "Switch to chat"}</button></div>
    <div className="vcenter">
      <button className={`vorb ${phase}`} onClick={tap} aria-label={label[phase]} style={live ? { ["--lv" as string]: String(dict.level) } : undefined}>
        <span className="ring" /><span className="ring r2" />
        {phase === "thinking" || phase === "transcribing" ? <Loader2 size={young ? 64 : 48} className="spin" /> : phase === "speaking" ? <Square size={young ? 44 : 34} fill="currentColor" /> : <Mic size={young ? 72 : 52} />}
      </button>
      <p className="vlabel">{label[phase]}</p>
      {heard && !young && <p className="vheard">You said: “{heard}”</p>}
      {caption && lastBot?.text && phase !== "thinking" && <div className="vcap"><Md text={voice.part?.text && caption ? voice.part.text : lastBot.text.slice(0, 600)} /></div>}
    </div>
    <p className="vdisc">{young ? "Answers are made by a computer and can be wrong. Check with your doctor or nurse." : "Answers are AI-generated and can be wrong. Confirm medical information with your care team."}</p>
    {onFinish && msgs.some(m => m.role === "bot") && <div className="vfoot"><button className="btn alt" onClick={() => { voice.stop(); onFinish(); }}>{finishLabel ?? "Finish"}</button></div>}
  </div>);
}
