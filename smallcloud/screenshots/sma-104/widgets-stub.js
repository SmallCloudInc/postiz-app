// Stands in for platform.twitter.com/widgets.js in the browser run. Posts
// ending in 333 render, any other one is "not found", as X answers it.
window.twttr = {
  widgets: {
    createTweet: async (id, target, options) => {
      window.stubCalls = [...(window.stubCalls || []), { id, options }];
      if (!id.endsWith('333')) return undefined;
      const frame = document.createElement('iframe');
      frame.style.cssText = 'width:100%;max-width:550px;height:420px;border:0';
      frame.srcdoc = '<body style="margin:0;font:15px sans-serif"><div style="box-sizing:border-box;height:418px;border:1px solid #cfd9de;border-radius:12px;padding:14px;background:#fff"><b>Miao</b> <span style="color:#536471">@miao</span><p>[stub of X\'s official embed, theme ' + options.theme + ']</p><p>Maintaining a fork of an open-source scheduler: worth it?</p><div style="height:230px;background:#eff3f4;border-radius:12px"></div></div>';
      const wrap = document.createElement('div');
      wrap.className = 'twitter-tweet';
      wrap.appendChild(frame);
      target.appendChild(wrap);
      return wrap;
    },
  },
};
