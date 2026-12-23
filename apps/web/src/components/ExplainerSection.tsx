import { useEffect, useRef, useState } from 'react';

interface Chapter {
  id: string;
  label: string;
  time: number;
  audio: string;
  caption: string;
}

const CHAPTERS: readonly Chapter[] = [
  {
    id: 'intro',
    label: '01 Intro',
    time: 0,
    audio: '/audio/vo-01-intro.mp3',
    caption: 'Stop letting AI code unfinished Jira tickets! Meet DevFlow.',
  },
  {
    id: 'problem',
    label: '02 Problem',
    time: 6,
    audio: '/audio/vo-02-problem.mp3',
    caption:
      'Unchecked tickets burn credits fast. One hidden blocker traps your agent in endless retries.',
  },
  {
    id: 'gate',
    label: '03 The Gate',
    time: 13,
    audio: '/audio/vo-03-gate.mp3',
    caption:
      'DevFlow checks every ticket first. Ready passes through, blocked halts early, and vague asks for clarity.',
  },
  {
    id: 'credits',
    label: '04 Save Credits',
    time: 24,
    audio: '/audio/vo-04-credits.mp3',
    caption: 'It loads compact cited context and keeps decisions fresh across sessions.',
  },
  {
    id: 'security',
    label: '05 Security',
    time: 31,
    audio: '/audio/vo-05-security.mp3',
    caption: 'OAuth 2.1, encrypted vaults, read only by default.',
  },
  {
    id: 'connect',
    label: '06 Connect',
    time: 36,
    audio: '/audio/vo-06-connect.mp3',
    caption: 'Ship verified code. Connect DevFlow today!',
  },
];

function findChapterIndex(timeSec: number): number {
  let index = 0;
  for (let i = 0; i < CHAPTERS.length; i++) {
    const ch = CHAPTERS[i];
    if (ch && timeSec >= ch.time) {
      index = i;
    }
  }
  return index;
}

export function ExplainerSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedChapterRef = useRef<number>(-1);

  const [activeIndex, setActiveIndex] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(true);

  const activeChapter = CHAPTERS[activeIndex] ?? CHAPTERS[0];

  function syncAudioForTime(timeSec: number, shouldPlay: boolean) {
    const aud = audioRef.current;
    if (!aud || !voiceEnabled) {
      return;
    }
    const idx = findChapterIndex(timeSec);
    const ch = CHAPTERS[idx];
    if (!ch) {
      return;
    }

    if (loadedChapterRef.current !== idx) {
      loadedChapterRef.current = idx;
      aud.src = ch.audio;
      aud.load();
    }

    const offset = Math.max(0, timeSec - ch.time);
    if (Number.isFinite(aud.duration) && aud.duration > 0) {
      if (offset >= aud.duration - 0.15) {
        aud.pause();
        return;
      }
    }
    if (Math.abs(aud.currentTime - offset) > 0.35) {
      try {
        aud.currentTime = offset;
      } catch {
        // Ignore seek before metadata ready.
      }
    }

    if (shouldPlay) {
      void aud.play().catch(() => {
        // Browser may block audio until direct user gesture.
      });
    } else {
      aud.pause();
    }
  }

  useEffect(() => {
    const aud = audioRef.current;
    if (!aud) {
      return;
    }
    if (!voiceEnabled) {
      aud.pause();
      return;
    }
    const vid = videoRef.current;
    if (vid && !vid.paused) {
      syncAudioForTime(vid.currentTime, true);
    }
  }, [voiceEnabled]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  // Pause both video and voiceover in place when the section scrolls out of view.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry && !entry.isIntersecting) {
          audioRef.current?.pause();
          videoRef.current?.pause();
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  function seekTo(idx: number) {
    const chapter = CHAPTERS[idx];
    if (!chapter) {
      return;
    }
    setActiveIndex(idx);
    const vid = videoRef.current;
    if (vid) {
      vid.currentTime = chapter.time;
      void vid.play().catch(() => {
        // User can start playback from native controls.
      });
    }
    if (voiceEnabled) {
      syncAudioForTime(chapter.time, true);
    }
  }

  function handleTimeUpdate() {
    const vid = videoRef.current;
    if (!vid) {
      return;
    }
    const idx = findChapterIndex(vid.currentTime);
    if (idx !== activeIndex) {
      setActiveIndex(idx);
      if (voiceEnabled && !vid.paused) {
        syncAudioForTime(vid.currentTime, true);
      }
    }
  }

  function handlePlay() {
    const vid = videoRef.current;
    if (vid && voiceEnabled) {
      syncAudioForTime(vid.currentTime, true);
    }
  }

  function handlePause() {
    audioRef.current?.pause();
  }

  function handleSeeked() {
    const vid = videoRef.current;
    if (!vid) {
      return;
    }
    const idx = findChapterIndex(vid.currentTime);
    setActiveIndex(idx);
    if (voiceEnabled) {
      syncAudioForTime(vid.currentTime, !vid.paused);
    }
  }

  return (
    <section ref={sectionRef} id="tour" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-coord">01 // PRODUCT TOUR</span>
            <h2 className="section-title">Watch DevFlow save credits in 40 seconds</h2>
            <p className="section-desc">
              See how the readiness gate halts blocked tickets early, trims repeated Jira context,
              and keeps your coding agent grounded in cited requirements.
            </p>
          </div>
          <span className="sample-note">Narrated · 40s HD</span>
        </div>

        <div className="video-shell">
          <div className="video-bar">
            <div className="video-chapters" role="tablist" aria-label="Video chapters">
              {CHAPTERS.map((chapter, idx) => (
                <button
                  key={chapter.id}
                  type="button"
                  role="tab"
                  aria-selected={activeIndex === idx}
                  className="video-ch-btn"
                  onClick={() => seekTo(idx)}
                >
                  {chapter.label}
                </button>
              ))}
            </div>

            <div className="video-controls">
              <button
                type="button"
                className={`video-toggle${voiceEnabled ? ' is-on' : ''}`}
                aria-pressed={voiceEnabled}
                onClick={() => setVoiceEnabled((v) => !v)}
              >
                {voiceEnabled ? 'Voice On' : 'Muted'}
              </button>
              <button
                type="button"
                className={`video-toggle${captionsOn ? ' is-on' : ''}`}
                aria-pressed={captionsOn}
                onClick={() => setCaptionsOn((v) => !v)}
              >
                CC
              </button>
            </div>
          </div>

          <div className="video-frame">
            <video
              ref={videoRef}
              controls
              playsInline
              preload="metadata"
              poster="/devflow-explainer-poster.png"
              onTimeUpdate={handleTimeUpdate}
              onPlay={handlePlay}
              onPause={handlePause}
              onEnded={handlePause}
              onSeeked={handleSeeked}
              aria-label="DevFlow 40 second narrated product walkthrough video"
            >
              <source src="/devflow-explainer.webm" type="video/webm" />
              Your browser does not support embedded WebM video.
            </video>
            <audio ref={audioRef} preload="auto" aria-hidden="true" />
          </div>

          {captionsOn && activeChapter ? (
            <div className="video-caption-bar" aria-live="polite">
              <span className="video-caption-ch">{activeChapter.label}</span>
              <span className="video-caption-text">{activeChapter.caption}</span>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
