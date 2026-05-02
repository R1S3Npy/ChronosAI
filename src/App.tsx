/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Calendar, 
  Clock, 
  Plus, 
  Trash2, 
  Sparkles, 
  Send, 
  ChevronLeft, 
  ChevronRight,
  BookOpen,
  Coffee,
  CheckCircle2,
  AlertCircle,
  Moon,
  Sun
} from 'lucide-react';
import { GoogleGenAI, Type } from "@google/genai";
import { DayOfWeek, TimeSlot, ChatMessage } from './types';
import { cn, DAYS } from './lib/utils';

// Constants for fixed schedule
const SCHOOL_START = "05:50";
const SCHOOL_END_REGULAR = "14:40"; // Mon, Tue, Sat
const SCHOOL_END_EXTENDED = "15:40"; // Wed, Thu, Fri
const FREE_TIME_MAX = "19:00";

const INITIAL_SLOTS: TimeSlot[] = [
  // Monday
  { id: 'm-school', title: 'School', day: 'Monday', startTime: SCHOOL_START, endTime: SCHOOL_END_REGULAR, isFixed: true, category: 'School' },
  // Tuesday
  { id: 't-school', title: 'School', day: 'Tuesday', startTime: SCHOOL_START, endTime: SCHOOL_END_REGULAR, isFixed: true, category: 'School' },
  // Wednesday
  { id: 'w-school', title: 'School', day: 'Wednesday', startTime: SCHOOL_START, endTime: SCHOOL_END_EXTENDED, isFixed: true, category: 'School' },
  // Thursday
  { id: 'th-school', title: 'School', day: 'Thursday', startTime: SCHOOL_START, endTime: SCHOOL_END_EXTENDED, isFixed: true, category: 'School' },
  // Friday
  { id: 'f-school', title: 'School', day: 'Friday', startTime: SCHOOL_START, endTime: SCHOOL_END_EXTENDED, isFixed: true, category: 'School' },
  // Saturday
  { id: 's-school', title: 'School', day: 'Saturday', startTime: SCHOOL_START, endTime: SCHOOL_END_REGULAR, isFixed: true, category: 'School' },
];

