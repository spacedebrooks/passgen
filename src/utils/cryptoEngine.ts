import { DICEWARE_WORDLIST } from '../data/wordlist';

export type GenerationMode = 'random' | 'passphrase' | 'pin';

export interface RandomPasswordOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeChars: string;
  noConsecutiveRepeats: boolean;
}

export interface PassphraseOptions {
  wordCount: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

export interface PinOptions {
  length: number;
}

export interface GenerationResult {
  value: string;
  error?: string;
}

export type StrengthLevel = 0 | 1 | 2 | 3 | 4;

export interface PasswordAnalysis {
  entropyBits: number;
  level: StrengthLevel;
  label: string;
  crackTime: string;
  warnings: string[];
}

export const CHARSETS = {
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{}|;:,.<>?/~',
} as const;

const UINT32_RANGE = 0x100000000;

export function getSecureRandomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0) {
    throw new RangeError('Параметр max должен быть положительным целым числом');
  }
  if (max === 1) return 0;

  if (typeof window === 'undefined' || !window.crypto?.getRandomValues) {
    throw new Error('Web Crypto API недоступен в текущей среде');
  }

  const limit = UINT32_RANGE - (UINT32_RANGE % max);
  const buffer = new Uint32Array(1);

  let randomValue: number;
  do {
    window.crypto.getRandomValues(buffer);
    randomValue = buffer[0];
  } while (randomValue >= limit);

  return randomValue % max;
}

export function secureShuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = getSecureRandomInt(i + 1);
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

export function generateRandomPassword(options: RandomPasswordOptions): GenerationResult {
  const length = Math.min(128, Math.max(8, Math.floor(options.length)));
  const excludedSet = new Set(Array.from(options.excludeChars));

  const filterCharset = (charset: string): string[] => {
    const seen = new Set<string>();
    const filtered: string[] = [];
    for (const ch of charset) {
      if (!excludedSet.has(ch) && !seen.has(ch)) {
        seen.add(ch);
        filtered.push(ch);
      }
    }
    return filtered;
  };

  const activePools: string[][] = [];
  if (options.uppercase) activePools.push(filterCharset(CHARSETS.uppercase));
  if (options.lowercase) activePools.push(filterCharset(CHARSETS.lowercase));
  if (options.numbers) activePools.push(filterCharset(CHARSETS.numbers));
  if (options.symbols) activePools.push(filterCharset(CHARSETS.symbols));

  const nonEmptyPools = activePools.filter((pool) => pool.length > 0);
  const fullPoolSet = new Set<string>();
  for (const pool of nonEmptyPools) {
    for (const ch of pool) {
      fullPoolSet.add(ch);
    }
  }
  const fullPool = Array.from(fullPoolSet);

  if (fullPool.length === 0) {
    return {
      value: '',
      error: 'Нет доступных символов: проверьте выбранные наборы и поле исключений.',
    };
  }

  if (options.noConsecutiveRepeats && fullPool.length === 1 && length > 1) {
    return {
      value: '',
      error: 'Невозможно избежать повторов подряд: доступен всего 1 уникальный символ.',
    };
  }

  if (!options.noConsecutiveRepeats) {
    const chars: string[] = [];
    if (length >= nonEmptyPools.length) {
      for (const pool of nonEmptyPools) {
        chars.push(pool[getSecureRandomInt(pool.length)]);
      }
    }
    while (chars.length < length) {
      chars.push(fullPool[getSecureRandomInt(fullPool.length)]);
    }
    return { value: secureShuffle(chars).join('') };
  }

  const chars: string[] = [];
  for (let i = 0; i < length; i++) {
    const prev = i > 0 ? chars[i - 1] : null;
    const candidates = prev === null ? fullPool : fullPool.filter((ch) => ch !== prev);
    chars.push(candidates[getSecureRandomInt(candidates.length)]);
  }

  if (length >= nonEmptyPools.length) {
    const lockedIndices = new Set<number>();

    for (const pool of nonEmptyPools) {
      const poolSet = new Set(pool);
      const existingIdx = chars.findIndex((ch, idx) => !lockedIndices.has(idx) && poolSet.has(ch));

      if (existingIdx !== -1) {
        lockedIndices.add(existingIdx);
        continue;
      }

      const validSlots: Array<{ index: number; choices: string[] }> = [];
      for (let i = 0; i < length; i++) {
        if (lockedIndices.has(i)) continue;
        const left = i > 0 ? chars[i - 1] : null;
        const right = i < length - 1 ? chars[i + 1] : null;
        const choices = pool.filter((ch) => ch !== left && ch !== right);
        if (choices.length > 0) {
          validSlots.push({ index: i, choices });
        }
      }

      if (validSlots.length > 0) {
        const chosenSlot = validSlots[getSecureRandomInt(validSlots.length)];
        chars[chosenSlot.index] =
          chosenSlot.choices[getSecureRandomInt(chosenSlot.choices.length)];
        lockedIndices.add(chosenSlot.index);
      }
    }
  }

  return { value: chars.join('') };
}

