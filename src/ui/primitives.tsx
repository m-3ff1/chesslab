import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import * as RDialog from '@radix-ui/react-dialog';
import * as RTabs from '@radix-ui/react-tabs';
import * as RSwitch from '@radix-ui/react-switch';
import * as RTooltip from '@radix-ui/react-tooltip';
import { X, Loader2, CloudOff, AlertTriangle } from 'lucide-react';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

const VARIANT: Record<Variant, string> = {
  primary: 'btn-primary bg-accent text-accent-ink hover:brightness-110 active:brightness-95 border border-transparent',
  secondary: 'btn-secondary bg-surface text-ink border border-rule-strong hover:bg-surface-2',
  ghost: 'text-ink-2 hover:text-ink hover:bg-surface-2 border border-transparent',
  danger: 'bg-surface text-blunder border border-rule-strong hover:bg-surface-2',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  busy?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'secondary', size = 'md', icon, busy, className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || busy}
      className={cx(
        'inline-flex select-none items-center justify-center gap-1.5 rounded-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-7 px-2 text-xs' : 'h-8 px-3 text-sm',
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export const IconButton = forwardRef<HTMLButtonElement, ButtonProps & { label: string }>(function IconButton({ label, className, size = 'md', variant = 'ghost', children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={cx('inline-flex items-center justify-center rounded-sm transition-colors disabled:opacity-40', size === 'sm' ? 'h-7 w-7' : 'h-8 w-8', VARIANT[variant], className)}
      {...rest}
    >
      {children}
    </button>
  );
});

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx('h-8 w-full rounded-sm border border-rule-strong bg-surface px-2 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx('w-full rounded-sm border border-rule-strong bg-surface px-2 py-1.5 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none', className)} {...rest} />;
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx('h-8 rounded-sm border border-rule-strong bg-surface px-2 pr-7 text-sm text-ink focus:border-accent focus:outline-none', className)} {...rest}>
      {children}
    </select>
  );
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  // Wrapping the control in its <label> ties them together for assistive technology
  // even when no explicit id is given.
  return (
    <div className="flex flex-col gap-1">
      {htmlFor ? (
        <>
          <label htmlFor={htmlFor} className="text-xs font-medium text-ink-2">{label}</label>
          {children}
        </>
      ) : (
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-ink-2">{label}</span>
          {children}
        </label>
      )}
      {hint && <p className="text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; id?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1.5 text-sm" htmlFor={id}>
      <span>{label}</span>
      <RSwitch.Root id={id} checked={checked} onCheckedChange={onChange} className="relative h-5 w-9 shrink-0 rounded-full bg-surface-3 transition-colors data-[state=checked]:bg-accent">
        <RSwitch.Thumb className="block h-4 w-4 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
      </RSwitch.Root>
    </label>
  );
}

export function Dialog({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <RDialog.Content className={cx('fixed top-1/2 left-1/2 z-50 max-h-[88vh] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-sm border border-rule-strong bg-surface p-5 shadow-2xl', wide ? 'max-w-3xl' : 'max-w-lg')}>
          <div className="mb-3 flex items-start justify-between gap-4">
            <div>
              <RDialog.Title className="text-md font-semibold">{title}</RDialog.Title>
              {description ? <RDialog.Description className="mt-0.5 text-sm text-ink-2">{description}</RDialog.Description> : <RDialog.Description className="sr-only">{title}</RDialog.Description>}
            </div>
            <RDialog.Close asChild>
              <IconButton label="Close" size="sm">
                <X className="h-4 w-4" />
              </IconButton>
            </RDialog.Close>
          </div>
          {children}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export function Tabs({ tabs, value, onValueChange, className, listClassName }: { tabs: { id: string; label: ReactNode; content: ReactNode }[]; value?: string; onValueChange?: (v: string) => void; className?: string; listClassName?: string }) {
  return (
    <RTabs.Root value={value} onValueChange={onValueChange} defaultValue={tabs[0]?.id} className={cx('flex min-h-0 flex-col', className)}>
      <RTabs.List className={cx('flex shrink-0 gap-4 border-b border-rule px-3', listClassName)}>
        {tabs.map((t) => (
          <RTabs.Trigger key={t.id} value={t.id} className="-mb-px border-b-2 border-transparent py-2 text-sm text-ink-2 hover:text-ink data-[state=active]:border-ink data-[state=active]:text-ink">
            {t.label}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {tabs.map((t) => (
        <RTabs.Content key={t.id} value={t.id} className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-none">
          {t.content}
        </RTabs.Content>
      ))}
    </RTabs.Root>
  );
}

export function Tip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <RTooltip.Root delayDuration={350}>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content sideOffset={4} className="z-50 max-w-xs rounded-sm bg-ink px-2 py-1 text-xs text-bg shadow">
          {content}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}

/** Page title row. Small and quiet: the content is the point. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 border-b border-rule px-4 pt-4 pb-3 md:px-6">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Section({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('border-b border-rule py-4', className)}>
      {(title || aside) && (
        <div className="mb-2 flex items-baseline justify-between gap-3">
          {title && <h2 className="text-sm font-semibold">{title}</h2>}
          {aside && <div className="text-xs text-ink-3">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 py-8">
      <p className="text-md font-medium">{title}</p>
      {body && <div className="max-w-prose text-sm text-ink-2">{body}</div>}
      {action && <div className="mt-2 flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-ink-3" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {label}
    </div>
  );
}

export function ErrorNote({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start gap-2 border-l-2 border-blunder bg-surface py-2 pr-3 pl-3 text-sm" role="alert">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-blunder" aria-hidden />
      <div>
        <p className="font-medium">{title}</p>
        {body && <div className="text-ink-2">{body}</div>}
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  );
}

export function Unavailable({ title, body }: { title: string; body?: ReactNode }) {
  return (
    <div className="flex items-start gap-2 border-l-2 border-rule-strong py-1.5 pl-3 text-sm text-ink-2">
      <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>
        <p className="font-medium text-ink">{title}</p>
        {body}
      </div>
    </div>
  );
}

export function Progress({ value, label }: { value: number | null; label?: string }) {
  return (
    <div className="flex items-center gap-2" role="progressbar" aria-valuenow={value === null ? undefined : Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
        <div className={cx('h-full bg-accent', value === null && 'w-1/3 animate-pulse')} style={value === null ? undefined : { width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
      </div>
      {label && <span className="text-xs text-ink-3 tabular">{label}</span>}
    </div>
  );
}

/** A number with its label beside it. `value` null renders an explicit "not enough data" state. */
export function Figure({ label, value, detail, title }: { label: string; value: ReactNode | null; detail?: ReactNode; title?: string }) {
  return (
    <div className="min-w-0" title={title}>
      <div className="text-xs text-ink-3">{label}</div>
      <div className="text-lg leading-tight font-semibold tabular">{value === null ? <span className="text-ink-3">—</span> : value}</div>
      {detail && <div className="text-xs text-ink-3">{detail}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-sm border border-rule-strong bg-surface-2 px-1 font-sans text-2xs text-ink-2">{children}</kbd>;
}

/** Resizable two-column layout; stacks on narrow screens. */
export function SplitPane({ left, right, storageKey, initial = 0.58 }: { left: ReactNode; right: ReactNode; storageKey: string; initial?: number }) {
  const [ratio, setRatio] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem(`chesslab.split.${storageKey}`));
      return v > 0.3 && v < 0.8 ? v : initial;
    } catch {
      return initial;
    }
  });
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!dragging.current || !box.current) return;
      const r = box.current.getBoundingClientRect();
      setRatio(Math.max(0.35, Math.min(0.75, (e.clientX - r.left) / r.width)));
    };
    const up = () => {
      if (!dragging.current) return;
      dragging.current = false;
      document.body.style.cursor = '';
      try {
        localStorage.setItem(`chesslab.split.${storageKey}`, String(ratio));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [ratio, storageKey]);
  return (
    <div ref={box} className="flex min-h-0 flex-1 flex-col lg:flex-row" style={{ ['--split' as string]: `${ratio * 100}%` }}>
      <div className="min-h-0 lg:w-[var(--split)] lg:shrink-0">{left}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize panels"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setRatio((r) => Math.max(0.35, r - 0.02));
          if (e.key === 'ArrowRight') setRatio((r) => Math.min(0.75, r + 0.02));
        }}
        onPointerDown={() => {
          dragging.current = true;
          document.body.style.cursor = 'col-resize';
        }}
        className="hidden w-1.5 shrink-0 cursor-col-resize border-l border-rule hover:bg-accent-soft lg:block"
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{right}</div>
    </div>
  );
}
