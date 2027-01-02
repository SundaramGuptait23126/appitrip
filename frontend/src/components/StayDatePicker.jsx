import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDaysIso,
  applyStayDateSelection,
  computeNights,
  formatDateDisplay,
  toIsoDate
} from '../lib/formatters.js';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function parseMonthYear(isoDate, fallbackIso) {
  const src = /^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || '')) ? isoDate : fallbackIso;
  const [y, m] = src.split('-').map(Number);
  return { year: y, month: m - 1 };
}

function buildMonthCells(year, month) {
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];

  for (let i = 0; i < startOffset; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dt = new Date(year, month, day);
    cells.push({ day, iso: toIsoDate(dt) });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

/** Interactive stay calendar popover shared across home search and hotel detail bar. */
export function DateCalendarPopover({
  openMode,
  checkIn,
  checkOut,
  onUpdateDates,
  onModeChange,
  onClose,
  alignRight = false
}) {
  const rootRef = useRef(null);
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const minCheckOutIso = useMemo(() => addDaysIso(checkIn || todayIso, 1), [checkIn, todayIso]);

  const [viewMonth, setViewMonth] = useState(() =>
    parseMonthYear(openMode === 'checkout' ? checkOut : checkIn, todayIso)
  );

  useEffect(() => {
    setViewMonth(parseMonthYear(openMode === 'checkout' ? checkOut : checkIn, todayIso));
  }, [openMode, checkIn, checkOut, todayIso]);

  useEffect(() => {
    function handleOutside(e) {
      if (e.target.closest?.('[data-date-trigger="true"]')) return;
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        onClose?.();
      }
    }
    function handleEsc(e) {
      if (e.key === 'Escape') onClose?.();
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [onClose]);

  const monthLabel = useMemo(
    () =>
      new Date(viewMonth.year, viewMonth.month, 1).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric'
      }),
    [viewMonth]
  );

  const todayMonth = useMemo(() => parseMonthYear(todayIso, todayIso), [todayIso]);
  const isAtMinMonth =
    viewMonth.year < todayMonth.year ||
    (viewMonth.year === todayMonth.year && viewMonth.month <= todayMonth.month);

  const cells = useMemo(
    () => buildMonthCells(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month]
  );

  const nights = computeNights(checkIn, checkOut);
  const checkInFmt = formatDateDisplay(checkIn);
  const checkOutFmt = formatDateDisplay(checkOut);

  function shiftMonth(delta) {
    setViewMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  function handleDayClick(iso) {
    const { checkIn: nextIn, checkOut: nextOut, nextMode } = applyStayDateSelection(
      openMode,
      iso,
      checkIn,
      checkOut
    );
    onUpdateDates?.(nextIn, nextOut);
    if (nextMode) {
      onModeChange?.(nextMode);
    } else {
      onClose?.();
    }
  }

  return (
    <div
      ref={rootRef}
      className={`calendar-popover ${alignRight ? 'align-right' : ''}`}
      role="dialog"
      aria-label={openMode === 'checkout' ? 'Select Check-Out Date' : 'Select Check-In Date'}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="cal-mode-tabs">
        <button
          type="button"
          className={`cal-mode-btn ${openMode === 'checkin' ? 'active' : ''}`}
          onClick={() => onModeChange?.('checkin')}
        >
          Check-In: {checkInFmt.day} {checkInFmt.monthYear}
        </button>
        <button
          type="button"
          className={`cal-mode-btn ${openMode === 'checkout' ? 'active' : ''}`}
          onClick={() => onModeChange?.('checkout')}
        >
          Check-Out: {checkOutFmt.day} {checkOutFmt.monthYear}
        </button>
      </div>

      <div className="cal-header">
        <button
          type="button"
          className="cal-nav-btn"
          disabled={isAtMinMonth}
          onClick={() => shiftMonth(-1)}
          aria-label="Previous month"
        >
          ‹
        </button>
        <strong>{monthLabel}</strong>
        <button
          type="button"
          className="cal-nav-btn"
          onClick={() => shiftMonth(1)}
          aria-label="Next month"
        >
          ›
        </button>
      </div>

      <div className="cal-weekdays">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>

      <div className="cal-grid">
        {cells.map((cell, idx) => {
          if (!cell) {
            return <span key={`empty-${idx}`} className="cal-spacer" />;
          }
          const minAllowed = openMode === 'checkout' ? minCheckOutIso : todayIso;
          const isDisabled = cell.iso < minAllowed;
          const isCheckIn = cell.iso === checkIn;
          const isCheckOut = cell.iso === checkOut;
          const isInRange = cell.iso > checkIn && cell.iso < checkOut;
          const isToday = cell.iso === todayIso;

          const classes = ['cal-day'];
          if (isDisabled) classes.push('is-disabled');
          if (isInRange) classes.push('is-in-range');
          if (isCheckIn) classes.push('is-checkin');
          if (isCheckOut) classes.push('is-checkout');
          if (isToday) classes.push('is-today');

          return (
            <button
              key={cell.iso}
              type="button"
              className={classes.join(' ')}
              disabled={isDisabled}
              onClick={() => handleDayClick(cell.iso)}
              aria-label={cell.iso}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      <div className="cal-footer">
        <span>
          {nights} Night{nights > 1 ? 's' : ''} ({checkInFmt.day} {checkInFmt.monthYear} →{' '}
          {checkOutFmt.day} {checkOutFmt.monthYear})
        </span>
        <button type="button" className="cal-done-btn" onClick={() => onClose?.()}>
          Done
        </button>
      </div>
    </div>
  );
}