export function generatePassphrase(options: PassphraseOptions): GenerationResult {
  const wordCount = Math.min(10, Math.max(3, Math.floor(options.wordCount)));
  const words: string[] = [];

  for (let i = 0; i < wordCount; i++) {
    let word = DICEWARE_WORDLIST[getSecureRandomInt(DICEWARE_WORDLIST.length)];
    if (options.capitalize) {
      word = word.charAt(0).toUpperCase() + word.slice(1);
    }
    words.push(word);
  }

  if (options.includeNumber) {
    const targetWordIndex = getSecureRandomInt(wordCount);
    const randomNum = getSecureRandomInt(100);
    words[targetWordIndex] = `${words[targetWordIndex]}${randomNum}`;
  }

  return { value: words.join(options.separator) };
}

export function isWeakPin(pin: string): boolean {
  if (!/^\d+$/.test(pin)) return true;
  if (/^(\d)\1+$/.test(pin)) return true;
  if (/(\d)\1{2,}/.test(pin)) return true;
  if (/^(\d{1,3})\1+$/.test(pin)) return true;

  const commonPatterns = new Set(['2580', '0852', '1379', '9731', '1470', '3690', '1984', '2000', '2024', '2025', '2026']);
  if (pin.length === 4 && commonPatterns.has(pin)) return true;

  const maxRunAllowed = pin.length <= 5 ? 3 : 4;
  let ascRun = 1;
  let descRun = 1;

  for (let i = 1; i < pin.length; i++) {
    const prev = pin.charCodeAt(i - 1) - 48;
    const curr = pin.charCodeAt(i) - 48;

    ascRun = (prev + 1) % 10 === curr ? ascRun + 1 : 1;
    descRun = (prev + 9) % 10 === curr ? descRun + 1 : 1;

    if (ascRun >= maxRunAllowed || descRun >= maxRunAllowed) {
      return true;
    }
  }

  return false;
}

export function generatePin(options: PinOptions): GenerationResult {
  const length = Math.min(12, Math.max(4, Math.floor(options.length)));
  const MAX_ATTEMPTS = 128;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let pin = '';
    for (let i = 0; i < length; i++) {
      pin += String(getSecureRandomInt(10));
    }
    if (!isWeakPin(pin)) {
      return { value: pin };
    }
  }

  return {
    value: '',
    error: 'Не удалось сгенерировать безопасный PIN-код. Попробуйте снова.',
  };
}

