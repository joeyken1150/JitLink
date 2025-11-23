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
  AlertCircle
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

    // FIXED PATH: 6 segments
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
  // This effect runs whenever the round ID or attempt number changes in the game state
  useEffect(() => {
    if (gameState) {
      // Create a unique key for the current phase (e.g., "123456789-1")
      const currentKey = `${gameState.roundId}-${gameState.attempt}`;

      // If key changed, it means we are in a new round or new attempt
      if (currentKey !== lastRoundKey.current) {
        setMyGuess(''); // Clear the input box
        lastRoundKey.current = currentKey; // Update the ref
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
      status: 'waiting', // waiting, playing, finished
      players: [{ uid: user.uid, name: playerName, score: 0 }],
      currentPair: [],
      currentCards: [], // [word1, word2]
      guesses: {}, // { uid: guess }
      attempt: 1, // 1, 2, 3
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
          // Allow rejoin if already in player list
          const isPlayer = data.players.some(p => p.uid === user.uid);
          if (!isPlayer) {
            setLoading(false);
            return setError("เกมเริ่มไปแล้ว ไม่สามารถเข้าได้");
          }
        }

        // Add player if not exists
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

  const startGame = async () => {
    if (gameState.players.length < 2) return setError("ต้องมีผู้เล่นอย่างน้อย 2 คน");

    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);

    // Pick random pair
    const p1 = gameState.players[Math.floor(Math.random() * gameState.players.length)];
    let p2 = gameState.players[Math.floor(Math.random() * gameState.players.length)];
    while (p2.uid === p1.uid) {
      p2 = gameState.players[Math.floor(Math.random() * gameState.players.length)];
    }

    await updateDoc(roomRef, {
      status: 'playing',
      currentPair: [p1.uid, p2.uid],
      currentCards: [getRandomWord(), getRandomWord()],
      attempt: 1,
      guesses: {},
      roundId: Date.now() // unique ID for round reset
    });
  };

  const submitGuess = async () => {
    if (!myGuess.trim()) return;

    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);

    const updatedGuesses = { ...gameState.guesses, [user.uid]: myGuess.trim() };

    await updateDoc(roomRef, {
      guesses: updatedGuesses
    });

    // Check if both answered
    const pairIds = gameState.currentPair;
    const g1 = updatedGuesses[pairIds[0]];
    const g2 = updatedGuesses[pairIds[1]];

    if (g1 && g2) {
      handleMatchResult(g1, g2, roomRef);
    }
  };

  const handleMatchResult = async (g1, g2, roomRef) => {
    // Normalize
    const w1 = g1.toLowerCase().trim();
    const w2 = g2.toLowerCase().trim();
    const match = w1 === w2;

    if (match) {
      // SUCCESS
      const scoreAdd = gameState.attempt === 1 ? 6 : gameState.attempt === 2 ? 3 : 1;

      // Update scores
      const newPlayers = gameState.players.map(p => {
        if (gameState.currentPair.includes(p.uid)) {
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
          pair: gameState.currentPair,
          word1: g1,
          word2: g2,
          result: 'success',
          score: scoreAdd
        })
      });

    } else {
      // FAIL
      if (gameState.attempt < 3) {
        // NEXT ATTEMPT - Wait 2.5s then reset
        setTimeout(async () => {
          await updateDoc(roomRef, {
            attempt: gameState.attempt + 1,
            currentCards: [g1, g2], // Previous guesses become new cards
            guesses: {}
          });
        }, 2500);
      } else {
        // GAME OVER FOR THIS PAIR
        await updateDoc(roomRef, {
          status: 'round_end',
          matchResult: 'fail',
          logs: arrayUnion({
            round: gameState.roundId,
            pair: gameState.currentPair,
            word1: g1,
            word2: g2,
            result: 'fail',
            score: 0
          })
        });
      }
    }
  };

  const nextRound = async () => {
    // Pick new pair
    const p1 = gameState.players[Math.floor(Math.random() * gameState.players.length)];
    let p2 = gameState.players[Math.floor(Math.random() * gameState.players.length)];
    while (p2.uid === p1.uid) {
      p2 = gameState.players[Math.floor(Math.random() * gameState.players.length)];
    }

    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'medium_rooms', roomCode);
    await updateDoc(roomRef, {
      status: 'playing',
      currentPair: [p1.uid, p2.uid],
      currentCards: [getRandomWord(), getRandomWord()],
      attempt: 1,
      guesses: {},
      roundId: Date.now(),
      matchResult: null
    });
  };

  // --- Copy Helper ---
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

  // --- Render Components ---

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
          <p className="text-center text-gray-300 mb-8">เกมอ่านใจ Medium ฉบับออนไลน์</p>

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

  // ROOM / GAME
  if (!gameState) return <div className="min-h-screen bg-purple-900 flex items-center justify-center text-white">กำลังเข้าห้อง...</div>;

  const isHost = gameState.host === user.uid;
  const isPlaying = gameState.status === 'playing' || (gameState.status === 'waiting' && gameState.attempt > 1); // simple logic
  const isActivePlayer = gameState.currentPair.includes(user.uid);

  const partnerId = gameState.currentPair.find(id => id !== user.uid);
  const partnerName = gameState.players.find(p => p.uid === partnerId)?.name || "Partner";
  const myName = gameState.players.find(p => p.uid === user.uid)?.name;

  const player1 = gameState.players.find(p => p.uid === gameState.currentPair[0]);
  const player2 = gameState.players.find(p => p.uid === gameState.currentPair[1]);

  // DERIVED STATE: Check if I have already submitted for this phase
  const mySubmittedGuess = gameState.guesses?.[user.uid];
  const isSubmitted = !!mySubmittedGuess;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-950 to-slate-900 text-white font-sans pb-10">
      {/* Header */}
      <div className="bg-black/20 backdrop-blur-md border-b border-white/10 p-4 flex justify-between items-center sticky top-0 z-10">
        <div className="flex items-center gap-2">
          <Brain className="text-purple-400" />
          <span className="font-bold text-lg hidden sm:inline">จิตสัมผัส</span>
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

      <div className="max-w-4xl mx-auto p-4 space-y-6">

        {/* WAITING ROOM */}
        {gameState.status === 'waiting' && (
          <div className="text-center py-10">
            <h2 className="text-3xl font-bold mb-6 animate-pulse">รอผู้เล่น...</h2>
            <div className="flex flex-wrap justify-center gap-4 mb-8">
              {gameState.players.map(p => (
                <div key={p.uid} className="bg-white/10 border border-white/20 rounded-xl p-4 w-32 flex flex-col items-center animate-in zoom-in duration-300">
                  <div className="w-12 h-12 bg-gradient-to-tr from-purple-500 to-pink-500 rounded-full flex items-center justify-center text-xl font-bold mb-2 shadow-lg">
                    {p.name[0]}
                  </div>
                  <span className="truncate w-full text-center">{p.name}</span>
                  <span className="text-xs text-yellow-400 font-mono">{p.score} pts</span>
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

        {/* ACTIVE GAME */}
        {(gameState.status === 'playing' || gameState.status === 'round_end') && (
          <>
            {/* Info Bar */}
            <div className="flex justify-between items-end border-b border-white/10 pb-4">
              <div>
                <h3 className="text-gray-400 text-sm uppercase tracking-wider">รอบที่ #{Math.floor((gameState.roundId % 10000) / 10)}</h3>
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-bold text-purple-300">ความพยายามครั้งที่ {gameState.attempt}/3</span>
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className={`w-3 h-3 rounded-full ${i + 1 <= gameState.attempt ? 'bg-red-500' : 'bg-gray-700'}`} />
                  ))}
                </div>
              </div>
            </div>

            {/* The Cards / Words */}
            <div className="flex flex-col md:flex-row justify-center items-center gap-4 md:gap-12 py-8">
              {/* Player 1's Word */}
              <div className="relative group">
                <div className="absolute -inset-1 bg-gradient-to-r from-blue-600 to-cyan-600 rounded-xl blur opacity-25 group-hover:opacity-75 transition duration-1000 group-hover:duration-200"></div>
                <div className="relative bg-slate-800 w-64 h-40 rounded-xl border-2 border-blue-500/30 flex flex-col items-center justify-center p-6 shadow-2xl">
                  <span className="text-blue-300 text-xs uppercase mb-2 tracking-widest">คำใบ้จาก {player1?.name}</span>
                  <span className="text-3xl font-bold text-white text-center break-words w-full">{gameState.currentCards[0]}</span>
                </div>
              </div>

              <Zap size={32} className="text-yellow-400 animate-pulse rotate-90 md:rotate-0" />

              {/* Player 2's Word */}
              <div className="relative group">
                <div className="absolute -inset-1 bg-gradient-to-r from-pink-600 to-purple-600 rounded-xl blur opacity-25 group-hover:opacity-75 transition duration-1000 group-hover:duration-200"></div>
                <div className="relative bg-slate-800 w-64 h-40 rounded-xl border-2 border-pink-500/30 flex flex-col items-center justify-center p-6 shadow-2xl">
                  <span className="text-pink-300 text-xs uppercase mb-2 tracking-widest">คำใบ้จาก {player2?.name}</span>
                  <span className="text-3xl font-bold text-white text-center break-words w-full">{gameState.currentCards[1]}</span>
                </div>
              </div>
            </div>

            {/* Interaction Area */}
            <div className="max-w-xl mx-auto">
              {gameState.status === 'round_end' ? (
                <div className="text-center animate-in zoom-in duration-300">
                  {gameState.matchResult === 'success' ? (
                    <div className="bg-green-500/20 border border-green-500 rounded-2xl p-8 mb-4">
                      <Sparkles className="w-16 h-16 text-green-400 mx-auto mb-4 animate-spin-slow" />
                      <h2 className="text-3xl font-bold text-green-400 mb-2">ใจตรงกัน!</h2>
                      <p className="text-xl mb-4">
                        "{gameState.guesses[gameState.currentPair[0]]}" = "{gameState.guesses[gameState.currentPair[1]]}"
                      </p>
                      <div className="flex justify-center gap-4">
                        {gameState.currentPair.map(uid => (
                          <div key={uid} className="text-sm text-green-200">
                            {gameState.players.find(p => p.uid === uid)?.name} ได้แต้ม!
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-red-500/20 border border-red-500 rounded-2xl p-8 mb-4">
                      <div className="text-4xl mb-4">💔</div>
                      <h2 className="text-3xl font-bold text-red-400 mb-2">ยังไม่ใช่!</h2>
                      <div className="flex justify-between items-center bg-black/30 rounded-lg p-4 mt-4">
                        <div className="text-center">
                          <div className="text-xs text-gray-400 mb-1">{player1?.name} ตอบ</div>
                          <div className="text-xl font-bold text-white">{gameState.guesses[player1?.uid]}</div>
                        </div>
                        <div className="text-gray-500">VS</div>
                        <div className="text-center">
                          <div className="text-xs text-gray-400 mb-1">{player2?.name} ตอบ</div>
                          <div className="text-xl font-bold text-white">{gameState.guesses[player2?.uid]}</div>
                        </div>
                      </div>
                      {gameState.attempt >= 3 && <p className="mt-4 text-red-300">หมดสิทธิ์ทายแล้วสำหรับคู่นี้!</p>}
                    </div>
                  )}

                  {isHost && (
                    <button onClick={nextRound} className="bg-white text-purple-900 px-8 py-3 rounded-full font-bold hover:bg-gray-200 transition">
                      รอบต่อไป &rarr;
                    </button>
                  )}
                  {!isHost && <p className="text-gray-400 animate-pulse">รอหัวหน้าห้องเริ่มรอบถัดไป...</p>}
                </div>
              ) : (
                /* PLAYING STATE */
                isActivePlayer ? (
                  <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-6 border border-white/10 shadow-xl">
                    <h3 className="text-xl font-bold text-center mb-4 flex items-center justify-center gap-2">
                      <MessageCircle size={20} />
                      ถึงตาคุณแล้ว! เชื่อมโยง 2 คำนี้...
                    </h3>

                    {isSubmitted ? (
                      <div className="text-center py-8 text-gray-300">
                        <div className="animate-bounce mb-2">🔒</div>
                        ส่งคำตอบแล้ว: <span className="text-purple-300 font-bold">"{mySubmittedGuess}"</span>
                        <div className="text-xs mt-2">รอคู่หูของคุณ...</div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <input
                          type="text"
                          value={myGuess}
                          onChange={e => setMyGuess(e.target.value)}
                          className="w-full text-center text-2xl font-bold bg-black/40 border-2 border-purple-500/50 rounded-xl py-4 focus:outline-none focus:border-purple-400 text-white placeholder-gray-600"
                          placeholder="พิมพ์คำตอบที่นี่..."
                          autoFocus
                          onKeyDown={e => e.key === 'Enter' && submitGuess()}
                        />
                        <button
                          onClick={submitGuess}
                          className="w-full bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white font-bold py-4 rounded-xl shadow-lg transition transform hover:scale-[1.02]"
                        >
                          ส่งคำตอบ (ห้ามแก้!)
                        </button>
                        <p className="text-center text-xs text-gray-400 mt-2">ห้ามใช้คำที่มีอยู่บนการ์ด หรือคำที่พูดไปแล้วในรอบก่อน</p>
                      </div>
                    )}
                  </div>
                ) : (
                  /* SPECTATOR STATE */
                  <div className="text-center py-12 bg-white/5 rounded-2xl border border-white/5">
                    <div className="flex justify-center gap-4 mb-4">
                      <div className={`p-3 rounded-full ${gameState.guesses[player1?.uid] ? 'bg-green-500' : 'bg-gray-700'} transition-colors duration-300`}>
                        {gameState.guesses[player1?.uid] ? <Brain className="animate-bounce" /> : <Brain />}
                      </div>
                      <div className={`p-3 rounded-full ${gameState.guesses[player2?.uid] ? 'bg-green-500' : 'bg-gray-700'} transition-colors duration-300`}>
                        {gameState.guesses[player2?.uid] ? <Brain className="animate-bounce" /> : <Brain />}
                      </div>
                    </div>
                    <p className="text-xl text-gray-300">
                      กำลังรอ <span className="font-bold text-blue-300">{player1?.name}</span> และ <span className="font-bold text-pink-300">{player2?.name}</span> ใช้พลังจิต...
                    </p>
                    <p className="text-sm text-gray-500 mt-2">เงียบๆ ไว้นะ อย่าใบ้!</p>
                  </div>
                )
              )}
            </div>

            {/* Scoreboard Mini */}
            <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-4 md:w-64 bg-black/80 backdrop-blur text-xs rounded-xl p-4 border border-white/10">
              <h4 className="font-bold text-gray-400 mb-2 uppercase flex items-center gap-2"><Users size={12} /> คะแนนสะสม</h4>
              <div className="space-y-2 max-h-32 overflow-y-auto">
                {[...gameState.players].sort((a, b) => b.score - a.score).map(p => (
                  <div key={p.uid} className="flex justify-between items-center">
                    <span className={p.uid === user.uid ? "text-purple-300 font-bold" : "text-gray-300"}>{p.name}</span>
                    <span className="font-mono bg-white/10 px-2 rounded">{p.score}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}