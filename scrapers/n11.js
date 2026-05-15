const axios = require('axios');
const cheerio = require('cheerio');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9',
  'Referer': 'https://www.n11.com/',
};

async function searchN11(query, limit = 8) {
  try {
    const url = `https://www.n11.com/arama?q=${encodeURIComponent(query)}&srt=PRICE_ASC`;
    const res = await axios.get(url, { headers: HEADERS, timeout: 12000, maxRedirects: 5 });
    const $ = cheerio.load(res.data);
    const products = [];

    $('li.column.grid-item, [class*="productItem"]').each((i, el) => {
      if (i >= limit) return false;
      const $el = $(el);

      const name = $el.find('h3 a, [class*="productName"], .productName').first().text().trim();
      const priceText = $el.find('[class*="price"], .price ins, .newPrice ins').first().text().trim();
      const price = priceText ? parseFloat(priceText.replace(/[^\d,]/g, '').replace(',', '.')) : null;
      const href = $el.find('a').first().attr('href') || '';
      const url2 = href.startsWith('http') ? href : `https://www.n11.com${href}`;
      const image = $el.find('img').first().attr('src') || $el.find('img').first().attr('data-src') || null;
      const ratingText = $el.find('[class*="rating"] strong, .ratingScore strong').first().text().trim();
      const rating = parseFloat(ratingText) || null;

      if (name && price) {
        products.push({
          platform: 'N11',
          platformEmoji: '🟡',
          name,
          brand: '',
          price,
          currency: 'TL',
          url: url2,
          image,
          rating,
          reviewCount: 0,
          discount: 0,
          freeShipping: $el.text().includes('Ücretsiz Kargo'),
        });
      }
    });

    return products;
  } catch (err) {
    console.error('[N11] Hata:', err.message);
    return [];
  }
}

module.exports = { searchN11 };
