// api/prices-kr.js — 네이버 금융에서 한국 주식/ETF 현재가 조회

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const raw = req.query.tickers || '';
  const tickers = raw.split(',').map(t => t.trim()).filter(Boolean);
  if (!tickers.length) return res.json({ prices: [] });

  const results = [];

  for (const ticker of tickers) {
    let priceKRW = null;
    let source = '';

    // 1순위: 네이버 금융 모바일 API
    try {
      const r = await fetch(`https://m.stock.naver.com/api/stock/${ticker}/basic`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile',
          'Referer': 'https://m.stock.naver.com/',
          'Accept': 'application/json',
        },
      });
      if (r.ok) {
        const d = await r.json();
        const raw = d.closePrice ?? d.stockItemTotal?.closePrice;
        if (raw) {
          const p = parseInt(String(raw).replace(/[^0-9]/g, ''));
          if (p > 0) { priceKRW = p; source = '네이버금융'; }
        }
      }
    } catch (_) {}

    // 2순위: 네이버 폴링 API
    if (!priceKRW) {
      try {
        const r = await fetch(
          `https://polling.finance.naver.com/api/realtime?query=SERVICE_ITEM:${ticker}`,
          { headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://finance.naver.com/' } }
        );
        if (r.ok) {
          const d = await r.json();
          const nv = d?.result?.areas?.[0]?.datas?.[0]?.nv;
          if (nv > 0) { priceKRW = Math.round(nv / 100); source = '네이버폴링'; }
        }
      } catch (_) {}
    }

    // 3순위: Stooq CSV
    if (!priceKRW) {
      try {
        const r = await fetch(`https://stooq.com/q/l/?s=${ticker}.kr&f=sd2t2c&h&e=csv`, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
        });
        if (r.ok) {
          const text = await r.text();
          const lines = text.trim().split('\n');
          if (lines.length > 1) {
            const close = parseFloat(lines[1].split(',').pop());
            if (close > 0) { priceKRW = Math.round(close); source = 'Stooq'; }
          }
        }
      } catch (_) {}
    }

    results.push({ ticker, priceKRW, source, ok: priceKRW !== null });
  }

  return res.json({ prices: results });
};
