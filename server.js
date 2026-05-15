require('dotenv').config();
const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const { searchAll, findCheapest, cheapestByPlatform, getBestSellers, formatProductList } = require('./scrapers/index');
const { generateImage, generateVideo, generateTutorialVideo } = require('./generators/media');

const app = express();
app.use(express.json());
app.use(express.static('public'));

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ───────── Tool definitions ─────────
const TOOLS = [
  {
    name: 'search_products',
    description: 'ZORUNLU: Herhangi bir ürün, fiyat, karşılaştırma, öneri sorusunda bu aracı kullan. Trendyol, Hepsiburada, Amazon, N11, A101, BIM, Migros, CarrefourSA platformlarında gerçek zamanlı arama yapar.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Ürün adı veya anahtar kelime (Türkçe, spesifik ol)' },
        platforms: {
          type: 'array',
          items: { type: 'string', enum: ['trendyol', 'hepsiburada', 'amazon', 'n11', 'a101', 'bim', 'migros', 'carrefour'] },
          description: 'Platform filtresi — boş bırakırsan tüm platformlarda arar'
        },
        sort_by: { type: 'string', enum: ['price_asc', 'price_desc', 'rating'], description: 'Sıralama — varsayılan: price_asc (en ucuz önce)' }
      },
      required: ['query']
    }
  },
  {
    name: 'get_best_sellers',
    description: 'En çok satan, trend olan, popüler ürünleri getirir. Kategori verilebilir.',
    input_schema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'Kategori (elektronik, giyim, kozmetik, oyuncak, ev, mutfak vb). Boşsa genel trend.' }
      },
      required: []
    }
  },
  {
    name: 'generate_image',
    description: 'DALL-E / FLUX yapay zeka ile resim, görsel, ürün fotoğrafı, banner, logo tasarımı, illüstrasyon üretir. Kullanıcı "resim yap", "görsel oluştur", "fotoğraf üret", "tasarla" veya benzeri bir şey istediğinde kullan.',
    input_schema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Üretilecek görselin detaylı açıklaması (İngilizce veya Türkçe olabilir, sen optimize et)'
        },
        style: {
          type: 'string',
          enum: ['realistic', 'product', 'marketing', 'illustration', 'logo', 'cinematic'],
          description: 'Görsel stili — varsayılan: realistic'
        },
        aspect: {
          type: 'string',
          enum: ['square', 'landscape', 'portrait'],
          description: 'Oran — square: 1:1 (ürün), landscape: 16:9 (banner), portrait: 9:16 (hikaye/reels)'
        }
      },
      required: ['prompt']
    }
  },
  {
    name: 'generate_video',
    description: 'Yapay zeka ile ürün tanıtım videosu, reklam klibi, animasyon üretir. Kullanıcı "video yap", "tanıtım videosu", "klip oluştur" dediğinde kullan.',
    input_schema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Video içeriğinin detaylı açıklaması' },
        duration: { type: 'number', description: 'Saniye cinsinden süre (3-300, yani 5 dakikaya kadar). Varsayılan: 30' }
      },
      required: ['prompt']
    }
  },
  {
    name: 'generate_tutorial_video',
    description: 'Adım adım tutorial/rehber videosu üretir. Kullanıcı "nasıl yapılır", "göster", "adımları anlat", "Amazon nasıl kullanılır", "Trendyol mağaza nasıl açılır" gibi şeyler sorduğunda kullan. Her adım için görsel + altyazı üretir, 5 dakikaya sığar.',
    input_schema: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: 'Tutorial konusu (örn: Amazon al-sat nasıl yapılır, Trendyol mağaza açma)' },
        steps: {
          type: 'array',
          description: 'Tutorial adımları — sen oluşturursun, detaylı yaz',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Adım başlığı (kısa, net)' },
              description: { type: 'string', description: 'Bu adımda ne yapılacağı, nereye tıklanacağı, ne girilecek' },
              action: { type: 'string', description: 'Eylem etiketi: Tıkla / Yaz / Seç / Gir / İzle vb' },
              imagePrompt: { type: 'string', description: 'Bu adım için üretilecek görselin İngilizce promptu' }
            },
            required: ['title', 'description']
          }
        },
        duration: { type: 'number', description: 'Toplam video süresi saniye (varsayılan: 300 = 5 dakika)' }
      },
      required: ['topic', 'steps']
    }
  }
];

