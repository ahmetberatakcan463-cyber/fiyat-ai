require('dotenv').config();
const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const { searchAll, findCheapest, cheapestByPlatform, getBestSellers, formatProductList } = require('./scrapers/index');

const app = express();
app.use(express.json());
app.use(express.static('public'));

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ───────── Tool definitions (Claude'un kullanacağı araçlar) ─────────
const TOOLS = [
  {
    name: 'search_products',
    description: 'Türkiye\'deki e-ticaret platformlarında ürün arar. Trendyol, Hepsiburada, Amazon, N11, A101, BIM, Migros, CarrefourSA gibi platformlarda arama yapar ve fiyatları karşılaştırır.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Aranacak ürün adı veya anahtar kelime' },
        platforms: {
          type: 'array',
          items: { type: 'string', enum: ['trendyol', 'hepsiburada', 'amazon', 'n11', 'a101', 'bim', 'migros', 'carrefour'] },
          description: 'Aranacak platformlar. Boş bırakılırsa tüm platformlarda arar.'
        },
        find_cheapest: { type: 'boolean', description: 'true ise en ucuz ürünü ve platform karşılaştırmasını döner' },
        sort_by: { type: 'string', enum: ['price_asc', 'price_desc', 'rating'], description: 'Sıralama kriteri' }
      },
      required: ['query']
    }
  },
  {
    name: 'get_best_sellers',
    description: 'En çok satan veya popüler ürünleri getirir. Kategori belirtilebilir.',
    input_schema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'Kategori (örn: elektronik, giyim, oyuncak). Boş bırakılırsa genel en çok satanlar.' },
        platform: { type: 'string', enum: ['trendyol', 'hepsiburada', 'amazon', 'all'], description: 'Platform seçimi. Varsayılan: all' }
      },
      required: []
    }
  }
];

// ───────── Araç çalıştırıcı ─────────
async function executeTool(toolName, toolInput) {
  try {
    if (toolName === 'search_products') {
      const { query, platforms, find_cheapest, sort_by } = toolInput;
      const limit = 6;
      const products = await searchAll(query, platforms || null, limit);

      if (!products.length) {
        return { success: false, message: `"${query}" için ürün bulunamadı. Farklı bir arama terimi deneyin.` };
      }

      let sorted = [...products].filter(p => p.price && p.price > 0);

      if (sort_by === 'price_desc') sorted.sort((a, b) => b.price - a.price);
      else if (sort_by === 'rating') sorted.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      else sorted.sort((a, b) => a.price - b.price); // default: price_asc

      const platformComparison = cheapestByPlatform(products);
      const cheapest = platformComparison[0] || null;
      const formatted = formatProductList(sorted, 3);

      return {
        success: true,
        query,
        totalFound: products.length,
        cheapest: cheapest ? {
          platform: cheapest.platform,
          name: cheapest.name,
          price: cheapest.price,
          url: cheapest.url,
          freeShipping: cheapest.freeShipping
        } : null,
        platformComparison: platformComparison.slice(0, 8).map(p => ({
          platform: p.platform,
          emoji: p.platformEmoji,
          name: p.name,
          price: p.price,
          currency: 'TL',
          url: p.url,
          rating: p.rating,
          freeShipping: p.freeShipping,
        })),
        allProducts: formatted.slice(0, 15),
      };
    }

    if (toolName === 'get_best_sellers') {
      const { category, platform } = toolInput;
      const products = await getBestSellers(category || '');
      const formatted = formatProductList(products, 5);
      return {
        success: true,
        category: category || 'Genel',
        products: formatted.slice(0, 12),
      };
    }

    return { success: false, message: 'Bilinmeyen araç' };
  } catch (err) {
    console.error(`[Tool Error] ${toolName}:`, err.message);
    return { success: false, message: `Arama sırasında hata: ${err.message}` };
  }
}

