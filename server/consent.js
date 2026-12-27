// Loaded on the website only. The site's video preference is separate.
(() => {
  const id = document.currentScript.dataset.project;
  const key = "studio.clarity.v1";
  const bar = document.createElement("aside");
  bar.style.cssText =
    "position:fixed;bottom:12px;right:12px;z-index:99999;max-width:min(390px,90vw);padding:14px;background:#fff;color:#161616;border-radius:12px;box-shadow:0 4px 25px #0002;font:14px/1.5 sans-serif";
  document.body.append(bar);
  function start() {
    window.clarity =
      window.clarity ||
      function () {
        (window.clarity.q = window.clarity.q || []).push(arguments);
      };
    window.clarity("consentv2", {
      analytics_Storage: "granted",
      ad_Storage: "denied",
    });
    const script = document.createElement("script");
    script.src = "https://www.clarity.ms/tag/" + id;
    document.head.append(script);
  }
  function options(saved) {
    bar.replaceChildren();
    function button(label, fn) {
      const b = document.createElement("button");
      b.style.cssText =
        "padding:4px 8px;color:inherit;font:inherit;text-decoration:underline;cursor:pointer";
      b.textContent = label;
      b.onclick = fn;
      bar.append(b);
    }
    if (saved) {
      button("Analytics preferences", () => options());
      return;
    }
    bar.append(
      "Allow Microsoft Clarity to record visits and interactions for analytics?",
    );
    const choose = (allow) => {
      try {
        localStorage.setItem(
          key,
          JSON.stringify({ allow, until: Date.now() + 180 * 86400000 }),
        );
      } catch {}
      if (allow && !window.clarity) start();
      if (!allow && window.clarity) {
        window.clarity("consentv2", {
          analytics_Storage: "denied",
          ad_Storage: "denied",
        });
        location.reload();
      }
      options(true);
    };
    button("Decline", () => choose(false));
    button("Allow", () => choose(true));
  }
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {}
  if (saved?.until > Date.now() && saved.allow === true) start();
  options(saved?.until > Date.now());
})();