export default function App() {
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem('chronos_dark');
    return saved ? JSON.parse(saved) : false;
  });

  useEffect(() => {
    localStorage.setItem('chronos_dark', JSON.stringify(isDark));
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(() => {
    const todayNum = new Date().getDay();
    return DAYS[todayNum === 0 ? 6 : todayNum - 1];
  });
  const [slots, setSlots] = useState<TimeSlot[]>(() => {
    const saved = localStorage.getItem('chronos_slots');
    return saved ? JSON.parse(saved) : INITIAL_SLOTS;
  });

  useEffect(() => {
    localStorage.setItem('chronos_slots', JSON.stringify(slots));
  }, [slots]);

  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: '1', role: 'assistant', content: "Ciao! Sono il tuo assistente Chronos. Come posso aiutarti a gestire il tuo tempo oggi? Posso aggiungere impegni, rimuoverli o riorganizzare la tua giornata.", timestamp: Date.now() }
  ]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Initialize AI
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const addTask = (title: string, day: DayOfWeek, start: string, end: string) => {
    const newSlot: TimeSlot = {
      id: Math.random().toString(36).substr(2, 9),
      title,
      day,
      startTime: start,
      endTime: end,
      isFixed: false,
      category: 'Task'
    };
    setSlots(prev => [...prev, newSlot]);
    return `Added ${title} on ${day} from ${start} to ${end}`;
  };

  const removeTask = (id: string) => {
    setSlots(prev => prev.filter(s => s.id !== id));
    return "Task removed successfully.";
  };

  const handleSendMessage = async () => {
    if (!input.trim()) return;

    const userMessage: ChatMessage = { id: Date.now().toString(), role: 'user', content: input, timestamp: Date.now() };
    setMessages(prev => [...prev, userMessage]);
    setInput("");
    setIsTyping(true);

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [
            { role: 'user', parts: [{ text: `Current Schedule: ${JSON.stringify(slots)}. User Request: ${input}` }] }
        ],
        config: {
          systemInstruction: `You are Chronos, a time management expert. 
          The user is a student with a fixed schedule:
          - Wake up at 05:50 AM daily.
          - Mon, Tue, Sat: School 05:50 - 14:40.
          - Wed, Thu, Fri: School 05:50 - 15:40.
          - Free time until 19:00 (7 PM) for all these days.
          - Sunday is completely free.
          
          Guidelines:
          1. Do NOT schedule anything during school hours.
          2. Free time slots are strictly after school until 19:00 on weekdays/Saturdays. 
          3. Sunday has no restrictions but usually people don't wake up at 5:50 if they don't want to.
          
          You can help the user by calling functions to add or remove tasks. 
          When adding a task, ensure it fits within the free time windows.
          If the user is vague, ask for clarification.
          Respond in Italian.`,
          tools: [{
            functionDeclarations: [
              {
                name: "add_task",
                description: "Adds a new task to the agenda",
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    day: { type: Type.STRING, enum: DAYS },
                    startTime: { type: Type.STRING, description: "Format HH:mm" },
                    endTime: { type: Type.STRING, description: "Format HH:mm" },
                  },
                  required: ["title", "day", "startTime", "endTime"]
                }
              },
              {
                name: "remove_task_by_id",
                description: "Removes a task using its ID",
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING }
                  },
                  required: ["id"]
                }
              }
            ]
          }]
        }
      });

      const functionCalls = response.functionCalls;
      let aiResponseText = response.text || "Ho processato la tua richiesta.";

      if (functionCalls) {
        for (const call of functionCalls) {
          if (call.name === "add_task") {
            const { title, day, startTime, endTime } = call.args as any;
            addTask(title, day, startTime, endTime);
            aiResponseText = `Perfetto, ho aggiunto "${title}" al tuo programma di ${day} (${startTime} - ${endTime}).`;
            setSelectedDay(day);
          }
          if (call.name === "remove_task_by_id") {
            const { id } = call.args as any;
            removeTask(id);
          }
        }
      }

      setMessages(prev => [...prev, {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: aiResponseText,
        timestamp: Date.now()
      }]);
    } catch (error) {
      console.error(error);
      setMessages(prev => [...prev, {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: "Scusa, ho avuto un problema tecnico. Riprova tra poco.",
        timestamp: Date.now()
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  const daySlots = slots.filter(s => s.day === selectedDay).sort((a,b) => a.startTime.localeCompare(b.startTime));
  const [activeTab, setActiveTab] = useState<'agenda' | 'chat'>('agenda');

  return (
    <div className={cn(
      "h-[100dvh] font-sans overflow-hidden transition-colors duration-500",
      isDark ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900",
      "p-2 md:p-6"
    )}>
      <div className="flex flex-col h-full max-w-7xl mx-auto gap-3 md:gap-6 lg:grid lg:grid-cols-12 lg:grid-rows-6">
        
        {/* Branding & Switcher - COMPACT FOR MOBILE */}
        <div className={cn(
          "col-span-full lg:col-span-3 lg:row-span-1 rounded-2xl md:rounded-3xl p-3 md:p-6 shadow-sm border border-slate-200 flex flex-col justify-center transition-colors",
          isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"
        )}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 md:gap-3">
              <div className="w-8 h-8 md:w-12 md:h-12 bg-indigo-600 rounded-lg md:rounded-2xl flex items-center justify-center text-white shadow-indigo-200 shadow-md">
                <Calendar size={18} />
              </div>
              <div>
                <h1 className={cn("font-bold text-base md:text-xl tracking-tight leading-none", isDark ? "text-white" : "text-slate-900")}>Chronos AI</h1>
                <p className="hidden md:block text-[10px] text-indigo-600 uppercase font-bold mt-1 tracking-wider">Smart Agenda</p>
              </div>
            </div>
            
            <div className="flex items-center gap-2">
              {/* Mobile View Toggle */}
              <div className="flex lg:hidden bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                <button 
                  onClick={() => setActiveTab('agenda')}
                  className={cn(
                    "px-3 py-1 rounded-lg text-[10px] font-bold transition-all",
                    activeTab === 'agenda' ? "bg-white dark:bg-slate-700 shadow-sm text-indigo-600" : "text-slate-400"
                  )}
                >AGENDA</button>
                <button 
                  onClick={() => setActiveTab('chat')}
                  className={cn(
                    "px-3 py-1 rounded-lg text-[10px] font-bold transition-all",
                    activeTab === 'chat' ? "bg-white dark:bg-slate-700 shadow-sm text-indigo-600" : "text-slate-400"
                  )}
                >CHAT</button>
              </div>

              <button 
                onClick={() => setIsDark(!isDark)}
                className={cn(
                  "p-1.5 md:p-2 rounded-xl transition-all shadow-sm active:scale-95",
                  isDark ? "bg-slate-800 text-amber-400 border border-slate-700" : "bg-slate-50 text-slate-500 border border-slate-200"
                )}
              >
                {isDark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
          </div>
        </div>

        {/* Status & Dashboard - HIDDEN OR COMPACT ON SMALL MOBILE */}
        <div className={cn(
          "hidden md:flex col-span-full lg:col-span-5 lg:row-span-1 bg-indigo-600 text-white rounded-3xl p-5 shadow-lg flex items-center justify-between"
        )}>
          <div>
            <p className="text-indigo-100/80 text-xs font-medium mb-1">
              {new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}
            </p>
            <h2 className="text-2xl font-black tracking-tight">{selectedDay === 'Sunday' ? 'Libero' : 'Scuola'}</h2>
          </div>
          <div className="text-right">
            <p className="text-2xl font-mono font-bold tracking-tighter">
              {new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
        </div>

        {/* Stats Bento Card - HIDDEN ON MOBILE CHAT VIEW */}
        <div className={cn(
          "hidden lg:flex col-span-full lg:col-span-4 lg:row-span-1 rounded-3xl p-6 shadow-sm border items-center gap-6 transition-colors",
          isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"
        )}>
          <div className={cn("flex-1 border-r", isDark ? "border-slate-800" : "border-slate-100")}>
            <p className="text-[10px] text-slate-400 uppercase font-bold mb-1">Tempo Libero</p>
            <p className="text-xl font-black text-indigo-600">Fino alle 19:00</p>
          </div>
          <div className="flex-1">
            <p className="text-[10px] text-slate-400 uppercase font-bold mb-1">Task AI</p>
            <p className={cn("text-xl font-black", isDark ? "text-slate-100" : "text-slate-800")}>
              {slots.filter(s => !s.isFixed).length}
            </p>
          </div>
        </div>

        {/* Main Content Area - ADAPTIVE */}
        <div className="flex-1 flex flex-col gap-3 min-h-0 lg:col-span-8 lg:row-span-5">
          
          {/* Calendar Selector (Fixed on Mobile) */}
          <div className={cn(
            "rounded-2xl p-3 md:p-4 border transition-colors shadow-sm",
            isDark ? "bg-slate-900 border-slate-800 shadow-none" : "bg-white border-slate-200"
          )}>
            <div className="flex gap-3 overflow-x-auto pb-2 overflow-y-hidden snap-x snap-mandatory touch-pan-x">
              {DAYS.map((day) => (
                <button
                  key={day}
                  id={`day-select-${day}`}
                  onClick={() => setSelectedDay(day)}
                  className={cn(
                    "flex-shrink-0 rounded-xl px-5 py-3 flex flex-col items-center justify-center border transition-all min-w-[85px] snap-center",
                    selectedDay === day 
                      ? "bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-200 dark:shadow-none" 
                      : isDark ? "bg-slate-800 border-slate-700 text-slate-400" : "bg-slate-50 border-slate-100 text-slate-500"
                  )}
                >
                  <span className="text-[10px] font-black uppercase tracking-widest">{day.substring(0, 3)}</span>
                  <span className="text-base font-black">{day.substring(0, 2)}</span>
                </button>
              ))}
              {/* Spacer to ensure the last item is scrollable past the edge */}
              <div className="flex-shrink-0 w-2 h-full"></div>
            </div>
          </div>

          {/* Tab Content */}
          <div className="flex-1 min-h-0">
            <div className={cn(
              "h-full rounded-2xl md:rounded-3xl p-4 md:p-8 shadow-sm border flex flex-col transition-colors overflow-hidden",
              isDark ? "bg-slate-900 border-slate-800 shadow-none" : "bg-white border-slate-200",
              (activeTab === 'chat' && "hidden lg:flex"),
              (activeTab === 'agenda' && "flex")
            )}>
              <div className="flex justify-between items-center mb-4 md:mb-6">
                <h3 className={cn("text-lg md:text-2xl font-black tracking-tight", isDark ? "text-white" : "text-slate-900")}>
                  {selectedDay}
                </h3>
                <span className={cn(
                  "px-3 py-1 rounded-full text-[8px] md:text-[10px] font-black uppercase tracking-widest",
                  isDark ? "bg-slate-800 text-slate-400" : "bg-slate-100 text-slate-500"
                )}>
                  Timeline
                </span>
              </div>
              
              <div className="flex-1 space-y-4 md:space-y-6 overflow-y-auto pr-2 custom-scrollbar">
                {daySlots.map((slot) => (
                  <motion.div 
                    layoutId={slot.id}
                    key={slot.id} 
                    className="flex items-start gap-4 md:gap-6 group"
                  >
                    <span className="w-12 text-[10px] md:text-sm text-slate-400 font-mono font-bold pt-2">{slot.startTime}</span>
                    <div className={cn(
                      "flex-1 py-3 md:py-5 rounded-xl md:rounded-2xl border-l-[4px] md:border-l-[6px] shadow-sm flex flex-col justify-center px-4 md:px-6",
                      slot.isFixed 
                        ? isDark ? "bg-indigo-950/20 border-indigo-500/50" : "bg-indigo-50/50 border-indigo-500/50" 
                        : isDark ? "bg-emerald-950/20 border-emerald-500/50" : "bg-emerald-50/50 border-emerald-500/50"
                    )}>
                      <div className="flex justify-between items-center">
                        <div>
                          <span className={cn(
                            "font-black text-sm md:text-lg block tracking-tight leading-none",
                            slot.isFixed 
                              ? isDark ? "text-indigo-200" : "text-indigo-950" 
                              : isDark ? "text-emerald-200" : "text-emerald-950"
                          )}>
                            {slot.title}
                          </span>
                          <span className={cn(
                            "text-[8px] md:text-xs font-bold uppercase tracking-widest opacity-60 mt-1 block",
                            slot.isFixed ? "text-indigo-400" : "text-emerald-400"
                          )}>
                            {slot.endTime}
                          </span>
                        </div>
                        {!slot.isFixed && (
                          <button 
                            onClick={() => removeTask(slot.id)}
                            className="p-1 text-slate-400 hover:text-red-500"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>

            {/* AI Chat on Mobile (Specific View) */}
            <div className={cn(
              "h-full flex-col lg:hidden",
              activeTab === 'chat' ? "flex" : "hidden"
            )}>
               <AIChatPanel 
                 messages={messages} 
                 scrollRef={scrollRef} 
                 isTyping={isTyping} 
                 input={input} 
                 setInput={setInput} 
                 handleSendMessage={handleSendMessage} 
                 isDark={isDark} 
               />
            </div>
          </div>
        </div>

        {/* AI Sidebar - DESKTOP ONLY */}
        <div className="hidden lg:flex lg:col-span-4 lg:row-span-5 h-full min-h-0">
          <AIChatPanel 
            messages={messages} 
            scrollRef={scrollRef} 
            isTyping={isTyping} 
            input={input} 
            setInput={setInput} 
            handleSendMessage={handleSendMessage} 
            isDark={isDark} 
          />
        </div>

      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #e2e8f033; border-radius: 10px; }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}} />
    </div>
  );
}

function AIChatPanel({ messages, scrollRef, isTyping, input, setInput, handleSendMessage, isDark }: any) {
  return (
    <div className={cn(
      "h-full w-full rounded-2xl md:rounded-3xl p-4 md:p-8 flex flex-col shadow-2xl relative overflow-hidden transition-colors",
      isDark ? "bg-slate-900 border border-slate-800" : "bg-slate-900"
    )}>
      <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500 rounded-full blur-[100px] opacity-10 -mr-16 -mt-16"></div>
      <div className="flex items-center gap-2 mb-4 md:mb-6 relative z-10">
        <div className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.6)]"></div>
        <h3 className="font-black text-base md:text-xl tracking-tight text-white">Chronos AI</h3>
      </div>
      
      <div 
        ref={scrollRef}
        className="flex-1 space-y-3 overflow-y-auto mb-4 pr-1 custom-scrollbar relative z-10"
      >
        {messages.map((msg: any) => (
          <motion.div
            key={msg.id}
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn(
              "p-3 md:p-4 rounded-xl md:rounded-2xl text-[11px] md:text-sm leading-relaxed",
              msg.role === 'assistant' 
                ? "bg-slate-800 text-slate-200 border border-slate-700/50 rounded-tl-none mr-4" 
                : "bg-indigo-600 text-white ml-4 rounded-tr-none shadow-lg shadow-indigo-900/20"
            )}
          >
            {msg.content}
          </motion.div>
        ))}
        {isTyping && (
          <div className="flex justify-start">
            <div className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-full flex items-center gap-1">
              <div className="w-1 h-1 bg-indigo-400 rounded-full animate-bounce" />
              <div className="w-1 h-1 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
              <div className="w-1 h-1 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </div>
        )}
      </div>

      <div className="mt-auto relative z-10">
        <input 
          type="text" 
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
          placeholder="Chiedi a Chronos..." 
          className="w-full bg-slate-800 border-none rounded-xl py-3 md:py-4 px-4 pr-12 text-[12px] md:text-sm focus:ring-2 focus:ring-indigo-500/50 outline-none transition-all placeholder:text-slate-600 text-white"
        />
        <button 
          onClick={handleSendMessage}
          disabled={!input.trim() || isTyping}
          className="absolute right-1.5 top-1.5 w-8 h-8 md:w-10 md:h-10 bg-indigo-600 text-white rounded-lg flex items-center justify-center hover:bg-indigo-500 transition-all shadow-lg active:scale-95 disabled:opacity-50"
        >
          <Send size={16} className="rotate-45" />
        </button>
      </div>
    </div>
  );
}
