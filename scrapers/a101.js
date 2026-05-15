const axios = require('axios');
const cheerio = require('cheerio');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9',
  'Referer': 'https://www.a101.com.tr/',
};

async function searchA101(query, limit = 6) {
  try {
    const url = `https://www.a101.com.tr/search?q=${encodeURIComponent(query)}`;
    const res = await axios.get(url, { headers: HEADERS, timeout: 12000, maxRedirects: 5 });
    const $ = cheerio.load(res.data);
    const products = [];

    $('[class*="product-card"], [class*="ProductCard"], article[class*="product"]').each((i, el) => {
      if (i >= limit) return false;
      const $el = $(el);

      const name = $el.find('[class*="product-title"], [class*="ProductTitle"], h2, h3').first().text().trim();
      const priceText = $el.find('[class*="price"], [class*="Price"]').first().text().trim();
      const price = priceText ? parseFloat(priceText.replace(/[^\d,]/g, '').replace(',', '.')) : null;
      const href = $el.find('a').first().attr('href') || '';
      const url2 = href.startsWith('http') ? href : `https://www.a101.com.tr${href}`;
      const image = $el.find('img').first().attr('src') || $el.find('img').first().attr('data-src') || null;

      if (name && price) {
        products.push({
          platform: 'A101',
          platformEmoji: '🔵',
          name,
          brand: '',
          price,
          currency: 'TL',
          url: url2,
          image,
          rating: null,
          reviewCount: 0,
          discount: 0,
          freeShipping: false,
        });
      }
    });

    return products;
  } catch (err) {
    console.error('[A101] Hata:', err.message);
    return [];
  }
}

async function searchBIM(query, limit = 6) {
  try {
    const url = `https://www.bim.com.tr/search?text=${encodeURIComponent(query)}`;
    const res = await axios.get(url, {
      headers: { ...HEADERS, Referer: 'https://www.bim.com.tr/' },
      timeout: 12000,
      maxRedirects: 5
    });
    const $ = cheerio.load(res.data);
    const products = [];

    $('[class*="product"], [class*="Product"]').each((i, el) => {
      if (i >= limit) return false;
      const $el = $(el);

      const name = $el.find('[class*="title"], [class*="name"], h2, h3').first().text().trim();
      const priceText = $el.find('[class*="price"], [class*="Price"]').first().text().trim();
      const price = priceText ? parseFloat(priceText.replace(/[^\d,]/g, '').replace(',', '.')) : null;
      const href = $el.find('a').first().attr('href') || '';
      const url2 = href.startsWith('http') ? href : `https://www.bim.com.tr${href}`;
      const image = $el.find('img').first().attr('src') || $el.find('img').first().attr('data-lazy') || null;

      if (name && price) {
        products.push({
          platform: 'BIM',
          platformEmoji: '🟠',
          name,
          brand: '',
          price,
          currency: 'TL',
          url: url2,
          image,
          rating: null,
          reviewCount: 0,
          discount: 0,
          freeShipping: false,
        });
      }
    });

    return products;
  } catch (err) {
    console.error('[BIM] Hata:', err.message);
    return [];
  }
}

module.exports = { searchA101, searchBIM };
