'use client';

import { FC, useEffect, useRef } from 'react';

interface XWidgets {
  createTweet: (
    id: string,
    target: HTMLElement,
    options: Record<string, string | boolean>
  ) => Promise<HTMLElement | undefined>;
}

const WAIT_MS = 8000;

// X's widgets.js, loaded the first time a post needs it. A load that failed
// is tried again by the next one.
let widgets: Promise<XWidgets> | undefined;
const loadWidgets = () =>
  (widgets ||= new Promise<XWidgets>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      widgets = undefined;
      script.remove();
      reject(new Error('widgets.js did not load'));
    };
    const timeout = setTimeout(fail, WAIT_MS);
    script.src = 'https://platform.twitter.com/widgets.js';
    script.async = true;
    script.onerror = () => {
      clearTimeout(timeout);
      fail();
    };
    script.onload = () => {
      clearTimeout(timeout);
      const loaded = (window as any).twttr?.widgets;
      if (loaded) {
        resolve(loaded);
      } else {
        fail();
      }
    };
    document.head.appendChild(script);
  }));

// X's official embed of a post, in light mode. Calls onReady once it shows;
// when X is blocked, slow or doesn't have the post it stays empty, so the
// parent keeps its own card until then, and a link to the post.
export const DeskXEmbed: FC<{ postId: string; onReady: () => void }> = ({
  postId,
  onReady,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    // its own element, so a late answer for another post is dropped with it
    const target = document.createElement('div');
    ref.current?.appendChild(target);
    let active = true;
    loadWidgets()
      .then((x) =>
        x.createTweet(postId, target, {
          theme: 'light',
          conversation: 'none',
          dnt: true,
        })
      )
      .then((tweet) => active && tweet && ready.current())
      .catch(() => undefined);
    return () => {
      active = false;
      target.remove();
    };
  }, [postId]);
  // inert: focus inside X's frame would take the page's shortcuts away
  return <div ref={ref} inert className="[&_.twitter-tweet]:!my-0" />;
};