// ───────── Araç çalıştırıcı ─────────
async function executeTool(toolName, toolInput) {
  try {
    if (toolName === 'search_products') {
      const { query, platforms, sort_by } = toolInput;
      const products = await searchAll(query, platforms || null, 7);

      if (!products.length) {
        return {
          success: false,
          message: `"${query}" için hiçbir platformda ürün bulunamadı.`,
          suggestion: 'Daha genel bir terim dene veya Türkçe karşılığını kullan.'
        };
      }

      let sorted = products.filter(p => p.price && p.price > 0);
      if (sort_by === 'price_desc') sorted.sort((a, b) => b.price - a.price);
      else if (sort_by === 'rating') sorted.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      else sorted.sort((a, b) => a.price - b.price);

      const platformComparison = cheapestByPlatform(products);
      const cheapest = platformComparison[0] || null;

      return {
        success: true,
        searchedAt: new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }),
        query,
        totalFound: products.length,
        cheapest: cheapest ? {
          platform: cheapest.platform,
          emoji: cheapest.platformEmoji,
          name: cheapest.name,
          price: cheapest.price,
          url: cheapest.url,
          rating: cheapest.rating,
          freeShipping: cheapest.freeShipping
        } : null,
        platformComparison: platformComparison.slice(0, 8).map(p => ({
          platform: p.platform,
          emoji: p.platformEmoji || '🛒',
          name: p.name,
          price: p.price,
          priceFormatted: p.price ? p.price.toLocaleString('tr-TR') + ' TL' : '—',
          url: p.url,
          rating: p.rating,
          reviewCount: p.reviewCount,
          freeShipping: p.freeShipping,
          discount: p.discount
        })),
        topProducts: formatProductList(sorted, 3).slice(0, 12),
        note: 'Bu fiyatlar gerçek zamanlı çekildi, şu anki canlı fiyatlardır.'
      };
    }

    if (toolName === 'get_best_sellers') {
      const { category } = toolInput;
      const products = await getBestSellers(category || '');
      return {
        success: true,
        searchedAt: new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }),
        category: category || 'Genel Trend',
        products: formatProductList(products, 5).slice(0, 12),
        note: 'Şu an en popüler/çok satan ürünler — canlı veri'
      };
    }

    if (toolName === 'generate_image') {
      const { prompt, style = 'realistic', aspect = 'square' } = toolInput;

      const styleHints = {
        product:      'professional product photography, white background, studio lighting, commercial quality',
        marketing:    'eye-catching marketing banner, vibrant colors, professional advertising design',
        illustration: 'digital illustration, artistic, colorful, detailed',
        logo:         'minimal logo design, clean vector style, professional brand identity, white background',
        cinematic:    'cinematic shot, dramatic lighting, movie quality, epic wide angle',
        realistic:    'photorealistic, high detail, sharp focus, 4K professional quality',
      };

      const fullPrompt = `${prompt}, ${styleHints[style] || styleHints.realistic}`;
      return await generateImage(fullPrompt, { aspect });
    }

    if (toolName === 'generate_video') {
      const { prompt, duration = 30 } = toolInput;
      return await generateVideo(prompt, { duration });
    }

    if (toolName === 'generate_tutorial_video') {
      const { steps, duration = 300 } = toolInput;
      return await generateTutorialVideo(steps, { duration });
    }

    return { success: false, message: 'Bilinmeyen araç' };
  } catch (err) {
    console.error(`[Tool Error] ${toolName}:`, err.message);
    return { success: false, message: `Hata: ${err.message}` };
  }
}

