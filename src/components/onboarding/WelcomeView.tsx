import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { WhoopEmblemIcon } from '../WhoopLogo';
import { useLanguage } from '../../i18n/LanguageContext';

export interface WelcomeViewProps {
  onHaveDevice: () => void;
  onNoDevice: () => void;
  onSignIn?: () => void;
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  onHaveDevice,
  onNoDevice,
  onSignIn,
}) => {
  const { language, setLanguage, isRtl, dir } = useLanguage();
  const [videoError, setVideoError] = useState(false);
  const [canInteract, setCanInteract] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = true;
      videoRef.current.defaultMuted = true;
      videoRef.current.play().catch(() => {
        // Autoplay may be deferred until user interaction on mobile
      });
    }

    const timer = setTimeout(() => {
      setCanInteract(true);
    }, 500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div dir={dir} className="relative w-full h-[100dvh] max-w-md mx-auto bg-[#0B0D10] text-white flex flex-col justify-between overflow-hidden select-none">
      {/* 1. Ambient Hero Video Backdrop */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        {/* Subtle glowing fallback mesh gradient */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#11141A] via-[#0B0D10] to-[#050608]">
          <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[320px] h-[320px] rounded-full bg-[#0093E9]/15 blur-[90px] animate-pulse" />
          <div className="absolute bottom-1/4 right-1/4 w-[240px] h-[240px] rounded-full bg-[#00F0FF]/10 blur-[80px]" />
        </div>

        {!videoError && (
          <video
            ref={videoRef}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            onError={() => {
              setVideoError(true);
            }}
            className="w-full h-full object-cover object-center opacity-80 transition-opacity duration-700"
          >
            <source src="/assets/videos/hero-reel.mp4" type="video/mp4" />
            <source src="/assets/hero-reel.mp4" type="video/mp4" />
            <source src="/videos/hero-reel.mp4" type="video/mp4" />
          </video>
        )}

        {/* Strong dark scrim overlay so background video graphics never collide with logo */}
        <div className="absolute inset-0 bg-[#0B0D10]/85 backdrop-blur-[3px]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D10] via-[#0B0D10]/40 to-[#0B0D10]/80" />
      </div>

      {/* Top Bar / Ambient Header with Language Toggle */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative z-10 pt-[max(1.5rem,env(safe-area-inset-top))] px-6 flex items-center justify-between"
      >
        <div className="w-16" />
        <span className="text-[10px] font-mono tracking-[0.25em] text-zinc-400 font-semibold uppercase">
          WHOOP 4.0
        </span>
        <button
          type="button"
          onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
          className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[10px] font-bold text-white transition-colors cursor-pointer"
        >
          {language === 'ar' ? 'EN' : 'العربية'}
        </button>
      </motion.div>

      {/* 2. WHOOP Branding & Centered Illuminated Logo (Fades in gently at 1s) */}
      <div className="relative z-10 flex flex-col items-center justify-center my-auto px-6 text-center">
        <motion.div
          initial={{ scale: 0.85, opacity: 0, y: 10 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 1.0, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex flex-col items-center"
        >
          {/* Radial ambient backlight glow */}
          <div className="absolute -inset-6 rounded-full bg-gradient-to-r from-[#0093E9]/20 via-[#00F0FF]/25 to-white/10 blur-2xl animate-pulse pointer-events-none" />

          {/* Centered illuminated WHOOP squircle emblem */}
          <div className="relative w-24 h-24 rounded-3xl bg-black/60 backdrop-blur-xl border border-white/20 p-4 shadow-[0_0_35px_rgba(0,147,233,0.35)] flex items-center justify-center">
            <WhoopEmblemIcon size={64} variant="squircle" />
          </div>

          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 1.2, ease: [0.16, 1, 0.3, 1] }}
            className="mt-6 text-3xl font-black uppercase tracking-[0.28em] text-white"
          >
            WHOOP
          </motion.h1>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 1.35, ease: [0.16, 1, 0.3, 1] }}
            className="mt-2 text-xs font-mono tracking-widest text-zinc-300 uppercase"
          >
            Always On. Never Compromise.
          </motion.p>
        </motion.div>
      </div>

      {/* 3. Action Pills & Required Subtitle (Fast 0.5s reveal) */}
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className={`relative z-10 pb-[max(2rem,env(safe-area-inset-bottom))] px-6 flex flex-col gap-3 ${
          canInteract ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {/* Subtitle */}
        <p className="text-[11px] font-mono tracking-[0.15em] text-zinc-400 text-center uppercase font-medium">
          {isRtl ? 'يلزم سوار WHOOP للقياس المباشر' : 'A WHOOP Device is Required'}
        </p>

        {/* Primary: I HAVE A WHOOP DEVICE */}
        <motion.button
          whileTap={{ scale: 0.98 }}
          onClick={onHaveDevice}
          className="w-full h-14 rounded-full bg-white text-black font-extrabold text-sm tracking-[0.08em] uppercase shadow-[0_4px_25px_rgba(255,255,255,0.2)] hover:bg-zinc-200 transition-all flex items-center justify-center cursor-pointer"
        >
          {isRtl ? 'لدي سوار WHOOP' : 'I HAVE A WHOOP DEVICE'}
        </motion.button>

        {/* Secondary: I DO NOT HAVE A WHOOP DEVICE */}
        <motion.button
          whileTap={{ scale: 0.98 }}
          onClick={onNoDevice}
          className="w-full h-14 rounded-full bg-white/10 backdrop-blur-xl text-white font-bold text-sm tracking-[0.06em] uppercase border border-white/15 hover:bg-white/15 transition-all flex items-center justify-center cursor-pointer"
        >
          {isRtl ? 'متابعة بدون سوار حالياً' : 'CONTINUE WITHOUT DEVICE'}
        </motion.button>

        {/* Optional Sign In Link */}
        {onSignIn && (
          <button
            onClick={onSignIn}
            className="mt-1 text-xs font-mono text-zinc-400 hover:text-white transition-colors text-center tracking-wider py-1 cursor-pointer"
          >
            {isRtl ? (
              <>لديك حساب بالفعل؟ <span className="text-[#00F0FF] underline underline-offset-4 font-semibold">تسجيل الدخول</span></>
            ) : (
              <>Already have an account? <span className="text-[#00F0FF] underline underline-offset-4 font-semibold">Sign In</span></>
            )}
          </button>
        )}
      </motion.div>
    </div>
  );
};
