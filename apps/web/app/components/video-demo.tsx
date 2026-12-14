'use client';

import { useRef } from 'react';
import styles from './video-demo.module.css';

const demoUrl = '/automataflow-demo.mp4';

export default function VideoDemo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  function openDemo() {
    dialog.current?.showModal();
    // Keep playback inside the click gesture for mobile browsers.
    video.current?.play().catch(() => {
      // Native controls remain available if automatic playback is blocked.
    });
  }

  function resetDemo() {
    const player = video.current;
    if (player) {
      player.pause();
      player.currentTime = 0;
    }
  }

  return (
    <>
      <button type="button" className={`af-secondary-link ${styles.trigger}`} aria-haspopup="dialog" onClick={openDemo}>
        <span aria-hidden="true">▶</span> See how it works
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="AutomataFlow AI product demo"
        onClose={resetDemo}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className={styles.header}>
          AutomataFlow AI
          <button type="button" aria-label="Close video" onClick={() => dialog.current?.close()}>×</button>
        </div>
        <video ref={video} src={demoUrl} controls playsInline preload="none" aria-label="AutomataFlow AI walkthrough" />
      </dialog>
    </>
  );
}