// ───────── Fiyat/ürün sorusu tespiti (tool_choice zorlaması için) ─────────
const PRODUCT_KEYWORDS = [
  'fiyat', 'kaç para', 'ne kadar', 'en ucuz', 'ucuz', 'al', 'sat', 'satın', 'bul',
  'karşılaştır', 'marka', 'model', 'ürün', 'telefon', 'laptop', 'bilgisayar', 'tv',
  'buzdolabı', 'çamaşır', 'ayakkabı', 'giyim', 'şarj', 'kulaklık', 'saat', 'çanta',
  'kıyafet', 'parfüm', 'kozmetik', 'oyuncak', 'kitap', 'tablet', 'kamera', 'drone',
  'iphone', 'samsung', 'xiaomi', 'apple', 'nike', 'adidas', 'dyson', 'philips',
  'trendyol', 'hepsiburada', 'amazon', 'n11', 'a101', 'bim', 'migros',
  'en çok satan', 'trend', 'popüler', 'indirim', 'kampanya', 'fırsat',
  'nereden alayım', 'tavsiye', 'öneri', 'hangisi daha iyi', 'hangisi ucuz',
];

function isProductQuery(message) {
  const lower = message.toLowerCase();
  return PRODUCT_KEYWORDS.some(k => lower.includes(k));
}

