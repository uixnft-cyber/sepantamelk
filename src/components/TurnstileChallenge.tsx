import { useEffect, useRef } from 'react';

interface TurnstileWidgetApi {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
      theme: 'light' | 'dark';
    },
  ) => string;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileWidgetApi;
  }
}

const TURNSTILE_SCRIPT_ID = 'sepanta-turnstile-api';

interface TurnstileChallengeProps {
  onToken: (token: string) => void;
}

export function TurnstileChallenge({ onToken }: TurnstileChallengeProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

  useEffect(() => {
    if (!siteKey || !elementRef.current) return;
    let active = true;
    let script = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = TURNSTILE_SCRIPT_ID;
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const render = () => {
      if (!active || !window.turnstile || !elementRef.current) return;
      widgetIdRef.current = window.turnstile.render(elementRef.current, {
        sitekey: siteKey,
        callback: onToken,
        'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''),
        theme: 'light',
      });
    };

    if (window.turnstile) render();
    else script.addEventListener('load', render, { once: true });

    return () => {
      active = false;
      script?.removeEventListener('load', render);
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, onToken]);

  if (!siteKey) {
    return <p className="text-xs text-amber-700">Turnstile site key is not configured.</p>;
  }

  return <div ref={elementRef} aria-label="Security verification" />;
}
