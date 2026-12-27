// Loaded on the website only. The site's video preference is separate.
(() => {
  const id = document.currentScript.dataset.project;
  if (navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
  const lang = document.documentElement.lang.split("-")[0];
  const [title, question, no, yes] = {
    en: [
      "Analytics preferences",
      "Allow Microsoft Clarity to record visits and interactions for analytics?",
      "Decline",
      "Allow",
    ],
    fr: [
      "Préférences de mesure",
      "Autoriser Microsoft Clarity à enregistrer les visites et interactions à des fins statistiques ?",
      "Refuser",
      "Autoriser",
    ],
    de: [
      "Analyse verwalten",
      "Darf Microsoft Clarity Besuche und Interaktionen zur Analyse aufzeichnen?",
      "Ablehnen",
      "Zulassen",
    ],
    nl: [
      "Analysevoorkeuren",
      "Mag Microsoft Clarity bezoeken en interacties registreren voor analyse?",
      "Weigeren",
      "Toestaan",
    ],
    it: [
      "Preferenze di analisi",
      "Consentire a Microsoft Clarity di registrare visite e interazioni per fini statistici?",
      "Rifiuta",
      "Consenti",
    ],
    ru: [
      "Настройки аналитики",
      "Разрешить Microsoft Clarity записывать посещения и действия для аналитики?",
      "Отклонить",
      "Разрешить",
    ],
  }[lang];
  document
    .querySelectorAll("form,input,textarea,select,[contenteditable]")
    .forEach((el) => el.setAttribute("data-clarity-mask", "true"));
  const key = "studio.clarity.v1";
  const bar = document.createElement("aside");
  bar.style.cssText =
    "position:fixed;bottom:12px;right:12px;z-index:99999;max-width:min(390px,90vw);padding:14px;background:#fff;color:#161616;border-radius:12px;box-shadow:0 4px 25px #0002;font:14px/1.5 sans-serif";
  bar.setAttribute("aria-label", title);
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
        "min-height:44px;padding:4px 8px;color:inherit;font:inherit;text-decoration:underline;cursor:pointer";
      b.textContent = label;
      b.onclick = fn;
      bar.append(b);
    }
    if (saved) {
      button(title, () => options());
      return;
    }
    bar.append(question);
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
    button(no, () => choose(false));
    button(yes, () => choose(true));
  }
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {}
  if (saved?.until > Date.now() && saved.allow === true) start();
  options(saved?.until > Date.now());
})();
