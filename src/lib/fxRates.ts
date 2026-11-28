import { MAX_FX_RATE_AGE_MS } from './riskEngine.ts';
import type { FxConversionRate } from '../types/trading.ts';

interface CachedUsdRates {
  rates: Record<string, number>;
  source: string;
  timestamp: string;
  fetchedAtMs: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
let cachedUsdRates: CachedUsdRates | null = null;

export function clearFxCacheForTesting(): void {
  cachedUsdRates = null;
}

async function fetchFromExchangeRateApi(): Promise<CachedUsdRates> {
  const res = await fetch('https://open.er-api.com/v6/latest/USD', {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`ExchangeRate-API HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    result?: string;
    time_last_update_unix?: number;
    time_last_update_utc?: string;
    rates?: Record<string, number>;
  };
  if (data.result !== 'success' || !data.rates || typeof data.rates.ZAR !== 'number') {
    throw new Error('ExchangeRate-API returned incomplete rate payload.');
  }
  const unixSec = Number(data.time_last_update_unix);
  const timestamp =
    Number.isFinite(unixSec) && unixSec > 0
      ? new Date(unixSec * 1000).toISOString()
      : new Date().toISOString();

  return {
    rates: data.rates,
    source: 'ExchangeRate-API (open.er-api.com)',
    timestamp,
    fetchedAtMs: Date.now(),
  };
}

async function fetchFromFrankfurter(): Promise<CachedUsdRates> {
  const res = await fetch('https://api.frankfurter.app/latest?from=USD&to=ZAR,EUR,GBP,JPY,CAD,CHF,AUD,NZD', {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`Frankfurter ECB API HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    date?: string;
    rates?: Record<string, number>;
  };
  if (!data.rates || typeof data.rates.ZAR !== 'number') {
    throw new Error('Frankfurter API returned incomplete rate payload.');
  }
  // Frankfurter provides daily ECB reference date YYYY-MM-DD (published ~16:00 CET)
  const parsedDate = data.date ? Date.parse(`${data.date}T16:00:00Z`) : NaN;
  const timestamp = Number.isFinite(parsedDate)
    ? new Date(parsedDate).toISOString()
    : new Date().toISOString();

  return {
    rates: { USD: 1, ...data.rates },
    source: 'Frankfurter ECB Reference (api.frankfurter.app)',
    timestamp,
    fetchedAtMs: Date.now(),
  };
}

export async function getVerifiedConversionRate(
  fromCurrency: string,
  toCurrency: string
): Promise<FxConversionRate> {
  const base = fromCurrency.trim().toUpperCase();
  const quote = toCurrency.trim().toUpperCase();
  const pair = `${base}/${quote}`;

  if (base === quote) {
    return {
      available: true,
      base,
      quote,
      pair,
      rate: 1,
      source: `Direct ${quote} Account (1:1)`,
      timestamp: new Date().toISOString(),
    };
  }

  let snapshot = cachedUsdRates;
  const cacheValid = snapshot && Date.now() - snapshot.fetchedAtMs < CACHE_TTL_MS;

  if (!cacheValid) {
    try {
      snapshot = await fetchFromExchangeRateApi();
      cachedUsdRates = snapshot;
    } catch {
      try {
        snapshot = await fetchFromFrankfurter();
        cachedUsdRates = snapshot;
      } catch (err) {
        return {
          available: false,
          base,
          quote,
          pair,
          rate: 0,
          source: 'Unavailable',
          timestamp: new Date().toISOString(),
          error: `Live ${pair} conversion rate unavailable: ${err instanceof Error ? err.message : 'provider unreachable'}.`,
        };
      }
    }
  }

  if (!snapshot) {
    return {
      available: false,
      base,
      quote,
      pair,
      rate: 0,
      source: 'Unavailable',
      timestamp: new Date().toISOString(),
      error: `Live ${pair} conversion rate unavailable.`,
    };
  }

  const tsMs = Date.parse(snapshot.timestamp);
  if (!Number.isFinite(tsMs) || Date.now() - tsMs > MAX_FX_RATE_AGE_MS) {
    return {
      available: false,
      base,
      quote,
      pair,
      rate: 0,
      source: snapshot.source,
      timestamp: snapshot.timestamp,
      error: `Exchange rate from ${snapshot.source} is stale (${snapshot.timestamp}). Position sizing blocked.`,
    };
  }

  const basePerUsd = base === 'USD' ? 1 : snapshot.rates[base];
  const quotePerUsd = quote === 'USD' ? 1 : snapshot.rates[quote];

  if (!Number.isFinite(basePerUsd) || basePerUsd <= 0 || !Number.isFinite(quotePerUsd) || quotePerUsd <= 0) {
    return {
      available: false,
      base,
      quote,
      pair,
      rate: 0,
      source: snapshot.source,
      timestamp: snapshot.timestamp,
      error: `Verified conversion rate for ${pair} was missing from provider ${snapshot.source}.`,
    };
  }

  const crossRate = Number((quotePerUsd / basePerUsd).toFixed(6));
  return {
    available: true,
    base,
    quote,
    pair,
    rate: crossRate,
    source: snapshot.source,
    timestamp: snapshot.timestamp,
  };
}
