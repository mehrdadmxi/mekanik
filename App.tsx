import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Role, ChatMessage, AppMode } from './types';
import { sendMessage, generateImage, editImage, speakText } from './services/geminiService';
import { LiveService } from './services/liveService';
import { FeatureToggle } from './components/FeatureToggle';
import { Visualizer } from './components/Visualizer';
import orbPlateImg from './src/assets/images/glass_iris_orb_1796754807911.jpg';
import driverAvatarImg from './src/assets/images/avatar_driver_user_1796754807241.jpg';

interface RecentConversationItem {
  id: string;
  question: string;
  time: string;
  category: string;
}

const DEFAULT_RECENT_CONVERSATIONS: RecentConversationItem[] = [
  { id: 'r1', question: 'علت لرزش موتور در حالت درجا و روشن شدن چراغ چک چیست؟', time: '۱۰:۲۴', category: 'موتور و سنسورها' },
  { id: 'r2', question: 'دمای آب رادیاتور در ترافیک بالا می‌رود ولی فن دیر روشن می‌شود', time: 'دیروز · ۱۸:۴۰', category: 'سیستم خنک‌کننده' },
  { id: 'r3', question: 'صدای تق‌تق هنگام دور زدن با فرمان کامل از چه قطعه‌ای است؟', time: 'دیروز · ۱۴:۱۲', category: 'جلوبندی و پلوس' },
  { id: 'r4', question: 'برنامه دقیق تعویض تسمه تایم، شمع و روغن گیربکس اتوماتیک', time: '۲ روز پیش', category: 'سرویس دوره‌ای' },
  { id: 'r5', question: 'علت کشیده شدن فرمان به یک سمت هنگام ترمزگیری شدید چیست؟', time: '۳ روز پیش', category: 'سیستم ترمز' },
];

const DIAGNOSTIC_ALERTS = [
  { title: 'بازبینی فشار باد تایرها و سطح مایع خنک‌کننده', detail: 'پیش از سفرهای جاده‌ای در هوای سرد سطح ضدیخ و باتری را بررسی کنید.' },
  { title: 'پایش سلامت باتری و دینام', detail: 'ولتاژ استاندارد باتری در حالت خاموش ۱۲.۶ ولت و در زمان کارکرد موتور ۱۳.۸ تا ۱۴.۴ ولت است.' },
  { title: 'سرویس دوره ۵۰۰۰ تا ۸۰۰۰ کیلومتر', detail: 'تعویض به‌موقع روغن موتور و فیلتر هوا مصرف سوخت را تا ۸٪ کاهش می‌دهد.' },
];

// Clean minimalist SVG Icons
const SendIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
  </svg>
);

const MicIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z" />
  </svg>
);

const PlusIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
  </svg>
);

const BoltIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-3.5 h-3.5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
  </svg>
);

const BrainIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-3.5 h-3.5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
  </svg>
);

const GlobeIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-3.5 h-3.5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S12 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S12 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.546-3.085 1.457-4.293m0 0c3.422 1.605 8.172 2.512 14.543 2.512" />
  </svg>
);

const SpeakerIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
  </svg>
);

const SearchIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
  </svg>
);

const BellIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
  </svg>
);

const ChatBubbleIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 01.865-.501 48.172 48.172 0 003.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" />
  </svg>
);

const StudioImageIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
  </svg>
);

const OverviewGridIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
  </svg>
);

const SettingsGearIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);

const CarIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12" />
  </svg>
);

const ChevronRightIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="w-3.5 h-3.5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
  </svg>
);

const ChevronLeftIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="w-3.5 h-3.5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
  </svg>
);