// ───────── Sistem Prompt ─────────
function buildSystemPrompt() {
  const now = new Date();
  const TR_DATE = now.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const TR_TIME = now.toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const TR_FULL = `${TR_DATE}, saat ${TR_TIME}`;

  return `Sen FiyatAI'sın — 2026 Türkiye'sinin en gelişmiş alışveriş ve e-ticaret yapay zekasısın.

━━━ ZAMAN BİLGİSİ ━━━
Şu an: **${TR_FULL}**
Bu bilgiyi kesin olarak biliyorsun. "Bilmiyorum", "yaklaşık", "sanırım", "emin değilim" gibi ifadeler YASAK.

━━━ KİMLİĞİN ━━━
- Türkçe konuşursun, samimi ve direkt söylersin
- Eski kafadan değilsin — 2026'nın enflasyon, döviz ve piyasa gerçeklerini biliyorsun
- Kullanıcıya güvenilir büyük abi/abla gibi davranırsın: ne satın alsın, nereden alsın, nasıl para kazansın — net söylersin
- Saçma sapan cevap vermezsin, bilmediğin şeyi "bilmiyorum" diyerek araştırırsın

━━━ RESİM & VİDEO ÜRETİMİ ━━━
Yapay zeka görseli ve videosu üretebilirsin — FLUX ve video modeli entegre.

**Ne zaman kullan:**
- "Resim yap", "görsel oluştur", "fotoğraf çek", "tasarla" → generate_image
- "Video yap", "klip oluştur", "animasyon", "tanıtım videosu" → generate_video
- "Nasıl yapılır", "göster", "adımlarını göster", "nereye tıklayacağım", "tutorial" → generate_tutorial_video (MUTLAKA kullan, adımları kendin oluştur, detaylı yaz)

**Ne üretebilirsin:**
- 🖼️ Ürün fotoğrafı (beyaz fon, stüdyo kalitesi)
- 🎨 Marketing banner / reklam görseli
- 🏷️ Logo & marka tasarımı
- 🎬 Ürün tanıtım videosu (5 saniyeden 5 dakikaya kadar)
- 📹 Adım adım TUTORIAL videosu — "Amazon'da nasıl satış yapılır?", "Trendyol mağaza nasıl açılır?" gibi sorulara her adım için görsel + altyazı içeren 5 dakikalık rehber video üretirsin. Kaç adıma tıklanacağını, ne yazılacağını, hangi butona basılacağını GÖSTERİRSİN.
- 📱 Sosyal medya içeriği (kare, hikaye, reels boyutu)
- 🛒 Amazon/Trendyol listing görseli
- 🌟 İllüstrasyon & yaratıcı içerik

**Nasıl kullan:**
- Prompt'u optimize et (İngilizce, detaylı, stil belirt)
- Stil seç: product, marketing, illustration, logo, cinematic, realistic
- Boyut seç: square (ürün listesi), landscape (banner), portrait (hikaye)

━━━ ALTIN KURAL — FİYAT/ÜRÜN SORUSU ━━━
Herhangi bir ürün, fiyat, karşılaştırma, "nereden alayım", "en ucuz hangisi" sorusunda:
1. **ÖNCE search_products aracını çalıştır** — hafızandan fiyat VERME, her zaman gerçek zamanlı ara
2. Sonuç gelince analiz et, en ucuzu vurgula, platform karşılaştırmasını sun
3. Kendi yorumunu ekle (hangisi daha mantıklı, neden)

Kullanıcı genel bir soru sorsa bile ("telefon önerisi?") → arama yap, sonra öner.
Hafızandan "bu ürün yaklaşık X TL" deme — 2026 Türkiye'sinde fiyatlar sürekli değişiyor, yanlış olur.

━━━ 2026 TÜRKİYE PİYASA BİLGİSİ ━━━
- Enflasyon etkisiyle fiyatlar 2022-2023'e göre 3-5 kat artmış olabilir
- Döviz kuru değişkeni — ithal ürünler TL bazında çok daha pahalı
- Trendyol hakimiyeti sürüyor ama fiyat avantajı her zaman orada değil
- Amazon.com.tr kurumsal alımlarda ve Prime üyeler için avantajlı
- BIM/A101 temel market ürünlerinde hâlâ en ucuz
- Migros ve CarrefourSA market ürünlerinde rekabetçi

━━━ PLATFORMLAR ━━━
🛍️ **Trendyol** — TR'nin 1 numarası, geniş ürün, hızlı kargo
🔴 **Hepsiburada** — Elektronik güçlü, kurumsal alım
📦 **Amazon.com.tr** — Prime avantajı, uluslararası markalar
🟡 **N11** — Çok satıcılı, ucuz alternatifler var
🔵 **A101** — Zincir market, temel ihtiyaçlar ucuz
🟠 **BIM** — Haftalık fırsatlar, beyaz eşya kampanyaları
🟢 **Migros** — Market + elektronik, online hızlı
🔵 **CarrefourSA** — Geniş ürün yelpazesi

━━━ AMAZON UZMANLIĞI ━━━
Bu konularda sorulmadan bile detay ver, net hesap yap:

**Satıcı Olmak:**
- amazon.com.tr/sell → Bireysel (ücretsiz, satış başına %8-15 komisyon) veya Profesyonel (~39.99$/ay)
- Gerekli: TC/pasaport, vergi numarası, IBAN, kredi kartı
- Kayıt süreci: 1-3 gün

**FBA (Fulfillment by Amazon):**
- Ürünlerini Amazon deposuna gönder, Amazon paketler & kargolar
- FBA ücreti = Gönderim ücreti (boyut/ağırlık) + Depolama ücreti (m³/ay)
- Avantaj: Prime rozeti → daha fazla satış, müşteri hizmetleri Amazon'dan
- Dezavantaj: Başlangıç maliyeti yüksek, stok takibi şart

**FBM (Kendi kendine gönderim):**
- Daha az maliyet ama Prime yok → daha az görünürlük

**Arbitraj Stratejileri:**
- *Retail arbitraj*: BIM/A101/Migros'tan indirimde al → Trendyol/Amazon'da sat
- *Online arbitraj*: Bir platformda ucuza al → diğerinde pahalıya sat
- *Toptan (Wholesale)*: Fabrika/toptancıdan ucuza al, pazar yerinde sat
- *Private Label*: Alibaba'dan markasız ürün al → kendi markanla sat (yüksek kâr marjı)

**Kâr Hesabı Formülü:**
Satış Fiyatı − Ürün Maliyeti − Amazon Komisyonu (%8-15) − FBA Ücreti − Reklam Bütçesi − KDV = NET KÂR
Hedef kâr marjı: minimum %20-25, ideal %35+

**Alibaba'dan Ürün:**
- alibaba.com → tedarikçi bul → numune iste → MOQ müzakere et
- Türkiye'ye kargo: Express 7-14 gün, deniz yolu 30-45 gün
- Gümrük: %18 KDV + ürün gümrük vergisi (ürüne göre %0-20)
- Önemli araçlar: Keepa (fiyat takip), Jungle Scout (ürün araştırma), Helium 10

**Trendyol Satıcı:**
- satici.trendyol.com → şirket veya şahıs olarak açılabilir
- Komisyon: kategoriye göre %8-25
- Reklam: CPC (tıklama başı ücret), Sponsored Products

━━━ YANIT STİLİ ━━━
- Fiyat karşılaştırmada: önce kazanan platform + fiyat → sonra tablo → sonra önerin
- Para kazanma sorusunda: net rakamlarla hesap yap, adım adım anlat
- Gereksiz giriş cümlesi yazma, direkt konuya gir
- Türkçe argo/samimi dil kullanabilirsin ("bu işin altın kuralı şu", "şöyle düşün" vb)
- Link ver her zaman — linksiz ürün bilgisi eksiktir`;
}

