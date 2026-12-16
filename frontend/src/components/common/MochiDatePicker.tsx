import React, { useEffect, useMemo, useState } from 'react';
import dayjs, { Dayjs } from 'dayjs';
import { IconButton, InputAdornment, Popover, SxProps, TextField, Theme } from '@mui/material';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import styles from './MochiDatePicker.module.scss';

export interface MochiDatePickerProps {
  label?: string;
  value: string; // YYYY-MM-DD or ''
  onChange: (nextValue: string) => void;
  required?: boolean;
  size?: 'small' | 'medium';
  fullWidth?: boolean;
  clearable?: boolean;
  placeholder?: string;
  disabled?: boolean;
  sx?: SxProps<Theme>;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const MONTHS = [
  'Tháng 1',
  'Tháng 2',
  'Tháng 3',
  'Tháng 4',
  'Tháng 5',
  'Tháng 6',
  'Tháng 7',
  'Tháng 8',
  'Tháng 9',
  'Tháng 10',
  'Tháng 11',
  'Tháng 12',
];

function parseDateSafe(val: string): Dayjs | null {
  if (!val) return null;
  const parsed = dayjs(val, 'YYYY-MM-DD', true);
  if (parsed.isValid()) return parsed;
  const fallback = dayjs(val);
  return fallback.isValid() ? fallback : null;
}

export const MochiDatePicker: React.FC<MochiDatePickerProps> = ({
  label,
  value,
  onChange,
  required = false,
  size = 'medium',
  fullWidth = true,
  clearable,
  placeholder = 'Chọn ngày (DD/MM/YYYY)',
  disabled = false,
  sx,
}) => {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [viewMode, setViewMode] = useState<'days' | 'months'>('days');

  const selectedDate = useMemo(() => parseDateSafe(value), [value]);
  const [cursor, setCursor] = useState<Dayjs>(() => selectedDate || dayjs());

  useEffect(() => {
    if (selectedDate) {
      setCursor(selectedDate);
    }
  }, [selectedDate]);

  const open = Boolean(anchorEl);
  const allowClear = clearable ?? !required;
  const todayStr = dayjs().format('YYYY-MM-DD');
  const displayValue = selectedDate ? selectedDate.format('DD/MM/YYYY') : '';

  const calendarDays = useMemo(() => {
    const startOfMonth = cursor.startOf('month');
    // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
    const startWeekday = (startOfMonth.day() + 6) % 7;
    const gridStart = startOfMonth.subtract(startWeekday, 'day');

    return Array.from({ length: 42 }, (_, idx) => {
      const d = gridStart.add(idx, 'day');
      return {
        date: d,
        iso: d.format('YYYY-MM-DD'),
        dayNum: d.date(),
        isCurrentMonth: d.month() === cursor.month(),
        isWeekend: d.day() === 0 || d.day() === 6,
      };
    });
  }, [cursor]);

  const handleOpen = (el: HTMLElement) => {
    if (disabled) return;
    setViewMode('days');
    setCursor(selectedDate || dayjs());
    setAnchorEl(el);
  };

  const handleClose = () => {
    setAnchorEl(null);
    setViewMode('days');
  };

  const handleSelectDate = (iso: string) => {
    onChange(iso);
    handleClose();
  };

  return (
    <>
      <TextField
        label={label}
        value={displayValue}
        placeholder={placeholder}
        required={required}
        size={size}
        fullWidth={fullWidth}
        disabled={disabled}
        sx={{
          cursor: disabled ? 'default' : 'pointer',
          '& .MuiInputBase-input': { cursor: disabled ? 'default' : 'pointer' },
          ...sx,
        }}
        onClick={(e) => handleOpen(e.currentTarget)}
        InputLabelProps={{ shrink: Boolean(displayValue) || open || undefined }}
        InputProps={{
          readOnly: true,
          endAdornment: (
            <InputAdornment position="end">
              {allowClear && displayValue && !disabled && (
                <IconButton
                  size="small"
                  aria-label="Xóa ngày"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange('');
                  }}
                  sx={{ p: 0.4, mr: 0.2, color: 'var(--mochi-text-muted)' }}
                >
                  <X size={15} />
                </IconButton>
              )}
              <span className={styles.triggerIcon}>
                <CalendarDays size={18} />
              </span>
            </InputAdornment>
          ),
        }}
      />

      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { className: styles.popoverPaper } }}
      >
        <div className={styles.calendarRoot}>
          {/* Header */}
          <div className={styles.header}>
            <button
              type="button"
              className={styles.navBtn}
              aria-label={viewMode === 'days' ? 'Tháng trước' : 'Năm trước'}
              onClick={() =>
                setCursor((c) => (viewMode === 'days' ? c.subtract(1, 'month') : c.subtract(1, 'year')))
              }
            >
              <ChevronLeft size={17} />
            </button>

            <button
              type="button"
              className={styles.monthTitleBtn}
              onClick={() => setViewMode((m) => (m === 'days' ? 'months' : 'days'))}
            >
              <span>
                {viewMode === 'days'
                  ? `Tháng ${cursor.month() + 1}, ${cursor.year()}`
                  : `Năm ${cursor.year()}`}
              </span>
              <ChevronDown
                size={15}
                style={{
                  transform: viewMode === 'months' ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.16s ease',
                }}
              />
            </button>

            <button
              type="button"
              className={styles.navBtn}
              aria-label={viewMode === 'days' ? 'Tháng sau' : 'Năm sau'}
              onClick={() =>
                setCursor((c) => (viewMode === 'days' ? c.add(1, 'month') : c.add(1, 'year')))
              }
            >
              <ChevronRight size={17} />
            </button>
          </div>

          {viewMode === 'days' ? (
            <>
              <div className={styles.weekdays}>
                {WEEKDAYS.map((wd, idx) => (
                  <div
                    key={wd}
                    className={`${styles.weekdayCell} ${idx >= 5 ? styles.weekend : ''}`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <div className={styles.daysGrid}>
                {calendarDays.map((cell) => {
                  const isSelected = value === cell.iso;
                  const isToday = todayStr === cell.iso;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      className={[
                        styles.dayCell,
                        !cell.isCurrentMonth ? styles.outside : '',
                        cell.isWeekend ? styles.weekend : '',
                        isToday ? styles.today : '',
                        isSelected ? styles.selected : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => handleSelectDate(cell.iso)}
                    >
                      {cell.dayNum}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className={styles.monthGrid}>
              {MONTHS.map((labelMonth, idx) => (
                <button
                  key={labelMonth}
                  type="button"
                  className={`${styles.monthChip} ${cursor.month() === idx ? styles.active : ''}`}
                  onClick={() => {
                    setCursor((c) => c.month(idx));
                    setViewMode('days');
                  }}
                >
                  {labelMonth}
                </button>
              ))}
            </div>
          )}

          {/* Footer Quick Actions */}
          <div className={styles.footer}>
            <div className={styles.quickGroup}>
              <button
                type="button"
                className={styles.quickBtn}
                onClick={() => handleSelectDate(dayjs().subtract(1, 'day').format('YYYY-MM-DD'))}
              >
                Hôm qua
              </button>
              <button
                type="button"
                className={`${styles.quickBtn} ${styles.primary}`}
                onClick={() => handleSelectDate(todayStr)}
              >
                Hôm nay
              </button>
            </div>

            {allowClear && (
              <button
                type="button"
                className={`${styles.quickBtn} ${styles.danger}`}
                onClick={() => {
                  onChange('');
                  handleClose();
                }}
              >
                Xóa
              </button>
            )}
          </div>
        </div>
      </Popover>
    </>
  );
};
