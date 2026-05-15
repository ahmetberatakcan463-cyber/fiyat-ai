const axios = require('axios');

// ── Pollinations URL builder ──
function pollinationsUrl(prompt, w = 1024, h = 1024, seed = null) {
  const s = seed ?? Math.floor(Math.random() * 9999999);
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}`
    + `?width=${w}&height=${h}&model=flux&seed=${s}&nologo=true&enhance=true`;
}

// ──────────────────────────────────────────────
//  RESİM — Pollinations FLUX (sıfır token)
// ──────────────────────────────────────────────
async function generateImage(prompt, options = {}) {
  const { aspect = 'square' } = options;
  const sizes = { square: [1024, 1024], landscape: [1344, 768], portrait: [768, 1344] };
  const [w, h] = sizes[aspect] || sizes.square;

  const url = pollinationsUrl(prompt, w, h);
  return { success: true, url, prompt, aspect };
}

// ──────────────────────────────────────────────
//  NORMAL VİDEO — frame animasyonu (sıfır token)
//  3 saniyeden 5 dakikaya kadar
// ──────────────────────────────────────────────
async function generateVideo(prompt, options = {}) {
  const durationSec = Math.min(Math.max(options.duration || 10, 3), 300);

  // Frame sayısı ve süre hesabı
  let frameCount, frameDurationMs;
  if (durationSec <= 20) {
    frameCount = Math.ceil(durationSec / 2);       // her 2 saniyede 1 frame
    frameDurationMs = 2000;
  } else if (durationSec <= 60) {
    frameCount = 12;
    frameDurationMs = (durationSec / 12) * 1000;
  } else {
    frameCount = 20;                                // uzun video için 20 keyframe
    frameDurationMs = (durationSec / 20) * 1000;
  }

  const frames = Array.from({ length: frameCount }, (_, i) => {
    const variation = i === 0 ? '' : `, dynamic angle ${i + 1}, same subject, cinematic movement`;
    return {
      url: pollinationsUrl(`${prompt}${variation}`, 1280, 720, Math.floor(Math.random() * 9999999) + i * 777),
      index: i,
      caption: null,
      durationMs: frameDurationMs,
    };
  });

  return { success: true, type: 'video', frames, totalDurationSec: durationSec, frameCount, frameDurationMs, prompt };
}

// ──────────────────────────────────────────────
//  TUTORIAL VİDEO — her adım için görsel + altyazı
//  Amazon/Trendyol gibi "nasıl yapılır" rehberleri
// ──────────────────────────────────────────────
async function generateTutorialVideo(steps, options = {}) {
  const totalDurationSec = options.duration || 300; // varsayılan 5 dk
  const stepDurationSec = Math.round(totalDurationSec / steps.length);

  const frames = steps.map((step, i) => ({
    url: pollinationsUrl(
      step.imagePrompt || `${step.title}, professional flat design illustration, step ${i + 1}, clean modern UI mockup, Turkish e-commerce platform`,
      1280, 720,
      i * 12345
    ),
    index: i,
    stepNumber: i + 1,
    totalSteps: steps.length,
    title: step.title,
    description: step.description,
    action: step.action || null,     // "Tıkla", "Yaz", "Seç" gibi
    caption: `Adım ${i + 1}/${steps.length}: ${step.title}`,
    durationMs: stepDurationSec * 1000,
  }));

  return {
    success: true,
    type: 'tutorial',
    frames,
    totalDurationSec,
    frameCount: steps.length,
    prompt: steps[0]?.title || 'Tutorial',
  };
}

module.exports = { generateImage, generateVideo, generateTutorialVideo };
