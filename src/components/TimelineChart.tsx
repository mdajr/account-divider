import { useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { Quote } from '../types';
import type { Projection } from '../timeline';
import { buildChart, eventLabel, lowestPoint, monthTicks, placeLabels, type ChartModel } from '../chart';
import { daysBetween, formatDate, type IsoDate } from '../dates';
import { formatAxisDollars, formatDollars } from '../money';
import { textWidth, useElementWidth } from '../hooks';
import { EventList } from './EventList';

const HEIGHT = 340;
/** The top margin is where labels go when the line is already near the top. */
const MARGIN = { top: 64, right: 14, bottom: 34, left: 58 };
/** Room an x label needs before it reads as colliding with its neighbor. */
const X_LABEL_ROOM = 52;

const compact = (amount: number) => formatAxisDollars([amount])[0]!;
const signed = (amount: number) => `${amount < 0 ? '−' : '+'}${compact(Math.abs(amount))}`;

type Props = {
  projection: Projection;
  quotes: Record<string, Quote>;
  /** The date the snapshot below is showing. */
  selected: number;
  onSelect: (index: number) => void;
};

export function TimelineChart(props: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(wrapRef);
  const model = useMemo(() => buildChart(props.projection), [props.projection]);

  return (
    <div className="chart" ref={wrapRef} style={{ height: HEIGHT }}>
      {width > 0 && <Plot {...props} model={model} width={width} />}
    </div>
  );
}

function Plot({ model, width, projection, quotes, selected, onSelect }: Props & { model: ChartModel; width: number }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const hatchId = `hatch-${useId().replace(/:/g, '')}`;
  const [hovered, setHovered] = useState<number | null>(null);

  const { start, end, steps, kept, yMin, yMax, yTicks } = model;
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
  const stepPath = steps
    .map((s, i) => `${i === 0 ? `M${x(s.from)},` : 'V'}${y(s.milestone.onHand)}H${x(s.to)}`)
    .join('');

  const labels = placeLabels(
    steps.slice(1).map((s) => {
      const { name, net } = eventLabel(s.milestone);
      return {
        index: s.index,
        x: x(s.from),
        width: Math.max(textWidth(name), textWidth(signed(net))) + 8,
        weight: Math.abs(net),
      };
    }),
    (x0, x1) =>
      Math.min(...steps.filter((s) => x(s.from) <= x1 && x(s.to) >= x0).map((s) => y(s.milestone.onHand))),
    { left: plotLeft, right: plotRight, top: 0 },
  );

  // Three figures on the line itself: where it starts, bottoms out and ends.
  const low = steps.find((s) => s.milestone === lowestPoint(projection.milestones))!;
  const lastStep = steps[steps.length - 1]!;
  const figures = [
    { step: low, text: low.index === 0 ? compact(low.milestone.onHand) : `Low ${compact(low.milestone.onHand)}` },
    ...[steps[0]!, lastStep].filter((s) => s !== low).map((step) => ({ step, text: compact(step.milestone.onHand) })),
  ].filter(({ step, text }) => step === low || x(step.to) - x(step.from) > textWidth(text) + 12);

  const nearest = (clientX: number) => {
    const px = clientX - (svgRef.current?.getBoundingClientRect().left ?? 0);
    return steps.reduce((best, s) => (Math.abs(x(s.from) - px) < Math.abs(x(best.from) - px) ? s : best)).index;
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const last = steps.length - 1;
    const next =
      e.key === 'ArrowRight' ? Math.min(selected + 1, last)
      : e.key === 'ArrowLeft' ? Math.max(selected - 1, 0)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : null;
    if (next === null) return;
    e.preventDefault();
    onSelect(next);
  };

  const hoveredStep = hovered === null ? null : (steps[hovered] ?? null);
  const selectedX = x(steps[selected]!.from);

  return (
    <>
      <svg
        ref={svgRef}
        className="chart-svg"
        width={width}
        height={HEIGHT}
        tabIndex={0}
        role="group"
        aria-label={`What you'd have from today to ${formatDate(lastStep.from)}. Arrow keys move the snapshot below from date to date.`}
        onKeyDown={onKeyDown}
      >
        <defs>
          <pattern id={hatchId} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line className="chart-hatch" x1={0} y1={0} x2={0} y2={6} />
          </pattern>
        </defs>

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

        {/* Cash from zero up, then shares on top of it, up to the line. */}
        {steps.map(({ index, from, to, milestone }) => {
          const x0 = x(from);
          const w = Math.max(x(to) - x0, 1);
          const { cash, onHand } = milestone;
          const cashTop = Math.min(Math.max(cash, 0), Math.max(onHand, 0));
          return (
            <g key={index}>
              <rect className="chart-cash" x={x0} width={w} y={y(cashTop)} height={y(0) - y(cashTop)} />
              {onHand > cashTop && (
                <rect className="chart-shares" x={x0} width={w} y={y(onHand)} height={y(cashTop) - y(onHand)} />
              )}
              {milestone.spare < 0 && (
                <>
                  <rect className="chart-short" x={x0} width={w} y={y(kept)} height={y(onHand) - y(kept)} />
                  <rect fill={`url(#${hatchId})`} x={x0} width={w} y={y(kept)} height={y(onHand) - y(kept)} />
                </>
              )}
            </g>
          );
        })}

        {kept > 0 && <line className="chart-floor" x1={plotLeft} x2={plotRight} y1={y(kept)} y2={y(kept)} />}

        <line className="chart-selected" x1={selectedX} x2={selectedX} y1={plotTop} y2={plotBottom} />

        <path className="chart-line" d={stepPath} />

        {labels.map((box) => {
          const { milestone, from } = steps[box.index]!;
          const { name, net } = eventLabel(milestone);
          const tx = box.flip ? box.x1 - 6 : box.x0 + 6;
          const reach = y(Math.max(milestone.onHand, steps[box.index - 1]!.milestone.onHand));
          return (
            <g key={box.index}>
              <line className="chart-leader" x1={x(from)} x2={x(from)} y1={box.y0 + 2} y2={reach} />
              <text className="chart-event" x={tx} y={box.y0 + 11} textAnchor={box.flip ? 'end' : 'start'}>
                {name}
              </text>
              <text className="chart-event amount" x={tx} y={box.y0 + 25} textAnchor={box.flip ? 'end' : 'start'}>
                {signed(net)}
              </text>
            </g>
          );
        })}

        {steps.map(({ index, from, milestone }) => (
          <circle
            key={index}
            className={index === selected ? 'chart-dot selected' : 'chart-dot'}
            cx={x(from)}
            cy={y(milestone.onHand)}
            r={index === selected || index === hovered ? 6 : 4}
          />
        ))}

        {figures.map(({ step, text }) => {
          const atEnd = step === lastStep;
          const half = textWidth(text) / 2;
          const mid = Math.min(Math.max((x(step.from) + x(step.to)) / 2, plotLeft + half + 4), plotRight - half);
          return (
            <text
              key={step.index}
              className="chart-figure"
              x={step.index === 0 ? plotLeft + 10 : atEnd ? plotRight - 2 : mid}
              y={y(step.milestone.onHand) + 19}
              textAnchor={step.index === 0 ? 'start' : atEnd ? 'end' : 'middle'}
            >
              {text}
            </text>
          );
        })}

        <text className="chart-tick strong" x={plotLeft} y={plotBottom + 22} textAnchor="start">
          Today
        </text>
        {xTicks.map((tick) => {
          const tx = x(tick.date);
          const nearEnd = plotRight - tx < X_LABEL_ROOM / 2;
          return (
            <g key={tick.date}>
              <line className="chart-axis-tick" x1={tx} x2={tx} y1={plotBottom} y2={plotBottom + 4} />
              <text className="chart-tick" x={tx} y={plotBottom + 22} textAnchor={nearEnd ? 'end' : 'middle'}>
                {tick.label}
              </text>
            </g>
          );
        })}

        {/* The hit target is the whole plot: the reader aims at a date, not a 4px dot. */}
        <rect
          className="chart-hit"
          x={plotLeft - 8}
          width={plotRight - plotLeft + 16}
          y={0}
          height={HEIGHT}
          onPointerMove={(e: PointerEvent) => e.pointerType === 'mouse' && setHovered(nearest(e.clientX))}
          onPointerLeave={() => setHovered(null)}
          onClick={(e) => onSelect(nearest(e.clientX))}
        />
      </svg>

      {hoveredStep && hovered !== selected && (
        <div
          className={x(hoveredStep.from) > width * 0.55 ? 'chart-tip flip' : 'chart-tip'}
          style={{ left: x(hoveredStep.from), top: plotTop }}
        >
          <p className="chart-tip-date">{hoveredStep.milestone.isToday ? 'Today' : formatDate(hoveredStep.from)}</p>
          <EventList arrivals={hoveredStep.milestone.arrivals} departures={hoveredStep.milestone.departures} quotes={quotes} />
          <p className="chart-tip-total">Leaves you with {formatDollars(hoveredStep.milestone.onHand)}</p>
        </div>
      )}
    </>
  );
}
