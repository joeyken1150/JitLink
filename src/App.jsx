import React, { useState, useEffect, useRef, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import {
    getAuth,
    signInAnonymously,
    onAuthStateChanged,
    signInWithCustomToken
} from 'firebase/auth';
import {
    getFirestore,
    collection,
    doc,
    setDoc,
    getDoc,
    onSnapshot,
    updateDoc,
    arrayUnion,
    deleteDoc
} from 'firebase/firestore';
import {
    Brain,
    Sparkles,
    Users,
    Copy,
    Play,
    MessageCircle,
    Zap,
    AlertCircle,
    CheckCircle2,
    Clock,
    History,
    Settings,
    LogOut,
    XCircle,
    Plus,
    Minus,
    ChevronLeft,
    ChevronRight,
    Ban,
    ArrowRight,
    Eye,
    PenLine,
    Volume2,
    VolumeX
} from 'lucide-react';

// --- Firebase Configuration & Init ---
const firebaseConfig = {
    apiKey: "AIzaSyBtbu1qGjnJqEItv4rB3AO-DkoCXSLs2a0",
    authDomain: "medium-game-thai.firebaseapp.com",
    projectId: "medium-game-thai",
    storageBucket: "medium-game-thai.firebasestorage.app",
    messagingSenderId: "713443937258",
    appId: "1:713443937258:web:ee6112e6ad08b4c2f5c093",
    measurementId: "G-96JQ7E67CM"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// --- Word Bank (Thai) ---
const WORD_BANK = [
    "ทะเล", "ภูเขา", "ความรัก", "เงิน", "เวลา", "กาแฟ", "แมว", "สุนัข", "โรงเรียน",
    "ผี", "มนุษย์ต่างดาว", "รถไฟ", "เครื่องบิน", "อินเทอร์เน็ต", "ดนตรี", "ไฟ", "น้ำแข็ง",
    "ทองคำ", "ระเบิด", "ซูเปอร์ฮีโร่", "หมอ", "ดาบ", "เวทมนตร์", "กระจก", "นาฬิกา",
    "ฝน", "ดวงอาทิตย์", "ดวงจันทร์", "ป่า", "เมือง", "รองเท้า", "แว่นตา", "หนังสือ",
    "คอมพิวเตอร์", "เกม", "พิซซ่า", "ซูชิ", "ต้มยำกุ้ง", "ช้าง", "มังกร", "ซอมบี้",
    "หวย", "รถติด", "วันหยุด", "เจ้านาย", "แฟนเก่า", "หมูกระทะ", "ชานมไข่มุก"
];

// --- Sound Manager ---
const playSound = (type) => {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;

    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;

    if (type === 'tick') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, now);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
    } else if (type === 'success') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now); // C5
        osc.frequency.setValueAtTime(659.25, now + 0.1); // E5
        osc.frequency.setValueAtTime(783.99, now + 0.2); // G5
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.6);
        osc.start(now);
        osc.stop(now + 0.6);
    } else if (type === 'fail') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.linearRampToValueAtTime(100, now + 0.3);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.3);
    } else if (type === 'start') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.1);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.5);
        osc.start(now);
        osc.stop(now + 0.5);
    }
};

// --- Helper Functions ---
const generateRoomCode = () => Math.random().toString(36).substring(2, 8).toUpperCase();
const getRandomWord = () => WORD_BANK[Math.floor(Math.random() * WORD_BANK.length)];