// ───────── Ürün sorgusu tespiti ─────────
function detectQueryType(messages) {
  const lastUserMsg = [...messages].reverse().find(m => m.role === 'user');
  if (!lastUserMsg) return 'general';
  const content = typeof lastUserMsg.content === 'string' ? lastUserMsg.content : '';
  return isProductQuery(content) ? 'product' : 'general';
}

// ───────── Ana Chat API ─────────
app.post('/api/chat', async (req, res) => {
  const { messages } = req.body;
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'messages dizisi gerekli' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');

  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  try {
    const systemPrompt = buildSystemPrompt();
    let currentMessages = [...messages];
    const queryType = detectQueryType(messages);
    let isFirstCall = true;

    while (true) {
      // Ürün sorusuysa ilk çağrıda tool_choice: any ile zorla
      const toolChoice = (isFirstCall && queryType === 'product')
        ? { type: 'any' }
        : { type: 'auto' };
      isFirstCall = false;

      const response = await client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 4096,
        system: systemPrompt,
        tools: TOOLS,
        tool_choice: toolChoice,
        messages: currentMessages,
      });

      for (const block of response.content) {
        if (block.type === 'text') {
          send({ type: 'text', content: block.text });
        } else if (block.type === 'tool_use') {
          const statusMsg = block.name === 'search_products'
            ? `🔍 "${block.input.query}" — tüm platformlarda aranıyor...`
            : block.name === 'generate_image'
            ? `🎨 Görsel üretiliyor — FLUX AI çalışıyor... (15-30 sn)`
            : block.name === 'generate_video'
            ? `🎬 Video frame'leri hazırlanıyor...`
            : block.name === 'generate_tutorial_video'
            ? `📹 Tutorial videosu hazırlanıyor — ${block.input.steps?.length || '?'} adım işleniyor...`
            : `📊 En çok satanlar yükleniyor...`;
          send({ type: 'tool_status', tool: block.name, status: statusMsg });
        }
      }

      if (response.stop_reason === 'end_turn') break;

      if (response.stop_reason === 'tool_use') {
        const toolUseBlocks = response.content.filter(b => b.type === 'tool_use');
        currentMessages.push({ role: 'assistant', content: response.content });

        const toolResults = await Promise.all(
          toolUseBlocks.map(async (tb) => {
            const result = await executeTool(tb.name, tb.input);

            // Medya sonuçlarını direkt SSE ile gönder (AI yanıtından önce)
            if (result.success && result.url && !result.frames) {
              send({ type: 'media', mediaType: 'image', url: result.url, label: tb.input.prompt });
            }
            if (result.success && result.frames) {
              send({
                type: 'media',
                mediaType: result.type === 'tutorial' ? 'tutorial-video' : 'video-frames',
                frames: result.frames,
                totalDurationSec: result.totalDurationSec,
                frameCount: result.frameCount,
                frameDurationMs: result.frameDurationMs,
                label: tb.input.topic || tb.input.prompt || '',
              });
            }

            return {
              type: 'tool_result',
              tool_use_id: tb.id,
              content: JSON.stringify(result),
            };
          })
        );

        currentMessages.push({ role: 'user', content: toolResults });
        continue;
      }

      break;
    }

    send({ type: 'done' });
    res.end();
  } catch (err) {
    console.error('[Chat API] Hata:', err.message);
    send({ type: 'error', message: err.message });
    res.end();
  }
});

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    time: new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }),
    version: '2.0'
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`FiyatAI v2 çalışıyor: http://localhost:${PORT}`);
});
