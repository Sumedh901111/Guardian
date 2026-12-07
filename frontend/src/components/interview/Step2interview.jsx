import React, { Suspense, lazy, useEffect, useRef, useState } from 'react'
import maleVideo from "../../assets/male-ai.mp4"
import femaleVideo from "../../assets/female-ai.mp4"
import { AnimatePresence, motion } from "motion/react"
import { FiArrowRight, FiCamera, FiCameraOff, FiClock, FiCode, FiMessageSquare, FiMic, FiMicOff, FiSkipForward } from 'react-icons/fi'
const CodeEditor = lazy(() => import('./CodeEditor'))
import Timer from './Timer'
import { submitAnswer } from '../../apis/interview.api'
import { useInterviewMonitoring } from '../../hooks/useInterviewMonitoring'
import { useNavigate } from 'react-router-dom'
function Step2interview({ interviewData, user }) {
const navigate = useNavigate()
  // ── State ──
  const [question, setQuestion] = useState(interviewData.question);
  const [currentIndex, setCurrentIndex] = useState(interviewData.currentQuestion || 0);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [loading, setLoading] = useState(false);
  const [timeLeft, setTimeLeft] = useState(interviewData.question.timer || 60);
  const [timerActive, setTimerActive] = useState(true); // paused once the answer is submitted

  // UI toggles
  const [micOn, setMicOn] = useState(true); // user's manual preference — only changed by the mic button
  const [codeOpen, setCodeOpen] = useState(false);

  // Speech
  const [isAIPlaying, setIsAIPlaying] = useState(false);
  const [subtitle, setSubtitle] = useState("");
  const [selectedVoice, setSelectedVoice] = useState(null);
  const [voiceGender, setVoiceGender] = useState("female");
  const [introSpoken, setIntroSpoken] = useState(false);
  const [speechError, setSpeechError] = useState("");

  // Refs
  const aiVideoRef = useRef(null);
  const userVideoRef = useRef(null);
  const recognitionRef = useRef(null);
  const micOnRef = useRef(true);
  const isAIPlayingRef = useRef(false);
  const isRecognizingRef = useRef(false);
  const shouldListenRef = useRef(false);
  const interimSuffixRef = useRef("");
  const lastFinalIndexRef = useRef(-1);
  const consecutiveErrorsRef = useRef(0);
  const isMountedRef = useRef(true);
  const {
    cameraOn,
    cameraStatus,
    cameraMessage,
    faceDetected,
    headDirection,
    warning,
    pasteCount,
    tabSwitchCount,
    toggleCamera,
    stopMonitoring,
    handleAnswerPaste,
  } = useInterviewMonitoring({
    interviewId: interviewData.interviewId,
    userVideoRef,
  });


  const videoSource = voiceGender === "female" ? femaleVideo : maleVideo
  const progress = ((currentIndex + 1)/(interviewData.totalQuestions))*100
  const showMicon = micOn && !isAIPlaying

  // Speech recognition

  useEffect(()=>{
    isMountedRef.current = true;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if(!SpeechRecognition){
      setSpeechError("Speech recognition not supported in this browser. Please type your answer.");
      setMicOn(false);
      micOnRef.current = false;
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = ()=>{
      isRecognizingRef.current = true;
      lastFinalIndexRef.current = -1;
      consecutiveErrorsRef.current = 0;
      setSpeechError("");
    };

    rec.onresult = (e)=>{
      let finalChunk = "";
      let interimChunk = "";

      for(let i = e.resultIndex; i < e.results.length; i++){
        const result = e.results[i];
        const transcript = result?.[0]?.transcript || "";
        if(!transcript) continue;

        if(result.isFinal){
          if(i > lastFinalIndexRef.current){
            finalChunk += (finalChunk ? " " : "") + transcript.trim();
            lastFinalIndexRef.current = i;
          }
        }else{
          interimChunk += (interimChunk ? " " : "") + transcript.trim();
        }
      }

      if(!finalChunk && !interimChunk) return;

      setAnswer((prev)=>{
        const prevInterim = interimSuffixRef.current;
        const base =
          prevInterim && prev.endsWith(prevInterim)
            ? prev.slice(0, prev.length - prevInterim.length)
            : prev;

        let confirmed = base;
        if(finalChunk){
          const sep = confirmed && !/\s$/.test(confirmed) ? " " : "";
          confirmed += sep + finalChunk;
        }

        let nextInterimSuffix = "";
        if(interimChunk){
          const sep = confirmed && !/\s$/.test(confirmed) ? " " : "";
          nextInterimSuffix = sep + interimChunk;
        }

        interimSuffixRef.current = nextInterimSuffix;
        return confirmed + nextInterimSuffix;
      });
    };

    rec.onerror = (e)=>{
      const err = e?.error;
      if(err === "aborted" || err === "no-speech") return;

      if(err === "not-allowed" || err === "service-not-allowed"){
        shouldListenRef.current = false;
        setMicOn(false);
        micOnRef.current = false;
        setSpeechError("Microphone permission denied. Allow mic access or type your answer.");
        return;
      }

      if(err === "audio-capture"){
        shouldListenRef.current = false;
        setMicOn(false);
        micOnRef.current = false;
        setSpeechError("No microphone detected. Check your mic or type your answer.");
        return;
      }

      consecutiveErrorsRef.current += 1;
      if(consecutiveErrorsRef.current >= 3){
        shouldListenRef.current = false;
        setSpeechError("Speech recognition paused due to connection issues. Click mic to retry.");
      }
    };

    rec.onend = ()=>{
      isRecognizingRef.current = false;
      interimSuffixRef.current = "";

      if(
        isMountedRef.current &&
        shouldListenRef.current &&
        micOnRef.current &&
        !isAIPlayingRef.current
      ){
        try{
          rec.start();
        }catch(_){
          // Ignore InvalidStateError if browser is still tearing down the previous session
        }
      }
    };

    recognitionRef.current = rec;

    return ()=>{
      isMountedRef.current = false;
      shouldListenRef.current = false;
      interimSuffixRef.current = "";
      try{
        rec.abort();
      }catch(_){
        // Ignore cleanup errors
      }
    };
  },[]);

  const startMic = ()=>{
    shouldListenRef.current = true;
    const rec = recognitionRef.current;
    if(!rec || isRecognizingRef.current) return;
    try{
      rec.start();
    }catch(_){
      // Ignore if already started
    }
  }

  const stopMic = ()=>{
    shouldListenRef.current = false;
    interimSuffixRef.current = "";
    const rec = recognitionRef.current;
    if(!rec || !isRecognizingRef.current) return;
    try{
      rec.stop();
    }catch(_){
      // Ignore if already stopped
    }
  }

  const toggleMic = ()=>{
    if(!recognitionRef.current){
      setSpeechError("Speech recognition not supported in this browser. Please type your answer.");
      return;
    }
    const nextMicOn = !micOn;
    setMicOn(nextMicOn);
    micOnRef.current = nextMicOn;
    setSpeechError("");
    if(nextMicOn){
      if(!isAIPlayingRef.current){
        startMic();
      }
    }else{
      stopMic();
    }
  }

  const handleSubmitCode= (code) => {
   setAnswer((prev)=>{
    const separator = prev.trim() ? "\n\n--- Code ---\n" : "--- Code ---\n";
    return prev + separator + code
   });
   setCodeOpen(false)
    
  }

  useEffect(()=>{
    if (timeLeft <= 0 || !timerActive) return;
    const t = setInterval(() => setTimeLeft((p) => p - 1), 1000);
    return () => clearInterval(t);

  },[timeLeft , timerActive])


  useEffect(()=>{
    const load = ()=>{
      const voices = window.speechSynthesis.getVoices()
      if(!voices.length)return;
      const female = voices.find(v => /zira|samantha|female/i.test(v.name));
      const male   = voices.find(v => /david|mark|male/i.test(v.name));
      if (female)      { setSelectedVoice(female); setVoiceGender("female"); }
      else if (male)   { setSelectedVoice(male);   setVoiceGender("male"); }
      else             { setSelectedVoice(voices[0]); setVoiceGender("female"); }
    }
    load()
    window.speechSynthesis.onvoiceschanged = load

  },[])

  const speakText = (text)=>
    new Promise((resolve)=>{
      if (!window.speechSynthesis || !selectedVoice || !text?.trim()) { resolve(); return; }

      window.speechSynthesis.cancel()

      setTimeout(()=>{
        const utter = new SpeechSynthesisUtterance(text.replace(/,/g, ", ... ").replace(/\./g, ". ... "))
        utter.voice  = selectedVoice;
        utter.rate   = 0.92;
        utter.pitch  = 1.05;
        utter.volume = 1;
        utter.onstart=()=>{
          isAIPlayingRef.current = true
          setIsAIPlaying(true)
          stopMic()
          aiVideoRef.current?.play()
        }
        utter.onend=()=>{
          aiVideoRef.current?.pause()
          isAIPlayingRef.current = false
          setIsAIPlaying(false)
          if(micOnRef.current) startMic()
            setTimeout(()=>{ setSubtitle("");resolve() },300)
        }
        setSubtitle(text)
        window.speechSynthesis.speak(utter)
      },150)
    
    })
  

  useEffect(()=>{
    if(!selectedVoice || introSpoken)return;
    const runIntro=async () => {
      setIntroSpoken(true)
      await new Promise((r) => setTimeout(r, 1200));
      await speakText(`Welcome ${user?.name.split(" ")[0]}! Let's begin your interview.`);
      await new Promise((r) => setTimeout(r, 900));
      await speakText(interviewData.question.question);
    }
    runIntro()

  },[selectedVoice])



  useEffect(()=>{
    setQuestion(interviewData.question);
    setCurrentIndex(interviewData.currentQuestion);
    setTimeLeft(interviewData.question.timer || 60);

  },[interviewData])

  
  useEffect(()=>{
    if(!selectedVoice || !introSpoken)return;
    const speakQuestion = async () => {
      await new Promise((r) => setTimeout(r, 900));
      await speakText(question.question);
    }
    speakQuestion()

  },[question])

  useEffect(()=>{
     setTimeLeft(question.timer || 60);
    setTimerActive(true);

  },[question])



  useEffect(()=>{
    if(timeLeft !== 0)return;
    const autoSubmit = async () => {
      await speakText("Time is up. Submitting your answer now.");
      const finalAnswer = answer.trim() || "No answer provided. Time over.";

      setLoading(true)

    const res = await submitAnswer({ interviewId: interviewData.interviewId, answer:finalAnswer})

    if(res.completed){
       setFeedback(res.feedback);
        await new Promise((r) => setTimeout(r, 700));
        await speakText(
          res.feedback?.feedback ||
          "Great job! Your interview is complete. Preparing your report now."
        );
        setLoading(false);
        stopMonitoring();
        navigate(`/interview/${interviewData.interviewId}/report`);
        return;
    }

     setFeedback(res.feedback);
      await new Promise((r) => setTimeout(r, 700));
      await speakText(
        res.feedback?.feedback ||
        "Noted your answer. Let's move to the next question."
      );
      setLoading(false);
      setQuestion(res.question);
      setCurrentIndex(res.currentQuestion);
      setAnswer("");
      setFeedback(null);


    }


    autoSubmit()
   

  },[timeLeft])


  const submit =async ()=>{

    if(!answer.trim())return;

    setTimerActive(false)
    setLoading(true)

    const res = await submitAnswer({ interviewId: interviewData.interviewId, answer})

    if(res.completed){
       setFeedback(res.feedback);
        await new Promise((r) => setTimeout(r, 700));
        await speakText(
          res.feedback?.feedback ||
          "Great job! Your interview is complete. Preparing your report now."
        );
        setLoading(false);
        stopMonitoring();
        navigate(`/interview/${interviewData.interviewId}/report`);
        return;
    }

     setFeedback(res.feedback);
      await new Promise((r) => setTimeout(r, 700));
      await speakText(
        res.feedback?.feedback ||
        "Noted your answer. Let's move to the next question."
      );
      setLoading(false);
      setQuestion(res.question);
      setCurrentIndex(res.currentQuestion);
      setAnswer("");
      setFeedback(null);

  }

  const skip = async () => {
    if (loading) return;
    setTimerActive(false);
    setLoading(true);

    const res = await submitAnswer({
      interviewId: interviewData.interviewId,
      answer: "Question skipped by candidate.",
    });

    if (res?.completed) {
      setFeedback(res.feedback);
      await new Promise((r) => setTimeout(r, 700));
      await speakText(
        res.feedback?.feedback ||
        "Great job! Your interview is complete. Preparing your report now."
      );
      setLoading(false);
      stopMonitoring();
      navigate(`/interview/${interviewData.interviewId}/report`);
      return;
    }

    setFeedback(res.feedback);
    await new Promise((r) => setTimeout(r, 700));
    await speakText(
      res.feedback?.feedback ||
      "Question skipped. Let's move to the next question."
    );
    setLoading(false);
    setQuestion(res.question);
    setCurrentIndex(res.currentQuestion);
    setAnswer("");
    setFeedback(null);
  };

  const endEarly = async () => {
    if (loading) return;
    const confirmEnd = window.confirm(
      "Are you sure you want to end the interview early? A final report will be generated using the questions completed so far."
    );
    if (!confirmEnd) return;

    setTimerActive(false);
    setLoading(true);

    const res = await submitAnswer({
      interviewId: interviewData.interviewId,
      answer: answer.trim() || "Interview ended early by candidate.",
      finishEarly: true,
    });

    if (res?.completed) {
      setFeedback(res.feedback);
      await new Promise((r) => setTimeout(r, 700));
      await speakText("Interview ended. Preparing your performance report now.");
      setLoading(false);
      stopMonitoring();
      navigate(`/interview/${interviewData.interviewId}/report`);
      return;
    }

    setLoading(false);
  };

  


  return (
    <div className='min-h-screen bg-white flex items-center justify-center p-3 sm:p-5'>


      {codeOpen && (
        <Suspense fallback={null}>
          <CodeEditor onClose={()=>setCodeOpen(false)} onSubmitCode={handleSubmitCode} />
        </Suspense>
      )}

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className='w-full max-w-5xl bg-[#0E1016] border border-white/10 rounded-2xl sm:rounded-[24px] overflow-hidden shadow-[0_0_60px_rgba(255,255,255,.03)] grid lg:grid-cols-[36%_64%]'>
        {/* left */}

        <div className='flex flex-col border-b lg:border-b-0 lg:border-r border-white/8 p-4 sm:p-5 gap-3'>

          {/* Ai Video */}
          <div className='relative rounded-xl overflow-hidden bg-black aspect-video'>
            <video
              src={videoSource}
              ref={aiVideoRef}
              muted
              playsInline
              preload="auto"
              loop
              className="w-full h-full object-cover"
            />
            {isAIPlaying && (
              <div className='absolute bottom-2 left-2 flex items-center gap-1.5 bg-black/60 backdrop-blur-sm rounded-full px-2.5 py-1'>
                <div className='flex gap-0.5 items-end h-3'>
                  {[1, 2, 3].map(i => (
                    <motion.div
                      key={i}
                      className="w-0.5 bg-white rounded-full"
                      animate={{ height: ["4px", "12px", "4px"] }}
                      transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.15 }}
                    />
                  ))}
                </div>
                <span className='text-[10px] text-white/80'>AI Speaking</span>
              </div>
            )}
          </div>

          <div className='min-h-[52px] flex items-center'>
            <AnimatePresence>
              {subtitle &&
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className='w-full rounded-xl bg-white/5 border border-white/8 px-3 py-2'>
                  <p className="text-xs text-white/65 leading-relaxed text-center">{subtitle}</p>

                </motion.div>}

             
            </AnimatePresence>

            
          </div>


          <div className='relative rounded-xl overflow-hidden bg-[#17181E] border border-white/8 aspect-video flex items-center justify-center'>
            {cameraOn || cameraStatus === "requesting" ?
              <>
                <video
                  ref={userVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                <div className='absolute top-2 left-2 bg-black/60 backdrop-blur-sm rounded-full px-2 py-0.5'>
                <span className="text-[10px] text-white/70">You</span>
                </div>
                {cameraStatus === "requesting" && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <span className="text-[10px] text-white/70">Requesting camera…</span>
                  </div>
                )}
                {cameraOn && !faceDetected && (
                  <div className="absolute bottom-2 left-2 right-2 bg-black/65 backdrop-blur-sm rounded-lg px-2 py-1">
                    <span className="text-[10px] text-amber-300">Face not in frame</span>
                  </div>
                )}
                {cameraOn && faceDetected && headDirection !== "forward" && (
                  <div className="absolute bottom-2 left-2 right-2 bg-black/65 backdrop-blur-sm rounded-lg px-2 py-1">
                    <span className="text-[10px] text-white/70">Please face the camera</span>
                  </div>
                )}
              </>
              :
              <div className='flex flex-col items-center gap-2 px-3'>
                <div className='w-14 h-14 rounded-full bg-white/10 border border-white/15 flex items-center justify-center'>
                <span className='text-2xl font-bold text-white'>{user?.name.charAt(0).toUpperCase()}</span>
                </div>
                <span className='text-xs text-white/35'>{user?.name.split(" ")[0]}</span>
                {cameraMessage && (
                  <span className="text-[10px] text-white/45 text-center">{cameraMessage}</span>
                )}
                </div>}     
          </div>


          <div className='flex flex-col items-center gap-1.5 pt-1'>
            <div className='flex items-center justify-center gap-3'>
              <motion.button
              onClick={toggleMic} 
              whileHover={{ scale: 1.08 }} 
              whileTap={{ scale: 0.93 }}
              className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-all ${
                  showMicon ? "bg-white/10 border-white/15 text-white" : "bg-red-500/20 border-red-500/30 text-red-400"
                }`}>
                  {showMicon ? <FiMic size={15}/> : <FiMicOff size={15}/>}

              </motion.button>

              <motion.button 
              whileHover={{ scale: 1.08 }} 
              whileTap={{ scale: 0.93 }}
              onClick={toggleCamera}
              className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-all ${
                  cameraOn ? "bg-white/10 border-white/15 text-white" : "bg-white/5 border-white/10 text-white/45 hover:text-white/70"
                }`}>
                  {cameraOn ? <FiCamera size={15}/> : <FiCameraOff size={15}/>}
                

              </motion.button>

              <motion.button 
              whileHover={{ scale: 1.08 }} 
              whileTap={{ scale: 0.93 }}
              onClick={()=>setCodeOpen(true)}
              className="w-10 h-10 rounded-xl flex items-center justify-center border bg-white/5 border-white/10 text-white/45 hover:text-white/70 hover:border-white/20 transition-all">

                <FiCode size={15}/>
                
              </motion.button>


            </div>

            <div className='min-h-[14px] flex items-center justify-center'>
              {warning ? (
                <span className="text-[10px] text-amber-400/85 text-center px-2">{warning}</span>
              ) : speechError ? (
                <span className="text-[10px] text-amber-400/85 text-center px-2">{speechError}</span>
              ) : micOn && isAIPlaying ? (
                <span className="text-[10px] text-red-400/80">Mic paused — AI is speaking</span>
              ) : null}
            </div>

            <span className="text-[10px] text-white/35 text-center">
              Coding question? Use <FiCode size={9} className="inline -mt-0.5" /> to write &amp; add code
            </span>
            {(pasteCount > 0 || tabSwitchCount > 0) && (
              <span className="text-[10px] text-white/35 text-center">
                {tabSwitchCount} tab switch{tabSwitchCount === 1 ? "" : "es"} · {pasteCount} paste attempt{pasteCount === 1 ? "" : "s"}
              </span>
            )}

          </div>

        </div>
        {/* right */}

        <div className='flex flex-col p-4 sm:p-6'>


          <div className='flex items-start justify-between mb-4'>

            <div> 
              <h2 className='text-base sm:text-lg font-semibold text-white'>
                AI Interview
              </h2>
              <div className='flex items-center gap-2 text-zinc-500 text-xs mt-0.5'>
                <FiClock size={11}/>
                <span>{question.difficulty}</span>

              </div>
            </div>

            <div className='flex flex-col items-end gap-1.5 min-w-[110px]'>
              <Timer timeLeft={timeLeft} totalTime={question.timer || 60}/>
              <button
                type='button'
                onClick={endEarly}
                disabled={loading}
                className='text-[10px] text-zinc-500 hover:text-red-400 transition cursor-pointer border border-white/5 hover:border-red-500/20 px-2 py-0.5 rounded-md bg-white/[0.02] disabled:opacity-30'>
                End Early
              </button>
            </div>
          </div>


          <motion.div 
          initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          className='relative overflow-hidden rounded-xl bg-[#17181E] border border-white/8 p-4 sm:p-5 mb-4'>
            <div className='absolute inset-0 bg-gradient-to-br from-white/[0.04] via-transparent to-transparent pointer-events-none'/>
            <div className='relative flex items-center gap-2.5 mb-3'>
              <div className='w-8 h-8 rounded-lg bg-white text-black flex items-center justify-center shrink-0'>
                <FiMessageSquare size={14}/>
              </div>
              <p className='text-xs text-zinc-500'>Question {currentIndex + 1}</p>
            </div>
            <p className='relative text-white text-sm sm:text-base leading-7'>
              {question.question}</p>

          </motion.div>

          <div className='mb-3'>
            <div className='flex justify-between text-[10px] text-white/35 mb-1'>
            <span>Progress</span>
            <span>{currentIndex+1}/{interviewData.totalQuestions}</span>
            </div>
            <div className='w-full h-1 rounded-full bg-white/10 overflow-hidden'>
            <div className='h-full bg-white rounded-full transition-all duration-500' style={{width: `${progress}%`}} /></div>
          </div>

          <div className='flex-1 flex flex-col min-h-0'>
            <label className='text-xs font-medium text-zinc-400 mb-1.5'>Your Answer</label>
            <textarea
            onChange={(e)=>{
              interimSuffixRef.current = "";
              setAnswer(e.target.value);
            }}
            onPaste={handleAnswerPaste}
            value={answer}
            rows={5}
            onKeyDown={(e)=>{if(e.ctrlKey && e.key === "Enter") submit()}}
            placeholder='Write your answer here… or speak if mic is on'
             className='flex-1 w-full rounded-xl bg-[#17181E] border border-white/8 p-4 text-sm text-white outline-none resize-none focus:border-white/25 transition placeholder-white/20'/>
          </div>

          <div className='mt-3 min-h-[0px]'>
            <AnimatePresence>
              {feedback && (
                <motion.div 
                initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 ,y:6}}
                className='rounded-xl border border-green-500/20 bg-green-500/5 p-4 max-h-40 overflow-y-auto'>
                  <p className='text-xs uppercase tracking-widest text-green-400 mb-2'>AI Feedback</p>
                  <p className='text-sm text-zinc-300 leading-6'>{feedback.feedback}</p>

                </motion.div>)}
            </AnimatePresence>
          </div>


          <div className='flex items-center justify-between mt-4 pt-3 border-t border-white/8 gap-3'>
          <span className='text-xs text-zinc-600 hidden sm:block'>
            Press{" "}
            <span className='mx-1 rounded bg-white/10 px-1.5 py-0.5 text-white text-[10px]'>
             Ctrl+Enter
            </span>to Submit
          </span>

          <div className='flex items-center gap-2 ml-auto'>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={skip}
              disabled={loading}
              className='h-10 px-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 hover:text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-40 transition cursor-pointer'>
              <FiSkipForward size={13} />
              <span>Skip</span>
            </motion.button>

            <motion.button 
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={submit}
              disabled={loading || !answer.trim()}
              className='h-10 min-w-[140px] justify-center px-5 rounded-xl bg-white text-black text-sm font-semibold flex items-center gap-2 disabled:opacity-40 transition cursor-pointer'>
                 {loading ? (
                <>
                  <div className="w-3.5 h-3.5 rounded-full border-2 border-black border-t-transparent animate-spin" />
                  Submitting…
                </>
              ) : (
                <>Submit Answer <FiArrowRight size={15} /></>
              )}

            </motion.button>
          </div>
          
          </div>


        </div>


      </motion.div>



    </div>
  )
}

export default Step2interview
