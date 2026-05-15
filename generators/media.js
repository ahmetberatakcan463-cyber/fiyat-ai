const Replicate = require('replicate');

const replicate = new Replicate({ auth: process.env.REPLICATE_API_TOKEN });

// ── Resim üret (FLUX Schnell — hızlı, kaliteli) ──
async function generateImage(prompt, options = {}) {
  const {
    width = 1024,
    height = 1024,
    steps = 4,
    style = 'realistic'
  } = options;

  // Türkçe prompt'u İngilizce'ye çevirme ipucu ekle
  const enhancedPrompt = `${prompt}, high quality, professional product photography, clean background, 4K, sharp, detailed`;

  const output = await replicate.run(
    'black-forest-labs/flux-schnell',
    {
      input: {
        prompt: enhancedPrompt,
        num_outputs: 1,
        aspect_ratio: width === height ? '1:1' : width > height ? '16:9' : '9:16',
        output_format: 'webp',
        output_quality: 90,
        go_fast: true,
        megapixels: '1',
        num_inference_steps: steps,
      }
    }
  );

  const url = Array.isArray(output) ? output[0] : output;
  return { success: true, url: url?.toString() || url, prompt: enhancedPrompt };
}

// ── Video üret — kısa klipler zinciri ile uzun video ──
async function generateVideo(prompt, options = {}) {
  const { duration = 5 } = options; // saniye cinsinden, max 300 (5 dk)

  const enhancedPrompt = `${prompt}, cinematic, smooth motion, high quality, professional`;
  const negative = 'blur, low quality, distorted, static, flickering, watermark';

  // Tek klip max ~10 saniye; uzun videolar için segmentlere böl
  const SEGMENT_SEC = 8;
  const segments = Math.ceil(duration / SEGMENT_SEC);

  if (segments === 1) {
    // Kısa video — tek seferde
    const output = await replicate.run('wavespeedai/wan-2.1-t2v-480p', {
      input: {
        prompt: enhancedPrompt,
        negative_prompt: negative,
        num_frames: Math.min(duration * 16, 128),
        guidance_scale: 7.5,
        num_inference_steps: 30,
        fast_mode: 'Balanced',
      }
    });
    const url = Array.isArray(output) ? output[0] : output;
    return { success: true, url: url?.toString() || url, prompt: enhancedPrompt, duration, segments: 1 };
  }

  // Uzun video — paralel segmentler üret
  const segmentPromises = Array.from({ length: segments }, (_, i) => {
    const segPrompt = i === 0
      ? enhancedPrompt
      : `${enhancedPrompt}, continuation scene ${i + 1} of ${segments}, seamless transition`;
    return replicate.run('wavespeedai/wan-2.1-t2v-480p', {
      input: {
        prompt: segPrompt,
        negative_prompt: negative,
        num_frames: 128,
        guidance_scale: 7.5,
        num_inference_steps: 25,
        fast_mode: 'Fast',
      }
    });
  });

  const results = await Promise.all(segmentPromises);
  const urls = results.map(r => {
    const u = Array.isArray(r) ? r[0] : r;
    return u?.toString() || u;
  }).filter(Boolean);

  return {
    success: true,
    url: urls[0],          // ana video (ilk segment)
    allSegments: urls,     // tüm segmentler
    prompt: enhancedPrompt,
    duration,
    segments: urls.length,
    note: urls.length > 1
      ? `${urls.length} ayrı video klibi üretildi (her biri ~${SEGMENT_SEC}s). Birleştirmek için video editörüne aktar.`
      : null
  };
}

module.exports = { generateImage, generateVideo };
