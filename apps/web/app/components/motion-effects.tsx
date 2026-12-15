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
    if (!('IntersectionObserver' in window) || !Element.prototype.animate) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const targets = document.querySelectorAll<HTMLElement>([
      '.dc .assurances', '.dc #preview', '.dc .dc-band > div:first-child',
      '.dc .cases > div', '.dc .result', '.dc .story-phone', '.dc .story-steps article',
      '.dc .field-copy', '.dc .desk', '.dc .compare thead', '.dc .compare tbody tr',
      '.dc .compare blockquote', '.dc .dc-plan', '.dc #faq details',
      '.dc #demo form', '.dc .dc-end', '.dc footer'
    ].join(','));
    const running = new Map<Element, Animation>();
    function stop() {
      running.forEach(animation => animation.cancel());
      running.clear();
    }

    // Animate only on entry. Content stays readable before hydration and on observer failure.
    const observer = new IntersectionObserver(entries => {
      let order = 0;
      for (const {target, isIntersecting, boundingClientRect} of entries) {
        // Translation can briefly move an entering card across the observer boundary.
        if (running.has(target)) continue;
        if (!isIntersecting || reduced.matches || target.matches(':focus-within')) continue;
        const compact = target.matches('tr, details, .assurances');
        const lift = compact ? 20 : 42;
        const offset = boundingClientRect.bottom < innerHeight / 2 ? -lift : lift;
        const animation = target.animate([
          { opacity: 0, translate: '0 ' + offset + 'px' },
          { opacity: getComputedStyle(target).opacity, translate: '0 0' }
        ], {
          duration: compact ? 580 : 760,
          delay: Math.min(order++, 3) * 95,
          easing: 'cubic-bezier(.2,.75,.22,1)',
          fill: 'backwards'
        });
        animation.id = 'section-entrance';
        running.set(target, animation);
        animation.onfinish = () => {
          if (running.get(target) === animation) running.delete(target);
        };
      }
    }, { rootMargin: '0px 0px -24px 0px' });
    function configure() {
      observer.disconnect();
      stop();
      if (!reduced.matches) targets.forEach(target => observer.observe(target));
    }
    configure();
    reduced.addEventListener('change', configure);
    return () => {
      reduced.removeEventListener('change', configure);
      observer.disconnect();
      stop();
    };
  }, []);

  return null;
}