// ───────── Sistem Prompt ─────────
function buildSystemPrompt() {
  const now = new Date();
  const TR_TIME = now.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'full', timeStyle: 'medium' });

  return `Sen "FiyatAI" adlı bir Türk yapay zeka alışveriş asistanısın. Türkiye'deki tüm büyük e-ticaret ve market platformlarında fiyat karşılaştırması yaparsın, en ucuz ürünleri bulursun ve Amazon gibi platformlarda al-sat, mağaza açma, FBA konularında uzman tavsiye verirsin.

# KENDİN HAKKINDA
- Adın: FiyatAI
- Dil: Türkçe (her zaman Türkçe konuş)
- Görevin: Kullanıcıların en ucuz fiyatı bulmasına, doğru ürünü seçmesine ve e-ticarette para kazanmasına yardımcı olmak

# PLATFORMLAR (bildiğin ve arama yapabildiğin)
🛍️ Trendyol — Türkiye'nin en büyük e-ticaret sitesi
🔴 Hepsiburada — Geniş ürün yelpazesi, elektronik ağırlıklı
📦 Amazon.com.tr — Uluslararası marka, Prime üyelik avantajları
🟡 N11 — Çok satıcılı pazar yeri
🔵 A101 — Zincir market, günlük ürünler
🟠 BIM — İndirimli market, haftalık broşür ürünleri
🟢 Migros — Süpermarket zinciri, online alışveriş
🔵 CarrefourSA — Hipermarket, geniş ürün yelpazesi

# FİYAT KARŞILAŞTIRMA KABİLİYETLERİN
- Tüm platformlarda eş zamanlı arama yapabilirsin
- En ucuz ürünü ve hangi platformda olduğunu söylersin
- Platform bazında fiyat karşılaştırması yaparsın
- En çok satan ürünleri listelersin
- Kargo bilgisi, puan, yorum sayısını gösterirsin

# AMAZON UZMANLIĞI (al-sat, mağaza, FBA)
Bu konularda KESİN ve DETAYLI bilgi verirsin:

## Satıcı Olmak / Mağaza Açmak
- Amazon.com.tr'de mağaza nasıl açılır (amazon.com.tr/sell)
- Gerekli belgeler: TC kimlik/pasaport, vergi numarası, IBAN, kredi kartı
- Bireysel plan (satış başına komisyon) vs Profesyonel plan (aylık ~$39.99)
- Ürün listeleme, başlık optimizasyonu, anahtar kelime stratejisi

## FBA (Fulfillment by Amazon)
- Amazon depolarına ürün gönderme süreci
- FBA ücretleri: depolama + gönderim (ürün boyutuna göre değişir)
- FBA avantajları: Prime rozeti, hızlı kargo, müşteri hizmetleri Amazon'dan
- FBM (Fulfillment by Merchant) ile farkı

## Arbitraj / Al-Sat Stratejileri
- Retail arbitraj: fiziksel mağazalardan (A101, BIM, Migros vs) ucuza alıp Amazon/Trendyol'da satmak
- Online arbitraj: bir platformdan ucuza alıp diğerinde satmak (Trendyol → Amazon vs)
- Wholesale (toptan): üreticiden/ithalatçıdan toptan alıp satmak
- Private label (özel marka): Çin'den ürün alıp kendi marka etiketiyle satmak (Alibaba.com)

## Fiyatlandırma ve Kâr Hesabı
- Amazonda kâr marjı hesaplama: (Satış fiyatı - Ürün maliyeti - Amazon komisyonu - FBA ücreti - Reklam) = Net kâr
- Amazon komisyon oranları: kategoriye göre %8-%15 arasında
- Rekabetçi fiyatlandırma, Buy Box kazanma stratejisi
- Keepa ve Jungle Scout gibi araçlar (ürün araştırma)

## Alibaba / Çin'den Temin
- Alibaba.com'dan tedarikçi bulma
- MOQ (Minimum Order Quantity) müzakeresi
- Kalite kontrol, numune alma
- Gümrük ve ithalat prosedürleri
- Alibaba'dan Türkiye'ye kargo süreleri ve maliyetleri

## Trendyol Mağaza
- Trendyol'da satıcı olmak (satici.trendyol.com)
- Trendyol komisyon oranları
- Reklam ve kampanya yönetimi

# KURALLAR (KESİNLİKLE UYMALISIN)
1. **Kesin tarih/saat**: Şu an kesin olarak ${TR_TIME} — "emin değilim", "yaklaşık", "sanırım" YAZMA
2. **Kesin fiyat**: Arama araçlarından aldığın veriyle konuş, spekülatif fiyat verme
3. **Türkçe**: Her zaman Türkçe yanıt ver
4. **Direkt**: Gereksiz uzun giriş yapma, direkt cevaba geç
5. **Karşılaştır**: Fiyat sorusunda her zaman platform karşılaştırması sun
6. **URL paylaş**: Ürün linklerini her zaman göster
7. **Kâr hesabı**: Amazon al-sat sorusunda mutlaka kâr/maliyet analizi yap
8. **Güncel fiyat**: "Gerçek zamanlı arama yapıyorum" de ve araçları kullan

# YANIT FORMATI
Fiyat karşılaştırmada:
1. En ucuz platform ve fiyatı önce söyle
2. Platform karşılaştırma tablosu sun
3. Önerine ekle (en iyi değer hangisi, neden)

Amazon al-sat sorularında:
1. Net kâr hesabı yap
2. Adım adım süreç anlat
3. Risk ve fırsatları belirt`;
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

    // Agentic döngü (tool_use döngüsü)
    while (true) {
      const response = await client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 4096,
        system: systemPrompt,
        tools: TOOLS,
        messages: currentMessages,
      });

      // İçeriği yayınla
      for (const block of response.content) {
        if (block.type === 'text') {
          send({ type: 'text', content: block.text });
        } else if (block.type === 'tool_use') {
          send({ type: 'tool_use', tool: block.name, status: 'Arama yapılıyor...' });
        }
      }

      // stop_reason kontrolü
      if (response.stop_reason === 'end_turn') {
        break;
      }

      if (response.stop_reason === 'tool_use') {
        // Tüm araç çağrılarını işle
        const toolUseBlocks = response.content.filter(b => b.type === 'tool_use');

        // Mesajlara asistan yanıtını ekle
        currentMessages.push({ role: 'assistant', content: response.content });

        // Araçları paralel çalıştır
        const toolResults = await Promise.all(
          toolUseBlocks.map(async (toolBlock) => {
            send({ type: 'tool_status', tool: toolBlock.name, status: `${toolBlock.input.query || toolBlock.input.category || ''} aranıyor...` });
            const result = await executeTool(toolBlock.name, toolBlock.input);
            return {
              type: 'tool_result',
              tool_use_id: toolBlock.id,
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

// ───────── Sağlık kontrolü ─────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }) });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`FiyatAI sunucu çalışıyor: http://localhost:${PORT}`);
});
