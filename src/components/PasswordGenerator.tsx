import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookText,
  Check,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  Keyboard,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Timer,
} from 'lucide-react';
import {
  analyzePassword,
  generatePassphrase,
  generatePin,
  generateRandomPassword,
  getSecureRandomInt,
  type GenerationMode,
  type GenerationResult,
  type PassphraseOptions,
  type PinOptions,
  type RandomPasswordOptions,
  type StrengthLevel,
} from '../utils/cryptoEngine';

const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*?';
const CLIPBOARD_TTL_SECONDS = 30;

const SEPARATORS = [
  { label: 'Дефис', value: '-' },
  { label: 'Точка', value: '.' },
  { label: 'Подчёрк.', value: '_' },
  { label: 'Пробел', value: ' ' },
  { label: 'Слэш', value: '/' },
] as const;

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  id: string;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  label,
  description,
  id,
}) => (
  <label
    htmlFor={id}
    className="flex items-center justify-between gap-4 py-2.5 cursor-pointer select-none group"
  >
    <div className="min-w-0">
      <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
        {label}
      </div>
      {description && (
        <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{description}</div>
      )}
    </div>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 dark:focus-visible:ring-zinc-600 ${
        checked
          ? 'bg-zinc-900 border-zinc-900 dark:bg-zinc-100 dark:border-zinc-100'
          : 'bg-zinc-200 border-zinc-300 dark:bg-zinc-800 dark:border-zinc-700'
      }`}
    >
      <span
        className={`pointer-events-none block h-3.5 w-3.5 rounded-full transition-transform ${
          checked
            ? 'translate-x-4 bg-white dark:bg-zinc-950'
            : 'translate-x-0.5 bg-white dark:bg-zinc-400'
        }`}
      />
    </button>
  </label>
);

const STRENGTH_META: Record<
  StrengthLevel,
  { barClass: string; textClass: string; badgeBg: string }
> = {
  0: {
    barClass: 'bg-zinc-200 dark:bg-zinc-800',
    textClass: 'text-zinc-500 dark:text-zinc-400',
    badgeBg: 'bg-zinc-100 dark:bg-zinc-800/80',
  },
  1: {
    barClass: 'bg-red-500',
    textClass: 'text-red-600 dark:text-red-400',
    badgeBg: 'bg-red-500/10',
  },
  2: {
    barClass: 'bg-amber-500',
    textClass: 'text-amber-600 dark:text-amber-400',
    badgeBg: 'bg-amber-500/10',
  },
  3: {
    barClass: 'bg-emerald-500',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    badgeBg: 'bg-emerald-500/10',
  },
  4: {
    barClass: 'bg-cyan-500',
    textClass: 'text-cyan-600 dark:text-cyan-400',
    badgeBg: 'bg-cyan-500/10',
  },
};

export const PasswordGenerator: React.FC = () => {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
  });

  const [mode, setMode] = useState<GenerationMode>('random');

  const [randomOpts, setRandomOpts] = useState<RandomPasswordOptions>({
    length: 20,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
    excludeChars: '',
    noConsecutiveRepeats: false,
  });

  const [passphraseOpts, setPassphraseOpts] = useState<PassphraseOptions>({
    wordCount: 5,
    separator: '-',
    capitalize: true,
    includeNumber: true,
  });

  const [pinOpts, setPinOpts] = useState<PinOptions>({
    length: 6,
  });

  const [password, setPassword] = useState<string>('');
  const [displayText, setDisplayText] = useState<string>('');
  const [isManualAudit, setIsManualAudit] = useState<boolean>(false);
  const [isVisible, setIsVisible] = useState<boolean>(true);
  const [genError, setGenError] = useState<string | null>(null);
  const [isSpinning, setIsSpinning] = useState<boolean>(false);

  const [autoClearClipboard, setAutoClearClipboard] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [clipboardCountdown, setClipboardCountdown] = useState<number | null>(null);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);

  const scrambleFrameRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const pendingClearOnFocusRef = useRef<boolean>(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  const animateReveal = useCallback((target: string) => {
    if (scrambleFrameRef.current !== null) {
      window.cancelAnimationFrame(scrambleFrameRef.current);
      scrambleFrameRef.current = null;
    }

    if (!target) {
      setDisplayText('');
      return;
    }

    const totalFrames = 14;
    let frame = 0;

    const step = () => {
      frame++;
      const progress = frame / totalFrames;
      const revealedCount = Math.floor(progress * target.length);

      let nextDisplay = '';
      for (let i = 0; i < target.length; i++) {
        if (i < revealedCount || target[i] === ' ') {
          nextDisplay += target[i];
        } else {
          nextDisplay += SCRAMBLE_GLYPHS[getSecureRandomInt(SCRAMBLE_GLYPHS.length)];
        }
      }

      setDisplayText(nextDisplay);

      if (frame < totalFrames) {
        scrambleFrameRef.current = window.requestAnimationFrame(step);
      } else {
        setDisplayText(target);
        scrambleFrameRef.current = null;
      }
    };

    scrambleFrameRef.current = window.requestAnimationFrame(step);
  }, []);

  const handleGenerate = useCallback(() => {
    setIsManualAudit(false);
    setGenError(null);
    setCopied(false);

    setIsSpinning(true);
    window.setTimeout(() => setIsSpinning(false), 260);

    let result: GenerationResult;
    if (mode === 'random') {
      result = generateRandomPassword(randomOpts);
    } else if (mode === 'passphrase') {
      result = generatePassphrase(passphraseOpts);
    } else {
      result = generatePin(pinOpts);
    }

    if (result.error) {
      setGenError(result.error);
      setPassword('');
      setDisplayText('');
      return;
    }

    setPassword(result.value);
    animateReveal(result.value);
  }, [mode, randomOpts, passphraseOpts, pinOpts, animateReveal]);

  useEffect(() => {
    handleGenerate();
  }, [handleGenerate]);

  useEffect(() => {
    return () => {
      if (scrambleFrameRef.current !== null) {
        window.cancelAnimationFrame(scrambleFrameRef.current);
      }
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }
    };
  }, []);

  const clearClipboardNow = useCallback(async () => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setClipboardCountdown(null);

    try {
      await navigator.clipboard.writeText('');
      pendingClearOnFocusRef.current = false;
      setClipboardNotice('Буфер обмена очищен');
      window.setTimeout(() => setClipboardNotice(null), 2500);
    } catch {
      pendingClearOnFocusRef.current = true;
      setClipboardNotice('Буфер будет очищен при возврате во вкладку');
    }
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && pendingClearOnFocusRef.current) {
        void clearClipboardNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [clearClipboardNow]);

  const handleCopy = useCallback(async () => {
    if (!password) return;

    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setClipboardNotice(null);
      pendingClearOnFocusRef.current = false;

      window.setTimeout(() => setCopied(false), 1800);

      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }

      if (autoClearClipboard) {
        let remaining = CLIPBOARD_TTL_SECONDS;
        setClipboardCountdown(remaining);

        countdownTimerRef.current = window.setInterval(() => {
          remaining -= 1;
          if (remaining <= 0) {
            void clearClipboardNow();
          } else {
            setClipboardCountdown(remaining);
          }
        }, 1000);
      } else {
        setClipboardCountdown(null);
      }
    } catch {
      setClipboardNotice('Нет доступа к буферу (используйте localhost или HTTPS)');
      window.setTimeout(() => setClipboardNotice(null), 3500);
    }
  }, [password, autoClearClipboard, clearClipboardNow]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      const isEditingField =
        activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

      if (e.code === 'Space' && !isEditingField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleGenerate();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !isEditingField) {
        const selection = window.getSelection()?.toString();
        if (!selection) {
          e.preventDefault();
          void handleCopy();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleGenerate, handleCopy]);

  const handleManualInput = (value: string) => {
    if (scrambleFrameRef.current !== null) {
      window.cancelAnimationFrame(scrambleFrameRef.current);
      scrambleFrameRef.current = null;
    }
    setIsManualAudit(true);
    setGenError(null);
    setPassword(value);
    setDisplayText(value);
  };

  const toggleCharset = (key: 'uppercase' | 'lowercase' | 'numbers' | 'symbols') => {
    setRandomOpts((prev) => {
      const activeCount = [prev.uppercase, prev.lowercase, prev.numbers, prev.symbols].filter(
        Boolean
      ).length;
      if (prev[key] && activeCount <= 1) {
        return prev;
      }
      return { ...prev, [key]: !prev[key] };
    });
  };

  const analysis = useMemo(
    () =>
      analyzePassword(password, {
        isGeneratedPassphrase: !isManualAudit && mode === 'passphrase',
        passphraseOptions: passphraseOpts,
      }),
    [password, isManualAudit, mode, passphraseOpts]
  );

  const strengthStyle = STRENGTH_META[analysis.level];

  const maskedDisplay = useMemo(
    () => (isVisible ? displayText : '•'.repeat(Math.min(displayText.length, 64))),
    [isVisible, displayText]
  );

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors duration-200 px-4 py-6 sm:py-12">
      <div className="mx-auto w-full max-w-xl">
        <header className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
              <ShieldCheck className="h-5 w-5 text-zinc-900 dark:text-zinc-100" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight leading-none">
                VaultKey CSPRNG
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 flex items-center gap-1.5">
                <Lock className="h-3 w-3" />
                Zero-Knowledge · Web Crypto API
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label="Переключить тему"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>

        <main className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 shadow-sm overflow-hidden">
          <section className="p-4 sm:p-5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/40">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                {isManualAudit ? 'Проверка своего пароля' : 'Сгенерированный секрет'}
              </span>
              <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500">
                {password.length} симв.
              </span>
            </div>

            <div className="relative flex items-start gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 focus-within:border-zinc-400 dark:focus-within:border-zinc-600 transition-colors">
              <textarea
                value={isVisible ? displayText : maskedDisplay}
                onChange={(e) => {
                  if (!isVisible) setIsVisible(true);
                  handleManualInput(e.target.value);
                }}
                rows={2}
                spellCheck={false}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                aria-label="Поле пароля или ввода для проверки"
                placeholder="Вставьте свой пароль для оценки надежности..."
                className="w-full resize-none bg-transparent font-mono text-base sm:text-lg leading-relaxed tracking-tight text-zinc-900 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none break-all"
              />

              <div className="flex flex-col gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  disabled={!password}
                  title="Копировать (Ctrl+C)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleGenerate}
                  title="Сгенерировать заново (Пробел)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  <RefreshCw
                    className={`h-4 w-4 transition-transform duration-300 ${
                      isSpinning ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => setIsVisible((v) => !v)}
                  title={isVisible ? 'Скрыть пароль' : 'Показать пароль'}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  {isVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {genError && (
              <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{genError}</span>
              </div>
            )}

            {(clipboardCountdown !== null || clipboardNotice) && (
              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs">
                <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                  <Timer className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  <span>
                    {clipboardCountdown !== null
                      ? `Буфер обмена очистится через ${clipboardCountdown}с`
                      : clipboardNotice}
                  </span>
                </div>
                {clipboardCountdown !== null && (
                  <button
                    type="button"
                    onClick={() => void clearClipboardNow()}
                    className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-200 hover:text-red-500 dark:hover:text-red-400 transition-colors"
                  >
                    <Eraser className="h-3 w-3" />
                    Очистить
                  </button>
                )}
              </div>
            )}

            <div className="mt-4">
              <div className="grid grid-cols-4 gap-1.5 mb-2.5" aria-label="Индикатор надежности">
                {[1, 2, 3, 4].map((step) => (
                  <div
                    key={step}
                    className={`h-1.5 rounded-full transition-colors duration-300 ${
                      analysis.level >= step
                        ? strengthStyle.barClass
                        : 'bg-zinc-200 dark:bg-zinc-800'
                    }`}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 font-medium ${strengthStyle.badgeBg} ${strengthStyle.textClass}`}
                  >
                    {analysis.label}
                  </span>
                  <span className="font-mono text-zinc-600 dark:text-zinc-300">
                    {analysis.entropyBits} бит
                  </span>
                </div>

                <span className="text-zinc-500 dark:text-zinc-400">
                  Перебор (10¹⁰/с):{' '}
                  <strong className="font-medium text-zinc-800 dark:text-zinc-200">
                    {analysis.crackTime}
                  </strong>
                </span>
              </div>

              {analysis.warnings.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {analysis.warnings.map((warning) => (
                    <li
                      key={warning}
                      className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{warning}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <nav
            aria-label="Режимы генерации"
            className="grid grid-cols-3 gap-1 p-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-zinc-950/60"
          >
            {(
              [
                { id: 'random', label: 'Пароль', icon: KeyRound },
                { id: 'passphrase', label: 'Фраза', icon: BookText },
                { id: 'pin', label: 'PIN-код', icon: Hash },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = mode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMode(id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs sm:text-sm font-medium transition-all ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm border border-zinc-200/80 dark:border-zinc-700/80'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <section className="p-4 sm:p-5 space-y-4">
            {mode === 'random' && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label
                      htmlFor="password-length"
                      className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
                    >
                      Длина пароля
                    </label>
                    <span className="font-mono text-sm font-semibold rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 py-0.5">
                      {randomOpts.length}
                    </span>
                  </div>
                  <input
                    id="password-length"
                    type="range"
                    min={8}
                    max={128}
                    value={randomOpts.length}
                    onChange={(e) =>
                      setRandomOpts((prev) => ({ ...prev, length: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                  <div className="flex justify-between text-[11px] text-zinc-400 mt-1 font-mono">
                    <span>8</span>
                    <span>32</span>
                    <span>64</span>
                    <span>128</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { key: 'uppercase', label: 'A–Z', hint: 'Заглавные' },
                      { key: 'lowercase', label: 'a–z', hint: 'Строчные' },
                      { key: 'numbers', label: '0–9', hint: 'Цифры' },
                      { key: 'symbols', label: '!@#$', hint: 'Символы' },
                    ] as const
                  ).map(({ key, label, hint }) => {
                    const active = randomOpts[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleCharset(key)}
                        aria-pressed={active}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-all ${
                          active
                            ? 'border-zinc-900 dark:border-zinc-200 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        <span className="font-mono text-sm font-semibold">{label}</span>
                        <span
                          className={`text-[11px] ${
                            active
                              ? 'text-zinc-300 dark:text-zinc-600'
                              : 'text-zinc-400 dark:text-zinc-500'
                          }`}
                        >
                          {hint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label
                    htmlFor="exclude-chars"
                    className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
                  >
                    Исключить символы
                  </label>
                  <input
                    id="exclude-chars"
                    type="text"
                    value={randomOpts.excludeChars}
                    onChange={(e) =>
                      setRandomOpts((prev) => ({ ...prev, excludeChars: e.target.value }))
                    }
                    placeholder='Например: l1I0O"`'
                    spellCheck={false}
                    autoComplete="off"
                    className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:border-zinc-400 dark:focus:border-zinc-600 focus:outline-none transition-colors"
                  />
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 border-t border-zinc-100 dark:border-zinc-800/80 pt-1">
                  <ToggleSwitch
                    id="no-repeats"
                    checked={randomOpts.noConsecutiveRepeats}
                    onChange={(val) =>
                      setRandomOpts((prev) => ({ ...prev, noConsecutiveRepeats: val }))
                    }
                    label="Без повторяющихся символов подряд"
                    description="Исключает комбинации вроде «aa» или «77»"
                  />
                </div>
              </>
            )}
            {mode === 'passphrase' && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label
                      htmlFor="word-count"
                      className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
                    >
                      Количество слов (Diceware · 256 слов)
                    </label>
                    <span className="font-mono text-sm font-semibold rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 py-0.5">
                      {passphraseOpts.wordCount}
                    </span>
                  </div>
                  <input
                    id="word-count"
                    type="range"
                    min={3}
                    max={10}
                    value={passphraseOpts.wordCount}
                    onChange={(e) =>
                      setPassphraseOpts((prev) => ({
                        ...prev,
                        wordCount: Number(e.target.value),
                      }))
                    }
                    className="w-full"
                  />
                  <div className="flex justify-between text-[11px] text-zinc-400 mt-1 font-mono">
                    <span>3 слова</span>
                    <span>6 слов</span>
                    <span>10 слов</span>
                  </div>
                </div>

                <div>
                  <span className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-2">
                    Разделитель
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {SEPARATORS.map((sep) => {
                      const active = passphraseOpts.separator === sep.value;
                      return (
                        <button
                          key={sep.label}
                          type="button"
                          onClick={() =>
                            setPassphraseOpts((prev) => ({ ...prev, separator: sep.value }))
                          }
                          className={`rounded-lg border py-2 text-center transition-colors ${
                            active
                              ? 'border-zinc-900 dark:border-zinc-200 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700'
                          }`}
                        >
                          <div className="font-mono text-sm font-semibold">
                            {sep.value === ' ' ? '␣' : sep.value}
                          </div>
                          <div className="text-[10px] opacity-75">{sep.label}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 border-t border-zinc-100 dark:border-zinc-800/80 pt-1">
                  <ToggleSwitch
                    id="capitalize-words"
                    checked={passphraseOpts.capitalize}
                    onChange={(val) =>
                      setPassphraseOpts((prev) => ({ ...prev, capitalize: val }))
                    }
                    label="Сделать первую букву заглавной"
                    description="Улучшает читаемость и проходит фильтры регистров"
                  />
                  <ToggleSwitch
                    id="include-number"
                    checked={passphraseOpts.includeNumber}
                    onChange={(val) =>
                      setPassphraseOpts((prev) => ({ ...prev, includeNumber: val }))
                    }
                    label="Добавить случайное число"
                    description="Добавляет число 0–99 к случайному слову фразы"
                  />
                </div>
              </>
            )}

            {mode === 'pin' && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label
                      htmlFor="pin-length"
                      className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
                    >
                      Длина PIN-кода
                    </label>
                    <span className="font-mono text-sm font-semibold rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 py-0.5">
                      {pinOpts.length} цифр
                    </span>
                  </div>
                  <input
                    id="pin-length"
                    type="range"
                    min={4}
                    max={12}
                    value={pinOpts.length}
                    onChange={(e) => setPinOpts({ length: Number(e.target.value) })}
                    className="w-full"
                  />
                  <div className="flex justify-between text-[11px] text-zinc-400 mt-1 font-mono">
                    <span>4</span>
                    <span>6</span>
                    <span>8</span>
                    <span>12</span>
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Активна фильтрация слабых комбинаций: исключаются последовательности (
                  <code className="font-mono">1234</code>, <code className="font-mono">9876</code>,{' '}
                  <code className="font-mono">8901</code>), повторы (
                  <code className="font-mono">0000</code>, <code className="font-mono">1212</code>)
                  и популярные паттерны клавиатуры (<code className="font-mono">2580</code>).
                </div>
              </>
            )}

            <div className="border-t border-zinc-200 dark:border-zinc-800 pt-2">
              <ToggleSwitch
                id="auto-clear-clipboard"
                checked={autoClearClipboard}
                onChange={setAutoClearClipboard}
                label="Автоочистка буфера через 30 сек."
                description="Стирает скопированный пароль из памяти устройства"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleGenerate}
                className="flex items-center justify-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200/80 dark:hover:bg-zinc-700/80 active:scale-[0.99] transition-all"
              >
                <RefreshCw className="h-4 w-4" />
                Сгенерировать
              </button>

              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!password}
                className="flex items-center justify-center gap-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-4 py-2.5 text-sm font-medium text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-40 active:scale-[0.99] transition-all"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Скопировано' : 'Копировать пароль'}
              </button>
            </div>
          </section>
        </main>

        <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-zinc-500 dark:text-zinc-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <Keyboard className="h-3.5 w-3.5" />
              <kbd className="rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px]">
                Space
              </kbd>{' '}
              обновить
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px]">
                Ctrl+C
              </kbd>{' '}
              копировать
            </span>
          </div>
          <span>Без сети и localStorage</span>
        </footer>
      </div>
    </div>
  );
};