export default function App() {
  const [mode, setMode] = useState<AppMode>(AppMode.CHAT);
  const [viewTab, setViewTab] = useState<'chat' | 'overview'>('chat');
  const [inputMode, setInputMode] = useState<'text' | 'voice'>('text');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [features, setFeatures] = useState({
    useSearch: false,
    useThinking: false,
    useFast: false,
  });
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState<string>('آماده اتصال');
  const [liveActive, setLiveActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [orbFallback, setOrbFallback] = useState(false);
  const [avatarFallback, setAvatarFallback] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [savedMessagesSnapshot, setSavedMessagesSnapshot] = useState<ChatMessage[]>([]);

  const [vehicleProfile, setVehicleProfile] = useState<{ model: string; year: string; mileage: string }>(() => {
    try {
      const saved = localStorage.getItem('automechanic_vehicle_profile');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return { model: '', year: '', mileage: '' };
  });

  const [recentConversations, setRecentConversations] = useState<RecentConversationItem[]>(() => {
    try {
      const saved = localStorage.getItem('automechanic_recent_questions');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_RECENT_CONVERSATIONS;
  });

  // Refs
  const liveServiceRef = useRef<LiveService | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Web Animations Refs
  const railRef = useRef<HTMLElement>(null);
  const topBarRef = useRef<HTMLElement>(null);
  const orbRef = useRef<HTMLDivElement>(null);
  const greetingRef = useRef<HTMLParagraphElement>(null);
  const headlineWordsRef = useRef<(HTMLSpanElement | null)[]>([]);
  const sublineRef = useRef<HTMLParagraphElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const hasPlayedEntranceRef = useRef(false);

  const inActiveConversation = messages.length > 0;
  const showHero = mode === AppMode.CHAT && viewTab === 'chat' && !inActiveConversation;

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return recentConversations;
    return recentConversations.filter(
      (item) => item.question.toLowerCase().includes(q) || item.category.toLowerCase().includes(q)
    );
  }, [recentConversations, searchQuery]);

  const visibleConversations = showAllHistory
    ? filteredConversations
    : filteredConversations.slice(0, 4);

  // Effects
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  useEffect(() => {
    liveServiceRef.current = new LiveService();
    return () => {
      liveServiceRef.current?.disconnect();
    };
  }, []);

  // Coordinated Web Animations API entrance timeline
  useEffect(() => {
    if (hasPlayedEntranceRef.current) return;
    hasPlayedEntranceRef.current = true;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const ease = 'cubic-bezier(0.16, 1, 0.3, 1)';

    if (railRef.current) {
      railRef.current.animate(
        [{ opacity: 0, transform: 'translateX(12px)' }, { opacity: 1, transform: 'translateX(0)' }],
        { duration: 420, easing: ease, fill: 'both' }
      );
    }

    if (topBarRef.current) {
      topBarRef.current.animate(
        [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 440, delay: 60, easing: ease, fill: 'both' }
      );
    }

    if (orbRef.current) {
      orbRef.current.animate(
        [
          { opacity: 0, transform: 'scale(0.92)', clipPath: 'circle(0% at 50% 50%)' },
          { opacity: 1, transform: 'scale(1)', clipPath: 'circle(75% at 50% 50%)' },
        ],
        { duration: 640, delay: 120, easing: ease, fill: 'both' }
      );
    }

    if (greetingRef.current) {
      greetingRef.current.animate(
        [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 420, delay: 220, easing: ease, fill: 'both' }
      );
    }

    headlineWordsRef.current.forEach((wordEl, idx) => {
      if (!wordEl) return;
      wordEl.animate(
        [{ opacity: 0, transform: 'translateY(105%)' }, { opacity: 1, transform: 'translateY(0%)' }],
        { duration: 480, delay: 280 + idx * 55, easing: ease, fill: 'both' }
      );
    });

    if (sublineRef.current) {
      sublineRef.current.animate(
        [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 440, delay: 420, easing: ease, fill: 'both' }
      );
    }

    if (composerRef.current) {
      composerRef.current.animate(
        [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 480, delay: 480, easing: ease, fill: 'both' }
      );
    }

    if (cardsRef.current) {
      cardsRef.current.animate(
        [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 480, delay: 560, easing: ease, fill: 'both' }
      );
    }

    if (historyRef.current) {
      historyRef.current.animate(
        [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 500, delay: 640, easing: ease, fill: 'both' }
      );
    }
  }, []);

  const saveVehicleProfile = (next: { model: string; year: string; mileage: string }) => {
    setVehicleProfile(next);
    try {
      localStorage.setItem('automechanic_vehicle_profile', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const recordRecentQuestion = (questionText: string) => {
    const clean = questionText.trim();
    if (!clean) return;
    const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
    const entry: RecentConversationItem = {
      id: Date.now().toString(),
      question: clean,
      time: nowTime,
      category: 'تشخیص جدید',
    };
    setRecentConversations((prev) => {
      const updated = [entry, ...prev.filter((p) => p.question !== clean)].slice(0, 10);
      try {
        localStorage.setItem('automechanic_recent_questions', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  };

  const handleResetToHero = () => {
    if (messages.length > 0) {
      setSavedMessagesSnapshot(messages);
      setCanGoForward(true);
    }
    setMessages([]);
    setMode(AppMode.CHAT);
    setViewTab('chat');
  };

  const handleGoForward = () => {
    if (savedMessagesSnapshot.length > 0) {
      setMessages(savedMessagesSnapshot);
      setCanGoForward(false);
      setMode(AppMode.CHAT);
      setViewTab('chat');
    }
  };

  // Handlers
  const handleSendMessage = async (textOverride?: string, audioOverride?: string) => {
    const rawText = textOverride !== undefined ? textOverride : input;
    const audioToSend = audioOverride || null;

    if ((!rawText.trim() && !selectedImage && !audioToSend) || isLoading) return;

    if (viewTab === 'overview') {
      setViewTab('chat');
    }

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      role: Role.USER,
      text: rawText || (audioToSend ? 'پیام صوتی ارسال شد' : ''),
      image: selectedImage || undefined,
      audio: audioToSend || undefined,
    };

    if (rawText.trim() && mode === AppMode.CHAT) {
      recordRecentQuestion(rawText);
    }

    setMessages((prev) => [...prev, userMsg]);
    setCanGoForward(false);
    if (textOverride === undefined) setInput('');
    const tempImage = selectedImage;
    setSelectedImage(null);
    setIsLoading(true);

    const vehicleContext =
      vehicleProfile.model || vehicleProfile.year || vehicleProfile.mileage
        ? `[اطلاعات خودرو کاربر: مدل=${vehicleProfile.model || 'نامشخص'}، سال=${vehicleProfile.year || 'نامشخص'}، کارکرد=${vehicleProfile.mileage || 'نامشخص'} کیلومتر]\n`
        : '';

    try {
      if (mode === AppMode.STUDIO) {
        if (tempImage) {
          const result = await editImage(rawText, tempImage);
          setMessages((prev) => [
            ...prev,
            { id: (Date.now() + 1).toString(), role: Role.MODEL, text: `تصویر ویرایش شد: ${result.prompt}`, image: result.url },
          ]);
        } else {
          const result = await generateImage(rawText, '1K');
          setMessages((prev) => [
            ...prev,
            { id: (Date.now() + 1).toString(), role: Role.MODEL, text: `تصویر تولید شد: ${result.prompt}`, image: result.url },
          ]);
        }
      } else {
        const promptForApi = rawText.trim() ? `${vehicleContext}${rawText}` : rawText;
        const response = await sendMessage(promptForApi, tempImage, audioToSend, features);
        setMessages((prev) => [
          ...prev,
          {
            id: (Date.now() + 1).toString(),
            role: Role.MODEL,
            text: response.text,
            groundingUrls: response.grounding,
            suggestions: response.suggestions,
          },
        ]);
      }
    } catch (error: any) {
      console.error(error);
      const errorMsg = error?.message
        ? `متاسفانه خطایی رخ داد: ${error.message}`
        : 'متاسفانه خطایی رخ داد. لطفا دوباره تلاش کنید.';
      setMessages((prev) => [...prev, { id: (Date.now() + 1).toString(), role: Role.MODEL, text: errorMsg }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const toggleLiveMode = async () => {
    if (liveActive) {
      await liveServiceRef.current?.disconnect();
      setLiveActive(false);
      setLiveStatus('قطع شد');
    } else {
      setLiveActive(true);
      liveServiceRef.current?.connect(
        (text) => {
          if (text) {
            console.log('Live Transcript:', text);
          }
        },
        (status) => setLiveStatus(status)
      );
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = () => {
          const base64Audio = reader.result as string;
          handleSendMessage('', base64Audio);
        };
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error('Error accessing microphone:', err);
      setMessages((prev) => [
        ...prev,
        { id: Date.now().toString(), role: Role.MODEL, text: 'دسترسی به میکروفون امکان‌پذیر نیست. لطفاً مجوز مرورگر را بررسی کنید.' },
      ]);
    }
  };

  const stopAndSendRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const playTTS = async (text: string) => {
    try {
      const audioBuffer = await speakText(text);
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const buffer = await ctx.decodeAudioData(audioBuffer);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch (e) {
      console.error('TTS Error', e);
    }
  };

  const switchMode = (nextMode: AppMode) => {
    if (liveActive && nextMode !== AppMode.LIVE) {
      toggleLiveMode();
    }
    setMode(nextMode);
    setViewTab('chat');
  };

  const headlineWords = ['مشکل', 'خودرو', 'چیست؟'];

  const renderComposer = (pinned: boolean) => (
    <div
      ref={!pinned ? composerRef : undefined}
      className={`glass-composer w-full ${pinned ? 'min-h-[96px]' : 'min-h-[114px]'} flex flex-col justify-between p-3.5 transition-all`}
    >
      <div className="flex items-start gap-3">
        {selectedImage && (
          <div className="relative w-12 h-12 rounded-lg overflow-hidden border border-[#2F6BFF]/40 shrink-0 group">
            <img src={selectedImage} className="w-full h-full object-cover" alt="تصویر پیوست شده" referrerPolicy="no-referrer" />
            <button
              type="button"
              onClick={() => setSelectedImage(null)}
              aria-label="حذف تصویر"
              className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs transition-opacity"
            >
              ✕
            </button>
          </div>
        )}

        {inputMode === 'text' ? (
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            placeholder={
              mode === AppMode.STUDIO
                ? 'قطعه یا نمای فنی مورد نظر برای تولید یا ویرایش را توصیف کنید...'
                : 'هر سوالی درباره خودرو دارید بپرسید...'
            }
            className="flex-1 bg-transparent border-none outline-none text-white placeholder-[#6E6E6E] resize-none text-sm leading-relaxed min-h-[44px] max-h-32"
            rows={pinned ? 1 : 2}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center min-h-[44px]">
            {isRecording ? (
              <div className="flex items-center gap-2 text-blue-300">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2F6BFF] animate-ping" />
                <span className="text-sm font-medium">در حال ضبط صدای موتور یا توضیحات شما...</span>
              </div>
            ) : (
              <span className="text-[#6E6E6E] text-sm">برای ضبط صدا دکمه میکروفون را بزنید</span>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 mt-1 border-t border-white/[0.05]">
        {/* Left / Start Chips */}
        <div className="flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="افزودن تصویر قطعه یا چراغ اخطار"
            aria-label="افزودن تصویر"
            className="w-8 h-8 rounded-lg bg-[#1A1A1A] hover:bg-[#232323] border border-[#292929] text-[#8C8C8C] hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <PlusIcon />
          </button>
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            accept="image/*"
            onChange={handleFileUpload}
          />

          {mode === AppMode.CHAT ? (
            <>
              <FeatureToggle
                label={features.useFast ? 'سریع' : 'عادی'}
                active={features.useFast}
                onClick={() => setFeatures((f) => ({ ...f, useFast: !f.useFast, useThinking: false }))}
                icon={<BoltIcon />}
                color="blue"
              />
              <FeatureToggle
                label="تفکر عمیق"
                active={features.useThinking}
                onClick={() => setFeatures((f) => ({ ...f, useThinking: !f.useThinking, useFast: false }))}
                icon={<BrainIcon />}
                color="violet"
                disabled={features.useSearch}
              />
              <FeatureToggle
                label="جستجوی وب"
                active={features.useSearch}
                onClick={() => setFeatures((f) => ({ ...f, useSearch: !f.useSearch, useThinking: false }))}
                icon={<GlobeIcon />}
                color="indigo"
              />
            </>
          ) : (
            <span className="text-xs text-[#8C8C8C] px-1 whitespace-nowrap">
              {selectedImage ? 'حالت ویرایش تصویر فعال است' : 'حالت تولید دیاگرام و تصویر خودرو'}
            </span>
          )}
        </div>

        {/* Right / End Action Buttons */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (inputMode === 'voice' && isRecording) {
                stopAndSendRecording();
              } else {
                setInputMode((prev) => (prev === 'text' ? 'voice' : 'text'));
              }
            }}
            title={inputMode === 'text' ? 'ورودی صوتی' : 'تایپ متنی'}
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              inputMode === 'voice'
                ? 'bg-[#2F6BFF]/20 border-[#2F6BFF]/60 text-blue-200'
                : 'bg-[#1A1A1A] border-[#292929] text-[#8C8C8C] hover:text-white hover:bg-[#232323]'
            }`}
          >
            <MicIcon />
            <span className="hidden sm:inline">صدا</span>
          </button>

          {inputMode === 'text' ? (
            <button
              type="button"
              onClick={() => handleSendMessage()}
              disabled={(!input.trim() && !selectedImage) || isLoading}
              aria-label="ارسال پیام"
              className="h-8 px-3.5 rounded-lg bg-gradient-to-l from-[#2F6BFF] to-[#5A4CF5] hover:brightness-110 text-white text-xs font-medium inline-flex items-center gap-1.5 shadow-[0_6px_20px_rgba(47,107,255,0.35)] transition-all disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <SendIcon />
              <span>ارسال</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={isRecording ? stopAndSendRecording : startRecording}
              disabled={isLoading}
              className={`h-8 px-3.5 rounded-lg text-white text-xs font-medium inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                isRecording
                  ? 'bg-[#5A4CF5] shadow-[0_0_24px_rgba(90,76,245,0.55)]'
                  : 'bg-gradient-to-l from-[#2F6BFF] to-[#5A4CF5] hover:brightness-110'
              }`}
            >
              {isRecording ? <SendIcon /> : <MicIcon />}
              <span>{isRecording ? 'ارسال صدا' : 'شروع ضبط'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#0E0E0E] text-white flex select-none">
      {/* Ambient Top Cool Electric-Blue / Violet / Cyan Glow */}
      <div className="glass-iris-glow" aria-hidden="true" />

      {/* Side Rail (48u+) */}
      <aside
        ref={railRef}
        aria-label="ناوبری اصلی"
        className="relative z-20 w-12 sm:w-14 shrink-0 h-full bg-[#121212]/90 border-l border-[#1E1E1E] flex flex-col items-center justify-between py-3"
      >
        {/* Top White Logo Tile + Primary Icon Tiles */}
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={handleResetToHero}
            title="صفحه اصلی دستیار مکانیک"
            aria-label="صفحه اصلی"
            className="w-8 h-8 rounded-lg bg-white text-[#0E0E0E] flex items-center justify-center shadow-[0_0_18px_rgba(255,255,255,0.18)] hover:scale-105 transition-transform"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
              <path d="M12 2a10 10 0 1010 10A10.011 10.011 0 0012 2zm0 15.5a5.5 5.5 0 115.5-5.5 5.506 5.506 0 01-5.5 5.5zm0-8.5a3 3 0 103 3 3 3 0 00-3-3z" />
            </svg>
          </button>

          <div className="w-6 h-px bg-[#242424]" />

          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => switchMode(AppMode.CHAT)}
              title="حالت چت عیب‌یابی"
              aria-label="چت"
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                mode === AppMode.CHAT && viewTab === 'chat'
                  ? 'bg-[#1D1D1D] text-white border border-[#2F6BFF]/50 shadow-[0_0_12px_rgba(47,107,255,0.2)]'
                  : 'bg-[#151515] text-[#6E6E6E] hover:text-white hover:bg-[#1A1A1A]'
              }`}
            >
              <ChatBubbleIcon />
            </button>

            <button
              type="button"
              onClick={() => switchMode(AppMode.LIVE)}
              title="مکالمه صوتی زنده"
              aria-label="مکالمه صوتی زنده"
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                mode === AppMode.LIVE
                  ? 'bg-[#1D1D1D] text-white border border-[#5A4CF5]/60 shadow-[0_0_12px_rgba(90,76,245,0.25)]'
                  : 'bg-[#151515] text-[#6E6E6E] hover:text-white hover:bg-[#1A1A1A]'
              }`}
            >
              <MicIcon />
            </button>

            <button
              type="button"
              onClick={() => switchMode(AppMode.STUDIO)}
              title="استودیو تصویر قطعات"
              aria-label="استودیو تصویر"
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                mode === AppMode.STUDIO
                  ? 'bg-[#1D1D1D] text-white border border-[#2F6BFF]/50 shadow-[0_0_12px_rgba(47,107,255,0.2)]'
                  : 'bg-[#151515] text-[#6E6E6E] hover:text-white hover:bg-[#1A1A1A]'
              }`}
            >
              <StudioImageIcon />
            </button>

            <button
              type="button"
              onClick={() => {
                setMode(AppMode.CHAT);
                setViewTab('overview');
              }}
              title="نمای کلی و تاریخچه"
              aria-label="نمای کلی"
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                viewTab === 'overview'
                  ? 'bg-[#1D1D1D] text-white border border-[#2F6BFF]/50'
                  : 'bg-[#151515] text-[#6E6E6E] hover:text-white hover:bg-[#1A1A1A]'
              }`}
            >
              <OverviewGridIcon />
            </button>
          </div>
        </div>

        {/* Bottom User & Vehicle Settings Tiles */}
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setShowVehicleModal(true)}
            title="مشخصات خودرو"
            aria-label="مشخصات خودرو"
            className="w-8 h-8 rounded-lg bg-[#151515] hover:bg-[#1D1D1D] border border-[#242424] text-[#8C8C8C] hover:text-white flex items-center justify-center transition-colors"
          >
            <CarIcon />
          </button>
          <button
            type="button"
            onClick={() => setShowAlerts((prev) => !prev)}
            title="نکات و تنظیمات سریع"
            aria-label="نکات فنی"
            className="w-8 h-8 rounded-lg bg-[#151515] hover:bg-[#1D1D1D] border border-[#242424] text-[#8C8C8C] hover:text-white flex items-center justify-center transition-colors"
          >
            <SettingsGearIcon />
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 h-full">
        {/* Top Bar */}
        <header
          ref={topBarRef}
          className="w-full px-4 sm:px-6 pt-3 pb-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3 shrink-0"
        >
          {/* Breadcrumbs + Back/Forward */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleResetToHero}
                disabled={!inActiveConversation && mode === AppMode.CHAT && viewTab === 'chat'}
                title="بازگشت"
                aria-label="بازگشت"
                className="w-8 h-8 rounded-lg bg-[#151515] hover:bg-[#1D1D1D] border border-[#232323] text-[#8C8C8C] hover:text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-default"
              >
                <ChevronRightIcon />
              </button>
              <button
                type="button"
                onClick={handleGoForward}
                disabled={!canGoForward}
                title="ادامه گفتگوی قبلی"
                aria-label="جلو"
                className="w-8 h-8 rounded-lg bg-[#151515] hover:bg-[#1D1D1D] border border-[#232323] text-[#8C8C8C] hover:text-white flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-default"
              >
                <ChevronLeftIcon />
              </button>
            </div>

            <nav aria-label="مسیر" className="flex items-center gap-2 text-xs sm:text-sm whitespace-nowrap truncate">
              <button
                type="button"
                onClick={handleResetToHero}
                className="text-[#8C8C8C] hover:text-white transition-colors"
              >
                خانه
              </button>
              <span className="text-[#6E6E6E]">‹</span>
              <span className="text-white font-medium truncate">
                {mode === AppMode.LIVE
                  ? 'مکالمه صوتی زنده'
                  : mode === AppMode.STUDIO
                    ? 'استودیو تصویر خودرو'
                    : viewTab === 'overview'
                      ? 'نمای کلی و سوابق'
                      : 'دستیار مکانیک هوشمند'}
              </span>
            </nav>
          </div>

          {/* Search + Bell + Avatar */}
          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <div className="relative flex-1 sm:flex-initial sm:w-56">
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7B92B8] pointer-events-none">
                <SearchIcon />
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در گفتگوها..."
                className="w-full h-8 pr-9 pl-3 rounded-lg bg-[#151515]/80 border border-[#242424] focus:border-[#2F6BFF]/70 outline-none text-xs text-[#C7D7F5] placeholder-[#7B92B8] transition-colors"
              />
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAlerts((prev) => !prev)}
                title="هشدارها و نکات نگهداری"
                aria-label="اعلان‌ها"
                className="w-8 h-8 rounded-lg bg-[#151515] hover:bg-[#1D1D1D] border border-[#242424] text-[#8C8C8C] hover:text-white flex items-center justify-center transition-colors"
              >
                <BellIcon />
              </button>

              {showAlerts && (
                <div className="absolute left-0 mt-2 w-72 rounded-xl bg-[#151515] border border-[#2A2A2A] shadow-2xl p-3 z-50 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-[#242424] pb-2">
                    <span className="text-xs font-medium text-white">نکات نگهداری خودرو</span>
                    <button
                      type="button"
                      onClick={() => setShowAlerts(false)}
                      className="text-xs text-[#6E6E6E] hover:text-white"
                    >
                      بستن
                    </button>
                  </div>
                  {DIAGNOSTIC_ALERTS.map((alert, idx) => (
                    <div key={idx} className="text-right space-y-0.5">
                      <p className="text-xs font-medium text-blue-300">{alert.title}</p>
                      <p className="text-[11px] text-[#8C8C8C] leading-relaxed">{alert.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowVehicleModal(true)}
              title="تنظیم مشخصات خودرو"
              className="w-8 h-8 rounded-lg overflow-hidden border border-[#2B2B2B] hover:border-[#2F6BFF] transition-colors shrink-0 bg-[#191919] flex items-center justify-center"
            >
              {!avatarFallback ? (
                <img
                  src={driverAvatarImg}
                  alt="پروفایل راننده"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFallback(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs font-medium text-blue-300">A</span>
              )}
            </button>
          </div>
        </header>

        {/* Sub-Bar: Segmented Toggle + Glass Status Pill */}
        <div className="w-full px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="inline-flex items-center p-1 rounded-lg bg-[#151515] border border-[#222222] gap-1">
            <button
              type="button"
              onClick={() => {
                setMode(AppMode.CHAT);
                setViewTab('chat');
              }}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                mode === AppMode.CHAT && viewTab === 'chat'
                  ? 'bg-white text-[#0E0E0E]'
                  : 'text-[#8C8C8C] hover:text-white'
              }`}
            >
              حالت چت
            </button>
            <button
              type="button"
              onClick={() => {
                setMode(AppMode.CHAT);
                setViewTab('overview');
              }}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                viewTab === 'overview'
                  ? 'bg-white text-[#0E0E0E]'
                  : 'text-[#8C8C8C] hover:text-white'
              }`}
            >
              نمای کلی
            </button>
            <button
              type="button"
              onClick={() => switchMode(AppMode.LIVE)}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                mode === AppMode.LIVE
                  ? 'bg-white text-[#0E0E0E]'
                  : 'text-[#8C8C8C] hover:text-white'
              }`}
            >
              مکالمه زنده
            </button>
            <button
              type="button"
              onClick={() => switchMode(AppMode.STUDIO)}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                mode === AppMode.STUDIO
                  ? 'bg-white text-[#0E0E0E]'
                  : 'text-[#8C8C8C] hover:text-white'
              }`}
            >
              استودیو تصویر
            </button>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#151515]/85 border border-[#242424] text-xs whitespace-nowrap shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#2F6BFF] shadow-[0_0_8px_#2F6BFF]" />
            <span className="text-[#D4D4D8]">سیستم هوشمند مکانیک فعال</span>
            <span className="px-1.5 py-0.5 rounded-md bg-[#1D1D1D] text-blue-300 text-[11px] font-medium tabular-nums">
              17
            </span>
          </div>
        </div>

        {/* Main Viewport Area */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 pb-4 flex flex-col">
          {mode === AppMode.LIVE ? (
            /* Live Voice Consultation View */
            <div className="flex-1 flex flex-col items-center justify-center max-w-[708px] w-full mx-auto space-y-6 py-4">
              <div className="glass-orb-stage">
                {!orbFallback ? (
                  <img
                    src={orbPlateImg}
                    alt="گوی شیشه‌ای هوشمند مکانیک"
                    referrerPolicy="no-referrer"
                    onError={() => setOrbFallback(true)}
                    className="glass-orb-plate"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#2F6BFF] to-[#5A4CF5]" />
                )}
                <div className="glass-orb-core" />
                <div className="glass-orb-sheen" />
              </div>

              <div className="text-center space-y-1.5">
                <h2 className="text-xl sm:text-2xl font-medium text-white">تماس صوتی زنده با مکانیک هوشمند</h2>
                <p className="text-sm text-[#8C8C8C]">
                  وضعیت: <span className={liveActive ? 'text-blue-400 font-medium' : 'text-[#6E6E6E]'}>{liveStatus}</span>
                </p>
              </div>

              <div className="w-full max-w-md">
                <Visualizer active={liveActive} />
              </div>

              <button
                type="button"
                onClick={toggleLiveMode}
                aria-label={liveActive ? 'قطع تماس' : 'شروع مکالمه زنده'}
                className={`w-16 h-16 rounded-full flex items-center justify-center transition-all transform hover:scale-105 ${
                  liveActive
                    ? 'bg-[#5A4CF5] shadow-[0_0_32px_rgba(90,76,245,0.6)] text-white'
                    : 'bg-gradient-to-br from-[#2F6BFF] to-[#5A4CF5] shadow-[0_0_24px_rgba(47,107,255,0.45)] text-white'
                }`}
              >
                {liveActive ? (
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="w-7 h-7">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <MicIcon />
                )}
              </button>
              <p className="text-xs text-[#6E6E6E] text-center max-w-xs">
                {liveActive
                  ? 'در حال شنیدن صدای شما و خودرو... برای پایان تماس کلیک کنید.'
                  : 'برای شروع مشاوره صوتی دوطرفه و بدون تاخیر دکمه را فشار دهید.'}
              </p>
            </div>
          ) : viewTab === 'overview' ? (
            /* Overview & Saved History View */
            <div className="max-w-[708px] w-full mx-auto py-4 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#151515] border border-[#242424] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#8C8C8C]">مشخصات خودرو ثبت‌شده</span>
                    <button
                      type="button"
                      onClick={() => setShowVehicleModal(true)}
                      className="text-xs text-blue-400 hover:text-blue-300"
                    >
                      ویرایش
                    </button>
                  </div>
                  <p className="text-base font-medium text-white">
                    {vehicleProfile.model ? vehicleProfile.model : 'خودرو ثبت نشده است'}
                  </p>
                  <p className="text-xs text-[#6E6E6E] tabular-nums">
                    {vehicleProfile.year ? `سال ساخت ${vehicleProfile.year}` : 'مدل و کارکرد را برای تشخیص دقیق‌تر ثبت کنید'}
                    {vehicleProfile.mileage ? ` · ${vehicleProfile.mileage} کیلومتر` : ''}
                  </p>
                </div>

                <div className="rounded-xl bg-[#151515] border border-[#242424] p-4 space-y-2">
                  <span className="text-xs text-[#8C8C8C]">وضعیت قابلیت‌های عیب‌یابی</span>
                  <p className="text-base font-medium text-white">آماده پاسخگویی چندحالته</p>
                  <p className="text-xs text-[#6E6E6E]">
                    تحلیل متن، تصویر قطعه، پیام صوتی، جستجوی وب و همفکری عمیق
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#151515] border border-[#242424] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium text-white">سوابق گفتگوهای اخیر</h3>
                  <span className="text-xs text-[#6E6E6E] tabular-nums">{filteredConversations.length} مورد</span>
                </div>
                <div className="divide-y divide-[#222222]">
                  {filteredConversations.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setViewTab('chat');
                        handleSendMessage(item.question);
                      }}
                      className="w-full py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-right hover:bg-[#1A1A1A] px-2 rounded-lg transition-colors"
                    >
                      <span className="text-xs sm:text-sm text-[#D4D4D8] truncate">{item.question}</span>
                      <span className="text-[11px] text-[#6E6E6E] tabular-nums shrink-0">{item.time}</span>
                    </button>
                  ))}
                  {filteredConversations.length === 0 && (
                    <p className="py-4 text-xs text-[#6E6E6E] text-center">موردی مطابق جستجوی شما یافت نشد.</p>
                  )}
                </div>
              </div>
            </div>
          ) : showHero ? (
            /* Hero Centered Glass Iris Landing State */
            <div className="max-w-[708px] w-full mx-auto flex-1 flex flex-col items-center justify-center py-2 space-y-4">
              {/* Living Glass Orb */}
              <div ref={orbRef} className="glass-orb-stage">
                {!orbFallback ? (
                  <img
                    src={orbPlateImg}
                    alt="گوی شیشه‌ای هوشمند مکانیک"
                    referrerPolicy="no-referrer"
                    onError={() => setOrbFallback(true)}
                    className="glass-orb-plate"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#2F6BFF] to-[#5A4CF5]" />
                )}
                <div className="glass-orb-core" />
                <div className="glass-orb-sheen" />
              </div>

              {/* Greeting + Headline + Subline */}
              <div className="text-center space-y-1.5">
                <p ref={greetingRef} className="text-[15px] sm:text-[17px] text-[#8C8C8C]">
                  {vehicleProfile.model ? `سلام، همراه ${vehicleProfile.model}` : 'سلام، همراه گرامی'}
                </p>
                <h1 className="text-2xl sm:text-[30px] font-medium text-white tracking-tight leading-snug flex flex-wrap items-center justify-center gap-x-2">
                  {headlineWords.map((word, idx) => (
                    <span key={word} className="inline-block overflow-hidden">
                      <span
                        ref={(el) => {
                          headlineWordsRef.current[idx] = el;
                        }}
                        className="inline-block"
                      >
                        {word}
                      </span>
                    </span>
                  ))}
                </h1>
                <p ref={sublineRef} className="text-xs sm:text-sm text-[#8C8C8C]">
                  عیب‌یابی هوشمند مکانیک و برق خودرو، تحلیل تصویر قطعات و مشاوره تخصصی.
                </p>
              </div>

              {/* Glass Composer */}
              {renderComposer(false)}

              {/* Three Quick-Action Cards */}
              <div ref={cardsRef} className="w-full grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSendMessage('چرا ماشینم استارت می‌خورد ولی روشن نمی‌شود؟ مراحل بررسی چیست؟')}
                  className="text-right rounded-xl bg-[#151515] hover:bg-[#191919] border border-[#232323] hover:border-[#2F6BFF]/50 p-3.5 transition-all group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#2F6BFF]/15 border border-[#2F6BFF]/35 text-[#2F6BFF] flex items-center justify-center shrink-0">
                      <BoltIcon />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">عیب‌یابی موتور و استارت</p>
                      <p className="text-[11px] text-[#6E6E6E] group-hover:text-[#8C8C8C] truncate">
                        چرا ماشینم روشن نمی‌شود؟
                      </p>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSendMessage('صدای سوت و لرزش هنگام ترمزگیری نشانه چیست و چقدر خطرناک است؟')}
                  className="text-right rounded-xl bg-[#151515] hover:bg-[#191919] border border-[#232323] hover:border-[#5A4CF5]/50 p-3.5 transition-all group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#5A4CF5]/15 border border-[#5A4CF5]/35 text-[#8B7CFF] flex items-center justify-center shrink-0">
                      <BrainIcon />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">بررسی ترمز و ایمنی</p>
                      <p className="text-[11px] text-[#6E6E6E] group-hover:text-[#8C8C8C] truncate">
                        صدای لنت و لرزش پدال
                      </p>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSendMessage('یک چک‌لیست کامل برای سرویس دوره‌ای و تعویض روغن و فیلترها بده.')}
                  className="text-right rounded-xl bg-[#151515] hover:bg-[#191919] border border-[#232323] hover:border-indigo-500/50 p-3.5 transition-all group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/35 text-indigo-400 flex items-center justify-center shrink-0">
                      <CarIcon />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">برنامه سرویس دوره‌ای</p>
                      <p className="text-[11px] text-[#6E6E6E] group-hover:text-[#8C8C8C] truncate">
                        پایش هزینه‌ها و نگهداری
                      </p>
                    </div>
                  </div>
                </button>
              </div>

              {/* Recent Conversations Tree */}
              <div ref={historyRef} className="w-full pt-1">
                <div className="flex items-center justify-between mb-2 px-1">
                  <span className="text-xs font-medium text-[#8C8C8C]">گفتگوهای اخیر</span>
                  <button
                    type="button"
                    onClick={() => setShowAllHistory((prev) => !prev)}
                    className="text-xs text-[#6E6E6E] hover:text-blue-400 transition-colors"
                  >
                    {showAllHistory ? 'نمایش کمتر' : 'مشاهده بیشتر ←'}
                  </button>
                </div>

                <div className={`border-r border-[#242424] pr-3.5 space-y-2 ${!showAllHistory ? 'history-fade-mask' : ''}`}>
                  {visibleConversations.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSendMessage(item.question)}
                      className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-4 text-right py-1 rounded-md hover:bg-[#151515] px-2 -mx-2 transition-colors group"
                    >
                      <span className="text-xs text-[#8C8C8C] group-hover:text-white transition-colors truncate">
                        {item.question}
                      </span>
                      <span className="text-[11px] text-[#6E6E6E] tabular-nums shrink-0">{item.time}</span>
                    </button>
                  ))}
                  {visibleConversations.length === 0 && (
                    <p className="text-xs text-[#6E6E6E] py-1">گفتگویی با این عبارت یافت نشد.</p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Active Conversation / Studio Thread */
            <div className="max-w-[760px] w-full mx-auto flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto py-3 space-y-4 select-text">
                {messages.length === 0 && mode === AppMode.STUDIO && (
                  <div className="rounded-xl bg-[#151515] border border-[#242424] p-6 text-center space-y-2 my-8">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#2F6BFF]/25 to-[#5A4CF5]/25 border border-[#2F6BFF]/40 text-blue-300 flex items-center justify-center mx-auto">
                      <StudioImageIcon />
                    </div>
                    <h2 className="text-base font-medium text-white">استودیو تصویر قطعات و خودرو</h2>
                    <p className="text-xs text-[#8C8C8C] max-w-md mx-auto leading-relaxed">
                      نام قطعه یا سیستم مورد نظر را بنویسید تا تصویر فنی تولید شود، یا با دکمه + عکس قطعه خودروی خود را آپلود و ویرایش کنید.
                    </p>
                  </div>
                )}

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === Role.USER ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl p-4 ${
                        msg.role === Role.USER
                          ? 'bg-gradient-to-l from-[#2F6BFF]/22 to-[#5A4CF5]/20 border border-[#2F6BFF]/40 text-white rounded-tr-sm'
                          : 'bg-[#151515] border border-[#242424] text-[#E4E4E7] rounded-tl-sm'
                      }`}
                    >
                      {msg.image && (
                        <img
                          src={msg.image}
                          alt="تصویر خودرو یا قطعه"
                          referrerPolicy="no-referrer"
                          className="mb-3 rounded-xl max-h-64 object-contain border border-[#2A2A2A] bg-[#0E0E0E]"
                        />
                      )}
                      {msg.audio && (
                        <audio src={msg.audio} controls className="mb-2 w-full max-w-[240px] h-8 rounded" />
                      )}
                      {msg.text && (
                        <div className="whitespace-pre-wrap leading-relaxed text-sm">{msg.text}</div>
                      )}

                      {msg.role === Role.MODEL && (
                        <div className="mt-3 pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
                          <div className="flex flex-wrap gap-1.5">
                            {msg.groundingUrls?.map((g, i) => (
                              <a
                                key={i}
                                href={g.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-blue-300 hover:text-blue-200 bg-[#2F6BFF]/10 border border-[#2F6BFF]/25 px-2 py-0.5 rounded-md"
                              >
                                <GlobeIcon />
                                <span>{g.title}</span>
                              </a>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => playTTS(msg.text)}
                            title="پخش صوتی پاسخ"
                            aria-label="پخش صوتی"
                            className="p-1.5 rounded-lg text-[#6E6E6E] hover:text-blue-300 hover:bg-[#1D1D1D] transition-colors"
                          >
                            <SpeakerIcon />
                          </button>
                        </div>
                      )}
                    </div>

                    {msg.role === Role.MODEL && msg.suggestions && msg.suggestions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2 max-w-[88%] justify-end">
                        {msg.suggestions.map((suggestion, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSendMessage(suggestion)}
                            className="px-3 py-1.5 rounded-lg bg-[#151515] hover:bg-[#1D1D1D] border border-[#262626] hover:border-[#2F6BFF]/60 text-xs text-[#8C8C8C] hover:text-white transition-colors text-right"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {isLoading && (
                  <div className="flex justify-end">
                    <div className="bg-[#151515] border border-[#242424] rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#2F6BFF] animate-bounce" />
                      <span
                        className="w-2 h-2 rounded-full bg-[#4F46E5] animate-bounce"
                        style={{ animationDelay: '150ms' }}
                      />
                      <span
                        className="w-2 h-2 rounded-full bg-[#5A4CF5] animate-bounce"
                        style={{ animationDelay: '300ms' }}
                      />
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Pinned Bottom Glass Composer */}
              <div className="pt-2 shrink-0">{renderComposer(true)}</div>
            </div>
          )}
        </main>
      </div>

      {/* Vehicle Profile Modal */}
      {showVehicleModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#151515] border border-[#262626] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#242424] pb-3">
              <h3 className="text-sm font-medium text-white">مشخصات خودروی شما</h3>
              <button
                type="button"
                onClick={() => setShowVehicleModal(false)}
                className="text-xs text-[#6E6E6E] hover:text-white"
              >
                بستن
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-[#8C8C8C] mb-1">برند و مدل خودرو</label>
                <input
                  type="text"
                  value={vehicleProfile.model}
                  onChange={(e) => saveVehicleProfile({ ...vehicleProfile, model: e.target.value })}
                  placeholder="مثلا: پژو ۲۰۷ اتومات یا تویوتا کرولا"
                  className="w-full h-9 px-3 rounded-lg bg-[#0E0E0E] border border-[#262626] focus:border-[#2F6BFF] outline-none text-xs text-white placeholder-[#6E6E6E]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#8C8C8C] mb-1">سال ساخت</label>
                  <input
                    type="text"
                    value={vehicleProfile.year}
                    onChange={(e) => saveVehicleProfile({ ...vehicleProfile, year: e.target.value })}
                    placeholder="مثلا: ۱۴۰۱"
                    className="w-full h-9 px-3 rounded-lg bg-[#0E0E0E] border border-[#262626] focus:border-[#2F6BFF] outline-none text-xs text-white placeholder-[#6E6E6E] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#8C8C8C] mb-1">کارکرد (کیلومتر)</label>
                  <input
                    type="text"
                    value={vehicleProfile.mileage}
                    onChange={(e) => saveVehicleProfile({ ...vehicleProfile, mileage: e.target.value })}
                    placeholder="مثلا: ۶۵۰۰۰"
                    className="w-full h-9 px-3 rounded-lg bg-[#0E0E0E] border border-[#262626] focus:border-[#2F6BFF] outline-none text-xs text-white placeholder-[#6E6E6E] tabular-nums"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowVehicleModal(false)}
                className="px-4 py-1.5 rounded-lg bg-gradient-to-l from-[#2F6BFF] to-[#5A4CF5] text-white text-xs font-medium"
              >
                ذخیره و ادامه
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}