// --- Main Component ---
export default function MediumGame() {
    const [user, setUser] = useState(null);
    const [view, setView] = useState('lobby');
    const [roomCode, setRoomCode] = useState('');
    const [playerName, setPlayerName] = useState('');
    const [gameState, setGameState] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // Game Input State
    const [myGuess, setMyGuess] = useState('');
    const [myCustomWord, setMyCustomWord] = useState(''); // For custom mode
    const [inputError, setInputError] = useState('');
    const [showHistory, setShowHistory] = useState(false);
    const [historyPage, setHistoryPage] = useState(1);
    const [soundEnabled, setSoundEnabled] = useState(true);

    // Ref to track round changes
    const lastRoundKey = useRef('');

    // Timer State (Local)
    const [timeLeft, setTimeLeft] = useState(null);

    // --- Auth & Init ---
    useEffect(() => {
        const initAuth = async () => {
            try {
                if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
                    await signInWithCustomToken(auth, __initial_auth_token);
                } else {
                    await signInAnonymously(auth);
                }
            } catch (err) {
                console.error("Auth error", err);
                setError("การเชื่อมต่อมีปัญหา กรุณารีเฟรช");
            }
        };
        initAuth();
        const unsubscribe = onAuthStateChanged(auth, (u) => setUser(u));
        return () => unsubscribe();
    }, []);

    // --- Firestore Listener ---
    useEffect(() => {
        if (!user || !roomCode || view !== 'room') return;

        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);

        const unsubscribe = onSnapshot(roomRef, (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                setGameState(data);
            } else {
                setError("ห้องนี้ถูกลบหรือไม่มีอยู่จริง");
                setView('lobby');
                setGameState(null);
            }
        }, (err) => {
            console.error("Snapshot error:", err);
            setError("เกิดข้อผิดพลาดในการดึงข้อมูล");
        });

        return () => unsubscribe();
    }, [user, roomCode, view]);

    // --- FIX: Auto-Start Custom Round (Host Watcher) ---
    useEffect(() => {
        // Only Host runs this check to avoid race conditions
        if (!gameState || !user || gameState.host !== user.uid) return;

        if (gameState.status === 'collecting_words') {
            // Check if all players have submitted a word
            const allSubmitted = gameState.players.every(p => gameState.customWords && gameState.customWords[p.uid]);

            if (allSubmitted) {
                // Use a timeout to let users see the "Submitted" green check for a moment
                const timer = setTimeout(() => {
                    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);
                    startCustomRoundLogic(gameState.customWords, roomRef);
                }, 1500);
                return () => clearTimeout(timer);
            }
        }
    }, [gameState?.customWords, gameState?.status, gameState?.players, gameState?.host, user?.uid]);


    // --- Auto-Reset Input, Timer & Sound Trigger Logic ---
    useEffect(() => {
        if (gameState) {
            const currentKey = `${gameState.roundId}-${gameState.attempt}-${gameState.status}`;
            if (currentKey !== lastRoundKey.current) {
                setMyGuess('');
                setMyCustomWord(''); // Clear custom word input
                setInputError('');
                lastRoundKey.current = currentKey;

                // Sound Effects Triggers based on status change
                if (soundEnabled) {
                    if (gameState.status === 'playing') {
                        playSound('start');
                        setTimeLeft(gameState.settings?.timeLimit || 60);
                    } else if (gameState.status === 'collecting_words') {
                        playSound('start');
                        setTimeLeft(null);
                    } else if (gameState.matchResult === 'success') {
                        playSound('success');
                        setTimeLeft(null);
                    } else if (gameState.matchResult === 'fail' || gameState.matchResult === 'timeout') {
                        playSound('fail');
                        setTimeLeft(null);
                    } else if (gameState.status === 'attempt_summary') {
                        playSound('fail'); // Partial fail sound
                        setTimeLeft(null);
                    }
                } else {
                    setTimeLeft(null);
                }
            }
        }
    }, [gameState?.roundId, gameState?.attempt, gameState?.status, gameState?.matchResult]);

    // --- Timer Tick ---
    useEffect(() => {
        if (gameState?.status !== 'playing' || timeLeft === null) return;

        const timerId = setInterval(() => {
            setTimeLeft((prev) => {
                if (prev <= 1) {
                    clearInterval(timerId);
                    if (gameState.host === user.uid) {
                        handleTimeout();
                    }
                    return 0;
                }
                // Play tick sound for last 10 seconds
                if (prev <= 10 && soundEnabled) playSound('tick');
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(timerId);
    }, [timeLeft, gameState?.status, gameState?.host, user?.uid, soundEnabled]);

    const handleTimeout = async () => {
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);
        await updateDoc(roomRef, {
            status: 'round_end',
            matchResult: 'timeout',
            logs: arrayUnion({
                round: gameState.roundCount,
                attempt: gameState.attempt,
                cards: gameState.currentCards,
                guesses: gameState.guesses,
                result: 'timeout',
                score: 0
            })
        });
    };

    // --- Actions ---

    const createRoom = async () => {
        if (!playerName.trim()) return setError("กรุณาใส่ชื่อเล่น");
        setLoading(true);
        const code = generateRoomCode();
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', code);

        const initialState = {
            code,
            host: user.uid,
            status: 'waiting',
            settings: {
                maxRounds: 5,
                timeLimit: 60,
                maxAttempts: 3,
                gameMode: 'standard' // 'standard' or 'custom'
            },
            players: [{ uid: user.uid, name: playerName, score: 0 }],
            currentPair: [],
            currentCards: [],
            guesses: {},
            customWords: {}, // { uid: "word" }
            attempt: 1,
            roundId: 1,
            roundCount: 0,
            logs: []
        };

        try {
            await setDoc(roomRef, initialState);
            setRoomCode(code);
            setView('room');
        } catch (e) {
            console.error(e);
            setError("สร้างห้องไม่สำเร็จ");
        }
        setLoading(false);
    };

    const updateSettings = async (key, value) => {
        if (gameState.host !== user.uid) return;
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);
        await updateDoc(roomRef, {
            [`settings.${key}`]: value
        });
    };

    const joinRoom = async () => {
        if (!playerName.trim() || !roomCode.trim()) return setError("กรุณาใส่ชื่อและรหัสห้อง");
        setLoading(true);
        const code = roomCode.toUpperCase();
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', code);

        try {
            const docSnap = await getDoc(roomRef);
            if (docSnap.exists()) {
                const data = docSnap.data();
                if (data.status !== 'waiting') {
                    const isPlayer = data.players.some(p => p.uid === user.uid);
                    if (!isPlayer) {
                        setLoading(false);
                        return setError("เกมเริ่มไปแล้ว ไม่สามารถเข้าได้");
                    }
                }

                if (!data.players.some(p => p.uid === user.uid)) {
                    await updateDoc(roomRef, {
                        players: arrayUnion({ uid: user.uid, name: playerName, score: 0 })
                    });
                }
                setRoomCode(code);
                setView('room');
            } else {
                setError("ไม่พบห้องนี้");
            }
        } catch (e) {
            console.error(e);
            setError("เข้าร่วมไม่สำเร็จ");
        }
        setLoading(false);
    };

    const leaveRoom = () => {
        setGameState(null);
        setRoomCode('');
        setView('lobby');
        setMyGuess('');
        setError('');
    };

    // --- Game Flow Logic ---

    const startGame = async () => {
        if (gameState.players.length < 2) return setError("ต้องมีผู้เล่นอย่างน้อย 2 คน");
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);
        const allPlayerIds = gameState.players.map(p => p.uid);

        // Check Game Mode
        if (gameState.settings.gameMode === 'custom') {
            // Go to collecting phase
            await updateDoc(roomRef, {
                status: 'collecting_words',
                currentPair: allPlayerIds,
                roundCount: 1,
                customWords: {} // Clear previous
            });
        } else {
            // Standard Start
            await updateDoc(roomRef, {
                status: 'playing',
                currentPair: allPlayerIds,
                currentCards: [getRandomWord(), getRandomWord()],
                attempt: 1,
                guesses: {},
                roundId: Date.now(),
                roundCount: 1
            });
        }
    };

    // --- Custom Mode: Submit Word ---
    const submitCustomWord = async () => {
        if (!myCustomWord.trim()) return;
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);

        // Use dot notation to update specific key without overwriting others
        await updateDoc(roomRef, {
            [`customWords.${user.uid}`]: myCustomWord.trim()
        });

        // Note: Transition logic is now handled by the Host's useEffect watcher
    };

    const startCustomRoundLogic = async (wordsMap, roomRef) => {
        const words = Object.values(wordsMap);
        let card1, card2;

        if (words.length < 2) {
            // Fallback if something weird
            card1 = getRandomWord();
            card2 = getRandomWord();
        } else {
            // Shuffle and pick 2
            const shuffled = words.sort(() => 0.5 - Math.random());
            card1 = shuffled[0];
            card2 = shuffled[1];
        }

        await updateDoc(roomRef, {
            status: 'playing',
            currentCards: [card1, card2],
            attempt: 1,
            guesses: {},
            roundId: Date.now()
        });
    };

    // --- Standard Game Logic ---

    const checkDuplicate = (word) => {
        if (!gameState) return false;
        const cleanWord = word.trim();
        if (gameState.currentCards.includes(cleanWord)) return true;
        for (const log of gameState.logs) {
            if (log.cards.includes(cleanWord)) return true;
            if (log.guesses) {
                if (Object.values(log.guesses).includes(cleanWord)) return true;
            }
        }
        return false;
    };

    const submitGuess = async () => {
        if (!myGuess.trim()) return;
        if (checkDuplicate(myGuess)) {
            setInputError(`คำว่า "${myGuess}" ถูกใช้ไปแล้ว! ห้ามใช้คำซ้ำครับ`);
            return;
        }
        setInputError('');

        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);
        const updatedGuesses = { ...gameState.guesses, [user.uid]: myGuess.trim() };
        await updateDoc(roomRef, { guesses: updatedGuesses });

        const activePlayerIds = gameState.currentPair;
        const allAnswered = activePlayerIds.every(uid => updatedGuesses[uid]);

        if (allAnswered) {
            handlePartyMatchResult(updatedGuesses, activePlayerIds, roomRef);
        }
    };

    const handlePartyMatchResult = async (guesses, playerIds, roomRef) => {
        const values = playerIds.map(uid => guesses[uid].toLowerCase().trim());
        const firstValue = values[0];
        const allMatch = values.every(v => v === firstValue);

        const counts = {};
        values.forEach(v => { counts[v] = (counts[v] || 0) + 1 });
        const scoringPlayers = playerIds.filter(uid => {
            const guess = guesses[uid].toLowerCase().trim();
            return counts[guess] > 1;
        });

        const baseScore = Math.max(1, 6 - (gameState.attempt * 1.5));
        const scoreAdd = Math.floor(baseScore);

        let currentPlayers = [...gameState.players];
        if (scoringPlayers.length > 0) {
            currentPlayers = currentPlayers.map(p => {
                if (scoringPlayers.includes(p.uid)) {
                    return { ...p, score: p.score + scoreAdd };
                }
                return p;
            });
        }

        const logEntry = {
            round: gameState.roundCount,
            attempt: gameState.attempt,
            cards: gameState.currentCards,
            guesses: guesses,
            timestamp: Date.now()
        };

        if (allMatch) {
            await updateDoc(roomRef, {
                status: 'round_end',
                matchResult: 'success',
                players: currentPlayers,
                logs: arrayUnion({ ...logEntry, result: 'success', score: scoreAdd, word: firstValue })
            });
        } else {
            const maxAttempts = gameState.settings.maxAttempts || 3;
            if (gameState.attempt < maxAttempts) {
                await updateDoc(roomRef, {
                    status: 'attempt_summary',
                    players: currentPlayers,
                    logs: arrayUnion({ ...logEntry, result: 'partial', score: scoringPlayers.length > 0 ? scoreAdd : 0 })
                });
            } else {
                await updateDoc(roomRef, {
                    status: 'round_end',
                    matchResult: 'fail',
                    players: currentPlayers,
                    logs: arrayUnion({ ...logEntry, result: 'fail', score: 0 })
                });
            }
        }
    };

    const startNextAttempt = async () => {
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);

        const values = Object.values(gameState.guesses).map(v => v.trim());
        const uniqueWords = [...new Set(values)];

        let nextCards = [];
        if (uniqueWords.length >= 2) {
            const shuffled = uniqueWords.sort(() => 0.5 - Math.random());
            nextCards = [shuffled[0], shuffled[1]];
        } else {
            nextCards = [getRandomWord(), getRandomWord()];
        }

        await updateDoc(roomRef, {
            status: 'playing',
            attempt: gameState.attempt + 1,
            currentCards: nextCards,
            guesses: {}
        });
    };

    const nextRound = async () => {
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);

        if (gameState.roundCount >= gameState.settings.maxRounds) {
            await updateDoc(roomRef, { status: 'finished' });
            return;
        }

        // CHECK MODE
        if (gameState.settings.gameMode === 'custom') {
            // Go back to collecting words
            await updateDoc(roomRef, {
                status: 'collecting_words',
                customWords: {},
                attempt: 1,
                guesses: {},
                roundId: Date.now(),
                roundCount: gameState.roundCount + 1,
                matchResult: null
            });
        } else {
            // Standard Random
            const allPlayerIds = gameState.players.map(p => p.uid);
            await updateDoc(roomRef, {
                status: 'playing',
                currentPair: allPlayerIds,
                currentCards: [getRandomWord(), getRandomWord()],
                attempt: 1,
                guesses: {},
                roundId: Date.now(),
                roundCount: gameState.roundCount + 1,
                matchResult: null
            });
        }
    };

    const restartGame = async () => {
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);
        await updateDoc(roomRef, {
            status: 'waiting', // Back to waiting lobby to let host start again
            logs: [],
            players: gameState.players.map(p => ({ ...p, score: 0 }))
        });
    };

    const copyToClipboard = (text) => {
        // ... existing logic ...
        navigator.clipboard.writeText(text).catch(() => {
            const textArea = document.createElement("textarea");
            textArea.value = text;
            textArea.style.position = "fixed";
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            try { document.execCommand('copy'); } catch (err) { }
            document.body.removeChild(textArea);
        });
    };

    const toggleHistory = () => {
        if (!showHistory) {
            const maxRoundLog = gameState.logs.length > 0
                ? Math.max(...gameState.logs.map(l => l.round))
                : 1;
            setHistoryPage(maxRoundLog);
        }
        setShowHistory(!showHistory);
    };

    // --- Components ---
    const RoundSummaryList = ({ logs }) => (
        <div className="space-y-4">
            {logs.map((log, idx) => (
                <div key={idx} className="border-b border-white/10 pb-4 last:border-0 last:pb-0">
                    <div className="flex justify-between text-xs text-gray-400 mb-2">
                        <span>ความพยายามครั้งที่ {log.attempt}</span>
                        <span>โจทย์: {log.cards.join(" + ")}</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {Object.entries(log.guesses || {}).map(([uid, word]) => {
                            const p = gameState.players.find(pl => pl.uid === uid);
                            return (
                                <div key={uid} className="flex justify-between bg-white/5 px-3 py-1 rounded border border-white/5">
                                    <span className="text-gray-400 text-xs truncate mr-2">{p?.name}</span>
                                    <span className="text-white font-bold text-sm truncate">{word}</span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ))}
        </div>
    );

    if (!user) return <div className="min-h-screen bg-purple-900 flex items-center justify-center text-white">กำลังโหลดระบบ...</div>;

    // LOBBY
    if (view === 'lobby') {
        return (
            <div className="min-h-screen bg-gradient-to-br from-purple-900 via-indigo-900 to-blue-900 flex flex-col items-center justify-center p-4 font-sans text-white">
                <div className="w-full max-w-md bg-white/10 backdrop-blur-md rounded-2xl p-8 shadow-2xl border border-white/20">
                    <div className="flex justify-center mb-6">
                        <div className="bg-purple-500 p-4 rounded-full shadow-lg shadow-purple-500/50">
                            <Brain size={48} className="text-white" />
                        </div>
                    </div>
                    <h1 className="text-4xl font-bold text-center mb-2 text-transparent bg-clip-text bg-gradient-to-r from-purple-300 to-pink-300">จิตสัมผัส</h1>
                    <p className="text-center text-gray-300 mb-8">เกมอ่านใจ Party Game</p>

                    {error && (
                        <div className="mb-4 bg-red-500/20 border border-red-500/50 p-3 rounded text-red-200 text-sm flex items-center gap-2">
                            <AlertCircle size={16} /> {error}
                        </div>
                    )}

                    <div className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-1">ชื่อเล่นของคุณ</label>
                            <input
                                type="text"
                                value={playerName}
                                onChange={(e) => setPlayerName(e.target.value)}
                                className="w-full bg-black/30 border border-purple-500/30 rounded-lg px-4 py-3 focus:outline-none focus:border-purple-400 transition text-white placeholder-gray-500"
                                placeholder="เช่น พี่เอก, น้องบี"
                            />
                        </div>

                        <button
                            onClick={createRoom}
                            disabled={loading}
                            className="w-full bg-purple-600 hover:bg-purple-500 text-white py-3 rounded-lg font-bold transition disabled:opacity-50 shadow-lg shadow-purple-900/50"
                        >
                            สร้างห้องใหม่
                        </button>

                        <div className="relative my-4">
                            <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-white/10"></div></div>
                            <div className="relative flex justify-center text-xs uppercase"><span className="bg-transparent px-2 text-gray-400">หรือเข้าร่วม</span></div>
                        </div>

                        <div className="flex gap-2">
                            <input
                                type="text"
                                value={roomCode}
                                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                                className="flex-1 bg-black/30 border border-purple-500/30 rounded-lg px-4 py-3 focus:outline-none focus:border-purple-400 transition text-white placeholder-gray-500 uppercase tracking-widest"
                                placeholder="รหัสห้อง"
                            />
                            <button
                                onClick={joinRoom}
                                disabled={loading}
                                className="bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-3 rounded-lg font-bold transition disabled:opacity-50"
                            >
                                เข้าร่วม
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (!gameState) return <div className="min-h-screen bg-purple-900 flex items-center justify-center text-white">กำลังเข้าห้อง...</div>;

    const isHost = gameState.host === user.uid;
    const isFinished = gameState.status === 'finished';
    const isAttemptSummary = gameState.status === 'attempt_summary';
    const isCollectingWords = gameState.status === 'collecting_words';

    const myName = gameState.players.find(p => p.uid === user.uid)?.name;
    const mySubmittedGuess = gameState.guesses?.[user.uid];
    const isSubmitted = !!mySubmittedGuess;
    const activePlayers = gameState.players;
    const pendingCount = activePlayers.length - Object.keys(gameState.guesses).length;

    // History logic
    const totalLogRounds = gameState.logs.length > 0
        ? [...new Set(gameState.logs.map(l => l.round))].sort((a, b) => a - b)
        : [];
    const currentRoundLogs = gameState.logs.filter(l => l.round === historyPage);
    const hasPrevPage = historyPage > 1;
    const hasNextPage = historyPage < Math.max(...totalLogRounds, 1);

    const roundSummaryLogs = gameState.logs
        .filter(l => l.round === gameState.roundCount)
        .sort((a, b) => a.attempt - b.attempt);

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-950 to-slate-900 text-white font-sans pb-10 relative">

            {/* History Modal */}
            {showHistory && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex justify-center items-start pt-20 p-4 overflow-y-auto" onClick={() => setShowHistory(false)}>
                    <div className="bg-slate-800 w-full max-w-2xl rounded-2xl p-6 border border-white/10 shadow-2xl min-h-[50vh] flex flex-col" onClick={e => e.stopPropagation()}>
                        <div className="flex justify-between items-center mb-6">
                            <h2 className="text-2xl font-bold flex items-center gap-2"><History /> ประวัติการเล่น</h2>
                            <button onClick={() => setShowHistory(false)} className="p-2 hover:bg-white/10 rounded-full"><XCircle /></button>
                        </div>

                        <div className="flex justify-between items-center mb-4 bg-black/20 p-2 rounded-lg">
                            <button
                                disabled={!hasPrevPage}
                                onClick={() => setHistoryPage(p => p - 1)}
                                className="p-2 hover:bg-white/10 rounded disabled:opacity-30 disabled:cursor-not-allowed flex items-center"
                            >
                                <ChevronLeft size={20} /> ก่อนหน้า
                            </button>
                            <span className="font-bold text-purple-300">รอบที่ {historyPage}</span>
                            <button
                                disabled={!hasNextPage}
                                onClick={() => setHistoryPage(p => p + 1)}
                                className="p-2 hover:bg-white/10 rounded disabled:opacity-30 disabled:cursor-not-allowed flex items-center"
                            >
                                ถัดไป <ChevronRight size={20} />
                            </button>
                        </div>

                        <div className="space-y-6 flex-1">
                            {currentRoundLogs.length > 0 ? (
                                <RoundSummaryList logs={currentRoundLogs} />
                            ) : (
                                <div className="text-center text-gray-500 py-12 flex flex-col items-center">
                                    <Clock size={48} className="mb-4 opacity-50" />
                                    <p>ยังไม่มีข้อมูลในรอบนี้</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Header */}
            <div className="bg-black/20 backdrop-blur-md border-b border-white/10 p-4 flex justify-between items-center sticky top-0 z-10">
                <div className="flex items-center gap-2">
                    <button onClick={leaveRoom} className="p-2 bg-red-500/20 hover:bg-red-500/40 rounded-lg text-red-200 transition flex items-center gap-1 text-sm mr-2">
                        <LogOut size={16} /> <span className="hidden sm:inline">ออก</span>
                    </button>
                    <Brain className="text-purple-400" />
                    <span className="font-bold text-lg hidden sm:inline">Medium</span>
                </div>
                <div className="flex items-center gap-4 bg-white/5 rounded-full px-4 py-1 border border-white/10">
                    <span className="text-gray-400 text-sm">ROOM:</span>
                    <span className="font-mono font-bold tracking-wider text-yellow-400">{gameState.code}</span>
                    <button onClick={() => copyToClipboard(gameState.code)} className="hover:text-white text-gray-400 active:text-green-400 transition">
                        <Copy size={14} />
                    </button>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={() => setSoundEnabled(!soundEnabled)} className="p-2 hover:bg-white/10 rounded-full transition">
                        {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
                    </button>
                    <button onClick={toggleHistory} className="p-2 bg-blue-500/20 hover:bg-blue-500/40 text-blue-200 rounded-lg transition flex items-center gap-2">
                        <History size={18} />
                    </button>
                    <div className="w-8 h-8 rounded-full bg-purple-600 flex items-center justify-center font-bold">
                        {myName?.[0]}
                    </div>
                </div>
            </div>

            <div className="max-w-5xl mx-auto p-4 space-y-6">

                {/* GAME FINISHED SCREEN */}
                {isFinished && (
                    <div className="text-center py-12 bg-black/40 rounded-3xl border border-white/10 mt-10">
                        <Sparkles className="w-24 h-24 text-yellow-400 mx-auto mb-6 animate-pulse" />
                        <h2 className="text-5xl font-bold text-white mb-4">จบเกม!</h2>
                        <div className="max-w-md mx-auto bg-white/10 rounded-2xl p-6 mb-8">
                            <h3 className="text-xl font-bold mb-4 text-purple-300">อันดับคะแนน</h3>
                            {[...gameState.players].sort((a, b) => b.score - a.score).map((p, idx) => (
                                <div key={p.uid} className="flex justify-between items-center border-b border-white/10 py-3 last:border-0">
                                    <div className="flex items-center gap-3">
                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold ${idx === 0 ? 'bg-yellow-500 text-black' : 'bg-gray-700'}`}>
                                            {idx + 1}
                                        </div>
                                        <span>{p.name}</span>
                                    </div>
                                    <span className="text-2xl font-bold">{p.score}</span>
                                </div>
                            ))}
                        </div>
                        <div className="flex gap-4 justify-center">
                            <button onClick={toggleHistory} className="bg-blue-600 hover:bg-blue-500 px-6 py-3 rounded-full font-bold">ดูประวัติ</button>
                            {isHost && <button onClick={restartGame} className="bg-green-600 hover:bg-green-500 px-6 py-3 rounded-full font-bold">กลับหน้าหลัก</button>}
                        </div>
                    </div>
                )}

                {/* WAITING LOBBY */}
                {gameState.status === 'waiting' && !isFinished && (
                    <div className="text-center py-10">
                        <h2 className="text-3xl font-bold mb-2 animate-pulse">รวมพลคนพลังจิต...</h2>

                        {isHost ? (
                            <div className="bg-black/30 p-6 rounded-xl border border-white/10 max-w-lg mx-auto my-8 text-left">
                                <h3 className="text-purple-300 font-bold mb-4 flex items-center justify-center gap-2">
                                    <Settings size={18} /> ตั้งค่าห้อง (Host)
                                </h3>
                                <div className="grid gap-4">
                                    {/* Mode Selector */}
                                    <div className="flex items-center justify-between bg-white/5 p-3 rounded">
                                        <span className="text-gray-300 text-sm">โหมดเกม</span>
                                        <div className="flex bg-black/40 rounded p-1">
                                            <button
                                                onClick={() => updateSettings('gameMode', 'standard')}
                                                className={`px-3 py-1 rounded text-xs transition ${gameState.settings.gameMode === 'standard' ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'}`}
                                            >
                                                ปกติ (สุ่มคำ)
                                            </button>
                                            <button
                                                onClick={() => updateSettings('gameMode', 'custom')}
                                                className={`px-3 py-1 rounded text-xs transition ${gameState.settings.gameMode === 'custom' ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'}`}
                                            >
                                                กำหนดเอง
                                            </button>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between bg-white/5 p-3 rounded">
                                        <span className="text-gray-300 text-sm">จำนวนรอบ</span>
                                        <div className="flex items-center gap-3">
                                            <button onClick={() => updateSettings('maxRounds', Math.max(1, gameState.settings.maxRounds - 1))} className="p-1 bg-white/10 rounded hover:bg-white/20"><Minus size={16} /></button>
                                            <span className="font-mono w-8 text-center">{gameState.settings.maxRounds}</span>
                                            <button onClick={() => updateSettings('maxRounds', gameState.settings.maxRounds + 1)} className="p-1 bg-white/10 rounded hover:bg-white/20"><Plus size={16} /></button>
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-between bg-white/5 p-3 rounded">
                                        <span className="text-gray-300 text-sm">เวลาต่อรอบ (วินาที)</span>
                                        <div className="flex items-center gap-3">
                                            <button onClick={() => updateSettings('timeLimit', Math.max(10, gameState.settings.timeLimit - 10))} className="p-1 bg-white/10 rounded hover:bg-white/20"><Minus size={16} /></button>
                                            <span className="font-mono w-8 text-center">{gameState.settings.timeLimit}</span>
                                            <button onClick={() => updateSettings('timeLimit', gameState.settings.timeLimit + 10)} className="p-1 bg-white/10 rounded hover:bg-white/20"><Plus size={16} /></button>
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-between bg-white/5 p-3 rounded">
                                        <span className="text-gray-300 text-sm">โอกาสทาย (ครั้ง)</span>
                                        <div className="flex items-center gap-3">
                                            <button onClick={() => updateSettings('maxAttempts', Math.max(1, gameState.settings.maxAttempts - 1))} className="p-1 bg-white/10 rounded hover:bg-white/20"><Minus size={16} /></button>
                                            <span className="font-mono w-8 text-center">{gameState.settings.maxAttempts}</span>
                                            <button onClick={() => updateSettings('maxAttempts', gameState.settings.maxAttempts + 1)} className="p-1 bg-white/10 rounded hover:bg-white/20"><Plus size={16} /></button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="text-gray-400 mb-8 text-sm bg-black/20 inline-block px-4 py-2 rounded-full">
                                <span className="text-purple-300 font-bold mr-2">
                                    {gameState.settings.gameMode === 'custom' ? 'โหมดกำหนดเอง' : 'โหมดปกติ'}
                                </span>
                                | {gameState.settings.maxRounds} รอบ | {gameState.settings.timeLimit} วิ/รอบ
                            </div>
                        )}

                        <div className="flex flex-wrap justify-center gap-4 mb-8">
                            {gameState.players.map(p => (
                                <div key={p.uid} className="bg-white/10 border border-white/20 rounded-xl p-4 w-32 flex flex-col items-center animate-in zoom-in duration-300">
                                    <div className="w-12 h-12 bg-gradient-to-tr from-purple-500 to-pink-500 rounded-full flex items-center justify-center text-xl font-bold mb-2 shadow-lg">
                                        {p.name[0]}
                                    </div>
                                    <span className="truncate w-full text-center">{p.name}</span>
                                    <div className="mt-2 px-2 py-0.5 bg-black/40 rounded-full text-xs text-yellow-400 font-mono">{p.score} pts</div>
                                </div>
                            ))}
                        </div>

                        {isHost && gameState.players.length >= 2 ? (
                            <button
                                onClick={startGame}
                                className="bg-green-600 hover:bg-green-500 text-white px-8 py-4 rounded-full font-bold text-xl shadow-lg shadow-green-900/50 transition transform hover:scale-105 flex items-center gap-2 mx-auto"
                            >
                                <Play fill="currentColor" /> เริ่มเกม
                            </button>
                        ) : (
                            <div className="text-gray-400">
                                {gameState.players.length < 2 ? "ต้องการผู้เล่นอย่างน้อย 2 คน" : "รอหัวหน้าห้องเริ่มเกม"}
                            </div>
                        )}
                    </div>
                )}

                {/* COLLECTING WORDS PHASE (Custom Mode) */}
                {isCollectingWords && !isFinished && (
                    <div className="max-w-2xl mx-auto text-center py-10">
                        <h2 className="text-3xl font-bold mb-4 animate-pulse flex justify-center items-center gap-2">
                            <PenLine /> รอบที่ {gameState.roundCount}: เตรียมคำศัพท์
                        </h2>
                        <p className="text-gray-300 mb-8">ทุกคนต้องส่งคำศัพท์คนละ 1 คำ เกมจะสุ่มมาเล่น 2 คำครับ</p>

                        <div className="bg-white/10 p-8 rounded-3xl border border-white/10 mb-8">
                            {!gameState.customWords?.[user.uid] ? (
                                <div className="space-y-4">
                                    <input
                                        type="text"
                                        value={myCustomWord}
                                        onChange={(e) => setMyCustomWord(e.target.value)}
                                        className="w-full text-center text-2xl font-bold bg-black/40 border-2 border-purple-500/50 rounded-2xl py-4 focus:outline-none focus:border-purple-400 text-white placeholder-gray-600"
                                        placeholder="พิมพ์คำศัพท์ของคุณ..."
                                        autoFocus
                                        onKeyDown={e => e.key === 'Enter' && submitCustomWord()}
                                    />
                                    <button
                                        onClick={submitCustomWord}
                                        className="w-full bg-purple-600 hover:bg-purple-500 text-white font-bold py-3 rounded-xl shadow-lg"
                                    >
                                        ส่งคำศัพท์
                                    </button>
                                </div>
                            ) : (
                                <div className="py-8 text-green-400 flex flex-col items-center gap-2">
                                    <CheckCircle2 size={48} />
                                    <span className="text-xl font-bold">ส่งเรียบร้อย!</span>
                                    <span className="text-white/50 text-sm">คำของคุณ: "{gameState.customWords[user.uid]}"</span>
                                </div>
                            )}
                        </div>

                        <div className="bg-black/20 rounded-xl p-4">
                            <h4 className="text-gray-400 text-sm mb-4">สถานะการส่ง ({Object.keys(gameState.customWords || {}).length}/{gameState.players.length})</h4>
                            <div className="flex flex-wrap justify-center gap-4">
                                {gameState.players.map(p => {
                                    const hasSubmitted = !!gameState.customWords?.[p.uid];
                                    return (
                                        <div key={p.uid} className={`flex flex-col items-center transition-all ${hasSubmitted ? 'opacity-100' : 'opacity-50'}`}>
                                            <div className={`w-10 h-10 rounded-full flex items-center justify-center mb-1 ${hasSubmitted ? 'bg-green-500 text-white' : 'bg-gray-700'}`}>
                                                {hasSubmitted ? <CheckCircle2 size={16} /> : <PenLine size={16} />}
                                            </div>
                                            <span className="text-xs">{p.name}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                )}

                {/* ACTIVE GAME */}
                {(gameState.status === 'playing' || gameState.status === 'round_end' || isAttemptSummary) && !isFinished && (
                    <>
                        {/* Round Info & Timer */}
                        <div className="flex flex-col md:flex-row justify-between items-center mb-6 gap-4">
                            <div className="bg-black/30 px-6 py-2 rounded-full flex items-center gap-4 border border-white/10">
                                <span className="text-gray-400 text-sm uppercase">
                                    รอบที่ <span className="text-white font-bold text-lg">{gameState.roundCount}</span> / {gameState.settings.maxRounds}
                                </span>
                                <div className="h-4 w-px bg-white/20"></div>
                                <div className="flex items-center gap-2">
                                    <span className="text-purple-300 font-bold">โอกาส {gameState.attempt}/{gameState.settings.maxAttempts}</span>
                                    <div className="flex gap-1">
                                        {[...Array(gameState.settings.maxAttempts)].map((_, i) => (
                                            <div key={i} className={`w-2 h-2 rounded-full ${i + 1 <= gameState.attempt ? 'bg-red-500' : 'bg-gray-700'}`} />
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {timeLeft !== null && gameState.status === 'playing' && (
                                <div className={`text-2xl font-mono font-bold flex items-center gap-2 ${timeLeft <= 10 ? 'text-red-500 animate-pulse' : 'text-green-400'}`}>
                                    <Clock /> {timeLeft}s
                                </div>
                            )}
                        </div>

                        {/* The Cards */}
                        <div className="flex flex-col md:flex-row justify-center items-center gap-4 md:gap-8 py-6">
                            {gameState.currentCards.map((card, idx) => (
                                <React.Fragment key={idx}>
                                    {idx > 0 && <div className="bg-white/5 rounded-full p-3 border border-white/10"><Zap size={24} className="text-yellow-400 animate-pulse" /></div>}
                                    <div className="relative group w-full md:w-auto">
                                        <div className={`absolute -inset-1 bg-gradient-to-r ${idx === 0 ? 'from-blue-600 to-cyan-600' : 'from-pink-600 to-purple-600'} rounded-xl blur opacity-25 group-hover:opacity-75 transition duration-500`}></div>
                                        <div className={`relative bg-slate-800 w-full md:w-72 h-48 rounded-xl border-2 ${idx === 0 ? 'border-blue-500/30' : 'border-pink-500/30'} flex flex-col items-center justify-center p-6 shadow-2xl`}>
                                            <span className={`${idx === 0 ? 'text-blue-300' : 'text-pink-300'} text-xs uppercase mb-2 tracking-widest opacity-50`}>คำใบ้ที่ {idx + 1}</span>
                                            <span className="text-4xl font-bold text-white text-center break-words w-full">{card}</span>
                                        </div>
                                    </div>
                                </React.Fragment>
                            ))}
                        </div>

                        {/* Game Area */}
                        <div className="max-w-4xl mx-auto">
                            {gameState.status === 'round_end' ? (
                                <div className="text-center animate-in zoom-in duration-300 bg-black/20 p-8 rounded-3xl border border-white/10">
                                    {/* ROUND RESULT HEADER */}
                                    {gameState.matchResult === 'success' ? (
                                        <div className="mb-8">
                                            <Sparkles className="w-20 h-20 text-green-400 mx-auto mb-4 animate-spin-slow" />
                                            <h2 className="text-4xl font-bold text-green-400 mb-2">สุดยอด! ใจตรงกันหมด!</h2>
                                            <p className="text-gray-300">ทุกคนได้รับคะแนนเต็ม</p>
                                        </div>
                                    ) : gameState.matchResult === 'timeout' ? (
                                        <div className="mb-8">
                                            <div className="text-6xl mb-4">⏰</div>
                                            <h2 className="text-3xl font-bold text-orange-400 mb-2">หมดเวลา!</h2>
                                            <p className="text-red-300">รอบนี้ถือว่าฟาวล์</p>
                                        </div>
                                    ) : (
                                        <div className="mb-8">
                                            <div className="text-6xl mb-4">💥</div>
                                            <h2 className="text-3xl font-bold text-red-400 mb-2">ยังไม่ครบทุกคน</h2>
                                            {gameState.attempt >= gameState.settings.maxAttempts ?
                                                <p className="text-red-300">จบเกมรอบนี้ (ครบโควต้าทายแล้ว)</p> :
                                                <p className="text-yellow-300 animate-pulse">แต่ใครตอบตรงกันได้คะแนนนะ! ไปลุ้นต่อ...</p>
                                            }
                                        </div>
                                    )}

                                    {/* --- FULL ROUND SUMMARY AT END --- */}
                                    <div className="bg-black/30 rounded-xl p-6 mb-8 border border-white/5 text-left">
                                        <h3 className="text-purple-300 font-bold mb-4 flex items-center gap-2"><History size={16} /> สรุปผลรอบนี้</h3>
                                        <RoundSummaryList logs={roundSummaryLogs} />
                                    </div>

                                    {isHost && (
                                        <button onClick={nextRound} className="bg-white text-purple-900 px-8 py-3 rounded-full font-bold hover:bg-gray-200 transition shadow-lg">
                                            {gameState.matchResult === 'success' || gameState.matchResult === 'timeout' || gameState.attempt >= gameState.settings.maxAttempts ? "รอบต่อไป" : "ไปลุ้นต่อ..."} &rarr;
                                        </button>
                                    )}
                                    {!isHost && <p className="text-gray-400 animate-pulse">รอหัวหน้าห้อง...</p>}
                                </div>
                            ) : isAttemptSummary ? (
                                // --- INTERMEDIATE ATTEMPT SUMMARY SCREEN ---
                                <div className="text-center animate-in zoom-in duration-300 bg-black/20 p-8 rounded-3xl border border-white/10">
                                    <div className="mb-6">
                                        <div className="text-6xl mb-4">🤔</div>
                                        <h2 className="text-2xl font-bold text-yellow-400 mb-2">ยังไม่ตรงกันเป๊ะ...</h2>
                                        <p className="text-gray-300">สรุปผลครั้งที่ {gameState.attempt}</p>
                                    </div>

                                    {/* Show Full History of this Round (including current attempt) */}
                                    <div className="bg-black/30 rounded-xl p-6 mb-8 border border-white/5 text-left">
                                        <h3 className="text-purple-300 font-bold mb-4 flex items-center gap-2"><History size={16} /> ประวัติการตอบในรอบนี้</h3>
                                        <RoundSummaryList logs={roundSummaryLogs} />
                                    </div>

                                    {isHost && (
                                        <button onClick={startNextAttempt} className="bg-white text-purple-900 px-8 py-3 rounded-full font-bold hover:bg-gray-200 transition shadow-lg flex items-center gap-2 mx-auto">
                                            เริ่มครั้งที่ {gameState.attempt + 1} <ArrowRight size={18} />
                                        </button>
                                    )}
                                    {!isHost && <p className="text-gray-400 animate-pulse">รอหัวหน้าห้องเริ่มครั้งถัดไป...</p>}
                                </div>
                            ) : (
                                <div className="space-y-8">
                                    {/* Input Area */}
                                    <div className="bg-white/5 backdrop-blur-sm rounded-3xl p-8 border border-white/10 shadow-xl text-center max-w-xl mx-auto relative overflow-hidden">
                                        {inputError && (
                                            <div className="absolute top-0 left-0 right-0 bg-red-500/90 text-white py-2 text-sm flex items-center justify-center gap-2 animate-in slide-in-from-top">
                                                <Ban size={16} /> {inputError}
                                            </div>
                                        )}

                                        {isSubmitted ? (
                                            <div className="py-4">
                                                <div className="w-16 h-16 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4 animate-bounce">
                                                    <CheckCircle2 size={32} className="text-white" />
                                                </div>
                                                <h3 className="text-xl font-bold text-white mb-1">ส่งคำตอบแล้ว!</h3>
                                                <p className="text-gray-400">คำตอบของคุณ: <span className="text-purple-300 font-bold">"{mySubmittedGuess}"</span></p>
                                                <p className="text-sm text-gray-500 mt-4 animate-pulse">รอเพื่อนอีก {pendingCount} คน...</p>
                                            </div>
                                        ) : (
                                            <div className="space-y-4 mt-2">
                                                <h3 className="text-xl font-bold flex items-center justify-center gap-2 text-gray-200">
                                                    <MessageCircle size={20} />
                                                    คิดคำที่เชื่อมโยง 2 คำข้างบน!
                                                </h3>
                                                <input
                                                    type="text"
                                                    value={myGuess}
                                                    onChange={e => {
                                                        setMyGuess(e.target.value);
                                                        setInputError('');
                                                    }}
                                                    className={`w-full text-center text-3xl font-bold bg-black/40 border-2 ${inputError ? 'border-red-500' : 'border-purple-500/50'} rounded-2xl py-6 focus:outline-none focus:border-purple-400 text-white placeholder-gray-600 transition-all`}
                                                    placeholder="พิมพ์คำตอบ..."
                                                    autoFocus
                                                    onKeyDown={e => e.key === 'Enter' && submitGuess()}
                                                />
                                                <button
                                                    onClick={submitGuess}
                                                    className="w-full bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white font-bold py-4 rounded-xl shadow-lg transition transform hover:scale-[1.02]"
                                                >
                                                    ส่งคำตอบ (แก้ไม่ได้นะ!)
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* Status Grid */}
                                    <div className="bg-black/20 rounded-2xl p-6 border border-white/5">
                                        <h4 className="text-gray-400 text-sm mb-4 text-center uppercase tracking-widest">สถานะผู้เล่น</h4>
                                        <div className="flex flex-wrap justify-center gap-4">
                                            {activePlayers.map(p => {
                                                const hasAnswered = !!gameState.guesses[p.uid];
                                                return (
                                                    <div key={p.uid} className={`flex flex-col items-center transition-all duration-500 ${hasAnswered ? 'opacity-100 scale-110' : 'opacity-50'}`}>
                                                        <div className={`w-12 h-12 rounded-full flex items-center justify-center mb-2 border-2 ${hasAnswered ? 'bg-green-500 border-green-400' : 'bg-gray-700 border-gray-600'}`}>
                                                            {hasAnswered ? <CheckCircle2 size={20} /> : <Clock size={20} className="animate-pulse" />}
                                                        </div>
                                                        <span className="text-xs font-bold">{p.name}</span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}