'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

export default function PhonePreview({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLElement>(null);
  const [phase, setPhase] = useState<'static' | 'waiting' | 'playing'>('static');

  useEffect(() => {
    const chat = frame.current?.querySelector('.dc-chat');
    if (!chat || !('IntersectionObserver' in window)) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !reduced.matches) {
        setPhase('playing');
        observer.disconnect();
      }
    }, { threshold: .3 });

    function setup() {
      observer.disconnect();
      if (reduced.matches) setPhase('static');
      else if (chat) {
        setPhase('waiting');
        observer.observe(chat);
      }
    }
    setup();
    reduced.addEventListener('change', setup);
    return () => {
      reduced.removeEventListener('change', setup);
      observer.disconnect();
    };
  }, []);

  function replay() {
    frame.current?.querySelector('.dc-chat')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    frame.current?.getAnimations({ subtree: true }).forEach(animation => {
      if (!(animation instanceof CSSAnimation) || animation.animationName !== 'dc-pop') return;
      animation.currentTime = 0;
      animation.play();
    });
  }

  return <figure ref={frame} id="preview" data-phase={phase} aria-label="Example of a missed call followed by an SMS booking">
    {children}
    <figcaption>Example lead activity
      {phase === 'playing' && <button type="button" onClick={replay} aria-label="Replay SMS conversation">↻ Replay</button>}
    </figcaption>
  </figure>;
}
