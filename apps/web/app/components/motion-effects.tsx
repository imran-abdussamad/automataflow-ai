'use client';

import { useEffect } from 'react';

export default function MotionEffects() {
  useEffect(() => {
    const page = document.querySelector<HTMLElement>('.dc');
    if (!page) return;
    const progress = page.querySelector<HTMLElement>('.read-progress');
    const sections = Array.from(page.querySelectorAll<HTMLAnchorElement>('nav a')).map(link=>({
      link, target:document.getElementById(link.hash.slice(1))
    }));
    let frame = 0;
    function sync() {
      frame = 0;
      const distance = Math.max(1,document.documentElement.scrollHeight-innerHeight);
      if (progress) progress.style.transform = 'scaleX('+Math.max(0,Math.min(1,scrollY/distance))+')';
      sections.forEach(({link,target})=>{
        const rect = target?.getBoundingClientRect();
        const line = innerHeight*.38;
        if(rect && rect.top<=line && rect.bottom>line) link.setAttribute('aria-current','location');
        else link.removeAttribute('aria-current');
      });
    }
    function schedule() { if(!frame) frame=requestAnimationFrame(sync); }
    const resize = new ResizeObserver(schedule);
    resize.observe(page);
    window.addEventListener('scroll',schedule,{passive:true});
    const cleanup = Array.from(page.querySelectorAll<HTMLElement>('.dc-btn,.dc-intro .af-secondary-link')).map(button=>{
      function move(event:PointerEvent){
        if(event.pointerType!=='mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const rect=button.getBoundingClientRect();
        button.style.translate = ((event.clientX-rect.left-rect.width/2)*.055)+'px '+((event.clientY-rect.top-rect.height/2)*.12)+'px';
      }
      function reset(){button.style.removeProperty('translate');}
      button.addEventListener('pointermove',move);
      button.addEventListener('pointerleave',reset);
      return ()=>{button.removeEventListener('pointermove',move);button.removeEventListener('pointerleave',reset);};
    });
    return ()=>{
      resize.disconnect();
      window.removeEventListener('scroll',schedule);
      cancelAnimationFrame(frame);
      cleanup.forEach(dispose=>dispose());
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      targets.forEach((element) => element.classList.add('is-visible'));
      return;
    }

    root.classList.add('af-motion-ready');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -48px 0px' },
    );

    targets.forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
      root.classList.remove('af-motion-ready');
    };
  }, []);

  return null;
}

