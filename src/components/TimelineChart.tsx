import { useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { Quote } from '../types';
import type { Projection } from '../timeline';
import { buildChart, monthTicks, shareSwing, SHARE_SWING_BPS, type ChartModel } from '../chart';
import { daysBetween, describeDistance, formatDate, type IsoDate } from '../dates';
import { formatAxisDollars, formatDollars, formatPercentBps } from '../money';
import { slotColor } from '../palette';
import { useColorMode, useElementWidth } from '../hooks';
import { EventList } from './EventList';

const HEIGHT = 280;
const MARGIN = { top: 14, right: 14, bottom: 52, left: 58 };
/** The surface-colored gap between stacked fills — a gap, never a stroke. */
const GAP = 2;
/** Room an x label needs before it reads as colliding with its neighbor. */
const X_LABEL_ROOM = 52;

type Props = {
  projection: Projection;
  today: IsoDate;
  quotes: Record<string, Quote>;
};

export function TimelineChart({ projection, today, quotes }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(wrapRef);
  const model = useMemo(() => buildChart(projection), [projection]);

  return (
    <div className="chart" ref={wrapRef} style={{ height: HEIGHT }}>
      {width > 0 && <Plot model={model} width={width} today={today} quotes={quotes} />}
    </div>
  );
}

type PlotProps = { model: ChartModel; width: number; today: IsoDate; quotes: Record<string, Quote> };

function Plot({ model, width, today, quotes }: PlotProps) {
  const mode = useColorMode();
  const svgRef = useRef<SVGSVGElement>(null);
  const hatchId = `hatch-${useId().replace(/:/g, '')}`;
  const [active, setActive] = useState<number | null>(null);

  const { start, end, bands, steps, yMin, yMax, yTicks } = model;
  const plotLeft = MARGIN.left;
  const plotRight = width - MARGIN.right;
  const plotTop = MARGIN.top;
  const plotBottom = HEIGHT - MARGIN.bottom;
  const span = Math.max(daysBetween(start, end), 1);

  const x = (date: IsoDate) => plotLeft + (daysBetween(start, date) / span) * (plotRight - plotLeft);
  const y = (value: number) => plotTop + ((yMax - value) / (yMax - yMin)) * (plotBottom - plotTop);

  const yLabels = formatAxisDollars(yTicks);
  const xTicks = monthTicks(
    start,
    end,
    Math.max(1, Math.floor((plotRight - plotLeft) / X_LABEL_ROOM)),
    // Keep clear of the "Today" label pinned to the left edge.
    (date) => x(date) - plotLeft >= X_LABEL_ROOM,
  );

  // Step-after: money is flat until the next event, then jumps straight to it.
  const stepPath = (value: (s: ChartModel['steps'][number]) => number) =>
    steps.map((s, i) => `${i === 0 ? `M${x(s.from)},` : 'V'}${y(value(s))}H${x(s.to)}`).join('');
  const hasShares = steps.some((s) => s.onHand !== s.cash);

  const pick = (clientX: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = clientX - rect.left;
    let best = 0;
    steps.forEach((s, i) => {
      if (Math.abs(x(s.from) - px) < Math.abs(x(steps[best]!.from) - px)) best = i;
    });
    setActive(best);
  };

  const onPointer = (e: PointerEvent<SVGRectElement>) => pick(e.clientX);

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const last = steps.length - 1;
    const current = active ?? 0;
    const next =
      e.key === 'ArrowRight' ? Math.min(current + 1, last)
      : e.key === 'ArrowLeft' ? Math.max(current - 1, 0)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : null;
    if (e.key === 'Escape') setActive(null);
    if (next === null) return;
    e.preventDefault();
    setActive(next);
  };

  const activeStep = active === null ? null : steps[active] ?? null;

  return (
    <>
      <svg
        ref={svgRef}
        className="chart-svg"
        width={width}
        height={HEIGHT}
        tabIndex={0}
        role="group"
        aria-label={`Cash projection from today to ${formatDate(steps[steps.length - 1]!.from)}. Arrow keys step through the dates; the table below lists every figure.`}
        onKeyDown={onKeyDown}
        onFocus={() => setActive((a) => a ?? 0)}
        onBlur={() => setActive(null)}
      >
        <defs>
          {/* Texture, not just a red tint: hue alone is lost on some of the bands it covers. */}
          <pattern id={hatchId} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line className="chart-hatch" x1={0} y1={0} x2={0} y2={6} />
          </pattern>
        </defs>

        {/* Grid: hairlines, recessive; zero gets the stronger axis tone. */}
        {yTicks.map((tick, i) => (
          <g key={tick}>
            <line
              className={tick === 0 ? 'chart-zero' : 'chart-grid'}
              x1={plotLeft}
              x2={plotRight}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text className="chart-tick" x={plotLeft - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle">
              {yLabels[i]}
            </text>
          </g>
        ))}

        {/* Reservations: one flat band per bucket, from today to its spend date. */}
        {bands.map((band) => {
          const top = y(band.top);
          const bottom = y(band.base) - (band.base > 0 ? GAP : 0);
          return (
            <rect
              key={band.bucket.id}
              x={x(band.from)}
              width={Math.max(x(band.to) - x(band.from), 1)}
              y={top}
              height={Math.max(bottom - top, 1)}
              fill={band.bucket.colorOverride ?? slotColor(band.bucket.colorSlot, mode)}
            />
          );
        })}

        {/* Above the stack: free cash in the unallocated gray, or a red wash over
            the reservations the cash can't cover. */}
        {steps.map((s) => {
          const x0 = x(s.from);
          const w = Math.max(x(s.to) - x0, 1);
          if (s.onHand > s.reserved) {
            const top = y(s.onHand);
            const bottom = y(s.reserved) - (s.reserved > 0 ? GAP : 0);
            return bottom - top > 0 ? (
              <rect key={`free-${s.index}`} className="chart-free" x={x0} width={w} y={top} height={bottom - top} />
            ) : null;
          }
          if (s.onHand < s.reserved) {
            // The reservations the cash can't reach are veiled and hatched.
            const top = y(s.reserved);
            const h = Math.max(y(s.onHand) - top, 1);
            return (
              <g key={`short-${s.index}`}>
                <rect className="chart-short" x={x0} width={w} y={top} height={h} />
                <rect x={x0} width={w} y={top} height={h} fill={`url(#${hatchId})`} />
              </g>
            );
          }
          return null;
        })}

        {/* Where the total would land if share prices moved. */}
        {steps
          .filter((s) => s.high > s.low)
          .map((s) => (
            <g key={`swing-${s.index}`}>
              <rect className="chart-swing" x={x(s.from)} width={Math.max(x(s.to) - x(s.from), 1)} y={y(s.high)} height={y(s.low) - y(s.high)} />
              <line className="chart-swing-edge" x1={x(s.from)} x2={x(s.to)} y1={y(s.high)} y2={y(s.high)} />
              <line className="chart-swing-edge" x1={x(s.from)} x2={x(s.to)} y1={y(s.low)} y2={y(s.low)} />
            </g>
          ))}

        {hasShares && <path className="chart-cash-alone" d={stepPath((s) => s.cash)} />}
        <path className="chart-cash" d={stepPath((s) => s.onHand)} />

        {/* Event markers under the plot: ▲ money in, ▼ money out. */}
        {steps.slice(1).map((s) => {
          const cx = x(s.from);
          const cy = plotBottom + 13;
          const hasIn = s.milestone.arrivals.length > 0;
          const hasOut = s.milestone.departures.length > 0;
          const offset = hasIn && hasOut ? 5 : 0;
          return (
            <g key={`mark-${s.index}`} className={active === s.index ? 'chart-mark active' : 'chart-mark'}>
              {hasIn && <path d={`M${cx - offset - 4.5},${cy + 4} L${cx - offset + 4.5},${cy + 4} L${cx - offset},${cy - 4} Z`} />}
              {hasOut && <path d={`M${cx + offset - 4.5},${cy - 4} L${cx + offset + 4.5},${cy - 4} L${cx + offset},${cy + 4} Z`} />}
            </g>
          );
        })}

        <text className="chart-tick strong" x={plotLeft} y={plotBottom + 38} textAnchor="start">
          Today
        </text>
        {xTicks.map((tick) => {
          const tx = x(tick.date);
          const nearEnd = plotRight - tx < X_LABEL_ROOM / 2;
          return (
            <g key={tick.date}>
              <line className="chart-axis-tick" x1={tx} x2={tx} y1={plotBottom} y2={plotBottom + 4} />
              <text className="chart-tick" x={tx} y={plotBottom + 38} textAnchor={nearEnd ? 'end' : 'middle'}>
                {tick.label}
              </text>
            </g>
          );
        })}

        {activeStep && (
          <g className="chart-cursor" pointerEvents="none">
            <line x1={x(activeStep.from)} x2={x(activeStep.from)} y1={plotTop} y2={plotBottom} />
            <circle cx={x(activeStep.from)} cy={y(activeStep.onHand)} r={4.5} />
          </g>
        )}

        {/* The hit target is the whole plot: the reader aims at a date, not a 2px line. */}
        <rect
          className="chart-hit"
          x={plotLeft - 8}
          width={plotRight - plotLeft + 16}
          y={0}
          height={HEIGHT}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setActive(null)}
        />
      </svg>

      {activeStep && (
        <Tooltip
          step={activeStep}
          left={x(activeStep.from)}
          flip={x(activeStep.from) > width * 0.55}
          today={today}
          quotes={quotes}
        />
      )}
    </>
  );
}

