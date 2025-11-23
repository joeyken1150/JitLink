import React, { useState, useEffect, useRef } from 'react';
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
    arrayUnion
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
    Clock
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

// --- Helper Functions ---
const generateRoomCode = () => Math.random().toString(36).substring(2, 8).toUpperCase();
const getRandomWord = () => WORD_BANK[Math.floor(Math.random() * WORD_BANK.length)];

// --- Main Component ---
export default function MediumGame() {
    const [user, setUser] = useState(null);
    const [view, setView] = useState('lobby'); // lobby, room
    const [roomCode, setRoomCode] = useState('');
    const [playerName, setPlayerName] = useState('');
    const [gameState, setGameState] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // Game Input State
    const [myGuess, setMyGuess] = useState('');

    // Ref to track round changes for clearing input
    const lastRoundKey = useRef('');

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
            }
        }, (err) => {
            console.error("Snapshot error:", err);
            setError("เกิดข้อผิดพลาดในการดึงข้อมูล");
        });

        return () => unsubscribe();
    }, [user, roomCode, view]);

    // --- Auto-Reset Input Logic ---
    useEffect(() => {
        if (gameState) {
            const currentKey = `${gameState.roundId}-${gameState.attempt}`;
            if (currentKey !== lastRoundKey.current) {
                setMyGuess('');
                lastRoundKey.current = currentKey;
            }
        }
    }, [gameState?.roundId, gameState?.attempt]);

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
            players: [{ uid: user.uid, name: playerName, score: 0 }],
            currentPair: [], // In party mode, this will hold ALL active players
            currentCards: [],
            guesses: {},
            attempt: 1,
            roundId: 1,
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

    // --- START GAME: PARTY MODE ---
    const startGame = async () => {
        if (gameState.players.length < 2) return setError("ต้องมีผู้เล่นอย่างน้อย 2 คน");

        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);

        // PARTY MODE: All players participate
        const allPlayerIds = gameState.players.map(p => p.uid);

        await updateDoc(roomRef, {
            status: 'playing',
            currentPair: allPlayerIds, // Everyone is in the "pair"
            currentCards: [getRandomWord(), getRandomWord()],
            attempt: 1,
            guesses: {},
            roundId: Date.now()
        });
    };

    const submitGuess = async () => {
        if (!myGuess.trim()) return;

        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);

        // Local optimization: immediately disable input
        const updatedGuesses = { ...gameState.guesses, [user.uid]: myGuess.trim() };

        await updateDoc(roomRef, {
            guesses: updatedGuesses
        });

        // Check if EVERYONE in the current game has answered
        const activePlayerIds = gameState.currentPair;
        const allAnswered = activePlayerIds.every(uid => updatedGuesses[uid]);

        if (allAnswered) {
            handlePartyMatchResult(updatedGuesses, activePlayerIds, roomRef);
        }
    };

    const handlePartyMatchResult = async (guesses, playerIds, roomRef) => {
        // Get all values
        const values = playerIds.map(uid => guesses[uid].toLowerCase().trim());

        // Check if all values are identical
        const firstValue = values[0];
        const allMatch = values.every(v => v === firstValue);

        // Find distinct words for next round (if fail)
        const uniqueWords = [...new Set(values)];

        if (allMatch) {
            // SUCCESS
            const scoreAdd = gameState.attempt === 1 ? 10 : gameState.attempt === 2 ? 5 : 2; // Higher scores for party mode

            // Update scores for EVERYONE
            const newPlayers = gameState.players.map(p => {
                if (playerIds.includes(p.uid)) {
                    return { ...p, score: p.score + scoreAdd };
                }
                return p;
            });

            await updateDoc(roomRef, {
                status: 'round_end',
                matchResult: 'success',
                players: newPlayers,
                logs: arrayUnion({
                    round: gameState.roundId,
                    word: firstValue,
                    result: 'success',
                    score: scoreAdd
                })
            });

        } else {
            // FAIL
            if (gameState.attempt < 3) {
                // Pick 2 distinct words from the answers for the next round
                let nextCards = [];
                if (uniqueWords.length >= 2) {
                    // Pick 2 random distinct words from answers
                    const shuffled = uniqueWords.sort(() => 0.5 - Math.random());
                    nextCards = [shuffled[0], shuffled[1]];
                } else {
                    // Rare edge case: Everyone matched except case/trim (handled by normalization above) 
                    // OR only 1 unique word but logic failed? (Shouldn't happen if allMatch is checked)
                    // Fallback: Keep 1 answer and pick 1 new random word? Or just keep old cards?
                    // Let's just pick 2 randoms from bank to keep flow moving if stuck
                    nextCards = [getRandomWord(), getRandomWord()];
                }

                setTimeout(async () => {
                    await updateDoc(roomRef, {
                        attempt: gameState.attempt + 1,
                        currentCards: nextCards,
                        guesses: {}
                    });
                }, 3000); // Longer delay to see everyone's answers
            } else {
                // GAME OVER FOR THIS ROUND
                await updateDoc(roomRef, {
                    status: 'round_end',
                    matchResult: 'fail',
                    logs: arrayUnion({
                        round: gameState.roundId,
                        result: 'fail',
                        score: 0
                    })
                });
            }
        }
    };

    const nextRound = async () => {
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);
        const allPlayerIds = gameState.players.map(p => p.uid);

        await updateDoc(roomRef, {
            status: 'playing',
            currentPair: allPlayerIds,
            currentCards: [getRandomWord(), getRandomWord()],
            attempt: 1,
            guesses: {},
            roundId: Date.now(),
            matchResult: null
        });
    };

    const copyToClipboard = (text) => {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
            document.execCommand('copy');
        } catch (err) {
            console.error('Fallback: Oops, unable to copy', err);
        }
        document.body.removeChild(textArea);
    };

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
                    <h1 className="text-4xl font-bold text-center mb-2 text-transparent bg-clip-text bg-gradient-to-r from-purple-300 to-pink-300">จิตสัมผัส (Party Mode)</h1>
                    <p className="text-center text-gray-300 mb-8">เล่นพร้อมกันทั้งวง ต้องตรงกันทุกคน!</p>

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

                        <div className="flex gap-2">
                            <button
                                onClick={createRoom}
                                disabled={loading}
                                className="flex-1 bg-purple-600 hover:bg-purple-500 text-white py-3 rounded-lg font-bold transition disabled:opacity-50 shadow-lg shadow-purple-900/50"
                            >
                                สร้างห้องใหม่
                            </button>
                        </div>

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
    const isPlaying = gameState.status === 'playing' || (gameState.status === 'waiting' && gameState.attempt > 1);
    const myName = gameState.players.find(p => p.uid === user.uid)?.name;
    const mySubmittedGuess = gameState.guesses?.[user.uid];
    const isSubmitted = !!mySubmittedGuess;

    // Group Logic Helpers
    const activePlayers = gameState.currentPair.map(uid => gameState.players.find(p => p.uid === uid)).filter(Boolean);
    const pendingCount = activePlayers.length - Object.keys(gameState.guesses).length;

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-950 to-slate-900 text-white font-sans pb-10">
            {/* Header */}
            <div className="bg-black/20 backdrop-blur-md border-b border-white/10 p-4 flex justify-between items-center sticky top-0 z-10">
                <div className="flex items-center gap-2">
                    <Brain className="text-purple-400" />
                    <span className="font-bold text-lg hidden sm:inline">จิตสัมผัส (Party)</span>
                </div>
                <div className="flex items-center gap-4 bg-white/5 rounded-full px-4 py-1 border border-white/10">
                    <span className="text-gray-400 text-sm">ROOM:</span>
                    <span className="font-mono font-bold tracking-wider text-yellow-400">{gameState.code}</span>
                    <button onClick={() => copyToClipboard(gameState.code)} className="hover:text-white text-gray-400 active:text-green-400 transition">
                        <Copy size={14} />
                    </button>
                </div>
                <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-purple-600 flex items-center justify-center font-bold">
                        {myName?.[0]}
                    </div>
                </div>
            </div>

            <div className="max-w-5xl mx-auto p-4 space-y-6">

                {/* WAITING LOBBY */}
                {gameState.status === 'waiting' && (
                    <div className="text-center py-10">
                        <h2 className="text-3xl font-bold mb-6 animate-pulse">รวมพลคนพลังจิต...</h2>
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
                                <Play fill="currentColor" /> เริ่มเกมพร้อมกัน!
                            </button>
                        ) : (
                            <div className="text-gray-400">
                                {gameState.players.length < 2 ? "ต้องการผู้เล่นอย่างน้อย 2 คน" : "รอหัวหน้าห้องเริ่มเกม"}
                            </div>
                        )}
                    </div>
                )}

                {/* ACTIVE GAME */}
                {(gameState.status === 'playing' || gameState.status === 'round_end') && (
                    <>
                        {/* Round Info */}
                        <div className="flex justify-center mb-4">
                            <div className="bg-black/30 px-6 py-2 rounded-full flex items-center gap-4 border border-white/10">
                                <span className="text-gray-400 text-sm uppercase">รอบที่ {Math.floor((gameState.roundId % 10000) / 10)}</span>
                                <div className="h-4 w-px bg-white/20"></div>
                                <div className="flex items-center gap-2">
                                    <span className="text-purple-300 font-bold">โอกาส {gameState.attempt}/3</span>
                                    <div className="flex gap-1">
                                        {[...Array(3)].map((_, i) => (
                                            <div key={i} className={`w-2 h-2 rounded-full ${i + 1 <= gameState.attempt ? 'bg-red-500' : 'bg-gray-700'}`} />
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* The Cards */}
                        <div className="flex flex-col md:flex-row justify-center items-center gap-4 md:gap-8 py-6">
                            <div className="relative group w-full md:w-auto">
                                <div className="absolute -inset-1 bg-gradient-to-r from-blue-600 to-cyan-600 rounded-xl blur opacity-25 group-hover:opacity-75 transition duration-500"></div>
                                <div className="relative bg-slate-800 w-full md:w-72 h-48 rounded-xl border-2 border-blue-500/30 flex flex-col items-center justify-center p-6 shadow-2xl">
                                    <span className="text-blue-300 text-xs uppercase mb-2 tracking-widest opacity-50">คำใบ้ที่ 1</span>
                                    <span className="text-4xl font-bold text-white text-center break-words w-full">{gameState.currentCards[0]}</span>
                                </div>
                            </div>

                            <div className="bg-white/5 rounded-full p-3 border border-white/10">
                                <Zap size={24} className="text-yellow-400 animate-pulse" />
                            </div>

                            <div className="relative group w-full md:w-auto">
                                <div className="absolute -inset-1 bg-gradient-to-r from-pink-600 to-purple-600 rounded-xl blur opacity-25 group-hover:opacity-75 transition duration-500"></div>
                                <div className="relative bg-slate-800 w-full md:w-72 h-48 rounded-xl border-2 border-pink-500/30 flex flex-col items-center justify-center p-6 shadow-2xl">
                                    <span className="text-pink-300 text-xs uppercase mb-2 tracking-widest opacity-50">คำใบ้ที่ 2</span>
                                    <span className="text-4xl font-bold text-white text-center break-words w-full">{gameState.currentCards[1]}</span>
                                </div>
                            </div>
                        </div>

                        {/* Game Area */}
                        <div className="max-w-4xl mx-auto">
                            {gameState.status === 'round_end' ? (
                                <div className="text-center animate-in zoom-in duration-300 bg-black/20 p-8 rounded-3xl border border-white/10">
                                    {gameState.matchResult === 'success' ? (
                                        <div className="mb-8">
                                            <Sparkles className="w-20 h-20 text-green-400 mx-auto mb-4 animate-spin-slow" />
                                            <h2 className="text-4xl font-bold text-green-400 mb-2">สุดยอด! ใจตรงกันหมด!</h2>
                                            <p className="text-gray-300 mb-6">ทุกคนได้รับคะแนนเต็ม</p>
                                        </div>
                                    ) : (
                                        <div className="mb-8">
                                            <div className="text-6xl mb-4">💥</div>
                                            <h2 className="text-3xl font-bold text-red-400 mb-2">วงแตก! ใจไม่ตรงกัน</h2>
                                            {gameState.attempt >= 3 ?
                                                <p className="text-red-300">จบเกมรอบนี้ ไม่มีใครได้คะแนน</p> :
                                                <p className="text-yellow-300 animate-pulse">เตรียมตัวแก้ตัวรอบหน้า ด้วยคำตอบของเพื่อน...</p>
                                            }
                                        </div>
                                    )}

                                    {/* Reveal Grid */}
                                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-8">
                                        {activePlayers.map(p => (
                                            <div key={p.uid} className={`p-4 rounded-xl border ${gameState.matchResult === 'success' ? 'bg-green-900/30 border-green-500/50' : 'bg-red-900/20 border-red-500/30'}`}>
                                                <div className="text-xs text-gray-400 mb-1">{p.name} ตอบ</div>
                                                <div className="text-xl font-bold text-white">{gameState.guesses[p.uid]}</div>
                                            </div>
                                        ))}
                                    </div>

                                    {isHost && (
                                        <button onClick={nextRound} className="bg-white text-purple-900 px-8 py-3 rounded-full font-bold hover:bg-gray-200 transition shadow-lg">
                                            {gameState.matchResult === 'success' || gameState.attempt >= 3 ? "เริ่มเกมใหม่" : "ไปลุ้นต่อ..."} &rarr;
                                        </button>
                                    )}
                                    {!isHost && <p className="text-gray-400 animate-pulse">รอหัวหน้าห้อง...</p>}
                                </div>
                            ) : (
                                <div className="space-y-8">
                                    {/* Input Area */}
                                    <div className="bg-white/5 backdrop-blur-sm rounded-3xl p-8 border border-white/10 shadow-xl text-center max-w-xl mx-auto">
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
                                            <div className="space-y-4">
                                                <h3 className="text-xl font-bold flex items-center justify-center gap-2 text-gray-200">
                                                    <MessageCircle size={20} />
                                                    คิดคำที่เชื่อมโยง 2 คำข้างบน!
                                                </h3>
                                                <input
                                                    type="text"
                                                    value={myGuess}
                                                    onChange={e => setMyGuess(e.target.value)}
                                                    className="w-full text-center text-3xl font-bold bg-black/40 border-2 border-purple-500/50 rounded-2xl py-6 focus:outline-none focus:border-purple-400 text-white placeholder-gray-600 transition-all"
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