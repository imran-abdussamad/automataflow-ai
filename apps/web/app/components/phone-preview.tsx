'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

const cycleMs = 12_000;
const arrivals = [200, 1350, 2600, 3950, 4900, 5300];

export default function PhonePreview({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const root = frame.current;
    const chat = root?.querySelector('.dc-chat');
    if (!root || !chat || !('IntersectionObserver' in window) || !Element.prototype.animate) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const animations: Animation[] = [];
    let visible = false;
    function updatePlayback() {
      for (const animation of animations) {
        if (visible && !document.hidden && !paused) animation.play();
        else animation.pause();
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= .25;
      updatePlayback();
    }, { threshold: .25 });

    const setup = () => {
      animations.splice(0).forEach(animation => animation.cancel());
      setEnabled(!reduced.matches);
      if (reduced.matches || paused) return;

      // Use one timeline so all bubbles fade together after the booking stays in view.
      root.querySelectorAll('.dc-chat span, .dc-outcome').forEach((element, index) => {
        const start = arrivals[index] ?? 5300;
        animations.push(element.animate([
          { offset: 0, opacity: 0 },
          { offset: start / cycleMs, opacity: 0, transform: 'translateY(10px) scale(.94)', easing: 'ease-out' },
          { offset: (start + 380) / cycleMs, opacity: 1, transform: 'none' },
          { offset: .97, opacity: 1 },
          { offset: 1, opacity: 0 },
        ], { duration: cycleMs, iterations: Infinity }));
      });
      updatePlayback();
    };
    setup();
    observer.observe(chat);
    document.addEventListener('visibilitychange', updatePlayback);
    reduced.addEventListener('change', setup);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', updatePlayback);
      reduced.removeEventListener('change', setup);
      animations.forEach(animation => animation.cancel());
    };
  }, [paused]);

  return <figure ref={frame} id="preview" aria-label="SMS preview of a missed call followed by an inspection booking">
    {children}
    {enabled && <button type="button" className="dc-motion" onClick={() => setPaused(value => !value)}
      aria-label={paused ? 'Play conversation animation' : 'Pause conversation animation'}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d={paused ? 'M4 2v12l10-6z' : 'M3 2h3v12H3zm7 0h3v12h-3z'}/>
      </svg>
    </button>}
  </figure>;
}