type TooltipProps = {
  step: ChartModel['steps'][number];
  left: number;
  flip: boolean;
  today: IsoDate;
  quotes: Record<string, Quote>;
};

function Tooltip({ step, left, flip, today, quotes }: TooltipProps) {
  const { milestone } = step;
  const { derived, cash, shares, isToday, date } = milestone;
  const swing = shareSwing(milestone.shares);

  return (
    <div className={flip ? 'chart-tip flip' : 'chart-tip'} style={{ left, top: MARGIN.top }} role="status">
      <p className="chart-tip-date">
        {isToday ? 'Today' : formatDate(date)}
        <span>{isToday ? formatDate(date) : describeDistance(today, date)}</span>
      </p>
      <EventList arrivals={milestone.arrivals} departures={milestone.departures} quotes={quotes} />
      <dl className="chart-tip-figures">
        <div>
          <dt><span className="key-line" aria-hidden="true" />Cash and shares</dt>
          <dd>{formatDollars(cash + shares)}</dd>
        </div>
        {shares > 0 && (
          <div>
            <dt><span className="key-line thin" aria-hidden="true" />Cash alone</dt>
            <dd>{formatDollars(cash)}</dd>
          </div>
        )}
        <div>
          <dt>Set aside</dt>
          <dd>{formatDollars(derived.allocated)}</dd>
        </div>
        <div className={derived.isOverAllocated ? 'over' : undefined}>
          <dt>{derived.isOverAllocated ? 'Short' : 'Free'}</dt>
          <dd>{formatDollars(derived.isOverAllocated ? Math.abs(derived.unallocated) : derived.unallocated)}</dd>
        </div>
      </dl>
      {swing > 0 && (
        <p className="chart-tip-note">
          ±{formatDollars(swing)} if share prices move {formatPercentBps(SHARE_SWING_BPS)}
        </p>
      )}
    </div>
  );
}