function formatCrackTime(entropyBits: number): string {
  if (entropyBits <= 0) return '—';
  const guessesPerSecond = 1e10;
  const seconds = Math.pow(2, entropyBits - 1) / guessesPerSecond;

  if (seconds < 1) return 'Мгновенно';
  if (seconds < 60) return `${Math.round(seconds)} сек.`;
  const minutes = seconds / 60;
  if (minutes < 60) return `${Math.round(minutes)} мин.`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)} ч.`;
  const days = hours / 24;
  if (days < 365) return `${Math.round(days)} дн.`;
  const years = days / 365.25;
  if (years < 1_000) return `${Math.round(years)} лет`;
  if (years < 1_000_000) return `${Math.round(years / 1_000)} тыс. лет`;
  if (years < 1_000_000_000) return `${Math.round(years / 1_000_000)} млн лет`;
  return 'Вечность (>1 млрд лет)';
}

function hasKeyboardOrAlphaSequence(password: string): boolean {
  const lower = password.toLowerCase();
  const sequences = [
    'abcdefghijklmnopqrstuvwxyz',
    'zyxwvutsrqponmlkjihgfedcba',
    '01234567890',
    '09876543210',
    'qwertyuiop',
    'asdfghjkl',
    'zxcvbnm',
    'йцукенгшщзхъ',
    'фывапролджэ',
    'ячсмитьбю',
  ];

  for (const seq of sequences) {
    for (let i = 0; i <= seq.length - 4; i++) {
      if (lower.includes(seq.slice(i, i + 4))) {
        return true;
      }
    }
  }
  return false;
}

export function analyzePassword(
  password: string,
  context?: {
    isGeneratedPassphrase?: boolean;
    passphraseOptions?: PassphraseOptions;
  }
): PasswordAnalysis {
  if (!password) {
    return {
      entropyBits: 0,
      level: 0,
      label: 'Нет данных',
      crackTime: '—',
      warnings: [],
    };
  }

  const warnings: string[] = [];
  let entropyBits: number;

  if (context?.isGeneratedPassphrase && context.passphraseOptions) {
    const { wordCount, includeNumber } = context.passphraseOptions;
    entropyBits = wordCount * Math.log2(DICEWARE_WORDLIST.length);
    if (includeNumber) {
      entropyBits += Math.log2(wordCount * 100);
    }
  } else {
    let poolSize = 0;
    if (/[a-z]/.test(password)) poolSize += 26;
    if (/[A-Z]/.test(password)) poolSize += 26;
    if (/\d/.test(password)) poolSize += 10;
    if (/[^a-zA-Z0-9\u0400-\u04FF\s]/.test(password)) poolSize += 33;
    if (/\s/.test(password)) poolSize += 1;
    if (/[\u0400-\u04FF]/.test(password)) poolSize += 66;
    if (poolSize === 0) poolSize = 26;

    entropyBits = password.length * Math.log2(poolSize);

    const uniqueRatio = new Set(password).size / password.length;
    if (password.length >= 4 && uniqueRatio < 0.45) {
      entropyBits *= Math.max(0.35, uniqueRatio + 0.2);
      warnings.push('Слишком много повторяющихся символов');
    }

    if (/(.)\1{2,}/.test(password)) {
      entropyBits *= 0.8;
      warnings.push('Обнаружены 3+ одинаковых символа подряд');
    }

    if (hasKeyboardOrAlphaSequence(password)) {
      entropyBits *= 0.72;
      warnings.push('Содержит очевидную последовательность (1234 / qwerty)');
    }

    if (/^\d+$/.test(password) && isWeakPin(password)) {
      entropyBits = Math.min(entropyBits * 0.5, 16);
      warnings.push('Очевидная цифровая комбинация');
    }
  }

  entropyBits = Math.max(0, Number(entropyBits.toFixed(1)));

  let level: StrengthLevel;
  let label: string;

  if (entropyBits < 40) {
    level = 1;
    label = 'Слабый';
  } else if (entropyBits < 64) {
    level = 2;
    label = 'Средний';
  } else if (entropyBits < 96) {
    level = 3;
    label = 'Надежный';
  } else {
    level = 4;
    label = 'Криптостойкий';
  }

  return {
    entropyBits,
    level,
    label,
    crackTime: formatCrackTime(entropyBits),
    warnings,
  };
}
