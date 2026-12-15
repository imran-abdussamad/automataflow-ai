'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

const cycleMs = 12_000;
const arrivals = [1800, 3000, 4350, 5600, 6700];

export default function PhonePreview({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const root = frame.current;
    if (!root || !('IntersectionObserver' in window) || !Element.prototype.animate) return;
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
      visible = entry.intersectionRatio >= .18;
      updatePlayback();
    }, { threshold: .18 });
    const setup = () => {
      animations.splice(0).forEach(animation => animation.cancel());
      setEnabled(!reduced.matches);
      if (reduced.matches || paused) return;
      const run = (query:string, frames:Keyframe[]) => {
        root.querySelectorAll(query).forEach(el=>animations.push(el.animate(frames,{duration:cycleMs,iterations:Infinity})));
      };
      const show = (query:string, start:number, end=11600, duration=280) => run(query,[
        {offset:0,opacity:0},
        {offset:start/cycleMs,opacity:0,transform:'translateY(7px) scale(.96)',easing:'ease-out'},
        {offset:(start+duration)/cycleMs,opacity:1,transform:'none'},
        {offset:end/cycleMs,opacity:1},
        {offset:(end+140)/cycleMs,opacity:0},
        {offset:1,opacity:0},
      ]);
      show('.call-banner',0,1380,180);
      show('.call-banner b:first-child',0,640,90);
      show('.call-banner b:last-child',760,1380,90);
      show('.dc-caller',780);
      run('.dc-device', [0,1,2,3,4,5,6].map((n)=>({offset:n*.006,transform:'translateX('+(n===6||!n?0:n%2?2:-2)+'px)'})).concat([{offset:1,transform:'translateX(0px)'}]));
      arrivals.forEach((time,i)=>{
        const row = '.dc-chat span:nth-child('+(i+1)+')';
        show(row+' i', time-650,time-140,120);
        show(row+' em',time);
      });
      show('.dc-outcome',7100);
      run('.dc-outcome svg path', [{offset:0,strokeDashoffset:'1'},{offset:.6,strokeDashoffset:'1'},{offset:.64,strokeDashoffset:'0'},{offset:1,strokeDashoffset:'0'}]);
      updatePlayback();
    };
    setup();
    observer.observe(root);
    document.addEventListener('visibilitychange', updatePlayback);
    reduced.addEventListener('change', setup);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', updatePlayback);
      reduced.removeEventListener('change', setup);
      animations.forEach(animation => animation.cancel());
    };
  }, [paused]);

  return <figure ref={frame} id="preview" data-paused={paused} aria-label="SMS preview of a missed call followed by an inspection booking">
    {children}
    {enabled && <button type="button" className="dc-motion" title={paused ? "Play conversation" : "Pause conversation"} onClick={() => setPaused(value => !value)}
      aria-label={paused ? 'Play conversation animation' : 'Pause conversation animation'}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d={paused ? 'M4 2v12l10-6z' : 'M3 2h3v12H3zm7 0h3v12h-3z'}/>
      </svg>
    </button>}
  </figure>;
}
